#Requires -Version 5.1
<#
  Build validation tests: every case copies the minimum source tree into a
  temp folder, breaks one manifest/settings/source invariant and checks that
  build.ps1 throws the expected error (non-zero would fail CI via run.ps1).

  Usage: powershell -ExecutionPolicy Bypass -File tests\build-errors.ps1 [-KeepTemp]
#>
param([switch]$KeepTemp)

$ErrorActionPreference = 'Stop'
$testsRoot = Split-Path -Parent $MyInvocation.MyCommand.Path
$root = Split-Path -Parent $testsRoot
$utf8 = New-Object System.Text.UTF8Encoding($false)
$temp = Join-Path $env:TEMP 'realoem-enhancer-build-errors'
$casesRoot = Join-Path $temp 'cases'

Remove-Item $temp -Recurse -Force -ErrorAction SilentlyContinue
New-Item -ItemType Directory -Force $casesRoot | Out-Null

$script:fail = 0
function Check {
  param([string]$Name, [bool]$Condition, [string]$Detail = '')
  if ($Condition) {
    Write-Host "[OK]   build-errors: $Name"
  } else {
    Write-Host "[FAIL] build-errors: $Name $Detail"
    $script:fail++
  }
}

function Read-Json {
  param([string]$Path)
  return ([System.IO.File]::ReadAllText($Path, $utf8) | ConvertFrom-Json)
}
function Write-Json {
  param([string]$Path, $Value)
  [System.IO.File]::WriteAllText($Path, ($Value | ConvertTo-Json -Depth 30), $utf8)
}
function Edit-Text {
  param([string]$Path, [string]$Pattern, [string]$Replacement)
  $text = [System.IO.File]::ReadAllText($Path, $utf8)
  [System.IO.File]::WriteAllText($Path, ($text -replace $Pattern, $Replacement), $utf8)
}

# Minimal tree build.ps1 needs; avoids touching the working copy.
$base = Join-Path $temp 'base'
New-Item -ItemType Directory -Force $base | Out-Null
foreach ($name in @('build.ps1', 'manifest.json', 'settings.json', 'decvin.js', 'site.css')) {
  Copy-Item -LiteralPath (Join-Path $root $name) -Destination $base -Force
}
foreach ($dir in @('src', 'filters')) {
  Copy-Item -LiteralPath (Join-Path $root $dir) -Destination $base -Recurse -Force
}

function Invoke-Case {
  param(
    [string]$Name,
    [scriptblock]$Mutate,
    [string]$Expected
  )
  $dir = Join-Path $casesRoot ($Name -replace '[^a-z0-9_-]', '-')
  Copy-Item -LiteralPath $base -Destination $dir -Recurse -Force
  & $Mutate $dir
  $err = ''
  try {
    & (Join-Path $dir 'build.ps1') *> $null
  } catch {
    $err = $_.Exception.Message
  }
  $ok = ($err -ne '') -and ($err.IndexOf($Expected, [System.StringComparison]::OrdinalIgnoreCase) -ge 0)
  $detail = if ($err) { "expected '$Expected', got: $err" } else { "expected '$Expected', but build succeeded" }
  Check $Name $ok ($detail -replace '\s+', ' ')
}

try {
  Invoke-Case 'manifest version required' {
    param($dir)
    $path = Join-Path $dir 'manifest.json'
    $m = Read-Json $path
    $m.PSObject.Properties.Remove('version')
    Write-Json $path $m
  } 'manifest.json: version is required'

  Invoke-Case 'content VERSION matches manifest' {
    param($dir)
    Edit-Text (Join-Path $dir 'src\common.js') "var VERSION = '[^']+';" "var VERSION = '0.0.0';"
  } 'src\common.js: VERSION must match manifest.json'

  Invoke-Case 'decvin VERSION matches manifest' {
    param($dir)
    Edit-Text (Join-Path $dir 'decvin.js') "var VERSION = '[^']+';" "var VERSION = '0.0.0';"
  } 'decvin.js: VERSION must match manifest.json'

  Invoke-Case 'defaults required' {
    param($dir)
    $path = Join-Path $dir 'settings.json'
    $s = Read-Json $path
    $s.PSObject.Properties.Remove('defaults')
    Write-Json $path $s
  } 'settings.json: defaults is required'

  Invoke-Case 'defaults.master required' {
    param($dir)
    $path = Join-Path $dir 'settings.json'
    $s = Read-Json $path
    $s.defaults.PSObject.Properties.Remove('master')
    Write-Json $path $s
  } 'settings.json: defaults.master is required'

  Invoke-Case 'cssKey required' {
    param($dir)
    $path = Join-Path $dir 'settings.json'
    $s = Read-Json $path
    $s.PSObject.Properties.Remove('cssKey')
    Write-Json $path $s
  } 'settings.json: cssKey is required'

  Invoke-Case 'cssKey has a default' {
    param($dir)
    $path = Join-Path $dir 'settings.json'
    $s = Read-Json $path
    $s.cssKey = 'ghost'
    Write-Json $path $s
  } "settings.json: cssKey 'ghost' has no default"

  Invoke-Case 'catalog not empty' {
    param($dir)
    $path = Join-Path $dir 'settings.json'
    $s = Read-Json $path
    $s.catalog = @()
    Write-Json $path $s
  } 'settings.json: catalog must not be empty'

  Invoke-Case 'catalog keys have defaults' {
    param($dir)
    $path = Join-Path $dir 'settings.json'
    $s = Read-Json $path
    $s.catalog = @($s.catalog) + 'ghost'
    Write-Json $path $s
  } "settings.json: catalog key 'ghost' has no default"

  Invoke-Case 'tabs required' {
    param($dir)
    $path = Join-Path $dir 'settings.json'
    $s = Read-Json $path
    $s.PSObject.Properties.Remove('tabs')
    Write-Json $path $s
  } 'settings.json: tabs is required'

  Invoke-Case 'duplicate tab id rejected' {
    param($dir)
    $path = Join-Path $dir 'settings.json'
    $s = Read-Json $path
    $s.tabs[1].id = $s.tabs[0].id
    Write-Json $path $s
  } 'duplicate tab id'

  Invoke-Case 'tab masterKey required' {
    param($dir)
    $path = Join-Path $dir 'settings.json'
    $s = Read-Json $path
    $s.tabs[0].PSObject.Properties.Remove('masterKey')
    Write-Json $path $s
  } 'has no masterKey'

  Invoke-Case 'duplicate tab masterKey rejected' {
    param($dir)
    $path = Join-Path $dir 'settings.json'
    $s = Read-Json $path
    $s.tabs[1].masterKey = $s.tabs[0].masterKey
    Write-Json $path $s
  } 'duplicate tab masterKey'

  Invoke-Case 'feature key duplicated across tabs' {
    param($dir)
    $path = Join-Path $dir 'settings.json'
    $s = Read-Json $path
    $s.tabs[1].sections[0].rows[0].key = 'clean'
    Write-Json $path $s
  } "key 'clean' is listed in several tabs"

  Invoke-Case 'default not placed in any tab' {
    param($dir)
    $path = Join-Path $dir 'settings.json'
    $s = Read-Json $path
    $s.defaults | Add-Member -NotePropertyName orphan -NotePropertyValue $true
    Write-Json $path $s
  } "default 'orphan' is not placed in any tab"

  Invoke-Case 'spoiler links must be https' {
    param($dir)
    $path = Join-Path $dir 'settings.json'
    $s = Read-Json $path
    $tab = @($s.tabs | Where-Object { $_.spoiler })[0]
    $tab.spoiler.groups[0].links[0].url = 'http://example.com/'
    Write-Json $path $s
  } 'spoiler link must be https'

  Invoke-Case 'missing content source module' {
    param($dir)
    Remove-Item -LiteralPath (Join-Path $dir 'src\showparts.js') -Force
  } 'Content source module not found'

  Invoke-Case 'missing ad-sizes source' {
    param($dir)
    Remove-Item -LiteralPath (Join-Path $dir 'src\ad-sizes.js') -Force
  } 'ad-sizes source not found'
} finally {
  if (-not $KeepTemp) {
    Remove-Item $temp -Recurse -Force -ErrorAction SilentlyContinue
  }
}

if ($script:fail -gt 0) {
  Write-Host "BUILD ERRORS FAILED: $($script:fail)"
  exit 1
}
Write-Host 'BUILD ERRORS PASS'
exit 0
