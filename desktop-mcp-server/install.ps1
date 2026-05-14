# Jarvis Desktop MCP Server — Windows Setup Script
# Installs venv, dependencies, Task Scheduler job, and CloudFlare Tunnel

$root = "C:\Users\Gelson\Downloads\Jarvis\desktop-mcp-server"
$python = "python"

Write-Host "========================================" -ForegroundColor Green
Write-Host "Jarvis Desktop MCP Server — Installation" -ForegroundColor Green
Write-Host "========================================" -ForegroundColor Green
Write-Host ""

# 1. Python venv
Write-Host "[1/4] Creating Python virtual environment..." -ForegroundColor Cyan
& $python -m venv "$root\venv"
if ($LASTEXITCODE -ne 0) {
    Write-Host "ERROR: Failed to create venv. Ensure Python is installed and in PATH." -ForegroundColor Red
    exit 1
}

Write-Host "[1/4] Installing dependencies..." -ForegroundColor Cyan
& "$root\venv\Scripts\pip.exe" install --upgrade pip setuptools wheel --quiet
& "$root\venv\Scripts\pip.exe" install -r "$root\requirements.txt" --quiet
if ($LASTEXITCODE -ne 0) {
    Write-Host "ERROR: Failed to install requirements." -ForegroundColor Red
    exit 1
}
Write-Host "[1/4] ✓ venv + dependencies OK" -ForegroundColor Green
Write-Host ""

# 2. Copy .env template
Write-Host "[2/4] Setting up environment file..." -ForegroundColor Cyan
if (-Not (Test-Path "$root\.env")) {
    Copy-Item "$root\.env.template" "$root\.env"
    Write-Host "[2/4] Created .env (copy of .env.template)" -ForegroundColor Yellow
    Write-Host "       EDIT: $root\.env with your Railway OAuth credentials" -ForegroundColor Yellow
} else {
    Write-Host "[2/4] .env already exists, skipping" -ForegroundColor Gray
}
Write-Host ""

# 3. Task Scheduler — register "JarvisDesktopMCP" job
Write-Host "[3/4] Registering Task Scheduler job..." -ForegroundColor Cyan

$taskName = "JarvisDesktopMCP"
$existingTask = Get-ScheduledTask -TaskName $taskName -ErrorAction SilentlyContinue
if ($existingTask) {
    Write-Host "[3/4] Task '$taskName' already exists, updating..." -ForegroundColor Yellow
    Unregister-ScheduledTask -TaskName $taskName -Confirm:$false
}

$action = New-ScheduledTaskAction `
    -Execute "$root\venv\Scripts\python.exe" `
    -Argument "$root\server.py" `
    -WorkingDirectory $root

$trigger = New-ScheduledTaskTrigger -AtLogOn -User "$env:USERNAME"

$settings = New-ScheduledTaskSettingsSet `
    -ExecutionTimeLimit (New-TimeSpan -Hours 0) `
    -RestartInterval (New-TimeSpan -Minutes 1) `
    -RestartCount 5 `
    -AllowStartIfOnBatteries `
    -DontStopIfGoingOnBatteries

Register-ScheduledTask `
    -TaskName $taskName `
    -Action $action `
    -Trigger $trigger `
    -Settings $settings `
    -RunLevel Highest `
    -Force | Out-Null

Write-Host "[3/4] ✓ Task Scheduler job registered" -ForegroundColor Green
Write-Host "       Will run as: $env:USERNAME (at login)" -ForegroundColor Gray
Write-Host ""

# 4. CloudFlare Tunnel setup instructions
Write-Host "[4/4] CloudFlare Tunnel setup..." -ForegroundColor Cyan
Write-Host ""
Write-Host "Run these commands to set up your tunnel:" -ForegroundColor Yellow
Write-Host ""
Write-Host "  1. Log in to CloudFlare:" -ForegroundColor White
Write-Host "     cloudflared tunnel login" -ForegroundColor Gray
Write-Host ""
Write-Host "  2. Create tunnel (choose a name like 'jarvis-win' or 'jarvis-rog'):" -ForegroundColor White
Write-Host "     cloudflared tunnel create jarvis-win" -ForegroundColor Gray
Write-Host ""
Write-Host "  3. Create DNS route (replace yourdom.ain with your domain):" -ForegroundColor White
Write-Host "     cloudflared tunnel route dns jarvis-win jarvis-win.yourdom.ain" -ForegroundColor Gray
Write-Host ""
Write-Host "  4. Create config file at C:\Users\$env:USERNAME\.cloudflared\config.yml:" -ForegroundColor White
Write-Host "     tunnel: <tunnel-uuid-from-step-2>" -ForegroundColor Gray
Write-Host "     credentials-file: C:\Users\$env:USERNAME\.cloudflared\<tunnel-uuid>.json" -ForegroundColor Gray
Write-Host "     ingress:" -ForegroundColor Gray
Write-Host "       - hostname: jarvis-win.yourdom.ain" -ForegroundColor Gray
Write-Host "         service: http://localhost:8500" -ForegroundColor Gray
Write-Host "       - service: http_status:404" -ForegroundColor Gray
Write-Host ""
Write-Host "  5. Install as Windows service:" -ForegroundColor White
Write-Host "     cloudflared service install" -ForegroundColor Gray
Write-Host ""
Write-Host "  6. Start the service:" -ForegroundColor White
Write-Host "     net start cloudflared" -ForegroundColor Gray
Write-Host ""
Write-Host "  7. Verify tunnel is running:" -ForegroundColor White
Write-Host "     cloudflared tunnel info jarvis-win" -ForegroundColor Gray
Write-Host ""

Write-Host "========================================" -ForegroundColor Green
Write-Host "Installation Complete!" -ForegroundColor Green
Write-Host "========================================" -ForegroundColor Green
Write-Host ""
Write-Host "NEXT STEPS:" -ForegroundColor Yellow
Write-Host "1. Fill in .env with Railway OAuth tokens (OUTLOOK_*)" -ForegroundColor White
Write-Host "2. Complete CloudFlare Tunnel setup above" -ForegroundColor White
Write-Host "3. Restart your computer OR run Task Scheduler job manually" -ForegroundColor White
Write-Host "4. Verify server is running: curl http://localhost:8500/sse (should connect)" -ForegroundColor White
Write-Host ""
