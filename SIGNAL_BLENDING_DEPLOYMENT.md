# SIGNAL BLENDING ENGINE — DEPLOYMENT & MONITORING

## Pre-Deployment Checklist

### Code Review Phase
- [ ] Review `signal-blending-engine.js` for logic errors
- [ ] Verify all 38 tests in `signal-blending-tests.js` pass
- [ ] Compare IC values in code vs. `ic-calibration-reference.json`
- [ ] Validate weight normalization (all sum to 1.0)
- [ ] Security review: No external dependencies, no file I/O
- [ ] Performance profiling: Function calls < 5ms each

### Configuration Phase
- [ ] Load `ic-calibration-reference.json` into n8n environment variables
- [ ] Configure regime detection upstream in workflow
- [ ] Set up regime-to-input mapping (RSI, ADX, ATR calculations ready)
- [ ] Verify three signal sources connected (Strategy, Claude, Groq)
- [ ] Test input mapping with mock data
- [ ] Enable output logging for all trades

### Staging Deployment
- [ ] Deploy to n8n staging environment
- [ ] Run 50-signal backtest on 1-week historical data
- [ ] Validate output structure matches specification
- [ ] Check threshold behavior (trending 55%, ranging 62%, volatile 70%)
- [ ] Verify Wilson CI calculation accuracy
- [ ] Monitor latency (Code node execution time)

### Production Readiness
- [ ] Backup current trading logic (if replacing)
- [ ] Schedule maintenance window (low-volatility hours)
- [ ] Prepare rollback procedure
- [ ] Brief operations team on new logic
- [ ] Enable audit trail for all decisions
- [ ] Set up alerting for anomalies

---

## n8n Workflow Integration

### Input Nodes (Required)

1. **Strategy Scoring Node**
   - Outputs: `strategyScore` (0-1)
   - Type: Any upstream workflow node
   - Connection: Direct to Blending Code node

2. **Claude AI Scoring Node**
   - Outputs: `claudeScore` (0-1)
   - Type: Claude API or n8n AI node
   - Connection: Direct to Blending Code node

3. **Groq Fallback Scoring Node**
   - Outputs: `groqScore` (0-1)
   - Type: Groq API or n8n AI node
   - Connection: Direct to Blending Code node

4. **Regime Detection Node**
   - Outputs: `regime` (string: trending/ranging/volatile)
   - Type: Custom Code node with indicator calculations
   - Prerequisite logic:
     ```javascript
     // RSI-based regime detection
     const rsi = calculate_rsi(closes, 14);
     const macd = calculate_macd(closes);
     const adx = calculate_adx(closes, 14);
     const atr = calculate_atr(high, low, close, 14);
     const atr_sma = calculate_sma(atr, 20);
     
     let regime = 'trending';
     
     if (adx < 25 && rsi > 40 && rsi < 60) {
       regime = 'ranging';
     } else if (atr > atr_sma * 2.0) {
       regime = 'volatile';
     }
     
     return { regime };
     ```

### Blending Code Node Configuration

**Node Type:** Code  
**Language:** JavaScript  
**Timeout:** 5000ms  
**Memory:** Minimal (< 10MB)

**Input Mapping:**
```json
{
  "strategyScore": "{{ $node['Strategy Scoring'].json.score }}",
  "claudeScore": "{{ $node['Claude Scoring'].json.confidence }}",
  "groqScore": "{{ $node['Groq Fallback'].json.confidence }}",
  "regime": "{{ $node['Regime Detection'].json.regime }}",
  "sampleCount": "{{ $node['Historical Data'].json.totalTrades }}",
  "successCount": "{{ $node['Historical Data'].json.winningTrades }}"
}
```

**Code Node Content:**  
Copy entire contents of `signal-blending-engine.js`

**Output Handling:**
```javascript
// After engine execution, route based on decision
if (items[0].json.shouldTrade) {
  // Send to Trading Execution Node
  return items;
} else {
  // Log for monitoring, skip execution
  return [{
    json: {
      signal: items[0].json,
      action: 'SKIP',
      reason: items[0].json.signalQuality === 'low' ? 'Low quality' : 'Below threshold'
    }
  }];
}
```

### Output Nodes

1. **Trading Execution** (if shouldTrade = true)
   - Input: Full engine output
   - Actions: Execute trade with position sizing based on signalQuality
   - Position sizes:
     - High quality: 100% of normal size
     - Medium quality: 75% of normal size
     - Low quality: 0% (skip)

2. **Audit Logging** (All signals)
   - Store all engine outputs in database
   - Track regime accuracy over time
   - Monitor IC drift quarterly

3. **Alerting** (Anomalies)
   - Alert if shouldTrade != expected (e.g., >60% of signals)
   - Alert if regime changes > 3x per hour
   - Alert if IC values drift > 0.10

---

## Monitoring Dashboard Queries

### Real-Time Signal Health

```sql
-- Daily signal distribution
SELECT
  DATE(signal_time) as date,
  regime,
  COUNT(*) as signals,
  ROUND(100.0 * SUM(IF(should_trade, 1, 0)) / COUNT(*), 1) as pct_buy,
  ROUND(AVG(blended_confidence), 3) as avg_confidence,
  ROUND(AVG(IF(should_trade, blended_confidence, NULL)), 3) as avg_trade_confidence
FROM signals
WHERE signal_time >= NOW() - INTERVAL 7 DAY
GROUP BY DATE(signal_time), regime
ORDER BY date DESC, regime;
```

**Expected Results (baseline):**
- Trending: 60-70% buy, confidence 65-75%
- Ranging: 40-50% buy, confidence 60-68%
- Volatile: 20-30% buy, confidence 70-80%

### IC Drift Detection

```sql
-- Monthly IC tracking
SELECT
  DATE_TRUNC('month', signal_time) as month,
  regime,
  -- Correlation between strategy score and returns
  CORR(strategy_score, return_pct) as ic_strategy,
  CORR(claude_score, return_pct) as ic_claude,
  CORR(groq_score, return_pct) as ic_groq,
  -- Win rate validation
  SUM(IF(realized_pnl > 0, 1, 0)) / COUNT(*) as win_rate,
  COUNT(*) as sample_size
FROM signals
WHERE signal_time >= NOW() - INTERVAL 12 MONTH
GROUP BY DATE_TRUNC('month', signal_time), regime
ORDER BY month DESC;
```

**Action Triggers:**
- IC drift > ±0.10: Schedule immediate recalibration
- Win rate < 48% (ranging) or < 52% (volatile): Investigate regime detection
- Sample size < 30 (any regime): Flag as unreliable month

### Regime Accuracy

```sql
-- Validate regime detection
SELECT
  true_regime,
  detected_regime,
  COUNT(*) as count,
  ROUND(100.0 * SUM(IF(true_regime = detected_regime, 1, 0)) / COUNT(*), 1) as accuracy_pct
FROM (
  SELECT
    signal_regime as detected_regime,
    CASE
      WHEN rsi > 50 AND price_above_ma THEN 'trending'
      WHEN rsi BETWEEN 40 AND 60 AND NOT price_above_ma THEN 'ranging'
      WHEN atr > atr_sma * 2.0 THEN 'volatile'
      ELSE 'unknown'
    END as true_regime
  FROM signals
) grouped
WHERE true_regime != 'unknown'
GROUP BY true_regime, detected_regime
ORDER BY accuracy_pct DESC;
```

**Target:** > 75% regime detection accuracy

---

## Performance Baseline

### Expected Metrics

| Metric | Trending | Ranging | Volatile |
|--------|----------|---------|----------|
| Signal Quality (high) | 40-50% | 10-20% | 5-10% |
| Average Win Rate | 58-62% | 52-56% | 48-54% |
| Profit Factor | 1.8-2.2 | 1.4-1.8 | 1.0-1.4 |
| Avg Trade Bars | 4-8 | 6-12 | 2-4 |
| Max Drawdown | 8-12% | 12-18% | 20-30% |
| Sharpe Ratio | 1.6-2.0 | 1.2-1.6 | 0.6-1.0 |

### N8N Code Node Performance

| Operation | Latency | Memory |
|-----------|---------|--------|
| Weight calculation | < 1ms | < 1MB |
| Signal blending | < 1ms | < 1MB |
| Regime adjustment | < 0.5ms | < 0.5MB |
| Wilson CI | < 2ms | < 2MB |
| Total execution | < 5ms | < 5MB |

---

## Weekly Monitoring Checklist

**Every Monday morning:**

```python
# Weekly health check script
import pandas as pd
from datetime import datetime, timedelta

def weekly_health_check():
    # 1. Signal volume check
    last_week = get_signals(days=7)
    trending = last_week[last_week['regime'] == 'trending']
    ranging = last_week[last_week['regime'] == 'ranging']
    volatile = last_week[last_week['regime'] == 'volatile']
    
    assert len(trending) > 20, f"Low trending signals: {len(trending)}"
    assert len(ranging) > 10, f"Low ranging signals: {len(ranging)}"
    
    # 2. Win rate by regime
    for regime in ['trending', 'ranging', 'volatile']:
        data = last_week[last_week['regime'] == regime]
        win_rate = data['pnl'].apply(lambda x: 1 if x > 0 else 0).mean()
        min_wr = 0.48 if regime in ['ranging', 'volatile'] else 0.52
        assert win_rate >= min_wr, f"{regime} win rate {win_rate} below {min_wr}"
    
    # 3. Confidence distribution
    for regime in ['trending', 'ranging', 'volatile']:
        data = last_week[last_week['regime'] == regime]
        avg_conf = data['blended_confidence'].mean()
        assert 0.55 < avg_conf < 0.85, f"{regime} avg confidence out of range"
    
    # 4. Regime transition frequency
    regime_changes = (last_week['regime'].diff() != 0).sum()
    assert regime_changes < 10, f"Too many regime changes: {regime_changes}"
    
    print("✓ All weekly checks passed")
    return {
        'timestamp': datetime.now(),
        'signals_processed': len(last_week),
        'by_regime': {
            'trending': len(trending),
            'ranging': len(ranging),
            'volatile': len(volatile)
        }
    }
```

---

## Quarterly Recalibration Schedule

### Q1 (Jan-Mar): Due March 31
- Backtest entire Q4 data against current model
- Identify regime detection issues
- Update IC values based on historical correlation
- Test on forward-looking Q1 data (holdout set)
- Deploy new calibration April 1

### Q2 (Apr-Jun): Due June 30
- Review trending regime performance (strongest season)
- Validate Q1 deployment impact
- Refine regimeWeights based on observed drawdowns
- Update thresholds for Q2 volatility profile

### Q3 (Jul-Sep): Due September 30
- Analyze summer volatility regime
- Check for seasonal patterns in IC values
- Update volatile regime parameters if needed
- Prepare for Q4 earnings season volatility spike

### Q4 (Oct-Dec): Due December 31
- Full year performance review
- Rebalance all IC values with 12-month data
- Plan for next year's market regime expectations
- Generate annual performance report

---

## Emergency Procedures

### Scenario: Engine Outputting Invalid Signals (e.g., always BUY or never BUY)

**Detection:**
- Alert: > 80% buy signals 3 days running
- Alert: < 10% buy signals 3 days running

**Response:**
1. Immediately stop live trading (n8n pause)
2. Revert to previous working calibration
3. Check input sources:
   - Are strategyScore, claudeScore, groqScore feeding correctly?
   - Is regime detection stuck on single value?
4. Restart with diagnostic code node:
   ```javascript
   return [{
     json: {
       input_check: {
         strategy_score: $node['Strategy'].json,
         claude_score: $node['Claude'].json,
         groq_score: $node['Groq'].json,
         regime: $node['Regime'].json,
         timestamp: new Date()
       }
     }
   }];
   ```
5. After diagnosis, resume with fix

### Scenario: Confidence Threshold Behavior Changed

**Detection:**
- Historical: 65% of signals above threshold
- Current: < 40% or > 85% of signals above threshold

**Response:**
1. Check if market regime shifted (correlate with market volatility)
2. Verify input sources haven't degraded
3. If normal market conditions: May require IC recalibration (early update)
4. If market anomaly: Increase threshold temporarily to 5-10% higher

### Scenario: Wilson CI Indicating Low Confidence (wide bounds)

**Detection:**
- Wilson CI margin > 15% (e.g., 45-75% win rate at 95% confidence)
- Sample size < 50 for any regime

**Response:**
1. Don't trade that regime until sample size > 100
2. Or lower position size by 50% until CI tightens
3. Wait 2-3 weeks for more data
4. Recompute Wilson CI when margin < 10%

---

## Rollback Procedure

If engine causes severe performance degradation:

1. **Immediate:** n8n pause workflow
2. **Restore:** Revert to previous `ic-calibration-reference.json` version
3. **Verify:** Run 10-signal diagnostic batch
4. **Resume:** Restore n8n workflow with old calibration
5. **Post-mortem:** Document what went wrong
6. **Fix:** Address root cause before re-deploying

**Rollback Code** (git):
```bash
git checkout HEAD~1 ic-calibration-reference.json
git checkout HEAD~1 signal-blending-engine.js
# Restart n8n Code node
```

---

## Documentation Files

- `signal-blending-engine.js` — Main engine (production code)
- `SIGNAL_BLENDING_GUIDE.md` — Full technical guide
- `ic-calibration-reference.json` — IC values, thresholds, regime definitions
- `signal-blending-tests.js` — 38 comprehensive tests
- `SIGNAL_BLENDING_DEPLOYMENT.md` — This file

---

## Contact & Escalation

- **Technical Issues:** Review SIGNAL_BLENDING_GUIDE.md Section 8 (Troubleshooting)
- **Performance Degradation:** Check Weekly Monitoring Checklist
- **IC Recalibration Questions:** See quarterly procedures (Section 5)
- **Deployment Support:** Follow Pre-Deployment Checklist before going live

---

**Deployment Target Date:** 2026-05-20  
**First Monitoring Review:** 2026-05-27  
**Q1 Recalibration Due:** 2026-03-31 (next year)
