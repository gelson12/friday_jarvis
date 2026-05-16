# QUICK REFERENCE CARD — DIRECT ANTHROPIC API FOR N8N

**Print this page or save to phone for instant lookup during implementation**

---

## SETUP (5 MIN)

### Step 1: Get API Keys
```
Anthropic: https://console.anthropic.com → Copy key (starts sk-ant-v0-)
Groq:      https://console.groq.com      → Copy key (optional, for fallback)
```

### Step 2: Add to n8n
```
Settings → Credentials → New → Generic Credentials
  Key: ANTHROPIC_API_KEY
  Value: sk-ant-v0-YOUR_KEY
Save
```

### Step 3: Create Code Node
```
+ Node → Code → JavaScript
Paste: n8n-direct-anthropic-api-integration.js (entire file)
Test
```

### Step 4: Test Input
```json
{
  "marketContext": {
    "regime": "bull",
    "ohlcv": { "close": 43100 }
  },
  "useHaiku": false
}
```

### Step 5: Expected Output
```json
{
  "signal": "BUY",
  "confidence": 82,
  "risk_level": "MEDIUM",
  "fallback_used": false
}
```

---

## MODEL SELECTION

| Need | Model | Latency | Cost | Use Case |
|------|-------|---------|------|----------|
| **Quality** | Sonnet | 1000ms | $0.0005 | Default for trading |
| **Speed** | Haiku | 500ms | $0.0001 | High-frequency signals |
| **Fallback** | Groq | 350ms | Free | When Anthropic fails |

### Change Model
```javascript
// In workflow input:
useHaiku: true   // → Switch to Haiku (faster)
useHaiku: false  // → Use Sonnet (default, quality)
```

---

## ACCESSING OUTPUT

### In Next Node
```javascript
// Access the response:
$node['Code Node Name'].json[0].signal       // "BUY" | "SELL" | "HOLD"
$node['Code Node Name'].json[0].confidence   // 0-100
$node['Code Node Name'].json[0].risk_level   // "LOW" | "MEDIUM" | "HIGH"
$node['Code Node Name'].json[0].fallback_used // true | false (Groq was used)
$node['Code Node Name'].json[0].reasoning    // Why the signal was generated
$node['Code Node Name'].json[0].model_used   // Which model: sonnet, haiku, groq-mixtral
```

### Example: Trade Only High-Confidence
```javascript
const signal = $node['Code Node Name'].json[0];

if (signal.confidence >= 70 && signal.error === undefined) {
  return {
    action: signal.signal,  // BUY, SELL, or HOLD
    confidence: signal.confidence,
    reason: signal.reasoning
  };
} else {
  return { action: 'WAIT' };
}
```

---

## ERROR RESPONSES

### What's an Error?
```json
{
  "signal": "HOLD",
  "confidence": 0,
  "risk_level": "HIGH",
  "error": {
    "message": "...",
    "context": "..."
  }
}
```

### When to Pause Trading
```javascript
if (response.error || response.confidence === 0) {
  pauseTrading();
}
```

### Common Error Messages
| Error | Cause | Fix |
|-------|-------|-----|
| `Invalid ANTHROPIC_API_KEY` | Bad API key | Verify key at console.anthropic.com |
| `Rate limited (429)` | Too many requests | Wait 60s, reduce frequency |
| `timeout` | Network slow | Use Haiku mode |
| `Missing regime` | Bad input | Verify marketContext structure |
| `Both APIs failed` | Critical error | Check network, verify both keys |

---

## LOGGING & DEBUGGING

### Enable Debug Mode
```bash
# Set environment variable:
N8N_LOG_LEVEL=debug
```

### View Logs
```bash
# Docker:
docker logs n8n-container | grep "Direct Anthropic"

# Kubernetes:
kubectl logs -f pod/n8n | grep "Anthropic"
```

### Log Levels
```
DEBUG  → Detailed, for troubleshooting
INFO   → Normal operation (recommended)
WARN   → Warnings (fallback triggered, etc.)
ERROR  → Errors only
```

---

## COST CALCULATOR

### Per Request
```
Input tokens: ~156 (average)
Sonnet cost: (156 / 1,000,000) * $3 = $0.000468
Haiku cost:  (156 / 1,000,000) * $0.8 = $0.000125
```

### Monthly (1000 requests/day)
```
30,000 requests × $0.000468 = $14.04 (Sonnet)
30,000 requests × $0.000125 = $3.75 (Haiku)
30,000 requests × $0 = $0 (Groq)
```

### Track Costs
```javascript
const inputTokens = $node['Code'].json[0].input_tokens;
const costSonnet = (inputTokens / 1_000_000) * 3;
console.log(`Cost: $${costSonnet.toFixed(6)}`);
```

---

## TIMEOUT BEHAVIOR

### Default Timeouts
```
Anthropic: 3000ms (n8n hard limit)
Groq:      2000ms (fallback timeout)
```

### If Timeout Happens
1. Wait 3 seconds
2. Auto-fallback to Groq
3. Groq responds in 200-500ms
4. If both timeout: Error response (signal: HOLD)

### Fix Timeouts
- Use Haiku instead of Sonnet (faster)
- Reduce market context size
- Check network connectivity

---

## SECURITY CHECKLIST

✅ **API Keys**
```javascript
// ✅ RIGHT:
const key = $env.ANTHROPIC_API_KEY;

// ❌ WRONG:
const key = "sk-ant-v0-hardcoded";
console.log($env.ANTHROPIC_API_KEY);  // Never log!
```

✅ **No Secrets in Error Messages**
```javascript
// Errors don't expose API keys
// Error message is generic: "Invalid API key"
```

✅ **Input Validation**
```javascript
// Validate before sending to API
if (!marketContext.regime) throw new Error("Invalid input");
```

---

## PERFORMANCE TARGETS

| Metric | Target | Warning | Critical |
|--------|--------|---------|----------|
| **Latency P50** | <1000ms | >1500ms | >3000ms |
| **Latency P99** | <1800ms | >2500ms | >3000ms |
| **Success Rate** | >99% | <95% | <90% |
| **Fallback Rate** | <1% | >2% | >5% |

### Monitor These
```javascript
// Track in downstream workflow:
const isLatencyOk = response.processing_time_ms < 1500;
const isSuccessful = response.error === undefined;
const isLowConfidence = response.confidence < 50;
```

---

## FALLBACK LOGIC

### When Groq Takes Over
```
Anthropic fails (401, 429, timeout, parse error)
  ↓
Groq fallback triggered
  ↓
Success? → Return Groq result (fallback_used: true)
Fail?    → Return error response (signal: HOLD, confidence: 0)
```

### How to Know Fallback Was Used
```javascript
const isFallback = response.fallback_used === true;
const modelUsed = response.model_used;  // "groq-mixtral"
```

### Cost of Fallback
```
If Groq is used: No cost (free tier)
If both fail: Cost is same as failed Anthropic call
```

---

## INTEGRATION PATTERNS

### Pattern 1: Direct Integration
```
Market Data → Code Node (Anthropic API) → Trade Execution
```

### Pattern 2: With Validation
```
Market Data → Code Node → Signal Validator → Trade Execution
(only trade if confidence >= 70)
```

### Pattern 3: With Logging
```
Market Data → Code Node → Log to Database → Trade Execution
```

### Pattern 4: With Alerts
```
Market Data → Code Node → Alert on Low Confidence → Trade Execution
```

---

## ENVIRONMENT VARIABLES

### Required
```bash
ANTHROPIC_API_KEY=sk-ant-v0-YOUR_KEY
```

### Recommended
```bash
GROQ_API_KEY=gsk_YOUR_KEY
N8N_LOG_LEVEL=info
```

### How to Set (Pick One)

**Option A: n8n UI**
```
Settings → Credentials → Add new → Add ANTHROPIC_API_KEY
```

**Option B: Docker**
```bash
docker run -e ANTHROPIC_API_KEY=sk-ant-v0-... n8nio/n8n
```

**Option C: Railway**
```bash
railway variables set ANTHROPIC_API_KEY sk-ant-v0-...
railway up
```

---

## COMMON TASKS

### Change Model to Haiku
```json
{ "useHaiku": true }  // in input
```

### Skip Low-Confidence Signals
```javascript
if (response.confidence < 70) {
  return { skip: true };
}
```

### Log All Requests
```javascript
// Already built-in with N8N_LOG_LEVEL=debug
// Or add custom logging
fs.appendFileSync('/tmp/signals.log', JSON.stringify(response) + '\n');
```

### Alert on Fallback
```javascript
if (response.fallback_used) {
  sendAlert('Groq fallback used for signal: ' + response.signal);
}
```

### Calculate Cost per Signal
```javascript
const cost = (response.input_tokens / 1_000_000) * 3;  // Sonnet
// or: * 0.8 for Haiku
// or: * 0 for Groq
```

---

## TESTING CHECKLIST (5 MIN)

- [ ] Test 1: Normal operation (Anthropic success)
  ```
  Input: { "marketContext": { "regime": "bull" } }
  Expected: signal in [BUY, SELL, HOLD], confidence 0-100
  ```

- [ ] Test 2: Haiku mode (faster)
  ```
  Input: { "marketContext": { "regime": "bull" }, "useHaiku": true }
  Expected: model_used: "haiku", processing_time < 800ms
  ```

- [ ] Test 3: Fallback (invalid Anthropic key)
  ```
  Set ANTHROPIC_API_KEY=invalid
  Input: { "marketContext": { "regime": "bull" } }
  Expected: fallback_used: true, model_used: "groq-mixtral"
  ```

- [ ] Test 4: Error handling (invalid input)
  ```
  Input: { "marketContext": {} }
  Expected: error message, signal: HOLD
  ```

---

## TROUBLESHOOTING (30 SEC)

| Symptom | Diagnosis | Fix |
|---------|-----------|-----|
| "not configured" | Missing env var | Add ANTHROPIC_API_KEY |
| Timeout every time | Network slow | Use `useHaiku: true` |
| Always fallback | Bad API key | Verify key format |
| Weird confidence | Model being weird | This is normal, check P&L |
| Cost is high | Using Sonnet | Try Haiku for 3x savings |

---

## WHERE TO GET HELP

**Documentation Files** (in this repo)
- `DIRECT-ANTHROPIC-API-GUIDE.md` — Complete reference
- `n8n-integration-setup.md` — Step-by-step setup
- `ERROR-SCENARIOS-TESTING.md` — Failure walkthroughs

**External Resources**
- Anthropic API: https://docs.anthropic.com
- n8n Code Node: https://docs.n8n.io
- Groq API: https://console.groq.com/docs

**Contact**
- Email: gelson_m@hotmail.com
- Slack: #jarvis-trading-system (if available)

---

## QUICK COPY-PASTE BLOCKS

### Input Template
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
    "previousSignals": []
  },
  "useHaiku": false
}
```

### Output Access (Next Node)
```javascript
const signal = $node['Direct Anthropic API'].json[0];
const action = signal.confidence >= 70 ? signal.signal : 'HOLD';
const riskLevel = signal.risk_level;
const reasoning = signal.reasoning;
```

### Alert on Failure
```javascript
if (signal.error || signal.confidence === 0) {
  $sendSlackMessage({
    text: `Trading paused: ${signal.error?.message || 'Low confidence'}`
  });
}
```

### Cost Report
```javascript
const totalTokens = $node['Code'].json[0].input_tokens;
const cost = (totalTokens / 1_000_000) * 3;  // Sonnet
console.log(`Cost: $${cost.toFixed(6)}`);
```

---

## VERSION

- **Version:** 1.0
- **Date:** 2026-05-15
- **Status:** Production-Ready
- **Maintainer:** Claude Code

---

**Last Updated:** 2026-05-15  
**Keep this card handy during implementation!**
