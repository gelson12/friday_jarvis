# PHASE 1 DEPLOYMENT CHECKLIST
**Print This and Check Off During Deployment**

**Deployment Date:** 2026-05-15  
**Target Go-Live Time:** 4:00 PM  
**Deployed By:** ________________________  
**Monitored By:** ________________________  

---

## PRE-DEPLOYMENT (Before 9:00 AM)

### Credentials Gathered
- [ ] Anthropic API key obtained and copied
- [ ] Groq API key obtained and copied
- [ ] Telegram bot token obtained and copied
- [ ] Telegram chat ID obtained and copied
- [ ] n8n API key obtained and copied
- [ ] n8n URL confirmed (http://localhost:5678)

### Environment Setup
- [ ] .env file backed up to .env.backup-2026-05-15
- [ ] .env-phase1 created
- [ ] All API keys filled in (no empty strings)
- [ ] Database path set to ./phase1_trading.db
- [ ] Trading parameters verified (balance, max risk, etc.)
- [ ] Paper trading mode: ENABLE_LIVE_TRADING=false
- [ ] Paper trading mode: PAPER_TRADING_MODE=true

### Scripts Ready
- [ ] setup_phase1_db.ps1 available
- [ ] test_phase1.ps1 available
- [ ] Phase 1 deployment package downloaded
- [ ] Implementation guide printed or available

---

## HOUR 1: ENVIRONMENT VERIFICATION (9:00 AM - 10:00 AM)

**Start Time:** 9:00 AM  
**Target End Time:** 10:00 AM  

### Step 1.1: Create Database
```bash
.\setup_phase1_db.ps1 -DbPath ./phase1_trading.db
```
- [ ] Script runs without errors
- [ ] Database file created (phase1_trading.db)
- [ ] File size > 0 bytes
- [ ] All tables created (check: sqlite3 phase1_trading.db ".tables")

### Step 1.2: Test Anthropic API
```bash
curl -H "Authorization: Bearer $ANTHROPIC_API_KEY" https://api.anthropic.com/v1/models
```
- [ ] Returns HTTP 200
- [ ] Response includes model list
- [ ] No 401 Unauthorized error
- [ ] claude-3-5-haiku-20241022 in response

### Step 1.3: Test Groq API
```bash
# POST request to Groq API
```
- [ ] Returns HTTP 200
- [ ] Response contains content
- [ ] No authentication errors
- [ ] Model: mixtral-8x7b-32768 accessible

### Step 1.4: Test Telegram Bot
```bash
curl https://api.telegram.org/bot$TOKEN/sendMessage -d "chat_id=$CHAT_ID&text=test"
```
- [ ] Returns HTTP 200
- [ ] Message received in Telegram
- [ ] Bot permissions confirmed

### Step 1.5: Verify n8n Access
```bash
curl -H "X-N8N-API-KEY: $N8N_API_KEY" http://localhost:5678/api/v1/workflows
```
- [ ] Returns HTTP 200
- [ ] n8n accessible
- [ ] API key valid

### Step 1.6: Run Automated Tests
```bash
.\test_phase1.ps1 -EnvFile .env-phase1
```
- [ ] PASS: Anthropic API Key
- [ ] PASS: Groq API Key
- [ ] PASS: Database Connection
- [ ] PASS: Telegram Bot Token
- [ ] PASS: n8n Configuration
- [ ] PASS: Trading Parameters
- [ ] PASS: Trading Mode Configuration

**Hour 1 Status:** ☐ COMPLETE

---

## HOUR 2: DEPLOY CLAUDE INTEGRATION NODE (10:00 AM - 11:00 AM)

**Start Time:** 10:00 AM  
**Target End Time:** 11:00 AM  

### Step 2.1: Create n8n Workflow
- [ ] Open n8n dashboard (http://localhost:5678)
- [ ] Click "New Workflow"
- [ ] Name: "Phase 1 Trading — Paper Trading System"
- [ ] Click "Save"

### Step 2.2: Add Cron Trigger
- [ ] Add node: Search "Cron"
- [ ] Configure: Every hour at minute 0
- [ ] Name: "Trigger - Every Hour"
- [ ] Click "Save"

### Step 2.3: Add Market Data Fetch
- [ ] Add HTTP Request node
- [ ] Method: GET
- [ ] URL: https://api.coingecko.com/api/v3/simple/price?ids=bitcoin,ethereum&vs_currencies=usd&include_market_cap=true&include_24hr_vol=true
- [ ] Name: "Fetch Market Data"
- [ ] Click "Test this node"
- [ ] Verify: Returns JSON with bitcoin and ethereum prices

### Step 2.4: Add Claude Direct API Node
- [ ] Add HTTP Request node
- [ ] Method: POST
- [ ] URL: https://api.anthropic.com/v1/messages
- [ ] Authentication: Bearer Token
- [ ] Token: [ANTHROPIC_API_KEY]
- [ ] Body: (See implementation guide, Section 2.4)
- [ ] Timeout: 5000ms
- [ ] Name: "Claude Direct API"
- [ ] Enable "Continue on Error"
- [ ] Click "Test this node"
- [ ] Verify: Returns HTTP 200 with signal JSON

### Step 2.5: Add Response Parser
- [ ] Add Code node
- [ ] Name: "Parse Claude Response"
- [ ] Code: (See implementation guide, Section 2.5)
- [ ] Click "Test this node"
- [ ] Verify: Returns parsed signal, confidence, reasoning

### Hour 2 Verification
- [ ] Cron trigger node exists
- [ ] Market data fetch working (CoinGecko)
- [ ] Claude API node configured
- [ ] Response parser working
- [ ] Test execution time: 2-3 seconds

**Hour 2 Status:** ☐ COMPLETE

---

## HOUR 3: DEPLOY GROQ FALLBACK NODE (11:00 AM - 12:00 PM)

**Start Time:** 11:00 AM  
**Target End Time:** 12:00 PM  

### Step 3.1: Add Groq Fallback Node
- [ ] Add HTTP Request node to error path from Claude
- [ ] Method: POST
- [ ] URL: https://api.groq.com/openai/v1/chat/completions
- [ ] Authentication: Bearer Token
- [ ] Token: [GROQ_API_KEY]
- [ ] Body: (See implementation guide, Section 3.1)
- [ ] Timeout: 5000ms
- [ ] Name: "Groq Fallback API"
- [ ] Click "Test this node"
- [ ] Verify: Returns HTTP 200 with signal

### Step 3.2: Add Groq Response Parser
- [ ] Add Code node
- [ ] Name: "Parse Groq Response"
- [ ] Code: (See implementation guide, Section 3.2)
- [ ] Click "Test this node"

### Step 3.3: Add Signal Selection Logic
- [ ] Add Code node
- [ ] Name: "Signal Selection"
- [ ] Code: (See implementation guide, Section 3.3)
- [ ] Merge Claude and Groq paths
- [ ] Click "Test this node"

### Step 3.4: Test Claude Success Path
- [ ] Click "Test" on Cron trigger
- [ ] Watch execution flow
- [ ] Verify Claude executes
- [ ] Verify Groq skipped (not called)
- [ ] Verify output from Claude path
- [ ] Note execution time

### Step 3.5: Test Groq Fallback Path
- [ ] Temporarily change Claude URL to: https://api.anthropic.com/v1/BROKEN_ENDPOINT
- [ ] Click "Test" on Cron trigger
- [ ] Watch execution flow
- [ ] Verify Claude times out or errors
- [ ] Verify Groq executes automatically
- [ ] Verify output from Groq path
- [ ] Restore Claude URL to correct endpoint

### Hour 3 Verification
- [ ] Groq fallback node configured
- [ ] Claude success path working
- [ ] Groq fallback path working
- [ ] Error handling functional
- [ ] Both signals merge correctly

**Hour 3 Status:** ☐ COMPLETE

---

## HOUR 4: DEPLOY RISK MANAGEMENT NODES (12:00 PM - 1:00 PM)

**Start Time:** 12:00 PM  
**Target End Time:** 1:00 PM  

### Step 4.1: Add Signal Blending Node
- [ ] Add Code node after Signal Selection
- [ ] Name: "Signal Blending"
- [ ] Code: (See implementation guide, Section 4.1)
- [ ] Click "Test this node"
- [ ] Verify: Returns blended signal and confidence

### Step 4.2: Add Kelly Gate Node
- [ ] Add Code node
- [ ] Name: "Kelly Gate"
- [ ] Code: (See implementation guide, Section 4.2)
- [ ] Configure: Account balance = $50,000
- [ ] Configure: Max risk = $1,000
- [ ] Click "Test this node"
- [ ] Verify: Position size <= $10,000
- [ ] Verify: Risk amount <= $1,000
- [ ] Verify: Kelly fraction <= 0.25
- [ ] Verify: Confidence < 0.55 returns approved=false

### Step 4.3: Add Stop Loss / Take Profit Node
- [ ] Add Code node
- [ ] Name: "Stop Loss & TP Calc"
- [ ] Code: (See implementation guide, Section 4.3)
- [ ] Click "Test this node"
- [ ] Verify: BUY signals: SL < price < TP
- [ ] Verify: SELL signals: TP < price < SL
- [ ] Verify: TP distance = 2x SL distance
- [ ] Verify: Prices rounded to 2 decimals

### Hour 4 Verification
- [ ] Signal blending working
- [ ] Kelly gate calculating position sizes
- [ ] Stop loss and TP calculated correctly
- [ ] All values within expected ranges
- [ ] Risk management fully operational

**Hour 4 Status:** ☐ COMPLETE

---

## HOUR 5: DEPLOY MONITORING NODES (1:00 PM - 2:00 PM)

**Start Time:** 1:00 PM  
**Target End Time:** 2:00 PM  

### Step 5.1: Add Metrics Collection Node
- [ ] Add Code node
- [ ] Name: "Metrics Collection"
- [ ] Code: (See implementation guide, Section 5.1)
- [ ] Click "Test this node"
- [ ] Verify: Timestamp included
- [ ] Verify: All fields present

### Step 5.2: Add Alert Thresholds Node
- [ ] Add Code node
- [ ] Name: "Alert Thresholds"
- [ ] Code: (See implementation guide, Section 5.2)
- [ ] Configure: STRONG threshold = 0.65
- [ ] Configure: WEAK threshold = 0.55
- [ ] Configure: Risk warning = $500
- [ ] Click "Test this node"
- [ ] Verify: Alerts generated for high confidence
- [ ] Verify: Risk warnings for large positions

### Step 5.3: Add Telegram Notification Node
- [ ] Add Telegram node
- [ ] Bot Token: [TELEGRAM_BOT_TOKEN]
- [ ] Chat ID: [YOUR_TELEGRAM_CHAT_ID]
- [ ] Message template: (See implementation guide)
- [ ] Name: "Telegram Alert"
- [ ] Set condition: Only send if shouldNotify = true
- [ ] Click "Test this node"
- [ ] Verify: Message received in Telegram

### Hour 5 Verification
- [ ] Metrics collection working
- [ ] Alert thresholds configured
- [ ] Telegram node connected
- [ ] Test alert received
- [ ] Alert filtering working

**Hour 5 Status:** ☐ COMPLETE

---

## HOUR 6: DEPLOY PROFITABILITY TRACKING (2:00 PM - 3:00 PM)

**Start Time:** 2:00 PM  
**Target End Time:** 3:00 PM  

### Step 6.1: Add SQLite Insert Node
- [ ] Add SQLite node
- [ ] Database file: ./phase1_trading.db
- [ ] Query type: INSERT
- [ ] Table: trades
- [ ] Columns: timestamp, signal, signal_source, confidence, position_size, stop_loss, take_profit, status
- [ ] Name: "DB Insert Trade"
- [ ] Click "Test this node"
- [ ] Verify: No errors
- [ ] Verify: Row inserted successfully

### Step 6.2: Verify Database Insert
```bash
sqlite3 phase1_trading.db "SELECT COUNT(*) FROM trades;"
```
- [ ] Count increased by 1
- [ ] Latest record has correct values

### Step 6.3: Add Daily Metrics Node
- [ ] Add Code node
- [ ] Name: "Daily Metrics Calculator"
- [ ] Code: (See implementation guide, Section 6.2)
- [ ] Click "Test this node"

### Step 6.4: Add Profitability Status Node
- [ ] Add Code node
- [ ] Name: "Profitability Status"
- [ ] Code: (See implementation guide, Section 6.3)
- [ ] Click "Test this node"

### Hour 6 Verification
- [ ] Database insert working
- [ ] Trades table receiving data
- [ ] All fields stored correctly
- [ ] Metrics calculator ready
- [ ] Profitability status functional

**Hour 6 Status:** ☐ COMPLETE

---

## HOUR 7: WORKFLOW ACTIVATION & TESTING (3:00 PM - 4:00 PM)

**Start Time:** 3:00 PM  
**Target End Time:** 4:00 PM  

### Step 7.1: Complete Workflow Assembly
- [ ] All 12 nodes connected
- [ ] No orphaned nodes
- [ ] Error paths complete
- [ ] Fallback logic verified

### Step 7.2: Save Workflow
- [ ] Click "Save" button
- [ ] Confirm workflow saved
- [ ] Workflow name verified: "Phase 1 Trading — Paper Trading System"

### Step 7.3: Run Full End-to-End Test
- [ ] Click "Test" on Cron trigger
- [ ] Watch complete execution
- [ ] All nodes execute in sequence
- [ ] No errors in execution log
- [ ] Execution time: 3-5 seconds
- [ ] Final output includes all fields

### Step 7.4: Verify Paper Trading Mode
- [ ] Check .env-phase1: ENABLE_LIVE_TRADING=false
- [ ] Check .env-phase1: PAPER_TRADING_MODE=true
- [ ] Verify database path correct
- [ ] No real exchange credentials present

### Step 7.5: Activate Workflow
- [ ] Click "Activate" button
- [ ] Confirm activation dialog
- [ ] Workflow shows "Active" status
- [ ] Cron trigger enabled

### Step 7.6: Monitor First Execution
- [ ] Wait for next hour mark OR manually trigger
- [ ] Click "Executions" tab
- [ ] Watch first live execution
- [ ] Verify completion (3-5 seconds)
- [ ] Verify no errors
- [ ] Check Telegram message received
- [ ] Verify trade recorded in database

### Step 7.7: Final Verification
```bash
sqlite3 phase1_trading.db "SELECT timestamp, signal, confidence, position_size FROM trades ORDER BY timestamp DESC LIMIT 1;"
```
- [ ] Latest trade shows correct values
- [ ] Timestamp is current
- [ ] Signal is BUY, SELL, or HOLD
- [ ] Confidence is 0-1
- [ ] Position size is reasonable

### Hour 7 Verification
- [ ] Full workflow executing
- [ ] Paper trading active
- [ ] Live trading disabled
- [ ] First trade recorded
- [ ] All alerts working
- [ ] Database functional
- [ ] Team briefed and monitoring

**Hour 7 Status:** ☐ COMPLETE

---

## GO/NO-GO DECISION (4:00 PM)

### Final Checks Before Activation

**System Health:**
- [ ] All 7 hours completed
- [ ] All 12 nodes deployed and tested
- [ ] Zero critical errors encountered
- [ ] Execution times within expected range (< 5 seconds)

**API Validation:**
- [ ] Anthropic API: PASS
- [ ] Groq API: PASS
- [ ] Telegram API: PASS
- [ ] n8n API: PASS
- [ ] Database: PASS

**Functionality:**
- [ ] Signal generation: WORKING
- [ ] Claude → Groq fallback: WORKING
- [ ] Risk management: WORKING
- [ ] Position sizing: WORKING
- [ ] Stop loss / TP: WORKING
- [ ] Alerts: WORKING
- [ ] Database recording: WORKING

**Safety:**
- [ ] Paper trading mode: ENABLED
- [ ] Live trading: DISABLED
- [ ] No real funds at risk
- [ ] Emergency shutdown procedure understood
- [ ] Monitoring plan confirmed

**Team Ready:**
- [ ] Deployment lead briefed
- [ ] Monitoring schedule confirmed
- [ ] On-call contact identified
- [ ] Escalation path understood
- [ ] Rollback procedure reviewed

### Final Sign-Off

```
DEPLOYMENT STATUS: ______ (GO / NO-GO)

If GO: Proceed to Paper Trading
If NO-GO: Address identified issues, reschedule

Approved By: _________________________
Title: _________________________
Date: 2026-05-15
Time: _________

Witnessed By: _________________________
Title: _________________________
Date: 2026-05-15
Time: _________
```

---

## OVERNIGHT MONITORING (4:00 PM - 8:00 AM)

### Hourly Checks (4 PM to Midnight)
- [ ] 4:00 PM trade executed and recorded
- [ ] 5:00 PM trade executed and recorded
- [ ] 6:00 PM trade executed and recorded
- [ ] 7:00 PM trade executed and recorded
- [ ] 8:00 PM trade executed and recorded
- [ ] 9:00 PM trade executed and recorded
- [ ] 10:00 PM trade executed and recorded
- [ ] 11:00 PM trade executed and recorded

### Morning Validation (8:00 AM - 10:00 AM)
- [ ] Midnight to 8 AM trades verified (8 more trades)
- [ ] Total overnight trades: 12 expected
- [ ] Check: `SELECT COUNT(*) FROM trades WHERE DATE(timestamp) = '2026-05-16';`
- [ ] Count should be: 12 (or within 1)
- [ ] Zero errors in n8n logs
- [ ] Zero errors in database
- [ ] All alerts received

### Profitability Check
```bash
sqlite3 phase1_trading.db "SELECT 
  COUNT(*) as total,
  SUM(CASE WHEN signal='BUY' THEN 1 ELSE 0 END) as buys,
  SUM(CASE WHEN signal='SELL' THEN 1 ELSE 0 END) as sells,
  SUM(CASE WHEN signal='HOLD' THEN 1 ELSE 0 END) as holds
FROM trades WHERE DATE(timestamp) = '2026-05-16';"
```
- [ ] Total trades: ___
- [ ] BUY signals: ___
- [ ] SELL signals: ___
- [ ] HOLD signals: ___

### System Status
- [ ] Database running smoothly
- [ ] No memory leaks
- [ ] n8n performing well
- [ ] API response times normal
- [ ] Telegram delivery reliable

---

## NEXT STEPS (Phase 2 Preparation)

### Immediate (Today)
- [ ] Share this completed checklist with team
- [ ] Document any issues encountered
- [ ] Prepare overnight monitoring schedule

### Tomorrow (May 16)
- [ ] Review overnight performance metrics
- [ ] Prepare Phase 2 planning meeting
- [ ] Identify any tuning needed

### This Week
- [ ] Continue paper trading (50+ trades target)
- [ ] Monitor for profitability thresholds
- [ ] Prepare Phase 2 implementation

### Next Week
- [ ] Complete Phase 2 deployment (if criteria met)
- [ ] Begin live trading (small position sizes)
- [ ] Monitor real trading performance

---

## NOTES & ISSUES

**Issues Encountered:**
```
_________________________________________________________________
_________________________________________________________________
_________________________________________________________________
_________________________________________________________________
```

**Resolution:**
```
_________________________________________________________________
_________________________________________________________________
_________________________________________________________________
_________________________________________________________________
```

**Lessons Learned:**
```
_________________________________________________________________
_________________________________________________________________
_________________________________________________________________
_________________________________________________________________
```

---

## FINAL STATUS

**Deployment Date:** 2026-05-15  
**Deployment Status:** ☐ COMPLETE  
**Paper Trading Start Time:** _________  
**First Trade Timestamp:** _________  
**First Trade Signal:** BUY / SELL / HOLD  

**By Deployer:** _________________________  
**Date/Time:** _________________________  

**Approved By:** _________________________  
**Date/Time:** _________________________  

---

**DEPLOYMENT CHECKLIST COMPLETE**

Keep this printed copy for your records.
Refer to PHASE_1_QUICK_REFERENCE.md during operations.
Contact escalation path if issues arise.

Good luck! 🚀
