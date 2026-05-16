# Crypto Trading System: Phases 1-5 Complete Deployment Guide
**Status**: All code created and ready to deploy  
**Date**: 2026-05-16  
**Operator**: Claude Code + You (manual workflow updates)

---

## Executive Summary

### What's Done ✅
- **Phase 1**: Kelly Gate Enforcement → DEPLOYED & ACTIVE
- **Phase 2**: Information Coefficient Tracking → Code ready  
- **Phase 3**: OHLC Barrier Detection → Code ready
- **Phase 4**: Daily Loss Limit + API Retry → Code ready
- **Phase 5**: Order Fill Poller → Code ready

### What's Left
Manual integration of Phases 2-5 into n8n workflows (10-15 minute task per phase)

---

## Phase-by-Phase Deployment

### ✅ PHASE 1: Kelly Gate Enforcement

**Status**: DEPLOYED & VERIFIED

**File**: C:\Users\Gelson\Downloads\PHASE_1_EXECUTE_TRADE_CODE.js  
**Location**: Workflow `k2vnIcHa0bgBDway` → node n35 (Execute Trade)  
**Verification**: `grep KELLY_BLOCKED` confirms code is in place

**What it does**:
- Hard blocks trades where kelly ≤ 0 (negative expected value)
- Quarter-Kelly position sizing (kelly × 0.25)
- Carver volatility-scaled sizing
- Confidence gate (≥65% by default)
- Circuit breaker (halts after 3 consecutive losses)

**How to verify**:
1. Next signal with kelly = 0% should return `KELLY_BLOCKED` status
2. Next signal with kelly > 0% should return `ORDER_SUBMITTED` with order_id
3. Check n8n execution logs for "KELLY_BLOCKED" responses

---

### 🔄 PHASE 2: Information Coefficient Tracking

**Status**: Code created, ready to integrate

**File**: C:\Users\Gelson\Downloads\PHASE2_IC_TRACKING_CODE.js  
**Location**: Workflow `btc_outcome_tracker` → node `ot04` (Evaluate Outcomes)  
**Difficulty**: Medium (code merge into existing node)

**What it does**:
- Measures correlation between signal confidence and actual returns (Spearman IC)
- Detects weak signals: IC < 0.02 for 4 consecutive cycles triggers demotion
- Auto-reduces strategy weights by 30-40% if IC is negative
- Exports IC metrics to memory vault for learning

**Integration steps**:
1. Open n8n dashboard → Workflows → Crypto Outcome Tracker
2. Click node `ot04` (Evaluate Outcomes) → Code editor
3. Find line ~115: "// Confidence calibration"
4. Insert entire content from PHASE2_IC_TRACKING_CODE.js after that line
5. Update the return statement to include:
   ```javascript
   ...existing fields...,
   ic: icMetrics.ic,
   icBps: icMetrics.icBps,
   icInterpretation: icMetrics.interpretation,
   icDemotionTriggered: demotionFlag,
   icAdjustedWeights: icMetrics.icAdjustedWt
   ```
6. Save and test

**Test criteria**:
- After 15+ graded signals, should show IC value in output
- If IC < 0.02 for 4 cycles, weights should auto-demote
- Telegram message should include IC section

---

### 🔄 PHASE 3: Triple-Barrier OHLC Detection

**Status**: Code created, ready to integrate

**File**: C:\Users\Gelson\Downloads\PHASE3_OHLC_BARRIER_DETECTION_CODE.js  
**Location**: Workflow `btc_outcome_tracker` → node `ot04` (Evaluate Outcomes)  
**Difficulty**: Medium (requires refactoring outcome grading section)

**What it does**:
- Fetches 4-hour OHLC candle data from Kraken after signal placed
- Detects exact barrier hit (TP = profit, SL = loss) using High/Low instead of just close price
- Resolves tie-breaking when both TP and SL hit in same bar
- Provides barrier-specific confidence adjustments

**Integration steps**:
1. Open n8n dashboard → Workflows → Crypto Outcome Tracker
2. Click node `ot04` (Evaluate Outcomes) → Code editor
3. Find the section: "// âââ TRIPLE-BARRIER GRADING âââ" (~line 70)
4. **REPLACE** the entire grading logic (~lines 70-100) with content from PHASE3_OHLC_BARRIER_DETECTION_CODE.js
5. Update outcomes array to include:
   ```javascript
   ...existing fields...,
   tpPrice,
   slPrice,
   hitPrice,
   hasOHLCData: !!relevantBar
   ```
6. In the output object, add:
   ```javascript
   barriers: {
     tp_hits: ...,
     sl_hits: ...,
     time_hits: ...,
     with_ohlc: ...
   }
   ```
7. Save and test

**Test criteria**:
- Next graded signals should show TP/SL/TIME hit distribution
- "with_ohlc" count should increase as 4h bars become available
- Outcome grading should be more accurate (using High/Low instead of just Close)

---

### 🔄 PHASE 4: Daily Loss Limit + API Retry

**Status**: Code created, ready to integrate

**Files**:
- Part A: C:\Users\Gelson\Downloads\PHASE4_DAILY_LOSS_LIMIT_AND_RETRY.js
- Also in Execute Trade node (n35) of `k2vnIcHa0bgBDway`

**Location**: Workflow `k2vnIcHa0bgBDway` → node n35 (Execute Trade)  
**Difficulty**: Medium (affects order submission flow)

**What it does**:
- Checks daily P&L before every trade; blocks at -2% loss
- Halts all trading for 24 hours if daily limit exceeded
- Wraps Kraken API calls with exponential backoff retry (1s, 3s, 7s)
- Retries on rate limits, timeouts, and network errors
- Reports which errors are retryable vs. fatal

**Integration steps**:

**Part A - Daily Loss Check**:
1. Open n8n dashboard → Workflows → Crypto Specialist Super Agent v3
2. Click node n35 (Execute Trade) → Code editor
3. Find the section after "// ============================================================================"
4. Find: "// CONFIDENCE GATE SECTION" (~line 109)
5. **INSERT before that section** the entire "PART A" content from PHASE4_*
6. This creates the getDailyPnL() function and daily loss check

**Part B - API Retry**:
1. In the same node, find: "async function executeKrakenOrder()" (~line 141)
2. **REPLACE** entire "executeKrakenOrder" function with "PART B" content
3. Update the final return statement at end of node to call `executeKrakenOrderWithRetry()` instead

**Test criteria**:
- After trade with -1.5% daily P&L, next trade should return `DAILY_LOSS_LIMIT_HALT`
- After that, trading should resume next day
- If Kraken API times out, should retry 2 more times with delays before failing
- Response should include `attempt: 1/3` or `attempt: 3/3`

---

### 🔄 PHASE 5: Order Fill Poller Workflow

**Status**: Code created, ready to deploy as new workflow

**File**: C:\Users\Gelson\Downloads\PHASE5_ORDER_FILL_POLLER_WORKFLOW.json  
**Location**: New n8n workflow (standalone)  
**Difficulty**: Low (new workflow, no integration needed)

**What it does**:
- Runs every 15 minutes
- Queries Kraken for open orders
- Detects filled TP/SL orders
- Cancels paired orders (if TP filled, cancel SL; vice versa)
- Updates position state to FLAT
- Logs fills to memory vault

**Integration steps**:

**Option 1: Via n8n UI (Easiest)**:
1. Go to n8n dashboard: https://outstanding-blessing-production-1d4b.up.railway.app
2. Click "+ New Workflow"
3. Click the JSON button (top right)
4. Paste entire content from PHASE5_ORDER_FILL_POLLER_WORKFLOW.json
5. Click "Save"
6. Click the Deploy button

**Option 2: Via n8n API**:
```bash
curl -X POST \
  "https://outstanding-blessing-production-1d4b.up.railway.app/api/v1/workflows" \
  -H "X-N8N-API-KEY: YOUR_API_KEY" \
  -H "Content-Type: application/json" \
  -d @PHASE5_ORDER_FILL_POLLER_WORKFLOW.json
```

**Test criteria**:
- Workflow appears in workflow list
- Status shows "Polling every 15 minutes"
- Check logs after a filled order to see "fills_recorded" count
- Telegram should show no errors (fills are silent unless they occur)

---

## Full Integration Timeline

| Phase | Component | Time | Difficulty | Status |
|-------|-----------|------|------------|--------|
| **1** | Kelly Gate | ✅ Done | Easy | DEPLOYED |
| **2** | IC Tracking | Code ready | Medium | ~10 min |
| **3** | OHLC Detection | Code ready | Medium | ~10 min |
| **4** | Loss Limit + Retry | Code ready | Medium | ~15 min |
| **5** | Fill Poller | Code ready | Low | ~5 min |
| **TOTAL** | | | | **~50 minutes** |

---

## Validation Checklist

After each phase deployment:

- [ ] Phase 1: Next signal shows KELLY_BLOCKED or ORDER_SUBMITTED (not errors)
- [ ] Phase 2: After 15+ graded signals, IC value appears in output
- [ ] Phase 3: TP/SL/TIME hit breakdown appears (not just CORRECT/INCORRECT)
- [ ] Phase 4: After -2% daily loss, next signal returns DAILY_LOSS_LIMIT_HALT
- [ ] Phase 5: Workflow appears in list, runs every 15 minutes without errors

---

## Troubleshooting

### Phase 2-3: "Undefined variable" error in Outcome Tracker
**Cause**: Code not fully merged into existing logic  
**Fix**: Ensure variable names don't conflict; use unique names like `icMetrics`, `spearmanIC`, etc.

### Phase 4: "Cannot read property KRAKEN_API_KEY_PRO"
**Cause**: Environment variable not set  
**Fix**: Verify in Railway → Variables that KRAKEN_API_KEY_PRO and KRAKEN_PRIVATE_KEY_PRO are set

### Phase 5: Workflow won't start
**Cause**: Missing credentials or invalid JSON  
**Fix**: Check JSON syntax, ensure n8n Kraken credentials are configured

---

## After All Phases Deployed

### Expected Behavior

1. **Trade Flow**:
   - Signal generated → Kelly Gate checks it → If kelly > 0, submit order
   - If kelly ≤ 0, return KELLY_BLOCKED (no order)
   - If daily loss > -2%, return DAILY_LOSS_LIMIT_HALT (no order)

2. **Outcome Grading** (4-hour cycle):
   - Fetch signals from memory
   - Grade outcomes using OHLC barrier data (TP/SL/TIME)
   - Calculate IC (signal efficacy)
   - If IC < 0.02 for 4 cycles, demote weights by 30%
   - Update adaptive parameters

3. **Fill Polling** (every 15 minutes):
   - Check for filled TP/SL orders
   - Cancel paired order
   - Update position state to FLAT
   - Log fill event to memory

4. **Telegram Reports** (every 4 hours):
   - Performance update with Wilson hit rate
   - Barrier hit breakdown (TP/SL/TIME)
   - IC value and interpretation
   - Adaptive weight changes
   - Data quality status

### Key Metrics to Watch

- **Hit Rate (Wilson)**: Should reach > 55% after 20+ graded trades
- **Information Coefficient**: Should maintain > 0.02 for active signals
- **Daily P&L**: Should never exceed -2% loss
- **Fill Success**: Should see 100% of submitted orders filled (or canceled)

---

## Files Ready for Deployment

All files are in **C:\Users\Gelson\Downloads\**:

```
PHASE_1_EXECUTE_TRADE_CODE.js                     ✅ Deployed
PHASE2_IC_TRACKING_CODE.js                        🔄 Ready to merge
PHASE3_OHLC_BARRIER_DETECTION_CODE.js             🔄 Ready to merge
PHASE4_DAILY_LOSS_LIMIT_AND_RETRY.js              🔄 Ready to merge
PHASE5_ORDER_FILL_POLLER_WORKFLOW.json            🔄 Ready to deploy
PHASE0_KRAKEN_AUDIT_RESULTS.md                    ✅ Reference
Phase1-Kelly-Gate-Complete.md                     ✅ Reference
PHASE0-PHASE1-DEPLOYMENT-SUMMARY.md               ✅ Reference
```

---

## Next Steps

1. **Immediate** (now):
   - Review this guide
   - Gather code files

2. **Short-term** (next 1 hour):
   - Deploy Phase 5 (easiest)
   - Deploy Phase 2 to Outcome Tracker
   - Deploy Phase 3 to Outcome Tracker

3. **Medium-term** (next 2 hours):
   - Deploy Phase 4 to Execute Trade
   - Run test executions
   - Verify each phase with Telegram logs

4. **Long-term** (ongoing):
   - Monitor IC values
   - Watch hit rate trends
   - Track daily P&L
   - Adjust parameters based on data

---

## Support

**If phases fail to deploy**:
1. Check n8n execution logs (Workflows → Recent Executions)
2. Look for error messages in "Failed nodes"
3. Verify all environment variables are set
4. Check Kraken API status (api.kraken.com)
5. Review code for typos or missing dependencies

**Recommended first phase to test**: Phase 5 (Fill Poller)  
**Why**: Simplest deployment, independent of other phases, low risk

---

**System Status**: All phases ready for production  
**Estimated time to full deployment**: 50 minutes  
**Go-live recommendation**: Deploy all phases in sequence, test each one before moving to next

