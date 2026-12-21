#Requires -Version 5.1
<#
  Packages the extension into a single distributable file.

    dist/SSAP-Helper-<version>.zip         unzip -> chrome://extensions -> Load unpacked
    dist/SSAP-Helper-<version>.crx         optional, with -Crx
    dist/SSAP-Helper-<version>-store.zip   ready for Chrome Web Store upload, with -Store

  Chrome cannot run an MV3 extension from a single JS file: it always needs a
  folder with manifest.json and its assets. The ZIP is that folder packed into
  one file; the CRX is the signed one-file installer (Chrome may refuse
  off-store CRX installs, Chromium/Edge are more permissive).

  Runtime files are taken from manifest.json (content scripts, popup, icons),
  so a new file only has to be declared in the manifest once.

  The -Store package strips update_url (the Chrome Web Store manages updates
  itself) and validates the manifest description length (max 132 characters).
  It cannot be combined with -Crx.

  The signing key is kept in %LOCALAPPDATA%\SSAPHelper\pack-key.pem so
  repeated CRX builds keep the same extension ID. Set SSAP_PACK_KEY to a key
  path to use another key (CI release builds).

  Usage:  powershell -ExecutionPolicy Bypass -File pack.ps1 [-Crx | -Store]
#>
param(
  [switch]$Crx,
  [switch]$Store
)

$ErrorActionPreference = 'Stop'

if ($Crx -and $Store) {
  throw 'Use either -Crx or -Store, not both.'
}

$root = Split-Path -Parent $MyInvocation.MyCommand.Path
$utf8 = New-Object System.Text.UTF8Encoding($false)

# --- build first --------------------------------------------------------------
& (Join-Path $root 'build.ps1')

$manifest = [System.IO.File]::ReadAllText((Join-Path $root 'manifest.json'), $utf8) | ConvertFrom-Json
$version = $manifest.version

$dist = Join-Path (Split-Path -Parent $root) 'dist'
New-Item -ItemType Directory -Force $dist | Out-Null

# --- runtime files: everything manifest.json and its HTML pages reference ------
. (Join-Path $root 'tools\runtime-files.ps1')
$files = @(Get-ExtensionRuntimeFiles -Root $root -Manifest $manifest -Encoding $utf8)

# --- staging ------------------------------------------------------------------
$stage = Join-Path $env:TEMP "realoem-enhancer-pack-$version$(if ($Store) { '-store' } else { '' })"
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

if ($Store) {
  $stageManifest = Join-Path $stage 'manifest.json'
  $text = [System.IO.File]::ReadAllText($stageManifest, $utf8)
  $text = [regex]::Replace($text, '(?m)^[ \t]*"update_url"\s*:\s*"[^"]*",?[ \t]*\r?\n', '')
  $parsed = $text | ConvertFrom-Json
  if ($parsed.PSObject.Properties.Name -contains 'update_url') {
    throw 'Store manifest still contains update_url.'
  }
  if ([string]$parsed.description.Length -gt 132) {
    throw "Store manifest description is too long: $($parsed.description.Length) characters (max 132)."
  }
  [System.IO.File]::WriteAllText($stageManifest, $text, $utf8)
}

# --- zip (forward slashes on every platform) ----------------------------------
$zipName = if ($Store) { "SSAP-Helper-$version-store.zip" } else { "SSAP-Helper-$version.zip" }
$zip = Join-Path $dist $zipName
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
