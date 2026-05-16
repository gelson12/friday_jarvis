# N8N Risk Management System — Production Deployment Guide

## Overview

Complete risk management framework for Execute Trade node with:
- Pre-order validation (7-point check)
- Kelly criterion position sizing (¼-Kelly for safety)
- ATR-based stop/TP calculation
- Circuit breaker logic (daily loss, consecutive loss, drawdown)
- Kraken margin monitoring (>2.0x buffer)
- Full order validation before execution
- Trade logging to vault for learning

**Account Target:** 5000 USDT | **Max Leverage:** 2x | **Kelly Fraction:** 0.25

---

## Integration Points

### N8N Workflow

```
[Signal Generator] 
    ↓ (direction, confidence, kelly%)
[Risk Engine] 
    ↓ (win probability, reward:risk ratio)
[Execute Trade Node] ← Risk Management System
    ├─ Pre-order validation
    ├─ Kelly sizing
    ├─ Stop/TP calculation
    ├─ Margin check
    └─ Order validation
[Kraken API] 
    ↓
[Trade Logger] 
    ↓ (vault: learnings/trades.md)
```

### File Location

Place `n8n-risk-management-system.js` in:
```
/n8n/data/modules/
or
/n8n/custom-nodes/
```

Register in n8n Code Node:
```javascript
const { ExecuteTradeOrchestrator } = require('./n8n-risk-management-system.js');
```

---

## Configuration Parameters

### Risk Parameters

```javascript
const riskConfig = {
  // Signal quality
  confidenceThreshold: 0.55,        // Min 55% confidence to trade
  
  // Daily loss limits
  dailyLossLimit: -0.02,            // -2% of account (100 USDT)
  maxConsecutiveLosses: 3,          // Halt after 3 losses
  
  // Drawdown limits
  maxDrawdown: -0.15,               // -15% max drawdown (750 USDT)
  
  // Leverage & margin
  minMarginLevel: 2.0,              // 2x buffer to liquidation
  maxLeverage: 2.0
};

const kellyConfig = {
  kellyFraction: 0.25,              // 1/4 Kelly (safety)
  minPositionSize: 0.001,           // 0.1% minimum
  maxPositionSize: 0.01             // 1.0% maximum
};

const stopTpConfig = {
  slMultiplier: 2.0,                // Stop loss = entry - (2× ATR)
  tpMultiplier: 1.5                 // TP = entry + reward (1.5:1 R:R)
};
```

---

## Step-by-Step Integration

### 1. Load the Risk Module in n8n Code Node

```javascript
const fs = require('fs');
const path = require('path');

// Load the risk management system
const riskSystemPath = path.join(__dirname, '../modules/n8n-risk-management-system.js');
const { ExecuteTradeOrchestrator } = require(riskSystemPath);

// Initialize with your account config
const orchestrator = new ExecuteTradeOrchestrator({
  accountData: {
    accountValue: 5000,
    krakenAccount: {
      marginLevel: 3.5,
      marginBalance: 5000,
      marginUsed: 1000,
      marginAvailable: 4000
    },
    dailyPnL: -50,
    consecutiveLosses: 1,
    drawdownPercent: -0.08,
    usedLeverage: 1.5,
    existingPositions: [],
    tradesClosedToday: 5,
    maxDailyTrades: 20
  },
  riskConfig: {
    confidenceThreshold: 0.55,
    dailyLossLimit: -0.02,
    maxConsecutiveLosses: 3,
    minMarginLevel: 2.0,
    maxDrawdown: -0.15,
    maxLeverage: 2.0
  },
  kellyConfig: {
    kellyFraction: 0.25,
    minPositionSize: 0.001,
    maxPositionSize: 0.01
  },
  circuitBreakerConfig: {
    dailyLossLimit: -0.02,
    maxConsecutiveLosses: 3,
    drawdownLimit: -0.15,
    hourlyDrawdownLimit: -0.05
  },
  stopTpConfig: {
    slMultiplier: 2.0,
    tpMultiplier: 1.5
  },
  marginConfig: {
    minMarginLevel: 2.0
  },
  orderValidatorConfig: {
    minOrderSize: 10,
    maxOrderSize: 50000,
    priceDeviation: 0.02
  }
});
```

### 2. Prepare Input Data from Previous Nodes

```javascript
// From Signal Generator node
const signal = {
  direction: 'BUY',        // BUY, SELL, or WAIT
  confidence: 0.72,        // 0-1 range
  pair: 'XBTUSD',
  allowDuplicate: false
};

// From Risk Engine node
const riskEngineData = {
  kelly: 35.5,             // 0-100%
  winProbability: 0.58,    // 0-1 range
  rewardRiskRatio: 1.5,    // Expected reward:risk ratio
  sharpeRatio: 1.2
};

// From Market Data node
const marketData = {
  currentPrice: 67500.00,
  atr: 450.00,             // Average True Range
  recentHigh: 68000.00,
  recentLow: 67200.00
};

// From Account Balance node
const accountData = {
  accountValue: 5000,
  dailyPnL: -50.00,
  consecutiveLosses: 1,
  drawdownPercent: -0.08,
  usedLeverage: 1.5,
  krakenAccount: {
    marginLevel: 3.5,
    marginBalance: 5000,
    marginUsed: 1500,
    marginAvailable: 3500
  },
  existingPositions: [],
  tradesClosedToday: 5
};
```

### 3. Execute the Trade Pipeline

```javascript
const executionPlan = await orchestrator.executeTradeWithRiskManagement(
  signal,
  riskEngineData,
  marketData,
  accountData
);

// Check result
if (executionPlan.result === 'SUCCESS') {
  // Order is ready for Kraken
  const krakenOrder = executionPlan.details.krakenOrder;
  const tradeLog = executionPlan.details.tradeLog;
  
  return {
    status: 'SUCCESS',
    kraken_order: krakenOrder,
    trade_log: tradeLog,
    order_details: executionPlan.details.order,
    validation_summary: {
      kelly_size: executionPlan.details.kellySize.positionSizeUSD,
      risk_reward_ratio: executionPlan.details.stopTp.actualRatio,
      margin_level: executionPlan.details.marginHealth.marginLevel
    }
  };
} else if (executionPlan.result === 'REJECTED') {
  // Trade rejected - log reason
  return {
    status: 'REJECTED',
    reason: executionPlan.details.validation.reason,
    failed_checks: executionPlan.details.validation.checks
  };
} else if (executionPlan.result === 'HALTED') {
  // Circuit breaker triggered
  return {
    status: 'HALTED',
    reason: executionPlan.details.haltStatus.reason,
    actions: executionPlan.details.haltStatus.actions
  };
}
```

---

## Validation Execution Flow

### Pre-Order Checks (In Order)

1. **Kelly > 0%** (CRITICAL)
   - Signal must have positive expectancy
   - Rejects if kelly ≤ 0

2. **Direction ≠ WAIT** (CRITICAL)
   - Must be explicit BUY or SELL
   - WAIT signals are skipped

3. **Confidence ≥ Threshold** (HIGH)
   - Default: 55% minimum
   - Scales position if 55-100%

4. **Daily P&L > -2%** (CRITICAL)
   - Won't trade if daily loss already -100 USDT
   - Prevents revenge trading

5. **Consecutive Losses < 3** (CRITICAL)
   - Halts after 3 consecutive losses
   - Allows recovery break

6. **Margin Level ≥ 2.0x** (CRITICAL)
   - Prevents liquidation (occurs at 1.25x)
   - 2.0x gives 750 USDT buffer at 5000 account

7. **Drawdown > -15%** (HIGH)
   - Won't trade if drawdown worse than -750 USDT
   - Protects against spiral losses

---

## Risk Parameters Explained

### Kelly Criterion (¼ Kelly)

**Formula:** f* = (b × p - q) / b

Where:
- `f*` = Optimal fraction of bankroll
- `b` = Reward-to-risk ratio (e.g., 1.5)
- `p` = Win probability (0-1)
- `q` = Loss probability (1-p)

**Example:**
```
Win probability: 58%
Reward:risk: 1.5:1
Raw Kelly: (1.5 × 0.58 - 0.42) / 1.5 = 23.3%
1/4 Kelly: 23.3% × 0.25 = 5.8%

Position size: 5.8% × 5000 = 290 USDT
Confidence scaling: 290 × (72% / 100%) = 209 USDT ← Final size
```

### Position Sizing

```javascript
// Base position from Kelly
positionUSD = 290

// Scale by confidence (55%-100%)
confidence = 72%
scale = (72% - 55%) / (100% - 55%) = 31%
scaleFactor = 0.5 + (0.31 × 0.5) = 0.655
scaledPosition = 290 × 0.655 = 190 USDT

// Final order quantity
entryPrice = 67500
quantity = 190 / 67500 = 0.002815 BTC
```

### Stop-Loss & Take-Profit

```javascript
// Entry: 67500, ATR: 450

// BUY trade
stopPrice = 67500 - (2 × 450) = 66600
riskAmount = 67500 - 66600 = 900

// Take profit (1.5:1 R:R)
rewardAmount = 900 × 1.5 = 1350
takeProfitPrice = 67500 + 1350 = 68850
```

### Margin Monitoring

```javascript
// Account equity: 5000 USDT
// Current margin level: 3.5x
// Liquidation at: 1.25x
// Required buffer: 2.0x

Buffer = (3.5 - 1.25) / (2.0 - 1.25) × 100 = 300%
Status: SAFE

After opening 1500 USDT position at 1x leverage:
New margin level = 3.5 - (1500 / 5000) = 3.2x
Still safe (> 2.0x)
```

---

## Testing Scenarios

### Scenario 1: Valid Trade (All Checks Pass)

**Input:**
```javascript
signal = { direction: 'BUY', confidence: 0.72, pair: 'XBTUSD' }
riskEngineData = { kelly: 35.5, winProbability: 0.58, rewardRiskRatio: 1.5 }
marketData = { currentPrice: 67500, atr: 450 }
accountData = {
  accountValue: 5000,
  dailyPnL: -50,
  consecutiveLosses: 1,
  drawdownPercent: -0.08,
  krakenAccount: { marginLevel: 3.5 }
}
```

**Expected Output:**
```javascript
{
  status: 'SUCCESS',
  order: {
    pair: 'XBTUSD',
    direction: 'BUY',
    quantity: 0.00282,
    entryPrice: 67500,
    stopPrice: 66600,
    takeProfitPrice: 68850
  },
  kraken_order: {
    pair: 'XBTUSD',
    type: 'buy',
    ordertype: 'limit',
    volume: 0.00282,
    price: 67500,
    stopprice: 66600
  },
  validation: {
    passed: true,
    checks: {
      kelly: { passed: true, value: 35.5 },
      direction: { passed: true, value: 'BUY' },
      confidence: { passed: true, value: 72 },
      dailyLoss: { passed: true, value: -50 },
      consecutiveLosses: { passed: true, value: 1 },
      margin: { passed: true, value: 3.5 },
      drawdown: { passed: true, value: -8 }
    }
  }
}
```

### Scenario 2: Daily Loss Limit Hit

**Input:**
```javascript
accountData = {
  ...
  dailyPnL: -110,  // Exceeded -100 (2% of 5000)
  ...
}
```

**Expected Output:**
```javascript
{
  status: 'REJECTED',
  reason: 'Validation failed: dailyLoss',
  checks: {
    dailyLoss: {
      passed: false,
      value: -110,
      threshold: -100,
      severity: 'critical'
    }
  }
}
```

### Scenario 3: Margin Level Too Low

**Input:**
```javascript
accountData = {
  ...
  krakenAccount: { marginLevel: 1.8 }  // Below 2.0x threshold
  ...
}
```

**Expected Output:**
```javascript
{
  status: 'REJECTED',
  reason: 'Validation failed: margin',
  checks: {
    margin: {
      passed: false,
      value: 1.8,
      threshold: 2.0,
      severity: 'critical'
    }
  }
}
```

### Scenario 4: Circuit Breaker (3 Consecutive Losses)

**Input:**
```javascript
accountData = {
  ...
  consecutiveLosses: 3  // At limit
  ...
}
```

**Expected Output:**
```javascript
{
  status: 'HALTED',
  reason: 'Consecutive loss limit hit: 3 losses',
  actions: ['HALT_ALL_TRADING']
}
```

### Scenario 5: Confidence Too Low

**Input:**
```javascript
signal = { direction: 'BUY', confidence: 0.45 }  // Below 55% threshold
```

**Expected Output:**
```javascript
{
  status: 'REJECTED',
  reason: 'Validation failed: confidence',
  checks: {
    confidence: {
      passed: false,
      value: 45,
      threshold: 55,
      severity: 'high'
    }
  }
}
```

### Scenario 6: Invalid Order Size

**Input:**
```javascript
signal = { direction: 'SELL', confidence: 0.95 }
// High confidence → large position
// But fails order validation check
```

**Expected Output:**
```javascript
{
  status: 'INVALID_ORDER',
  errors: [
    'Order too large: 52000.00 USDT > 50000 USDT'
  ]
}
```

### Scenario 7: Duplicate Position

**Input:**
```javascript
accountData = {
  ...
  existingPositions: [
    { pair: 'XBTUSD', direction: 'BUY', size: 0.001 }
  ]
}
signal = { direction: 'BUY', pair: 'XBTUSD', allowDuplicate: false }
```

**Expected Output:**
```javascript
{
  status: 'DUPLICATE_POSITION',
  duplicateCount: 1,
  warning: '1 existing position(s) in same direction'
}
```

---

## Trade Logging Format

### Entry in Vault (learnings/trades.md)

```markdown
## Trade TRADE-1726342800000-ABC123XYZ
**Time:** 2026-05-15T14:30:00Z
**Pair:** XBTUSD | **Direction:** BUY
**Entry:** 67500.00000000 | **Qty:** 0.002815

**Risk Management:**
- **Stop:** 66600.00000000 | **TP:** 68850.00000000
- **Risk:** 900.00000000 | **Reward:** 1350.00000000
- **R:R:** 1.50:1

**Signal Quality:**
- **Confidence:** 72.00% | **Kelly:** 35.50%

**Account State:**
- **Pre-trade Equity:** 5000.00 USDT
- **Daily P&L:** -50.00 USDT
- **Consecutive Losses:** 1

**Validation:** ✓ PASSED
**Notes:** Confidence-scaled position (190 USDT final)

---
```

### Outcome Entry (Post-Close)

```markdown
## Trade TRADE-1726342800000-ABC123XYZ [CLOSED]
**Exit Type:** TAKE_PROFIT @ 68850.00000000
**Duration:** 45 minutes
**P&L:** +202.50 USDT (+4.05%)
**Risk Multiple:** 2.25R

Status: WIN ✓
---
```

---

## Monitoring & Alerts

### Key Metrics to Track

```javascript
// Daily dashboard
{
  account_value: 5000,
  daily_pnl: -50,
  daily_pnl_percent: -1.0,
  trades_today: 5,
  win_rate: 60,
  avg_kelly_percent: 28.5,
  margin_level: 3.5,
  drawdown_percent: -8.0,
  consecutive_losses: 1,
  time_to_circuit_break: 2  // 2 more consecutive losses
}

// Per-trade metrics
{
  trade_id: 'TRADE-...',
  kelly_size_usd: 290,
  final_position_usd: 190,
  confidence_scaling: 0.655,
  risk_reward_ratio: 1.50,
  win_probability: 58,
  entry_price: 67500,
  stop_loss: 66600,
  take_profit: 68850
}
```

### Alert Thresholds

```javascript
const alerts = {
  // Critical - halt trading
  dailyLossLimitHit: dailyPnL <= -100,
  marginBelowThreshold: marginLevel < 2.0,
  consecutiveLossesMax: consecutiveLosses >= 3,
  drawdownSevere: drawdownPercent <= -0.15,
  
  // Warning - reduce size
  approachingDailyLimit: dailyPnL <= -75,
  lowConfidence: confidence < 0.55,
  highSlippage: orderSlippage > 0.02,
  
  // Info - monitor
  kellyBelowAverage: kelly < 20,
  marginApproaching: marginLevel < 2.5,
  drawdownWorsening: drawdownPercent < previousDrawdown
};
```

---

## Production Checklist

- [ ] Risk module loaded in n8n Code Node
- [ ] All account parameters configured (5000 USDT, 2x leverage)
- [ ] Risk limits set (daily -2%, consecutive 3, margin 2.0x)
- [ ] Kelly fraction applied (1/4 for safety)
- [ ] Stop/TP calculation tested (ATR-based)
- [ ] Margin monitoring enabled (Kraken API)
- [ ] Order validation passing (size, prices, constraints)
- [ ] Trade logging configured (vault path)
- [ ] Circuit breaker thresholds set
- [ ] Alert system integrated (dashboard/Slack)
- [ ] Backtesting completed (100+ trades)
- [ ] Paper trading validated (50+ paper trades)
- [ ] Live trading started (small account)
- [ ] Monitoring dashboard active

---

## Troubleshooting

### Order Rejected: Daily Loss Limit

**Cause:** Daily P&L ≤ -100 USDT
**Fix:** Close losing positions, reset by next trading day

### Order Rejected: Margin Too Low

**Cause:** Margin level < 2.0x
**Fix:** Add collateral or reduce open position size

### Order Rejected: Confidence Below Threshold

**Cause:** Signal confidence < 55%
**Fix:** Wait for stronger signal, adjust threshold if warranted

### Order Rejected: Invalid Stop/TP

**Cause:** Stop price on wrong side of entry
**Fix:** Verify ATR calculation, check price direction

### Circuit Breaker Triggered

**Cause:** 3 consecutive losses or daily/drawdown limit
**Fix:** Halt trading for recovery period, review signal quality

---

## Success Criteria

Target metrics:

```
Zero liquidations         ✓ (margin level always > 2.0x)
Win rate > 55%           ✓ (matched to signal quality)
Avg trade duration       10-60 minutes
Daily max trades         10-20 (avoid overtrading)
Sharpe ratio             1.2+
Max consecutive losses    2-3 before halt
Daily loss limit         -100 USDT (-2%)
Monthly profit target    +500 USDT (+10%)
```

---

## Version History

**v1.0** (2026-05-15)
- Initial production release
- 7-point validation pipeline
- Kelly criterion sizing
- ATR-based stop/TP
- Kraken margin monitoring
- Full order validation
- Trade logging framework

---

**Last Updated:** 2026-05-15
**Status:** Production Ready
**Maintenance:** Monitor alerts daily, review trades weekly
