# SIGNAL BLENDING FORMULA — PRODUCTION GUIDE

## Overview

The Signal Blending Engine implements López de Prado weighted ensemble methodology to combine three independent signal sources with regime-aware confidence thresholds. This guide covers setup, calibration, testing, and quarterly maintenance.

---

## 1. N8N CODE NODE SETUP

### Installation in N8N

1. **Create Code Node** in your n8n workflow
2. **Copy contents** of `signal-blending-engine.js` into the node
3. **Configure input mapping:**
   - `strategyScore`: Rule-based signal confidence (0-1)
   - `claudeScore`: Claude AI confidence (0-1)
   - `groqScore`: Groq fallback confidence (0-1)
   - `regime`: Market regime ("trending", "ranging", "volatile")
   - `sampleCount`: (Optional) Historical samples for Wilson CI
   - `successCount`: (Optional) Successful trades for Wilson CI

### Example Input Configuration

```json
{
  "strategyScore": 0.68,
  "claudeScore": 0.75,
  "groqScore": 0.72,
  "regime": "trending",
  "sampleCount": 250,
  "successCount": 145
}
```

### Expected Output

```json
{
  "blendedConfidence": 0.7183,
  "regimeAdjustedConfidence": 0.7183,
  "shouldTrade": true,
  "thresholdUsed": 0.55,
  "regimeUsed": "trending",
  "regimeWeight": 1.0,
  "regimeAdjustment": 0.0,
  "weights": {
    "strategy": 0.2949,
    "claude": 0.3399,
    "groq": 0.3652
  },
  "inputScores": {
    "strategy": 0.68,
    "claude": 0.75,
    "groq": 0.72
  },
  "signalQuality": "high",
  "wilsonCI": {
    "center": 0.58,
    "lower": 0.5155,
    "upper": 0.6425,
    "margin": 0.0635,
    "sampleSize": 250,
    "successRate": 0.58
  },
  "icValues": {
    "strategy": 0.45,
    "claude": 0.52,
    "groq": 0.48
  },
  "calculatedAt": "2026-05-15T14:32:10.123Z"
}
```

---

## 2. IC CALIBRATION TABLE

### Information Coefficient (IC) Values by Regime

Information Coefficient measures the correlation between a signal and subsequent returns. Higher IC indicates stronger predictive power.

#### **TRENDING REGIME** (Clear directional bias)
- **Use when:** Price making higher highs/lows, RSI > 50 or < 50 consistently
- **Strategy IC: 0.45** — Rule-based momentum excels
- **Claude IC: 0.52** — Pattern recognition strongest
- **Groq IC: 0.48** — Solid fallback option
- **Threshold: 55%** — Lower barrier (high signal quality)
- **Regime Weight: 1.0** — No penalty applied

```
Weights (normalized):
  Strategy: 45 / (45+52+48) = 0.294
  Claude:   52 / 145 = 0.359
  Groq:     48 / 145 = 0.331
```

#### **RANGING REGIME** (Mean reversion, no clear trend)
- **Use when:** Price oscillating between support/resistance, Bollinger Bands squeezing
- **Strategy IC: 0.32** — Rule-based struggles
- **Claude IC: 0.48** — Adaptive mean-reversion patterns
- **Groq IC: 0.45** — Competitive in ranging
- **Threshold: 62%** — Higher barrier (lower signal quality)
- **Regime Weight: 0.85** — Apply 15% confidence penalty

```
Weights (normalized):
  Strategy: 32 / (32+48+45) = 0.226
  Claude:   48 / 125 = 0.384
  Groq:     45 / 125 = 0.360
```

#### **VOLATILE REGIME** (High noise, low predictability)
- **Use when:** ATR spike, VIX > 25, intraday volatility extreme
- **Strategy IC: 0.18** — Rule-based breaks down
- **Claude IC: 0.38** — Struggles with noise
- **Groq IC: 0.35** — Also degraded
- **Threshold: 70%** — Very high barrier (only strong signals)
- **Regime Weight: 0.70** — Apply 30% confidence penalty

```
Weights (normalized):
  Strategy: 18 / (18+38+35) = 0.186
  Claude:   38 / 91 = 0.418
  Groq:     35 / 91 = 0.385
```

### Updating IC Values Quarterly

IC values are **updated quarterly** based on historical backtesting. See Section 5 for detailed procedures.

---

## 3. CONFIDENCE THRESHOLDS (Regime-Dependent)

Trading decisions use **regime-dependent thresholds** to account for signal degradation in adverse conditions.

### Threshold Table

| Regime    | Base Threshold | Signal Quality at Threshold | Typical Trade Frequency |
|-----------|----------------|---------------------------|------------------------|
| Trending  | 55%            | Medium to High             | 60-70% of signals      |
| Ranging   | 62%            | Medium (reduced)           | 40-50% of signals      |
| Volatile  | 70%            | High only (filtered)       | 20-30% of signals      |

### Signal Quality Classification

**HIGH** (confidence - threshold >= +10%)
- Strong convection across all three models
- Trade with full position size
- Confidence in the 65-85% range (trending/ranging) or 80%+ (volatile)

**MEDIUM** (-5% < confidence - threshold < +10%)
- Moderate signal conviction
- Trade with 70-80% of normal position size
- Boundary cases requiring caution

**LOW** (confidence - threshold <= -5%)
- Below threshold; do not trade
- Keep for logging (may indicate reversal setup)

### Example Threshold Application

```
Trending Regime, Blended Confidence = 72%
  - Threshold = 55%
  - Difference = +17%
  - Signal Quality = HIGH
  - Action = FULL POSITION

Ranging Regime, Blended Confidence = 64%
  - Threshold = 62%
  - Difference = +2%
  - Signal Quality = MEDIUM
  - Action = 75% POSITION

Volatile Regime, Blended Confidence = 68%
  - Threshold = 70%
  - Difference = -2%
  - Signal Quality = LOW
  - Action = DO NOT TRADE
```

---

## 4. WILSON CONFIDENCE INTERVAL (Statistical Validation)

### Purpose

The Wilson Score Interval provides a 95% confidence bound around your historical trade success rate. This validates whether the blended signal's theoretical win rate is statistically sound.

### Formula

```
p = successes / trials
z = 1.96 (for 95% confidence)

center = (p + z²/(2n)) / (1 + z²/n)
margin = z * √[(p(1-p)/n) + (z²/(4n²))] / (1 + z²/n)

CI_lower = center - margin
CI_upper = center + margin
```

### Interpretation

**Use case:** You've executed 250 trades with 145 wins (58% success rate)

```json
{
  "sampleSize": 250,
  "successRate": 0.58,
  "center": 0.5800,
  "lower": 0.5155,  // 95% confidence minimum
  "upper": 0.6425,  // 95% confidence maximum
  "margin": 0.0635  // ±6.35 percentage points
}
```

**Interpretation:**
- Your true win rate is **95% likely** to be between **51.55% and 64.25%**
- The 4.35% difference from center to upper bound is your upside uncertainty
- If threshold is 55%, you're well-justified (center 58% >> 55%)

### Sample Size Recommendations

| Sample Size | Reliability | Use Case |
|------------|------------|----------|
| < 30      | Poor       | Avoid for production (high margin) |
| 30-50     | Fair       | Testing phase; high variance |
| 50-100    | Good       | Initial production; acceptable margin |
| 100-250   | Very Good  | Standard production monitoring |
| 250+      | Excellent  | Quarterly calibration/recalibration |

---

## 5. QUARTERLY RECALIBRATION (IC Update Process)

### Overview

Every **Q1, Q2, Q3, Q4**, recalculate Information Coefficients for each regime based on:
1. **Live trading data** (executed signals vs. actual returns)
2. **Backtesting** (forward-testing new IC estimates)
3. **Regime classification accuracy** (did your regime detector work?)

### Step-by-Step Recalibration Process

#### **Phase 1: Data Collection (Week 1 of quarter end)**

Gather:
- All signals executed in the past 3 months
- Regime classification for each signal
- Realized P&L for each trade
- Returns over 1-hour, 4-hour, and 1-day windows

Query from your trading database:

```sql
SELECT
  signal_timestamp,
  regime_classified,
  strategy_score,
  claude_score,
  groq_score,
  entry_price,
  exit_price,
  realized_pnl,
  returned_pct,
  win (1 if returned_pnl > 0 else 0)
FROM signals
WHERE signal_timestamp >= DATE_SUB(NOW(), INTERVAL 3 MONTH)
ORDER BY regime_classified, signal_timestamp;
```

#### **Phase 2: IC Recalculation (Week 2)**

For each regime, compute Pearson correlation between signal strength and returns:

```python
# Pseudocode for IC calculation
for regime in ['trending', 'ranging', 'volatile']:
    trades_in_regime = filter(all_trades, lambda t: t.regime == regime)
    
    # Strategy IC
    ic_strategy = correlation(
        [t.strategy_score for t in trades_in_regime],
        [t.returned_pct for t in trades_in_regime]
    )
    
    # Claude IC
    ic_claude = correlation(
        [t.claude_score for t in trades_in_regime],
        [t.returned_pct for t in trades_in_regime]
    )
    
    # Groq IC
    ic_groq = correlation(
        [t.groq_score for t in trades_in_regime],
        [t.returned_pct for t in trades_in_regime]
    )
```

#### **Phase 3: Threshold Optimization (Week 2-3)**

For each regime, run **grid search** on threshold values to maximize risk-adjusted returns:

```python
thresholds = [0.50, 0.55, 0.60, 0.65, 0.70, 0.75]
best_sharpe = -np.inf
best_threshold = 0.55

for threshold in thresholds:
    trades = filter(all_trades, lambda t: t.regime == regime and t.blended_conf >= threshold)
    
    if len(trades) > 20:  # Minimum trades for statistic
        sharpe = calculate_sharpe_ratio(trades)
        if sharpe > best_sharpe:
            best_sharpe = sharpe
            best_threshold = threshold
```

#### **Phase 4: Regime Weight Adjustment (Week 3)**

Compare performance in normal vs. adverse regimes:

```python
# Calculate drawdown severity per regime
regime_adjustment = {
    'trending': 1.0,    # Baseline
    'ranging': 0.80 + (sharpe_ranging / sharpe_trending) * 0.15,
    'volatile': 0.70 + (sharpe_volatile / sharpe_trending) * 0.20
}
```

#### **Phase 5: Validation & Deployment (Week 4)**

1. **Backtest** new IC values on 6 months of held-out test data
2. **Compare** Sharpe/Sortino ratios: new vs. old calibration
3. **Confidence check:** Ensure IC changes < ±0.10 (red flag if larger)
4. **Deploy** if improvement > 5% in Sharpe ratio

### Example: Q1 2026 Recalibration

**Before (Current Values):**
```json
{
  "trending": {
    "strategy": 0.45,
    "claude": 0.52,
    "groq": 0.48,
    "threshold": 0.55,
    "regimeWeight": 1.0
  },
  "ranging": {
    "strategy": 0.32,
    "claude": 0.48,
    "groq": 0.45,
    "threshold": 0.62,
    "regimeWeight": 0.85
  },
  "volatile": {
    "strategy": 0.18,
    "claude": 0.38,
    "groq": 0.35,
    "threshold": 0.70,
    "regimeWeight": 0.70
  }
}
```

**After Q1 Backtest (Example Results):**
```json
{
  "trending": {
    "strategy": 0.48,      // +3% improvement
    "claude": 0.54,        // +2% improvement
    "groq": 0.49,          // +1% improvement
    "threshold": 0.54,     // Lowered slightly
    "regimeWeight": 1.0
  },
  "ranging": {
    "strategy": 0.30,      // -2% (more conservative)
    "claude": 0.51,        // +3% (improved)
    "groq": 0.46,          // +1% improvement
    "threshold": 0.61,     // Lowered slightly
    "regimeWeight": 0.82   // Adjusted for worse performance
  },
  "volatile": {
    "strategy": 0.16,      // -2% (worsening)
    "claude": 0.41,        // +3% (improved)
    "groq": 0.37,          // +2% improvement
    "threshold": 0.72,     // Raised slightly
    "regimeWeight": 0.65   // More aggressive penalty
  }
}
```

**Deployment Notes:**
- Changes within ±3% considered normal drift
- Deploy if cumulative Sharpe improvement > 5%
- Roll out gradually to 10% of signals first

### Update Instructions for n8n

Use this n8n Code node to update IC calibration:

```javascript
const { updateICCalibration } = require('./signal-blending-engine.js');

// Update trending regime
const trendingUpdate = updateICCalibration('trending', {
  strategy: 0.48,
  claude: 0.54,
  groq: 0.49,
  threshold: 0.54
}, 'Q1 2026 Recalibration - Backtest improvement +5.2% Sharpe');

// Update ranging regime
const rangingUpdate = updateICCalibration('ranging', {
  strategy: 0.30,
  claude: 0.51,
  groq: 0.46,
  threshold: 0.61,
  regimeWeight: 0.82
}, 'Q1 2026 Recalibration - Adjusted for worse ranging performance');

// Update volatile regime
const volatileUpdate = updateICCalibration('volatile', {
  strategy: 0.16,
  claude: 0.41,
  groq: 0.37,
  threshold: 0.72,
  regimeWeight: 0.65
}, 'Q1 2026 Recalibration - Increased penalty for volatile regime');

return [{
  json: {
    trending: trendingUpdate,
    ranging: rangingUpdate,
    volatile: volatileUpdate,
    timestamp: new Date().toISOString()
  }
}];
```

---

## 6. TEST DATA & EXAMPLES

### Example 1: Strong Buy Signal (Trending Regime)

**Input:**
```json
{
  "strategyScore": 0.78,
  "claudeScore": 0.82,
  "groqScore": 0.75,
  "regime": "trending"
}
```

**Calculation:**
```
Weights: strategy=0.294, claude=0.359, groq=0.331
Blended = 0.294*0.78 + 0.359*0.82 + 0.331*0.75
        = 0.2293 + 0.2944 + 0.2482
        = 0.7719

Regime adjustment = 0.7719 * 1.0 = 0.7719
Threshold = 0.55
Should trade = 0.7719 >= 0.55 ? TRUE
Signal quality = 0.7719 - 0.55 = 0.2219 >= 0.10 ? HIGH
```

**Output:**
```json
{
  "blendedConfidence": 0.7719,
  "regimeAdjustedConfidence": 0.7719,
  "shouldTrade": true,
  "signalQuality": "high",
  "thresholdUsed": 0.55,
  "regimeUsed": "trending",
  "weights": {
    "strategy": 0.2940,
    "claude": 0.3586,
    "groq": 0.3474
  }
}
```

**Action:** FULL POSITION — Highest conviction signal

---

### Example 2: Filtered Signal (Ranging Regime)

**Input:**
```json
{
  "strategyScore": 0.58,
  "claudeScore": 0.64,
  "groqScore": 0.61,
  "regime": "ranging"
}
```

**Calculation:**
```
Weights: strategy=0.226, claude=0.384, groq=0.360
Blended = 0.226*0.58 + 0.384*0.64 + 0.360*0.61
        = 0.1311 + 0.2458 + 0.2196
        = 0.5965

Regime adjustment = 0.5965 * 0.85 = 0.5070
Threshold = 0.62
Should trade = 0.5070 >= 0.62 ? FALSE
Signal quality = N/A (below threshold)
```

**Output:**
```json
{
  "blendedConfidence": 0.5965,
  "regimeAdjustedConfidence": 0.5070,
  "shouldTrade": false,
  "signalQuality": "low",
  "thresholdUsed": 0.62,
  "regimeUsed": "ranging",
  "regimeAdjustment": 0.0895
}
```

**Action:** DO NOT TRADE — Regime penalty eliminates signal

---

### Example 3: Boundary Case (Volatile Regime)

**Input:**
```json
{
  "strategyScore": 0.55,
  "claudeScore": 0.72,
  "groqScore": 0.68,
  "regime": "volatile",
  "sampleCount": 180,
  "successCount": 108
}
```

**Calculation:**
```
Weights: strategy=0.186, claude=0.418, groq=0.385
Blended = 0.186*0.55 + 0.418*0.72 + 0.385*0.68
        = 0.1023 + 0.3010 + 0.2618
        = 0.6651

Regime adjustment = 0.6651 * 0.70 = 0.4656
Threshold = 0.70
Should trade = 0.4656 >= 0.70 ? FALSE
Signal quality = 0.4656 - 0.70 = -0.2344 <= -0.05 ? LOW

Wilson CI (successes=108, trials=180):
  p = 108/180 = 0.60
  center = (0.60 + 3.8416/360) / (1 + 3.8416/180)
         = 0.6107 / 1.0214
         = 0.5977
  margin ≈ 0.0734
  lower = 0.5243, upper = 0.6711
```

**Output:**
```json
{
  "blendedConfidence": 0.6651,
  "regimeAdjustedConfidence": 0.4656,
  "shouldTrade": false,
  "signalQuality": "low",
  "thresholdUsed": 0.70,
  "regimeUsed": "volatile",
  "regimeAdjustment": 0.1995,
  "wilsonCI": {
    "center": 0.5977,
    "lower": 0.5243,
    "upper": 0.6711,
    "margin": 0.0734,
    "sampleSize": 180,
    "successRate": 0.60
  }
}
```

**Action:** DO NOT TRADE — High regime penalty overrides CI validity. But note: historical 60% win rate is statistically solid (95% CI: 52-67%), suggesting potential for regime detection improvement.

---

### Example 4: Batch Processing

**Input:**
```json
[
  {
    "strategyScore": 0.72,
    "claudeScore": 0.78,
    "groqScore": 0.75,
    "regime": "trending"
  },
  {
    "strategyScore": 0.48,
    "claudeScore": 0.55,
    "groqScore": 0.52,
    "regime": "volatile"
  },
  {
    "strategyScore": 0.61,
    "claudeScore": 0.66,
    "groqScore": 0.64,
    "regime": "ranging"
  }
]
```

**Output:**
```json
{
  "processed": 3,
  "successful": 3,
  "failed": 0,
  "averageConfidence": 0.5821,
  "buySignalCount": 1,
  "results": [
    {
      "index": 0,
      "success": true,
      "result": {
        "blendedConfidence": 0.7509,
        "regimeAdjustedConfidence": 0.7509,
        "shouldTrade": true,
        "signalQuality": "high"
      }
    },
    {
      "index": 1,
      "success": true,
      "result": {
        "blendedConfidence": 0.5185,
        "regimeAdjustedConfidence": 0.3630,
        "shouldTrade": false,
        "signalQuality": "low"
      }
    },
    {
      "index": 2,
      "success": true,
      "result": {
        "blendedConfidence": 0.6303,
        "regimeAdjustedConfidence": 0.5357,
        "shouldTrade": false,
        "signalQuality": "low"
      }
    }
  ]
}
```

---

## 7. MONITORING & MAINTENANCE

### Key Metrics to Track

1. **IC Drift:** Monthly correlation changes > ±5% warrant investigation
2. **Threshold Hit Rate:** Expected ~40-50% of signals above threshold
3. **Win Rate Variance:** Track via Wilson CI; flag if exceeds ±10% drift
4. **Regime Accuracy:** % of signals correctly classified (goal: >75%)
5. **Signal Distribution:** Should be roughly 30% high, 40% medium, 30% low

### Monthly Health Check

Run this diagnostic monthly:

```sql
SELECT
  DATE_FORMAT(signal_date, '%Y-%m') AS month,
  regime_classified,
  AVG(blended_confidence) AS avg_confidence,
  COUNT(*) AS signal_count,
  SUM(IF(should_trade = 1, 1, 0)) AS buy_count,
  SUM(IF(realized_pnl > 0, 1, 0)) AS win_count,
  SUM(IF(realized_pnl > 0, 1, 0)) / COUNT(*) AS win_rate
FROM signals
GROUP BY month, regime_classified
ORDER BY month DESC, regime_classified;
```

**Expected Results (baseline):**
- Trending: 60-70% buy signals, 55-65% win rate
- Ranging: 40-50% buy signals, 50-58% win rate
- Volatile: 20-30% buy signals, 45-55% win rate

---

## 8. TROUBLESHOOTING

### Issue: Blended confidence too low (constant DO NOT TRADE)

**Diagnosis:**
1. Check regime detection — is it correctly identifying regimes?
2. Verify component scores aren't clipped at 0-1 boundaries
3. Review IC values — may need recalibration if market regime changed

**Solution:**
- Temporarily lower thresholds by 5% for testing
- Recalibrate IC values if > 2 weeks since last update
- Validate regime detector against price structure

### Issue: High false positive rate (many DO NOT TRADE signals reverse)

**Diagnosis:**
- Regime weight penalties too aggressive
- Component models may be correlated (reducing ensemble benefit)
- Threshold detection lag relative to actual regime change

**Solution:**
- Reduce regimeWeight penalties by 0.05-0.10
- Add regime change detector to n8n workflow
- Increase update frequency to weekly

### Issue: Signal quality stuck at "low" despite decent confidence

**Diagnosis:**
- This is by design if you're below threshold + 5%
- Often indicates market transitioning between regimes

**Action:**
- Monitor for regime change signals
- Reduce position size instead of skipping (optional)
- Wait for higher-confidence setups

---

## 9. PRODUCTION DEPLOYMENT CHECKLIST

- [ ] Code node created in n8n with full engine
- [ ] Input mapping verified (all 5 inputs connected)
- [ ] IC calibration table reviewed and current
- [ ] Thresholds match regime detection output
- [ ] Wilson CI calculation enabled for historical tracking
- [ ] Quarterly update procedure documented and scheduled
- [ ] Monthly monitoring queries created
- [ ] Error handling tested (invalid inputs, division by zero)
- [ ] Logging enabled for all trades above threshold
- [ ] Backtest on 6 months data showing improvement
- [ ] Q1 2026 recalibration scheduled for end of March

---

## 10. GLOSSARY

**Information Coefficient (IC):** Pearson correlation between signal strength (0-1) and subsequent returns. Ranges -1 to +1; higher is better. Typical range for tradeable signals: 0.15-0.55.

**Regime:** Market condition classification (trending, ranging, volatile). Determines IC values and thresholds.

**Blended Confidence:** Weighted average of three component signals using López de Prado weighting scheme.

**Regime Weight:** Penalty factor (0.65-1.0) applied to reduce overconfidence in adverse market conditions.

**Threshold:** Minimum blended confidence required to execute a trade. Regime-dependent.

**Signal Quality:** Classification of conviction (high/medium/low) based on distance from threshold.

**Wilson Confidence Interval:** Statistical band around your historical win rate (e.g., 52-66% win rate with 95% confidence). Validates signal robustness.

---

## 11. REFERENCES

- **López de Prado, M.** (2018). *Advances in Financial Machine Learning*. Wiley.
  - Chapter 6: Ensemble methods, Information Coefficient, optimal weights
- **Wilson Score Interval:** Brown, Cai, DasGupta (2001). Statistical Society of America
- **Regime Detection:** Nystrup et al. (2014). Hidden Markov Models for regime identification

---

**Last Updated:** 2026-05-15  
**Next Recalibration:** 2026-06-30 (Q2)
