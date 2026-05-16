# Profitability Validator — Quick Reference Card

**Laminate this page or bookmark it for daily use**

---

## 1. INPUT FORMAT

```javascript
[
  { pnl: 245.67, entry_price: 1000, symbol: "BTC/USDT" },
  { pnl: -187.33, entry_price: 1000, symbol: "BTC/USDT" },
  { return: 0.10, entry_price: 1000 }  // Alternative format
]
```

---

## 2. PASSING PROFILE (GO-LIVE)

| Metric | Threshold | Status |
|--------|-----------|--------|
| Sample Size | ≥100 trades | ✅ |
| Win Rate | ≥52% | ✅ |
| Expectancy | ≥$20/trade | ✅ |
| Sharpe Ratio | ≥1.0 | ✅ |
| Deflated Sharpe | ≥0.5 | ✅ |
| Wilson CI (95%) | Lower ≥50% | ✅ |
| Max Drawdown | ≤25% | ✅ |

**Decision:** GO-LIVE  
**Phase 3:** AUTHORIZED ✅

---

## 3. CAUTION PROFILE (READY-WITH-CAUTION)

6 of 7 metrics pass. Minor failure acceptable.

**Common Failures:**
- Win rate 51% (1% below threshold) ⚠️
- Expectancy $18 (2$ below threshold) ⚠️
- Sharpe 0.95 (0.05 below threshold) ⚠️

**Decision:** READY-WITH-CAUTION  
**Phase 3:** AUTHORIZED (monitor closely) ⚠️

---

## 4. FAILING PROFILE (NO-GO)

Less than 6 of 7 metrics pass.

**Common Failures:**
- Only 80 trades (20 short of minimum) ❌
- Win rate 48% (4% below threshold) ❌
- Multiple metric failures ❌

**Decision:** NO-GO  
**Phase 3:** NOT AUTHORIZED ❌

---

## 5. KEY METRICS AT A GLANCE

### Win Rate (WR)
```
Formula: Wins / Total Trades
Threshold: ≥52%
Example: 68 wins / 125 trades = 54.4% ✅
```

### Expectancy (EV)
```
Formula: (WR × Avg_Win) − (LR × Avg_Loss)
Threshold: ≥$20/trade
Example: (0.544 × $245.67) − (0.456 × $187.33) = $34.21 ✅
```

### Sharpe Ratio
```
Formula: (μ − Rf) / σ × √252
Threshold: ≥1.0
Annualized risk-adjusted return ✅
```

### Deflated Sharpe
```
Formula: Sharpe / √(log10(N) / log10(Trades))
Threshold: ≥0.5
Overfitting penalty ✅
```

### Wilson CI (95%)
```
Formula: Binomial confidence interval
Lower Bound: ≥50%
Example: [52.1%, 56.6%] ✅
```

### Max Drawdown
```
Formula: Peak-to-trough decline
Threshold: ≤25%
Example: -18.5% drawdown ✅
```

---

## 6. ALERT MATRIX (PHASE 3)

### YELLOW Alerts (⚠️ Warning)

| Trigger | Action | Frequency |
|---------|--------|-----------|
| WR < 48% (last 50) | Review signals | Every 50 trades |
| Sharpe < 0.5 (last 100) | Reweight inputs | Every 100 trades |

**Response:** Increase monitoring, don't halt

### RED Alerts (🔴 HALT)

| Trigger | Action | Frequency |
|---------|--------|-----------|
| WR < 45% (last 50) | **HALT TRADING** | Every 50 trades |
| Daily DD > 10% | **REDUCE 50%** | Every trade |
| 5+ consecutive losses | **PAUSE 24h** | Every 5 losses |

**Response:** Immediate action required

---

## 7. DECISION TREE

```
START: Analyze trade metrics
  ↓
✓ n ≥ 100?
  ├─ NO  → NO-GO (need more data)
  └─ YES → continue
  ↓
Count passing metrics (out of 7)
  ├─ 0-4 → NO-GO
  ├─ 5-6 → READY-WITH-CAUTION
  └─ 7   → GO-LIVE
  ↓
OUTPUT: Decision + CSV export
```

---

## 8. THRESHOLDS (COPY-PASTE)

```javascript
const THRESHOLDS = {
  minSampleSize: 100,
  minWinRate: 0.52,
  minExpectancy: 20,     // USDT
  minSharpe: 1.0,
  minDeflatedSharpe: 0.5,
  minWilsonLower: 0.50,
  maxDrawdown: 0.25      // 25%
};
```

---

## 9. CSV OUTPUT FIELDS

```
BASIC METRICS
├─ totalTrades
├─ winCount, lossCount
├─ winRate, lossRate
├─ avgWin, avgLoss
├─ expectancy
├─ totalProfit, totalLoss
└─ profitFactor

SHARPE METRICS
├─ sharpeRatio
├─ annualizedReturn
├─ annualizedVolatility
├─ skewness, kurtosis
└─ sortinoRatio

WILSON CI
├─ pointEstimate
├─ lowerBound, upperBound
└─ passesThreshold50

DRAWDOWN
├─ maxDrawdown
├─ maxDrawdownDuration
└─ recoveryDuration
```

---

## 10. TROUBLESHOOTING

| Issue | Cause | Fix |
|-------|-------|-----|
| "Input not array" | Wrong format | Wrap in `[ ]` |
| "No trades" | Empty input | Fetch more data |
| Sharpe = 0 | Missing entry_price | Add to every trade |
| Wilson CI wrong | Not using 1.96 z-score | Verify calculation |
| CSV empty | Export function error | Check node output |

---

## 11. FORMULAS (QUICK)

### Win Rate
```
WR = Wins / N_total
```

### Expectancy
```
EV = (WR × W_avg) − ((1−WR) × L_avg)
```

### Sharpe (Annualized)
```
Sharpe = (μ − Rf) / σ × √252
```

### Wilson CI Lower Bound
```
z = 1.96 (for 95%)
Center = (p̂ + z²/2n) / (1 + z²/n)
LB = Center − Margin
```

### Deflated Sharpe
```
Deflated = Sharpe / √(log10(N_strat) / log10(N_trades))
```

---

## 12. REAL-WORLD EXAMPLE

**Input:** 125 paper trades from 2026-04-01 to 2026-05-01

```
Metric               Threshold    Actual        Result
─────────────────────────────────────────────────────
Sample Size          ≥100         125 trades    ✅ PASS
Win Rate             ≥52%         54.40%        ✅ PASS
Expectancy           ≥$20         $34.21        ✅ PASS
Sharpe Ratio         ≥1.0         1.247         ✅ PASS
Deflated Sharpe      ≥0.5         1.247         ✅ PASS
Wilson CI (95%)      LB≥50%       [52.1%-56.6%] ✅ PASS
Max Drawdown         ≤25%         -18.50%       ✅ PASS
─────────────────────────────────────────────────────
PASSED: 7/7
DECISION: GO-LIVE ✅
PHASE 3 STATUS: AUTHORIZED
```

---

## 13. COMMON QUESTIONS

**Q: What if I have < 100 trades?**  
A: NO-GO (automatic). Need statistical power.

**Q: Win rate 51.9%, threshold 52%?**  
A: FAIL. But check Wilson CI lower bound.

**Q: Sharpe 1.5, Deflated Sharpe 0.8?**  
A: Normal. Deflated is more conservative.

**Q: Why Wilson CI instead of normal?**  
A: More accurate for small samples and edge cases.

**Q: How often should I run validator?**  
A: Daily (10 AM UTC) or after every 50 trades.

**Q: Can I adjust thresholds?**  
A: Yes, but document changes and get approval.

---

## 14. DECISION OUTCOMES

### ✅ GO-LIVE
- All 7 metrics pass
- Immediate Phase 3 authorization
- Scale position size: 50% → 100% over 2 weeks
- Continue daily monitoring

### ⚠️ READY-WITH-CAUTION
- 6 of 7 metrics pass
- Conditional Phase 3 authorization
- Live trading allowed, but enhanced monitoring
- Daily reviews mandatory
- May revert to Phase 2 if metrics degrade

### ❌ NO-GO
- < 6 of 7 metrics pass
- Phase 3 authorization DENIED
- Return to Phase 2 (paper trading)
- Review failing metrics
- Collect more data or adjust strategy

---

## 15. PHASE 3 MONITORING

**Run Daily:** Real-time alert checker
```
every 15 minutes:
  check last 50 trades for win rate
  check last 100 trades for Sharpe
  if WR < 45% → RED HALT
  if WR < 48% → YELLOW review
```

**Run Weekly:** Full profitability review
```
every Monday 9 AM:
  run full validator on last 7 days
  compare vs Phase 2 baseline
  adjust signal weights if needed
```

**Run Monthly:** Strategic audit
```
every 1st of month:
  analyze full 30-day period
  check for regime changes
  update Phase 3 parameters
```

---

## 16. FILE LOCATIONS

```
PROFITABILITY_VALIDATION_FRAMEWORK.md        ← Full docs
PROFITABILITY_VALIDATOR_CODE_NODE.js         ← Copy to n8n
N8N_PROFITABILITY_VALIDATOR_WORKFLOW.json    ← Import workflow
PROFITABILITY_VALIDATOR_SETUP_GUIDE.md       ← Step-by-step
VALIDATOR_SUMMARY.md                         ← This summary
VALIDATOR_QUICK_REFERENCE.md                 ← This card
```

---

## 17. COPY-PASTE N8N SETUP

```
1. Create Code node
2. Paste: PROFITABILITY_VALIDATOR_CODE_NODE.js
3. Connect input: Paper trade array
4. Connect output to Decision Branch
5. Test with sample data
6. Deploy
```

---

## 18. ENVIRONMENT VARIABLES

```bash
export TELEGRAM_BOT_TOKEN="123456789:ABCDEFGHIJKLMNOPQRSTuvwxyz"
export TELEGRAM_CHAT_ID="-987654321"
export SLACK_BOT_TOKEN="xoxb-your-token"
export GOOGLE_SHEETS_ID="1your-spreadsheet-id"
```

---

## 19. METRIC INTERPRETATION

| Metric | <Threshold | =Threshold | >Threshold |
|--------|------------|------------|------------|
| Win Rate | ❌ Unprofitable | ⚠️ Borderline | ✅ Profitable |
| Expectancy | ❌ Low edge | ⚠️ Marginal | ✅ Strong edge |
| Sharpe | ❌ Poor risk-adj | ⚠️ Acceptable | ✅ Excellent |
| Deflated Sharpe | ❌ Overfitted | ⚠️ At risk | ✅ Robust |
| Drawdown | ❌ Risky | ⚠️ High | ✅ Controlled |

---

## 20. NEXT STEPS

- [ ] Copy code node to n8n
- [ ] Test with sample data
- [ ] Configure alerts (Telegram/Slack)
- [ ] Deploy workflow
- [ ] Run validator daily
- [ ] Wait for GO-LIVE decision
- [ ] Transition to Phase 3
- [ ] Monitor with yellow/red alerts

---

**Print this card for your trading desk.**  
**Update weekly with new thresholds if needed.**  
**Questions? See PROFITABILITY_VALIDATION_FRAMEWORK.md**
