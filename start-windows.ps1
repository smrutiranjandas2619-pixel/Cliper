param(
    [int]$Port = 8000,
    [switch]$RebuildFrontend
)

$ErrorActionPreference = "Stop"
$RootDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$FrontendDir = Join-Path $RootDir "frontend"
$BackendDir = Join-Path $RootDir "backend"
$DistIndex = Join-Path $FrontendDir "dist\index.html"

if ($RebuildFrontend -or -not (Test-Path $DistIndex)) {
    Write-Host "Building Cliper frontend (production bundle)..." -ForegroundColor Cyan
    Push-Location $FrontendDir
    npm.cmd run build
    if ($LASTEXITCODE -ne 0) { throw "Frontend build failed." }
    Pop-Location
}

$existing = Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue
if ($existing) {
    Write-Host "Port $Port is already in use (Cliper may already be running at http://localhost:$Port)." -ForegroundColor Yellow
    Write-Host "Stop the existing server or run with another port: .\start-windows.ps1 -Port 8080" -ForegroundColor Yellow
    exit 1
}

Write-Host "Starting Cliper (Website + API) on http://localhost:$Port ..." -ForegroundColor Green
Push-Location $BackendDir
& ".venv\Scripts\uvicorn.exe" app.main:app --host 0.0.0.0 --port $Port
Pop-Location
