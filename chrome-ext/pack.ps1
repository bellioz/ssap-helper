#Requires -Version 5.1
<#
  Packages the extension into a single distributable file.

    dist/SSAP-Helper-<version>.zip   unzip -> chrome://extensions -> Load unpacked
    dist/SSAP-Helper-<version>.crx   optional, with -Crx

  Chrome cannot run an MV3 extension from a single JS file: it always needs a
  folder with manifest.json and its assets. The ZIP is that folder packed into
  one file; the CRX is the signed one-file installer (Chrome may refuse
  off-store CRX installs, Chromium/Edge are more permissive).

  Runtime files are taken from manifest.json (content scripts, popup, icons),
  so a new file only has to be declared in the manifest once.

  The signing key is kept in %LOCALAPPDATA%\SSAPHelper\pack-key.pem so
  repeated CRX builds keep the same extension ID. Set SSAP_PACK_KEY to a key
  path to use another key (CI release builds).

  Usage:  powershell -ExecutionPolicy Bypass -File pack.ps1 [-Crx]
#>
param(
  [switch]$Crx
)

$ErrorActionPreference = 'Stop'

$root = Split-Path -Parent $MyInvocation.MyCommand.Path
$utf8 = New-Object System.Text.UTF8Encoding($false)

# --- build first --------------------------------------------------------------
& (Join-Path $root 'build.ps1')

$manifest = [System.IO.File]::ReadAllText((Join-Path $root 'manifest.json'), $utf8) | ConvertFrom-Json
$version = $manifest.version

$dist = Join-Path (Split-Path -Parent $root) 'dist'
New-Item -ItemType Directory -Force $dist | Out-Null

# --- runtime files: everything manifest.json references ------------------------
$seen = New-Object 'System.Collections.Generic.HashSet[string]' ([System.StringComparer]::OrdinalIgnoreCase)
$files = New-Object 'System.Collections.Generic.List[string]'

function Add-RuntimeFile {
  param([string]$Relative)
  if (-not $Relative) { return }
  $normalized = $Relative -replace '\\', '/'
  if ($seen.Add($normalized)) { $files.Add($normalized) }
}

# HTML-страницы расширения (popup, options) подключают css/js/icons сами;
# в манифесте перечислена только страница, поэтому её ссылки собираются здесь.
function Add-HtmlAssets {
  param([string]$Relative)
  if (-not $Relative) { return }
  Add-RuntimeFile $Relative
  $source = Join-Path $root $Relative
  if (-not (Test-Path $source)) { return }
  $html = [System.IO.File]::ReadAllText($source, $utf8)
  $dir = Split-Path -Parent $Relative
  foreach ($match in [regex]::Matches($html, '(?:src|href)="([^"]+)"')) {
    $reference = $match.Groups[1].Value
    if ($reference -match '^(?:[a-z][a-z0-9+.-]*:|//|#)') { continue }
    $reference = ($reference.Split('?')[0]).Split('#')[0]
    $combined = if ($dir) { ($dir -replace '\\', '/') + '/' + $reference } else { $reference }
    Add-RuntimeFile $combined
  }
}

Add-RuntimeFile 'manifest.json'

foreach ($script in @($manifest.content_scripts)) {
  foreach ($file in @($script.js)) { Add-RuntimeFile $file }
  foreach ($file in @($script.css)) { Add-RuntimeFile $file }
}

if ($manifest.background -and $manifest.background.service_worker) {
  Add-RuntimeFile $manifest.background.service_worker
}

if ($manifest.action -and $manifest.action.default_popup) {
  Add-HtmlAssets $manifest.action.default_popup
}

$optionsRelative = if ($manifest.options_ui -and $manifest.options_ui.page) {
  $manifest.options_ui.page
} elseif ($manifest.options_page) {
  $manifest.options_page
} else {
  $null
}
if ($optionsRelative) {
  Add-HtmlAssets $optionsRelative
}

Add-HtmlAssets 'generations.html'

foreach ($property in @($manifest.icons.PSObject.Properties)) {
  Add-RuntimeFile $property.Value
}

if ($manifest.action -and $manifest.action.default_icon) {
  foreach ($property in @($manifest.action.default_icon.PSObject.Properties)) {
    Add-RuntimeFile $property.Value
  }
}

if ($manifest.declarative_net_request -and $manifest.declarative_net_request.rule_resources) {
  foreach ($resource in @($manifest.declarative_net_request.rule_resources)) {
    Add-RuntimeFile $resource.path
  }
}

# --- staging ------------------------------------------------------------------
$stage = Join-Path $env:TEMP "realoem-enhancer-pack-$version"
Remove-Item $stage -Recurse -Force -ErrorAction SilentlyContinue
New-Item -ItemType Directory -Force $stage | Out-Null

foreach ($relative in $files) {
  $source = Join-Path $root $relative
  if (-not (Test-Path $source)) { throw "Missing runtime file: $relative" }
  $destination = Join-Path $stage $relative
  $directory = Split-Path -Parent $destination
  if (-not (Test-Path $directory)) { New-Item -ItemType Directory -Force $directory | Out-Null }
  Copy-Item $source $destination -Force
}

# --- zip (forward slashes on every platform) ----------------------------------
$zip = Join-Path $dist "SSAP-Helper-$version.zip"
if (Test-Path $zip) { Remove-Item $zip -Force }
Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem

$stream = [System.IO.File]::Open($zip, [System.IO.FileMode]::Create)
$archive = New-Object System.IO.Compression.ZipArchive($stream, [System.IO.Compression.ZipArchiveMode]::Create)
try {
  foreach ($relative in $files) {
    $entry = $archive.CreateEntry($relative, [System.IO.Compression.CompressionLevel]::Optimal)
    $entryStream = $entry.Open()
    try {
      $bytes = [System.IO.File]::ReadAllBytes((Join-Path $stage $relative))
      $entryStream.Write($bytes, 0, $bytes.Length)
    } finally {
      $entryStream.Dispose()
    }
  }
} finally {
  $archive.Dispose()
  $stream.Dispose()
}
Write-Host "zip: $zip"

# --- crx ----------------------------------------------------------------------
if ($Crx) {
  $chrome = $null
  foreach ($candidate in @(
    "$env:ProgramFiles\Google\Chrome\Application\chrome.exe",
    "${env:ProgramFiles(x86)}\Google\Chrome\Application\chrome.exe",
    "$env:LocalAppData\Google\Chrome\Application\chrome.exe",
    "$env:ProgramFiles\Microsoft\Edge\Application\msedge.exe"
  )) {
    if ($candidate -and (Test-Path $candidate)) { $chrome = $candidate; break }
  }
  if (-not $chrome) { throw "Chrome/Edge not found; cannot build a CRX." }

  $key = $env:SSAP_PACK_KEY
  if (-not $key) {
    $keyDir = Join-Path $env:LocalAppData 'SSAPHelper'
    New-Item -ItemType Directory -Force $keyDir | Out-Null
    $key = Join-Path $keyDir 'pack-key.pem'
  }

  if (Test-Path $key) {
    & $chrome --pack-extension="$stage" --pack-extension-key="$key" --no-message-box | Out-Null
  } else {
    if ($env:SSAP_PACK_KEY) { throw "Signing key not found: $key" }
    & $chrome --pack-extension="$stage" --no-message-box | Out-Null
    $generated = "$stage.pem"
    if (-not (Test-Path $generated)) { throw "Chrome did not produce a signing key." }
    Move-Item $generated $key -Force
  }

  $crxSource = "$stage.crx"
  if (-not (Test-Path $crxSource)) { throw "Chrome did not produce a CRX." }

  $crxPath = Join-Path $dist "SSAP-Helper-$version.crx"
  if (Test-Path $crxPath) { Remove-Item $crxPath -Force }
  Copy-Item $crxSource $crxPath -Force
  Write-Host "crx: $crxPath"
  Write-Host "signing key: $key"
}

Remove-Item $stage -Recurse -Force -ErrorAction SilentlyContinue

Write-Host "done, version $version"
