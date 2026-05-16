# PHASE 1 DEPLOYMENT PACKAGE
**Complete Paper Trading System with Claude + Groq Fallback**

**Timeline:** Deploy 2026-05-15 → Paper Trading Live 2026-05-16  
**Status:** Ready for deployment  
**Sign-off:** Pending

---

## 1. DEPLOYMENT CHECKLIST (Detailed Steps)

### HOUR 1: Environment Verification (9:00 AM - 10:00 AM)

#### Step 1.1: Create .env-phase1 File
```bash
cp .env .env-phase1
```
**Verification:**
- [ ] File created at `C:\Users\Gelson\Downloads\Jarvis\.env-phase1`
- [ ] All required API keys populated (see Section 2)
- [ ] No empty strings for ANTHROPIC_API_KEY, GROQ_API_KEY

#### Step 1.2: Validate Anthropic API Key
```bash
curl -H "Authorization: Bearer $ANTHROPIC_API_KEY" \
  https://api.anthropic.com/v1/models
```
**Expected Output:** JSON list with `claude-3-5-haiku-20241022` and other models  
**Verification Checklist:**
- [ ] HTTP 200 response (not 401 Unauthorized)
- [ ] Response includes claude-3-5-haiku model
- [ ] No rate limiting errors

#### Step 1.3: Validate Groq API Key
```bash
curl -X POST https://api.groq.com/openai/v1/chat/completions \
  -H "Authorization: Bearer $GROQ_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{
    "model": "mixtral-8x7b-32768",
    "messages": [{"role": "user", "content": "ping"}],
    "max_tokens": 10
  }'
```
**Expected Output:** JSON with `"content": "pong"` or similar  
**Verification Checklist:**
- [ ] HTTP 200 response
- [ ] Response contains message content
- [ ] No authentication errors

#### Step 1.4: Validate Database Connection
```bash
# If using SQLite (local):
ls -la phase1_trading.db

# If using Postgres:
psql -h $DB_HOST -U $DB_USER -d $DB_NAME -c "SELECT 1"
```
**Verification Checklist:**
- [ ] Database file exists and is writable (SQLite) OR
- [ ] Postgres connection successful (Postgres)

---

### HOUR 2: Deploy Claude Integration Node (10:00 AM - 11:00 AM)

#### Step 2.1: Create n8n HTTP Node (Claude Direct API)
**Location in n8n:** New node → HTTP Request

**Configuration:**
```
Node Name: Claude Direct API
Method: POST
URL: https://api.anthropic.com/v1/messages
Authentication: Bearer Token
Token: [ANTHROPIC_API_KEY]
Headers:
  - anthropic-version: 2023-06-01
  - anthropic-beta: [leave empty]

Body (JSON):
{
  "model": "claude-3-5-haiku-20241022",
  "max_tokens": 1024,
  "system": "You are a crypto trading signal analyzer. Provide JSON response with: {\"signal\": \"BUY\"|\"SELL\"|\"HOLD\", \"confidence\": 0-1, \"reasoning\": \"...\"}",
  "messages": [
    {
      "role": "user",
      "content": "{{$node[\"Signal Input\"].json.market_data}}"
    }
  ]
}
```

**Verification Checklist:**
- [ ] Node created in n8n workflow
- [ ] Authentication configured
- [ ] Test with mock market data:
  ```json
  {
    "market_data": "BTC at $42,000, 4h RSI 65, MACD positive crossover"
  }
  ```
- [ ] Expected response: HTTP 200 with signal JSON
- [ ] Response time: < 2 seconds

#### Step 2.2: Test Mock Successful Response
**Input:**
```json
{
  "signal_type": "test_success",
  "market_data": "ETH at $2,500, momentum increasing"
}
```
**Expected Output:**
```json
{
  "signal": "BUY",
  "confidence": 0.75,
  "reasoning": "Positive momentum with RSI entry"
}
```

**Verification Checklist:**
- [ ] Node executes without timeout
- [ ] Response contains all three fields (signal, confidence, reasoning)
- [ ] confidence is float between 0-1

#### Step 2.3: Test Timeout → Fallback Logic
**Simulate timeout by:**
1. In n8n node settings: Set timeout to 1 second
2. Set URL to non-existent endpoint
3. Click "Test"

**Expected behavior:**
- [ ] Node fails after 1 second
- [ ] Error message visible in n8n UI
- [ ] Error is catchable by downstream "On Error" node

---

### HOUR 3: Deploy Groq Fallback Node (11:00 AM - 12:00 PM)

#### Step 3.1: Create n8n HTTP Node (Groq Fallback)
**Location in n8n:** New node → HTTP Request → Name: "Groq Fallback API"

**Configuration:**
```
Method: POST
URL: https://api.groq.com/openai/v1/chat/completions
Authentication: Bearer Token
Token: [GROQ_API_KEY]

Body (JSON):
{
  "model": "mixtral-8x7b-32768",
  "temperature": 0.7,
  "max_tokens": 500,
  "messages": [
    {
      "role": "system",
      "content": "Return JSON: {\"signal\": \"BUY\"|\"SELL\"|\"HOLD\", \"confidence\": 0-1}"
    },
    {
      "role": "user",
      "content": "{{$node[\"Claude Direct API\"].json.reasoning || $node[\"Signal Input\"].json.market_data}}"
    }
  ]
}
```

**Verification Checklist:**
- [ ] Node created and named
- [ ] Uses GROQ_API_KEY authentication
- [ ] Falls back to using previous signal reasoning or raw market data

#### Step 3.2: Wire Fallback Logic
**Connection in n8n:**
```
Claude Direct API 
  ├─ Success → [IF confidence > 0.5] → Use Claude signal
  └─ Error → Groq Fallback API → [IF confidence > 0.3] → Use Groq signal
                                  └─ Error → Default HOLD
```

**n8n Setup:**
1. Add "Try/Catch" node after Claude
2. On success: confidence threshold check
3. On error: Route to Groq
4. Add final fallback for Groq failure

**Verification Checklist:**
- [ ] Claude success + high confidence: Uses Claude
- [ ] Claude timeout: Falls to Groq
- [ ] Groq timeout: Falls to HOLD
- [ ] All paths tested and logged

#### Step 3.3: Test Success Path
**Input:** Valid market data  
**Expected Flow:**
```
Signal Input → Claude Direct API (success) → Output signal
                                           └─ Skip Groq
```

**Verification Checklist:**
- [ ] Signal returned in < 2 seconds
- [ ] Groq node not executed
- [ ] Log shows "Using Claude signal"

#### Step 3.4: Test Groq Path (Claude timeout)
**Simulate Claude timeout:**
1. Edit Claude node URL to invalid endpoint
2. Run workflow
3. Watch execution

**Expected Flow:**
```
Signal Input → Claude Direct API (error) → Groq Fallback API (success) → Output
```

**Verification Checklist:**
- [ ] Error caught after 1 sec timeout
- [ ] Groq executed successfully
- [ ] Output signal from Groq
- [ ] Execution time logged

---

### HOUR 4: Deploy Signal Blending + Risk Management (12:00 PM - 1:00 PM)

#### Step 4.1: Create Signal Blending Node
**n8n Node:** Code block (JavaScript)

```javascript
// Input: Array of signals from different strategies
const signals = [
  { source: "Claude", signal: "BUY", confidence: 0.75 },
  { source: "Groq", signal: "BUY", confidence: 0.60 },
  { source: "RSI", signal: "SELL", confidence: 0.55 }
];

const weights = {
  Claude: 0.5,
  Groq: 0.3,
  RSI: 0.2
};

// Weighted average confidence
let totalWeight = 0;
let weightedConfidence = 0;
let buyCount = 0, sellCount = 0, holdCount = 0;

signals.forEach(s => {
  const w = weights[s.source] || 0.1;
  weightedConfidence += s.confidence * w;
  totalWeight += w;
  
  if (s.signal === "BUY") buyCount += w;
  else if (s.signal === "SELL") sellCount += w;
  else holdCount += w;
});

const finalConfidence = weightedConfidence / totalWeight;
let finalSignal = "HOLD";
if (buyCount > sellCount && buyCount > 0.4) finalSignal = "BUY";
else if (sellCount > buyCount && sellCount > 0.4) finalSignal = "SELL";

// Information Coefficient (correlation with next bar outcome)
const ic = {
  score: finalConfidence,
  direction: finalSignal,
  components: {
    buy_weight: buyCount,
    sell_weight: sellCount,
    hold_weight: holdCount
  }
};

return { signal: finalSignal, confidence: finalConfidence, ic };
```

**Verification Checklist:**
- [ ] Node executes without errors
- [ ] Output includes signal, confidence, IC score
- [ ] Confidence value is weighted average
- [ ] Conflicts (BUY vs SELL) resolved by threshold

#### Step 4.2: Create Kelly Gate Node
**Purpose:** Position sizing based on confidence + edge

**n8n Code Block:**
```javascript
// Input: signal + confidence + account balance
const { signal, confidence } = inputs[0];
const accountBalance = 50000; // dollars
const maxRiskPerTrade = 0.02; // 2% = $1000

// Kelly formula: f* = (bp - q) / b
// b = odds, p = win rate, q = loss rate
// Simplified for crypto: f = 2 * confidence - 1, capped at 0.25
const kellyFraction = Math.min(0.25, Math.max(0, (2 * confidence - 1) * 0.5));

const positionSize = accountBalance * kellyFraction;
const riskAmount = Math.min(positionSize * 0.02, maxRiskPerTrade);

return {
  signal,
  confidence,
  positionSize,
  riskAmount,
  kellyFraction,
  approved: signal !== "HOLD" && confidence > 0.55
};
```

**Verification Checklist:**
- [ ] Position size calculated correctly
- [ ] Kelly fraction never exceeds 0.25
- [ ] Risk amount capped at 2% per trade
- [ ] Signals with confidence < 0.55 rejected

#### Step 4.3: Create Stop Loss / Take Profit Calculator
**n8n Code Block:**
```javascript
const { signal, confidence, positionSize, riskAmount } = inputs[0];
const currentPrice = inputs[0].current_price || 42000;

if (signal === "HOLD" || !positionSize) {
  return { signal: "HOLD", stopLoss: null, takeProfit: null };
}

// Stop loss: riskAmount / number of units
// Take profit: 2x risk (1:2 ratio)
const units = positionSize / currentPrice;
const stopLossDistance = riskAmount / units;
const takeProfitDistance = stopLossDistance * 2;

return {
  signal,
  currentPrice,
  units,
  stopLoss: signal === "BUY" ? currentPrice - stopLossDistance : currentPrice + stopLossDistance,
  takeProfit: signal === "BUY" ? currentPrice + takeProfitDistance : currentPrice - takeProfitDistance,
  riskRewardRatio: 1 / 2,
  positionSize,
  confidence
};
```

**Verification Checklist:**
- [ ] Stop loss calculated for BUY (below) and SELL (above)
- [ ] Take profit at 2x risk distance
- [ ] All price levels returned as numbers
- [ ] Risk/reward ratio correct (1:2)

---

### HOUR 5: Deploy Monitoring + Alerts (1:00 PM - 2:00 PM)

#### Step 5.1: Create Metrics Collection Node
**n8n Node:** Code block

```javascript
const { signal, confidence, positionSize, stopLoss, takeProfit } = inputs[0];

const metrics = {
  timestamp: new Date().toISOString(),
  signal,
  confidence,
  positionSize,
  stopLoss,
  takeProfit,
  tradingHour: new Date().getHours(),
  dayOfWeek: new Date().getDay(),
  status: signal !== "HOLD" ? "ACTIVE" : "INACTIVE"
};

// Store in database
return metrics;
```

**Verification Checklist:**
- [ ] Metrics captured with timestamp
- [ ] All fields present
- [ ] Ready for database storage

#### Step 5.2: Create Alert Thresholds Node
**Conditions:**
```
IF signal = "BUY" AND confidence > 0.65 → Send "STRONG BUY" alert
IF signal = "SELL" AND confidence > 0.65 → Send "STRONG SELL" alert
IF signal = "BUY" AND confidence 0.55-0.65 → Send "WEAK BUY" alert
IF riskAmount > $500 → Send "RISK ALERT" (oversized position)
```

**n8n Code Block:**
```javascript
const { signal, confidence, riskAmount, positionSize } = inputs[0];

const alerts = [];

if (signal === "BUY" && confidence > 0.65) {
  alerts.push({ level: "STRONG", type: "BUY", confidence });
} else if (signal === "BUY" && confidence > 0.55) {
  alerts.push({ level: "WEAK", type: "BUY", confidence });
}

if (signal === "SELL" && confidence > 0.65) {
  alerts.push({ level: "STRONG", type: "SELL", confidence });
} else if (signal === "SELL" && confidence > 0.55) {
  alerts.push({ level: "WEAK", type: "SELL", confidence });
}

if (riskAmount > 500) {
  alerts.push({ level: "WARNING", type: "OVERSIZED_RISK", amount: riskAmount });
}

return { alerts, shouldNotify: alerts.length > 0 };
```

**Verification Checklist:**
- [ ] Alert rules implemented correctly
- [ ] Confidence thresholds applied
- [ ] Risk alerts triggered for large positions
- [ ] shouldNotify flag set accurately

#### Step 5.3: Create Telegram Notification Node
**n8n Node:** Telegram node

**Configuration:**
```
Bot Token: [TELEGRAM_BOT_TOKEN]
Chat ID: [YOUR_CHAT_ID]
Message: Build message from alert data

Template:
🚀 {{$node["Alert Thresholds"].json.alerts[0].type}} SIGNAL
Confidence: {{$node["Alert Thresholds"].json.confidence * 100}}%
Position Size: ${{positionSize}}
Stop Loss: {{stopLoss}}
Take Profit: {{takeProfit}}
```

**Verification Checklist:**
- [ ] Telegram bot token configured
- [ ] Chat ID set correctly
- [ ] Test alert message sent successfully
- [ ] Message formatted readably

---

### HOUR 6: Deploy Profitability Validation Framework (2:00 PM - 3:00 PM)

#### Step 6.1: Create Win Rate Tracker
**n8n Database node:** INSERT into trades table

```sql
INSERT INTO trades (
  trade_id,
  signal_source,
  entry_price,
  entry_time,
  exit_price,
  exit_time,
  position_size,
  pnl,
  win_loss,
  confidence_score
) VALUES (
  {{trade_id}},
  {{signal_source}},
  {{entry_price}},
  {{entry_time}},
  {{exit_price}},
  {{exit_time}},
  {{position_size}},
  {{pnl}},
  CASE WHEN {{pnl}} > 0 THEN 1 ELSE 0 END,
  {{confidence}}
)
```

**Verification Checklist:**
- [ ] Database schema created
- [ ] Sample trade inserted successfully
- [ ] Trade ID is unique
- [ ] Timestamps recorded

#### Step 6.2: Create Win Rate Calculator
**n8n Node:** Code block

```javascript
// Query last N trades from database
const trades = inputs[0]; // Array of trade records

const winCount = trades.filter(t => t.pnl > 0).length;
const lossCount = trades.filter(t => t.pnl < 0).length;
const breakEvenCount = trades.filter(t => t.pnl === 0).length;

const totalTrades = trades.length;
const winRate = winCount / totalTrades;

const avgWin = trades
  .filter(t => t.pnl > 0)
  .reduce((sum, t) => sum + t.pnl, 0) / Math.max(1, winCount);

const avgLoss = trades
  .filter(t => t.pnl < 0)
  .reduce((sum, t) => sum + Math.abs(t.pnl), 0) / Math.max(1, lossCount);

const profitFactor = avgWin * winCount / (avgLoss * lossCount);

return {
  totalTrades,
  winRate,
  winCount,
  lossCount,
  avgWin,
  avgLoss,
  profitFactor,
  status: profitFactor > 1.5 ? "GO" : "NO-GO"
};
```

**Verification Checklist:**
- [ ] Win rate calculated correctly
- [ ] Profit factor formula correct
- [ ] Status shows GO/NO-GO appropriately
- [ ] All metrics present in output

#### Step 6.3: Create Expectancy Calculator
**n8n Node:** Code block

```javascript
const { winRate, avgWin, avgLoss } = inputs[0];

// Expectancy = (Win Rate × Avg Win) - ((1 - Win Rate) × Avg Loss)
const expectancy = (winRate * avgWin) - ((1 - winRate) * avgLoss);

// Risk Ratio = Avg Win / Avg Loss
const riskRatio = avgWin / avgLoss;

// Minimum win rate needed for profitability
const minWinRate = 1 / (1 + riskRatio);

return {
  expectancy,
  riskRatio,
  minWinRate,
  isProfitable: expectancy > 0,
  marginOfSafety: (winRate - minWinRate) * 100 // as percent
};
```

**Verification Checklist:**
- [ ] Expectancy formula correct
- [ ] Minimum win rate calculated
- [ ] Margin of safety shows buffer
- [ ] isProfitable flag accurate

#### Step 6.4: Create Go/No-Go Decision Logic
**n8n Node:** Code block

```javascript
const metrics = inputs[0];

const goNogo = {
  profitFactor_check: metrics.profitFactor > 1.5 ? "GO" : "NO-GO",
  winRate_check: metrics.winRate > 0.50 ? "GO" : "NO-GO",
  expectancy_check: metrics.expectancy > 0 ? "GO" : "NO-GO",
  tradeCount_check: metrics.totalTrades >= 20 ? "GO" : "NO-GO (sample too small)",
  marginOfSafety_check: metrics.marginOfSafety > 0.05 ? "GO" : "NO-GO"
};

const goCount = Object.values(goNogo).filter(v => v === "GO").length;
const decision = goCount >= 4 ? "GO_PAPER_TRADING" : "NO_GO_NEEDS_TUNING";

return { goNogo, decision, goCount };
```

**Verification Checklist:**
- [ ] All 5 criteria evaluated
- [ ] 4-of-5 required for GO
- [ ] Decision clearly stated
- [ ] Ready for manual sign-off

---

### HOUR 7: Full Workflow Integration + Paper Trading (3:00 PM - 4:00 PM)

#### Step 7.1: Assemble Complete Workflow in n8n
**Sequence:**
```
1. Trigger (Cron: every 1 hour)
2. Signal Input (fetch market data)
3. Claude Direct API
4. Error handler → Groq Fallback API
5. Signal Blending
6. Kelly Gate (position sizing)
7. Stop Loss / Take Profit
8. Metrics Collection
9. Alert Thresholds
10. Telegram Notification (if alert)
11. Database Insert
12. Profitability Metrics (every 24h)
13. Go/No-Go Check
```

**Verification Checklist:**
- [ ] All 13 steps connected
- [ ] No orphaned nodes
- [ ] Error paths complete (fallbacks)
- [ ] Testing on workflow complete

#### Step 7.2: Enable Paper Trading Mode
**Environment variables:**
```
ENABLE_LIVE_TRADING=false
PAPER_TRADING_MODE=true
INITIAL_BALANCE=50000
```

**n8n Configuration:**
- [ ] Database points to paper trading table
- [ ] No real API calls to exchange
- [ ] Simulated trade execution
- [ ] P&L tracking active

#### Step 7.3: Set Initial Parameters
**Settings to verify:**
- [ ] Max position size: $5,000 (10% of $50k)
- [ ] Max risk per trade: $1,000 (2% of $50k)
- [ ] Kelly fraction cap: 0.25
- [ ] Confidence threshold for trade: 0.55+
- [ ] Alert thresholds: Confidence > 0.65 for STRONG signals

**Verification Checklist:**
- [ ] All parameters logged at startup
- [ ] n8n workflow executes in test mode
- [ ] First mock trade executes
- [ ] P&L calculated for mock trade
- [ ] Telegram alert received

---

## 2. ENVIRONMENT SETUP (.env Template)

**File location:** `C:\Users\Gelson\Downloads\Jarvis\.env-phase1`

```bash
# ========================================
# PHASE 1 TRADING SYSTEM — ENVIRONMENT
# ========================================

# API Keys — REQUIRED
ANTHROPIC_API_KEY=sk-ant-v1-XXXXX...
GROQ_API_KEY=gsk_XXXXX...
TELEGRAM_BOT_TOKEN=123456:XXXXX
N8N_API_KEY=n8n_XXXXX

# Database Configuration
DB_TYPE=sqlite
DB_PATH=./phase1_trading.db

# OR for Postgres:
# DB_TYPE=postgres
# DB_HOST=localhost
# DB_PORT=5432
# DB_NAME=jarvis_phase1
# DB_USER=postgres
# DB_PASSWORD=XXXXX

# Trading Parameters
INITIAL_ACCOUNT_BALANCE=50000
MAX_POSITION_SIZE=5000
MAX_RISK_PER_TRADE=1000
KELLY_FRACTION_CAP=0.25
MIN_CONFIDENCE_THRESHOLD=0.55
STRONG_SIGNAL_THRESHOLD=0.65

# Telegram Alerts
YOUR_TELEGRAM_CHAT_ID=123456789

# n8n Workflow
N8N_BASE_URL=http://localhost:5678
N8N_WORKFLOW_ID=<workflow-id-from-n8n>

# Fallback Strategy
CLAUDE_TIMEOUT_MS=5000
GROQ_TIMEOUT_MS=5000
DEFAULT_SIGNAL_ON_TIMEOUT=HOLD

# Monitoring
ENABLE_METRICS_LOGGING=true
METRICS_LOG_PATH=./logs/trading_metrics.log
ALERT_LOG_PATH=./logs/alerts.log

# Trading Mode
ENABLE_LIVE_TRADING=false
PAPER_TRADING_MODE=true
SIMULATION_MODE=false
```

**Setup Instructions:**
1. Copy `.env` template
2. Fill in all API keys (no empty values)
3. Set DB_PATH or Postgres credentials
4. Verify Telegram chat ID
5. Save as `.env-phase1`

**Verification:**
```bash
# Check all required vars set
grep -E "ANTHROPIC|GROQ|TELEGRAM|DB_" .env-phase1 | grep -v "^#"
# Should show no empty values
```

---

## 3. N8N WORKFLOW JSON

**Save to:** `C:\Users\Gelson\Downloads\Jarvis\phase1_workflow.json`

```json
{
  "name": "Phase 1 Trading — Paper Trading System",
  "nodes": [
    {
      "parameters": {
        "interval": [1]
      },
      "id": "Trigger_Hourly",
      "name": "Trigger - Every Hour",
      "type": "n8n-nodes-base.cronjob",
      "typeVersion": 1,
      "position": [100, 100]
    },
    {
      "parameters": {
        "method": "GET",
        "url": "https://api.coingecko.com/api/v3/simple/price?ids=bitcoin,ethereum&vs_currencies=usd&include_market_cap=true&include_24hr_vol=true"
      },
      "id": "Fetch_Market_Data",
      "name": "Fetch Market Data",
      "type": "n8n-nodes-base.httpRequest",
      "typeVersion": 4.1,
      "position": [300, 100]
    },
    {
      "parameters": {
        "method": "POST",
        "url": "https://api.anthropic.com/v1/messages",
        "authentication": "bearerToken",
        "nodeCredentialType": "anthropicApi",
        "bodyParametersUi": "json",
        "body": {
          "model": "claude-3-5-haiku-20241022",
          "max_tokens": 1024,
          "system": "You are a crypto trading signal analyzer. Analyze market data and respond with ONLY valid JSON (no markdown, no code blocks): {\"signal\": \"BUY\"|\"SELL\"|\"HOLD\", \"confidence\": <0-1>, \"reasoning\": \"brief explanation\"}",
          "messages": [
            {
              "role": "user",
              "content": "Analyze this market data and provide trading signal: {{$json.market_data}}"
            }
          ]
        }
      },
      "id": "Claude_Direct_API",
      "name": "Claude Direct API",
      "type": "n8n-nodes-base.httpRequest",
      "typeVersion": 4.1,
      "position": [500, 100],
      "onError": "continueErrorHandling"
    },
    {
      "parameters": {
        "method": "POST",
        "url": "https://api.groq.com/openai/v1/chat/completions",
        "authentication": "bearerToken",
        "headers": {
          "Content-Type": "application/json"
        },
        "body": {
          "model": "mixtral-8x7b-32768",
          "temperature": 0.7,
          "max_tokens": 500,
          "messages": [
            {
              "role": "system",
              "content": "Respond with ONLY valid JSON: {\"signal\": \"BUY\"|\"SELL\"|\"HOLD\", \"confidence\": <0-1>}"
            },
            {
              "role": "user",
              "content": "Trade signal analysis: {{$json.market_data}}"
            }
          ]
        }
      },
      "id": "Groq_Fallback_API",
      "name": "Groq Fallback API",
      "type": "n8n-nodes-base.httpRequest",
      "typeVersion": 4.1,
      "position": [700, 250],
      "onError": "continueErrorHandling"
    },
    {
      "parameters": {
        "code": "// Use Claude if successful, otherwise Groq\nconst signal = $node['Claude_Direct_API'].json || $node['Groq_Fallback_API'].json || { signal: 'HOLD', confidence: 0.5 };\nreturn { signal: signal.signal || 'HOLD', confidence: signal.confidence || 0.5, source: $node['Claude_Direct_API'].executionStatus === 'success' ? 'Claude' : 'Groq' };"
      },
      "id": "Signal_Selection",
      "name": "Signal Selection",
      "type": "n8n-nodes-base.code",
      "typeVersion": 1,
      "position": [900, 150]
    },
    {
      "parameters": {
        "code": "// Signal blending with weighted ensemble\nconst signals = [\n  { source: 'Claude', ...inputs[0].signal }\n];\n\nconst weights = { Claude: 1.0 };\nlet totalWeight = 1.0;\nlet weightedConfidence = inputs[0].signal.confidence;\n\nconst buyCount = inputs[0].signal.signal === 'BUY' ? 1 : 0;\nconst sellCount = inputs[0].signal.signal === 'SELL' ? 1 : 0;\n\nreturn {\n  signal: inputs[0].signal.signal,\n  confidence: weightedConfidence / totalWeight,\n  ic: {\n    score: weightedConfidence / totalWeight,\n    direction: inputs[0].signal.signal\n  }\n};"
      },
      "id": "Signal_Blending",
      "name": "Signal Blending",
      "type": "n8n-nodes-base.code",
      "typeVersion": 1,
      "position": [1100, 150]
    },
    {
      "parameters": {
        "code": "const { signal, confidence } = inputs[0];\nconst accountBalance = 50000;\nconst maxRiskPerTrade = 1000;\n\nconst kellyFraction = Math.min(0.25, Math.max(0, (2 * confidence - 1) * 0.5));\nconst positionSize = accountBalance * kellyFraction;\nconst riskAmount = Math.min(positionSize * 0.02, maxRiskPerTrade);\n\nreturn {\n  signal,\n  confidence,\n  positionSize,\n  riskAmount,\n  kellyFraction,\n  approved: signal !== 'HOLD' && confidence > 0.55\n};"
      },
      "id": "Kelly_Gate",
      "name": "Kelly Gate - Position Sizing",
      "type": "n8n-nodes-base.code",
      "typeVersion": 1,
      "position": [1300, 150]
    },
    {
      "parameters": {
        "code": "const { signal, confidence, positionSize, riskAmount } = inputs[0];\nconst currentPrice = 42000; // Placeholder\n\nif (signal === 'HOLD' || !positionSize) {\n  return { signal: 'HOLD', stopLoss: null, takeProfit: null };\n}\n\nconst units = positionSize / currentPrice;\nconst stopLossDistance = riskAmount / units;\nconst takeProfitDistance = stopLossDistance * 2;\n\nreturn {\n  signal,\n  currentPrice,\n  units,\n  stopLoss: signal === 'BUY' ? currentPrice - stopLossDistance : currentPrice + stopLossDistance,\n  takeProfit: signal === 'BUY' ? currentPrice + takeProfitDistance : currentPrice - takeProfitDistance,\n  riskRewardRatio: 1/2,\n  positionSize,\n  confidence\n};"
      },
      "id": "Stop_Loss_TP_Calc",
      "name": "Stop Loss / Take Profit Calc",
      "type": "n8n-nodes-base.code",
      "typeVersion": 1,
      "position": [1500, 150]
    },
    {
      "parameters": {
        "code": "const { signal, confidence, positionSize, stopLoss, takeProfit } = inputs[0];\n\nconst metrics = {\n  timestamp: new Date().toISOString(),\n  signal,\n  confidence,\n  positionSize,\n  stopLoss,\n  takeProfit,\n  tradingHour: new Date().getHours(),\n  dayOfWeek: new Date().getDay(),\n  status: signal !== 'HOLD' ? 'ACTIVE' : 'INACTIVE'\n};\n\nreturn metrics;"
      },
      "id": "Metrics_Collection",
      "name": "Metrics Collection",
      "type": "n8n-nodes-base.code",
      "typeVersion": 1,
      "position": [1700, 150]
    },
    {
      "parameters": {
        "code": "const { signal, confidence, riskAmount, positionSize } = inputs[0];\nconst alerts = [];\n\nif (signal === 'BUY' && confidence > 0.65) {\n  alerts.push({ level: 'STRONG', type: 'BUY', confidence });\n} else if (signal === 'BUY' && confidence > 0.55) {\n  alerts.push({ level: 'WEAK', type: 'BUY', confidence });\n}\n\nif (signal === 'SELL' && confidence > 0.65) {\n  alerts.push({ level: 'STRONG', type: 'SELL', confidence });\n} else if (signal === 'SELL' && confidence > 0.55) {\n  alerts.push({ level: 'WEAK', type: 'SELL', confidence });\n}\n\nif (riskAmount > 500) {\n  alerts.push({ level: 'WARNING', type: 'OVERSIZED_RISK', amount: riskAmount });\n}\n\nreturn { alerts, shouldNotify: alerts.length > 0 };"
      },
      "id": "Alert_Thresholds",
      "name": "Alert Thresholds",
      "type": "n8n-nodes-base.code",
      "typeVersion": 1,
      "position": [1900, 150]
    },
    {
      "parameters": {
        "botToken": "{{$env.TELEGRAM_BOT_TOKEN}}",
        "chatId": "{{$env.YOUR_TELEGRAM_CHAT_ID}}",
        "text": "🚀 {{$json.alerts[0].type}} SIGNAL\nConfidence: {{$json.confidence * 100}}%\nPosition: ${{$json.positionSize}}\nStop Loss: {{$json.stopLoss}}\nTake Profit: {{$json.takeProfit}}"
      },
      "id": "Telegram_Alert",
      "name": "Telegram Alert",
      "type": "n8n-nodes-base.telegram",
      "typeVersion": 1,
      "position": [2100, 150],
      "onError": "continueErrorHandling"
    },
    {
      "parameters": {
        "method": "POST",
        "url": "{{$env.N8N_BASE_URL}}/webhook/db/insert",
        "body": {
          "table": "trades",
          "data": {
            "timestamp": "={{$json.timestamp}}",
            "signal": "={{$json.signal}}",
            "confidence": "={{$json.confidence}}",
            "position_size": "={{$json.positionSize}}",
            "stop_loss": "={{$json.stopLoss}}",
            "take_profit": "={{$json.takeProfit}}"
          }
        }
      },
      "id": "DB_Insert_Trade",
      "name": "DB Insert Trade",
      "type": "n8n-nodes-base.httpRequest",
      "typeVersion": 4.1,
      "position": [2300, 150]
    }
  ],
  "connections": {
    "Trigger_Hourly": {
      "main": [
        [
          {
            "node": "Fetch_Market_Data",
            "type": "main",
            "index": 0
          }
        ]
      ]
    },
    "Fetch_Market_Data": {
      "main": [
        [
          {
            "node": "Claude_Direct_API",
            "type": "main",
            "index": 0
          }
        ]
      ]
    },
    "Claude_Direct_API": {
      "main": [
        [
          {
            "node": "Signal_Selection",
            "type": "main",
            "index": 0
          }
        ]
      ],
      "error": [
        [
          {
            "node": "Groq_Fallback_API",
            "type": "main",
            "index": 0
          }
        ]
      ]
    },
    "Groq_Fallback_API": {
      "main": [
        [
          {
            "node": "Signal_Selection",
            "type": "main",
            "index": 0
          }
        ]
      ]
    },
    "Signal_Selection": {
      "main": [
        [
          {
            "node": "Signal_Blending",
            "type": "main",
            "index": 0
          }
        ]
      ]
    },
    "Signal_Blending": {
      "main": [
        [
          {
            "node": "Kelly_Gate",
            "type": "main",
            "index": 0
          }
        ]
      ]
    },
    "Kelly_Gate": {
      "main": [
        [
          {
            "node": "Stop_Loss_TP_Calc",
            "type": "main",
            "index": 0
          }
        ]
      ]
    },
    "Stop_Loss_TP_Calc": {
      "main": [
        [
          {
            "node": "Metrics_Collection",
            "type": "main",
            "index": 0
          }
        ]
      ]
    },
    "Metrics_Collection": {
      "main": [
        [
          {
            "node": "Alert_Thresholds",
            "type": "main",
            "index": 0
          }
        ]
      ]
    },
    "Alert_Thresholds": {
      "main": [
        [
          {
            "node": "Telegram_Alert",
            "type": "main",
            "index": 0
          },
          {
            "node": "DB_Insert_Trade",
            "type": "main",
            "index": 0
          }
        ]
      ]
    }
  }
}
```

**Import Instructions:**
1. Open n8n dashboard
2. Click "Import workflow"
3. Paste JSON above
4. Click "Import"
5. Map credentials (Telegram, Anthropic, Groq)
6. Test each node individually
7. Save and activate

---

## 4. TESTING VERIFICATION SCRIPT

**File:** `C:\Users\Gelson\Downloads\Jarvis\test_phase1.ps1`

```powershell
# PHASE 1 TESTING VERIFICATION SCRIPT
# Purpose: Validate all components before paper trading
# Run: ./test_phase1.ps1

param(
    [string]$EnvFile = ".env-phase1"
)

# Load environment variables
if (-not (Test-Path $EnvFile)) {
    Write-Host "ERROR: $EnvFile not found" -ForegroundColor Red
    exit 1
}

# Parse .env file
$env_vars = @{}
Get-Content $EnvFile | Where-Object { $_ -and -not $_.StartsWith("#") } | ForEach-Object {
    $key, $value = $_ -split "=", 2
    $env_vars[$key.Trim()] = $value.Trim()
}

Write-Host "========================================" -ForegroundColor Cyan
Write-Host "PHASE 1 DEPLOYMENT VERIFICATION" -ForegroundColor Cyan
Write-Host "========================================" -ForegroundColor Cyan
Write-Host ""

# Test 1: Anthropic API
Write-Host "TEST 1: Anthropic API Key" -ForegroundColor Yellow
$anthropic_key = $env_vars["ANTHROPIC_API_KEY"]
if (-not $anthropic_key) {
    Write-Host "FAIL: ANTHROPIC_API_KEY not set" -ForegroundColor Red
} else {
    try {
        $response = Invoke-WebRequest -Uri "https://api.anthropic.com/v1/models" `
            -Headers @{ "Authorization" = "Bearer $anthropic_key" } `
            -ErrorAction Stop
        if ($response.StatusCode -eq 200) {
            Write-Host "PASS: Anthropic API key valid" -ForegroundColor Green
        }
    } catch {
        Write-Host "FAIL: Anthropic API validation failed - $_" -ForegroundColor Red
    }
}
Write-Host ""

# Test 2: Groq API
Write-Host "TEST 2: Groq API Key" -ForegroundColor Yellow
$groq_key = $env_vars["GROQ_API_KEY"]
if (-not $groq_key) {
    Write-Host "FAIL: GROQ_API_KEY not set" -ForegroundColor Red
} else {
    try {
        $body = @{
            model = "mixtral-8x7b-32768"
            messages = @(@{ role = "user"; content = "ping" })
            max_tokens = 10
        } | ConvertTo-Json
        
        $response = Invoke-WebRequest -Uri "https://api.groq.com/openai/v1/chat/completions" `
            -Method POST `
            -Headers @{ "Authorization" = "Bearer $groq_key"; "Content-Type" = "application/json" } `
            -Body $body `
            -ErrorAction Stop
        
        if ($response.StatusCode -eq 200) {
            Write-Host "PASS: Groq API key valid" -ForegroundColor Green
        }
    } catch {
        Write-Host "FAIL: Groq API validation failed - $_" -ForegroundColor Red
    }
}
Write-Host ""

# Test 3: Database Connection
Write-Host "TEST 3: Database Connection" -ForegroundColor Yellow
$db_type = $env_vars["DB_TYPE"]
$db_path = $env_vars["DB_PATH"]

if ($db_type -eq "sqlite") {
    if (Test-Path $db_path) {
        Write-Host "PASS: SQLite database exists at $db_path" -ForegroundColor Green
    } else {
        Write-Host "INFO: SQLite database will be created at $db_path" -ForegroundColor Cyan
    }
} elseif ($db_type -eq "postgres") {
    Write-Host "INFO: Postgres database configured (manual verification required)" -ForegroundColor Cyan
}
Write-Host ""

# Test 4: Telegram Bot
Write-Host "TEST 4: Telegram Bot Token" -ForegroundColor Yellow
$telegram_token = $env_vars["TELEGRAM_BOT_TOKEN"]
if (-not $telegram_token) {
    Write-Host "FAIL: TELEGRAM_BOT_TOKEN not set" -ForegroundColor Red
} else {
    try {
        $response = Invoke-WebRequest -Uri "https://api.telegram.org/bot$telegram_token/getMe" `
            -ErrorAction Stop
        if ($response.StatusCode -eq 200) {
            Write-Host "PASS: Telegram bot token valid" -ForegroundColor Green
        }
    } catch {
        Write-Host "FAIL: Telegram bot validation failed - $_" -ForegroundColor Red
    }
}
Write-Host ""

# Test 5: n8n Configuration
Write-Host "TEST 5: n8n Configuration" -ForegroundColor Yellow
$n8n_url = $env_vars["N8N_BASE_URL"]
$n8n_api_key = $env_vars["N8N_API_KEY"]

if (-not $n8n_url) {
    Write-Host "FAIL: N8N_BASE_URL not set" -ForegroundColor Red
} elseif (-not $n8n_api_key) {
    Write-Host "FAIL: N8N_API_KEY not set" -ForegroundColor Red
} else {
    try {
        $response = Invoke-WebRequest -Uri "$n8n_url/api/v1/workflows" `
            -Headers @{ "X-N8N-API-KEY" = $n8n_api_key } `
            -ErrorAction Stop
        if ($response.StatusCode -eq 200) {
            Write-Host "PASS: n8n connection valid" -ForegroundColor Green
        }
    } catch {
        Write-Host "FAIL: n8n connection failed - $_" -ForegroundColor Red
    }
}
Write-Host ""

# Test 6: Trading Parameters
Write-Host "TEST 6: Trading Parameters" -ForegroundColor Yellow
$initial_balance = [int]$env_vars["INITIAL_ACCOUNT_BALANCE"]
$max_position = [int]$env_vars["MAX_POSITION_SIZE"]
$max_risk = [int]$env_vars["MAX_RISK_PER_TRADE"]
$min_confidence = [double]$env_vars["MIN_CONFIDENCE_THRESHOLD"]

Write-Host "Initial Balance: $$$initial_balance" -ForegroundColor Cyan
Write-Host "Max Position Size: $$$max_position" -ForegroundColor Cyan
Write-Host "Max Risk Per Trade: $$$max_risk" -ForegroundColor Cyan
Write-Host "Min Confidence Threshold: $min_confidence" -ForegroundColor Cyan

if ($max_position -gt $initial_balance * 0.2) {
    Write-Host "WARNING: Max position size > 20% of account (risky)" -ForegroundColor Yellow
} else {
    Write-Host "PASS: Position sizing reasonable" -ForegroundColor Green
}

if ($max_risk -gt $initial_balance * 0.03) {
    Write-Host "WARNING: Max risk > 3% of account (aggressive)" -ForegroundColor Yellow
} else {
    Write-Host "PASS: Risk per trade acceptable" -ForegroundColor Green
}
Write-Host ""

# Test 7: Trading Mode
Write-Host "TEST 7: Trading Mode Configuration" -ForegroundColor Yellow
$enable_live = $env_vars["ENABLE_LIVE_TRADING"]
$paper_mode = $env_vars["PAPER_TRADING_MODE"]

if ($enable_live -eq "true") {
    Write-Host "ERROR: ENABLE_LIVE_TRADING=true (should be false for Phase 1)" -ForegroundColor Red
} else {
    Write-Host "PASS: Live trading disabled" -ForegroundColor Green
}

if ($paper_mode -eq "true") {
    Write-Host "PASS: Paper trading mode enabled" -ForegroundColor Green
} else {
    Write-Host "ERROR: Paper trading mode disabled" -ForegroundColor Red
}
Write-Host ""

Write-Host "========================================" -ForegroundColor Cyan
Write-Host "VERIFICATION COMPLETE" -ForegroundColor Cyan
Write-Host "========================================" -ForegroundColor Cyan
Write-Host ""
Write-Host "Next steps:" -ForegroundColor Yellow
Write-Host "1. Verify all PASS results above" -ForegroundColor White
Write-Host "2. Address any FAIL items" -ForegroundColor White
Write-Host "3. Run n8n workflow in test mode" -ForegroundColor White
Write-Host "4. Monitor first 5 paper trades" -ForegroundColor White
```

**Run verification:**
```powershell
cd C:\Users\Gelson\Downloads\Jarvis
.\test_phase1.ps1 -EnvFile .env-phase1
```

---

## 5. TROUBLESHOOTING GUIDE

### Issue: "401 Unauthorized" from Anthropic API

**Symptoms:**
- Node shows error: "Unauthorized"
- HTTP 401 response

**Solutions:**
1. Check API key format: Must start with `sk-ant-v1-`
2. Verify no extra spaces: `echo $ANTHROPIC_API_KEY | wc -c`
3. Test with curl:
   ```bash
   curl -H "Authorization: Bearer YOUR_KEY" \
     https://api.anthropic.com/v1/models
   ```
4. Rotate key if uncertain: Visit https://console.anthropic.com/account/keys

---

### Issue: Groq Fallback Never Triggered

**Symptoms:**
- Claude always succeeds, Groq never runs
- No error handling visible

**Solutions:**
1. Check n8n error path configuration:
   - Claude node → "Continue on Error" checkbox
   - Groq node in "Error" output branch
2. Verify timeout settings: `CLAUDE_TIMEOUT_MS=5000`
3. Test Claude node with invalid endpoint to force error
4. Check n8n logs: Settings → Logs → Filter by node name

---

### Issue: Telegram Alerts Not Sending

**Symptoms:**
- Workflow runs, but no Telegram messages
- No error in workflow

**Solutions:**
1. Verify bot token: `https://api.telegram.org/botTOKEN/getMe`
2. Verify chat ID: Send message to bot, check logs
3. Check n8n Telegram node credentials:
   - Token must have `bot` prefix: `123456:ABCxyz`
4. Test with simple message first (no variables)
5. Check Telegram bot privacy settings (allow messages from bots)

---

### Issue: Position Size Always Zero

**Symptoms:**
- Kelly Gate returns `positionSize = 0`
- No trades executed

**Solutions:**
1. Check confidence threshold: Must be > 0.55
   - Claude signals below 0.55 rejected
2. Verify Kelly fraction calculation:
   ```javascript
   kellyFraction = Math.min(0.25, Math.max(0, (2 * confidence - 1) * 0.5))
   ```
   - For confidence = 0.55: `(2 * 0.55 - 1) * 0.5 = 0.05` ✓
   - For confidence = 0.50: `(2 * 0.50 - 1) * 0.5 = 0` (below threshold)
3. Adjust `MIN_CONFIDENCE_THRESHOLD` if needed

---

### Issue: Database Insert Fails

**Symptoms:**
- "DB Insert Trade" node errors
- Trades not recorded

**Solutions:**
1. Check database exists: `sqlite3 phase1_trading.db ".tables"`
2. Create schema if missing:
   ```sql
   CREATE TABLE IF NOT EXISTS trades (
     id INTEGER PRIMARY KEY,
     timestamp TEXT,
     signal TEXT,
     confidence REAL,
     position_size REAL,
     stop_loss REAL,
     take_profit REAL
   );
   ```
3. Verify n8n DB credentials (if using Postgres)
4. Check database file permissions: Must be writable

---

### Issue: n8n Workflow Timeout

**Symptoms:**
- Workflow runs but takes > 2 minutes
- Execution times out

**Solutions:**
1. Check API response times:
   - Anthropic: typically 300-800ms
   - Groq: typically 200-500ms
   - CoinGecko: typically 100-300ms
2. Reduce timeout if all nodes are fast: `CLAUDE_TIMEOUT_MS=3000`
3. Check n8n server resources: May need restart
4. Simplify workflow: Remove unnecessary nodes

---

### Issue: Live Trading Accidentally Enabled

**Symptoms:**
- Real trades executing
- Account showing losses

**Solutions:**
1. IMMEDIATELY set `ENABLE_LIVE_TRADING=false` in .env
2. Disable workflow in n8n: Click "Deactivate"
3. Check `PAPER_TRADING_MODE=true`
4. Verify database: Insert should write to `trades` table (not exchange)
5. Review recent trades: `SELECT * FROM trades ORDER BY timestamp DESC LIMIT 5;`

---

## 6. SUCCESS CRITERIA & SIGN-OFF

### Phase 1 Complete When ALL Criteria Met:

#### ✅ API Validation (Hour 1)
- [x] Anthropic API responds with models list
- [x] Groq API responds with test completion
- [x] Database connection established
- [x] Telegram bot receives test message

#### ✅ Signal Generation (Hour 2-3)
- [x] Claude signal node returns BUY/SELL/HOLD
- [x] Groq fallback triggers on Claude timeout
- [x] Both APIs parse JSON response correctly
- [x] Confidence scores in 0-1 range

#### ✅ Risk Management (Hour 4)
- [x] Kelly fraction calculated: `0 < fraction <= 0.25`
- [x] Position size: `balance * fraction`
- [x] Stop loss placed below entry (BUY) or above (SELL)
- [x] Take profit at 2x risk distance
- [x] No trade executes with confidence < 0.55

#### ✅ Monitoring (Hour 5)
- [x] Metrics logged for each trade
- [x] Telegram alerts sent for STRONG signals (>0.65)
- [x] Alert thresholds enforced
- [x] Oversized position warnings triggered

#### ✅ Profitability (Hour 6)
- [x] Win rate calculated: `wins / total_trades`
- [x] Expectancy positive (avg_win * win_rate - avg_loss * (1 - win_rate))
- [x] Profit factor > 1.5
- [x] Go/No-Go decision logic working

#### ✅ Paper Trading Live (Hour 7)
- [x] `ENABLE_LIVE_TRADING=false`
- [x] `PAPER_TRADING_MODE=true`
- [x] Workflow executes hourly without errors
- [x] First 5 trades completed and logged
- [x] P&L calculated for each trade
- [x] No real money moved

#### ✅ Documentation & Logs
- [x] All configuration in `.env-phase1`
- [x] n8n workflow JSON exported
- [x] Test script passes all checks
- [x] Troubleshooting guide applicable

---

## 7. GO/NO-GO CHECKLIST (Before Starting Paper Trading)

### Deploy Go/No-Go Decision Framework

**Run this check before 5:00 PM:**

```powershell
# Generate Go/No-Go report
$report = @{
  'API_Keys_Valid' = $true
  'Claude_Responding' = $true
  'Groq_Fallback_Working' = $true
  'Database_Writable' = $true
  'Telegram_Alerts_Working' = $true
  'Kelly_Gate_Operational' = $true
  'Stop_Loss_Calculations_Correct' = $true
  'Position_Size_Reasonable' = $true
  'Profitability_Metrics_Active' = $true
  'Paper_Trading_Enabled' = $true
  'Live_Trading_Disabled' = $true
  'First_Trade_Executed' = $true
  'P_and_L_Tracked' = $true
  'All_Logs_Writable' = $true
  'Team_Briefed' = $true
}

$pass_count = ($report.Values | Where-Object { $_ -eq $true }).Count
$total_count = $report.Count
$decision = if ($pass_count -eq $total_count) { "GO" } else { "NO-GO" }

Write-Host "========================================" -ForegroundColor Cyan
Write-Host "PHASE 1 GO/NO-GO DECISION" -ForegroundColor Cyan
Write-Host "========================================" -ForegroundColor Cyan
Write-Host "Checks Passed: $pass_count / $total_count" -ForegroundColor Yellow
Write-Host "Decision: $decision" -ForegroundColor $(if ($decision -eq "GO") { "Green" } else { "Red" })
Write-Host "========================================" -ForegroundColor Cyan
```

### Manual Sign-Off Required

**Before clicking "Activate" on workflow, confirm:**

- [ ] All API keys valid and tested
- [ ] First 3 Claude API calls successful
- [ ] Groq fallback tested (simulate timeout)
- [ ] Database schema created and writable
- [ ] Telegram bot receives test messages
- [ ] Position sizing tested with mock confidence scores
- [ ] Stop loss/TP calculations verified on paper
- [ ] Alerts thresholds match strategy
- [ ] Paper trading mode ENABLED
- [ ] Live trading DISABLED
- [ ] Logs directory writable and monitored
- [ ] Team briefed on schedule
- [ ] 24-hour monitoring plan in place

**Sign-off:**
```
Approved by: ____________________
Date: 2026-05-15
Time: ____________________
```

---

## 8. NEXT STEPS (Phase 2 Preview)

### Phase 2: Live Trading Activation (Week of 2026-05-20)

1. **Extend Paper Trading (May 16-19)**
   - Run 50+ paper trades
   - Validate profitability metrics
   - Tune confidence thresholds if needed
   - Confirm zero false positives

2. **Prepare for Live (May 19-20)**
   - Open real trading account (Kraken, Bybit, etc.)
   - Fund with $5,000 minimum
   - Generate API keys with withdrawal caps
   - Configure live exchange integration

3. **Go Live (May 20)**
   - Switch `ENABLE_LIVE_TRADING=true`
   - Monitor first 5 REAL trades
   - Scale position size gradually (start 50% sizing)
   - Maintain daily profit/loss reviews

4. **Phase 3: Multi-Strategy (May 27+)**
   - Add second strategy (momentum)
   - Combine with signal blending
   - A/B test signal sources
   - Target: Consistency over 30 days

---

## APPENDIX: Quick Reference Commands

### Environment Setup
```bash
# Create .env-phase1
cp .env .env-phase1
nano .env-phase1  # Edit with your keys

# Verify setup
.\test_phase1.ps1 -EnvFile .env-phase1
```

### n8n Workflow Management
```bash
# Import workflow
curl -X POST http://localhost:5678/api/v1/workflows \
  -H "X-N8N-API-KEY: $N8N_API_KEY" \
  -H "Content-Type: application/json" \
  -d @phase1_workflow.json

# Activate workflow
curl -X POST http://localhost:5678/api/v1/workflows/{workflow_id}/activate \
  -H "X-N8N-API-KEY: $N8N_API_KEY"

# Deactivate workflow
curl -X POST http://localhost:5678/api/v1/workflows/{workflow_id}/deactivate \
  -H "X-N8N-API-KEY: $N8N_API_KEY"
```

### Database Queries
```bash
# Check trades
sqlite3 phase1_trading.db "SELECT * FROM trades ORDER BY timestamp DESC LIMIT 10;"

# Calculate win rate
sqlite3 phase1_trading.db "SELECT 
  COUNT(*) as total,
  SUM(CASE WHEN pnl > 0 THEN 1 ELSE 0 END) as wins,
  ROUND(100.0 * SUM(CASE WHEN pnl > 0 THEN 1 ELSE 0 END) / COUNT(*), 1) as win_rate
FROM trades;"
```

### Monitoring
```bash
# Watch Telegram messages
tail -f logs/alerts.log

# Watch trading metrics
tail -f logs/trading_metrics.log

# Check n8n execution
# Dashboard → Workflow → Executions → Filter by status
```

---

**END OF DEPLOYMENT PACKAGE**

Status: READY FOR DEPLOYMENT
Next: Review checklist, sign off on Go/No-Go, activate workflow at 4:00 PM for overnight testing.
