#Requires -Version 5.1
<#
  Regression tests for the extension.

  Covers:
    - the content-script test page;
    - settings gate + ad cleanup toggles (tests/toggles.test.html);
    - catalog feature flags on showparts/partxref;
    - settings schema is loaded by manifest/popup/gate;
    - pack.ps1 produces a zip with every runtime file.

  Usage:  powershell -ExecutionPolicy Bypass -File tests\run.ps1 [-KeepTemp]
#>
param(
  [switch]$KeepTemp
)

$ErrorActionPreference = 'Stop'

$testsRoot = $PSScriptRoot
$root      = Split-Path -Parent $testsRoot
$repo      = Split-Path -Parent $root
$utf8      = New-Object System.Text.UTF8Encoding($false)
$temp      = Join-Path $env:TEMP 'realoem-enhancer-tests'

Remove-Item $temp -Recurse -Force -ErrorAction SilentlyContinue
New-Item -ItemType Directory -Force $temp | Out-Null

$chrome = $null
foreach ($candidate in @(
  "$env:ProgramFiles\Google\Chrome\Application\chrome.exe",
  "${env:ProgramFiles(x86)}\Google\Chrome\Application\chrome.exe",
  "$env:LocalAppData\Google\Chrome\Application\chrome.exe",
  "$env:ProgramFiles\Microsoft\Edge\Application\msedge.exe"
)) {
  if ($candidate -and (Test-Path $candidate)) { $chrome = $candidate; break }
}
if (-not $chrome) { throw "Chrome/Edge not found." }

$script:fail = 0
function Check {
  param([string]$Name, [bool]$Condition, [string]$Detail = '')
  if ($Condition) {
    Write-Host "[OK]   $Name"
  } else {
    Write-Host "[FAIL] $Name $Detail"
    $script:fail++
  }
}

$script:domJobs = @{}
$script:domQueue = New-Object System.Collections.Queue
# Cap simultaneous headless browsers so virtual-time fixtures do not starve
# each other on busy machines; queued jobs start in order as slots free up.
$script:domMax = 6

function Start-DomNow {
  param([string]$Url, [string]$Name, [int]$Budget)
  $profile = Join-Path $temp "profile-$Name"
  $out = Join-Path $temp "dom-$Name.txt"
  $err = Join-Path $temp "err-$Name.txt"
  $args = @(
    '--headless=new', '--disable-gpu', '--no-first-run', '--allow-file-access-from-files',
    "--user-data-dir=$profile", "--virtual-time-budget=$Budget", '--dump-dom', $Url
  )
  $p = Start-Process -FilePath $chrome -ArgumentList $args -NoNewWindow -PassThru -RedirectStandardOutput $out -RedirectStandardError $err
  # Caching the handle makes Process.ExitCode available after WaitForExit().
  $null = $p.Handle
  $script:domJobs[$Name] = [pscustomobject]@{ Process = $p; Out = $out }
}

function Start-QueuedDom {
  while ($script:domQueue.Count -gt 0 -and $script:domJobs.Count -lt $script:domMax) {
    $next = $script:domQueue.Dequeue()
    Start-DomNow $next.Url $next.Name $next.Budget
  }
}

function Start-Dom {
  param([string]$Url, [string]$Name, [int]$Budget = 6000)
  if ($script:domJobs.ContainsKey($Name)) { throw "DOM job already started: $Name" }
  $script:domQueue.Enqueue([pscustomobject]@{ Url = $Url; Name = $Name; Budget = $Budget })
  Start-QueuedDom
}

function Wait-Dom {
  param([string]$Name)
  if (-not $script:domJobs.ContainsKey($Name)) { throw "DOM job not started: $Name" }
  $job = $script:domJobs[$Name]
  $job.Process.WaitForExit()
  $code = $job.Process.ExitCode
  $script:domJobs.Remove($Name)
  Start-QueuedDom
  if ($code -ne 0) { throw "Chrome failed for $Name" }

  # Chrome child processes can hold the redirected stdout handle slightly
  # longer than the parent process; wait until the dump file is unlocked.
  for ($attempt = 0; $attempt -lt 200; $attempt++) {
    try {
      $stream = [System.IO.File]::Open($job.Out, [System.IO.FileMode]::Open,
        [System.IO.FileAccess]::Read, [System.IO.FileShare]::Read)
      try {
        $reader = New-Object System.IO.StreamReader($stream, $utf8)
        return $reader.ReadToEnd()
      } finally {
        $stream.Dispose()
      }
    } catch [System.IO.IOException] {
      Start-Sleep -Milliseconds 50
    }
  }
  throw "Cannot read Chrome output for $Name"
}

function Get-Pre {
  param([string]$Dom, [string]$Id)
  $m = [regex]::Match($Dom, '(?s)<pre id="' + $Id + '">(.*?)</pre>')
  if (-not $m.Success) { return $null }
  return [System.Net.WebUtility]::HtmlDecode($m.Groups[1].Value)
}

function New-CatalogHtml {
  param([string]$Dir, [string]$Attrs)

  $page = [System.IO.File]::ReadAllText((Join-Path $testsRoot 'content.test.html'), $utf8)
  $marker = '<script src="../content.js"></script>'
  $idx = $page.IndexOf($marker)
  if ($idx -lt 0) { throw "test page marker not found" }

  $head = $page.Substring(0, $idx)
  $after = $page.Substring($idx + $marker.Length)
  $s = $after.IndexOf('<script>')
  $e = $after.IndexOf('</script>', $s)
  $tail = $after.Substring($e + 9)

  $contentUri = 'file:///' + ((Join-Path $root 'content.js') -replace '\\', '/')
  $attrScript = if ($Attrs) { '<script>' + $Attrs + '</script>' } else { '' }
  $probe = @'
<script>
setTimeout(function () {
  function n(s) { return document.querySelectorAll(s).length; }
  var out = { rgw: n('.rgw'), btns: n('.roec-btn'), links: n('a.opt-code'), spans: n('span.opt-code'), yes: n('.roec-state-yes'), ssap: typeof window.SSAP };
  var pre = document.createElement('pre'); pre.id = 'res'; pre.textContent = JSON.stringify(out); document.body.appendChild(pre);
}, 1500);
</script>
'@

  $html = $head + $attrScript + '<script src="' + $contentUri + '"></script>' + $tail
  $html = $html.Replace('</body>', $probe + '</body>')

  New-Item -ItemType Directory -Force $Dir | Out-Null
  $file = Join-Path $Dir 'index.html'
  [System.IO.File]::WriteAllText($file, $html, $utf8)
  return $file
}

function Start-CatalogCase {
  param([string]$Name, [string]$Module, [string]$Attrs = '')
  $dir = Join-Path $temp "catalog\$Name\$Module"
  $file = New-CatalogHtml $dir $Attrs
  Start-Dom ('file:///' + ($file -replace '\\', '/')) "cat-$Name-$Module" 4500
}

function Wait-CatalogCase {
  param([string]$Name, [string]$Module)
  $dom = Wait-Dom "cat-$Name-$Module"
  $pre = Get-Pre $dom 'res'
  if (-not $pre) { throw "no catalog probe result for $Name" }
  return $pre | ConvertFrom-Json
}

# --- build --------------------------------------------------------------------
& (Join-Path $root 'build.ps1') | Out-Host

# --- build validation failures ------------------------------------------------
$buildErrorsScript = Join-Path $testsRoot 'build-errors.ps1'
& powershell -NoProfile -ExecutionPolicy Bypass -File $buildErrorsScript
Check 'build-errors: invalid manifest/settings rejected' ($LASTEXITCODE -eq 0)

# --- generations dataset matches vendored source ------------------------------
$generator = Join-Path $root 'tools\generate_generations.py'
$genOutput = & python $generator --check 2>&1
$genText = ($genOutput | Out-String).Trim()
Check 'generations: data up to date with tools/bmw_generations' ($LASTEXITCODE -eq 0) $genText

# --- launch browser fixtures in parallel --------------------------------------
$testsBaseUrl = 'file:///' + ($testsRoot -replace '\\', '/') + '/'
Start-Dom ($testsBaseUrl + 'content.test.html') 'content' 3000
Start-Dom ($testsBaseUrl + 'showparts-no-yes.test.html') 'showparts-no-yes' 3000
Start-Dom ($testsBaseUrl + 'option-search.test.html') 'option-search' 3000
Start-Dom ($testsBaseUrl + 'toggles.test.html') 'toggles' 7000
Start-Dom ($testsBaseUrl + 'gate-site.test.html') 'gate-site' 4000
Start-Dom ($testsBaseUrl + 'gate-race.test.html?case=on') 'gate-race-on' 5000
Start-Dom ($testsBaseUrl + 'gate-race.test.html?case=off') 'gate-race-off' 5000
Start-Dom ($testsBaseUrl + 'decvin.test.html?vins=WBAFR9C55BC757373') 'decvin' 10000
Start-Dom ($testsBaseUrl + 'auction.test.html') 'auction' 5000
Start-Dom ($testsBaseUrl + 'bidcars.test.html?vins=WBAFR9C55BC757373') 'bidcars' 8000
Start-Dom ($testsBaseUrl + 'bimmerwork.test.html') 'bimmerwork' 8000
Start-Dom ($testsBaseUrl + 'generations.test.html') 'generations' 6000
Start-Dom ($testsBaseUrl + 'options.test.html') 'options' 6000
Start-Dom ($testsBaseUrl + 'options-tab.test.html?tab=decvin') 'options-tab' 4000
Start-Dom ($testsBaseUrl + 'popup.test.html') 'popup' 4000

# --- content script tests -----------------------------------------------------
Check 'content: source split into common/market/showparts modules' (
  (Test-Path (Join-Path $root 'src\common.js')) -and
  (Test-Path (Join-Path $root 'src\market.js')) -and
  (Test-Path (Join-Path $root 'src\showparts.js')) -and
  (-not (Test-Path (Join-Path $root 'src\content.js')))
)
$dom = Wait-Dom 'content'
Check 'content: test page passes' ($dom -match '<title>PASS')

# --- showparts blocks with only No options ------------------------------------
$dom = Wait-Dom 'showparts-no-yes'
$pre = Get-Pre $dom 'out'
Check 'showparts-no-yes: RESULT PASS' ($pre -match 'RESULT PASS')
if ($pre -and $pre -notmatch 'RESULT PASS') { Write-Host $pre }

# --- option search pure matching ----------------------------------------------
$dom = Wait-Dom 'option-search'
$pre = Get-Pre $dom 'out'
Check 'option-search: RESULT PASS' ($pre -match 'RESULT PASS')
if ($pre -and $pre -notmatch 'RESULT PASS') { Write-Host $pre }

# --- extension toggles --------------------------------------------------------
$dom = Wait-Dom 'toggles'
$pre = Get-Pre $dom 'out'
Check 'toggles: RESULT PASS' ($pre -match 'RESULT PASS')
if ($pre -and $pre -notmatch 'RESULT PASS') { Write-Host $pre }

# --- realoem.com site master switch (gate) ------------------------------------
$dom = Wait-Dom 'gate-site'
$pre = Get-Pre $dom 'out'
Check 'gate-site: RESULT PASS' ($pre -match 'RESULT PASS')
if ($pre -and $pre -notmatch 'RESULT PASS') { Write-Host $pre }

# --- gate/content/ads synchronization with delayed storage --------------------
foreach ($case in @('on', 'off')) {
  $dom = Wait-Dom "gate-race-$case"
  $pre = Get-Pre $dom 'out'
  Check "gate-race-${case}: RESULT PASS" ($pre -match 'RESULT PASS')
  if ($pre -and $pre -notmatch 'RESULT PASS') { Write-Host $pre }
}

# --- dec.vin option search + auction photos -----------------------------------
$dom = Wait-Dom 'decvin'
$pre = Get-Pre $dom 'out'
Check 'decvin: RESULT PASS' ($pre -match 'RESULT PASS')
if ($pre -and $pre -notmatch 'RESULT PASS') { Write-Host $pre }

# --- bid.cars extraction/storage + save button --------------------------------
$dom = Wait-Dom 'auction'
$pre = Get-Pre $dom 'out'
Check 'auction: RESULT PASS' ($pre -match 'RESULT PASS')
if ($pre -and $pre -notmatch 'RESULT PASS') { Write-Host $pre }

$dom = Wait-Dom 'bidcars'
$pre = Get-Pre $dom 'out'
Check 'bidcars: RESULT PASS' ($pre -match 'RESULT PASS')
if ($pre -and $pre -notmatch 'RESULT PASS') { Write-Host $pre }

# --- bimmer.work cleanup -------------------------------------------------------
$dom = Wait-Dom 'bimmerwork'
$pre = Get-Pre $dom 'out'
Check 'bimmerwork: RESULT PASS' ($pre -match 'RESULT PASS')
if ($pre -and $pre -notmatch 'RESULT PASS') { Write-Host $pre }

# --- BMW generations reference -------------------------------------------------
$dom = Wait-Dom 'generations'
$pre = Get-Pre $dom 'out'
Check 'generations: RESULT PASS' ($pre -match 'RESULT PASS')
if ($pre -and $pre -notmatch 'RESULT PASS') { Write-Host $pre }

# --- options page tabs --------------------------------------------------------
$dom = Wait-Dom 'options'
$pre = Get-Pre $dom 'out'
Check 'options: RESULT PASS' ($pre -match 'RESULT PASS')
if ($pre -and $pre -notmatch 'RESULT PASS') { Write-Host $pre }

# --- options page requested tab via ?tab= -------------------------------------
$dom = Wait-Dom 'options-tab'
$pre = Get-Pre $dom 'out'
Check 'options-tab: RESULT PASS' ($pre -match 'RESULT PASS')
if ($pre -and $pre -notmatch 'RESULT PASS') { Write-Host $pre }

# --- popup routes options button to the active site tab -----------------------
$dom = Wait-Dom 'popup'
$pre = Get-Pre $dom 'out'
Check 'popup: RESULT PASS' ($pre -match 'RESULT PASS')
if ($pre -and $pre -notmatch 'RESULT PASS') { Write-Host $pre }

# --- delayed chrome.storage: dec.vin / bimmer.work wait for settings ----------
$delayUrl = $testsBaseUrl + 'storage-delay-decvin.test.html?case='
Start-Dom ($delayUrl + 'on') 'delay-decvin-on' 5000
Start-Dom ($delayUrl + 'off') 'delay-decvin-off' 5000
$delayUrl = $testsBaseUrl + 'storage-delay-bimmerwork.test.html?case='
Start-Dom ($delayUrl + 'on') 'delay-bimmer-on' 5000
Start-Dom ($delayUrl + 'off') 'delay-bimmer-off' 5000
Start-Dom ($testsBaseUrl + 'toggles.test.html?raf=off') 'toggles-raf' 7000
Start-Dom ($testsBaseUrl + 'background.test.html') 'background' 4000
foreach ($name in @('delay-decvin-on', 'delay-decvin-off', 'delay-bimmer-on', 'delay-bimmer-off')) {
  $dom = Wait-Dom $name
  $pre = Get-Pre $dom 'out'
  Check "${name}: RESULT PASS" ($pre -match 'RESULT PASS')
  if ($pre -and $pre -notmatch 'RESULT PASS') { Write-Host $pre }
}
$dom = Wait-Dom 'toggles-raf'
$pre = Get-Pre $dom 'out'
Check 'toggles (no requestAnimationFrame): RESULT PASS' ($pre -match 'RESULT PASS')
if ($pre -and $pre -notmatch 'RESULT PASS') { Write-Host $pre }
$dom = Wait-Dom 'background'
$pre = Get-Pre $dom 'out'
Check 'background: RESULT PASS' ($pre -match 'RESULT PASS')
if ($pre -and $pre -notmatch 'RESULT PASS') { Write-Host $pre }

# --- real unpacked extension smoke test ---------------------------------------
$smokeScript = Join-Path $testsRoot 'extension-smoke.ps1'
$smokeArgs = @('-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', $smokeScript)
if ($KeepTemp) { $smokeArgs += '-KeepTemp' }
& powershell @smokeArgs
Check 'smoke: real extension loads in browser' ($LASTEXITCODE -eq 0)

# --- settings schema ----------------------------------------------------------
$settingsPath = Join-Path $root 'settings.json'
$settingsJsPath = Join-Path $root 'settings.js'
$manifest = [System.IO.File]::ReadAllText((Join-Path $root 'manifest.json'), $utf8) | ConvertFrom-Json

$settings = $null
if (Test-Path $settingsPath) {
  $settings = [System.IO.File]::ReadAllText($settingsPath, $utf8) | ConvertFrom-Json
}

Check 'settings: settings.json exists' ($null -ne $settings)
if ($settings) {
  $keys = @($settings.defaults.PSObject.Properties.Name)

  $gateEntry = @($manifest.content_scripts | Where-Object { @($_.js) -contains 'gate.js' })[0]
  $jsOrder = @($gateEntry.js)
  Check 'settings: manifest loads settings.js before gate.js' (
    ($jsOrder -contains 'settings.js') -and
    ($jsOrder.IndexOf('settings.js') -lt $jsOrder.IndexOf('gate.js'))
  )

  $adsEntry = @($manifest.content_scripts | Where-Object { @($_.js) -contains 'ads.js' })[0]
  $adsOrder = if ($adsEntry) { @($adsEntry.js) } else { @() }
  $adSizesGatePath = Join-Path $root 'ad-sizes.js'
  $adSizesMainPath = Join-Path $root 'ad-sizes-main.js'
  Check 'ads: manifest loads distinct ad-sizes copies for isolated and MAIN worlds' (
    ($jsOrder -contains 'ad-sizes.js') -and
    ($jsOrder.IndexOf('ad-sizes.js') -lt $jsOrder.IndexOf('gate.js')) -and
    ($adsOrder -contains 'ad-sizes-main.js') -and
    ($adsOrder.IndexOf('ad-sizes-main.js') -lt $adsOrder.IndexOf('ads.js')) -and
    ($adsOrder -notcontains 'ad-sizes.js') -and
    (Test-Path $adSizesGatePath) -and
    (Test-Path $adSizesMainPath) -and
    (Test-Path (Join-Path $root 'src\ad-sizes.js')) -and
    ([System.IO.File]::ReadAllText($adSizesGatePath, $utf8) -eq [System.IO.File]::ReadAllText($adSizesMainPath, $utf8))
  )

  $decvinEntry = @($manifest.content_scripts | Where-Object { @($_.js) -contains 'decvin.js' })[0]
  $decvinMatches = if ($decvinEntry) { @($decvinEntry.matches) -join ' ' } else { '' }
  $decvinJs = if ($decvinEntry) { @($decvinEntry.js) } else { @() }
  Check 'settings: manifest injects settings.js + option-search.js + auction.js + decvin.js on dec.vin' (
    ($null -ne $decvinEntry) -and
    ($decvinMatches -match 'dec\.vin') -and
    ($decvinJs.IndexOf('settings.js') -ge 0) -and
    ($decvinJs.IndexOf('option-search.js') -gt $decvinJs.IndexOf('settings.js')) -and
    ($decvinJs.IndexOf('auction.js') -gt $decvinJs.IndexOf('option-search.js')) -and
    ($decvinJs.IndexOf('decvin.js') -gt $decvinJs.IndexOf('auction.js')) -and
    (Test-Path (Join-Path $root 'option-search.js')) -and
    (Test-Path (Join-Path $root 'auction.js'))
  )

  $bimmerEntry = @($manifest.content_scripts | Where-Object { @($_.js) -contains 'bimmerwork.js' })[0]
  $bimmerMatches = if ($bimmerEntry) { @($bimmerEntry.matches) -join ' ' } else { '' }
  $bimmerJs = if ($bimmerEntry) { @($bimmerEntry.js) } else { @() }
  Check 'settings: manifest injects settings.js + option-search.js + auction.js + bimmerwork.js on bimmer.work' (
    ($null -ne $bimmerEntry) -and
    ($bimmerMatches -match 'bimmer\.work') -and
    ($bimmerJs.IndexOf('settings.js') -ge 0) -and
    ($bimmerJs.IndexOf('option-search.js') -gt $bimmerJs.IndexOf('settings.js')) -and
    ($bimmerJs.IndexOf('auction.js') -gt $bimmerJs.IndexOf('option-search.js')) -and
    ($bimmerJs.IndexOf('bimmerwork.js') -gt $bimmerJs.IndexOf('auction.js')) -and
    (Test-Path (Join-Path $root 'bimmerwork.js'))
  )
  Check 'settings: manifest loads content-style.js before style users' (
    $jsOrder.IndexOf('content-style.js') -ge 0 -and
    $jsOrder.IndexOf('content-style.js') -lt $jsOrder.IndexOf('gate.js') -and
    $decvinJs.IndexOf('content-style.js') -ge 0 -and
    $decvinJs.IndexOf('content-style.js') -lt $decvinJs.IndexOf('option-search.js') -and
    $bimmerJs.IndexOf('content-style.js') -ge 0 -and
    $bimmerJs.IndexOf('content-style.js') -lt $bimmerJs.IndexOf('option-search.js') -and
    (Test-Path (Join-Path $root 'content-style.js'))
  )

  Check 'settings: settings.js exists' (Test-Path $settingsJsPath)
  $backgroundJsPath = Join-Path $root 'background.js'
  $backgroundJs = if (Test-Path $backgroundJsPath) { [System.IO.File]::ReadAllText($backgroundJsPath, $utf8) } else { '' }
  $scriptingJs = Join-Path $root 'decvin.js'
  $decvinSrc = if (Test-Path $scriptingJs) { [System.IO.File]::ReadAllText($scriptingJs, $utf8) } else { '' }
  Check 'croxy: background service worker declared and exists' (
    ($manifest.background -and $manifest.background.service_worker -eq 'background.js') -and (Test-Path $backgroundJsPath)
  )
  Check 'croxy: scripting permission + optional host access declared' (
    (@($manifest.permissions) -contains 'scripting') -and
    (@($manifest.optional_host_permissions) -contains '*://*/*') -and
    (@($manifest.optional_host_permissions) -contains '*://*.bid.cars/*') -and
    (@($manifest.optional_host_permissions) -contains 'https://mercury.bid.cars/*') -and
    (@($manifest.permissions) -notcontains '*://*/*') -and
    (@($manifest.permissions) -notcontains '*://*.bid.cars/*') -and
    (@($manifest.permissions) -notcontains 'https://mercury.bid.cars/*')
  )
  Check 'croxy: background registers guarded proxy content script' (
    ($backgroundJs -match "SCRIPT_ID\s*=\s*'decvin-proxy'") -and
    ($backgroundJs -match "matches:\s*\['\*://\*/\*'\]") -and
    ($backgroundJs -match "excludeMatches:\s*\['\*://\*\.dec\.vin/\*'\]") -and
    ($backgroundJs -match "js:\s*\['settings\.js',\s*'content-style\.js',\s*'option-search\.js',\s*'auction\.js',\s*'decvin\.js'\]") -and
    ($backgroundJs -match 'registerContentScripts') -and
    ($backgroundJs -match 'unregisterContentScripts') -and
    ($backgroundJs -match 'permissions\.onAdded') -and
    ($backgroundJs -match 'permissions\.onRemoved')
  )
  Check 'bidcars: background registers optional photo script' (
    ($backgroundJs -match "BIDCARS_ID\s*=\s*'bidcars'") -and
    ($backgroundJs -match "BIDCARS_ORIGINS\s*=\s*\['\*://\*\.bid\.cars/\*'\]") -and
    ($backgroundJs -match "js:\s*\['settings\.js',\s*'content-style\.js',\s*'auction\.js',\s*'bidcars\.js'\]") -and
    ($backgroundJs -match "matches:\s*\['\*://\*\.bid\.cars/\*'\]") -and
    (Test-Path (Join-Path $root 'bidcars.js'))
  )
  Check 'bidcars: background fetches proxied auction photos' (
    ($backgroundJs -match "roe:fetch-image") -and
    ($backgroundJs -match "mercury\.bid\.cars") -and
    ($backgroundJs -match 'allowedPhotoUrl') -and
    ($backgroundJs -match 'onMessage\.addListener') -and
    ($backgroundJs -match 'credentials:\s*''omit''')
  )
  Check 'croxy: decvin.js verifies croxy marker + dec.vin identity' (
    ($decvinSrc -match 'hasCroxyMarker') -and
    ($decvinSrc -match '__cpo=') -and
    ($decvinSrc -match 'proxiedBaseHost') -and
    ($decvinSrc -match 'hasDecvinIdentity') -and
    ($decvinSrc -match 'if \(window\.SSAP_DECVIN\) return;') -and
    ($decvinSrc -match 'if \(!pageSupported\(\)\) return;')
  )
  $supportPos = $decvinSrc.IndexOf('if (!pageSupported()) return;')
  $settingsPos = $decvinSrc.IndexOf('var SETTINGS = self.__ROE_SETTINGS;')
  Check 'croxy: decvin.js bails out before dependency checks on unrelated pages' (
    $supportPos -ge 0 -and $settingsPos -gt $supportPos
  )
  Check 'croxy: background refreshes stale registered proxy script' (
    ($backgroundJs -match 'function sameScript') -and
    ($backgroundJs -match 'function registerScript') -and
    ($backgroundJs -match 'sameScript\(existing,\s*description\)')
  )
  if (Test-Path $settingsJsPath) {
    $js = [System.IO.File]::ReadAllText($settingsJsPath, $utf8)
    $missing = @($keys | Where-Object { $js -notmatch ('"' + [regex]::Escape($_) + '"') })
    Check 'settings: settings.js has every key' ($missing.Count -eq 0) ($missing -join ', ')
    $missingCatalog = @($settings.catalog | Where-Object { $js -notmatch ('"' + [regex]::Escape($_) + '"') })
    Check 'settings: settings.js has catalog keys' ($missingCatalog.Count -eq 0) ($missingCatalog -join ', ')
    Check 'settings: settings.js publishes site master keys' (
      ($js -match "__ROE_SITE_KEYS = \{") -and
      ($js -match "'realoem': 'realoem_master'") -and
      ($js -match "'decvin': 'decvin_master'") -and
      ($js -match "'bimmerwork': 'bimmerwork_master'") -and
      ($js -match "'bidcars': 'bidcars_master'")
    )
  }

  $optionsPage = if ($manifest.options_ui -and $manifest.options_ui.page) {
    $manifest.options_ui.page
  } elseif ($manifest.options_page) {
    $manifest.options_page
  } else {
    ''
  }
  $optionsFull = if ($optionsPage) { Join-Path $root $optionsPage } else { '' }
  Check 'settings: options page declared in manifest' ($optionsPage -ne '' -and (Test-Path $optionsFull))
  $optionsHtml = if ($optionsFull -and (Test-Path $optionsFull)) {
    [System.IO.File]::ReadAllText($optionsFull, $utf8)
  } else {
    ''
  }
  $optionsJs = if (Test-Path (Join-Path $root 'options.js')) {
    [System.IO.File]::ReadAllText((Join-Path $root 'options.js'), $utf8)
  } else {
    ''
  }
  $optionsCss = if (Test-Path (Join-Path $root 'options.css')) {
    [System.IO.File]::ReadAllText((Join-Path $root 'options.css'), $utf8)
  } else {
    ''
  }

  $tabKeys = @()
  $tabIds = @()
  $tabActions = @()
  $tabMasterKeys = @()
  $tabMasterByTab = @{}
  if ($settings.tabs) {
    foreach ($tab in @($settings.tabs)) {
      $tabIds += $tab.id
      if ($tab.masterKey) {
        $tabMasterKeys += $tab.masterKey
        $tabMasterByTab[$tab.id] = $tab.masterKey
      }
      foreach ($section in @($tab.sections)) {
        foreach ($row in @($section.rows)) { if ($row.key) { $tabKeys += $row.key } }
      }
      foreach ($action in @($tab.actions)) { if ($action.id) { $tabActions += $action.id } }
    }
  }
  $missingTabKeys = @($keys | Where-Object { $_ -ne 'master' -and $tabMasterKeys -notcontains $_ -and $tabKeys -notcontains $_ })
  $dupTabKeys = @($tabKeys | Group-Object | Where-Object { $_.Count -gt 1 } | ForEach-Object { $_.Name })
  $tabsWithoutMaster = @($settings.tabs | Where-Object { -not $_.masterKey } | ForEach-Object { $_.id })
  $unknownMasterKeys = @($tabMasterKeys | Where-Object { $keys -notcontains $_ })
  $dupMasterKeys = @($tabMasterKeys | Group-Object | Where-Object { $_.Count -gt 1 } | ForEach-Object { $_.Name })
  $rowMasterCollisions = @($tabKeys | Where-Object { $tabMasterKeys -contains $_ })
  Check 'settings: every feature key is placed in a tab' ($missingTabKeys.Count -eq 0) ($missingTabKeys -join ', ')
  Check 'settings: no feature key is duplicated across tabs' ($dupTabKeys.Count -eq 0) ($dupTabKeys -join ', ')
  Check 'settings: realoem, dec.vin, bimmer.work and bid.cars tabs declared' (
    ($tabIds -contains 'realoem') -and
    ($tabIds -contains 'decvin') -and
    ($tabIds -contains 'bimmerwork') -and
    ($tabIds -contains 'bidcars')
  )
  Check 'settings: every tab has a site master key' ($tabsWithoutMaster.Count -eq 0) ($tabsWithoutMaster -join ', ')
  Check 'settings: site master keys have defaults' ($unknownMasterKeys.Count -eq 0) ($unknownMasterKeys -join ', ')
  Check 'settings: site master keys are unique' ($dupMasterKeys.Count -eq 0) ($dupMasterKeys -join ', ')
  Check 'settings: site master keys are not feature rows' ($rowMasterCollisions.Count -eq 0) ($rowMasterCollisions -join ', ')
  Check 'settings: realoem, decvin, bimmerwork and bidcars site master keys' (
    ($tabMasterByTab['realoem'] -eq 'realoem_master') -and
    ($tabMasterByTab['decvin'] -eq 'decvin_master') -and
    ($tabMasterByTab['bimmerwork'] -eq 'bimmerwork_master') -and
    ($tabMasterByTab['bidcars'] -eq 'bidcars_master')
  )
  Check 'settings: report action lives in realoem tab' ($tabActions -contains 'report')
  Check 'settings: croxy action lives in decvin tab' ($tabActions -contains 'croxy')
  Check 'settings: bidcars action lives in bidcars tab' ($tabActions -contains 'bidcars')
  Check 'settings: decvin and bimmerwork tabs have auction photo switches' (
    @($keys) -contains 'decvin_auction' -and @($tabKeys) -contains 'decvin_auction' -and
    @($keys) -contains 'bimmerwork_auction' -and @($tabKeys) -contains 'bimmerwork_auction' -and
    @($tabKeys) -contains 'bidcars_save'
  )

  $decvinTab = @($settings.tabs | Where-Object { $_.id -eq 'decvin' })[0]
  $spoiler = if ($decvinTab) { $decvinTab.spoiler } else { $null }
  $spoilerLinkCount = 0
  $badSpoilerLinks = @()
  if ($spoiler) {
    foreach ($group in @($spoiler.groups)) {
      foreach ($link in @($group.links)) {
        $spoilerLinkCount++
        if (-not $link.label -or ($link.url -notmatch '^https://')) { $badSpoilerLinks += "$($link.url)" }
      }
    }
  }
  Check 'settings: decvin tab has proxy spoiler with https links' (
    ($null -ne $spoiler) -and ($spoilerLinkCount -ge 10) -and ($badSpoilerLinks.Count -eq 0)
  ) ($badSpoilerLinks -join ', ')
  Check 'settings: options page has tabs containers' (($optionsHtml -match 'id="tabs"') -and ($optionsHtml -match 'id="panels"'))
  Check 'settings: options header shows only version' (
    ($optionsHtml -match '<span id="ver"></span>') -and
    ($optionsHtml -notmatch 'realoem\.com') -and
    ($optionsHtml -notmatch 'dec\.vin')
  )
  Check 'settings: options page loads options.js' ($optionsHtml -match 'src="options\.js"')
  Check 'settings: options page loads its css' ($optionsHtml -match 'href="options\.css"')
  Check 'settings: options.js waits for the settings' ($optionsJs -match '__ROE_SETTINGS')
  Check 'settings: options.js renders tabs from settings' ($optionsJs -match 'SETTINGS\.tabs')
  Check 'settings: options.js renders per-site master switches' (
    ($optionsJs -match 'makeSiteMaster') -and
    ($optionsJs -match 'site-master') -and
    ($optionsJs -match 'site-features') -and
    ($optionsJs -match 'siteMasterHints') -and
    ($optionsJs -match 'masterKey')
  )
  Check 'settings: options.js renders proxy spoiler' (
    ($optionsJs -match 'tab\.spoiler') -and
    ($optionsJs -match 'makeSpoiler') -and
    ($optionsJs -match "details") -and
    ($optionsJs -match "target = '_blank'") -and
    ($optionsJs -match 'noopener noreferrer')
  )
  Check 'settings: options.css styles proxy spoiler' (
    ($optionsCss -match '\.spoiler') -and ($optionsCss -match '\.spoiler-links')
  )

  $popup = [System.IO.File]::ReadAllText((Join-Path $root 'popup.html'), $utf8)
  $popupSwitches = ([regex]::Matches($popup, 'class="switch"')).Count
  $popupFeatureIds = @($keys | Where-Object { $_ -ne 'master' } |
    Where-Object { $popup -match ('id="' + [regex]::Escape($_) + '"') })
  Check 'settings: popup has only master switch' (
    ($popupSwitches -eq 1) -and ($popup -match 'id="master"') -and ($popupFeatureIds.Count -eq 0)
  )
  Check 'settings: popup has options button' (
    ($popup -match '<button[^>]*id="settings"[^>]*>[^<]+</button>')
  )
  Check 'settings: options has theme toggle' ($optionsHtml -match 'id="theme"')
  Check 'settings: popup and options load theme.js' (
    ($popup -match 'src="theme\.js"') -and ($optionsHtml -match 'src="theme\.js"')
  )
  Check 'settings: popup header shows only version' (
    ($popup -match '<span id="ver"></span>') -and
    ($popup -notmatch 'realoem\.com') -and
    ($popup -notmatch 'dec\.vin')
  )
  $popupJs = [System.IO.File]::ReadAllText((Join-Path $root 'popup.js'), $utf8)
  Check 'settings: options button opens options page' (
    ($popupJs -match 'openOptionsPage') -and ($popupJs -match 'options\.html')
  )
  Check 'settings: popup routes options to active site tab' (
    ($popupJs -match 'chrome\.tabs\.query') -and
    ($popupJs -match 'siteTabFromUrl') -and
    ($popupJs -match 'realoem') -and
    ($popupJs -match 'decvin') -and
    ($popupJs -match 'bimmerwork') -and
    ($popupJs -match 'bidcars') -and
    ($popupJs -match '\?tab=')
  )
  Check 'settings: activeTab permission declared for popup routing' (
    @($manifest.permissions) -contains 'activeTab'
  )

  $content = [System.IO.File]::ReadAllText((Join-Path $root 'content.js'), $utf8)
  $missingAttrs = @($settings.catalog | Where-Object { $content -notmatch ('data-roe-' + [regex]::Escape($_)) })
  Check 'settings: content wrapper has catalog attrs' ($missingAttrs.Count -eq 0) ($missingAttrs -join ', ')

  $gateJsPath = Join-Path $root 'gate.js'
  $gateJs = if (Test-Path $gateJsPath) { [System.IO.File]::ReadAllText($gateJsPath, $utf8) } else { '' }
  Check 'settings: gate.js honors realoem site master' (
    ($gateJs -match '__ROE_SITE_KEYS') -and
    ($gateJs -match '\.realoem') -and
    ($gateJs -match 'settings\[SITE_KEY\]')
  )
  Check 'settings: decvin.js honors decvin site master' (
    ($decvinSrc -match '__ROE_SITE_KEYS') -and
    ($decvinSrc -match '\.decvin') -and
    ($decvinSrc -match 'settings\[SITE_KEY\]')
  )
}

# --- catalog gating -----------------------------------------------------------
$catalogKeys = if ($settings) { @($settings.catalog) } else { @() }
$allOff = 'var r=document.documentElement;' + (($catalogKeys | ForEach-Object { 'r.setAttribute("data-roe-' + $_ + '","off");' }) -join '')
$xrefOff = 'var r=document.documentElement;r.setAttribute("data-roe-xref","off");'
$catalogOff = 'var r=document.documentElement;r.setAttribute("data-roe-catalog","off");'

Start-CatalogCase 'showparts-on' 'showparts'
Start-CatalogCase 'showparts-off' 'showparts' $allOff
Start-CatalogCase 'showparts-disabled' 'showparts' $catalogOff
Start-CatalogCase 'partxref-on' 'partxref'
Start-CatalogCase 'partxref-xref-off' 'partxref' $xrefOff

$r = Wait-CatalogCase 'showparts-on' 'showparts'
Check 'catalog on/showparts: buttons' ($r.btns -gt 0)
Check 'catalog on/showparts: codes delinked' ($r.links -eq 0)
Check 'catalog on/showparts: states highlighted' ($r.yes -gt 0)
Check 'catalog on/showparts: SSAP object' ($r.ssap -eq 'object')

$r = Wait-CatalogCase 'showparts-off' 'showparts'
Check 'catalog off/showparts: no buttons' ($r.btns -eq 0)
Check 'catalog off/showparts: links intact' ($r.links -gt 0)
Check 'catalog off/showparts: no highlighting' ($r.yes -eq 0)
Check 'catalog off/showparts: SSAP object' ($r.ssap -eq 'object')

$r = Wait-CatalogCase 'showparts-disabled' 'showparts'
Check 'catalog disabled/showparts: no buttons' ($r.btns -eq 0)
Check 'catalog disabled/showparts: SSAP undefined' ($r.ssap -eq 'undefined')

$r = Wait-CatalogCase 'partxref-on' 'partxref'
Check 'catalog on/partxref: table built' ($r.rgw -gt 0)

$r = Wait-CatalogCase 'partxref-xref-off' 'partxref'
Check 'catalog off/partxref: no table' ($r.rgw -eq 0)

# --- network rules (declarativeNetRequest) -----------------------------------
$dnr = $manifest.declarative_net_request
Check 'dnr: permission declared' (@($manifest.permissions) -contains 'declarativeNetRequest')
Check 'dnr: rules declared' ($dnr -and @($dnr.rule_resources).Count -gt 0)
if ($dnr -and @($dnr.rule_resources).Count -gt 0) {
  $rulesRelative = @($dnr.rule_resources)[0].path
  $rulesPath = Join-Path $root $rulesRelative

  Check 'dnr: rules file exists' (Test-Path $rulesPath)
  if (Test-Path $rulesPath) {
    $rules = @([System.IO.File]::ReadAllText($rulesPath, $utf8) | ConvertFrom-Json)
    Check 'dnr: rules parse as a list' ($rules.Count -gt 0)

    $malformed = @($rules | Where-Object { $null -eq $_.id -or $null -eq $_.action -or $null -eq $_.condition })
    Check 'dnr: every rule has id/action/condition' ($malformed.Count -eq 0)

    $scoped = @($rules | Where-Object { -not $_.condition.initiatorDomains })
    Check 'dnr: rules scoped to realoem' ($scoped.Count -eq 0)

    $adthrive = @($rules | Where-Object {
      (@($_.condition.requestDomains) -contains 'adthrive.com') -or
      ($_.condition.regexFilter -match 'rapt-i-')
    })
    Check 'dnr: adthrive/raptive blocked' ($adthrive.Count -gt 0)
  }
}

# --- options page ad report ---------------------------------------------------
if (-not $optionsHtml) {
  $optionsHtml = if ($optionsFull -and (Test-Path $optionsFull)) {
    [System.IO.File]::ReadAllText($optionsFull, $utf8)
  } else {
    ''
  }
}
if (-not $optionsJs) {
  $optionsJs = if (Test-Path (Join-Path $root 'options.js')) {
    [System.IO.File]::ReadAllText((Join-Path $root 'options.js'), $utf8)
  } else {
    ''
  }
}
$actionsJsPath = Join-Path $root 'options-actions.js'
$actionsJs = if (Test-Path $actionsJsPath) {
  [System.IO.File]::ReadAllText($actionsJsPath, $utf8)
} else {
  ''
}
Check 'report: realoem tab action declared' ($tabActions -contains 'report')
Check 'report: options actions handle report' (($actionsJs -match 'roe:report') -and ($actionsJs -match 'runAdReport'))
Check 'croxy: options actions handle permission action' (
  ($actionsJs -match 'permissions\.request') -and
  ($actionsJs -match 'permissions\.remove') -and
  ($actionsJs -match 'croxy:\s*toggleCroxy') -and
  ($actionsJs -match 'bidcars:\s*toggleBidcars') -and
  ($actionsJs -match '\*://\*\.bid\.cars/\*') -and
  ($actionsJs -match 'https://mercury\.bid\.cars/\*') -and
  ($actionsJs -match 'initPermissions')
)
Check 'options: actions extracted into options-actions.js' (
  ($optionsHtml -match 'src="options-actions\.js"') -and
  ($actionsJs -match '__ROE_OPTIONS_ACTIONS') -and
  ($optionsJs -match '__ROE_OPTIONS_ACTIONS') -and
  ($optionsJs -notmatch 'chrome\.permissions') -and
  ($optionsJs -notmatch 'roe:report')
)

# --- release plumbing ---------------------------------------------------------
Check 'release: update_url points to the repository' (
  $manifest.update_url -eq 'https://github.com/bellioz/ssap-helper/releases/latest/download/updates.xml'
)
Check 'release: workflow exists' (Test-Path (Join-Path $repo '.github\workflows\release.yml'))

# --- packaging ----------------------------------------------------------------
& (Join-Path $root 'pack.ps1') | Out-Host

$version = $manifest.version
$zipPath = Join-Path $repo "dist\SSAP-Helper-$version.zip"
Check 'pack: zip exists' (Test-Path $zipPath)
if (Test-Path $zipPath) {
  Add-Type -AssemblyName System.IO.Compression.FileSystem
  $archive = [System.IO.Compression.ZipFile]::OpenRead($zipPath)
  $names = @($archive.Entries | ForEach-Object { $_.FullName })
  $archive.Dispose()

  . (Join-Path $root 'tools\runtime-files.ps1')
  $expected = @(Get-ExtensionRuntimeFiles -Root $root -Manifest $manifest -Encoding $utf8)

  $requiredRuntime = @(
    'manifest.json',
    'popup.html', 'options.html', 'generations.html',
    'popup.js', 'options.js', 'options-actions.js',
    'settings.js', 'content-style.js', 'option-search.js',
    'auction.js', 'bidcars.js',
    'generations-data.js', 'generations.js', 'rules/ads.json'
  )
  $missingRequired = @($requiredRuntime | Where-Object { $expected -notcontains $_ })
  Check 'pack: runtime file collector covers HTML/assets' ($missingRequired.Count -eq 0) ($missingRequired -join ', ')

  $missing = @($expected | Where-Object { $names -notcontains $_ })
  Check 'pack: every manifest file inside' ($missing.Count -eq 0) ($missing -join ', ')

  $unexpected = @($names | Where-Object { $expected -notcontains $_ })
  Check 'pack: no unexpected files' ($unexpected.Count -eq 0) ($unexpected -join ', ')

  Check 'pack: no sources or scripts' (
    ($names -notcontains 'build.ps1') -and
    ($names -notcontains 'pack.ps1') -and
    ($names -notcontains 'README.md') -and
    ($names -notcontains 'filters/realoem.txt')
  )
}

# --- Chrome Web Store package -------------------------------------------------
& (Join-Path $root 'pack.ps1') -Store | Out-Host
$storeZipPath = Join-Path $repo "dist\SSAP-Helper-$version-store.zip"
Check 'pack store: zip exists' (Test-Path $storeZipPath)
if (Test-Path $storeZipPath) {
  $storeArchive = [System.IO.Compression.ZipFile]::OpenRead($storeZipPath)
  try {
    $storeNames = @($storeArchive.Entries | ForEach-Object { $_.FullName })
    $storeManifestEntry = $storeArchive.GetEntry('manifest.json')
    $storeReader = New-Object System.IO.StreamReader($storeManifestEntry.Open(), $utf8)
    try {
      $storeManifest = $storeReader.ReadToEnd() | ConvertFrom-Json
    } finally {
      $storeReader.Dispose()
    }
  } finally {
    $storeArchive.Dispose()
  }

  . (Join-Path $root 'tools\runtime-files.ps1')
  $expectedStore = @(Get-ExtensionRuntimeFiles -Root $root -Manifest $manifest -Encoding $utf8)
  $missingStore = @($expectedStore | Where-Object { $storeNames -notcontains $_ })
  $extraStore = @($storeNames | Where-Object { $expectedStore -notcontains $_ })

  Check 'pack store: update_url removed' (-not ($storeManifest.PSObject.Properties.Name -contains 'update_url'))
  Check 'pack store: description fits 132-char limit' (
    ([string]$storeManifest.description).Length -gt 0 -and ([string]$storeManifest.description).Length -le 132
  ) "length $(([string]$storeManifest.description).Length)"
  Check 'pack store: version matches' ($storeManifest.version -eq $version)
  Check 'pack store: every runtime file inside' ($missingStore.Count -eq 0) ($missingStore -join ', ')
  Check 'pack store: no unexpected files' ($extraStore.Count -eq 0) ($extraStore -join ', ')
  Check 'pack store: has 128px icon' ($storeNames -contains 'icons/icon-128.png')
}

if (-not $KeepTemp) { Remove-Item $temp -Recurse -Force -ErrorAction SilentlyContinue }

if ($script:fail -gt 0) {
  Write-Host "FAILED: $script:fail"
  exit 1
}
Write-Host 'ALL TESTS PASS'
