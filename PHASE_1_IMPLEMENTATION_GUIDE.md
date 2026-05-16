# PHASE 1 IMPLEMENTATION GUIDE
**Step-by-Step Instructions for Deployment**

---

## PRE-DEPLOYMENT (30 minutes before Hour 1)

### Step 1: Gather All Credentials

Before starting, have these ready:
- Anthropic API key (from https://console.anthropic.com/account/keys)
- Groq API key (from https://console.groq.com/keys)
- Telegram bot token (from @BotFather on Telegram)
- Telegram chat ID (from https://api.telegram.org/botTOKEN/getMe)
- n8n API key (from n8n Settings → API)
- n8n instance URL (typically http://localhost:5678)

### Step 2: Backup Current Configuration

```bash
cd C:\Users\Gelson\Downloads\Jarvis
Copy-Item .env .env.backup-2026-05-15
git add .env.backup-2026-05-15
git commit -m "backup: Pre-Phase 1 deployment environment"
```

### Step 3: Create Phase 1 Environment File

```bash
# Copy template
Copy-Item .env .env-phase1

# Edit with your credentials
notepad .env-phase1
```

Fill in these sections:
```
ANTHROPIC_API_KEY=sk-ant-v1-XXXXX...
GROQ_API_KEY=gsk_XXXXX...
TELEGRAM_BOT_TOKEN=123456:XXXXX
YOUR_TELEGRAM_CHAT_ID=123456789
N8N_API_KEY=n8n_XXXXX
N8N_BASE_URL=http://localhost:5678
```

---

## HOUR 1: ENVIRONMENT VERIFICATION (9:00 AM - 10:00 AM)

### 1.1 Validate .env-phase1

```bash
# Check file exists
Test-Path .env-phase1  # Should return True

# Verify no empty values
$env_vars = Get-Content .env-phase1 | Where-Object { $_ -and -not $_.StartsWith("#") }
$env_vars | Where-Object { $_.Contains("=") } | ForEach-Object {
    $key, $value = $_ -split "="
    if (-not $value -or $value.Trim() -eq "") {
        Write-Host "MISSING: $key" -ForegroundColor Red
    }
}
```

### 1.2 Test Anthropic API Key

```bash
$key = "sk-ant-v1-XXXXX..."  # Your key
$response = Invoke-WebRequest -Uri "https://api.anthropic.com/v1/models" `
    -Headers @{ "Authorization" = "Bearer $key" } `
    -ErrorAction Stop

if ($response.StatusCode -eq 200) {
    Write-Host "SUCCESS: Anthropic API key valid" -ForegroundColor Green
    $models = $response.Content | ConvertFrom-Json
    Write-Host "Available models: $($models.data.Count)" -ForegroundColor Cyan
}
```

**Expected output:**
```
SUCCESS: Anthropic API key valid
Available models: 8
```

### 1.3 Test Groq API Key

```bash
$key = "gsk_XXXXX..."  # Your key
$body = @{
    model = "mixtral-8x7b-32768"
    messages = @(@{ role = "user"; content = "test" })
    max_tokens = 10
} | ConvertTo-Json

$response = Invoke-WebRequest -Uri "https://api.groq.com/openai/v1/chat/completions" `
    -Method POST `
    -Headers @{ 
        "Authorization" = "Bearer $key"
        "Content-Type" = "application/json" 
    } `
    -Body $body `
    -ErrorAction Stop

if ($response.StatusCode -eq 200) {
    Write-Host "SUCCESS: Groq API key valid" -ForegroundColor Green
}
```

### 1.4 Create Database

```bash
# Setup SQLite database
.\setup_phase1_db.ps1 -DbPath "./phase1_trading.db"

# Verify
Test-Path phase1_trading.db  # Should return True
```

### 1.5 Test Telegram Bot

```bash
$token = "123456:XXXXX"
$chatId = "123456789"

$response = Invoke-WebRequest -Uri "https://api.telegram.org/bot$token/sendMessage" `
    -Method POST `
    -ContentType "application/json" `
    -Body (@{ chat_id = $chatId; text = "Phase 1 deployment test" } | ConvertTo-Json)

if ($response.StatusCode -eq 200) {
    Write-Host "SUCCESS: Telegram bot working" -ForegroundColor Green
}
```

**Verification Checklist for Hour 1:**
- [ ] .env-phase1 created with all keys
- [ ] Anthropic API key returns 200 OK
- [ ] Groq API key returns 200 OK
- [ ] Database created at ./phase1_trading.db
- [ ] Telegram test message received
- [ ] All 5 checks passing

---

## HOUR 2: DEPLOY CLAUDE INTEGRATION NODE (10:00 AM - 11:00 AM)

### 2.1 Open n8n Dashboard

1. Navigate to http://localhost:5678
2. Click "New Workflow"
3. Name it: "Phase 1 Trading — Paper Trading System"

### 2.2 Add Cron Trigger Node

1. Click "+" → Search "Cron"
2. Select "Cron" node
3. Configure:
   - Mode: "Every hour"
   - Hour: "Every hour"
   - Minute: "0"
4. Click "Save"

**Verification:**
- [ ] Node shows "Trigger - Every Hour"

### 2.3 Add HTTP Request Node (Fetch Market Data)

1. From Cron node, click "+ Add node"
2. Search "HTTP Request"
3. Configure:
   - **Method:** GET
   - **URL:** `https://api.coingecko.com/api/v3/simple/price?ids=bitcoin,ethereum&vs_currencies=usd&include_market_cap=true&include_24hr_vol=true`
   - **Authentication:** None
4. Click "Test this node" button

**Expected Response:**
```json
{
  "bitcoin": {
    "usd": 42000,
    "usd_market_cap": 820000000000,
    "usd_24h_vol": 25000000000
  },
  "ethereum": {
    "usd": 2500,
    "usd_market_cap": 300000000000,
    "usd_24h_vol": 10000000000
  }
}
```

**Verification Checklist:**
- [ ] Node executes without error
- [ ] Response contains bitcoin and ethereum prices
- [ ] Market cap and volume data included

### 2.4 Add Claude Direct API Node

1. Click "+ Add node"
2. Search "HTTP Request"
3. Name it: "Claude Direct API"
4. Configure:
   ```
   Method: POST
   URL: https://api.anthropic.com/v1/messages
   Authentication: Bearer Token
   Token: [Use your ANTHROPIC_API_KEY]
   
   Body (JSON):
   {
     "model": "claude-3-5-haiku-20241022",
     "max_tokens": 1024,
     "system": "You are a crypto trading signal analyzer. Respond with ONLY valid JSON (no markdown): {\"signal\": \"BUY\"|\"SELL\"|\"HOLD\", \"confidence\": 0-1, \"reasoning\": \"explanation\"}",
     "messages": [
       {
         "role": "user",
         "content": "Analyze this market data for BTC: Price {{$json.bitcoin.usd}}, Volume {{$json.bitcoin.usd_24h_vol}}, Market cap {{$json.bitcoin.usd_market_cap}}. Provide trading signal."
       }
     ]
   }
   ```
5. **Critical:** Set timeout to 5000ms (5 seconds)
   - Click "..." → "Additional Options" → "Timeout (ms)" → 5000

6. Click "Test this node"

**Expected Response (from Claude):**
```json
{
  "content": [
    {
      "type": "text",
      "text": "{\"signal\": \"BUY\", \"confidence\": 0.73, \"reasoning\": \"Volume increasing with bullish momentum\"}"
    }
  ]
}
```

**Verification Checklist:**
- [ ] Node returns HTTP 200
- [ ] Response includes `content[0].text` with JSON
- [ ] JSON parses as valid (can see signal, confidence, reasoning)
- [ ] Execution time logged (should be 300-1000ms)

### 2.5 Parse Claude Response

1. Click "+ Add node" from Claude node
2. Search "Code"
3. Name it: "Parse Claude Response"
4. Paste code:
   ```javascript
   // Extract and parse JSON from Claude response
   const text = $node['Claude Direct API'].json.content[0].text;
   
   try {
     // Try to parse as JSON directly
     const parsed = JSON.parse(text);
     return {
       signal: parsed.signal || 'HOLD',
       confidence: parseFloat(parsed.confidence) || 0.5,
       reasoning: parsed.reasoning || 'No reasoning provided'
     };
   } catch (e) {
     // Fallback: return HOLD
     return {
       signal: 'HOLD',
       confidence: 0.5,
       reasoning: 'Failed to parse Claude response: ' + text.substring(0, 100)
     };
   }
   ```
5. Click "Test this node"

**Expected Output:**
```json
{
  "signal": "BUY",
  "confidence": 0.73,
  "reasoning": "Volume increasing with bullish momentum"
}
```

**Verification Checklist:**
- [ ] Parses Claude response successfully
- [ ] Returns signal, confidence, reasoning
- [ ] No parsing errors

### 2.6 Add Error Handling

1. Click on Claude Direct API node
2. Click "..." → "Continue on Error"
3. This allows the workflow to catch Claude errors and proceed to Groq

**Verification Checklist:**
- [ ] Claude node shows "Continue on Error" enabled

### 2.7 Test Mock Success Path

1. Open Cron trigger node
2. Click "Test this node"
3. Watch execution flow:
   - Cron fires
   - Market data fetched
   - Claude API called
   - Response parsed
   - Should complete without errors

**Expected Execution Time:** 2-3 seconds

**Verification Checklist:**
- [ ] All nodes execute in sequence
- [ ] Final output contains: signal, confidence, reasoning
- [ ] No errors in execution log
- [ ] Execution time reasonable (< 5 seconds)

---

## HOUR 3: DEPLOY GROQ FALLBACK NODE (11:00 AM - 12:00 PM)

### 3.1 Add Groq Fallback Node (to error path)

1. Click on Claude Direct API node
2. In the error connection, click "+" to add a node
3. Search "HTTP Request"
4. Name it: "Groq Fallback API"
5. Configure:
   ```
   Method: POST
   URL: https://api.groq.com/openai/v1/chat/completions
   Authentication: Bearer Token
   Token: [Use your GROQ_API_KEY]
   
   Body (JSON):
   {
     "model": "mixtral-8x7b-32768",
     "temperature": 0.7,
     "max_tokens": 500,
     "messages": [
       {
         "role": "system",
         "content": "Respond with ONLY valid JSON: {\"signal\": \"BUY\"|\"SELL\"|\"HOLD\", \"confidence\": 0.0-1.0}"
       },
       {
         "role": "user",
         "content": "Quick trade signal analysis: {{$json.bitcoin.usd}}"
       }
     ]
   }
   ```
6. Set timeout to 5000ms

### 3.2 Parse Groq Response

1. Click "+" from Groq node
2. Search "Code"
3. Name it: "Parse Groq Response"
4. Paste code:
   ```javascript
   const text = $node['Groq Fallback API'].json.choices[0].message.content;
   
   try {
     const parsed = JSON.parse(text);
     return {
       signal: parsed.signal || 'HOLD',
       confidence: parseFloat(parsed.confidence) || 0.4,
       source: 'Groq'
     };
   } catch (e) {
     return {
       signal: 'HOLD',
       confidence: 0.3,
       source: 'Groq (fallback)'
     };
   }
   ```

### 3.3 Merge Claude and Groq Paths

1. From "Parse Claude Response" node, click "+"
2. Search "Code"
3. Name it: "Signal Selection"
4. Paste code:
   ```javascript
   // Use Claude if available, otherwise Groq
   const claudeOutput = $node['Parse Claude Response'].json;
   const groqOutput = $node['Parse Groq Response'].json;
   
   // If Claude executed successfully, use it; otherwise use Groq
   if (claudeOutput) {
     return {
       ...claudeOutput,
       source: 'Claude',
       fallback_used: false
     };
   } else if (groqOutput) {
     return {
       ...groqOutput,
       fallback_used: true
     };
   } else {
     return {
       signal: 'HOLD',
       confidence: 0.3,
       source: 'Default',
       fallback_used: true
     };
   }
   ```

### 3.4 Test Claude Success Path

1. Click "Test this node" on the Cron trigger
2. Watch execution:
   - Should use Claude node
   - Skip Groq node
   - Final output from Claude
3. Verify Groq was NOT called

**Verification Checklist:**
- [ ] Claude node executes and succeeds
- [ ] Groq node skipped
- [ ] Final output from Claude path
- [ ] `fallback_used: false` in output

### 3.5 Test Groq Fallback Path

1. Edit Claude Direct API node
2. Change URL to: `https://api.anthropic.com/v1/BROKEN_ENDPOINT`
3. Click "Test" on Cron trigger
4. Watch execution:
   - Claude node fails (timeout or 404)
   - Error caught
   - Groq node triggers
   - Final output from Groq

**Verification Checklist:**
- [ ] Claude node times out after 5 seconds
- [ ] Error is caught (no workflow failure)
- [ ] Groq node executes
- [ ] Final output from Groq path
- [ ] `fallback_used: true` in output

### 3.6 Fix Claude Node

1. Change Claude URL back to: `https://api.anthropic.com/v1/messages`
2. Click "Test" again to verify it works

**Verification Checklist:**
- [ ] Claude node restored and working
- [ ] Both paths tested and working

---

## HOUR 4: DEPLOY RISK MANAGEMENT NODES (12:00 PM - 1:00 PM)

### 4.1 Add Signal Blending Node

1. From "Signal Selection" node, click "+"
2. Search "Code"
3. Name it: "Signal Blending"
4. Paste code:
   ```javascript
   const { signal, confidence } = inputs[0];
   
   // For Phase 1, single signal source
   // In future: blend multiple signals with weights
   const blended = {
     signal: signal,
     confidence: confidence,
     components: {
       primary_source: signal
     }
   };
   
   return blended;
   ```

### 4.2 Add Kelly Gate (Position Sizing)

1. From "Signal Blending" node, click "+"
2. Search "Code"
3. Name it: "Kelly Gate"
4. Paste code:
   ```javascript
   const { signal, confidence } = inputs[0];
   const initialBalance = 50000;
   const maxRiskPerTrade = 1000;  // 2% of $50k
   const maxPositionPercent = 0.20; // 20% max
   
   // Kelly formula: f = 2*w - 1, where w = win probability
   // Simplified: f = (2*confidence - 1) / 2, capped at 0.25
   const kellyRaw = (2 * confidence - 1) / 2;
   const kellyFraction = Math.min(0.25, Math.max(0, kellyRaw * 0.5));
   
   const positionSize = initialBalance * kellyFraction;
   const cappedPosition = Math.min(positionSize, initialBalance * maxPositionPercent);
   const riskAmount = Math.min(cappedPosition * 0.02, maxRiskPerTrade);
   
   return {
     signal,
     confidence,
     positionSize: cappedPosition,
     riskAmount,
     kellyFraction,
     approved: signal !== 'HOLD' && confidence > 0.55
   };
   ```
5. Click "Test this node"

**Expected Output (sample):**
```json
{
  "signal": "BUY",
  "confidence": 0.73,
  "positionSize": 7300,
  "riskAmount": 146,
  "kellyFraction": 0.146,
  "approved": true
}
```

**Verification Checklist:**
- [ ] Position size <= $10,000 (20% of $50k)
- [ ] Risk amount <= $1,000
- [ ] Kelly fraction <= 0.25
- [ ] Signal with confidence < 0.55 returns `approved: false`
- [ ] HOLD signals return `approved: false`

### 4.3 Add Stop Loss / Take Profit Calculator

1. From "Kelly Gate" node, click "+"
2. Search "Code"
3. Name it: "Stop Loss & TP Calc"
4. Paste code:
   ```javascript
   const { signal, confidence, positionSize, riskAmount, approved } = inputs[0];
   const currentPrice = inputs[0].currentPrice || 42000;  // Mock price
   
   if (!approved || signal === 'HOLD') {
     return {
       signal: 'HOLD',
       stopLoss: null,
       takeProfit: null,
       reason: 'Trade not approved or HOLD signal'
     };
   }
   
   // For BUY: SL below, TP above
   // For SELL: SL above, TP below
   // Risk distance = riskAmount / units
   
   const units = positionSize / currentPrice;
   const stopLossDistance = riskAmount / units;
   const takeProfitDistance = stopLossDistance * 2; // 1:2 risk/reward
   
   const stopLoss = signal === 'BUY' 
     ? currentPrice - stopLossDistance 
     : currentPrice + stopLossDistance;
   
   const takeProfit = signal === 'BUY' 
     ? currentPrice + takeProfitDistance 
     : currentPrice - takeProfitDistance;
   
   return {
     signal,
     confidence,
     currentPrice,
     units,
     stopLoss: parseFloat(stopLoss.toFixed(2)),
     takeProfit: parseFloat(takeProfit.toFixed(2)),
     riskRewardRatio: 1 / 2,
     positionSize,
     riskAmount
   };
   ```
5. Click "Test this node"

**Expected Output (sample BUY):**
```json
{
  "signal": "BUY",
  "confidence": 0.73,
  "currentPrice": 42000,
  "units": 0.1738,
  "stopLoss": 41915.96,
  "takeProfit": 42168.04,
  "riskRewardRatio": 0.5,
  "positionSize": 7300,
  "riskAmount": 146
}
```

**Verification Checklist:**
- [ ] BUY: SL < current price < TP
- [ ] SELL: TP < current price < SL
- [ ] TP distance = 2x SL distance
- [ ] All price levels rounded to 2 decimals
- [ ] HOLD signals return nulls for SL/TP

### 4.4 Test Risk Management Chain

1. From Cron trigger, click "Test this node"
2. Watch full execution:
   - Signal generated by Claude/Groq
   - Confidence parsed
   - Kelly fraction calculated
   - Position size determined
   - Stop loss / TP calculated
3. Verify each step produces expected output

**Verification Checklist:**
- [ ] All 4 nodes execute
- [ ] Position size reasonable (< $10k)
- [ ] Risk amount reasonable (< $1k)
- [ ] Stop loss below entry (BUY)
- [ ] Take profit above stop loss

---

## HOUR 5: DEPLOY MONITORING NODES (1:00 PM - 2:00 PM)

### 5.1 Add Metrics Collection Node

1. From "Stop Loss & TP Calc" node, click "+"
2. Search "Code"
3. Name it: "Metrics Collection"
4. Paste code:
   ```javascript
   const { signal, confidence, positionSize, stopLoss, takeProfit } = inputs[0];
   
   const metrics = {
     timestamp: new Date().toISOString(),
     signal,
     confidence,
     positionSize: Math.round(positionSize),
     stopLoss: stopLoss ? parseFloat(stopLoss.toFixed(2)) : null,
     takeProfit: takeProfit ? parseFloat(takeProfit.toFixed(2)) : null,
     tradingHour: new Date().getHours(),
     dayOfWeek: new Date().getDay(),
     status: signal !== 'HOLD' ? 'ACTIVE' : 'INACTIVE'
   };
   
   return metrics;
   ```
5. Click "Test this node"

**Expected Output:**
```json
{
  "timestamp": "2026-05-15T14:00:00.000Z",
  "signal": "BUY",
  "confidence": 0.73,
  "positionSize": 7300,
  "stopLoss": 41915.96,
  "takeProfit": 42168.04,
  "tradingHour": 14,
  "dayOfWeek": 3,
  "status": "ACTIVE"
}
```

### 5.2 Add Alert Thresholds Node

1. From "Metrics Collection" node, click "+"
2. Search "Code"
3. Name it: "Alert Thresholds"
4. Paste code:
   ```javascript
   const { signal, confidence, positionSize, riskAmount } = inputs[0];
   const alerts = [];
   
   // STRONG BUY/SELL alerts (confidence > 0.65)
   if (signal === 'BUY' && confidence > 0.65) {
     alerts.push({
       level: 'STRONG',
       type: 'BUY',
       confidence,
       message: `🚀 STRONG BUY - Confidence: ${(confidence*100).toFixed(0)}%`
     });
   } else if (signal === 'BUY' && confidence > 0.55) {
     alerts.push({
       level: 'WEAK',
       type: 'BUY',
       confidence,
       message: `📈 WEAK BUY - Confidence: ${(confidence*100).toFixed(0)}%`
     });
   }
   
   if (signal === 'SELL' && confidence > 0.65) {
     alerts.push({
       level: 'STRONG',
       type: 'SELL',
       confidence,
       message: `📉 STRONG SELL - Confidence: ${(confidence*100).toFixed(0)}%`
     });
   } else if (signal === 'SELL' && confidence > 0.55) {
     alerts.push({
       level: 'WEAK',
       type: 'SELL',
       confidence,
       message: `⚠️ WEAK SELL - Confidence: ${(confidence*100).toFixed(0)}%`
     });
   }
   
   // Risk warning
   if (riskAmount > 500) {
     alerts.push({
       level: 'WARNING',
       type: 'OVERSIZED_RISK',
       message: `⚠️ OVERSIZED RISK - Position: $${Math.round(positionSize)}`
     });
   }
   
   return {
     alerts,
     shouldNotify: alerts.length > 0,
     alertCount: alerts.length
   };
   ```
5. Click "Test this node"

**Expected Output (sample):**
```json
{
  "alerts": [
    {
      "level": "STRONG",
      "type": "BUY",
      "confidence": 0.73,
      "message": "🚀 STRONG BUY - Confidence: 73%"
    }
  ],
  "shouldNotify": true,
  "alertCount": 1
}
```

### 5.3 Add Telegram Notification Node

1. From "Alert Thresholds" node, click "+"
2. Search "Telegram"
3. Configure:
   - **Bot Token:** [Use TELEGRAM_BOT_TOKEN from .env]
   - **Chat ID:** [Use YOUR_TELEGRAM_CHAT_ID from .env]
   - **Message:** 
     ```
     {{$json.alerts[0].message}}
     Position: ${{$node['Kelly Gate'].json.positionSize}}
     Stop Loss: {{$node['Stop Loss & TP Calc'].json.stopLoss}}
     Take Profit: {{$node['Stop Loss & TP Calc'].json.takeProfit}}
     ```
4. **Add conditional:** Only send if `shouldNotify === true`
   - Click "..." → "Add Condition"
   - Field: `shouldNotify`
   - Equals: `true`

### 5.4 Test Alert System

1. Set confidence to 0.73 (triggers STRONG alert)
2. Click "Test" on Alert Thresholds node
3. Verify:
   - Alert generated
   - Telegram message sent to your chat
   - Message formatted correctly

**Verification Checklist:**
- [ ] Alert generated for confidence > 0.65
- [ ] Telegram message received
- [ ] Message includes position, SL, TP
- [ ] Alert not sent for confidence < 0.55
- [ ] Risk warnings trigger for large positions

---

## HOUR 6: DEPLOY PROFITABILITY TRACKING (2:00 PM - 3:00 PM)

### 6.1 Add Database Insert Node

1. From "Alert Thresholds" node, click "+"
2. Search "SQLite"
3. Configure:
   - **Database file:** `./phase1_trading.db`
   - **Query:** INSERT
   ```sql
   INSERT INTO trades (
     timestamp,
     signal,
     signal_source,
     confidence,
     position_size,
     stop_loss,
     take_profit,
     status
   ) VALUES (
     ?,
     ?,
     ?,
     ?,
     ?,
     ?,
     ?,
     'OPEN'
   )
   ```
   - **Values:**
     ```
     {{$json.timestamp}}
     {{$json.signal}}
     {{$json.signal_source || 'Claude'}}
     {{$json.confidence}}
     {{$json.positionSize}}
     {{$json.stopLoss}}
     {{$json.takeProfit}}
     ```

### 6.2 Add Daily Metrics Node (runs once per day)

1. From "Database Insert" node, click "+"
2. Search "Code"
3. Name it: "Daily Metrics Calculator"
4. Paste code:
   ```javascript
   // This would be called daily to calculate metrics
   // For Phase 1, just prepare the structure
   
   return {
     date: new Date().toISOString().split('T')[0],
     metricsReady: true,
     message: 'Metrics will be calculated daily'
   };
   ```

### 6.3 Add Profitability Status Node

1. From "Daily Metrics Calculator" node, click "+"
2. Search "Code"
3. Name it: "Profitability Status"
4. Paste code:
   ```javascript
   // Check current profitability status
   // In live mode, this would query the database
   
   return {
     status: 'MONITORING',
     tradesLogged: true,
     databaseReady: true,
     nextMetricsUpdate: new Date(Date.now() + 24*60*60*1000).toISOString()
   };
   ```

### 6.4 Test Database Integration

1. Click "Test" on SQLite node
2. Verify:
   - No errors
   - Rows inserted
3. Check database:
   ```bash
   sqlite3 phase1_trading.db "SELECT COUNT(*) FROM trades;"
   ```
   Should return: `1`

**Verification Checklist:**
- [ ] Trade record inserted into database
- [ ] Timestamp recorded
- [ ] Signal, confidence, position size stored
- [ ] Stop loss and take profit recorded
- [ ] Status set to 'OPEN'

---

## HOUR 7: ACTIVATE WORKFLOW + PAPER TRADING (3:00 PM - 4:00 PM)

### 7.1 Save and Name Workflow

1. Click "Save" in top right
2. Name: "Phase 1 Trading — Paper Trading System"
3. Click "Save" to confirm

### 7.2 Test Full Workflow

1. Click "Test this node" on the Cron trigger
2. Watch complete execution from start to finish:
   - Cron fires
   - Market data fetched
   - Claude signal generated
   - Response parsed
   - Risk management calculated
   - Alerts generated
   - Telegram message sent
   - Database insert completed

**Expected Execution Time:** 3-5 seconds

**Verification Checklist:**
- [ ] All 12+ nodes execute without error
- [ ] Final output includes all required fields
- [ ] Database insert succeeds
- [ ] Telegram alert received
- [ ] No orphaned paths

### 7.3 Enable Cron Trigger

1. Click on the Cron trigger node
2. Ensure enabled (toggle ON)
3. Set schedule to: Every hour at minute 0

### 7.4 Verify Paper Trading Mode

1. Check .env-phase1:
   ```
   ENABLE_LIVE_TRADING=false
   PAPER_TRADING_MODE=true
   ```
2. Verify database path:
   ```
   DB_PATH=./phase1_trading.db
   ```

### 7.5 Activate Workflow

1. Click "Activate" button in top right
2. Confirm activation
3. Watch for green "Active" indicator
4. Workflow will now run every hour

**Verification Checklist:**
- [ ] Workflow shows "Active" status
- [ ] Cron trigger enabled
- [ ] Paper trading mode confirmed
- [ ] Database path correct
- [ ] No real trading enabled

### 7.6 Monitor First Execution

1. Wait for next hour marker (or manually trigger)
2. Click "Executions" tab
3. Watch first execution:
   - Should complete in 3-5 seconds
   - No errors
   - Telegram alert received
   - Database insert successful

**Verification Checklist:**
- [ ] First execution completed successfully
- [ ] Telegram alert sent
- [ ] Trade recorded in database
- [ ] P&L not yet calculated (trade still open)

### 7.7 Enable Dashboard Monitoring

1. Create simple monitoring query:
   ```bash
   # Check latest trade
   sqlite3 phase1_trading.db "SELECT timestamp, signal, confidence, position_size FROM trades ORDER BY timestamp DESC LIMIT 1;"
   
   # Check today's trades
   sqlite3 phase1_trading.db "SELECT COUNT(*), signal FROM trades WHERE DATE(timestamp) = DATE('now') GROUP BY signal;"
   ```

2. Set up alerts for monitoring:
   - Check database every hour
   - Verify trade was recorded
   - Verify no errors in execution

---

## VERIFICATION CHECKLIST FOR GO/NO-GO

### All Systems Ready? (Check all boxes)

- [ ] API Keys tested and valid (Hour 1)
- [ ] Claude integration deployed (Hour 2)
- [ ] Groq fallback working (Hour 3)
- [ ] Risk management calculated (Hour 4)
- [ ] Alerts generating and sending (Hour 5)
- [ ] Database recording trades (Hour 6)
- [ ] Workflow activated and running (Hour 7)
- [ ] Paper trading mode enabled
- [ ] Live trading disabled
- [ ] First trade executed successfully
- [ ] Telegram alerts working
- [ ] Logs accessible and readable
- [ ] Team briefed and monitoring plan in place

### GO/NO-GO DECISION

```
Approved by: ________________________
Date: 2026-05-15
Time: ________________________
Status: GO / NO-GO (circle one)
```

---

## NEXT: MONITOR OVERNIGHT

After activation at 4:00 PM:

1. **Overnight (4 PM - 8 AM next day)**
   - Workflow runs every hour (12 executions)
   - Monitor execution logs
   - Verify each database insert
   - Check Telegram alerts

2. **First Thing Tomorrow Morning (8 AM)**
   - Review all 12 overnight trades
   - Check win rate and P&L
   - Verify no errors in logs
   - Confirm paper trading accuracy

3. **By 10 AM Tomorrow**
   - Generate first profitability report
   - Confirm all systems stable
   - Ready for Phase 2 discussions

---

**END OF IMPLEMENTATION GUIDE**
