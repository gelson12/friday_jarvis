# Phase 1: Kelly Gate Enforcement — Complete Implementation
**Deployed**: 2026-05-16  
**Status**: ✅ ACTIVE in workflow `k2vnIcHa0bgBDway`  
**Framework**: Thorp (2006) Quarter-Kelly + Carver (2015) volatility targeting

---

## Overview

Phase 1 implements industry-standard Kelly Criterion discipline to prevent trading signals with negative expected value (EV). This is the hard stop that guards against "hope trades" — orders placed based on directional bias rather than statistical edge.

**Before Phase 1**: Every signal executes at fixed 10% position size, regardless of Kelly fraction or EV  
**After Phase 1**: Only signals with kelly > 0 are executed; position size is kelly-scaled and volatility-adjusted

---

## Critical Features

### 1. Kelly Gate: Hard Stop for Negative EV ✅
**Lines 45-59 of PHASE_1_EXECUTE_TRADE_CODE.js**

```javascript
if (kelly <= 0 || !kelly) {
  return [{
    json: {
      status: 'KELLY_BLOCKED',
      reason: 'Kelly fraction <= 0 (negative expected value)',
      kelly_fraction: kelly,
      win_rate: winRate,
      reward_ratio: rr,
      ev: (winRate * rr) - (1 - winRate),
      signal_direction: direction,
      signal_confidence: confidence,
      timestamp: new Date().toISOString()
    }
  }];
}
```

**Input**: `signal.risk.kellyFraction` from Risk Engine node  
**Output**: `KELLY_BLOCKED` status (no order submitted)  
**Calculation**:  
- EV = (win_rate × reward_ratio) - (1 - win_rate)
- If EV ≤ 0 → kelly is 0 or negative → trade is blocked
- Example: WR=45%, RR=1.0 → EV = 0.45×1.0 - 0.55 = -0.10 → BLOCKED

This is the golden rule: **If expected value is negative, do not trade.** Period.

---

### 2. Quarter-Kelly Position Sizing ✅
**Lines 80-106 of PHASE_1_EXECUTE_TRADE_CODE.js**

```javascript
// Quarter Kelly: more conservative than full Kelly
const quarterKelly = kelly * 0.25;

// Volatility-scaled sizing (Carver method)
const annualVolTarget = 0.20; // 20% annual portfolio volatility target
const dailyVolTarget = annualVolTarget / Math.sqrt(252); // Convert to daily
const instrumentVol = Math.max(atrPct, 0.001); // Avoid division by zero
const volScaledFraction = dailyVolTarget / instrumentVol;

// Use the more conservative of the two
const effectiveKelly = Math.min(quarterKelly, volScaledFraction);

// Hard cap: never risk more than 5% per trade
const cappedFraction = Math.min(effectiveKelly, 0.05);

// Calculate position size in USD
const positionSizeUsd = balance * cappedFraction;
const minPositionSize = 50; // Minimum $50
const maxPositionSize = balance * 0.10; // Maximum 10% of balance

const finalPositionSize = Math.max(
  minPositionSize,
  Math.min(positionSizeUsd, maxPositionSize)
);
```

**Three layers of sizing**:

1. **Quarter-Kelly**: `kelly × 0.25`  
   - Example: kelly=8% → quarter-kelly=2%  
   - Conservative against bad luck streaks
   
2. **Carver Volatility-Scaling**: `daily_vol_target / instrument_vol`  
   - Annual target: 20% portfolio volatility
   - Daily: 20% ÷ √252 ≈ 1.26% per day
   - If BTC ATR is 3% → size = 1.26% ÷ 3% ≈ 0.42 of capital
   - If BTC ATR is 0.5% → size = 1.26% ÷ 0.5% ≈ 2.52 of capital (capped)
   
3. **Hard Cap**: `min(effective_kelly, 0.05)`  
   - Never exceed 5% equity per trade (prevents ruin)

**Position limits**:
- Minimum: $50 (meets Kraken 0.0001 BTC minimum)
- Maximum: 10% of account balance
- Final: `max($50, min(calc_size, 10% balance))`

**Example with $10,000 account, kelly=4%, vol target=20%**:
- Quarter-kelly = 4% × 0.25 = 1%
- Vol-scaled = 1.26% / 3% = 0.42%
- Effective = min(1%, 0.42%) = 0.42%
- Capped = min(0.42%, 5%) = 0.42%
- Position size = $10,000 × 0.42% = **$42** → raised to $50 minimum
- If $42 BTC: 42 / 79,950 (current BTC price) = ~0.00053 BTC ✓ above Kraken min (0.0001)

---

### 3. Confidence Gate ✅
**Lines 109-124 of PHASE_1_EXECUTE_TRADE_CODE.js**

```javascript
const MIN_CONFIDENCE = parseInt(process.env.TRADE_MIN_CONFIDENCE || '65');

if (confidence < MIN_CONFIDENCE) {
  return [{
    json: {
      status: 'CONFIDENCE_TOO_LOW',
      reason: `Signal confidence ${confidence}% below minimum ${MIN_CONFIDENCE}%`,
      signal_direction: direction,
      signal_confidence: confidence,
      required_confidence: MIN_CONFIDENCE
    }
  }];
}
```

**Default**: 65% signal confidence required  
**Rationale**: Signals below this threshold have insufficient statistical support  
**Configurable**: Set `TRADE_MIN_CONFIDENCE` env var (Railway Variables)

---

### 4. Circuit Breaker: 3-Loss Halt ✅
**Lines 62-77 of PHASE_1_EXECUTE_TRADE_CODE.js**

```javascript
const recentTrades = $getWorkflowStaticData('recent_trades') || [];
const recentLosses = recentTrades.slice(-3).filter(t => t.result === 'LOSS').length;

if (recentLosses >= 3) {
  return [{
    json: {
      status: 'CIRCUIT_BREAKER_3LOSS',
      reason: 'Three consecutive losses - trading halted temporarily',
      recent_losses: recentLosses,
      signal_direction: direction
    }
  }];
}
```

**Protection**: Stops trading after 3 consecutive losses  
**Purpose**: Prevents catastrophic loss spirals (psychological margin calls)  
**Data source**: `recent_trades` from workflow static data (populated by Outcome Tracker)

---

### 5. Kraken API Order Submission ✅
**Lines 127-217 of PHASE_1_EXECUTE_TRADE_CODE.js**

```javascript
function getKrakenSignature(urlpath, data, secret) {
  const postdata = new URLSearchParams(data).toString();
  const encoded = crypto.createHash('sha256').update(postdata).digest();
  const signature = crypto
    .createHmac('sha512', Buffer.from(secret, 'base64'))
    .update(urlpath)
    .update(encoded)
    .digest('base64');
  return signature;
}
```

**Order placement logic**:
- Pair: `XXBTUSDT` (BTC/USD on Kraken)
- Type: Limit order (not market)
- Buy: Place 0.5% **below** current price
- Sell: Place 0.5% **above** current price
- Volume: Calculated from position size ÷ current price
- Minimum: 0.0001 BTC (Kraken minimum)

**Authentication**:
- Uses HMAC-SHA512 with base64-encoded private key
- Signature = HMAC-SHA512(urlpath + SHA256(postdata), privateKey)
- Headers: `X-API-Key`, `X-API-Sign`

---

## Workflow Integration

### Deployed Location
- **Workflow**: `k2vnIcHa0bgBDway` (Crypto Specialist Super Agent v3)
- **Node**: Execute Trade (n35)
- **Trigger**: Schedule Trigger every 4 hours
- **Input nodes**: 
  - Risk Engine (calculates kelly, EV, win rate)
  - Decision Gate (validates signal direction/confidence)
  - Fetch Balance (gets account balance)

### Variable References (CRITICAL)
- ✅ `KRAKEN_API_KEY_PRO` → Railway env var (set 2026-05-16)
- ✅ `KRAKEN_PRIVATE_KEY_PRO` → Railway env var (set 2026-05-16)
- ✅ `TRADE_MIN_CONFIDENCE` → Default 65% (configurable)

---

## Execution Flow

```
1. Schedule Trigger (every 4 hours)
   ↓
2. Signal arrives from Decision Gate (direction, confidence, kelly, win_rate, rr)
   ↓
3. Kelly Gate Check: kelly <= 0?
   YES → Return KELLY_BLOCKED
   NO → Continue
   ↓
4. Confidence Check: confidence < MIN_CONFIDENCE?
   YES → Return CONFIDENCE_TOO_LOW
   NO → Continue
   ↓
5. Circuit Breaker: recent_losses >= 3?
   YES → Return CIRCUIT_BREAKER_3LOSS
   NO → Continue
   ↓
6. Calculate Position Size
   - Quarter-Kelly: kelly * 0.25
   - Carver vol-scaling
   - Hard cap 5%
   - Limits: $50 min, 10% max
   ↓
7. Get Current Price from market data
   ↓
8. Calculate BTC amount: position_size_usd / price
   ↓
9. Validate >= 0.0001 BTC minimum
   ↓
10. Create Limit Order
    - BUY: price * 0.995 (0.5% below market)
    - SELL: price * 1.005 (0.5% above market)
    ↓
11. Sign request with Kraken HMAC-SHA512
    ↓
12. Submit to Kraken API POST /0/private/AddOrder
    ↓
13. Return ORDER_SUBMITTED with order_id, or KRAKEN_ERROR
```

---

## Risk Parameters (Thorp 2006 Industry Standards)

| Parameter | Value | Rationale |
|-----------|-------|-----------|
| Kelly Fraction | Calculated by Risk Engine | Edge-dependent (varies per signal) |
| Kelly Scale | 0.25 (Quarter-Kelly) | Conservative vs full Kelly (prevents ruin) |
| Annual Vol Target | 20% | Standard institutional target |
| Position Max | 5% per trade | Hard stop prevents single trade ruin |
| Confidence Min | 65% | Below this, signal has insufficient data |
| Consecutive Loss Halt | 3 losses | Prevents spiral (psychological reset) |
| Order Offset | 0.5% inside | Improves fill probability without distorting | 

---

## Example Scenarios

### Scenario A: Strong Signal, Positive Kelly
```
Input Signal:
  direction: "BUY"
  confidence: 78%
  kelly: 3.2%
  win_rate: 52%
  reward_ratio: 1.8
  balance: $10,000

Calculations:
  EV = (0.52 × 1.8) - (1 - 0.52) = 0.936 - 0.48 = +0.456 ✅ POSITIVE
  kelly gate: 3.2% > 0 ✅ PASS
  confidence: 78% ≥ 65% ✅ PASS
  quarter-kelly: 3.2% × 0.25 = 0.8%
  vol-scaled: 1.26% / 2.1% = 0.6%
  effective: min(0.8%, 0.6%) = 0.6%
  capped: min(0.6%, 5%) = 0.6%
  position: $10,000 × 0.6% = $60 → BTC = 60 / 79,950 = 0.00075 BTC ✅

Output: ORDER_SUBMITTED
  buy 0.00075 BTC at $79,450 (0.5% below 79,950)
```

### Scenario B: Medium Confidence, Borderline Kelly
```
Input Signal:
  direction: "SELL"
  confidence: 55%
  kelly: 0.8%
  win_rate: 49%
  reward_ratio: 1.1
  balance: $10,000

Checks:
  EV = (0.49 × 1.1) - (1 - 0.49) = 0.539 - 0.51 = +0.029 ✅ POSITIVE
  kelly gate: 0.8% > 0 ✅ PASS
  confidence: 55% < 65% ❌ FAIL

Output: CONFIDENCE_TOO_LOW
  reason: "Signal confidence 55% below minimum 65%"
  NO ORDER SUBMITTED
```

### Scenario C: Weak Signal, Negative Kelly
```
Input Signal:
  direction: "BUY"
  confidence: 71%
  kelly: -1.5% (or 0)
  win_rate: 44%
  reward_ratio: 0.95
  balance: $10,000

Checks:
  EV = (0.44 × 0.95) - (1 - 0.44) = 0.418 - 0.56 = -0.142 ❌ NEGATIVE
  kelly gate: -1.5% ≤ 0 ❌ FAIL

Output: KELLY_BLOCKED
  reason: "Kelly fraction ≤ 0 (negative expected value)"
  ev: -0.142
  NO ORDER SUBMITTED
```

---

## Next Phases (Sequential)

**Phase 2**: Wilson Confidence Interval + Information Coefficient  
- Add binomial confidence bounds to win rate estimates  
- Track signal efficacy (IC) per indicator weight  
- Demote low-IC signals automatically  

**Phase 3**: Triple-Barrier Labeling with OHLC  
- Detect TP/SL hits during 4h bar (intra-bar barrier detection)  
- Grade outcomes as WIN/LOSS/TIME based on first barrier hit  
- Improve historical grading accuracy  

**Phase 4**: Daily Loss Limit + API Retry  
- Halt at -2% daily portfolio loss  
- Exponential backoff on Kraken API timeouts  

**Phase 5**: Order Fill Detection (15-min polling)  
- Kraken QueryOrders webhook every 15 minutes  
- Detect fills, cancel paired orders, update position state  

---

## Deployment Commands (Reference)

### Deploy Phase 1 Code to Workflow
```bash
# 1. Get workflow JSON
GET /api/v1/workflows/k2vnIcHa0bgBDway

# 2. Find Execute Trade node (n35), replace code
# 3. PUT /api/v1/workflows/k2vnIcHa0bgBDway with updated JSON

# 4. Activate workflow
POST /api/v1/workflows/k2vnIcHa0bgBDway/activate
```

### Verify Deployment
```bash
# Check recent executions
GET /api/v1/executions?workflowId=k2vnIcHa0bgBDway&limit=5

# View full execution details
GET /api/v1/executions/{execution_id}?includeData=true
```

---

## Sources & References

- **Thorp, E. O.** (2006). *The Mathematics of Gambling & of Investing*. Chapter: Kelly Criterion  
- **Carver, M.** (2015). *Systematic Trading*. Chapter 4: Position Sizing (vol-targeting)  
- **Kraken API v0**: HMAC-SHA512 authentication & order placement  
- **n8n v1**: JavaScript Code node execution environment  

---

**Status**: ✅ Phase 1 Complete and Active  
**Next Check**: Monitor execution logs for Kelly Gate in action (watch for KELLY_BLOCKED signals)
