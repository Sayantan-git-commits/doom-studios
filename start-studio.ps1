$ErrorActionPreference = 'Stop'
$studioDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$reqFile = Join-Path $studioDir 'requirements-rembg.txt'
$serverScript = Join-Path $studioDir 'studio_server.py'
$logDir = Join-Path $studioDir 'logs'
New-Item -ItemType Directory -Path $logDir -Force | Out-Null
$healthUrl = 'http://127.0.0.1:8770/api/health'

function Test-PythonDeps($p) {
    if (-not $p -or -not (Test-Path -LiteralPath $p)) { return $false }
    try {
        & $p -c "import importlib.util, sys; sys.exit(not all(importlib.util.find_spec(m) for m in ('rembg', 'onnxruntime', 'PIL', 'scipy', 'matplotlib')))" 2>$null
        return ($LASTEXITCODE -eq 0)
    } catch {
        return $false
    }
}

function Find-CandidatePythons {
    $candidates = [System.Collections.Generic.List[string]]::new()
    
    # 1. Local .venv
    $venvPy = Join-Path $studioDir '.venv\Scripts\python.exe'
    if (Test-Path -LiteralPath $venvPy) { $candidates.Add($venvPy) }

    # 2. System python on PATH
    $cmd = Get-Command python -ErrorAction SilentlyContinue
    if ($cmd -and (Test-Path -LiteralPath $cmd.Source)) {
        if (-not $candidates.Contains($cmd.Source)) { $candidates.Add($cmd.Source) }
    }

    # 3. uv python installations
    $uvPythonRoot = Join-Path $env:APPDATA 'uv\python'
    if (Test-Path -LiteralPath $uvPythonRoot) {
        Get-ChildItem -LiteralPath $uvPythonRoot -Filter 'cpython-3.12*-windows-x86_64*' -Directory -ErrorAction SilentlyContinue |
            Sort-Object Name -Descending |
            ForEach-Object {
                $candidate = Join-Path $_.FullName 'python.exe'
                if ((Test-Path -LiteralPath $candidate) -and (-not $candidates.Contains($candidate))) {
                    $candidates.Add($candidate)
                }
            }
    }
    return $candidates
}

$candidates = Find-CandidatePythons
$pythonPath = $null

# First, select any candidate that already has all required dependencies
foreach ($cand in $candidates) {
    if (Test-PythonDeps $cand) {
        $pythonPath = $cand
        break
    }
}

# If no candidate currently has dependencies, attempt auto-install into .venv
if (-not $pythonPath) {
    $venvPy = Join-Path $studioDir '.venv\Scripts\python.exe'
    $uvCmd = Get-Command uv -ErrorAction SilentlyContinue

    if (Test-Path -LiteralPath $venvPy) {
        Write-Host 'Installing missing Studio dependencies into .venv...'
        if ($uvCmd) {
            & uv pip install --python $venvPy -r $reqFile
        } elseif (Test-Path -LiteralPath (Join-Path $studioDir '.venv\Scripts\pip.exe')) {
            & (Join-Path $studioDir '.venv\Scripts\pip.exe') install -r $reqFile
        }
        if (Test-PythonDeps $venvPy) { $pythonPath = $venvPy }
    } elseif ($uvCmd -and (Test-Path -LiteralPath $reqFile)) {
        Write-Host 'Creating .venv and installing Studio dependencies...'
        & uv venv (Join-Path $studioDir '.venv') --python 3.12
        if (Test-Path -LiteralPath $venvPy) {
            & uv pip install --python $venvPy -r $reqFile
            if (Test-PythonDeps $venvPy) { $pythonPath = $venvPy }
        }
    }
}

if (-not $pythonPath) {
    $anyPy = $candidates | Select-Object -First 1
    if ($anyPy) {
        throw "Studio dependencies are missing for $anyPy. Please run: uv pip install --python `"$anyPy`" -r `"$reqFile`""
    } else {
        throw 'Python was not found. Install Python 3.12 or uv.'
    }
}

try {
    $health = Invoke-RestMethod -Uri $healthUrl -TimeoutSec 2
    if ($health.status -ne 'ok' -or -not ($health.features -contains 'matplotlib-plot') -or -not ($health.features -contains 'video-editor') -or -not ($health.features -contains 'voices')) { throw 'Stale Studio server requires restart.' }
} catch {
    $probe = Get-NetTCPConnection -LocalPort 8770 -State Listen -ErrorAction SilentlyContinue
    if ($probe) {
        # Check if it is a stale Studio server
        $listenerPid = $probe.OwningProcess | Select-Object -First 1
        $processInfo = Get-CimInstance Win32_Process -Filter "ProcessId = $listenerPid" -ErrorAction SilentlyContinue
        if ($processInfo -and $processInfo.CommandLine -like '*studio_server.py*') {
            Stop-Process -Id $listenerPid -Force -ErrorAction SilentlyContinue
            Start-Sleep -Milliseconds 500
        } else {
            throw 'Port 8770 is already in use by another program.'
        }
    }
    $proc = Start-Process -FilePath $pythonPath -ArgumentList @('-u', ('"{0}"' -f $serverScript)) -WorkingDirectory $studioDir -WindowStyle Hidden -PassThru -RedirectStandardOutput (Join-Path $logDir 'rembg-server.log') -RedirectStandardError (Join-Path $logDir 'rembg-server-error.log')
    Set-Content -LiteralPath (Join-Path $studioDir '.studio-server.pid') -Value $proc.Id -Encoding ascii
    $ready = $false
    for ($i = 0; $i -lt 60; $i++) {
        Start-Sleep -Milliseconds 250
        try {
            $health = Invoke-RestMethod -Uri $healthUrl -TimeoutSec 2
            if ($health.status -eq 'ok') { $ready = $true; break }
        } catch { }
        if ($proc.HasExited) { break }
    }
    if (-not $ready) {
        $detail = Get-Content -LiteralPath (Join-Path $logDir 'rembg-server-error.log') -Raw -ErrorAction SilentlyContinue
        throw "Could not start Doom Studios server. $detail"
    }
}
Start-Process -FilePath (Join-Path $studioDir 'index.html')
Write-Host 'Doom Studios is open from its local file. Your existing browser project storage stays available.'
Write-Host 'The server runs on this computer only. First background removal downloads the U2-Net model.'
Write-Host 'Video editor: http://127.0.0.1:8770/video.html (or the Video button in the poster editor).'
Write-Host 'Use stop-studio.ps1 when finished.'
