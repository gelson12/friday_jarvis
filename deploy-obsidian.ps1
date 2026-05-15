#!/usr/bin/env pwsh
<#
.SYNOPSIS
    Deploy Obsidian Mind + Dashboard to Railway

.DESCRIPTION
    Complete one-command deployment of Obsidian knowledge system to Railway
    with web dashboard, REST API, and Ruflo integration

.USAGE
    .\deploy-obsidian.ps1 -ProjectName "obsidian-mind"
#>

param(
    [string]$ProjectName = "obsidian-mind",
    [string]$Environment = "production",
    [switch]$Force
)

Write-Host "╔═════════════════════════════════════════════════════════════╗" -ForegroundColor Cyan
Write-Host "║     🧠 OBSIDIAN MIND → RAILWAY DEPLOYMENT SCRIPT           ║" -ForegroundColor Cyan
Write-Host "╚═════════════════════════════════════════════════════════════╝" -ForegroundColor Cyan
Write-Host ""

# Check prerequisites
Write-Host "[1/6] Checking prerequisites..." -ForegroundColor Cyan
$prereqs = @("railway", "git", "node")

foreach ($prereq in $prereqs) {
    if (Get-Command $prereq -ErrorAction SilentlyContinue) {
        Write-Host "  ✓ $prereq found" -ForegroundColor Green
    } else {
        Write-Host "  ✗ $prereq NOT found" -ForegroundColor Red
        exit 1
    }
}

# Verify files exist
Write-Host "[2/6] Verifying deployment files..." -ForegroundColor Cyan
$files = @("obsidian-web-server.js", "obsidian-dashboard.html", "Dockerfile.obsidian", "railway.toml", "package.json")
foreach ($file in $files) {
    if (Test-Path $file) {
        Write-Host "  ✓ $file" -ForegroundColor Green
    } else {
        Write-Host "  ✗ $file missing" -ForegroundColor Red
        exit 1
    }
}

# Railway login
Write-Host "[3/6] Authenticating with Railway..." -ForegroundColor Cyan
try {
    railway login 2>&1 | Out-Null
    Write-Host "  ✓ Authenticated" -ForegroundColor Green
} catch {
    Write-Host "  ✗ Auth failed" -ForegroundColor Red
    exit 1
}

# Create project
Write-Host "[4/6] Creating Railway project..." -ForegroundColor Cyan
try {
    railway init --name $ProjectName 2>&1 | Out-Null
    Write-Host "  ✓ Project created" -ForegroundColor Green
} catch {
    Write-Host "  ⚠ Project setup" -ForegroundColor Yellow
}

# Set environment variables
Write-Host "[5/6] Setting environment variables..." -ForegroundColor Cyan
$env_vars = @{
    "VAULT_PATH" = "/vault"
    "PORT" = "3000"
    "NODE_ENV" = "production"
    "OBSIDIAN_ENABLED" = "true"
}

foreach ($key in $env_vars.Keys) {
    try {
        railway variables set $key $env_vars[$key] 2>&1 | Out-Null
        Write-Host "  ✓ $key set" -ForegroundColor Green
    } catch {
        Write-Host "  ⚠ $key skipped" -ForegroundColor Yellow
    }
}

# Deploy
Write-Host "[6/6] Deploying to Railway..." -ForegroundColor Cyan
Write-Host "  Starting deployment (this may take 2-3 minutes)..." -ForegroundColor Cyan

try {
    railway up 2>&1 | Write-Host
    Write-Host "  ✓ Deployment complete" -ForegroundColor Green
} catch {
    Write-Host "  ✗ Deployment error" -ForegroundColor Red
    exit 1
}

# Final message
Write-Host ""
Write-Host "╔═════════════════════════════════════════════════════════════╗" -ForegroundColor Green
Write-Host "║        ✅ DEPLOYMENT SUCCESSFUL! ✅                        ║" -ForegroundColor Green
Write-Host "╚═════════════════════════════════════════════════════════════╝" -ForegroundColor Green
Write-Host ""
Write-Host "Next: railway domains" -ForegroundColor Yellow
Write-Host "Then: Open the URL in your browser!" -ForegroundColor Yellow
