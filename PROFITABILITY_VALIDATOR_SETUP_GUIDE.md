# Profitability Validator — Setup & Integration Guide

**Date:** 2026-05-15  
**Status:** Ready for deployment  
**Framework Version:** 1.0.0

---

## Quick Start (5 Minutes)

### Step 1: Copy Code Node Content
```
File: PROFITABILITY_VALIDATOR_CODE_NODE.js
→ Open your n8n instance
→ Create new Code node
→ Paste entire file content
→ Save node
```

### Step 2: Configure Input
```javascript
// Expected input format: Array of trades
[
  {
    pnl: 245.67,           // Profit/loss in USDT
    entry_price: 1000,     // Entry price (for return calc)
    exit_price: 1100,      // Exit price
    return: 0.10,          // Alternatively: return as decimal
    timestamp: "2026-05-15T10:00:00Z",
    symbol: "BTC/USDT",
    side: "long"
  },
  // ... more trades
]
```

### Step 3: Test with Sample Data
```javascript
// Run with 100+ sample trades to test
const testTrades = [
  { pnl: 245.67, entry_price: 1000 },
  { pnl: -187.33, entry_price: 1000 },
  { pnl: 312.45, entry_price: 1000 },
  // ... 97 more trades
];
```

### Step 4: Route Output
```
Profitability Validator → Decision Branch
  ├─ IF decision === "GO-LIVE" → Telegram Alert + Slack Notification
  ├─ IF decision === "READY-WITH-CAUTION" → Yellow alert + monitoring
  └─ IF decision === "NO-GO" → Red alert + strategy review
```

---

## Complete Integration Guide

### Architecture

```
┌─────────────────────────────────────────────────────────────┐
│ n8n WORKFLOW                                                │
├─────────────────────────────────────────────────────────────┤
│                                                             │
│ [Cron Trigger] Daily 10:00 AM UTC                          │
│       ↓                                                     │
│ [HTTP Request] Fetch Paper Trades                          │
│       ↓                                                     │
│ [Code Node] PROFITABILITY VALIDATOR                        │
│   ├─ Input: Array of trades                               │
│   ├─ Calc: 7+ metrics (Win rate, Sharpe, etc)            │
│   └─ Output: Decision + detailed metrics                  │
│       ↓                                                     │
│ [Decision Branch] GO-LIVE? READY-WITH-CAUTION? NO-GO?    │
│   ├─ GO-LIVE (7/7 passed)                                │
│   │   ├─ Telegram: ✅ GO-LIVE AUTHORIZED                 │
│   │   ├─ Slack: Detailed report                          │
│   │   └─ Set: PHASE_3_AUTHORIZED = true                  │
│   │                                                        │
│   ├─ READY-WITH-CAUTION (6/7 passed)                     │
│   │   ├─ Telegram: ⚠️  CONDITIONAL READY                  │
│   │   ├─ Alert: Monitor daily                            │
│   │   └─ Set: PHASE_3_AUTHORIZED = true (caution)        │
│   │                                                        │
│   └─ NO-GO (<6/7 passed)                                 │
│       ├─ Telegram: ❌ NOT READY                           │
│       ├─ Alert: Review strategy                          │
│       └─ Set: PHASE_3_AUTHORIZED = false                 │
│       ↓                                                     │
│ [Google Sheets] Export CSV for audit trail                │
│       ↓                                                     │
│ [Cache] Store decision for polling                         │
│                                                             │
└─────────────────────────────────────────────────────────────┘
```

### Implementation Steps

#### 1. Create Base Workflow in n8n

**Login to n8n:**
```
URL: https://your-n8n-instance.app/
Navigate: Workflows → New
Name: "Phase 2 → Phase 3: Profitability Validator"
```

#### 2. Add Trigger (Cron)

**Node: "Every Day 10 AM UTC"**
```
Type: Cron
Interval: Daily
Time: 10:00 (UTC)
Reason: Run daily profitability check
```

#### 3. Add HTTP Request (Fetch Trades)

**Node: "Fetch Paper Trades"**
```
Method: GET
URL: https://your-trading-api.com/trades
Params:
  status: "paper"
  limit: 500
  sort: "-createdAt"

Headers:
  Authorization: Bearer {{ $env.TRADING_API_KEY }}

Returns: Array of trade objects
```

**Alternative: From Database**
```
Type: PostgreSQL / MongoDB
Query: SELECT * FROM trades WHERE status='paper' ORDER BY created_at DESC LIMIT 500
```

#### 4. Add Profitability Validator (Code Node)

**Node: "Profitability Validator"**
```
Type: Code (JavaScript)
Runtime: JavaScript
```

**Paste entire content from:** `PROFITABILITY_VALIDATOR_CODE_NODE.js`

**Input:** Output from "Fetch Paper Trades"  
**Expected Output:**
```json
{
  "success": true,
  "decision": "GO-LIVE",
  "phase3Authorized": true,
  "metrics": { ... },
  "validation": { ... },
  "passedChecks": "7/7",
  "csvExport": "...",
  "timestamp": "2026-05-15T10:00:00Z"
}
```

#### 5. Add Decision Branch

**Node: "Decision Branch"**
```
Type: IF
Condition: {{ $node["Profitability Validator"].json.decision }} equals "GO-LIVE"

Branches:
  True  → Telegram GO-LIVE + Slack + Cache
  False → Check if READY-WITH-CAUTION
           → Telegram CAUTION + Slack + Cache
           → Else: Telegram NO-GO + Slack + Cache
```

#### 6. Add Alert Nodes

**Node: "Telegram: GO-LIVE Alert"**
```
Type: Telegram
Bot Token: {{ $env.TELEGRAM_BOT_TOKEN }}
Chat ID: {{ $env.TELEGRAM_CHAT_ID }}

Message:
✅ GO-LIVE AUTHORIZED

🎯 All profitability metrics passed!

📊 Summary:
• Total Trades: {{ $node["Profitability Validator"].json.metrics.basic.totalTrades }}
• Win Rate: {{ ($node["Profitability Validator"].json.metrics.basic.winRate * 100) | round(2) }}%
• Expectancy: ${{ $node["Profitability Validator"].json.metrics.basic.expectancy | round(2) }}/trade
• Sharpe Ratio: {{ $node["Profitability Validator"].json.metrics.sharpe.sharpeRatio | round(3) }}
• Deflated Sharpe: {{ $node["Profitability Validator"].json.metrics.deflatedSharpe | round(3) }}
• Wilson CI (95%): [{{ ($node["Profitability Validator"].json.metrics.wilsonCI.lowerBound * 100) | round(2) }}%, {{ ($node["Profitability Validator"].json.metrics.wilsonCI.upperBound * 100) | round(2) }}%]
• Max Drawdown: {{ $node["Profitability Validator"].json.metrics.drawdown.maxDrawdown | round(2) }}%

✅ Phase 3 (Live Trading) AUTHORIZED
🚀 Ready to proceed
```

**Node: "Telegram: NO-GO Alert"**
```
Type: Telegram
Message:
❌ STRATEGY NOT READY FOR LIVE TRADING

⚠️  Failed validation checks:

{{ $node["Profitability Validator"].json.reasoning.join("\n") }}

🔧 Next Steps:
1. Review failing metrics
2. Adjust trading strategy or parameters
3. Collect more data (need {{ 100 - $node["Profitability Validator"].json.metrics.basic.totalTrades }} more trades)
4. Run validator again tomorrow

📋 Detailed report available in Slack
```

#### 7. Add Slack Notification

**Node: "Slack: Full Report"**
```
Type: Slack
Channel: #trading-alerts
Icon: 📊

Message:
📊 *Profitability Validation Report*

*Decision:* {{ $node["Profitability Validator"].json.decision }}
*Phase 3 Authorized:* {{ $node["Profitability Validator"].json.phase3Authorized ? "✅ YES" : "❌ NO" }}
*Passed Checks:* {{ $node["Profitability Validator"].json.passedChecks }}
*Generated:* {{ $node["Profitability Validator"].json.timestamp }}

*Metrics Summary:*
```
{{ $node["Profitability Validator"].json.csvExport }}
```

*Reasoning:*
{{ $node["Profitability Validator"].json.reasoning.join("\n") }}
```

#### 8. Add Google Sheets Export

**Node: "Google Sheets: Export CSV"**
```
Type: Google Sheets
Authentication: OAuth (your account)
Operation: Append
Spreadsheet: "Profitability Validation Audit Trail"
Sheet: "Reports"
Range: A1

Data:
{{ $node["Profitability Validator"].json.csvExport }}
```

#### 9. Add Decision Cache

**Node: "Cache: Store Decision"**
```
Type: Set
Key: phase_3_status
Value: {
  "decision": {{ $node["Profitability Validator"].json.decision }},
  "authorized": {{ $node["Profitability Validator"].json.phase3Authorized }},
  "passedChecks": "{{ $node["Profitability Validator"].json.passedChecks }}",
  "timestamp": "{{ $node["Profitability Validator"].json.timestamp }}"
}

TTL: 86400 (24 hours)
```

---

## Configuration (Environment Variables)

### Required Environment Variables

```bash
# Trading API
TRADING_API_KEY=sk_your_api_key_here
TRADING_API_URL=https://api.your-exchange.com

# n8n Credentials
N8N_API_KEY=your_n8n_api_key
N8N_BASE_URL=https://your-n8n-instance.app

# Telegram
TELEGRAM_BOT_TOKEN=123456789:ABCDEFGHIJKLMNOPQRSTuvwxyz
TELEGRAM_CHAT_ID=-987654321

# Slack
SLACK_BOT_TOKEN=xoxb-your-slack-token
SLACK_CHANNEL=#trading-alerts

# Google Sheets
GOOGLE_SHEETS_ID=1your-spreadsheet-id-here
GOOGLE_AUTH_JSON={"type":"service_account",...}

# Database (if using)
DB_HOST=localhost
DB_PORT=5432
DB_NAME=trading_db
DB_USER=trader
DB_PASSWORD=secure_password
```

### Set in n8n

**Environment → Variables:**
```
Key: TELEGRAM_BOT_TOKEN
Value: [paste from above]
Type: Secret

Key: TRADING_API_KEY
Value: [paste]
Type: Secret

[... repeat for others ...]
```

---

## Testing

### Test 1: Sample Data (Passing Profile)

```javascript
// In "Fetch Paper Trades" or test input
const testTrades = [
  // Generate 100+ trades with ~54% win rate
  // Avg win: $245, Avg loss: $187
  
  ...Array(68).fill(null).map(() => ({
    pnl: Math.random() * 300 + 50,  // Wins: $50-$350
    entry_price: 1000
  })),
  ...Array(57).fill(null).map(() => ({
    pnl: -(Math.random() * 250 + 50), // Losses: -$50-$300
    entry_price: 1000
  }))
];
```

**Expected Output:**
```json
{
  "success": true,
  "decision": "GO-LIVE",
  "phase3Authorized": true,
  "passedChecks": "7/7"
}
```

### Test 2: Failing Profile

```javascript
// Only 80 trades (below minimum)
const testTrades = [ /* 80 trades */ ];
```

**Expected Output:**
```json
{
  "success": true,
  "decision": "NO-GO",
  "phase3Authorized": false,
  "passedChecks": "1/7",
  "reasoning": ["❌ Critical threshold not met: minimum sample size..."]
}
```

### Test 3: Caution Profile

```javascript
// 100 trades, 50% win rate (below 52% threshold)
// But good Sharpe and other metrics
const testTrades = [ /* 100 trades, 50% WR */ ];
```

**Expected Output:**
```json
{
  "success": true,
  "decision": "READY-WITH-CAUTION",
  "phase3Authorized": true,
  "passedChecks": "6/7"
}
```

---

## Monitoring & Alerts (Phase 3)

### Real-Time Alert Configuration

After Phase 3 go-live, enable **daily monitoring**:

```javascript
// Additional Code Node: "Real-Time Alert Checker"
// Run every 15 minutes during trading hours

const checkAlerts = (recentTrades) => {
  const last50 = recentTrades.slice(-50);
  const last100 = recentTrades.slice(-100);
  
  const winRate50 = last50.filter(t => t.pnl > 0).length / last50.length;
  const sharpe100 = calculateSharpeRatio(last100).sharpeRatio;
  
  const alerts = [];
  
  if (winRate50 < 0.45) {
    alerts.push({ level: "RED", message: "HALT TRADING — Win rate collapsed" });
  } else if (winRate50 < 0.48) {
    alerts.push({ level: "YELLOW", message: "Monitor signals — Win rate declining" });
  }
  
  if (sharpe100 < 0.5) {
    alerts.push({ level: "YELLOW", message: "Review signal weights — Sharpe degrading" });
  }
  
  return alerts;
};
```

### Alert Thresholds

| Alert | Trigger | Action |
|-------|---------|--------|
| 🟡 YELLOW | WR < 48% (last 50) | Review signal weights, increase scrutiny |
| 🟡 YELLOW | Sharpe < 0.5 (last 100) | Recalibrate confidence scores |
| 🔴 RED | WR < 45% (last 50) | **HALT TRADING IMMEDIATELY** |
| 🔴 RED | Daily DD > 10% | Reduce position size 50% |
| 🔴 RED | 5+ consecutive losses | Pause 24 hours, investigate |

---

## Troubleshooting

### Issue: "Input must be array of trades"
**Solution:** Verify HTTP request returns array, not object
```javascript
// Wrong:
{ "data": [ {...}, {...} ] }

// Right:
[ {...}, {...} ]
```

### Issue: "No trades to analyze"
**Solution:** Check trade count in database
```bash
SELECT COUNT(*) FROM trades WHERE status='paper';
```

### Issue: Wilson CI calculations off
**Solution:** Verify trade format (pnl or return field)
```javascript
// Validate:
trades.forEach(t => {
  if (!t.pnl && !t.return) {
    throw new Error(`Trade missing pnl or return: ${JSON.stringify(t)}`);
  }
});
```

### Issue: Sharpe Ratio showing 0
**Solution:** Ensure entry_price is set (needed for return calculation)
```javascript
// All trades need:
{
  pnl: 245.67,
  entry_price: 1000  // ← Required
}
```

---

## Performance & Optimization

### Execution Time
- **100 trades:** ~50ms
- **500 trades:** ~150ms
- **1000 trades:** ~250ms

All calculations run in **single Code node** (no external API calls for math).

### Memory Usage
- **100 trades:** ~5MB
- **500 trades:** ~15MB
- **1000 trades:** ~25MB

Safe for n8n cloud instances.

### Cost Impact
- **Telegram alerts:** ~$0/month (free)
- **Slack notifications:** $0/month (if already using Slack)
- **Google Sheets export:** ~$0/month (included in Google Workspace)
- **n8n workflow execution:** ~1-5 credits/day (negligible)

---

## CSV Export Format

### Header & Summary
```
PROFITABILITY VALIDATION REPORT
Generated: 2026-05-15T14:32:00Z
Decision: GO-LIVE
Phase 3 Authorized: YES

BASIC METRICS
Metric,Value
Total Trades,125
Wins,68
Win Rate,54.40%
...
```

### Import to Spreadsheet
```
1. Copy CSV from Slack message
2. Paste into Google Sheets: Insert → New sheet
3. Use Data → Split text to columns (comma-separated)
4. Create charts: Win rate trend, Sharpe trend, DD over time
```

---

## Next Steps After GO-LIVE

### Phase 3 Activation
1. Validator decides: GO-LIVE ✅
2. Phase 3 authorization flag: ENABLED
3. Live trading begins at 50% capital allocation
4. Scale to 100% over 2 weeks (if metrics remain green)

### Weekly Reviews
```
Every Monday 9:00 AM:
  1. Run profitability validator (last 7 days)
  2. Check for yellow/red alerts
  3. Review signal weight adjustments
  4. Update team on phase status
```

### Monthly Audit
```
Every 1st of month:
  1. Full backtest (last 30 days of live trades)
  2. Compare to Phase 2 paper trading
  3. Adjust thresholds if needed
  4. Plan phase 4 enhancements
```

---

## Files Provided

1. **PROFITABILITY_VALIDATION_FRAMEWORK.md** — Complete documentation
2. **PROFITABILITY_VALIDATOR_CODE_NODE.js** — Copy/paste into n8n Code node
3. **N8N_PROFITABILITY_VALIDATOR_WORKFLOW.json** — Full workflow template (import into n8n)
4. **PROFITABILITY_VALIDATOR_SETUP_GUIDE.md** — This file

---

## Support & Questions

**For implementation help:**
- Review framework docs: `PROFITABILITY_VALIDATION_FRAMEWORK.md`
- Check test scenarios in "Testing" section
- Verify env variables are set correctly

**For metric questions:**
- Sharpe Ratio: See section 3 of framework
- Deflated Sharpe: See section 3 of framework
- Wilson CI: See section 2 of framework

**For workflow issues:**
- Enable debug mode in n8n (Log Level: Debug)
- Check Code node console output
- Verify input format matches expected schema

---

## Version History

| Version | Date | Changes |
|---------|------|---------|
| 1.0.0 | 2026-05-15 | Initial release: 7 metrics, GO/NO-GO decision |

---

**Status:** ✅ Ready for production deployment
