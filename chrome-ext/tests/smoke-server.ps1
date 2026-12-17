#Requires -Version 5.1
<#
  Minimal static HTTP server for tests/extension-smoke.ps1.
  Serves files from -Root on 127.0.0.1:-Port with Connection: close.
  GET /result?name=<name>&data=<json> writes the decoded JSON to
  <ResultsDir>/<name>.json (atomically) and answers 204.
#>
param(
  [Parameter(Mandatory = $true)][string]$Root,
  [Parameter(Mandatory = $true)][int]$Port,
  [Parameter(Mandatory = $true)][string]$ResultsDir
)

$ErrorActionPreference = 'Stop'
$rootFull = [System.IO.Path]::GetFullPath($Root).TrimEnd('\')
$resultsFull = [System.IO.Path]::GetFullPath($ResultsDir)
New-Item -ItemType Directory -Force $resultsFull | Out-Null
$utf8 = New-Object System.Text.UTF8Encoding($false)
$listener = New-Object System.Net.Sockets.TcpListener -ArgumentList @([System.Net.IPAddress]::Loopback, $Port)
$listener.Start()

function Send-Response {
  param(
    $Stream,
    [int]$Status,
    [string]$StatusText,
    [string]$ContentType,
    [byte[]]$Body,
    [string]$Method
  )
  $header = "HTTP/1.1 $Status $StatusText`r`n" +
    "Content-Type: $ContentType`r`n" +
    "Content-Length: $($Body.Length)`r`n" +
    "Cache-Control: no-store`r`n" +
    "Connection: close`r`n`r`n"
  $headerBytes = [System.Text.Encoding]::ASCII.GetBytes($header)
  $Stream.Write($headerBytes, 0, $headerBytes.Length)
  if ($Method -ne 'HEAD' -and $Body.Length -gt 0) {
    $Stream.Write($Body, 0, $Body.Length)
  }
  $Stream.Flush()
}

try {
  while ($true) {
    $client = $listener.AcceptTcpClient()
    $stream = $null
    try {
      $client.ReceiveTimeout = 3000
      $client.SendTimeout = 3000
      $stream = $client.GetStream()
      $reader = New-Object System.IO.StreamReader($stream, [System.Text.Encoding]::ASCII, $false, 1024, $true)
      $requestLine = $reader.ReadLine()
      if (-not $requestLine) { continue }
      while ($true) {
        $headerLine = $reader.ReadLine()
        if ([string]::IsNullOrEmpty($headerLine)) { break }
      }
      if ($requestLine -notmatch '^(GET|HEAD)\s+(\S+)') {
        $body = [System.Text.Encoding]::UTF8.GetBytes('method not allowed')
        Send-Response $stream 405 'Method Not Allowed' 'text/plain; charset=utf-8' $body 'GET'
        continue
      }
      $method = $Matches[1]
      $target = $Matches[2]
      $query = ''
      $qIdx = $target.IndexOf('?')
      if ($qIdx -ge 0) {
        $query = $target.Substring($qIdx + 1)
        $path = $target.Substring(0, $qIdx)
      } else {
        $path = $target
      }
      $path = [System.Uri]::UnescapeDataString($path)

      if ($path -eq '/result') {
        $name = ''
        $data = ''
        foreach ($pair in $query.Split('&')) {
          $eq = $pair.IndexOf('=')
          if ($eq -lt 0) { continue }
          $key = [System.Uri]::UnescapeDataString($pair.Substring(0, $eq))
          $value = [System.Uri]::UnescapeDataString($pair.Substring($eq + 1))
          if ($key -eq 'name') { $name = $value }
          elseif ($key -eq 'data') { $data = $value }
        }
        if ($name -notmatch '^[a-z0-9_-]+$') {
          $body = [System.Text.Encoding]::UTF8.GetBytes('bad result name')
          Send-Response $stream 400 'Bad Request' 'text/plain; charset=utf-8' $body $method
          continue
        }
        $resultFile = Join-Path $resultsFull ($name + '.json')
        $tmpFile = $resultFile + '.tmp'
        [System.IO.File]::WriteAllText($tmpFile, $data, $utf8)
        Move-Item -LiteralPath $tmpFile -Destination $resultFile -Force
        Send-Response $stream 204 'No Content' 'text/plain; charset=utf-8' ([byte[]]@()) $method
        continue
      }

      if ($path.EndsWith('/')) { $path += 'index.html' }
      $relative = $path.TrimStart('/') -replace '/', '\'
      $fullFile = [System.IO.Path]::GetFullPath((Join-Path $rootFull $relative))
      if (-not $fullFile.StartsWith($rootFull + '\', [System.StringComparison]::OrdinalIgnoreCase) -or
          -not (Test-Path -LiteralPath $fullFile -PathType Leaf)) {
        $body = [System.Text.Encoding]::UTF8.GetBytes('not found')
        Send-Response $stream 404 'Not Found' 'text/plain; charset=utf-8' $body $method
        continue
      }
      $body = [System.IO.File]::ReadAllBytes($fullFile)
      $contentType = if ($fullFile -match '\.html?$') { 'text/html; charset=utf-8' } else { 'application/octet-stream' }
      Send-Response $stream 200 'OK' $contentType $body $method
    } catch {
      # A dropped browser connection is normal during headless runs.
    } finally {
      if ($stream) { $stream.Dispose() }
      $client.Close()
    }
  }
} finally {
  $listener.Stop()
}
