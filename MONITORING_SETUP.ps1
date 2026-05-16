# Trading Monitoring Infrastructure Setup Script (Windows)
# Configures Redis, Prometheus, Grafana, Alertmanager, and n8n integration

param(
    [switch]$SkipDocker = $false,
    [switch]$ConfigureTelegram = $false,
    [string]$TelegramBotToken = "",
    [string]$TelegramChatId = ""
)

$ErrorActionPreference = "Stop"
$ProgressPreference = "SilentlyContinue"

# Color codes
function Write-Header {
    param([string]$Text)
    Write-Host "=====================================" -ForegroundColor Cyan
    Write-Host $Text -ForegroundColor Cyan
    Write-Host "=====================================" -ForegroundColor Cyan
}

function Write-Step {
    param(
        [int]$Number,
        [int]$Total,
        [string]$Text
    )
    Write-Host "[$Number/$Total] $Text" -ForegroundColor Yellow
}

function Write-Success {
    param([string]$Text)
    Write-Host "✓ $Text" -ForegroundColor Green
}

function Write-Error {
    param([string]$Text)
    Write-Host "✗ $Text" -ForegroundColor Red
}

function Write-Info {
    param([string]$Text)
    Write-Host "[!] $Text" -ForegroundColor Magenta
}

Write-Header "Crypto Trading Monitoring Setup"
Write-Host ""

# Check prerequisites
Write-Step 1 8 "Checking prerequisites..."

$dockerInstalled = $null -ne (Get-Command docker -ErrorAction SilentlyContinue)
$dockerComposeInstalled = $null -ne (Get-Command docker-compose -ErrorAction SilentlyContinue)

if (-not $dockerInstalled -or -not $dockerComposeInstalled) {
    Write-Error "Docker or Docker Compose not found"
    Write-Info "Install Docker Desktop for Windows (includes Docker Compose)"
    exit 1
}

Write-Success "Docker and Docker Compose installed"
Write-Host ""

# Create monitoring directory structure
Write-Step 2 8 "Creating directory structure..."

$monitoringDir = "$PSScriptRoot\monitoring"
$dirs = @(
    "$monitoringDir\prometheus\rules",
    "$monitoringDir\alertmanager",
    "$monitoringDir\grafana\provisioning\dashboards",
    "$monitoringDir\grafana\provisioning\datasources",
    "$monitoringDir\loki",
    "$monitoringDir\logs",
    "$PSScriptRoot\redis-data"
)

foreach ($dir in $dirs) {
    if (-not (Test-Path $dir)) {
        New-Item -ItemType Directory -Path $dir -Force | Out-Null
    }
}

Write-Success "Directories created at $monitoringDir"
Write-Host ""

# Setup Prometheus configuration
Write-Step 3 8 "Setting up configuration files..."

$prometheusConfig = @'
global:
  scrape_interval: 5m
  evaluation_interval: 5m
  external_labels:
    monitor: 'crypto-trading'

alerting:
  alertmanagers:
    - static_configs:
        - targets:
            - alertmanager:9093

rule_files:
  - '/etc/prometheus/rules/*.yml'

scrape_configs:
  - job_name: 'prometheus'
    static_configs:
      - targets: ['localhost:9090']
    scrape_interval: 15s

  - job_name: 'trading'
    honor_labels: true
    static_configs:
      - targets: ['prometheus-pushgateway:9091']
    metrics_path: '/metrics'
    scrape_interval: 5m

  - job_name: 'pushgateway'
    static_configs:
      - targets: ['prometheus-pushgateway:9091']
    scrape_interval: 5m
'@

$prometheusConfig | Out-File -FilePath "$monitoringDir\prometheus\prometheus.yml" -Encoding UTF8 -Force

Write-Success "Prometheus configuration created"

# Setup Grafana datasources
$grafanaDatasources = @'
apiVersion: 1

datasources:
  - name: Prometheus
    type: prometheus
    access: proxy
    url: http://prometheus:9090
    isDefault: true
    editable: true
    jsonData:
      timeInterval: 5m

  - name: InfluxDB
    type: influxdb
    access: proxy
    url: http://influxdb:8086
    database: trading
    user: admin
    secureJsonData:
      password: admin123
    editable: true
'@

$grafanaDatasources | Out-File -FilePath "$monitoringDir\grafana\provisioning\datasources\prometheus.yml" -Encoding UTF8 -Force

Write-Success "Grafana datasources configured"
Write-Host ""

# Setup Grafana dashboard provisioning
Write-Step 4 8 "Configuring Grafana dashboard provisioning..."

$grafanaDashboards = @'
apiVersion: 1

providers:
  - name: 'Trading Dashboards'
    orgId: 1
    folder: 'Trading'
    type: file
    disableDeletion: false
    updateIntervalSeconds: 10
    allowUiUpdates: true
    options:
      path: /var/lib/grafana/dashboards
'@

$grafanaDashboards | Out-File -FilePath "$monitoringDir\grafana\provisioning\dashboards\dashboards.yml" -Encoding UTF8 -Force

Write-Success "Grafana dashboard provisioning configured"
Write-Host ""

# Create environment file
Write-Step 5 8 "Creating environment configuration..."

$envContent = @"
# Redis
REDIS_PORT=6380
REDIS_PASSWORD=

# Prometheus
PROMETHEUS_RETENTION=30d
PROMETHEUS_SCRAPE_INTERVAL=5m

# Grafana
GRAFANA_ADMIN_USER=admin
GRAFANA_ADMIN_PASSWORD=admin
GF_SECURITY_ADMIN_USER=admin
GF_SECURITY_ADMIN_PASSWORD=admin

# Telegram
TELEGRAM_BOT_TOKEN=$TelegramBotToken
TELEGRAM_CHAT_ID=$TelegramChatId

# SMTP
SMTP_SERVER=smtp.gmail.com
SMTP_PORT=587
SMTP_USERNAME=your_email@gmail.com
SMTP_PASSWORD=your_app_password_here

# TimescaleDB
POSTGRES_DB=trading
POSTGRES_USER=trading_user
POSTGRES_PASSWORD=trading_password

# InfluxDB
INFLUXDB_DB=trading
INFLUXDB_ADMIN_USER=admin
INFLUXDB_ADMIN_PASSWORD=admin123
"@

$envContent | Out-File -FilePath "$monitoringDir\.env" -Encoding UTF8 -Force

Write-Success "Environment file created at $monitoringDir\.env"
if ($TelegramBotToken -eq "") {
    Write-Info "Update .env with your Telegram bot token and chat ID"
}
Write-Host ""

# Start Docker containers
Write-Step 6 8 "Starting monitoring stack..."

Push-Location $PSScriptRoot

if (-not $SkipDocker) {
    try {
        docker-compose -f docker-compose.monitoring.yml up -d
        Write-Success "Monitoring stack started"
    } catch {
        Write-Error "Failed to start Docker Compose: $_"
        exit 1
    }
} else {
    Write-Info "Docker startup skipped (use -SkipDocker to enable)"
}

Write-Host ""

# Wait for services
Write-Step 7 8 "Waiting for services to be healthy..."

$services = @("redis-monitoring", "prometheus", "prometheus-pushgateway", "grafana", "alertmanager")
$timeout = 30

foreach ($service in $services) {
    Write-Host -NoNewline "Waiting for $service... "
    $startTime = Get-Date

    while ($true) {
        if ((docker ps) -match $service) {
            Write-Host "✓" -ForegroundColor Green
            break
        }

        if ((Get-Date) - $startTime | Select-Object -ExpandProperty TotalSeconds | Where-Object { $_ -gt $timeout }) {
            Write-Host "✗ Timeout" -ForegroundColor Red
            break
        }

        Start-Sleep -Seconds 2
    }
}

Write-Host ""

# Final summary
Write-Step 8 8 "Setup complete!"
Write-Header "Setup Complete!"
Write-Host ""
Write-Host "Service Endpoints:" -ForegroundColor Cyan
Write-Host "  Prometheus:       http://localhost:9090"
Write-Host "  Grafana:          http://localhost:3000 (admin/admin)"
Write-Host "  Alertmanager:     http://localhost:9093"
Write-Host "  Redis:            localhost:6380"
Write-Host "  InfluxDB:         http://localhost:8086"
Write-Host ""

Write-Host "Next Steps:" -ForegroundColor Cyan
Write-Host "1. Open Grafana: http://localhost:3000"
Write-Host "2. Update .env with Telegram credentials (if needed)"
Write-Host "3. Import trading-monitoring-workflow.json into n8n"
Write-Host "4. Configure n8n webhook to send trades to monitoring system"
Write-Host "5. Test alerts via Prometheus: http://localhost:9093"
Write-Host ""

Write-Host "Useful Commands:" -ForegroundColor Cyan
Write-Host "  View logs:        docker-compose -f docker-compose.monitoring.yml logs -f [service]"
Write-Host "  Stop stack:       docker-compose -f docker-compose.monitoring.yml down"
Write-Host "  Restart service:  docker-compose -f docker-compose.monitoring.yml restart [service]"
Write-Host ""

Write-Info "For production, update alertmanager.yml with your SMTP credentials"
Write-Info "Store Telegram token securely in Railway secrets, not in .env"
Write-Host ""

Pop-Location
