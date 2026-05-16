# PHASE 1 DEPLOYMENT PACKAGE — README
**Complete Paper Trading System Ready to Deploy**

---

## QUICK START

**What:** Crypto paper trading system with Claude AI + Groq fallback  
**When:** Deploy starting at 9:00 AM on 2026-05-15  
**Where:** n8n workflow (hosted locally or cloud)  
**Status:** READY TO DEPLOY  
**Duration:** 7 hours to complete deployment  
**Timeline:** Paper trading live by 4:00 PM same day  

---

## WHAT YOU GET

### Core Files (6 total)

1. **PHASE_1_DEPLOYMENT_PACKAGE.md** (12,000+ words)
   - Complete step-by-step instructions for all 7 hours
   - Detailed checklist for each hour
   - Testing procedures and verification steps
   - Troubleshooting guide (10+ common issues)
   - Success criteria and sign-off procedures
   - n8n workflow JSON (ready to import)
   - .env template with all variables

2. **PHASE_1_IMPLEMENTATION_GUIDE.md** (8,000+ words)
   - Hour-by-hour detailed walkthrough
   - Node configuration with exact parameters
   - Expected outputs and sample data
   - Testing procedures for each component
   - Pre-deployment setup instructions

3. **PHASE_1_QUICK_REFERENCE.md** (1 page)
   - Cheat sheet for quick lookup
   - Critical commands and configs
   - API validation tests
   - Database queries
   - Troubleshooting quick fixes
   - Emergency shutdown procedure

4. **PHASE_1_SUMMARY.md** (comprehensive overview)
   - Executive summary of what's been created
   - Timeline and schedule
   - Core components explained
   - Risk mitigation measures
   - Next steps and Phase 2 preview

5. **PHASE_1_DEPLOYMENT_CHECKLIST.md** (printable)
   - Hour-by-hour checkbox format
   - Every step to check off
   - Go/No-Go decision matrix
   - Final sign-off section
   - Overnight monitoring checklist

6. **setup_phase1_db.ps1** (database setup script)
   - Automatically creates SQLite database
   - Creates 6 tables (trades, signals, metrics, alerts, etc.)
   - Initializes schema and indexes
   - Run once before deployment

7. **test_phase1.ps1** (verification script)
   - Tests all 7 components before deployment
   - Validates API keys
   - Checks database
   - Verifies environment configuration
   - Generates pass/fail report

---

## FILE GUIDE

### Use These Files In This Order:

```
1. START HERE:
   ├─ PHASE_1_README.md (this file)
   └─ Read in: 5 minutes

2. PREPARATION (30 min before 9 AM):
   ├─ PHASE_1_QUICK_REFERENCE.md (print it)
   ├─ setup_phase1_db.ps1 (run it)
   ├─ test_phase1.ps1 (run it)
   └─ .env-phase1 (fill it in)

3. DURING DEPLOYMENT (9 AM - 4 PM):
   ├─ PHASE_1_IMPLEMENTATION_GUIDE.md (hour by hour)
   ├─ PHASE_1_DEPLOYMENT_CHECKLIST.md (check off)
   └─ PHASE_1_QUICK_REFERENCE.md (for quick lookup)

4. REFERENCE:
   ├─ PHASE_1_DEPLOYMENT_PACKAGE.md (detailed reference)
   ├─ PHASE_1_SUMMARY.md (overview)
   └─ Troubleshooting section (when issues arise)

5. AFTER DEPLOYMENT:
   ├─ Overnight monitoring (using checklist)
   └─ Next steps and Phase 2 (from summary)
```

---

## 7-HOUR DEPLOYMENT SCHEDULE

### Timeline

```
START: 9:00 AM

Hour 1 (9:00 AM - 10:00 AM)
└─ Environment Verification
   • API key validation
   • Database setup
   • Telegram connection
   • n8n access
   • Automated testing

Hour 2 (10:00 AM - 11:00 AM)
└─ Claude Direct API Integration
   • Cron trigger
   • Market data fetch
   • Claude API configuration
   • Response parsing
   • Test mock success

Hour 3 (11:00 AM - 12:00 PM)
└─ Groq Fallback Deployment
   • Groq HTTP node
   • Error path routing
   • Response parsing
   • Fallback testing
   • Both paths verified

Hour 4 (12:00 PM - 1:00 PM)
└─ Risk Management Nodes
   • Signal blending
   • Kelly gate (position sizing)
   • Stop loss / Take profit
   • Parameter testing

Hour 5 (1:00 PM - 2:00 PM)
└─ Monitoring & Alerts
   • Metrics collection
   • Alert thresholds
   • Telegram integration
   • Alert testing

Hour 6 (2:00 PM - 3:00 PM)
└─ Profitability Tracking
   • SQLite database insert
   • Daily metrics
   • Profitability status
   • Trade recording

Hour 7 (3:00 PM - 4:00 PM)
└─ Workflow Activation
   • Complete assembly
   • Full end-to-end test
   • Cron activation
   • Live monitoring

END: 4:00 PM - PAPER TRADING LIVE
     Workflow running every hour
     Trades executing automatically
     Alerts sending to Telegram
     Database recording all activity
```

---

## WHAT HAPPENS EACH DAY

### Day 1 (May 15) - Deployment Day

- **9:00 AM** - Start Hour 1 (environment verification)
- **10:00 AM** - Start Hour 2 (Claude integration)
- **11:00 AM** - Start Hour 3 (Groq fallback)
- **12:00 PM** - Start Hour 4 (risk management)
- **1:00 PM** - Start Hour 5 (monitoring)
- **2:00 PM** - Start Hour 6 (profitability tracking)
- **3:00 PM** - Start Hour 7 (activation)
- **4:00 PM** - Go-live! Paper trading starts
- **4:00 PM - 8:00 PM** - Monitor first 4 executions
- **8:00 PM onwards** - Overnight monitoring (automated)

### Day 2 (May 16) - Validation Day

- **8:00 AM** - Review overnight trades (12 total expected)
- **10:00 AM** - Generate first profitability report
- **12:00 PM** - Confirm system stability
- **Afternoon** - Plan Phase 2 if criteria met

### Week of May 20+ - Phase 2

- Continue paper trading (50+ trades minimum)
- Validate profitability metrics
- Prepare for live trading activation

---

## KEY COMPONENTS

### Signal Generation
- **Claude:** claude-3-5-haiku-20241022 (primary)
- **Groq:** mixtral-8x7b-32768 (fallback)
- **Timeout:** 5 seconds per API call
- **Confidence range:** 0.0 - 1.0
- **Minimum for execution:** 0.55

### Risk Management
- **Account balance:** $50,000 (simulated)
- **Kelly fraction cap:** 0.25
- **Max position size:** $5,000 (10% of account)
- **Max risk per trade:** $1,000 (2% of account)
- **Risk/reward ratio:** 1:2 (SL at 1x risk, TP at 2x risk)

### Monitoring
- **Trade frequency:** Hourly
- **Alerts sent to:** Telegram
- **Alert levels:** STRONG (>65%), WEAK (55-65%), WARNING (risk)
- **Metrics tracked:** Signal, confidence, position size, SL, TP, entry, exit, P&L

### Database
- **Type:** SQLite (local) or Postgres (cloud)
- **Tables:** 6 (trades, signals, metrics, alerts, account_balance_log, config_log)
- **Storage:** Local file (phase1_trading.db)
- **Retention:** Indefinite (for historical analysis)

---

## CRITICAL SETTINGS

### Must Be Set Before Deployment

```bash
# In .env-phase1:
ANTHROPIC_API_KEY=sk-ant-v1-XXXXX...      # REQUIRED
GROQ_API_KEY=gsk_XXXXX...                 # REQUIRED
TELEGRAM_BOT_TOKEN=123456:XXXXX           # REQUIRED
YOUR_TELEGRAM_CHAT_ID=123456789           # REQUIRED
N8N_API_KEY=n8n_XXXXX                     # REQUIRED
N8N_BASE_URL=http://localhost:5678        # REQUIRED
DB_PATH=./phase1_trading.db                # REQUIRED
ENABLE_LIVE_TRADING=false                  # CRITICAL: must be false!
PAPER_TRADING_MODE=true                    # CRITICAL: must be true!
```

### Must Be Verified Before Activation

```bash
# Verify in .env-phase1:
grep "ENABLE_LIVE_TRADING" .env-phase1    # Should show: false
grep "PAPER_TRADING_MODE" .env-phase1     # Should show: true

# Verify database created:
ls -l phase1_trading.db                    # Should exist
sqlite3 phase1_trading.db ".tables"        # Should show 6 tables
```

---

## TESTING BEFORE DEPLOYMENT

### Run These Tests (Before 9 AM)

1. **Setup Database**
   ```bash
   .\setup_phase1_db.ps1 -DbPath ./phase1_trading.db
   ```
   Expected: Database created, all tables created

2. **Verify Environment**
   ```bash
   .\test_phase1.ps1 -EnvFile .env-phase1
   ```
   Expected: 7/7 tests passing

3. **Check API Keys**
   ```bash
   curl -H "Authorization: Bearer $ANTHROPIC_API_KEY" https://api.anthropic.com/v1/models
   curl https://api.telegram.org/bot$TELEGRAM_BOT_TOKEN/getMe
   ```
   Expected: Both return 200 OK

---

## DEPLOYMENT CHECKLIST (TLDR)

### Pre-Deployment
- [ ] All API keys obtained
- [ ] .env-phase1 created and filled
- [ ] Database setup script run
- [ ] Verification script passing
- [ ] Team briefed on schedule

### Hour 1 - Environment
- [ ] All 5 API tests passing
- [ ] Database created and verified
- [ ] Environment script report: PASS

### Hour 2 - Claude
- [ ] Cron trigger created
- [ ] Market data fetch working
- [ ] Claude node configured
- [ ] Response parsing working

### Hour 3 - Groq
- [ ] Groq fallback node created
- [ ] Error path routing working
- [ ] Both Claude and Groq paths tested

### Hour 4 - Risk Management
- [ ] Signal blending working
- [ ] Kelly gate calculating position sizes
- [ ] Stop loss/TP calculated correctly

### Hour 5 - Monitoring
- [ ] Metrics collected
- [ ] Alerts generated
- [ ] Telegram messages sent

### Hour 6 - Profitability
- [ ] Database inserts working
- [ ] Trade records created
- [ ] Metrics ready

### Hour 7 - Activation
- [ ] Full workflow tested
- [ ] Go/No-Go decision made
- [ ] Workflow activated
- [ ] First execution verified

---

## GO/NO-GO DECISION

**Deploy only if:**
- [ ] All 7 hours completed
- [ ] All tests passing
- [ ] No critical errors
- [ ] Team ready to monitor
- [ ] Paper trading confirmed enabled
- [ ] Live trading confirmed disabled

**Do NOT deploy if:**
- [ ] Any API key invalid
- [ ] Database not writable
- [ ] Full workflow test fails
- [ ] Team not ready to monitor
- [ ] Live trading mode enabled

---

## TROUBLESHOOTING

### Common Issues

| Issue | Fix |
|-------|-----|
| 401 from Anthropic | Check API key format (sk-ant-v1-...) |
| Groq never called | Enable "Continue on Error" on Claude node |
| No Telegram alerts | Verify chat ID is numeric |
| Database errors | Check file permissions, path exists |
| Workflow slow (>10s) | Check API response times |

**More details:** See PHASE_1_QUICK_REFERENCE.md or troubleshooting section in PHASE_1_DEPLOYMENT_PACKAGE.md

---

## SUPPORT

**During Deployment:** Check PHASE_1_IMPLEMENTATION_GUIDE.md for the current hour  
**For Errors:** See troubleshooting section in PHASE_1_DEPLOYMENT_PACKAGE.md  
**For Quick Answers:** Use PHASE_1_QUICK_REFERENCE.md (cheat sheet)  
**For Overview:** Read PHASE_1_SUMMARY.md  

---

## FILE LOCATIONS

All files created in:
```
C:\Users\Gelson\Downloads\Jarvis\
```

Specifically:
```
├── PHASE_1_README.md                    (This file)
├── PHASE_1_SUMMARY.md                   (Overview)
├── PHASE_1_DEPLOYMENT_PACKAGE.md        (Main reference)
├── PHASE_1_IMPLEMENTATION_GUIDE.md      (Hour-by-hour)
├── PHASE_1_QUICK_REFERENCE.md           (Cheat sheet)
├── PHASE_1_DEPLOYMENT_CHECKLIST.md      (Printable)
├── setup_phase1_db.ps1                  (Database setup)
├── test_phase1.ps1                      (Verification)
├── phase1_workflow.json                 (n8n export)
├── .env-phase1                          (Environment config)
└── phase1_trading.db                    (Created by setup script)
```

---

## NEXT STEPS

### Immediate (Right Now)
1. Read PHASE_1_SUMMARY.md (10 minutes)
2. Print PHASE_1_QUICK_REFERENCE.md
3. Print PHASE_1_DEPLOYMENT_CHECKLIST.md

### Before 9 AM Tomorrow
1. Gather all API credentials
2. Create .env-phase1 file
3. Run setup_phase1_db.ps1
4. Run test_phase1.ps1

### At 9 AM Sharp
1. Start PHASE_1_IMPLEMENTATION_GUIDE.md Hour 1
2. Follow checklist
3. Check off each step
4. Move through all 7 hours

### At 4 PM
1. Activate workflow
2. Monitor first execution
3. Celebrate! 🎉

### Overnight
1. Monitor hourly trades (12 expected)
2. Check logs for errors
3. Verify Telegram alerts
4. Sleep (system runs automatically)

### Next Morning
1. Review overnight performance
2. Calculate profitability metrics
3. Plan Phase 2 if criteria met

---

## SUCCESS CRITERIA

**Phase 1 Complete When:**
- ✅ 7 hours of deployment finished
- ✅ All tests passing
- ✅ Workflow activated and running
- ✅ Paper trading mode enabled
- ✅ Live trading disabled
- ✅ First execution successful
- ✅ Telegram alerts working
- ✅ Trades recorded in database

**Phase 1 Validated When (by 10 AM next day):**
- ✅ 12+ overnight trades completed
- ✅ Win rate calculable
- ✅ P&L tracked accurately
- ✅ Zero errors in logs
- ✅ System stable

**Ready for Phase 2 When:**
- ✅ 50+ paper trades completed
- ✅ Win rate > 50%
- ✅ Profit factor > 1.5
- ✅ Expectancy positive
- ✅ Team approval obtained

---

## QUESTIONS?

### Deployment Questions
→ See PHASE_1_IMPLEMENTATION_GUIDE.md (your current hour)

### Configuration Questions
→ See PHASE_1_QUICK_REFERENCE.md (env vars section)

### Error Troubleshooting
→ See PHASE_1_DEPLOYMENT_PACKAGE.md (troubleshooting section)

### General Overview
→ See PHASE_1_SUMMARY.md

### Printable Checklist
→ Use PHASE_1_DEPLOYMENT_CHECKLIST.md

---

## SIGN-OFF

**Created:** 2026-05-15  
**Status:** READY FOR DEPLOYMENT  
**Approval:** Pending team lead review  

**Print this document. Keep with you during deployment.**

---

**START WITH HOUR 1 AT 9:00 AM SHARP**

Good luck! 🚀
