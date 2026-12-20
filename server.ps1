param(
  [int]$Port = 8777,
  [switch]$NoBrowser,
  [switch]$LocalOnly
)

$ErrorActionPreference = "Stop"

$RootDir = Split-Path -Parent $MyInvocation.MyCommand.Path
if (-not $RootDir) { $RootDir = (Get-Location).Path }
$RootFull = [System.IO.Path]::GetFullPath($RootDir)

$MimeTypes = @{
  ".html" = "text/html; charset=utf-8"
  ".css"  = "text/css; charset=utf-8"
  ".js"   = "application/javascript; charset=utf-8"
  ".mjs"  = "application/javascript; charset=utf-8"
  ".wasm" = "application/wasm"
  ".json" = "application/json; charset=utf-8"
  ".jpg"  = "image/jpeg"
  ".jpeg" = "image/jpeg"
  ".png"  = "image/png"
  ".webp" = "image/webp"
  ".svg"  = "image/svg+xml"
  ".ico"  = "image/x-icon"
  ".mp3"  = "audio/mpeg"
  ".wav"  = "audio/wav"
}

function Get-LanIPv4 {
  try {
    $ips = [System.Net.NetworkInformation.NetworkInterface]::GetAllNetworkInterfaces() |
      Where-Object {
        $_.OperationalStatus -eq "Up" -and
        $_.NetworkInterfaceType -ne "Loopback" -and
        $_.Description -notmatch "Virtual|Hyper-V|WSL|Bluetooth|Loopback|Pseudo"
      } |
      ForEach-Object { $_.GetIPProperties().UnicastAddresses } |
      Where-Object {
        $_.Address.AddressFamily -eq [System.Net.Sockets.AddressFamily]::InterNetwork -and
        -not $_.Address.IPAddressToString.StartsWith("169.254.")
      } |
      Select-Object -ExpandProperty Address

    if ($ips) {
      return ($ips | Select-Object -First 1).IPAddressToString
    }
  } catch {}
  return $null
}

$bindAddr = if ($LocalOnly) { [System.Net.IPAddress]::Loopback } else { [System.Net.IPAddress]::Any }
$tryPorts = @($Port, ($Port + 1), ($Port + 2), ($Port + 3))
$listener = $null
$boundPort = $null

foreach ($p in $tryPorts) {
  $candidate = New-Object System.Net.Sockets.TcpListener($bindAddr, $p)
  try {
    $candidate.Start()
    $listener = $candidate
    $boundPort = $p
    break
  } catch {
    try { $candidate.Stop() } catch {}
  }
}

if (-not $listener) {
  Write-Host "[ERROR] Failed to start server on ports $($tryPorts -join ', ')." -ForegroundColor Red
  exit 1
}

$localUrl = "http://127.0.0.1:$boundPort/"
$lanIp = if (-not $LocalOnly) { Get-LanIPv4 } else { $null }
$lanUrl = if ($lanIp) { "http://${lanIp}:$boundPort/" } else { $null }

Write-Host "==============================================================" -ForegroundColor Cyan
Write-Host "  Audrey Storybook Academy (Audrey繪本學堂)" -ForegroundColor Green
Write-Host "  Local PC URL : $localUrl" -ForegroundColor White
if ($lanUrl) {
  Write-Host "  Tablet Wi-Fi : $lanUrl" -ForegroundColor Yellow
  Write-Host "  (Audrey's tablet on the same Wi-Fi can open this URL!)" -ForegroundColor Gray
}
Write-Host "  Cloud HTTPS  : https://aldrichung.github.io/audrey-storybook-academy/" -ForegroundColor Cyan
Write-Host "  (Use Cloud HTTPS on tablet if you want mic recording enabled)" -ForegroundColor Gray
Write-Host "  Keep this window open while reading. Close window to stop." -ForegroundColor DarkYellow
Write-Host "==============================================================" -ForegroundColor Cyan

if (-not $NoBrowser) {
  $edge = Get-Command msedge -ErrorAction SilentlyContinue
  if (-not $edge) {
    $edgePaths = @(
      "${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe",
      "$env:ProgramFiles\Microsoft\Edge\Application\msedge.exe"
    )
    foreach ($ep in $edgePaths) {
      if (Test-Path $ep) { $edge = $ep; break }
    }
  } else {
    $edge = $edge.Source
  }

  if ($edge) {
    Start-Process -FilePath $edge -ArgumentList $localUrl
  } else {
    Start-Process $localUrl
  }
}

function Send-HttpResponse {
  param(
    [System.Net.Sockets.NetworkStream]$Stream,
    [int]$StatusCode,
    [string]$StatusText,
    [string]$ContentType,
    [byte[]]$Body,
    [bool]$HeadOnly = $false
  )
  $headerText = "HTTP/1.1 $StatusCode $StatusText`r`n" +
                "Content-Type: $ContentType`r`n" +
                "Content-Length: $($Body.Length)`r`n" +
                "Cache-Control: no-cache`r`n" +
                "Connection: close`r`n`r`n"
  $headerBytes = [System.Text.Encoding]::ASCII.GetBytes($headerText)
  $Stream.Write($headerBytes, 0, $headerBytes.Length)
  if (-not $HeadOnly -and $Body.Length -gt 0) {
    $Stream.Write($Body, 0, $Body.Length)
  }
  $Stream.Flush()
}

try {
  while ($true) {
    $client = $listener.AcceptTcpClient()
    try {
      $client.ReceiveTimeout = 5000
      $client.SendTimeout = 10000
      $stream = $client.GetStream()
      $reader = New-Object System.IO.StreamReader($stream, [System.Text.Encoding]::ASCII, $false, 1024, $true)
      $requestLine = $reader.ReadLine()
      if ([string]::IsNullOrWhiteSpace($requestLine)) {
        $client.Close()
        continue
      }

      # Drain remaining request headers
      while ($true) {
        $line = $reader.ReadLine()
        if ([string]::IsNullOrEmpty($line)) { break }
      }

      $parts = $requestLine.Split(" ")
      $method = if ($parts.Length -ge 1) { $parts[0].ToUpperInvariant() } else { "GET" }
      $rawTarget = if ($parts.Length -ge 2) { $parts[1] } else { "/" }
      $headOnly = ($method -eq "HEAD")

      if ($method -ne "GET" -and $method -ne "HEAD") {
        $msg = [System.Text.Encoding]::UTF8.GetBytes("Method Not Allowed")
        Send-HttpResponse -Stream $stream -StatusCode 405 -StatusText "Method Not Allowed" -ContentType "text/plain; charset=utf-8" -Body $msg
        $client.Close()
        continue
      }

      $pathOnly = ($rawTarget -split "\?")[0]
      $relPath = [System.Uri]::UnescapeDataString($pathOnly)
      if ([string]::IsNullOrWhiteSpace($relPath) -or $relPath -eq "/") {
        $relPath = "/index.html"
      }
      $relPath = $relPath.TrimStart("/").Replace("/", "\")
      $fullPath = [System.IO.Path]::GetFullPath((Join-Path $RootFull $relPath))

      if (-not $fullPath.StartsWith($RootFull, [System.StringComparison]::OrdinalIgnoreCase) -or -not (Test-Path $fullPath -PathType Leaf)) {
        $msg = [System.Text.Encoding]::UTF8.GetBytes("Not Found")
        Send-HttpResponse -Stream $stream -StatusCode 404 -StatusText "Not Found" -ContentType "text/plain; charset=utf-8" -Body $msg -HeadOnly $headOnly
        $client.Close()
        continue
      }

      $ext = [System.IO.Path]::GetExtension($fullPath).ToLowerInvariant()
      $ctype = if ($MimeTypes.ContainsKey($ext)) { $MimeTypes[$ext] } else { "application/octet-stream" }
      $bytes = [System.IO.File]::ReadAllBytes($fullPath)

      Send-HttpResponse -Stream $stream -StatusCode 200 -StatusText "OK" -ContentType $ctype -Body $bytes -HeadOnly $headOnly
    } catch {
      # Ignore broken client connections
    } finally {
      try { $client.Close() } catch {}
    }
  }
} finally {
  if ($listener) {
    try { $listener.Stop() } catch {}
  }
}
