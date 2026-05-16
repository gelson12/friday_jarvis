# ERROR SCENARIOS & RECOVERY TESTING

**Purpose:** Complete walkthroughs of failure modes and how the system recovers  
**Test Environment:** n8n Code node with Direct Anthropic API integration  
**Last Updated:** 2026-05-15

---

## SCENARIO 1: ANTHROPIC API KEY INVALID

### Setup
```bash
# Set invalid key
export ANTHROPIC_API_KEY=sk-ant-v0-invalid_key_xyz
export GROQ_API_KEY=gsk_valid_key_here
export N8N_LOG_LEVEL=debug
```

### Test Input
```json
{
  "marketContext": {
    "regime": "bull",
    "ohlcv": { "close": 43100 }
  },
  "useHaiku": false
}
```

### Expected Behavior
1. Code node calls `callAnthropicAPI()`
2. Anthropic returns HTTP 401 Unauthorized
3. Integration detects: `if (response.status === 401)`
4. **Action:** Throws `Error("Invalid ANTHROPIC_API_KEY - authentication failed")`
5. Fallback triggered: `callGroqFallback()`
6. **Expected Output:**
   ```json
   {
     "signal": "BUY",
     "confidence": 75,
     "fallback_used": true,
     "model_used": "groq-mixtral",
     "error": null
   }
   ```

### Debug Output
```
[DEBUG] Anthropic request { model: "claude-3-5-sonnet...", maxTokens: 1024 }
[ERROR] Anthropic API call failed { error: "Invalid ANTHROPIC_API_KEY..." }
[WARN] Anthropic API failed, attempting Groq fallback
[INFO] Fallback: Calling Groq API { model: "mixtral-8x7b-32768" }
[INFO] Groq fallback success { signal: "BUY", confidence: 75 }
```

### What NOT to Do
- ❌ Don't manually intervene during fallback
- ❌ Don't stop the workflow on 401 (fallback handles it)
- ❌ Don't repeatedly retry without fixing the key

### Recovery
1. Verify API key from https://console.anthropic.com
2. Update `ANTHROPIC_API_KEY` environment variable
3. Restart n8n container
4. Re-run workflow (should now use Anthropic)

### Cost Impact
- If fallback stays active: Groq costs instead of Anthropic ($0 vs $0.0005 per signal)
- Action: Fix API key within 24 hours

---

## SCENARIO 2: RATE LIMIT HIT (429 Too Many Requests)

### Setup
```bash
# Trigger rate limit by sending many requests rapidly
for i in {1..100}; do
  curl -X POST http://localhost:5678/n8n/webhook/test \
    -d '{"marketContext": {"regime": "bull"}}' &
done
```

### Test Input
```json
{
  "marketContext": {
    "regime": "bull",
    "ohlcv": { "close": 43100 }
  },
  "useHaiku": false
}
```

### Expected Behavior
1. Code node sends request to Anthropic
2. Anthropic returns HTTP 429 Too Many Requests
3. Response headers include `Retry-After: 60` (or similar)
4. Integration detects: `if (response.status === 429)`
5. **Action:** Logs warning + throws error
6. Fallback triggered: `callGroqFallback()`
7. **Expected Output:**
   ```json
   {
     "signal": "HOLD",
     "confidence": 65,
     "fallback_used": true,
     "model_used": "groq-mixtral",
     "metadata": {
       "retry_after_seconds": 60
     }
   }
   ```

### Debug Output
```
[WARN] Anthropic API failed, attempting Groq fallback
  error: "Rate limited (429). Retry-After: 60"
[INFO] Fallback: Calling Groq API...
[INFO] Groq fallback success { signal: "HOLD", confidence: 65 }
```

### What NOT to Do
- ❌ Don't immediately retry (will get 429 again)
- ❌ Don't ignore `Retry-After` header
- ❌ Don't flood with more requests during rate limit

### Recovery
1. Wait for `Retry-After` seconds (typically 60)
2. Implement exponential backoff in upstream workflow
3. Reduce request frequency if permanent issue
4. Consider upgrading Anthropic plan if consistently rate-limited

### Architectural Fix
Add rate limiter before Code node:
```javascript
// In upstream node:
const lastRequestTime = $env.LAST_ANTHROPIC_REQUEST_TIME || 0;
const minIntervalMs = 100; // Min 100ms between requests

if (Date.now() - lastRequestTime < minIntervalMs) {
  throw new Error("Rate limit: wait " + minIntervalMs + "ms");
}

$env.LAST_ANTHROPIC_REQUEST_TIME = Date.now();
```

### Cost Impact
- Rate-limited requests still count toward quota
- Fallback to Groq saves tokens during rate limit window

---

## SCENARIO 3: ANTHROPIC API TIMEOUT (> 3 seconds)

### Setup
Simulate slow network:
```bash
# Using Charles Proxy or Network Link Conditioner
# Add 3-4 second latency to api.anthropic.com

export N8N_LOG_LEVEL=debug
```

### Test Input
```json
{
  "marketContext": {
    "regime": "sideways",
    "ohlcv": { "close": 43100 }
  },
  "useHaiku": false
}
```

### Expected Behavior
1. Code node sends request to Anthropic
2. Network latency causes request to exceed 3000ms
3. `AbortController` timeout fires
4. **Action:** Logs timeout error + throws error
5. Fallback triggered: `callGroqFallback()`
6. Groq should respond within 2 seconds (faster network)
7. **Expected Output:**
   ```json
   {
     "signal": "BUY",
     "confidence": 70,
     "fallback_used": true,
     "model_used": "groq-mixtral",
     "processing_time_ms": 1800  // Groq latency
   }
   ```

### Debug Output
```
[DEBUG] Anthropic request { model: "claude-3-5-sonnet..." }
[WARN] Anthropic API failed, attempting Groq fallback
  error: "timeout"
[INFO] Fallback: Calling Groq API...
[INFO] Groq fallback success { signal: "BUY", confidence: 70, time: 1800 }
```

### What NOT to Do
- ❌ Don't increase timeout above 3s (n8n hard limit)
- ❌ Don't retry Anthropic after timeout (will timeout again)
- ❌ Don't assume network will recover immediately

### Recovery
1. **Short-term:** Accept Groq fallback (works fine)
2. **Medium-term:** Switch to Haiku model (`useHaiku: true`)
   - Haiku typically responds in 400-700ms
3. **Long-term:** Upgrade network or use local cache

### Optimization
```javascript
// Automatically switch to Haiku on timeout
const useHaiku = data.marketContext.highFrequency === true; // true = timeout-prone

// Or:
const useHaiku = $node.PreviousNode.json.latency > 2000; // dynamic switch
```

---

## SCENARIO 4: GROQ ALSO FAILS (DOUBLE FAULT)

### Setup
```bash
# Invalid both API keys
export ANTHROPIC_API_KEY=sk-ant-v0-invalid
export GROQ_API_KEY=gsk_invalid
export N8N_LOG_LEVEL=info
```

### Test Input
```json
{
  "marketContext": {
    "regime": "bear",
    "ohlcv": { "close": 42500 }
  },
  "useHaiku": false
}
```

### Expected Behavior
1. Code node calls `callAnthropicAPI()`
2. Anthropic returns 401 (invalid key)
3. Fallback triggered: `callGroqFallback()`
4. Groq also returns 401 (invalid key)
5. Both APIs exhausted
6. **Action:** `buildErrorResponse()` returns safe default
7. **Expected Output:**
   ```json
   {
     "signal": "HOLD",
     "confidence": 0,
     "reasoning": "System error: Invalid ANTHROPIC_API_KEY - authentication failed. Manual review required.",
     "risk_level": "HIGH",
     "model_used": "error-fallback",
     "fallback_used": true,
     "error": {
       "message": "Invalid ANTHROPIC_API_KEY - authentication failed",
       "type": "Error",
       "context": "both-apis-failed"
     }
   }
   ```

### Debug Output
```
[ERROR] Anthropic API call failed
  error: "Invalid ANTHROPIC_API_KEY - authentication failed"
[WARN] Anthropic API failed, attempting Groq fallback
[ERROR] Groq fallback failed
  error: "Invalid GROQ_API_KEY - authentication failed"
[ERROR] Both APIs failed
[INFO] Building error response with signal: HOLD, risk_level: HIGH
```

### What NOT to Do
- ❌ Don't trade on error responses (signal: HOLD, confidence: 0)
- ❌ Don't ignore the error in the response object
- ❌ Don't expect accurate market signal

### Recovery
1. **CRITICAL:** Fix API keys immediately
   - Verify keys are valid: https://console.anthropic.com, https://console.groq.com
   - Rotate keys if suspected compromise
   - Restart n8n
2. **IMMEDIATE:** Halt trading
   - Add check: `if (response.error) { pauseTrading() }`
3. **MONITORING:** Alert on error responses
   - Send Slack message: "Trading paused: API authentication failed"

### Workflow Integration
```javascript
// In next node:
const signal = $node['Code'].json[0];

if (signal.error) {
  // Critical error - stop trading
  return {
    action: 'PAUSE_TRADING',
    reason: 'API Error: ' + signal.error.message,
    alertSeverity: 'CRITICAL'
  };
}
```

---

## SCENARIO 5: INVALID JSON RESPONSE FROM API

### Setup
Mock API returning malformed JSON:
```javascript
// In test/mock setup:
const mockResponse = {
  content: [{
    type: "text",
    text: '{"signal": "INVALID_VALUE", "confidence": "not_a_number"}'
  }]
};
```

### Test Input
```json
{
  "marketContext": {
    "regime": "bull"
  },
  "useHaiku": false
}
```

### Expected Behavior
1. Code node calls Anthropic
2. Anthropic returns response with malformed JSON
3. `parseSignalJSON()` attempts to parse
4. **Action:** Catches `JSON.parse()` error
5. **Action:** Logs error with context
6. **Action:** Throws `Error("Failed to parse signal JSON: ...")`
7. Fallback triggered: `callGroqFallback()`
8. **Expected Output:**
   ```json
   {
     "signal": "BUY",
     "confidence": 72,
     "fallback_used": true,
     "model_used": "groq-mixtral"
   }
   ```

### Debug Output
```
[ERROR] JSON parse error
  error: "Invalid signal: INVALID_VALUE"
  jsonStr: "{"signal": "INVALID_VALUE"...}"
[WARN] Anthropic API failed, attempting Groq fallback
[INFO] Groq fallback success { signal: "BUY", confidence: 72 }
```

### What NOT to Do
- ❌ Don't try to parse invalid JSON manually
- ❌ Don't use fallback response directly (might also be invalid)
- ❌ Don't assume API changes signal format

### Prevention
1. **Validation:** Always validate signal fields
   ```javascript
   if (!["BUY", "SELL", "HOLD"].includes(signal.signal)) {
     throw new Error("Invalid signal");
   }
   ```
2. **Timeout:** Add timeout to JSON parsing
3. **Fallback:** Groq is more reliable for simple JSON

### Recovery
1. Check Anthropic system prompt hasn't changed
2. Review API response logs to identify pattern
3. Consider switching to Haiku (simpler outputs)

---

## SCENARIO 6: MISSING REQUIRED INPUT FIELDS

### Setup
```bash
export N8N_LOG_LEVEL=debug
```

### Test Input (Missing `regime`)
```json
{
  "marketContext": {
    "ohlcv": { "close": 43100 }
  },
  "useHaiku": false
}
```

### Expected Behavior
1. Code node runs `validateInput()`
2. Checks for `marketContext` — PASS
3. Checks for `marketContext.regime` — FAIL
4. **Action:** Throws `Error("Missing regime in marketContext")`
5. No API call made
6. **Expected Output:**
   ```json
   {
     "signal": "HOLD",
     "confidence": 0,
     "reasoning": "System error: Missing regime in marketContext. Manual review required.",
     "risk_level": "HIGH",
     "model_used": "error-fallback",
     "error": {
       "message": "Missing regime in marketContext",
       "type": "Error",
       "context": "unexpected-error"
     }
   }
   ```

### Debug Output
```
[ERROR] Unexpected error in main
  error: "Missing regime in marketContext"
[ERROR] Building error response with signal: HOLD
```

### What NOT to Do
- ❌ Don't send incomplete market context
- ❌ Don't try to guess missing values
- ❌ Don't ignore validation errors

### Prevention
1. **Schema validation:** Use n8n Input Validator node before Code node
   ```json
   {
     "type": "object",
     "properties": {
       "marketContext": {
         "type": "object",
         "required": ["regime", "ohlcv"]
       }
     },
     "required": ["marketContext"]
   }
   ```
2. **Upstream check:** Verify market context in previous node

### Recovery
1. Check upstream data source (are OHLCV quotes updating?)
2. Verify market data pipeline is running
3. Add fallback market context if source unavailable

---

## SCENARIO 7: CONFIDENCE SCORE OUT OF RANGE

### Setup
Mock API returning invalid confidence:
```javascript
const mockResponse = '{"signal": "BUY", "confidence": 150, "risk_level": "LOW"}';
```

### Expected Behavior
1. API returns response with confidence: 150
2. `parseSignalJSON()` validates confidence
3. **Action:** Checks `confidence < 0 || confidence > 100`
4. **Action:** Throws `Error("Invalid confidence: 150")`
5. Fallback triggered: `callGroqFallback()`
6. **Expected Output:** Valid response from Groq with confidence 0-100

### Debug Output
```
[ERROR] JSON parse error
  error: "Invalid confidence: 150"
[WARN] Anthropic API failed, attempting Groq fallback
[INFO] Groq fallback success { signal: "BUY", confidence: 85 }
```

### Recovery
1. Report to Anthropic if system prompt changed
2. Update validation if new valid ranges exist
3. Use Groq fallback as primary

---

## SCENARIO 8: NETWORK CONNECTIVITY LOSS

### Setup
```bash
# Simulate network outage
iptables -A OUTPUT -d api.anthropic.com -j DROP  # Linux
# Or use DNS block on macOS/Windows
```

### Expected Behavior
1. Code node attempts to fetch from Anthropic
2. Network request fails with connection error
3. `AbortController` timeout eventually fires
4. **Action:** Throws network error
5. Fallback triggered: `callGroqFallback()`
6. **If Groq also unreachable:**
   - Timeout fires
   - Error response with signal: HOLD returned
7. **Expected Output:**
   ```json
   {
     "signal": "HOLD",
     "confidence": 0,
     "reasoning": "System error: Network connectivity lost. Manual review required.",
     "risk_level": "HIGH"
   }
   ```

### Debug Output
```
[ERROR] Anthropic API call failed
  error: "ECONNREFUSED" or "ETIMEDOUT"
[WARN] Attempting Groq fallback
[ERROR] Groq fallback failed
  error: "ECONNREFUSED"
[ERROR] Both APIs failed - network connectivity issue
```

### Recovery
1. **Check network:**
   ```bash
   ping 8.8.8.8  # General connectivity
   curl https://api.anthropic.com  # API connectivity
   ```
2. **Check DNS:**
   ```bash
   nslookup api.anthropic.com
   ```
3. **Retry after network recovery**
4. **Local fallback:** Implement offline response
   ```javascript
   if (noNetworkConnectivity) {
     return {
       signal: "HOLD",
       offline: true,
       reason: "No network available"
     };
   }
   ```

---

## SCENARIO 9: N8N CODE NODE TIMEOUT (> n8n limit)

### Setup
```bash
# If code execution takes > 30 seconds (n8n default)
# n8n will forcefully terminate the Code node
```

### Expected Behavior
1. Code node has been executing for 30+ seconds
2. n8n forcefully aborts execution
3. **Action:** Node status = ERROR
4. **Return:** Null or error
5. **Expected:** Workflow stops or error handler triggers

### Debug Output
```
[ERROR] Code node execution timeout after 30000ms
```

### Recovery
1. **Reduce processing time:**
   - Use Haiku model instead of Sonnet (faster)
   - Reduce market context size
   - Implement caching of system prompt
2. **Increase n8n timeout:**
   ```bash
   export N8N_CODE_EXECUTION_TIMEOUT=60000  # 60 seconds
   ```
3. **Consider async pattern:** (Advanced)
   - Queue request in n8n
   - Poll for result in separate node

---

## SCENARIO 10: BOTH TIMEOUTS (Anthropic + Groq Both > 3s)

### Setup
```bash
# Simulate high-latency network for both APIs
latency=4000ms for api.anthropic.com and api.groq.com
```

### Expected Behavior
1. Code node calls Anthropic (waits 3s, then aborts)
2. Anthropic timeout → fallback
3. Code node calls Groq (waits 2s, then aborts)
4. Groq timeout → error response
5. **Expected Output:**
   ```json
   {
     "signal": "HOLD",
     "confidence": 0,
     "reasoning": "System error: API timeout. Manual review required.",
     "risk_level": "HIGH",
     "error": {
       "message": "timeout",
       "context": "both-apis-failed"
     }
   }
   ```

### Debug Output
```
[DEBUG] Anthropic request...
[WARN] Anthropic API failed
  error: "timeout (AbortError)"
[WARN] Fallback: Calling Groq API
[ERROR] Groq fallback failed
  error: "timeout (AbortError)"
[ERROR] Both APIs failed with timeout
```

### Recovery
1. **Check network:** Is latency consistently high?
   ```bash
   ping -c 5 api.anthropic.com
   ping -c 5 api.groq.com
   ```
2. **Switch to Haiku:** More responsive
   ```javascript
   useHaiku: true
   ```
3. **Use regional endpoints:** If available
4. **Consider local API:** Run model locally (if feasible)

---

## SCENARIO 11: SUCCESSFUL REQUEST BUT CONFIDENCE 0

### Setup
```bash
# Anthropic returns valid JSON with confidence: 0
export N8N_LOG_LEVEL=info
```

### Test Input
```json
{
  "marketContext": {
    "regime": "unknown",
    "ohlcv": {}
  },
  "useHaiku": false
}
```

### Expected Behavior
1. Code node calls Anthropic (succeeds)
2. Anthropic returns: `{ "signal": "HOLD", "confidence": 0, "risk_level": "HIGH" }`
3. Validation passes (confidence is 0, which is valid 0-100)
4. **Expected Output:**
   ```json
   {
     "signal": "HOLD",
     "confidence": 0,
     "reasoning": "Insufficient data to generate signal. Waiting for clearer market conditions.",
     "risk_level": "HIGH",
     "model_used": "sonnet",
     "fallback_used": false
   }
   ```

### Expected Behavior in Downstream Node
```javascript
const signal = $node['Code'].json[0];

if (signal.confidence < 50) {
  return { action: 'WAIT', reason: 'Low confidence signal' };
}
```

### What NOT to Do
- ❌ Don't treat confidence 0 as an error (it's valid!)
- ❌ Don't trade on low-confidence signals
- ❌ Don't trigger fallback (API succeeded)

### Proper Handling
```javascript
// In downstream node:
if (signal.confidence < 50) {
  return { skip: true, reason: 'Low confidence' };
} else if (signal.confidence >= 70) {
  return { action: signal.signal, confidence: signal.confidence };
} else {
  return { action: 'WAIT', reason: 'Medium confidence' };
}
```

---

## TEST EXECUTION CHECKLIST

Run this checklist to verify all scenarios work:

```bash
# Scenario 1: Invalid Anthropic Key
[ ] Set ANTHROPIC_API_KEY to invalid value
[ ] Verify fallback to Groq works
[ ] Verify output is valid BUY/SELL/HOLD

# Scenario 2: Rate Limit
[ ] Send 100 rapid requests
[ ] Verify 429 error is caught
[ ] Verify fallback to Groq for rate-limited requests

# Scenario 3: Timeout
[ ] Simulate 3.5s latency
[ ] Verify Anthropic request times out
[ ] Verify Groq fallback completes < 2s

# Scenario 4: Double Fault
[ ] Invalidate both API keys
[ ] Verify error response with signal: HOLD
[ ] Verify error object is populated

# Scenario 5: Invalid JSON
[ ] Mock malformed response
[ ] Verify JSON parsing error caught
[ ] Verify fallback to Groq triggered

# Scenario 6: Missing Input
[ ] Omit `regime` from input
[ ] Verify validation error caught
[ ] Verify error response returned

# Scenario 7: Invalid Confidence
[ ] Mock confidence: 150
[ ] Verify validation error caught
[ ] Verify fallback triggered

# Scenario 8: Network Loss
[ ] Block api.anthropic.com and api.groq.com
[ ] Verify connection error caught
[ ] Verify error response with signal: HOLD

# Scenario 9: Code Timeout
[ ] (Cannot test without modifying n8n)
[ ] Note: Would require code execution > 30s

# Scenario 10: Both Timeouts
[ ] Simulate 4s latency for both APIs
[ ] Verify both timeout
[ ] Verify error response

# Scenario 11: Confidence 0
[ ] Mock API response with confidence: 0
[ ] Verify output is valid
[ ] Verify downstream skips trading (< 50 confidence)
```

---

## SUMMARY: ERROR HANDLING MATRIX

| Scenario | Anthropic | Fallback | Output | Trade? |
|----------|-----------|----------|--------|--------|
| Auth fail (401) | ❌ | ✅ Groq | Valid | ✅ (if conf ≥ 70) |
| Rate limit (429) | ❌ | ✅ Groq | Valid | ✅ (if conf ≥ 70) |
| Timeout (3s+) | ❌ | ✅ Groq | Valid | ✅ (if conf ≥ 70) |
| Both fail | ❌ | ❌ | signal: HOLD, conf: 0 | ❌ |
| Invalid JSON | ❌ | ✅ Groq | Valid | ✅ (if conf ≥ 70) |
| Missing input | ❌ | ❌ | signal: HOLD, conf: 0 | ❌ |
| Success, conf: 0 | ✅ | - | signal: HOLD, conf: 0 | ❌ |
| Success, conf: ≥70 | ✅ | - | Valid | ✅ |

**Key Takeaway:** System always returns a valid response. Downstream logic must check `confidence` before trading.

---

**Generated by Claude Code**  
**Maintained by:** Jarvis Team  
**Contact:** gelson_m@hotmail.com
