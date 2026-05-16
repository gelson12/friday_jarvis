# Trading Monitoring & Alerting - Complete Deployment Guide

**Last updated:** 2026-05-15  
**Status:** Production-ready

---

## Table of Contents
1. [Quick Start](#quick-start)
2. [Architecture Overview](#architecture-overview)
3. [Installation & Configuration](#installation--configuration)
4. [n8n Workflow Integration](#n8n-workflow-integration)
5. [Telegram Bot Setup](#telegram-bot-setup)
6. [Monitoring Dashboard](#monitoring-dashboard)
7. [Alert Configuration](#alert-configuration)
8. [Testing & Validation](#testing--validation)
9. [Troubleshooting](#troubleshooting)
10. [Production Deployment](#production-deployment)

---

## Quick Start

### For Windows (Local Development)

```powershell
# 1. Clone/navigate to Jarvis repo
cd C:\Users\Gelson\Downloads\Jarvis

# 2. Run setup script (ensure Docker Desktop is running)
.\MONITORING_SETUP.ps1 -ConfigureTelegram -TelegramBotToken "YOUR_TOKEN" -TelegramChatId "YOUR_CHAT_ID"

# 3. Verify services
docker ps | findstr /E "prometheus|grafana|redis|alertmanager"

# 4. Open dashboards
# Grafana: http://localhost:3000 (admin/admin)
# Prometheus: http://localhost:9090
# Alertmanager: http://localhost:9093
```

### For Linux/Mac

```bash
chmod +x MONITORING_SETUP.sh
./MONITORING_SETUP.sh

# Verify
docker-compose -f docker-compose.monitoring.yml ps
```

---

## Architecture Overview

```
┌─────────────────────────────────────────────────────────────────┐
│                    TRADING EXECUTION LAYER                       │
│                   (Signal generation + Orders)                   │
└──────────────────────────────┬──────────────────────────────────┘
                               │
                               ↓ (Webhook POST)
┌──────────────────────────────────────────────────────────────────┐
│                     N8N MONITORING WORKFLOW                       │
│  ┌────────────────────────────────────────────────────────────┐  │
│  │ 1. Extract Trade Data      (entry, exit, P&L, margin)    │  │
│  │ 2. Store Metrics in Cache  (Redis, rolling windows)      │  │
│  │ 3. Evaluate Thresholds     (win rate, margin, P&L)       │  │
│  │ 4. Check Anomalies         (IC degradation, regime)      │  │
│  │ 5. Send Alerts             (Telegram if triggered)       │  │
│  │ 6. Push Prometheus Metrics (every 5 min)                 │  │
│  │ 7. Generate Daily Report   (17:00 UTC email)             │  │
│  └────────────────────────────────────────────────────────────┘  │
└──────────┬──────────────────┬──────────────────┬────────────────┘
           │                  │                  │
           ↓                  ↓                  ↓
    ┌────────────┐    ┌──────────────┐   ┌─────────────┐
    │   Redis    │    │ Prometheus   │   │   Telegram  │
    │  (Cache)   │    │  (Timeseries)│   │   (Alerts)  │
    └────────────┘    └──────────────┘   └─────────────┘
           │                  │
           ↓                  ↓
    ┌──────────────────────────────────┐
    │      GRAFANA DASHBOARD           │
    │  (Real-time visualization)        │
    │  ┌──────────────────────────────┐ │
    │  │ Win Rate (50-trade)          │ │
    │  │ Daily P&L                    │ │
    │  │ Margin Level (live gauge)    │ │
    │  │ Sharpe/Sortino Ratios        │ │
    │  │ API Latency (per provider)   │ │
    │  │ Trade Volume & Consecutive   │ │
    │  └──────────────────────────────┘ │
    └──────────────────────────────────┘
```

---

## Installation & Configuration

### Step 1: Prerequisites

**Windows:**
- Docker Desktop (includes Docker Compose)
- PowerShell 5.1+
- 8GB RAM available for containers

**Linux/Mac:**
- Docker 20.10+
- Docker Compose 2.0+
- 8GB RAM

### Step 2: Clone/Setup Project Structure

```bash
# Ensure you're in Jarvis directory
cd Jarvis

# Verify files exist
ls -la TRADING_MONITORING.md
ls -la docker-compose.monitoring.yml
ls -la MONITORING_SETUP.ps1 (or MONITORING_SETUP.sh)
```

### Step 3: Configure Environment

Edit `monitoring/.env`:

```bash
# Essential
TELEGRAM_BOT_TOKEN=YOUR_TOKEN_FROM_BOTFATHER
TELEGRAM_CHAT_ID=YOUR_CHAT_ID

# SMTP (for email alerts)
SMTP_SERVER=smtp.gmail.com
SMTP_PORT=587
SMTP_USERNAME=your_email@gmail.com
SMTP_PASSWORD=your_app_specific_password

# Database
POSTGRES_PASSWORD=secure_random_password
INFLUXDB_ADMIN_PASSWORD=admin123
```

### Step 4: Start Monitoring Stack

**Windows:**
```powershell
.\MONITORING_SETUP.ps1
```

**Linux/Mac:**
```bash
chmod +x MONITORING_SETUP.sh
./MONITORING_SETUP.sh
```

### Step 5: Verify Services

```bash
# Check all containers running
docker-compose -f docker-compose.monitoring.yml ps

# Expected output:
# NAME                COMMAND                   STATE              PORTS
# trading-redis       redis-server --appendonly Up (healthy)       0.0.0.0:6380->6379/tcp
# trading-prometheus  /bin/prometheus ...       Up (healthy)       0.0.0.0:9090->9090/tcp
# trading-pushgateway /bin/pushgateway          Up (healthy)       0.0.0.0:9091->9091/tcp
# trading-grafana     /run.sh                   Up (healthy)       0.0.0.0:3000->3000/tcp
# trading-alertmanager /bin/alertmanager        Up (healthy)       0.0.0.0:9093->9093/tcp
```

---

## n8n Workflow Integration

### Step 1: Import Workflow

1. Open n8n UI (http://localhost:5678 or your deployed instance)
2. Click **Workflows** → **Import**
3. Select `trading-monitoring-workflow.json`
4. Click **Import**

### Step 2: Configure Nodes

#### 1. Trade Execution Webhook Node
- **Webhook URL:** Auto-generated (something like `https://your-domain.com/webhook/trading`)
- **Method:** POST
- **Copy this URL** for your trading system

#### 2. Redis Configuration (if using local Redis)
Update the "Store Metrics in Cache" node:
```javascript
// Change this line
const redis = $node.getContext().redis;

// To connect to Redis running in Docker
const redis = require('redis').createClient({
  host: 'redis-monitoring',  // Docker service name
  port: 6379,
  db: 0
});
```

#### 3. Telegram Configuration
Update "Send Telegram Alert" node:
- **Credentials:** Create new "Telegram" credential
  - Bot Token: `YOUR_BOT_TOKEN`
  - Chat ID: `YOUR_CHAT_ID`

#### 4. Email Configuration (optional)
Update "Send Daily Email Report" node:
- **Credentials:** Create new "Gmail" or "SMTP" credential
  - From: gelson_m@hotmail.com
  - Recipient: Same or different email
  - SMTP Server: smtp.gmail.com
  - Port: 587
  - Username/Password: Your email credentials

### Step 3: Test Webhook

```bash
# Send test trade
curl -X POST http://localhost:5678/webhook/trading \
  -H "Content-Type: application/json" \
  -d '{
    "id": "test_001",
    "direction": "BUY",
    "entry_price": 50000,
    "exit_price": 51000,
    "size": 0.1,
    "pnl": 100,
    "margin_level": 3.5,
    "api_latency_anthropic": 2000,
    "api_latency_groq": 450
  }'
```

### Step 4: Activate Workflow

1. In n8n UI, click the **Active** toggle
2. Verify status shows "Active"
3. Monitor **Execution History** for incoming trades

---

## Telegram Bot Setup

### Step 1: Create Bot (BotFather)

```
1. Open Telegram and search for @BotFather
2. Send /newbot
3. BotFather: "Alright! Let's create a new bot. How are we going to call it?"
   → Reply: Jarvis Trading Bot
4. BotFather: "Good. Now let's choose a username for your bot."
   → Reply: jarvis_trading_bot
5. BotFather will respond with:
   "Done! Congratulations on your new bot. You will find it at t.me/jarvis_trading_bot.
    Use this token to access the HTTP API:
    1234567890:ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefgh"
   → Copy this token
```

### Step 2: Get Chat ID

```bash
# Option A: Use bot to get chat ID
# 1. Message your bot: /start
# 2. Get updates to find chat ID:
curl "https://api.telegram.org/bot<YOUR_TOKEN>/getUpdates"

# Look for:
# {"ok":true,"result":[{"update_id":123456789,"message":{"message_id":1,"date":1234567890,"chat":{"id":987654321,...}}}]}
# Chat ID is: 987654321

# Option B: Create dedicated channel
# 1. Create private channel in Telegram
# 2. Add @jarvis_trading_bot as administrator
# 3. Copy channel ID (starts with -100)
```

### Step 3: Test Bot

```bash
# Send test message
curl -X POST "https://api.telegram.org/bot<YOUR_TOKEN>/sendMessage" \
  -H "Content-Type: application/json" \
  -d "{
    \"chat_id\": \"<YOUR_CHAT_ID>\",
    \"text\": \"Test from Jarvis Trading Bot\",
    \"parse_mode\": \"HTML\"
  }"
```

---

## Monitoring Dashboard

### Access Grafana

1. Open http://localhost:3000
2. Login: admin / admin (change password on first login)
3. Click **+** → **Import Dashboard**

### Import Dashboard JSON

```bash
# The JSON is automatically generated from TRADING_MONITORING.md Section 4
# Manual import:
1. In Grafana: Settings → Dashboards → Import
2. Copy JSON from TRADING_MONITORING.md (Section 4)
3. Click "Load"
4. Select Data Source: Prometheus
5. Click "Import"
```

### Dashboard Panels

**Panel 1: Win Rate (50-Trade)**
- Query: `crypto_win_rate{window="50"}`
- Type: Time Series
- Thresholds: 45% (red), 48% (yellow), 50%+ (green)

**Panel 2: Daily P&L**
- Query: `crypto_daily_pnl_usd`
- Type: Time Series
- Threshold: -1000 (red), -750 (yellow)

**Panel 3: Margin Level**
- Query: `crypto_margin_level`
- Type: Gauge
- Threshold: 2.0 (red), 2.5 (yellow), 3.5+ (green)

**Panel 4: Sharpe/Sortino**
- Queries: `crypto_sharpe_ratio`, `crypto_sortino_ratio`
- Type: Time Series
- Target: >1.0 is good

**Panel 5: API Latency**
- Queries: `crypto_api_latency_ms{provider="anthropic"}`, `crypto_api_latency_ms{provider="groq"}`
- Type: Bar Chart or Table

**Panel 6: Trade Count**
- Query: `crypto_trade_count_total`
- Type: Stat
- Shows: Total trades today

---

## Alert Configuration

### Alert Types

1. **Critical (Immediate Telegram)**
   - Win rate < 45%
   - Margin level < 2.0
   - Daily loss > -2%
   - API error rate > 5%

2. **Warning (Batched Telegram, 5-min delay)**
   - Win rate 45-48%
   - Margin level 2.0-2.5
   - Daily loss -1.5% to -2%
   - Consecutive losses > 8

3. **Info (Email, daily summary)**
   - No trades in 1 hour
   - IC degradation > 10%
   - Regime change detected

### Edit Alert Rules

Edit `prometheus-rules.yml`:

```yaml
- alert: CryptoTradingWinRateCritical
  expr: crypto_win_rate{window="50"} < 0.45
  for: 1m  # Change duration before alert fires
  annotations:
    description: "Custom message: {{ $value }}"
```

Reload:
```bash
# Copy updated file into container
docker cp prometheus-rules.yml trading-prometheus:/etc/prometheus/rules/

# Reload Prometheus (no restart needed)
curl -X POST http://localhost:9090/-/reload
```

### Telegram Message Template

Edit `alertmanager.yml` `telegram_configs`:

```yaml
- name: 'telegram-critical'
  telegram_configs:
    - bot_token: '${TELEGRAM_BOT_TOKEN}'
      chat_id: '${TELEGRAM_CHAT_ID}'
      parse_mode: 'HTML'
      message: |
        🚨 <b>{{ .AlertName }}</b>
        {{ .Annotations.description }}
        Action: {{ .Annotations.action }}
```

---

## Testing & Validation

### Test 1: Simulate Low Win Rate

```javascript
// n8n Code node
const redis = require('redis').createClient();
const trades = [];

// Create 50 trades with 42% win rate
for (let i = 0; i < 50; i++) {
  trades.push(JSON.stringify({
    is_win: Math.random() < 0.42,
    pnl: Math.random() * 200 - 100,
    margin_level: 3.5,
    signal_confidence: 0.5,
  }));
}

await redis.del('trading:rolling:50trades:all', 'trading:rolling:50trades:wins');
await redis.rpush('trading:rolling:50trades:all', ...trades);

const wins = trades.filter(t => JSON.parse(t).is_win);
await redis.rpush('trading:rolling:50trades:wins', ...wins);

return { 
  simulated_trades: 50,
  wins: wins.length,
  win_rate: (wins.length / 50 * 100).toFixed(2) + '%'
};
```

Expected: Telegram alert in <1 min

### Test 2: Simulate Margin Alert

```javascript
// Add trade with margin_level = 1.9
const trade = {
  is_win: true,
  pnl: 50,
  margin_level: 1.9,  // CRITICAL
  signal_confidence: 0.7,
};

const redis = require('redis').createClient();
await redis.rpush('trading:rolling:50trades:all', JSON.stringify(trade));

return { alert: 'MARGIN_CRITICAL', level: 1.9 };
```

Expected: Immediate Telegram alert

### Test 3: Verify Prometheus Metrics

```bash
# Query Prometheus API
curl "http://localhost:9090/api/v1/query?query=crypto_win_rate"

# Expected response:
# {"status":"success","data":{"resultType":"instant","result":[{"metric":{"window":"50"},"value":["1234567890","0.52"]}]}}
```

### Test 4: Check Alert Rules

```bash
# Get Prometheus alerts status
curl "http://localhost:9090/api/v1/alerts"

# Get all rules
curl "http://localhost:9090/api/v1/rules"
```

### Test 5: Manual Alertmanager Trigger

```bash
# Send test alert to Alertmanager
curl -X POST http://localhost:9093/api/v1/alerts \
  -H "Content-Type: application/json" \
  -d '[{
    "labels": {
      "alertname": "TestAlert",
      "severity": "critical",
      "metric": "win_rate"
    },
    "annotations": {
      "summary": "This is a test alert",
      "description": "Win rate dropped to 44%",
      "action": "Review signals"
    }
  }]'
```

Expected: Telegram alert received within 10 seconds

---

## Troubleshooting

### Redis Connection Failed

```bash
# Check Redis is running
docker logs trading-redis

# Test connection
docker exec trading-redis redis-cli ping
# Expected: PONG

# If failing, restart
docker restart trading-redis
```

### Prometheus Not Scraping Metrics

```bash
# Check Prometheus logs
docker logs trading-prometheus | tail -20

# Check scrape config
curl http://localhost:9090/api/v1/targets

# Verify pushgateway is running
curl http://localhost:9091/-/healthy
```

### Grafana Dashboard Not Updating

```bash
# 1. Check Prometheus datasource
# Grafana UI → Settings → Data Sources → Prometheus → Test

# 2. Verify Prometheus has data
curl "http://localhost:9090/api/v1/query?query=crypto_win_rate"

# 3. Check dashboard queries
# Grafana UI → Dashboard → Panel → Edit → Query
# Look for error messages

# 4. Restart Grafana if needed
docker restart trading-grafana
```

### Telegram Alerts Not Sending

```bash
# Check Alertmanager logs
docker logs trading-alertmanager | grep -i telegram

# Verify Telegram token
curl "https://api.telegram.org/bot<TOKEN>/getMe"
# Should return bot info

# Test direct message
curl -X POST "https://api.telegram.org/bot<TOKEN>/sendMessage" \
  -d "chat_id=<CHAT_ID>&text=Test"

# Check AlertManager config
docker exec trading-alertmanager cat /etc/alertmanager/alertmanager.yml
```

### n8n Webhook Not Receiving Trades

```bash
# Check n8n logs
docker logs n8n | grep -i webhook

# Verify webhook URL
# In n8n: Workflows → [workflow] → Trigger node → Copy URL

# Test webhook manually
curl -X POST https://your-n8n-instance/webhook/trading \
  -H "Content-Type: application/json" \
  -d '{"test": true}'

# Check n8n execution history
# UI → Workflows → [workflow] → Executions tab
```

### Docker Compose Network Issues

```bash
# Check network
docker network ls

# Check if containers can reach each other
docker exec trading-prometheus curl http://prometheus-pushgateway:9091

# Restart entire stack
docker-compose -f docker-compose.monitoring.yml down
docker-compose -f docker-compose.monitoring.yml up -d
```

---

## Production Deployment

### Railway Deployment

1. **Add monitoring services to Railway project**

```bash
# Clone monitoring config
git add docker-compose.monitoring.yml
git add prometheus.yml prometheus-rules.yml alertmanager.yml
git add TRADING_MONITORING.md
git commit -m "feat: Add trading monitoring infrastructure"
git push
```

2. **Add to Railway**

```bash
railway link  # Link to Railway project

# Add environment variables
railway variables set TELEGRAM_BOT_TOKEN="your_token"
railway variables set TELEGRAM_CHAT_ID="your_chat_id"
railway variables set POSTGRES_PASSWORD="secure_password"

# Deploy
railway up
```

3. **Verify on Railway**

```bash
# Check service status
railway status

# View logs
railway logs --service trading-prometheus
railway logs --service trading-grafana
```

### Scaling for High-Volume Trading

**Optimize for 1000+ trades/day:**

1. **Use TimescaleDB instead of Prometheus for long-term storage**
   - Already included in `docker-compose.monitoring.yml`
   - Update Prometheus remote_write config

2. **Increase Prometheus retention**
   ```yaml
   # prometheus-rules.yml
   global:
     scrape_interval: 2m  # Reduce from 5m
     retention: 90d       # Increase from 30d
   ```

3. **Scale Redis**
   ```bash
   # Use Redis Sentinel for HA
   docker-compose -f docker-compose.monitoring.yml up -d --scale redis=3
   ```

4. **Add InfluxDB for metrics**
   - Already in docker-compose.monitoring.yml
   - Use for high-cardinality metrics (per-signal stats)

5. **Optimize Grafana**
   - Use variables to filter data
   - Pre-aggregate metrics in Prometheus
   - Use Loki for logs instead of stdout

---

## Maintenance

### Daily Tasks
- [ ] Review Grafana dashboard for anomalies
- [ ] Check alert history in Alertmanager
- [ ] Verify Telegram alerts received

### Weekly Tasks
- [ ] Archive alert logs: `prometheus` → TimescaleDB
- [ ] Review IC degradation trends
- [ ] Analyze regime change patterns
- [ ] Update signal models if IC < previous week

### Monthly Tasks
- [ ] Backup Grafana dashboards
- [ ] Review Prometheus retention settings
- [ ] Clean up old metrics in Redis
- [ ] Update thresholds based on trading patterns

### Alerts Checklist

```
Win Rate Alerts:
  ✓ 48% warning (check)
  ✓ 45% critical (halt preparation)

Margin Alerts:
  ✓ 2.5 warning (reduce size)
  ✓ 2.0 critical (reduce leverage)

P&L Alerts:
  ✓ -1.5% warning (slow down)
  ✓ -2.0% critical (HALT)

API Alerts:
  ✓ >3% error rate warning
  ✓ >5% error rate critical

Signal Quality:
  ✓ IC degradation >10% warning
  ✓ IC degradation >20% critical
  ✓ Regime change detected (info)
```

---

## Support & Resources

- **Prometheus Docs:** https://prometheus.io/docs
- **Grafana Docs:** https://grafana.com/docs
- **Alertmanager Docs:** https://prometheus.io/docs/alerting/latest/alertmanager
- **n8n Docs:** https://docs.n8n.io
- **Telegram Bot API:** https://core.telegram.org/bots/api

---

**Last Updated:** 2026-05-15  
**Next Review:** 2026-06-15  
**Status:** Production-ready, tested locally
