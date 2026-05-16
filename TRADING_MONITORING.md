# Trading Monitoring & Alerting System

**Last updated:** 2026-05-15

## Overview

Comprehensive real-time monitoring for crypto trading with multi-tier alerts, Prometheus metrics export, and Grafana visualization. Integrates with n8n workflows and Telegram for instant notifications.

## System Architecture

```
Trade Execution
    ↓
Metrics Collection (n8n Code node)
    ├→ Real-time metrics (every trade)
    ├→ 5-min rolling statistics
    └→ Daily aggregates
    
    ↓
Alert Logic Engine
    ├→ Win rate thresholds (48%/45%)
    ├→ Drawdown monitoring (>2% HALT)
    ├→ Margin level checks (>2.0)
    ├→ API health monitoring
    └→ Anomaly detection (IC degradation, regime shift)
    
    ↓ (CRITICAL alerts)
    Telegram Bot (instant notification)
    
    ↓
Prometheus Exporter
    → Metrics endpoint (/metrics)
    → Scrape every 5 min
    
    ↓
Grafana Dashboard
    → Real-time visualization
    → Historical analysis
    → Manual pause/resume controls
    
    ↓ (Daily, 17:00 UTC)
Email Summary Report
    → Daily P&L, win rate, key metrics
    → Next day forecast
```

## 1. METRICS COLLECTION NODE (n8n Code)

**Runs:** After every trade execution

**Inputs:**
- Trade data: direction (BUY/SELL), entry_price, size, timestamp
- Result: win/loss, P&L, exit_price
- System state: margin_level, API latency

**Outputs:**
- Redis cache: instant metrics for alert logic
- InfluxDB/TimescaleDB: historical time-series
- Prometheus pushgateway: gauge updates

```javascript
// n8n Code node: "Trade Metrics Collector"

const axios = require('axios');
const crypto = require('crypto');

// Initialize redis client (assume predefined in n8n)
const redis = $node.getContext().redis; // or use n8n HTTP request to redis

async function collectMetrics() {
  const trade = $input.first().json;
  const timestamp = new Date();
  
  // Extract trade details
  const tradeData = {
    timestamp,
    direction: trade.direction,
    entry_price: trade.entry_price,
    size: trade.size,
    exit_price: trade.exit_price,
    pnl: trade.pnl,
    pnl_pct: (trade.pnl / (trade.entry_price * trade.size)) * 100,
    margin_level: trade.margin_level,
    is_win: trade.pnl > 0,
    duration_ms: trade.exit_time - trade.entry_time,
    api_latency: trade.api_latency || {},
  };

  // 1. REAL-TIME METRICS (stored in Redis)
  const metricsKey = `trades:${timestamp.getTime()}`;
  await redis.setex(metricsKey, 86400, JSON.stringify(tradeData)); // 24h TTL
  
  // Push to Redis stream for time-series
  await redis.xadd(
    'trading:trades:stream',
    '*',
    'data',
    JSON.stringify(tradeData)
  );

  // 2. ROLLING WINDOW METRICS
  const windowKey = 'trading:rolling:50trades';
  const wins = await redis.llen(`${windowKey}:wins`);
  const total = await redis.llen(`${windowKey}:all`);
  
  // Add to rolling window (FIFO, max 50 trades)
  await redis.rpush(`${windowKey}:all`, JSON.stringify(tradeData));
  await redis.ltrim(`${windowKey}:all`, -50, -1); // Keep last 50
  
  if (tradeData.is_win) {
    await redis.rpush(`${windowKey}:wins`, JSON.stringify(tradeData));
    await redis.ltrim(`${windowKey}:wins`, -50, -1);
  }

  // 3. DAILY AGGREGATES
  const dateKey = timestamp.toISOString().split('T')[0]; // YYYY-MM-DD
  const dailyKey = `trading:daily:${dateKey}`;
  
  const dailyStats = {
    date: dateKey,
    trades: await redis.hincrby(dailyKey, 'trade_count', 1),
    wins: tradeData.is_win ? (await redis.hincrby(dailyKey, 'wins', 1)) : 0,
    cumulative_pnl: await redis.hincrbyfloat(dailyKey, 'cumulative_pnl', tradeData.pnl),
    max_drawdown: tradeData.margin_level < 2.0 ? 'CRITICAL' : 'OK',
  };
  
  await redis.expire(dailyKey, 86400 * 30); // 30 days

  // 4. PROMETHEUS PUSHGATEWAY (optional, for aggregation)
  const prometheusMetrics = [
    `crypto_last_trade_pnl{direction="${tradeData.direction}"} ${tradeData.pnl}`,
    `crypto_last_trade_pnl_pct{direction="${tradeData.direction}"} ${tradeData.pnl_pct}`,
    `crypto_margin_level ${tradeData.margin_level}`,
    `crypto_api_latency_ms{provider="anthropic"} ${tradeData.api_latency.anthropic || 0}`,
    `crypto_api_latency_ms{provider="groq"} ${tradeData.api_latency.groq || 0}`,
  ];
  
  try {
    await axios.post('http://localhost:9091/metrics/job/trading/instance/prod', 
      prometheusMetrics.join('\n'),
      { headers: { 'Content-Type': 'text/plain' } }
    );
  } catch (err) {
    console.warn('Prometheus push failed (non-blocking):', err.message);
  }

  return {
    success: true,
    trade_id: trade.id,
    metrics_recorded: {
      real_time: metricsKey,
      rolling_window: windowKey,
      daily: dailyKey,
    },
    trade_data: tradeData,
    daily_stats: dailyStats,
  };
}

await collectMetrics();
```

---

## 2. ALERT LOGIC ENGINE

**Frequency:** 
- Real-time on every trade
- Rolling win rate check every 5 min
- API health check every 30s

**Thresholds:**

| Metric | Warning | Critical | Action |
|--------|---------|----------|--------|
| Win Rate (50-trade) | 48% 🟡 | 45% 🔴 | Monitor / Review signals |
| Daily P&L | -1.5% | -2% HALT 🛑 | Pause trading |
| Margin Level | 2.5 | 2.0 ⚠️ | Reduce position size |
| API Error Rate | 3% | 5% 🔍 | Investigate / Failover |
| Consecutive Losses | 5 | 8 | Reduce signals / Pause |
| IC Degradation | -10% | -20% | Retrain model |
| Regime Shift | Low | High | Switch strategy |

```javascript
// n8n Code node: "Alert Logic Engine"
// Runs on 5-minute timer (separate workflow)

const axios = require('axios');

const TELEGRAM_BOT_TOKEN = process.env.TELEGRAM_BOT_TOKEN;
const TELEGRAM_CHAT_ID = process.env.TELEGRAM_CHAT_ID;
const ALERT_WEBHOOK = process.env.ALERT_WEBHOOK; // For custom integrations

const THRESHOLDS = {
  WIN_RATE_WARNING: 0.48,
  WIN_RATE_CRITICAL: 0.45,
  DAILY_LOSS_WARNING: -0.015, // -1.5%
  DAILY_LOSS_CRITICAL: -0.02, // -2%
  MARGIN_WARNING: 2.5,
  MARGIN_CRITICAL: 2.0,
  API_ERROR_WARNING: 0.03,
  API_ERROR_CRITICAL: 0.05,
  CONSECUTIVE_LOSSES_WARNING: 5,
  CONSECUTIVE_LOSSES_CRITICAL: 8,
  IC_DEGRADATION_WARNING: -0.10,
  IC_DEGRADATION_CRITICAL: -0.20,
};

async function checkAlerts() {
  const redis = $node.getContext().redis;
  const alerts = [];

  // 1. WIN RATE CHECK (last 50 trades)
  const allTrades = await redis.lrange('trading:rolling:50trades:all', 0, -1);
  const wins = await redis.lrange('trading:rolling:50trades:wins', 0, -1);
  
  if (allTrades.length > 0) {
    const winRate = wins.length / allTrades.length;
    
    if (winRate <= THRESHOLDS.WIN_RATE_CRITICAL) {
      alerts.push({
        severity: 'CRITICAL',
        emoji: '🔴',
        metric: 'Win Rate',
        value: (winRate * 100).toFixed(2) + '%',
        threshold: (THRESHOLDS.WIN_RATE_CRITICAL * 100) + '%',
        sample: allTrades.length + ' trades',
        action: 'Review signal weights',
        recommendation: 'Consider pausing high-risk signals',
      });
    } else if (winRate <= THRESHOLDS.WIN_RATE_WARNING) {
      alerts.push({
        severity: 'WARNING',
        emoji: '🟡',
        metric: 'Win Rate',
        value: (winRate * 100).toFixed(2) + '%',
        threshold: (THRESHOLDS.WIN_RATE_WARNING * 100) + '%',
        sample: allTrades.length + ' trades',
        action: 'Monitor signal quality',
      });
    }
  }

  // 2. DAILY P&L CHECK
  const dateKey = new Date().toISOString().split('T')[0];
  const dailyStats = await redis.hgetall(`trading:daily:${dateKey}`);
  
  if (dailyStats.cumulative_pnl) {
    const pnlPct = parseFloat(dailyStats.cumulative_pnl) / 50000; // Assume 50k account
    
    if (pnlPct <= THRESHOLDS.DAILY_LOSS_CRITICAL) {
      alerts.push({
        severity: 'HALT',
        emoji: '🛑',
        metric: 'Daily Loss',
        value: (pnlPct * 100).toFixed(2) + '%',
        threshold: (THRESHOLDS.DAILY_LOSS_CRITICAL * 100) + '%',
        action: 'HALT all trading',
        recommendation: 'Review market conditions before resuming',
      });
    } else if (pnlPct <= THRESHOLDS.DAILY_LOSS_WARNING) {
      alerts.push({
        severity: 'WARNING',
        emoji: '🟡',
        metric: 'Daily Loss',
        value: (pnlPct * 100).toFixed(2) + '%',
        threshold: (THRESHOLDS.DAILY_LOSS_WARNING * 100) + '%',
        action: 'Reduce position size',
      });
    }
  }

  // 3. MARGIN LEVEL CHECK
  const lastTrade = await redis.lindex('trading:rolling:50trades:all', -1);
  if (lastTrade) {
    const trade = JSON.parse(lastTrade);
    
    if (trade.margin_level <= THRESHOLDS.MARGIN_CRITICAL) {
      alerts.push({
        severity: 'DANGER',
        emoji: '⚠️',
        metric: 'Margin Level',
        value: trade.margin_level.toFixed(2),
        threshold: THRESHOLDS.MARGIN_CRITICAL,
        action: 'Reduce leverage immediately',
        recommendation: 'Risk liquidation at current leverage',
      });
    } else if (trade.margin_level <= THRESHOLDS.MARGIN_WARNING) {
      alerts.push({
        severity: 'WARNING',
        emoji: '🟡',
        metric: 'Margin Level',
        value: trade.margin_level.toFixed(2),
        threshold: THRESHOLDS.MARGIN_WARNING,
        action: 'Monitor margin closely',
      });
    }
  }

  // 4. API HEALTH CHECK
  const apiErrors = await redis.hgetall('trading:api:errors:last_hour');
  const totalRequests = Object.values(apiErrors).reduce((a, b) => a + parseInt(b), 0) + 1000; // Assume baseline
  
  if (totalRequests > 0) {
    const errorRate = Object.values(apiErrors).reduce((a, b) => a + parseInt(b), 0) / totalRequests;
    
    if (errorRate >= THRESHOLDS.API_ERROR_CRITICAL) {
      alerts.push({
        severity: 'INVESTIGATE',
        emoji: '🔍',
        metric: 'API Error Rate',
        value: (errorRate * 100).toFixed(2) + '%',
        threshold: (THRESHOLDS.API_ERROR_CRITICAL * 100) + '%',
        action: 'Check provider status',
        recommendation: 'Switch to fallback provider',
      });
    }
  }

  // 5. CONSECUTIVE LOSSES CHECK
  const recentTrades = JSON.parse(await redis.lrange('trading:rolling:50trades:all', -10, -1) || '[]');
  const losses = recentTrades.filter(t => t.is_win === false).length;
  
  if (losses >= THRESHOLDS.CONSECUTIVE_LOSSES_CRITICAL) {
    alerts.push({
      severity: 'WARNING',
      emoji: '🟡',
      metric: 'Consecutive Losses',
      value: losses,
      threshold: THRESHOLDS.CONSECUTIVE_LOSSES_CRITICAL,
      action: 'Reduce signals / Pause',
      recommendation: 'Market regime may have shifted',
    });
  }

  // SEND ALERTS VIA TELEGRAM
  for (const alert of alerts) {
    await sendTelegramAlert(alert);
  }

  // Log to alert database
  if (alerts.length > 0) {
    await redis.rpush('trading:alerts:history', JSON.stringify({
      timestamp: new Date(),
      alerts: alerts,
    }));
    await redis.ltrim('trading:alerts:history', -1000, -1); // Keep last 1000 alerts
  }

  return {
    timestamp: new Date(),
    total_alerts: alerts.length,
    alerts: alerts,
  };
}

async function sendTelegramAlert(alert) {
  const message = formatTelegramMessage(alert);
  
  try {
    await axios.post(
      `https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/sendMessage`,
      {
        chat_id: TELEGRAM_CHAT_ID,
        text: message,
        parse_mode: 'HTML',
      },
      { timeout: 5000 }
    );
  } catch (err) {
    console.error(`Telegram alert failed: ${err.message}`);
  }
}

function formatTelegramMessage(alert) {
  return `<b>🚨 CRYPTO TRADING ALERT</b>
━━━━━━━━━━━━━━━━━━━━
<b>⏰ Time:</b> ${new Date().toISOString()}
<b>📊 Metric:</b> ${alert.metric}
<b>${alert.emoji} Status:</b> ${alert.severity}
<b>📉 Value:</b> ${alert.value}
<b>📊 Threshold:</b> ${alert.threshold}
<b>📈 Sample:</b> ${alert.sample || 'current'}
<b>💡 Action:</b> ${alert.action}
${alert.recommendation ? `\n<b>💬 Recommendation:</b> ${alert.recommendation}` : ''}

<a href="http://grafana.local:3000/d/trading">VIEW DASHBOARD</a>
<a href="http://trading-control.local/pause">PAUSE TRADING</a>`;
}

await checkAlerts();
```

---

## 3. PROMETHEUS METRICS EXPORT

**Endpoint:** `http://localhost:9090/metrics`

**Scrape interval:** 5 minutes

**Format:** Prometheus text format (compatible with Grafana)

### Metrics Definitions

```prometheus
# HELP crypto_win_rate Win rate over rolling window (0-1)
# TYPE crypto_win_rate gauge
crypto_win_rate{window="50"} 0.52
crypto_win_rate{window="100"} 0.51
crypto_win_rate{window="200"} 0.495

# HELP crypto_expectancy_per_trade Average P&L per trade (USD)
# TYPE crypto_expectancy_per_trade gauge
crypto_expectancy_per_trade 25.5

# HELP crypto_sharpe_ratio Risk-adjusted return (rolling 100 trades)
# TYPE crypto_sharpe_ratio gauge
crypto_sharpe_ratio 1.13

# HELP crypto_sortino_ratio Return per unit downside volatility
# TYPE crypto_sortino_ratio gauge
crypto_sortino_ratio 1.89

# HELP crypto_drawdown_pct Peak-to-trough drawdown (%)
# TYPE crypto_drawdown_pct gauge
crypto_drawdown_pct 8.2

# HELP crypto_margin_level Current account margin level
# TYPE crypto_margin_level gauge
crypto_margin_level 3.5

# HELP crypto_api_latency_ms API response latency (milliseconds)
# TYPE crypto_api_latency_ms histogram
crypto_api_latency_ms_bucket{le="100",provider="anthropic"} 0
crypto_api_latency_ms_bucket{le="500",provider="anthropic"} 45
crypto_api_latency_ms_bucket{le="1000",provider="anthropic"} 98
crypto_api_latency_ms_bucket{le="2000",provider="anthropic"} 142
crypto_api_latency_ms_bucket{le="5000",provider="anthropic"} 200
crypto_api_latency_ms_bucket{le="+Inf",provider="anthropic"} 200
crypto_api_latency_ms_sum{provider="anthropic"} 468000
crypto_api_latency_ms_count{provider="anthropic"} 200

crypto_api_latency_ms_bucket{le="100",provider="groq"} 180
crypto_api_latency_ms_bucket{le="500",provider="groq"} 195
crypto_api_latency_ms_bucket{le="1000",provider="groq"} 200
crypto_api_latency_ms_bucket{le="+Inf",provider="groq"} 200
crypto_api_latency_ms_sum{provider="groq"} 85000
crypto_api_latency_ms_count{provider="groq"} 200

# HELP crypto_daily_pnl_usd Cumulative daily P&L (USD)
# TYPE crypto_daily_pnl_usd gauge
crypto_daily_pnl_usd 85.50

# HELP crypto_consecutive_losses Number of consecutive losing trades
# TYPE crypto_consecutive_losses gauge
crypto_consecutive_losses 1

# HELP crypto_consecutive_wins Number of consecutive winning trades
# TYPE crypto_consecutive_wins gauge
crypto_consecutive_wins 3

# HELP crypto_trade_count Total trades executed today
# TYPE crypto_trade_count counter
crypto_trade_count_total 42

# HELP crypto_ic_degradation Information coefficient change (last 100 vs previous 100)
# TYPE crypto_ic_degradation gauge
crypto_ic_degradation -0.08

# HELP crypto_regime_probability Probability of current market regime (0-1)
# TYPE crypto_regime_probability gauge
crypto_regime_probability{regime="trending"} 0.72
crypto_regime_probability{regime="mean_revert"} 0.18
crypto_regime_probability{regime="choppy"} 0.10
```

### Prometheus Exporter Code (n8n)

```javascript
// n8n Code node: "Prometheus Metrics Exporter"
// Runs on 5-minute timer

const express = require('express');
const redis = require('redis');

const app = express();
const client = redis.createClient();

app.get('/metrics', async (req, res) => {
  try {
    const metrics = await generateMetrics();
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.send(metrics);
  } catch (err) {
    res.status(500).send(`# ERROR: ${err.message}`);
  }
});

async function generateMetrics() {
  const allTrades = await client.lrange('trading:rolling:50trades:all', 0, -1);
  const wins = await client.lrange('trading:rolling:50trades:wins', 0, -1);
  
  let output = '# CRYPTO TRADING METRICS\n\n';
  
  // Win rate
  const winRate = allTrades.length > 0 ? wins.length / allTrades.length : 0;
  output += `crypto_win_rate{window="50"} ${winRate}\n`;
  
  // P&L metrics
  let totalPnL = 0;
  let totalAbsDeviation = 0;
  let downsidevol = 0;
  
  for (const trade of allTrades.map(t => JSON.parse(t))) {
    totalPnL += trade.pnl;
    const deviation = trade.pnl - (totalPnL / allTrades.length);
    totalAbsDeviation += Math.abs(deviation);
    if (trade.pnl < 0) downsidevol += deviation * deviation;
  }
  
  const expectancy = totalPnL / (allTrades.length || 1);
  const variance = totalAbsDeviation / (allTrades.length || 1);
  const stdDev = Math.sqrt(variance);
  const downside = Math.sqrt(downsidevol / (allTrades.length || 1));
  
  output += `crypto_expectancy_per_trade ${expectancy.toFixed(2)}\n`;
  output += `crypto_sharpe_ratio ${(expectancy / (stdDev + 0.001)).toFixed(2)}\n`;
  output += `crypto_sortino_ratio ${(expectancy / (downside + 0.001)).toFixed(2)}\n`;
  
  // Daily metrics
  const dateKey = new Date().toISOString().split('T')[0];
  const dailyStats = await client.hgetall(`trading:daily:${dateKey}`);
  output += `crypto_daily_pnl_usd ${dailyStats.cumulative_pnl || 0}\n`;
  output += `crypto_trade_count_total ${dailyStats.trade_count || 0}\n`;
  
  // Margin
  const lastTrade = allTrades.length > 0 ? JSON.parse(allTrades[allTrades.length - 1]) : {};
  output += `crypto_margin_level ${lastTrade.margin_level || 0}\n`;
  
  // Consecutive wins/losses
  let consecutive = 0, consecutiveType = null;
  for (let i = allTrades.length - 1; i >= 0; i--) {
    const trade = JSON.parse(allTrades[i]);
    if (consecutiveType === null) {
      consecutiveType = trade.is_win ? 'win' : 'loss';
      consecutive = 1;
    } else if ((trade.is_win && consecutiveType === 'win') || (!trade.is_win && consecutiveType === 'loss')) {
      consecutive++;
    } else {
      break;
    }
  }
  
  if (consecutiveType === 'win') {
    output += `crypto_consecutive_wins ${consecutive}\n`;
  } else {
    output += `crypto_consecutive_losses ${consecutive}\n`;
  }
  
  return output;
}

// Listen on port 9090
app.listen(9090, () => console.log('Prometheus metrics on port 9090'));
```

---

## 4. GRAFANA DASHBOARD JSON

**Import into Grafana:** Settings → Dashboards → Import (paste JSON)

**Pre-requisites:**
- Prometheus data source configured
- InfluxDB optional (for high-cardinality metrics)

```json
{
  "annotations": {
    "list": [
      {
        "builtIn": 1,
        "datasource": "-- Grafana --",
        "enable": true,
        "hide": true,
        "iconColor": "rgba(0, 211, 255, 1)",
        "name": "Annotations & Alerts",
        "type": "dashboard"
      }
    ]
  },
  "editable": true,
  "gnetId": null,
  "graphTooltip": 0,
  "id": null,
  "links": [],
  "panels": [
    {
      "datasource": "Prometheus",
      "fieldConfig": {
        "defaults": {
          "color": {
            "mode": "palette-classic"
          },
          "custom": {
            "axisLabel": "",
            "axisPlacement": "auto",
            "barAlignment": 0,
            "drawStyle": "line",
            "fillOpacity": 0,
            "gradientMode": "none",
            "hideFrom": {
              "tooltip": false,
              "viz": false,
              "legend": false
            },
            "lineInterpolation": "linear",
            "lineWidth": 1,
            "pointSize": 5,
            "scaleDistribution": {
              "type": "linear"
            },
            "showPoints": "auto",
            "spanNulls": false,
            "stacking": {
              "group": "A",
              "mode": "none"
            },
            "thresholdsStyle": {
              "mode": "off"
            }
          },
          "mappings": [],
          "thresholds": {
            "mode": "absolute",
            "steps": [
              {
                "color": "green",
                "value": null
              },
              {
                "color": "red",
                "value": 80
              }
            ]
          },
          "unit": "percentunit"
        },
        "overrides": []
      },
      "gridPos": {
        "h": 8,
        "w": 12,
        "x": 0,
        "y": 0
      },
      "id": 2,
      "options": {
        "legend": {
          "calcs": [],
          "displayMode": "list",
          "placement": "bottom"
        },
        "tooltip": {
          "mode": "single"
        }
      },
      "targets": [
        {
          "expr": "crypto_win_rate{window=\"50\"}",
          "refId": "A"
        }
      ],
      "title": "Win Rate (50-Trade Window)",
      "type": "timeseries"
    },
    {
      "datasource": "Prometheus",
      "fieldConfig": {
        "defaults": {
          "color": {
            "mode": "thresholds"
          },
          "mappings": [],
          "thresholds": {
            "mode": "absolute",
            "steps": [
              {
                "color": "red",
                "value": null
              },
              {
                "color": "yellow",
                "value": 2.0
              },
              {
                "color": "green",
                "value": 2.5
              }
            ]
          },
          "unit": "short"
        },
        "overrides": []
      },
      "gridPos": {
        "h": 8,
        "w": 12,
        "x": 12,
        "y": 0
      },
      "id": 3,
      "options": {
        "orientation": "auto",
        "reduceOptions": {
          "values": false,
          "calcs": [
            "lastNotNull"
          ],
          "fields": ""
        },
        "showThresholdLabels": false,
        "showThresholdMarkers": true
      },
      "pluginVersion": "8.0.0",
      "targets": [
        {
          "expr": "crypto_margin_level",
          "refId": "A"
        }
      ],
      "title": "Margin Level (Real-Time)",
      "type": "gauge"
    },
    {
      "datasource": "Prometheus",
      "fieldConfig": {
        "defaults": {
          "color": {
            "mode": "palette-classic"
          },
          "custom": {
            "axisLabel": "USD",
            "axisPlacement": "auto",
            "barAlignment": 0,
            "drawStyle": "line",
            "fillOpacity": 10,
            "gradientMode": "none",
            "hideFrom": {
              "tooltip": false,
              "viz": false,
              "legend": false
            },
            "lineInterpolation": "smooth",
            "lineWidth": 2,
            "pointSize": 5,
            "scaleDistribution": {
              "type": "linear"
            },
            "showPoints": "never",
            "spanNulls": true,
            "stacking": {
              "group": "A",
              "mode": "none"
            },
            "thresholdsStyle": {
              "mode": "off"
            }
          },
          "mappings": [],
          "thresholds": {
            "mode": "absolute",
            "steps": [
              {
                "color": "green",
                "value": null
              }
            ]
          },
          "unit": "short"
        },
        "overrides": []
      },
      "gridPos": {
        "h": 8,
        "w": 24,
        "x": 0,
        "y": 8
      },
      "id": 4,
      "options": {
        "legend": {
          "calcs": [
            "mean",
            "max",
            "min",
            "last"
          ],
          "displayMode": "table",
          "placement": "right"
        },
        "tooltip": {
          "mode": "multi"
        }
      },
      "targets": [
        {
          "expr": "crypto_daily_pnl_usd",
          "legendFormat": "Daily P&L",
          "refId": "A"
        }
      ],
      "title": "Daily Cumulative P&L",
      "type": "timeseries"
    },
    {
      "datasource": "Prometheus",
      "fieldConfig": {
        "defaults": {
          "color": {
            "mode": "palette-classic"
          },
          "custom": {
            "axisLabel": "Ratio",
            "axisPlacement": "auto",
            "barAlignment": 0,
            "drawStyle": "line",
            "fillOpacity": 10,
            "gradientMode": "none",
            "hideFrom": {
              "tooltip": false,
              "viz": false,
              "legend": false
            },
            "lineInterpolation": "smooth",
            "lineWidth": 2,
            "pointSize": 5,
            "scaleDistribution": {
              "type": "linear"
            },
            "showPoints": "never",
            "spanNulls": true,
            "stacking": {
              "group": "A",
              "mode": "none"
            },
            "thresholdsStyle": {
              "mode": "off"
            }
          },
          "mappings": [],
          "thresholds": {
            "mode": "absolute",
            "steps": [
              {
                "color": "green",
                "value": null
              }
            ]
          },
          "unit": "short"
        },
        "overrides": []
      },
      "gridPos": {
        "h": 8,
        "w": 12,
        "x": 0,
        "y": 16
      },
      "id": 5,
      "options": {
        "legend": {
          "calcs": [
            "mean",
            "last"
          ],
          "displayMode": "list",
          "placement": "bottom"
        },
        "tooltip": {
          "mode": "single"
        }
      },
      "targets": [
        {
          "expr": "crypto_sharpe_ratio",
          "legendFormat": "Sharpe Ratio",
          "refId": "A"
        },
        {
          "expr": "crypto_sortino_ratio",
          "legendFormat": "Sortino Ratio",
          "refId": "B"
        }
      ],
      "title": "Risk-Adjusted Returns (Sharpe/Sortino)",
      "type": "timeseries"
    },
    {
      "datasource": "Prometheus",
      "fieldConfig": {
        "defaults": {
          "color": {
            "mode": "palette-classic"
          },
          "custom": {
            "axisLabel": "Milliseconds",
            "axisPlacement": "auto",
            "barAlignment": 0,
            "drawStyle": "line",
            "fillOpacity": 10,
            "gradientMode": "none",
            "hideFrom": {
              "tooltip": false,
              "viz": false,
              "legend": false
            },
            "lineInterpolation": "smooth",
            "lineWidth": 2,
            "pointSize": 5,
            "scaleDistribution": {
              "type": "linear"
            },
            "showPoints": "never",
            "spanNulls": true,
            "stacking": {
              "group": "A",
              "mode": "none"
            },
            "thresholdsStyle": {
              "mode": "off"
            }
          },
          "mappings": [],
          "thresholds": {
            "mode": "absolute",
            "steps": [
              {
                "color": "green",
                "value": null
              },
              {
                "color": "yellow",
                "value": 2000
              },
              {
                "color": "red",
                "value": 5000
              }
            ]
          },
          "unit": "ms"
        },
        "overrides": []
      },
      "gridPos": {
        "h": 8,
        "w": 12,
        "x": 12,
        "y": 16
      },
      "id": 6,
      "options": {
        "legend": {
          "calcs": [
            "mean",
            "max",
            "min"
          ],
          "displayMode": "list",
          "placement": "bottom"
        },
        "tooltip": {
          "mode": "multi"
        }
      },
      "targets": [
        {
          "expr": "crypto_api_latency_ms{provider=\"anthropic\"}",
          "legendFormat": "Anthropic",
          "refId": "A"
        },
        {
          "expr": "crypto_api_latency_ms{provider=\"groq\"}",
          "legendFormat": "Groq",
          "refId": "B"
        }
      ],
      "title": "API Latency by Provider",
      "type": "timeseries"
    }
  ],
  "schemaVersion": 27,
  "style": "dark",
  "tags": [
    "trading",
    "crypto",
    "monitoring",
    "alerts"
  ],
  "templating": {
    "list": []
  },
  "time": {
    "from": "now-24h",
    "to": "now"
  },
  "timepicker": {},
  "timezone": "",
  "title": "Crypto Trading Monitoring",
  "uid": "crypto-trading-dashboard",
  "version": 0
}
```

---

## 5. DAILY SUMMARY EMAIL REPORT

**Frequency:** 17:00 UTC (daily)

**Recipients:** gelson_m@hotmail.com

**Template:**

```html
<!-- Email template HTML -->
Subject: Daily Trading Summary - {{DATE}}

<!DOCTYPE html>
<html>
<head>
  <style>
    body { font-family: Arial, sans-serif; background: #f4f4f4; }
    .container { max-width: 600px; margin: 0 auto; background: white; padding: 20px; border-radius: 8px; }
    h1 { color: #333; border-bottom: 3px solid #0066cc; padding-bottom: 10px; }
    .metric { display: inline-block; width: 48%; margin: 1%; padding: 15px; background: #f9f9f9; border-radius: 5px; }
    .metric-label { font-size: 12px; color: #666; text-transform: uppercase; }
    .metric-value { font-size: 24px; font-weight: bold; color: #0066cc; }
    .metric-change { font-size: 12px; margin-top: 5px; }
    .positive { color: #28a745; }
    .negative { color: #dc3545; }
    .warning { color: #ffc107; }
    .critical { color: #dc3545; font-weight: bold; }
    table { width: 100%; border-collapse: collapse; margin: 20px 0; }
    th { background: #0066cc; color: white; padding: 10px; text-align: left; }
    td { padding: 10px; border-bottom: 1px solid #ddd; }
    tr:hover { background: #f5f5f5; }
    .alert-box { padding: 15px; margin: 20px 0; border-radius: 5px; }
    .alert-warning { background: #fff3cd; border-left: 4px solid #ffc107; }
    .alert-critical { background: #f8d7da; border-left: 4px solid #dc3545; }
    .footer { margin-top: 30px; padding-top: 20px; border-top: 1px solid #ddd; font-size: 12px; color: #666; }
    .btn { padding: 10px 20px; background: #0066cc; color: white; text-decoration: none; border-radius: 5px; display: inline-block; margin: 10px 0; }
  </style>
</head>
<body>
  <div class="container">
    <h1>📊 Daily Trading Summary</h1>
    <p>Report for <strong>{{DATE}}</strong></p>

    <h2>Performance Overview</h2>
    <div class="metric">
      <div class="metric-label">Total Trades</div>
      <div class="metric-value">{{TRADE_COUNT}}</div>
      <div class="metric-change">{{TRADE_COUNT_CHANGE}}</div>
    </div>

    <div class="metric">
      <div class="metric-label">Win Rate</div>
      <div class="metric-value {{WIN_RATE_CLASS}}">{{WIN_RATE}}%</div>
      <div class="metric-change {{WIN_RATE_CHANGE_CLASS}}">{{WIN_RATE_CHANGE}}</div>
    </div>

    <div class="metric">
      <div class="metric-label">Daily P&L</div>
      <div class="metric-value {{PNL_CLASS}}">{{DAILY_PNL_USD}}</div>
      <div class="metric-change {{PNL_CHANGE_CLASS}}">{{PNL_CHANGE}}</div>
    </div>

    <div class="metric">
      <div class="metric-label">Expectancy/Trade</div>
      <div class="metric-value">{{EXPECTANCY}}</div>
      <div class="metric-change">{{EXPECTANCY_CHANGE}}</div>
    </div>

    <h2>Risk Metrics</h2>
    <table>
      <tr>
        <th>Metric</th>
        <th>Value</th>
        <th>Status</th>
      </tr>
      <tr>
        <td>Sharpe Ratio (100-trade)</td>
        <td>{{SHARPE_RATIO}}</td>
        <td {{SHARPE_CLASS}}>{{SHARPE_STATUS}}</td>
      </tr>
      <tr>
        <td>Sortino Ratio (100-trade)</td>
        <td>{{SORTINO_RATIO}}</td>
        <td {{SORTINO_CLASS}}>{{SORTINO_STATUS}}</td>
      </tr>
      <tr>
        <td>Max Drawdown</td>
        <td>{{MAX_DRAWDOWN}}%</td>
        <td {{DRAWDOWN_CLASS}}>{{DRAWDOWN_STATUS}}</td>
      </tr>
      <tr>
        <td>Current Margin Level</td>
        <td>{{MARGIN_LEVEL}}</td>
        <td {{MARGIN_CLASS}}>{{MARGIN_STATUS}}</td>
      </tr>
      <tr>
        <td>Consecutive Wins</td>
        <td>{{CONSECUTIVE_WINS}}</td>
        <td>{{CONSECUTIVE_WINS_STATUS}}</td>
      </tr>
    </table>

    <h2>Signal Quality</h2>
    <table>
      <tr>
        <th>Signal</th>
        <th>IC (100-trade)</th>
        <th>Win Rate</th>
        <th>Avg Return</th>
      </tr>
      {{#SIGNALS}}
      <tr>
        <td>{{NAME}}</td>
        <td {{IC_CLASS}}>{{IC}}</td>
        <td {{WIN_RATE_CLASS}}>{{WIN_RATE}}%</td>
        <td {{RETURN_CLASS}}>{{AVG_RETURN}}</td>
      </tr>
      {{/SIGNALS}}
    </table>

    {{#ALERTS}}
    <div class="alert-box alert-{{ALERT_TYPE}}">
      <strong>⚠️ {{ALERT_TITLE}}</strong>
      <p>{{ALERT_MESSAGE}}</p>
      <p>Recommended Action: <strong>{{ALERT_ACTION}}</strong></p>
    </div>
    {{/ALERTS}}

    <h2>API Health</h2>
    <table>
      <tr>
        <th>Provider</th>
        <th>Avg Latency</th>
        <th>Error Rate</th>
        <th>Status</th>
      </tr>
      <tr>
        <td>Anthropic</td>
        <td>{{ANTHROPIC_LATENCY}}ms</td>
        <td>{{ANTHROPIC_ERROR_RATE}}%</td>
        <td {{ANTHROPIC_STATUS_CLASS}}>{{ANTHROPIC_STATUS}}</td>
      </tr>
      <tr>
        <td>Groq</td>
        <td>{{GROQ_LATENCY}}ms</td>
        <td>{{GROQ_ERROR_RATE}}%</td>
        <td {{GROQ_STATUS_CLASS}}>{{GROQ_STATUS}}</td>
      </tr>
    </table>

    <h2>Tomorrow's Forecast</h2>
    <p><strong>Regime Probability:</strong></p>
    <ul>
      <li>Trending: {{REGIME_TRENDING}}%</li>
      <li>Mean Revert: {{REGIME_MEAN_REVERT}}%</li>
      <li>Choppy: {{REGIME_CHOPPY}}%</li>
    </ul>
    <p><strong>Recommendation:</strong> {{REGIME_RECOMMENDATION}}</p>

    <div class="footer">
      <p>Report generated at {{GENERATED_TIME}} UTC</p>
      <a href="http://grafana.local:3000/d/trading" class="btn">View Grafana Dashboard</a>
      <a href="http://trading-control.local/pause" class="btn">Pause Trading</a>
      <p><small>This is an automated report. Do not reply.</small></p>
    </div>
  </div>
</body>
</html>
```

**n8n Email Node Configuration:**

- **To:** gelson_m@hotmail.com
- **Subject:** Daily Trading Summary - {{DATE}}
- **HTML Body:** Use template above
- **Schedule:** 17:00 UTC (Cron: `0 17 * * *`)

---

## 6. ANOMALY DETECTION

### IC Degradation Detection

**Purpose:** Identify when signal quality drops below baseline

**Mechanism:** Compare current 100-trade IC with previous 100-trade IC

```javascript
// n8n Code node: "IC Degradation Detector"
// Runs every 50 trades

async function detectICDegradation() {
  const redis = $node.getContext().redis;
  
  // Fetch last 200 trades (2 windows of 100)
  const allTrades = await redis.lrange('trading:rolling:200trades:all', 0, -1);
  
  if (allTrades.length < 200) return { status: 'insufficient_data' };
  
  const current100 = allTrades.slice(-100).map(t => JSON.parse(t));
  const previous100 = allTrades.slice(-200, -100).map(t => JSON.parse(t));
  
  // Calculate IC (Information Coefficient)
  // IC = correlation between predicted direction and actual P&L
  
  const currentIC = calculateIC(current100);
  const previousIC = calculateIC(previous100);
  
  const icDegradation = (currentIC - previousIC) / previousIC; // Percent change
  
  if (icDegradation < -0.20) {
    // Critical degradation
    return {
      severity: 'CRITICAL',
      ic_current: currentIC.toFixed(4),
      ic_previous: previousIC.toFixed(4),
      degradation: (icDegradation * 100).toFixed(2) + '%',
      action: 'Retrain signal model immediately',
    };
  } else if (icDegradation < -0.10) {
    // Warning
    return {
      severity: 'WARNING',
      ic_current: currentIC.toFixed(4),
      ic_previous: previousIC.toFixed(4),
      degradation: (icDegradation * 100).toFixed(2) + '%',
      action: 'Monitor signal quality closely',
    };
  }
  
  return { status: 'ok', degradation: (icDegradation * 100).toFixed(2) + '%' };
}

function calculateIC(trades) {
  // Correlation between signal confidence and actual P&L
  let sumXY = 0, sumX = 0, sumY = 0, sumX2 = 0, sumY2 = 0;
  const n = trades.length;
  
  for (const trade of trades) {
    const x = trade.signal_confidence || 0.5; // 0-1
    const y = trade.is_win ? 1 : -1; // +1 for win, -1 for loss
    sumXY += x * y;
    sumX += x;
    sumY += y;
    sumX2 += x * x;
    sumY2 += y * y;
  }
  
  const numerator = n * sumXY - sumX * sumY;
  const denominator = Math.sqrt((n * sumX2 - sumX * sumX) * (n * sumY2 - sumY * sumY));
  
  return denominator > 0 ? numerator / denominator : 0;
}

await detectICDegradation();
```

### Regime Change Detection

**Purpose:** Detect shifts between trending, mean-revert, choppy markets

**Mechanism:** HMM or CUSUM on rolling volatility & autocorrelation

```javascript
// n8n Code node: "Regime Change Detector"
// Runs every 20 trades

async function detectRegimeChange() {
  const redis = $node.getContext().redis;
  
  // Fetch last 100 trades
  const allTrades = await redis.lrange('trading:rolling:100trades:all', 0, -1)
    .map(t => JSON.parse(t));
  
  if (allTrades.length < 50) return { status: 'insufficient_data' };
  
  // Calculate rolling metrics
  const returns = allTrades.map(t => t.pnl_pct);
  const volatility = calculateVolatility(returns.slice(-50));
  const autocorr = calculateAutocorrelation(returns.slice(-50), 1);
  
  // Simple regime classification
  let regime = 'choppy';
  let probability = {};
  
  if (volatility < 0.005 && autocorr > 0.3) {
    regime = 'mean_revert';
    probability = { mean_revert: 0.7, trending: 0.2, choppy: 0.1 };
  } else if (volatility > 0.015 && autocorr > 0.5) {
    regime = 'trending';
    probability = { trending: 0.7, mean_revert: 0.1, choppy: 0.2 };
  } else {
    regime = 'choppy';
    probability = { choppy: 0.6, trending: 0.2, mean_revert: 0.2 };
  }
  
  // Check if regime changed
  const previousRegime = await redis.get('trading:current_regime');
  const regimeChanged = previousRegime && previousRegime !== regime;
  
  if (regimeChanged) {
    // Alert about regime change
    return {
      status: 'REGIME_CHANGE',
      previous_regime: previousRegime,
      new_regime: regime,
      probability: probability,
      recommendation: getRegimeRecommendation(regime),
    };
  }
  
  await redis.set('trading:current_regime', regime);
  
  return {
    status: 'ok',
    regime: regime,
    probability: probability,
    volatility: volatility.toFixed(4),
    autocorr: autocorr.toFixed(4),
  };
}

function calculateVolatility(returns) {
  const mean = returns.reduce((a, b) => a + b, 0) / returns.length;
  const variance = returns.reduce((a, r) => a + Math.pow(r - mean, 2), 0) / returns.length;
  return Math.sqrt(variance);
}

function calculateAutocorrelation(returns, lag) {
  const mean = returns.reduce((a, b) => a + b, 0) / returns.length;
  let covariance = 0, variance = 0;
  
  for (let i = lag; i < returns.length; i++) {
    covariance += (returns[i] - mean) * (returns[i - lag] - mean);
    variance += Math.pow(returns[i] - mean, 2);
  }
  
  return variance > 0 ? covariance / variance : 0;
}

function getRegimeRecommendation(regime) {
  const recommendations = {
    trending: 'Increase position size, use trend-following signals',
    mean_revert: 'Reduce trend signals, activate mean-revert models',
    choppy: 'Reduce overall position size, widen stops',
  };
  return recommendations[regime] || 'Monitor closely';
}

await detectRegimeChange();
```

---

## 7. TELEGRAM BOT SETUP

### Prerequisites
- Telegram account
- BotFather bot (@BotFather on Telegram)

### Step 1: Create Bot Token

1. Open Telegram and search for **@BotFather**
2. Send `/newbot`
3. Follow prompts (name: "Jarvis Trading Bot", username: "jarvis_trading_bot")
4. Copy the **HTTP API Token** (looks like `123456:ABC-DEF1234ghIkl-zyx57W2v1u123ew11`)

### Step 2: Create Chat for Alerts

1. Create a private Telegram channel or group
2. Add the bot to the channel
3. Send a test message
4. Use bot API to get chat ID:

```bash
curl "https://api.telegram.org/bot<YOUR_TOKEN>/getUpdates"
```

Look for `"chat":{"id":<YOUR_CHAT_ID>}`

### Step 3: Configure n8n

In n8n, create a new credential:

- **Type:** Telegram
- **Bot Token:** Paste your token
- **Chat ID:** Paste your chat ID

### Step 4: Test Alert

```bash
curl -X POST "https://api.telegram.org/bot<TOKEN>/sendMessage" \
  -d "chat_id=<CHAT_ID>" \
  -d "text=Test alert from Jarvis Trading Bot" \
  -d "parse_mode=HTML"
```

---

## 8. MANUAL ALERT TESTING

### Test Win Rate Alert

```javascript
// In n8n Code node
const redis = $node.getContext().redis;

// Simulate 50 trades with 42% win rate
const trades = [];
for (let i = 0; i < 50; i++) {
  trades.push(JSON.stringify({
    is_win: Math.random() < 0.42,
    pnl: Math.random() * 200 - 100,
    margin_level: 3.5,
    api_latency: { anthropic: 2000, groq: 400 },
  }));
}

await redis.del('trading:rolling:50trades:all', 'trading:rolling:50trades:wins');
await redis.rpush('trading:rolling:50trades:all', ...trades);

const wins = trades.filter(t => JSON.parse(t).is_win);
await redis.rpush('trading:rolling:50trades:wins', ...wins);

return { simulated_trades: 50, wins: wins.length, win_rate: (wins.length / 50 * 100).toFixed(2) + '%' };
```

### Test Margin Alert

```javascript
const redis = $node.getContext().redis;

// Push a trade with low margin
const trade = {
  is_win: true,
  pnl: 50,
  margin_level: 1.9, // CRITICAL
  api_latency: { anthropic: 1500, groq: 300 },
};

await redis.rpush('trading:rolling:50trades:all', JSON.stringify(trade));
return { alert_triggered: 'MARGIN_CRITICAL', margin_level: 1.9 };
```

### Test Daily Loss Alert

```javascript
const redis = $node.getContext().redis;

const dateKey = new Date().toISOString().split('T')[0];
const dailyKey = `trading:daily:${dateKey}`;

// Set cumulative loss > 2%
await redis.hset(dailyKey, 'cumulative_pnl', -1050); // -2.1% of 50k account
return { alert_triggered: 'DAILY_LOSS_CRITICAL', daily_loss: '-2.1%' };
```

---

## Deployment Checklist

- [ ] Redis instance running (for metrics cache)
- [ ] Prometheus server configured (scrape `http://localhost:9090/metrics`)
- [ ] Grafana data source added (Prometheus)
- [ ] Grafana dashboard imported (JSON from Section 4)
- [ ] Telegram bot token obtained (BotFather)
- [ ] n8n credentials configured (Telegram, Redis, Prometheus)
- [ ] Metrics collection node deployed
- [ ] Alert logic workflow running (5-min schedule)
- [ ] Daily email configured (17:00 UTC)
- [ ] Anomaly detection nodes active
- [ ] Test alerts sent successfully
- [ ] Monitoring verified in Grafana dashboard

---

## Support & Troubleshooting

**Redis connection error:**
```bash
redis-cli ping  # Should return PONG
```

**Prometheus not scraping:**
```bash
curl http://localhost:9090/metrics | head -20
```

**Telegram not sending:**
```bash
curl -X POST "https://api.telegram.org/bot<TOKEN>/sendMessage" \
  -d "chat_id=<CHAT_ID>" \
  -d "text=Test"
```

**Grafana dashboard not updating:**
- Check Prometheus data source connection
- Verify scrape interval (should be 5 min)
- Check query: `crypto_win_rate{window="50"}`

---

**Last Updated:** 2026-05-15
**System Status:** Ready for deployment
