#Requires -Version 5.1
<#
  Builds the extension payload:

    1. src/{common,market,showparts}.js -> content.js (UTF-8, no BOM; modules
                                                concatenated in one IIFE and
                                                wrapped with catalog on/off gates)
    2. src/ad-sizes.js         -> ad-sizes.js + ad-sizes-main.js (separate
                                                filenames for isolated and MAIN
                                                worlds: Chromium deduplicates
                                                the same content-script path
                                                across worlds)
    3. settings.json           -> settings.js  (single settings schema)
    4. filters/*.txt           -> filters.css  (uBlock cosmetic rules)
    5. filters.css + site.css  -> styles.js    (CSS text for the settings gate)

  Version is taken from manifest.json by pack.ps1; build.ps1 does not touch it.

  Usage:  powershell -ExecutionPolicy Bypass -File build.ps1
#>
$ErrorActionPreference = 'Stop'

$root = Split-Path -Parent $MyInvocation.MyCommand.Path
$utf8 = New-Object System.Text.UTF8Encoding($false)

# --- version constants must match manifest.json -------------------------------
$manifestPath = Join-Path $root 'manifest.json'
if (-not (Test-Path $manifestPath)) { throw "manifest.json not found: $manifestPath" }
$manifest = [System.IO.File]::ReadAllText($manifestPath, $utf8) | ConvertFrom-Json
$version = $manifest.version
if (-not $version) { throw "manifest.json: version is required" }
foreach ($relative in @('src\common.js', 'decvin.js')) {
  $file = Join-Path $root $relative
  $code = [System.IO.File]::ReadAllText($file, $utf8)
  if (-not $code.Contains("var VERSION = '$version';")) {
    throw "$relative`: VERSION must match manifest.json ($version)"
  }
}

# --- src/{common,market,showparts}.js -> content.js ---------------------------
$srcDir = Join-Path $root 'src'
$dst = Join-Path $root 'content.js'
$moduleFiles = @('common.js', 'market.js', 'showparts.js')
$moduleTexts = @()
foreach ($name in $moduleFiles) {
  $file = Join-Path $srcDir $name
  if (-not (Test-Path $file)) { throw "Content source module not found: $file" }
  $moduleTexts += [System.IO.File]::ReadAllText($file, $utf8).TrimEnd()
}
$text = "(function () {`n  'use strict';`n`n" +
  ($moduleTexts -join "`n`n") + "`n})();`n"

# --- src/ad-sizes.js -> ad-sizes.js + ad-sizes-main.js ------------------------
$adSizesSrc = Join-Path $root 'src\ad-sizes.js'
if (-not (Test-Path $adSizesSrc)) { throw "ad-sizes source not found: $adSizesSrc" }
$adSizesText = [System.IO.File]::ReadAllText($adSizesSrc, $utf8)
foreach ($name in @('ad-sizes.js', 'ad-sizes-main.js')) {
  [System.IO.File]::WriteAllText((Join-Path $root $name), $adSizesText, $utf8)
}
Write-Host "ad-sizes.js / ad-sizes-main.js updated"

# --- settings.json -> settings.js (single source for gate/popup/build) --------
$settingsPath = Join-Path $root 'settings.json'
if (-not (Test-Path $settingsPath)) { throw "settings.json not found: $settingsPath" }
$settingsText = [System.IO.File]::ReadAllText($settingsPath, $utf8)
$settings = $settingsText | ConvertFrom-Json

# --- validate settings.json (boundary: bad schema fails the build) ------------
if (-not $settings.defaults) { throw "settings.json: defaults is required" }
$defaultNames = @($settings.defaults.PSObject.Properties.Name)
if ($defaultNames -notcontains 'master') { throw "settings.json: defaults.master is required" }
if (-not $settings.cssKey) { throw "settings.json: cssKey is required" }
if ($defaultNames -notcontains $settings.cssKey) { throw "settings.json: cssKey '$($settings.cssKey)' has no default" }

$catalogKeys = @($settings.catalog)
if ($catalogKeys.Count -eq 0) { throw "settings.json: catalog must not be empty" }
if ($catalogKeys -contains 'master') { throw "settings.json: master cannot be a catalog feature" }
if ($catalogKeys -contains $settings.cssKey) { throw "settings.json: cssKey cannot be a catalog feature" }
foreach ($key in $catalogKeys) {
  if ($defaultNames -notcontains $key) { throw "settings.json: catalog key '$key' has no default" }
}

# Вкладки страницы настроек: каждый ключ (кроме master) должен жить ровно
# в одной вкладке; у каждой площадки свой мастер-переключатель masterKey.
# Новая площадка добавляется записью в tabs.
if (-not $settings.tabs) { throw "settings.json: tabs is required" }
$tabs = @($settings.tabs)
$tabIds = New-Object 'System.Collections.Generic.HashSet[string]'
$siteMasterKeys = New-Object 'System.Collections.Generic.HashSet[string]'
foreach ($tab in $tabs) {
  if (-not $tab.id -or $tab.id -notmatch '^[a-z0-9_-]+$') {
    throw "settings.json: tab id must match [a-z0-9_-]+"
  }
  if (-not $tabIds.Add($tab.id)) { throw "settings.json: duplicate tab id '$($tab.id)'" }
  if (-not $tab.title) { throw "settings.json: tab '$($tab.id)' has no title" }
  if (-not $tab.masterKey) { throw "settings.json: tab '$($tab.id)' has no masterKey" }
  if ($tab.masterKey -notmatch '^[a-z][a-z0-9_]*$') {
    throw "settings.json: tab '$($tab.id)' masterKey must match [a-z][a-z0-9_]*"
  }
  if ($tab.masterKey -eq 'master') { throw "settings.json: master cannot be a tab masterKey" }
  if ($tab.masterKey -eq $settings.cssKey) {
    throw "settings.json: cssKey cannot be a tab masterKey"
  }
  if ($defaultNames -notcontains $tab.masterKey) {
    throw "settings.json: tab '$($tab.id)' masterKey '$($tab.masterKey)' has no default"
  }
  if (-not $siteMasterKeys.Add($tab.masterKey)) {
    throw "settings.json: duplicate tab masterKey '$($tab.masterKey)'"
  }
}
foreach ($key in $catalogKeys) {
  if ($siteMasterKeys.Contains($key)) {
    throw "settings.json: site master '$key' cannot be a catalog feature"
  }
}

$tabKeys = New-Object 'System.Collections.Generic.HashSet[string]'
foreach ($tab in $tabs) {
  $sections = @($tab.sections)
  if ($sections.Count -eq 0) { throw "settings.json: tab '$($tab.id)' has no sections" }
  foreach ($section in $sections) {
    foreach ($row in @($section.rows)) {
      if (-not $row.key) { throw "settings.json: tab '$($tab.id)' has a row without key" }
      if ($row.key -eq 'master' -or $siteMasterKeys.Contains($row.key)) {
        throw "settings.json: master cannot be a tab row"
      }
      if ($defaultNames -notcontains $row.key) {
        throw "settings.json: tab '$($tab.id)' key '$($row.key)' has no default"
      }
      if (-not $tabKeys.Add($row.key)) {
        throw "settings.json: key '$($row.key)' is listed in several tabs"
      }
      if (-not $row.title) {
        throw "settings.json: tab '$($tab.id)' key '$($row.key)' has no title"
      }
    }
  }
  if ($tab.actions) {
    foreach ($action in @($tab.actions)) {
      if (-not $action.id -or -not $action.label) {
        throw "settings.json: tab '$($tab.id)' action requires id and label"
      }
    }
  }
  if ($tab.spoiler) {
    if (-not $tab.spoiler.title) {
      throw "settings.json: tab '$($tab.id)' spoiler requires title"
    }
    $spoilerLinks = 0
    foreach ($group in @($tab.spoiler.groups)) {
      foreach ($link in @($group.links)) {
        if (-not $link.label -or -not $link.url) {
          throw "settings.json: tab '$($tab.id)' spoiler link requires label and url"
        }
        if ($link.url -notmatch '^https://') {
          throw "settings.json: tab '$($tab.id)' spoiler link must be https: $($link.url)"
        }
        $spoilerLinks++
      }
    }
    if ($spoilerLinks -eq 0) {
      throw "settings.json: tab '$($tab.id)' spoiler has no links"
    }
  }
}
foreach ($name in $defaultNames) {
  if ($name -eq 'master') { continue }
  if ($siteMasterKeys.Contains($name)) { continue }
  if (-not $tabKeys.Contains($name)) {
    throw "settings.json: default '$name' is not placed in any tab"
  }
}

$siteKeyLines = (@($tabs | ForEach-Object { "  '$($_.id)': '$($_.masterKey)'" }) -join ",`n")
$settingsJs = "/* Generated by build.ps1 from settings.json - do not edit by hand. */`n" +
  "self.__ROE_SETTINGS = " + $settingsText.Trim() + ";`n" +
  "self.__ROE_SITE_KEYS = {`n" + $siteKeyLines + "`n};`n"
[System.IO.File]::WriteAllText((Join-Path $root 'settings.js'), $settingsJs, $utf8)

# Catalog features are toggled by gate.js through data-roe-* attributes.
# content.js runs in the MAIN world and has no chrome.storage access of its
# own, so the wrapper publishes the flags and skips the whole script when
# every catalog feature is off. gate.js marks data-roe-ready=pending until
# the async storage read finishes, so content.js waits for the real state
# instead of running on missing attributes.
$featureLines = (@($settings.catalog | ForEach-Object { "      ${_}: on('data-roe-$_')" }) -join ",`n")
$gateOpen = "(function () {`n" +
  "  function boot() {`n" +
  "    var root = document.documentElement;`n" +
  "    var on = function (name) { return root.getAttribute(name) !== 'off'; };`n" +
  "    window.__ROE_FEATURES = {`n" + $featureLines + "`n    };`n" +
  "    if (!on('data-roe-catalog')) return;`n`n"
$gateClose = "`n  }`n`n" +
  "  var root = document.documentElement;`n" +
  "  if (root && root.getAttribute('data-roe-ready') === 'pending') {`n" +
  "    var settled = false;`n" +
  "    var observer = null;`n" +
  "    var fallback = null;`n" +
  "    var run = function () {`n" +
  "      if (settled) return;`n" +
  "      settled = true;`n" +
  "      if (observer) observer.disconnect();`n" +
  "      if (fallback) clearTimeout(fallback);`n" +
  "      boot();`n" +
  "    };`n" +
  "    observer = new MutationObserver(function () {`n" +
  "      if (root.getAttribute('data-roe-ready') !== 'pending') run();`n" +
  "    });`n" +
  "    observer.observe(root, { attributes: true, attributeFilter: ['data-roe-ready'] });`n" +
  "    fallback = setTimeout(run, 3000);`n" +
  "  } else {`n" +
  "    boot();`n" +
  "  }`n" +
  "})();`n"
[System.IO.File]::WriteAllText($dst, $gateOpen + $text + $gateClose, $utf8)

Write-Host "content.js updated"

# --- uBlock cosmetic filters -> filters.css -----------------------------------
$filterDir  = Join-Path $root 'filters'
$filterList = @(Get-ChildItem -Path $filterDir -Filter '*.txt' -File | Sort-Object Name)
if ($filterList.Count -eq 0) { throw "No filter lists in $filterDir" }

$cssDst    = Join-Path $root 'filters.css'

$selectors = New-Object 'System.Collections.Generic.List[string]'
$seen      = New-Object 'System.Collections.Generic.HashSet[string]'
$excluded  = New-Object 'System.Collections.Generic.HashSet[string]'
$warnings  = New-Object 'System.Collections.Generic.List[string]'

foreach ($file in $filterList) {
foreach ($line in [System.IO.File]::ReadAllLines($file.FullName, $utf8)) {
  $l = $line.Trim()
  if ($l -eq '' -or $l.StartsWith('!')) { continue }

  $sepIdx = -1
  $sep = ''
  foreach ($cand in @('#@#', '#?#', '##')) {
    $i = $l.IndexOf($cand)
    if ($i -ge 0) { $sepIdx = $i; $sep = $cand; break }
  }

  if ($sepIdx -lt 0) {
    if ($l -match '^(\|\|?|\*)') { $warnings.Add("$($file.Name): network rule skipped (needs declarativeNetRequest): $l") }
    else { $warnings.Add("$($file.Name): unrecognised line skipped: $l") }
    continue
  }

  $domains = $l.Substring(0, $sepIdx)
  $sel     = $l.Substring($sepIdx + $sep.Length).Trim()

  # the extension only runs on realoem.com, so other domains are ignored
  $foreign = @($domains.Split(',') | ForEach-Object { $_.Trim() } |
    Where-Object { $_ -ne '' -and $_ -notmatch '(^|\.)realoem\.com$' })
  if ($foreign.Count -gt 0) { $warnings.Add("$($file.Name): foreign domain skipped: $l"); continue }

  if ($sep -eq '#@#') { [void]$excluded.Add($sel); continue }
  if ($sep -eq '#?#') { $warnings.Add("$($file.Name): procedural filter skipped (CSS cannot express it): $l"); continue }
  if ($sel.StartsWith('+js(') -or
      $sel -match ':(has-text|matches-css|matches-attr|matches-path|xpath|upward|remove|style|watch-attr)\(') {
    $warnings.Add("$($file.Name): unsupported cosmetic operator skipped: $l"); continue
  }

  # filters.css is the "ads" feature; promo/decluttering rules live in
  # site.css so the two popup switches stay independent.
  if ($sel -notmatch '(?i)(adthrive|mrec|leaderboard|gad-|adslot|ad-slot|advert|google_ads|adsbygoogle|gpt-ad|ecs-tuning)') { continue }

  if ($seen.Add($sel)) { $selectors.Add($sel) }
}
}

$out = New-Object 'System.Collections.Generic.List[string]'
$out.Add('/* Generated by build.ps1 from filters/*.txt - do not edit by hand. */')
$out.Add('')
$kept = 0
foreach ($s in $selectors) {
  if ($excluded.Contains($s)) { continue }
  $out.Add("$s { display: none !important; }")
  $kept++
}
[System.IO.File]::WriteAllText($cssDst, (($out -join "`n") + "`n"), $utf8)

Write-Host "filters.css updated, $kept cosmetic selectors"
foreach ($w in $warnings) { Write-Warning $w }

# --- CSS text -> styles.js (used by gate.js) ----------------------------------
$siteCss    = [System.IO.File]::ReadAllText((Join-Path $root 'site.css'), $utf8)
$filtersCss = [System.IO.File]::ReadAllText($cssDst, $utf8)

$stylesJs = @(
  '/* Generated by build.ps1 from filters.css and site.css - do not edit by hand. */',
  'self.__RO_STYLES = {',
  '  filters: ' + (ConvertTo-Json $filtersCss -Compress) + ',',
  '  site: ' + (ConvertTo-Json $siteCss -Compress),
  '};',
  ''
) -join "`n"
[System.IO.File]::WriteAllText((Join-Path $root 'styles.js'), $stylesJs, $utf8)

Write-Host "styles.js updated"
