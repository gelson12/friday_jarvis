#!/bin/bash
# Trading Monitoring Infrastructure Setup Script
# Configures Redis, Prometheus, Grafana, Alertmanager, and n8n integration

set -e

echo "======================================"
echo "Crypto Trading Monitoring Setup"
echo "======================================"
echo ""

# Color codes
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m' # No Color

# Check prerequisites
echo -e "${YELLOW}[1/8] Checking prerequisites...${NC}"
command -v docker &> /dev/null || { echo "Docker not found"; exit 1; }
command -v docker-compose &> /dev/null || { echo "Docker Compose not found"; exit 1; }
echo -e "${GREEN}✓ Docker and Docker Compose installed${NC}"
echo ""

# Create monitoring directory structure
echo -e "${YELLOW}[2/8] Creating directory structure...${NC}"
mkdir -p ./monitoring/{prometheus,alertmanager,grafana/provisioning/{dashboards,datasources},loki}
mkdir -p ./monitoring/logs
mkdir -p ./redis-data
echo -e "${GREEN}✓ Directories created${NC}"
echo ""

# Copy configuration files
echo -e "${YELLOW}[3/8] Setting up configuration files...${NC}"

# Copy Prometheus rules to correct location
mkdir -p ./monitoring/prometheus/rules
cp ./prometheus-rules.yml ./monitoring/prometheus/rules/trading-rules.yml 2>/dev/null || true

# Create Prometheus config
cat > ./monitoring/prometheus/prometheus.yml << 'EOF'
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
    metrics_path: '/metrics'
    scrape_interval: 5m
EOF

echo -e "${GREEN}✓ Configuration files created${NC}"
echo ""

# Create Grafana data sources
echo -e "${YELLOW}[4/8] Configuring Grafana data sources...${NC}"
cat > ./monitoring/grafana/provisioning/datasources/prometheus.yml << 'EOF'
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

  - name: Loki
    type: loki
    access: proxy
    url: http://loki:3100
    editable: true
EOF

echo -e "${GREEN}✓ Grafana data sources configured${NC}"
echo ""

# Create Grafana dashboard provisioning
echo -e "${YELLOW}[5/8] Setting up Grafana dashboard provisioning...${NC}"
cat > ./monitoring/grafana/provisioning/dashboards/dashboards.yml << 'EOF'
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
EOF

echo -e "${GREEN}✓ Grafana dashboard provisioning configured${NC}"
echo ""

# Create environment file
echo -e "${YELLOW}[6/8] Creating environment configuration...${NC}"
cat > ./monitoring/.env << 'EOF'
# Redis
REDIS_PORT=6380
REDIS_PASSWORD=

# Prometheus
PROMETHEUS_RETENTION=30d
PROMETHEUS_SCRAPE_INTERVAL=5m

# Grafana
GRAFANA_ADMIN_USER=admin
GRAFANA_ADMIN_PASSWORD=admin
GF_SECURITY_ALLOW_EMBEDDING=true
GF_SECURITY_ADMIN_USER=admin
GF_SECURITY_ADMIN_PASSWORD=admin

# Telegram
TELEGRAM_BOT_TOKEN=your_bot_token_here
TELEGRAM_CHAT_ID=your_chat_id_here

# SMTP (for email alerts)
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
EOF

echo -e "${YELLOW}[!] IMPORTANT: Update ./monitoring/.env with your Telegram and SMTP credentials${NC}"
echo -e "${GREEN}✓ Environment file created${NC}"
echo ""

# Start Docker containers
echo -e "${YELLOW}[7/8] Starting monitoring stack...${NC}"
docker-compose -f docker-compose.monitoring.yml up -d

echo -e "${GREEN}✓ Monitoring stack started${NC}"
echo ""

# Wait for services to be healthy
echo -e "${YELLOW}[8/8] Waiting for services to be healthy...${NC}"
services=("redis-monitoring" "prometheus" "prometheus-pushgateway" "grafana" "alertmanager")

for service in "${services[@]}"; do
  echo -n "Waiting for $service... "
  for i in {1..30}; do
    if docker ps | grep -q "$service"; then
      echo -e "${GREEN}✓${NC}"
      break
    fi
    if [ $i -eq 30 ]; then
      echo -e "${RED}✗ Timeout${NC}"
      exit 1
    fi
    sleep 2
  done
done

echo ""
echo -e "${GREEN}======================================"
echo "Setup Complete!"
echo "======================================${NC}"
echo ""
echo "Service endpoints:"
echo "  Prometheus:  http://localhost:9090"
echo "  Grafana:     http://localhost:3000 (admin/admin)"
echo "  Alertmanager: http://localhost:9093"
echo "  Redis:       localhost:6380"
echo "  InfluxDB:    http://localhost:8086"
echo ""
echo "Next steps:"
echo "1. Update ./monitoring/.env with your Telegram bot token and chat ID"
echo "2. Import the Grafana dashboard: TRADING_MONITORING.json"
echo "3. Configure your n8n workflows to send metrics to:"
echo "   - Redis: redis-monitoring:6379"
echo "   - Prometheus Push Gateway: http://prometheus-pushgateway:9091/metrics/job/trading"
echo "4. Test alert: http://localhost:9093 -> New Alert"
echo ""
echo "For production deployment:"
echo "  docker-compose -f docker-compose.monitoring.yml up -d --scale prometheus=1"
echo ""
