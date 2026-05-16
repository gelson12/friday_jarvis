# Trading Monitoring - Quick Reference

## File Structure

```
Jarvis/
├── TRADING_MONITORING.md              ← Detailed specs (sections 1-8)
├── TRADING_MONITORING_DEPLOYMENT.md   ← Complete setup guide
├── MONITORING_QUICK_REFERENCE.md      ← This file
├── docker-compose.monitoring.yml      ← Docker containers
├── prometheus.yml                     ← Prometheus scrape config
├── prometheus-rules.yml               ← Alert rules
├── alertmanager.yml                   ← Alert routing (Telegram, Email)
├── MONITORING_SETUP.ps1               ← Windows setup script
├── MONITORING_SETUP.sh                ← Linux/Mac setup script
├── trading-monitoring-workflow.json   ← n8n workflow (import this!)
└── monitoring/                        ← Runtime data
    ├── prometheus/rules/
    ├── grafana/provisioning/
    ├── alertmanager/
    └── .env                           ← Secrets (create this!)
```

## Quick Commands

### Start Stack (Windows)
```powershell
.\MONITORING_SETUP.ps1 -ConfigureTelegram -TelegramBotToken "123:ABC" -TelegramChatId "999"
```

### Start Stack (Linux/Mac)
```bash
chmod +x MONITORING_SETUP.sh
./MONITORING_SETUP.sh
```

### Check Services
```bash
docker-compose -f docker-compose.monitoring.yml ps
```

### View Logs
```bash
docker-compose -f docker-compose.monitoring.yml logs -f prometheus
docker-compose -f docker-compose.monitoring.yml logs -f grafana
docker-compose -f docker-compose.monitoring.yml logs -f redis-monitoring
docker-compose -f docker-compose.monitoring.yml logs -f alertmanager
```

### Stop Stack
```bash
docker-compose -f docker-compose.monitoring.yml down
```

### Restart Service
```bash
docker-compose -f docker-compose.monitoring.yml restart grafana
```

## Service URLs

| Service | URL | Credentials |
|---------|-----|-------------|
| Grafana | http://localhost:3000 | admin/admin |
| Prometheus | http://localhost:9090 | None |
| Alertmanager | http://localhost:9093 | None |
| Push Gateway | http://localhost:9091 | None |
| Redis | localhost:6380 | None |
| InfluxDB | http://localhost:8086 | admin/admin123 |

## Alert Thresholds at a Glance

| Metric | Warning | Critical | Action |
|--------|---------|----------|--------|
| Win Rate (50-trade) | 48% | 45% | Review signals / HALT |
| Daily P&L | -1.5% | -2% | Reduce size / HALT |
| Margin Level | 2.5 | 2.0 | Monitor / Reduce leverage |
| API Error Rate | 3% | 5% | Monitor / Failover |
| Consecutive Losses | 5 | 8 | Monitor / Pause |
| IC Degradation | -10% | -20% | Monitor / Retrain |

## Telegram Bot Setup (30 seconds)

```bash
# 1. Open Telegram → Search @BotFather
# 2. Send: /newbot
# 3. Name: "Jarvis Trading Bot"
# 4. Username: "jarvis_trading_bot"
# 5. Copy token

# 6. Get chat ID
curl "https://api.telegram.org/bot<TOKEN>/getUpdates"
# Find "chat":{"id":XXXXX}

# 7. Test message
curl -X POST "https://api.telegram.org/bot<TOKEN>/sendMessage" \
  -d "chat_id=<CHAT_ID>&text=Test"

# 8. Add to monitoring/.env:
TELEGRAM_BOT_TOKEN=<TOKEN>
TELEGRAM_CHAT_ID=<CHAT_ID>
```

## Import n8n Workflow (2 minutes)

```
1. Open n8n UI
2. Click Workflows → Import
3. Select trading-monitoring-workflow.json
4. Configure nodes:
   - Telegram: Add bot token + chat ID
   - Email: Add Gmail credentials (optional)
5. Test: Send POST to webhook URL
6. Activate workflow
```

## Send Test Trade via Webhook

```bash
curl -X POST http://localhost:5678/webhook/trading \
  -H "Content-Type: application/json" \
  -d '{
    "id": "trade_001",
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

Expected: Alert in Telegram within 10s (if win rate triggers)

## Dashboard Access

| Panel | Query | What It Shows |
|-------|-------|---------------|
| Win Rate | `crypto_win_rate{window="50"}` | Last 50 trades (%) |
| Daily P&L | `crypto_daily_pnl_usd` | Today's profit/loss |
| Margin Level | `crypto_margin_level` | Current account margin |
| Sharpe Ratio | `crypto_sharpe_ratio` | Risk-adjusted return |
| API Latency | `crypto_api_latency_ms` | Provider speed (ms) |

## Prometheus Query Examples

```promql
# Win rate trend (last 7 days)
crypto_win_rate{window="50"}

# Daily P&L (positive = profit)
crypto_daily_pnl_usd

# 1-hour average margin level
avg_over_time(crypto_margin_level[1h])

# 5-day rolling Sharpe ratio
avg_over_time(crypto_sharpe_ratio[5d])

# API latency by provider
avg(crypto_api_latency_ms) by (provider)

# Alert: Win rate < 45%
crypto_win_rate{window="50"} < 0.45
```

## Alert Priority & Response

### 🔴 CRITICAL (Immediate)
- Win rate < 45% → Review signal model
- Margin level < 2.0 → Reduce leverage NOW
- Daily loss > -2% → HALT trading
- API error > 5% → Check provider status

**Action:** Read Telegram alert, check Grafana, pause if needed

### 🟡 WARNING (5-10 min)
- Win rate 45-48% → Monitor closely
- Margin 2.0-2.5 → Reduce position size
- Daily loss -1.5 to -2% → Slow down
- IC degradation > 10% → Review model

**Action:** Monitor dashboard, wait for next signal

### ℹ️ INFO (Daily summary)
- No trades in 1 hour → Check market
- Regime change → Adjust strategy
- Consecutive losses > 5 → Review recent trades

**Action:** Review daily email, optional action

## Prometheus Alert Rules Location

```bash
# Edit rules
nano monitoring/prometheus/rules/trading-rules.yml

# Reload Prometheus (no restart)
curl -X POST http://localhost:9090/-/reload

# Check rules loaded
curl http://localhost:9090/api/v1/rules | jq '.data.groups[0].rules'
```

## Grafana Dashboard JSON Import

```
1. Grafana UI → + → Import
2. Paste JSON from TRADING_MONITORING.md (Section 4)
3. Data Source: Prometheus
4. Import
5. Verify all panels have data
```

## Check n8n Webhook URL

```
1. n8n UI → Workflows → [Your workflow]
2. Click webhook trigger node
3. Copy "Webhook URL"
4. This is where your trading system POSTs trades
```

## Daily Checklist

- [ ] Open Grafana dashboard (http://localhost:3000)
- [ ] Verify Prometheus scraping (http://localhost:9090)
- [ ] Check Alertmanager alerts (http://localhost:9093)
- [ ] Review n8n execution history
- [ ] Check Telegram for any alerts overnight
- [ ] Export metrics to Grafana (optional, for archival)

## Monthly Maintenance

```bash
# Backup Grafana dashboards
docker exec trading-grafana grafana-cli \
  --admin-user admin \
  --admin-password admin \
  export-all /tmp/dashboards.json

# Clean old metrics (keep last 30 days)
docker exec trading-prometheus \
  curl -X DELETE http://localhost:9090/admin/tsdb/delete_series?match[]=crypto_

# Rotate logs
docker logs --tail 100 trading-prometheus > prometheus-$(date +%Y%m%d).log

# Verify Redis memory usage
docker exec trading-redis redis-cli INFO memory
```

## Troubleshooting Checklist

```
[ ] Services running?           docker-compose ps
[ ] Prometheus has data?        curl http://localhost:9090/metrics
[ ] Redis responding?           redis-cli -p 6380 ping
[ ] Grafana datasource works?   Grafana UI → Settings → Data Sources
[ ] Telegram token valid?       curl https://api.telegram.org/bot<TOKEN>/getMe
[ ] n8n webhook receiving?      Check Executions tab
[ ] Alerts firing?              http://localhost:9093 → Active Alerts
```

## Production Deployment Checklist

```
[ ] Update monitoring/.env with production secrets
[ ] Configure SMTP credentials (for email alerts)
[ ] Set TELEGRAM_BOT_TOKEN & TELEGRAM_CHAT_ID
[ ] Increase Prometheus retention (30d → 90d)
[ ] Set up TimescaleDB for long-term storage
[ ] Enable Alertmanager PagerDuty/Slack webhook
[ ] Test all alert paths (Telegram, Email)
[ ] Set up backup cron job for Grafana dashboards
[ ] Enable Prometheus authentication (optional)
[ ] Configure reverse proxy (Nginx) for Grafana
[ ] Set up WAF rules for alert endpoints
```

## Common Errors & Solutions

| Error | Cause | Fix |
|-------|-------|-----|
| `connection refused` | Redis down | `docker restart trading-redis` |
| `no data in Prometheus` | Pushgateway not running | `docker restart trading-pushgateway` |
| `Telegram not sending` | Invalid token/chat | Verify in `monitoring/.env` |
| `Grafana no data` | Wrong datasource | UI → Settings → Data Sources → Test |
| `Alert not firing` | No data for query | Check `curl http://localhost:9090/metrics` |

## Key Metrics to Monitor

1. **Win Rate Trend**
   - Target: > 50%
   - Warning: 48-50%
   - Critical: < 45%

2. **Expectancy Per Trade**
   - Target: > $20 USD
   - Shows: Signal quality

3. **Sharpe Ratio**
   - Target: > 1.0
   - Good: > 0.5
   - Poor: < 0.2

4. **Drawdown**
   - Target: < 10%
   - Warning: 10-15%
   - Critical: > 20%

5. **Margin Level**
   - Safe: > 3.0
   - Caution: 2.5-3.0
   - Danger: < 2.0

## Integration Points

```
┌──────────────┐
│ Trading Bot  │  Send trade data (POST /webhook/trading)
└──────┬───────┘
       │
       ↓
┌──────────────────┐
│ n8n Workflow     │  Extract, validate, alert
└──────┬───────────┘
       │
       ├─→ Redis (metrics cache)
       ├─→ Prometheus (time-series)
       ├─→ Telegram (alerts)
       └─→ Email (daily summary)
       
       ↓
┌──────────────────┐
│ Grafana          │  Visualize metrics
└──────────────────┘
```

## API Endpoints

```
Prometheus:
  GET  /metrics                    → Metrics in text format
  GET  /api/v1/query               → Query time-series
  GET  /api/v1/targets             → Scrape targets
  POST /-/reload                   → Reload config

Push Gateway:
  POST /metrics/job/{job}          → Push metrics
  GET  /metrics                    → View metrics

Grafana:
  GET  /api/datasources            → List datasources
  GET  /api/dashboards             → List dashboards
  POST /api/dashboards/db          → Save dashboard

Alertmanager:
  GET  /api/v1/alerts              → Active alerts
  POST /api/v1/alerts              → Send alert
```

---

**Last Updated:** 2026-05-15  
**Quick Setup Time:** ~10 minutes  
**Status:** Ready for production
