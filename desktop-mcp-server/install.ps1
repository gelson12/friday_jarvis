$root = "C:\Users\Gelson\Downloads\Jarvis\desktop-mcp-server"

Write-Host "Jarvis Desktop MCP Server - Installation"
Write-Host ""

# 1. Create venv
Write-Host "[1/4] Creating Python venv..."
& python -m venv "$root\venv"
if ($LASTEXITCODE -ne 0) { Write-Host "ERROR: venv creation failed"; exit 1 }

# 2. Install deps
Write-Host "[2/4] Installing dependencies..."
& "$root\venv\Scripts\pip.exe" install -r "$root\requirements.txt" -q
if ($LASTEXITCODE -ne 0) { Write-Host "ERROR: pip install failed"; exit 1 }

# 3. Copy .env
Write-Host "[3/4] Setting up .env..."
if (-Not (Test-Path "$root\.env")) {
    Copy-Item "$root\.env.template" "$root\.env"
    Write-Host "Created .env - please edit with your Railway OAuth tokens"
}

# 4. Register Task Scheduler
Write-Host "[4/4] Registering Task Scheduler job..."
$taskName = "JarvisDesktopMCP"
$existingTask = Get-ScheduledTask -TaskName $taskName -ErrorAction SilentlyContinue
if ($existingTask) {
    Unregister-ScheduledTask -TaskName $taskName -Confirm:$false
}

$action = New-ScheduledTaskAction -Execute "$root\venv\Scripts\python.exe" -Argument "$root\server.py" -WorkingDirectory $root
$trigger = New-ScheduledTaskTrigger -AtLogOn -User "$env:USERNAME"
$settings = New-ScheduledTaskSettingsSet -ExecutionTimeLimit (New-TimeSpan -Hours 0) -RestartInterval (New-TimeSpan -Minutes 1) -RestartCount 5 -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries

Register-ScheduledTask -TaskName $taskName -Action $action -Trigger $trigger -Settings $settings -RunLevel Highest -Force | Out-Null

Write-Host ""
Write-Host "Installation Complete!"
Write-Host ""
Write-Host "NEXT STEPS:"
Write-Host "1. Edit .env with your Railway OAuth tokens (OUTLOOK_*)"
Write-Host "2. Install cloudflared: winget install --id Cloudflare.cloudflared"
Write-Host "3. Run: cloudflared tunnel login"
Write-Host "4. Run: cloudflared tunnel create jarvis-win"
Write-Host "5. Run: cloudflared tunnel route dns jarvis-win jarvis-win.yourdomain.com"
Write-Host "6. Create config at: C:\Users\$env:USERNAME\.cloudflared\config.yml"
Write-Host "7. Run: cloudflared service install"
Write-Host "8. Run: net start cloudflared"
Write-Host ""
Write-Host "Config file content:"
Write-Host "  tunnel: [uuid-from-step-4]"
Write-Host "  credentials-file: C:\Users\$env:USERNAME\.cloudflared\[uuid].json"
Write-Host "  ingress:"
Write-Host "    - hostname: jarvis-win.yourdomain.com"
Write-Host "      service: http://localhost:8500"
Write-Host "    - service: http_status:404"
Write-Host ""
