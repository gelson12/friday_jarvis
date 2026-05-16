# PHASE 1 QUICK REFERENCE CARD
**One-Page Command Reference for Deployment**

---

## PRE-DEPLOYMENT COMMANDS

```bash
# 1. Create environment file
cp .env .env-phase1
notepad .env-phase1  # Add your API keys

# 2. Verify credentials
.\test_phase1.ps1 -EnvFile .env-phase1

# 3. Create database
.\setup_phase1_db.ps1 -DbPath ./phase1_trading.db

# 4. Verify database created
ls phase1_trading.db
```

---

## WORKFLOW NODE CHECKLIST

### Hour 2: Claude Integration
- [ ] Cron trigger (every hour)
- [ ] HTTP: Fetch market data from CoinGecko
- [ ] HTTP: Call Claude API with market data
- [ ] Code: Parse Claude JSON response

### Hour 3: Groq Fallback
- [ ] HTTP: Groq API (on error path from Claude)
- [ ] Code: Parse Groq response
- [ ] Code: Signal Selection (merge Claude + Groq)

### Hour 4: Risk Management
- [ ] Code: Signal Blending (weights)
- [ ] Code: Kelly Gate (position sizing)
- [ ] Code: Stop Loss / Take Profit calculation

### Hour 5: Monitoring
- [ ] Code: Metrics Collection
- [ ] Code: Alert Thresholds
- [ ] Telegram: Send notifications

### Hour 6: Tracking
- [ ] SQLite: Insert trades into database
- [ ] Code: Daily metrics calculator
- [ ] Code: Profitability status check

---

## CRITICAL ENVIRONMENT VARIABLES

```bash
# REQUIRED: API Keys (no empty strings)
ANTHROPIC_API_KEY=sk-ant-v1-XXXXX
GROQ_API_KEY=gsk_XXXXX
TELEGRAM_BOT_TOKEN=123456:XXXXX
YOUR_TELEGRAM_CHAT_ID=123456789

# REQUIRED: n8n Configuration
N8N_API_KEY=n8n_XXXXX
N8N_BASE_URL=http://localhost:5678

# REQUIRED: Database
DB_TYPE=sqlite
DB_PATH=./phase1_trading.db

# REQUIRED: Trading Parameters
INITIAL_ACCOUNT_BALANCE=50000
MAX_POSITION_SIZE=5000
MAX_RISK_PER_TRADE=1000

# CRITICAL: Must be FALSE for Phase 1
ENABLE_LIVE_TRADING=false
PAPER_TRADING_MODE=true
```

---

## API VALIDATION TESTS

### Test Anthropic
```bash
curl -H "Authorization: Bearer $ANTHROPIC_API_KEY" \
  https://api.anthropic.com/v1/models
```
**Expected:** 200 OK with model list

### Test Groq
```bash
curl -X POST https://api.groq.com/openai/v1/chat/completions \
  -H "Authorization: Bearer $GROQ_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{"model":"mixtral-8x7b-32768","messages":[{"role":"user","content":"test"}],"max_tokens":10}'
```
**Expected:** 200 OK with response

### Test Telegram
```bash
curl https://api.telegram.org/bot$TELEGRAM_BOT_TOKEN/sendMessage \
  -d "chat_id=$YOUR_TELEGRAM_CHAT_ID&text=test"
```
**Expected:** 200 OK with message sent

---

## WORKFLOW TEST FLOW

```
1. Cron: Click "Test this node"
   ↓
2. Market Data: Fetch from CoinGecko
   ↓
3. Claude: Send to Anthropic API
   └─ On Error → Groq: Send to Groq API
   ↓
4. Parse: Extract signal + confidence
   ↓
5. Blend: Apply weights (Phase 1: single source)
   ↓
6. Kelly: Calculate position size
   ↓
7. SL/TP: Calculate stop loss and take profit
   ↓
8. Metrics: Collect all data
   ↓
9. Alerts: Check thresholds
   ↓
10. Telegram: Send notification (if alert)
   ↓
11. SQLite: Insert trade record
   ↓
12. Status: Check profitability
```

---

## DATABASE QUERIES

### Check trades table exists
```bash
sqlite3 phase1_trading.db ".tables"
```
**Expected:** trades signals metrics alerts account_balance_log config_log

### Check latest trade
```bash
sqlite3 phase1_trading.db "SELECT * FROM trades ORDER BY timestamp DESC LIMIT 1;"
```

### Count trades by signal
```bash
sqlite3 phase1_trading.db "SELECT signal, COUNT(*) FROM trades GROUP BY signal;"
```

### Check for errors
```bash
sqlite3 phase1_trading.db "SELECT COUNT(*) FROM trades WHERE status='ERROR';"
```
**Expected:** 0

---

## TROUBLESHOOTING QUICK FIXES

| Issue | Fix |
|-------|-----|
| 401 Unauthorized | Check API key format (no extra spaces) |
| Groq never triggers | Verify "Continue on Error" on Claude node |
| Telegram alerts fail | Verify chat ID is numeric, bot has permissions |
| Position size = 0 | Confidence must be > 0.55 |
| Database insert fails | Check DB_PATH is writable, schema exists |
| Workflow hangs | Check API timeouts (5000ms), increase if needed |
| No alerts | Verify confidence threshold (> 0.65 for STRONG) |

---

## HOURLY SCHEDULE

```
9:00 AM - Hour 1: Verify environment + APIs
10:00 AM - Hour 2: Deploy Claude node
11:00 AM - Hour 3: Deploy Groq fallback
12:00 PM - Hour 4: Deploy risk management
1:00 PM - Hour 5: Deploy monitoring
2:00 PM - Hour 6: Deploy profitability
3:00 PM - Hour 7: Activate workflow
4:00 PM - LIVE PAPER TRADING
```

---

## GO/NO-GO CHECKLIST (Hour 7)

Before clicking "Activate":

```
[ ] All 5 API tests passed (Anthropic, Groq, Telegram, n8n, DB)
[ ] Full workflow tested end-to-end (3-5 sec execution)
[ ] First trade logged in database
[ ] Telegram alert received
[ ] Paper trading mode enabled (ENABLE_LIVE_TRADING=false)
[ ] Live trading disabled (check 2x)
[ ] Logs directory exists and is writable
[ ] Team ready to monitor overnight
```

---

## MONITORING AFTER ACTIVATION

### Every Hour (while awake)
```bash
# Check last trade
sqlite3 phase1_trading.db "SELECT timestamp, signal, confidence FROM trades ORDER BY timestamp DESC LIMIT 1;"

# Count trades today
sqlite3 phase1_trading.db "SELECT COUNT(*) FROM trades WHERE DATE(timestamp) = DATE('now');"
```

### Overnight (automate check)
```bash
# Every 2 hours: Verify execution
# Every 6 hours: Calculate win rate
sqlite3 phase1_trading.db "SELECT 
  COUNT(*) as total,
  SUM(CASE WHEN pnl > 0 THEN 1 ELSE 0 END) as wins,
  ROUND(100.0 * SUM(CASE WHEN pnl > 0 THEN 1 ELSE 0 END) / COUNT(*), 1) as win_rate
FROM trades WHERE DATE(timestamp) = DATE('now');"
```

### First Thing Tomorrow (8 AM)
1. Check overnight execution log (should be 12 trades)
2. Calculate profitability metrics
3. Verify zero errors
4. Confirm system stability

---

## EMERGENCY SHUTDOWN

If something goes wrong:

```bash
# 1. Disable workflow in n8n
# Click workflow → "Deactivate" button

# 2. Verify not live trading
grep "ENABLE_LIVE_TRADING" .env-phase1
# Should show: false

# 3. Check last trade didn't execute with real money
sqlite3 phase1_trading.db "SELECT position_size FROM trades ORDER BY timestamp DESC LIMIT 1;"
# Should be paper trading sizes (typically $1k-$8k)

# 4. If real money moved, IMMEDIATELY contact support
```

---

## CREDENTIALS CHECKLIST

Before 9 AM deployment, have ready:

```
Anthropic API Key: ________________________
Groq API Key: ________________________
Telegram Bot Token: ________________________
Telegram Chat ID: ________________________
n8n API Key: ________________________
n8n URL: ________________________
```

---

## SUCCESS METRICS

### Hour 7 - Deployment Complete
- ✅ All APIs responding (< 2s)
- ✅ Claude + Groq fallback working
- ✅ Alerts sending to Telegram
- ✅ Trades recorded in database
- ✅ Paper trading active

### Hour 12 - Overnight Check
- ✅ 12 hourly executions completed
- ✅ 0 errors in logs
- ✅ Win rate > 0% (some winning trades)
- ✅ No real money moved
- ✅ System stable

### Hour 24 - Next Day Validation
- ✅ 24+ trades completed
- ✅ Win rate calculable (target > 50%)
- ✅ Metrics database updated
- ✅ Ready for Phase 2 discussion

---

## PHASE 2 READINESS

Paper trading continues until:
- [ ] 50+ trades completed
- [ ] Win rate > 50%
- [ ] Profit factor > 1.5
- [ ] 30-day consecutive profit
- [ ] Team approval

---

**PRINT THIS CARD. KEEP WITH YOU.**

Start time: _________  
End time: _________  
Status: GO / NO-GO  
Signed: _________  
