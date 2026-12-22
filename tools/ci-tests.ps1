param(
  [int]$Port = 8765,
  [string]$PythonExe = "python"
)

$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
$browserCandidates = @(
  "C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe",
  "C:\Program Files\Microsoft\Edge\Application\msedge.exe",
  "C:\Program Files\Google\Chrome\Application\chrome.exe",
  "C:\Program Files (x86)\Google\Chrome\Application\chrome.exe"
)
$browser = $browserCandidates | Where-Object { Test-Path $_ } | Select-Object -First 1
if (-not $browser) { throw "Edge/Chrome not found" }

$server = $null
$profiles = @()
try {
  $server = Start-Process -FilePath $PythonExe -ArgumentList @("-m", "http.server", "$Port", "--bind", "127.0.0.1") -WorkingDirectory $root -PassThru -WindowStyle Hidden
  $ready = $false
  for ($i = 0; $i -lt 40; $i++) {
    Start-Sleep -Milliseconds 250
    if (Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue) { $ready = $true; break }
  }
  if (-not $ready) { throw "HTTP server did not start on port $Port" }

  $tests = @(
    @{ Name = "detector"; Url = "http://127.0.0.1:$Port/tests/detector.test.html"; Attr = "status"; Expected = "PASS" },
    @{ Name = "youtube-adapter"; Url = "http://127.0.0.1:$Port/tests/youtube-adapter.test.html"; Attr = "status"; Expected = "PASS" },
    @{ Name = "reddit-adapter"; Url = "http://127.0.0.1:$Port/tests/reddit-adapter.test.html"; Attr = "status"; Expected = "PASS" },
    @{ Name = "campaign-memory"; Url = "http://127.0.0.1:$Port/tests/campaign-memory.test.html"; Attr = "status"; Expected = "PASS" },
    @{ Name = "background-memory"; Url = "http://127.0.0.1:$Port/tests/background.test.html"; Attr = "status"; Expected = "PASS" },
    @{ Name = "youtube-label"; Url = "http://127.0.0.1:$Port/tests/youtube-label.test.html"; Attr = "status"; Expected = "PASS" },
    @{ Name = "reddit-hover"; Url = "http://127.0.0.1:$Port/tests/reddit-hover.test.html"; Attr = "status"; Expected = "PASS" },
    @{ Name = "vk-adapter"; Url = "http://127.0.0.1:$Port/tests/vk-adapter.test.html"; Attr = "status"; Expected = "PASS" },
    @{ Name = "peer-crypto"; Url = "http://127.0.0.1:$Port/tests/peer.test.html"; Attr = "status"; Expected = "PASS" },
    @{ Name = "web-holdout"; Url = "http://127.0.0.1:$Port/tests/web-holdout.test.html"; Attr = "status"; Expected = "PASS" },
    @{ Name = "content-integration"; Url = "http://127.0.0.1:$Port/tests/content-integration.html"; Attr = "integration"; Expected = "PASS" },
    @{ Name = "google-search"; Url = "http://127.0.0.1:$Port/tests/google-search.test.html"; Attr = "status"; Expected = "PASS" }
  )

  $failed = 0
  foreach ($test in $tests) {
    $html = ""
    $value = ""
    $ok = $false
    foreach ($budget in @(20000, 30000)) {
      $profile = Join-Path $env:TEMP ("aislop-ci-" + [guid]::NewGuid().ToString("N"))
      $profiles += $profile
      $outFile = Join-Path $env:TEMP ("aislop-out-" + [guid]::NewGuid().ToString("N") + ".html")
      $errFile = Join-Path $env:TEMP ("aislop-err-" + [guid]::NewGuid().ToString("N") + ".txt")
      $arguments = @("--headless", "--disable-gpu", "--user-data-dir=$profile", "--virtual-time-budget=$budget", "--dump-dom", $test.Url)
      $process = Start-Process -FilePath $browser -ArgumentList $arguments -Wait -NoNewWindow -PassThru -RedirectStandardOutput $outFile -RedirectStandardError $errFile
      $html = Get-Content -Path $outFile -Raw -ErrorAction SilentlyContinue
      Remove-Item -Force $outFile, $errFile -ErrorAction SilentlyContinue
      $pattern = 'data-' + $test.Attr + '="([^"]+)"'
      $value = [regex]::Match([string]$html, $pattern).Groups[1].Value
      $ok = $value -eq $test.Expected
      if ($ok) { break }
    }
    if (-not $ok) {
      $failed++
      if ($test.Name -eq "content-integration") {
        foreach ($attr in @("integration-ai", "integration-human", "integration-peer", "integration-peer-flag", "integration-display", "integration-badges")) {
          $detailPattern = 'data-' + $attr + '="([^"]*)"'
          Write-Host ("  {0}={1}" -f $attr, [regex]::Match([string]$html, $detailPattern).Groups[1].Value)
        }
      }
    }
    Write-Host ("{0,-22} {1} (got '{2}', expected '{3}')" -f $test.Name, ($(if ($ok) { "PASS" } else { "FAIL" })), $value, $test.Expected)
  }
  if ($failed -gt 0) { exit 1 }
  Write-Host "CI OK"
}
finally {
  if ($server -and -not $server.HasExited) { Stop-Process -Id $server.Id -Force -ErrorAction SilentlyContinue }
  foreach ($profile in $profiles) { Remove-Item -Recurse -Force $profile -ErrorAction SilentlyContinue }
}
