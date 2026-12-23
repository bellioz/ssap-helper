#Requires -Version 5.1
<#
  Smoke test of the real unpacked extension in a browser that supports
  --load-extension (Microsoft Edge or Playwright Chromium; branded Google
  Chrome no longer allows it).

  Serves tests/smoke/ locally, maps realoem.com/dec.vin/bimmer.work to
  127.0.0.1 via --host-resolver-rules and drives one browser tab through all
  fixtures in sequence (showparts -> partxref -> dec.vin -> bimmer.work).
  Each fixture waits in real time for the extension, reports its JSON probe
  result to the local server and navigates to the next fixture. Checks DOM
  effects of every content-script entry (isolated + MAIN worlds) plus
  extension console errors.
#>
param([switch]$KeepTemp)

$ErrorActionPreference = 'Stop'
$testsRoot = Split-Path -Parent $MyInvocation.MyCommand.Path
$root = Split-Path -Parent $testsRoot
$fixtures = Join-Path $testsRoot 'smoke'
$utf8 = New-Object System.Text.UTF8Encoding($false)
$temp = Join-Path $env:TEMP 'ssap-helper-smoke'

Remove-Item $temp -Recurse -Force -ErrorAction SilentlyContinue
New-Item -ItemType Directory -Force $temp | Out-Null
$resultsDir = Join-Path $temp 'results'
New-Item -ItemType Directory -Force $resultsDir | Out-Null

$script:fail = 0
function Check {
  param([string]$Name, [bool]$Condition, [string]$Detail = '')
  if ($Condition) {
    Write-Host "[OK]   smoke: $Name"
  } else {
    Write-Host "[FAIL] smoke: $Name $Detail"
    $script:fail++
  }
}

function Find-Browser {
  $candidates = @()
  if ($env:SSAP_SMOKE_BROWSER) { $candidates += $env:SSAP_SMOKE_BROWSER }
  # Branded Google Chrome no longer honors --load-extension, so prefer Edge
  # and Playwright's Chromium build.
  $candidates += @(
    "${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe",
    "$env:ProgramFiles\Microsoft\Edge\Application\msedge.exe"
  )
  $playwrightDir = Join-Path $env:LOCALAPPDATA 'ms-playwright'
  if (Test-Path $playwrightDir) {
    Get-ChildItem $playwrightDir -Directory -Filter 'chromium-*' -ErrorAction SilentlyContinue |
      Sort-Object Name -Descending |
      ForEach-Object { $candidates += (Join-Path $_.FullName 'chrome-win64\chrome.exe') }
  }
  $candidates += @(
    "$env:ProgramFiles\Google\Chrome\Application\chrome.exe",
    "${env:ProgramFiles(x86)}\Google\Chrome\Application\chrome.exe",
    "$env:LocalAppData\Google\Chrome\Application\chrome.exe"
  )
  return @($candidates | Where-Object { $_ -and (Test-Path $_) } | Select-Object -First 1)[0]
}

function Read-TextShared {
  param([string]$Path)
  if (-not (Test-Path -LiteralPath $Path)) { return '' }
  for ($attempt = 0; $attempt -lt 40; $attempt++) {
    try {
      $stream = [System.IO.File]::Open($Path, [System.IO.FileMode]::Open,
        [System.IO.FileAccess]::Read, ([System.IO.FileShare]::ReadWrite -bor [System.IO.FileShare]::Delete))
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
  return ''
}

$browser = Find-Browser
if (-not $browser) {
  Write-Host '[FAIL] smoke: no Edge/Chromium browser supporting extension loading found'
  exit 1
}

$portProbe = New-Object System.Net.Sockets.TcpListener -ArgumentList @([System.Net.IPAddress]::Loopback, 0)
$portProbe.Start()
$port = $portProbe.LocalEndpoint.Port
$portProbe.Stop()

$serverScript = Join-Path $testsRoot 'smoke-server.ps1'
$server = Start-Process -FilePath 'powershell' -ArgumentList @(
  '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', $serverScript,
  '-Root', $fixtures, '-Port', $port, '-ResultsDir', $resultsDir
) -PassThru -WindowStyle Hidden

$script:smokeProcess = $null

function Start-SmokeBrowser {
  param([string]$Url)
  $profile = Join-Path $temp 'profile'
  $out = Join-Path $temp 'out.txt'
  $err = Join-Path $temp 'err.txt'
  $argLine = "--headless=new --disable-gpu --no-first-run --no-default-browser-check --disable-sync" +
    " --user-data-dir=`"$profile`"" +
    " --disable-extensions-except=`"$root`"" +
    " --load-extension=`"$root`"" +
    " --host-resolver-rules=`"MAP www.realoem.com 127.0.0.1, MAP dec.vin 127.0.0.1, MAP bimmer.work 127.0.0.1`"" +
    " --enable-logging=stderr `"$Url`""
  $p = Start-Process -FilePath $browser -ArgumentList $argLine -NoNewWindow -PassThru `
    -RedirectStandardOutput $out -RedirectStandardError $err
  $null = $p.Handle
  $script:smokeProcess = [pscustomobject]@{ Process = $p; Out = $out; Err = $err }
}

function Read-ResultFile {
  param([string]$Path)
  if (-not (Test-Path -LiteralPath $Path)) { return $null }
  try {
    $text = [System.IO.File]::ReadAllText($Path, $utf8)
    if (-not $text) { return $null }
    return ($text | ConvertFrom-Json)
  } catch {
    return $null
  }
}

function Wait-SmokeResults {
  param([string[]]$Names, [int]$TimeoutSeconds = 30)
  $results = @{}
  foreach ($n in $Names) { $results[$n] = $null }
  $deadline = [DateTime]::UtcNow.AddSeconds($TimeoutSeconds)
  while ([DateTime]::UtcNow -lt $deadline) {
    $remaining = 0
    foreach ($n in $Names) {
      if ($null -eq $results[$n]) {
        $file = Join-Path $resultsDir ($n + '.json')
        $parsed = Read-ResultFile $file
        if ($null -ne $parsed) { $results[$n] = $parsed } else { $remaining++ }
      }
    }
    if ($remaining -eq 0) { break }
    if ($script:smokeProcess.Process.HasExited) {
      Start-Sleep -Milliseconds 150
      foreach ($n in $Names) {
        if ($null -eq $results[$n]) {
          $parsed = Read-ResultFile (Join-Path $resultsDir ($n + '.json'))
          if ($null -ne $parsed) { $results[$n] = $parsed }
        }
      }
      break
    }
    Start-Sleep -Milliseconds 100
  }
  if ($script:smokeProcess -and -not $script:smokeProcess.Process.HasExited) {
    # Give console.log/stderr a moment to flush before stopping the browser.
    Start-Sleep -Milliseconds 150
    Stop-Process -Id $script:smokeProcess.Process.Id -Force -ErrorAction SilentlyContinue
    try { $script:smokeProcess.Process.WaitForExit(2000) | Out-Null } catch { }
  }
  return [pscustomobject]@{
    Results = $results
    Err = Read-TextShared $script:smokeProcess.Err
  }
}

function Test-NoExtensionErrors {
  param($Result)
  return ($Result.Err -notmatch '\[SSAP Helper\]') -and ($Result.Err -notmatch 'Uncaught ')
}

function Get-SmokeErrorDetail {
  param($Session)
  $lines = @($Session.Err -split "`n" | Where-Object {
    $_ -match 'SSAP|Uncaught|Extension error|Failed to load extension'
  } | Select-Object -First 3)
  if ($lines.Count -eq 0 -and $Session.Err -notmatch 'Extension error') { return '' }
  return ($lines -join ' | ')
}

try {
  $ready = $false
  for ($i = 0; $i -lt 50; $i++) {
    try {
      $probe = Invoke-WebRequest -Uri "http://127.0.0.1:$port/bmw/enUS/showparts.html" -UseBasicParsing -TimeoutSec 2
      if ($probe.StatusCode -eq 200) { $ready = $true; break }
    } catch { Start-Sleep -Milliseconds 100 }
  }
  if (-not $ready) { throw 'Smoke HTTP server did not start' }

  Start-SmokeBrowser "http://www.realoem.com:$port/bmw/enUS/showparts.html"
  $session = Wait-SmokeResults @('showparts', 'partxref', 'decvin', 'bimmerwork')
  $errorDetail = Get-SmokeErrorDetail $session

  Check 'extension: loads without manifest or rules errors' (
    ($session.Err -notmatch 'Extension error') -and
    ($session.Err -notmatch 'Failed to load extension') -and
    ($session.Err -notmatch 'not allowed in Google Chrome')
  ) $errorDetail

  # 1. realoem.com showparts: gate + ads (MAIN ad-sizes) + content.js
  $res = [pscustomobject]@{ Out = $session.Results['showparts']; Err = $session.Err }
  $out = $res.Out
  Check 'showparts: result received' ($null -ne $out) $errorDetail
  Check 'showparts: no extension console errors' (Test-NoExtensionErrors $res) $errorDetail
  Check 'showparts: gate injected styles and attributes' (
    $null -ne $out -and $out.ready -eq 'on' -and $out.css -eq 'on' -and $out.catalog -eq 'on' -and $out.styles -eq $true
  )
  Check 'showparts: MAIN ads hides ad slot and placeholder' (
    $null -ne $out -and $out.slot -eq 'none' -and $out.cloaked -eq 'none'
  )
  Check 'showparts: content script delinks codes and adds copy button' (
    $null -ne $out -and $out.ssap -eq 'object' -and $out.links -eq 0 -and
    $out.spans -eq 1 -and $out.btns -eq 1 -and $out.yes -eq 1
  )

  # 2. realoem.com partxref: grouped tables + direct button handler
  $res = [pscustomobject]@{ Out = $session.Results['partxref']; Err = $session.Err }
  $out = $res.Out
  Check 'partxref: result received' ($null -ne $out) $errorDetail
  Check 'partxref: no extension console errors' (Test-NoExtensionErrors $res) $errorDetail
  Check 'partxref: grouped table auto-built' (
    $null -ne $out -and $out.rgw -eq 1 -and $out.origTag -eq 'BUTTON'
  )
  Check 'partxref: show original toggles both ways' (
    $null -ne $out -and $out.firstUl -eq '' -and $out.firstRgw -eq 'none' -and
    $out.secondUl -eq 'none' -and $out.secondRgw -eq ''
  )

  # "Показано: 1 из 2" built from code points so Windows PowerShell 5.1 does
  # not depend on the script file encoding.
  $expectedCount = -join ([char[]]@(
    0x041F, 0x043E, 0x043A, 0x0430, 0x0437, 0x0430, 0x043D, 0x043E,
    0x003A, 0x0020, 0x0031, 0x0020, 0x0438, 0x0437, 0x0020, 0x0032
  ))

  # 3. dec.vin: isolated script + shared option search + promo cleanup
  $res = [pscustomobject]@{ Out = $session.Results['decvin']; Err = $session.Err }
  $out = $res.Out
  Check 'decvin: result received' ($null -ne $out) $errorDetail
  Check 'decvin: no extension console errors' (Test-NoExtensionErrors $res) $errorDetail
  Check 'decvin: search panel attached' ($null -ne $out -and $out.panel -eq $true)
  Check 'decvin: search panel opens focused' ($null -ne $out -and $out.focused -eq $true)
  Check 'decvin: promo blocks hidden' (
    $null -ne $out -and $out.promo -eq 'none' -and $out.promo2 -eq 'none'
  )
  Check 'decvin: search filters option rows' (
    $null -ne $out -and $out.visible -eq 1 -and $out.count -eq $expectedCount
  )
  Check 'decvin: matched fragment highlighted' (
    $null -ne $out -and $out.match -eq 'Xenon' -and
    $out.matchBg -ne '' -and $out.matchBg -ne 'rgba(0, 0, 0, 0)'
  )

  # 4. bimmer.work: isolated script + compact view + options search + cleanup
  $res = [pscustomobject]@{ Out = $session.Results['bimmerwork']; Err = $session.Err }
  $out = $res.Out
  Check 'bimmerwork: result received' ($null -ne $out) $errorDetail
  Check 'bimmerwork: no extension console errors' (Test-NoExtensionErrors $res) $errorDetail
  Check 'bimmerwork: search panel attached' ($null -ne $out -and $out.panel -eq $true)
  Check 'bimmerwork: search panel opens focused' ($null -ne $out -and $out.focused -eq $true)
  Check 'bimmerwork: promo rows hidden' (
    $null -ne $out -and $out.epic -eq 'none' -and $out.oem -eq 'none' -and $out.cv -eq 'none'
  )
  Check 'bimmerwork: compact view hides photo, German line and inline layout style' (
    $null -ne $out -and $out.photoCell -eq 'none' -and $out.german -eq 'none' -and $out.layout -eq $true
  )
  Check 'bimmerwork: search filters option rows' (
    $null -ne $out -and $out.visible -eq 1 -and $out.count -eq $expectedCount
  )
  Check 'bimmerwork: matched fragments highlighted' (
    $null -ne $out -and $out.match -eq 'Radio|Radio' -and
    $out.matchBg -ne '' -and $out.matchBg -ne 'rgba(0, 0, 0, 0)'
  )

  # 5. options.html and popup.html in the real extension (CDP)
  $pagesScript = Join-Path $testsRoot 'extension-pages-smoke.py'
  & python $pagesScript --browser $browser --extension $root --port $port `
    --results-dir $resultsDir --profile (Join-Path $temp 'profile-pages') --log-dir $temp
  Check 'pages: options/popup smoke passes' ($LASTEXITCODE -eq 0)
} finally {
  if ($script:smokeProcess -and -not $script:smokeProcess.Process.HasExited) {
    Stop-Process -Id $script:smokeProcess.Process.Id -Force -ErrorAction SilentlyContinue
  }
  if ($server -and -not $server.HasExited) {
    Stop-Process -Id $server.Id -Force -ErrorAction SilentlyContinue
  }
  if (-not $KeepTemp) {
    Remove-Item $temp -Recurse -Force -ErrorAction SilentlyContinue
  }
}

if ($script:fail -gt 0) {
  Write-Host "SMOKE FAILED: $($script:fail)"
  exit 1
}
Write-Host 'SMOKE PASS'
exit 0
