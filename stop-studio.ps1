$ErrorActionPreference = 'Stop'
$studioDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$pidPath = Join-Path $studioDir '.studio-server.pid'
$serverPid = 0
if (Test-Path -LiteralPath $pidPath) {
    try { $serverPid = [int]((Get-Content -LiteralPath $pidPath -Raw).Trim()) } catch { $serverPid = 0 }
}

$serverProcess = if ($serverPid -gt 0) {
    Get-CimInstance Win32_Process -Filter "ProcessId = $serverPid" -ErrorAction SilentlyContinue
} else { $null }

if (-not $serverProcess -or $serverProcess.CommandLine -notlike '*studio_server.py*') {
    $listener = Get-NetTCPConnection -LocalPort 8770 -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1
    if ($listener) {
        $serverPid = $listener.OwningProcess
        $serverProcess = Get-CimInstance Win32_Process -Filter "ProcessId = $serverPid" -ErrorAction SilentlyContinue
    }
}

if ($serverProcess -and $serverProcess.CommandLine -like '*studio_server.py*') {
    Stop-Process -Id $serverPid -Force
    Write-Host 'Doom Studios server stopped.'
} elseif (-not (Get-NetTCPConnection -LocalPort 8770 -State Listen -ErrorAction SilentlyContinue)) {
    Write-Host 'Doom Studios server is not running.'
} else {
    Write-Host 'The process on port 8770 is not the Doom Studios server; leaving it running.'
}
Remove-Item -LiteralPath $pidPath -Force -ErrorAction SilentlyContinue
