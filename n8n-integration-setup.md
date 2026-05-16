# N8N DIRECT ANTHROPIC API - SETUP & COPY-PASTE GUIDE

## STEP 1: ADD API KEYS TO N8N

### Option A: Via n8n UI (Easiest)

1. Open n8n Editor
2. Click **Settings** (gear icon) in top-right
3. Go to **Credentials**
4. Click **+ New**
5. Select **Generic Credentials** or create custom credential
6. Add:
   - **Credential Name:** Anthropic Keys
   - **Authentication Type:** Header Auth (or Custom)
   - **Key:** Authorization
   - **Value:** `Bearer sk-ant-v0-YOUR_KEY_HERE`
7. Click **Save**

Repeat for Groq if you want fallback enabled.

### Option B: Via Environment Variables (Docker/Railway)

```bash
# In your .env file or Railway dashboard
ANTHROPIC_API_KEY=sk-ant-v0-YOUR_KEY_HERE
GROQ_API_KEY=gsk_YOUR_GROQ_KEY_HERE
N8N_LOG_LEVEL=info
```

**For Railway (Recommended):**
```bash
railway variables set ANTHROPIC_API_KEY sk-ant-v0-YOUR_KEY_HERE
railway variables set GROQ_API_KEY gsk_YOUR_GROQ_KEY_HERE
railway deploy
```

---

## STEP 2: CREATE CODE NODE IN N8N

### 2.1 Add Code Node to Workflow

1. In n8n Editor, click **+** to add a node
2. Search for and select **Code** node
3. Select **JavaScript** (should be default)

### 2.2 Copy Full Integration Code

**Copy the entire contents of `n8n-direct-anthropic-api-integration.js`**

Paste into the Code node's editor. The code is production-ready with:
- Full error handling
- Anthropic + Groq fallback
- Logging
- Request validation
- Timeout handling

### 2.3 Save and Test

1. Click **Test**
2. Provide sample input (see Step 3)
3. Check output and logs

---

## STEP 3: TEST WITH SAMPLE INPUT

### Input Format (Copy This)

```json
{
  "marketContext": {
    "regime": "bull",
    "ohlcv": {
      "open": 42850,
      "high": 43200,
      "low": 42650,
      "close": 43100,
      "volume": 1250000
    },
    "previousSignals": [
      {
        "timestamp": "2026-05-15T10:00:00Z",
        "signal": "BUY",
        "confidence": 75
      }
    ]
  },
  "useHaiku": false
}
```

### Expected Output

```json
{
  "signal": "BUY",
  "confidence": 82,
  "reasoning": "Bullish momentum with support at 42650. RSI overbought but volume confirms.",
  "risk_level": "MEDIUM",
  "model_used": "sonnet",
  "input_tokens": 156,
  "processing_time_ms": 1240,
  "timestamp": "2026-05-15T14:32:15.847Z",
  "fallback_used": false,
  "metadata": {
    "provider": "anthropic",
    "stopReason": "end_turn"
  }
}
```

### Troubleshoot If It Fails

**Error: "ANTHROPIC_API_KEY not configured"**
- Go to Settings → Credentials → verify key is saved
- Or: Check environment variables are set (`echo $ANTHROPIC_API_KEY`)

**Error: "Invalid API key"**
- Verify key starts with `sk-ant-v0-`
- Get new key from https://console.anthropic.com

**Error: Timeout (after 3 seconds)**
- Try with `useHaiku: true` (faster model)
- Check network connectivity

**Success but weird signal (e.g., "signal": "BUY" with confidence 0)**
- This can happen if both APIs fail but Groq isn't configured
- Add GROQ_API_KEY or accept error responses

---

## STEP 4: INTEGRATE INTO WORKFLOW

### 4.1 Connect Data Source

```
[Your Market Data Node] 
         ↓
    [Code Node: Direct Anthropic API]
         ↓
  [Output: Trading Signal]
```

### 4.2 Map Input from Previous Node

In Code node, **Input** section:

```javascript
// If previous node outputs market data like:
// { regime: "bull", ohlcv: {...} }

// Map to expected format:
{
  "marketContext": $node.PreviousNodeName.json,
  "useHaiku": false
}
```

### 4.3 Use Output in Next Node

Code node returns an array with one object:

```javascript
// In next node, access signal via:
$node['Direct Anthropic API'].json[0].signal       // "BUY" | "SELL" | "HOLD"
$node['Direct Anthropic API'].json[0].confidence   // 0-100
$node['Direct Anthropic API'].json[0].risk_level   // "LOW" | "MEDIUM" | "HIGH"
$node['Direct Anthropic API'].json[0].model_used   // "sonnet" | "haiku" | "groq-mixtral"
$node['Direct Anthropic API'].json[0].fallback_used // true | false
```

### 4.4 Example: Feed to Trading Decision

```javascript
// In a downstream node (e.g., "Execute Trade")
const signal = $node['Direct Anthropic API'].json[0];

if (signal.signal === 'BUY' && signal.confidence >= 70) {
  return { action: 'BUY', amount: 100, reason: signal.reasoning };
} else if (signal.signal === 'SELL' && signal.confidence >= 70) {
  return { action: 'SELL', amount: 100, reason: signal.reasoning };
} else {
  return { action: 'HOLD', reason: 'Insufficient confidence' };
}
```

---

## STEP 5: CONFIGURE LOGGING (OPTIONAL)

### Enable Debug Logging

In n8n environment:

```bash
N8N_LOG_LEVEL=debug
```

This will output:
```
[DEBUG] Anthropic request { model: "claude-3-5-sonnet-20241022", maxTokens: 1024 }
[INFO] Anthropic API success { signal: "BUY", confidence: 82, tokens: 156, time: 1240 }
```

### Save Logs to File (Optional)

Add to Code node at the end:

```javascript
// At the top of the Code node (after return statement):
async function logToFile(result) {
  const fs = require('fs');
  const logEntry = JSON.stringify({
    timestamp: new Date().toISOString(),
    ...result
  }) + '\n';
  fs.appendFileSync('/tmp/n8n-anthropic.log', logEntry);
}
```

---

## STEP 6: PERFORMANCE TUNING

### Option A: Speed (Use Haiku Model)

```json
{
  "marketContext": {...},
  "useHaiku": true  // ← Use Haiku for faster responses
}
```

**Trade-off:**
- Faster: 400-700ms vs 800-1200ms
- Cheaper: 3x cost reduction
- Slightly lower quality

### Option B: Cost Optimization

```javascript
// Batch multiple signals in one request (modify system prompt)
const payload = {
  "marketContext": [
    { regime: "bull", ... },
    { regime: "bear", ... },
    { regime: "sideways", ... }
  ]
};

// Return array of signals (reduces API calls 3x)
```

### Option C: Fallback Preference

```javascript
// If Groq API is faster/cheaper in your region:
const tryGroqFirst = true;

if (tryGroqFirst) {
  // Call Groq → Anthropic (reverse order)
  // Modify code to swap API call order
}
```

---

## STEP 7: ERROR HANDLING PATTERNS

### Pattern 1: Retry on Failure

```javascript
// In n8n workflow (add Error Handling node):
// If "Direct Anthropic API" code node fails:

async function retryWithBackoff(maxRetries = 3) {
  for (let i = 0; i < maxRetries; i++) {
    try {
      return await callAnthropicAPI();
    } catch (error) {
      if (i < maxRetries - 1) {
        await sleep(Math.pow(2, i) * 1000); // 1s, 2s, 4s
      }
    }
  }
  throw error;
}
```

### Pattern 2: Fallback to Manual Signal

```javascript
// If both APIs fail, use human trader input
const signal = $node['Direct Anthropic API'].json[0];

if (signal.error) {
  // Ask human for signal via webhook
  return {
    action: 'AWAIT_MANUAL_SIGNAL',
    reason: 'API unavailable',
    error: signal.error.message
  };
}
```

### Pattern 3: Alert on High Confidence Only

```javascript
const signal = $node['Direct Anthropic API'].json[0];

if (signal.confidence < 50) {
  return { skip: true, reason: 'Low confidence signal' };
}

// Only trade if confidence >= 50
```

---

## STEP 8: MONITORING & ALERTS

### Track Success Rate

```javascript
// In a separate workflow, run daily:
// [Every 24 hours]
//   → Query all signals from past 24h
//   → Calculate success rate
//   → Alert if < 95%

const successRate = successfulSignals / totalSignals;
if (successRate < 0.95) {
  sendAlert(`Signal success rate: ${(successRate * 100).toFixed(1)}%`);
}
```

### Monitor Costs

```javascript
// In daily report:
const signals = getSignalsFromPast24h();
const totalInputTokens = signals.reduce((sum, s) => sum + s.input_tokens, 0);

const sonetCost = (totalInputTokens / 1_000_000) * 3; // $3 per 1M input tokens
const haikuCost = (totalInputTokens / 1_000_000) * 0.8; // $0.8 per 1M input tokens

console.log(`24h Cost (Sonnet): $${sonetCost.toFixed(2)}`);
console.log(`24h Cost (Haiku): $${haikuCost.toFixed(2)}`);
```

---

## STEP 9: PRODUCTION CHECKLIST

Before deploying to production, verify:

- [ ] ANTHROPIC_API_KEY is set and valid
- [ ] GROQ_API_KEY is set (for fallback)
- [ ] N8N_LOG_LEVEL is "info" or "debug"
- [ ] Code node has full integration code pasted
- [ ] Test input runs successfully and produces valid output
- [ ] Fallback logic works (test by invalidating Anthropic key)
- [ ] Logging is enabled and logs are accessible
- [ ] Timeout is set < 3 seconds (it's built-in)
- [ ] Error responses include HOLD signal (safe default)
- [ ] API costs are acceptable for your volume
- [ ] Security: API keys not exposed in logs or error messages
- [ ] Documentation: Team knows about fallback behavior
- [ ] Monitoring: Alerts set for API failures

---

## STEP 10: QUICK REFERENCE

### Change Model to Haiku

In workflow input:
```json
{ "useHaiku": true }
```

### Check If Fallback Was Used

```javascript
$node['Code'].json[0].fallback_used  // true if Groq was called
$node['Code'].json[0].model_used     // "haiku" | "sonnet" | "groq-mixtral"
```

### Get Cost for Signal

```javascript
const input_tokens = $node['Code'].json[0].input_tokens;
const cost_cents = (input_tokens / 1_000_000) * 300; // Sonnet: $3/MTok
```

### Extract Reasoning for Audit

```javascript
const reasoning = $node['Code'].json[0].reasoning;
// Use in logging/audit trail
```

---

## SUPPORT & DEBUGGING

### Enable Full Debug Output

```bash
# In n8n startup
export N8N_LOG_LEVEL=debug
export NODE_DEBUG=anthropic,groq,fetch
```

### Test API Key Directly

```bash
# Test Anthropic key
curl -X POST https://api.anthropic.com/v1/messages \
  -H "x-api-key: sk-ant-v0-YOUR_KEY" \
  -H "anthropic-version: 2023-06-01" \
  -H "content-type: application/json" \
  -d '{"model": "claude-3-5-haiku-20241022", "max_tokens": 10, "messages": [{"role": "user", "content": "test"}]}'

# Should return: 200 OK with response
```

### View n8n Logs

```bash
# Docker
docker logs n8n-container | grep "Direct Anthropic"

# Kubernetes
kubectl logs -f deployment/n8n | grep "Anthropic"
```

---

## CONTACT & SUPPORT

- **Anthropic API Issues:** https://support.anthropic.com
- **n8n Issues:** https://community.n8n.io
- **Groq API Issues:** https://console.groq.com/support
- **This Integration:** See `/DIRECT-ANTHROPIC-API-GUIDE.md`

---

**Last Updated:** 2026-05-15  
**Status:** Production-Ready  
**Version:** 1.0
