#Requires -Version 5.1
<#
  Returns the ordered, unique list of runtime files to pack into the extension:
  manifest.json, content scripts, background worker, HTML pages and all assets
  referenced from their src/href attributes (recursively for linked pages),
  icons and declarativeNetRequest rulesets.

  Used by pack.ps1 and tests/run.ps1 so the expected ZIP contents live in one place.
#>
function Get-ExtensionRuntimeFiles {
  param(
    [Parameter(Mandatory = $true)][string]$Root,
    [Parameter(Mandatory = $true)]$Manifest,
    [System.Text.Encoding]$Encoding = (New-Object System.Text.UTF8Encoding($false)),
    [string[]]$ExtraHtmlPages = @('generations.html')
  )

  $seen = New-Object 'System.Collections.Generic.HashSet[string]' ([System.StringComparer]::OrdinalIgnoreCase)
  $files = New-Object 'System.Collections.Generic.List[string]'
  $visitedHtml = New-Object 'System.Collections.Generic.HashSet[string]' ([System.StringComparer]::OrdinalIgnoreCase)

  function Add-RuntimeFile {
    param([string]$Relative)
    if (-not $Relative) { return }
    $normalized = $Relative -replace '\\', '/'
    if ($seen.Add($normalized)) { [void]$files.Add($normalized) }
  }

  function Add-HtmlAssets {
    param([string]$Relative)
    if (-not $Relative) { return }
    $normalized = $Relative -replace '\\', '/'
    if (-not $visitedHtml.Add($normalized)) { return }
    Add-RuntimeFile $normalized
    $source = Join-Path $Root ($normalized -replace '/', '\')
    if (-not (Test-Path $source)) { return }
    $html = [System.IO.File]::ReadAllText($source, $Encoding)
    $dir = Split-Path -Parent $normalized
    foreach ($match in [regex]::Matches($html, '(?:src|href)="([^"]+)"')) {
      $reference = $match.Groups[1].Value
      if ($reference -match '^(?:[a-z][a-z0-9+.-]*:|//|#)') { continue }
      $reference = ($reference.Split('?')[0]).Split('#')[0]
      $combined = if ($dir) { ($dir -replace '\\', '/') + '/' + $reference } else { $reference }
      if ($combined -match '\.html?$') {
        Add-HtmlAssets $combined
      } else {
        Add-RuntimeFile $combined
      }
    }
  }

  Add-RuntimeFile 'manifest.json'

  foreach ($script in @($Manifest.content_scripts)) {
    foreach ($file in @($script.js)) { Add-RuntimeFile $file }
    foreach ($file in @($script.css)) { Add-RuntimeFile $file }
  }

  if ($Manifest.background -and $Manifest.background.service_worker) {
    Add-RuntimeFile $Manifest.background.service_worker
  }

  # Content scripts registered dynamically by background.js (optional host
  # permissions) are not listed in manifest.content_scripts.
  foreach ($extraFile in @('bidcars.js')) { Add-RuntimeFile $extraFile }

  if ($Manifest.action -and $Manifest.action.default_popup) {
    Add-HtmlAssets $Manifest.action.default_popup
  }

  $optionsRelative = if ($Manifest.options_ui -and $Manifest.options_ui.page) {
    $Manifest.options_ui.page
  } elseif ($Manifest.options_page) {
    $Manifest.options_page
  } else {
    $null
  }
  if ($optionsRelative) {
    Add-HtmlAssets $optionsRelative
  }

  foreach ($page in @($ExtraHtmlPages)) {
    Add-HtmlAssets $page
  }

  foreach ($property in @($Manifest.icons.PSObject.Properties)) {
    Add-RuntimeFile $property.Value
  }

  if ($Manifest.action -and $Manifest.action.default_icon) {
    foreach ($property in @($Manifest.action.default_icon.PSObject.Properties)) {
      Add-RuntimeFile $property.Value
    }
  }

  if ($Manifest.declarative_net_request -and $Manifest.declarative_net_request.rule_resources) {
    foreach ($resource in @($Manifest.declarative_net_request.rule_resources)) {
      Add-RuntimeFile $resource.path
    }
  }

  return $files.ToArray()
}
