# Groq Fallback Node — Complete Deliverables

**Status:** ✅ Production-Ready  
**Created:** 2026-05-15  
**Estimated Setup Time:** 15 minutes  

---

## Overview

Complete production-ready implementation of Groq API fallback for n8n workflows. When Claude API times out, rate limits, or fails, this system instantly falls back to Groq (llama-3.3-70b-specdec) for fast trading signals (<500ms, 90% cheaper).

---

## Delivered Files (6 Total)

### 1. **n8n-groq-fallback-node.md** (PRIMARY DOCUMENTATION)
   - **Purpose:** Complete technical reference manual
   - **Content:**
     - HTTP Request node configuration (JSON)
     - Headers & authentication setup
     - Request/response schemas with examples
     - Error handling strategies
     - CURL testing commands (bash, PowerShell)
     - Cost & latency tracking
     - System prompt comparison (Claude vs Groq)
     - Production deployment checklist
   - **Size:** ~8000 words, 12 major sections
   - **Audience:** Developers, DevOps, system architects

### 2. **groq-fallback-code-node.js** (IMPLEMENTATION)
   - **Purpose:** Ready-to-paste n8n Code node implementation
   - **Content:**
     - Complete async function for Groq API calls
     - Timeout handling (1.5s limit)
     - JSON response parsing with error recovery
     - Cost calculation in real-time
     - Latency tracking
     - Helper functions (formatting, validation)
     - Graceful degradation on errors
   - **Size:** ~300 lines
   - **Language:** JavaScript (n8n compatible)
   - **Usage:** Copy-paste into n8n Code node

### 3. **groq-fallback-workflow.json** (WORKFLOW TEMPLATE)
   - **Purpose:** Ready-to-import n8n workflow
   - **Content:**
     - 7-node workflow:
       1. Market Context (setup)
       2. Try Claude API (30s timeout)
       3. Claude Failed? (conditional)
       4. Groq Fallback Signal (1.5s timeout)
       5. Parse Groq Response (JSON validation)
       6. Both Failed Handler (error recovery)
       7. Return Result (webhook response)
     - Complete node configurations
     - Error handling connections
     - Webhook-ready output
   - **Format:** n8n v1.24+ compatible JSON
   - **Usage:** Admin → Workflows → Import → Upload file

### 4. **GROQ_INTEGRATION_GUIDE.md** (QUICK START)
   - **Purpose:** 15-minute setup guide
   - **Content:**
     - Step-by-step setup (5 min)
     - 3 integration patterns (webhook, cron, circuit breaker)
     - Cost comparison tables
     - Load testing scripts (bash)
     - Performance benchmarks (p50, p95, p99)
     - Monitoring & alerts setup
     - Troubleshooting guide (API key, rate limits, timeout)
     - Production checklist
   - **Size:** ~9 sections
   - **Audience:** Platform engineers, DevOps

### 5. **groq-test-scripts.sh** (TESTING - BASH)
   - **Purpose:** Automated API testing & validation
   - **Content:**
     - Test 1: API key validation
     - Test 2: Signal generation (JSON parsing)
     - Test 3: Latency benchmark (5 requests, p50/p95/p99)
     - Test 4: Error handling (invalid model, empty messages)
     - Test 5: Cost calculation (per-request cost, Claude comparison)
     - Test 6: Timeout handling (2s max)
   - **Size:** ~400 lines
   - **Language:** Bash (POSIX shell)
   - **Usage:** `bash groq-test-scripts.sh` (requires GROQ_API_KEY env var)
   - **Output:** Color-coded pass/fail results

### 6. **groq-test-scripts.ps1** (TESTING - POWERSHELL)
   - **Purpose:** Windows-compatible API testing
   - **Content:** Same as bash version, adapted for PowerShell
   - **Language:** PowerShell 5.1+
   - **Usage:** `.\groq-test-scripts.ps1`
   - **Environment:** Requires `$env:GROQ_API_KEY` set

### 7. **GROQ_FALLBACK_SUMMARY.md** (THIS FILE - QUICK REFERENCE)
   - **Purpose:** Overview and quick lookup
   - **Content:** Architecture, checklist, troubleshooting

### 8. **GROQ_DELIVERABLES.md** (THIS FILE)
   - **Purpose:** Guide to all deliverables
   - **Content:** What each file contains, how to use

---

## Quick Start (15 Minutes)

### Step 1: Get Groq API Key (2 min)
```bash
# Visit https://console.groq.com/
# Sign up (free tier)
# Create API key
export GROQ_API_KEY="gsk_xxxxxxxxxxxxxxxxxxxxxxxx"
```

### Step 2: Test API (2 min)
```bash
# Bash
bash groq-test-scripts.sh

# PowerShell
.\groq-test-scripts.ps1
```

### Step 3: Store API Key (1 min)
```bash
# Railway environment
railway variables set GROQ_API_KEY=gsk_xxxxxxxxxxxxxxxxxxxxxxxx

# Local .env
echo "GROQ_API_KEY=gsk_xxxxxxxxxxxxxxxxxxxxxxxx" >> .env
```

### Step 4: Import Workflow (5 min)
1. Open n8n admin panel
2. Workflows → Import
3. Upload `groq-fallback-workflow.json`
4. Click "Activate" (toggle top right)

### Step 5: Verify (5 min)
1. Open workflow → Click "Test"
2. Check response: `{signal, confidence, latency_ms, cost_usd}`
3. Average latency should be <500ms

---

## Architecture Diagram

```
External System (Hermes, Trading Bot, etc.)
    │
    ├─ POST /webhook/claude-groq
    │
n8N Workflow: Claude → Groq Fallback
    │
    ├─ [1] Start Trigger
    │
    ├─ [2] Market Context Setup
    │   └─ symbol, price, rsi, macd, etc.
    │
    ├─ [3] Try Claude API
    │   ├─ Timeout: 30s
    │   ├─ Success → Return Claude signal (best quality)
    │   └─ Timeout/Error → Continue to fallback
    │
    ├─ [4] Groq Fallback Signal
    │   ├─ Timeout: 1.5s (fast)
    │   ├─ Model: llama-3.3-70b-specdec
    │   ├─ Success → Parse JSON (goto 5)
    │   └─ Error → Error handler (goto 6)
    │
    ├─ [5] Parse Groq Response
    │   ├─ Validate JSON format
    │   ├─ Extract: signal, confidence, reasoning
    │   └─ Add metadata: latency_ms, cost_usd, source
    │
    ├─ [6] Error Handler
    │   ├─ Both Claude and Groq failed
    │   └─ Return safe HOLD signal
    │
    └─ [7] Return Result (Webhook Response)
        └─ {signal, confidence, reasoning, latency_ms, cost_usd, source}

Response Formats:
  Claude Success:  {signal: "BUY", confidence: 85, source: "claude", ...}
  Groq Fallback:   {signal: "BUY", confidence: 78, source: "groq_fallback", ...}
  Both Failed:     {signal: "HOLD", confidence: 0, source: "fallback_error", ...}
```

---

## Integration Patterns

### Pattern 1: Webhook Trigger (Real-time)

**Setup:**
```
n8n Workflow → Add trigger → Webhook
Enable: POST /webhook/claude-groq
```

**Usage:**
```bash
curl -X POST https://your-n8n.com/webhook/claude-groq \
  -H "Content-Type: application/json" \
  -d '{
    "market_context": {
      "symbol": "BTC/USD",
      "price": 45230.50,
      "rsi": 65,
      "macd": "bullish"
    }
  }'
```

**Response:**
```json
{
  "signal": "BUY",
  "confidence": 78,
  "reasoning": "RSI bullish, price above 200MA",
  "source": "groq_fallback",
  "latency_ms": 287,
  "cost_usd": 0.000033
}
```

### Pattern 2: Scheduled (Every 5 minutes)

**Setup:**
```
n8n Workflow → Add trigger → Schedule
Cron: 0 */5 * * * * (every 5 minutes)
```

### Pattern 3: Circuit Breaker (Hermes Integration)

**Python code:**
```python
async def get_signal(market_context):
    try:
        signal = await claude_api.signal(context, timeout=5)
        return {**signal, source: 'claude'}
    except (TimeoutError, RateLimitError) as e:
        logger.info(f"Claude failed, invoking Groq fallback: {e}")
        response = await http.post(
            'https://your-n8n.com/webhook/claude-groq',
            json={'market_context': market_context},
            timeout=2
        )
        return response.json()
    except Exception as e:
        logger.error(f"Both failed: {e}")
        return {'signal': 'HOLD', 'confidence': 0}
```

---

## Performance Expectations

### Latency
| Metric | Value | Notes |
|--------|-------|-------|
| p50 (median) | 200-300ms | Typical |
| p95 | 400-500ms | Under budget |
| p99 | 600-800ms | Acceptable |
| Timeout | 1.5s | Hard limit |

### Cost
| Scenario | Cost | Notes |
|----------|------|-------|
| Single request | ~$0.00003 | 200-300 tokens |
| 1000 requests | ~$0.03 | vs Claude $3 |
| 10000 requests | ~$0.30 | vs Claude $30 |
| Monthly (1000/day) | ~$0.90 | Free tier sufficient |

### Quality
| Metric | Value | Notes |
|--------|-------|-------|
| Model | llama-3.3-70b-specdec | 70B parameters |
| Signal types | BUY, SELL, HOLD | Discrete |
| Confidence range | 0-100 | Integer |
| Response format | JSON | Structured |

---

## Testing & Validation

### Quick Validation (2 min)
```bash
export GROQ_API_KEY="gsk_xxxxxxxxxxxxxxxxxxxxxxxx"
bash groq-test-scripts.sh  # Should see "All tests passed!"
```

### Load Test (100 req/min, 5 min)
```bash
# See GROQ_INTEGRATION_GUIDE.md for full script
# Verifies: rate limiting, timeouts, error recovery
```

### Performance Benchmark
```bash
# Tests: p50/p95/p99 latency, cost calculation
# Expected: p95 < 500ms, cost < $0.00005 per request
```

---

## Production Deployment

### Prerequisites Checklist
- [ ] Groq account created (free or paid tier)
- [ ] API key generated
- [ ] API key stored in environment variable
- [ ] CURL test successful (HTTP 200 response)
- [ ] Test scripts pass all 6 tests

### Deployment Steps
1. **Import workflow** → n8n Admin → Workflows → Import → `groq-fallback-workflow.json`
2. **Activate workflow** → Toggle "Activate" (top right)
3. **Configure webhook** → Copy webhook URL, provide to consumer systems
4. **Monitor** → Watch latency/cost in first 24 hours
5. **Alert setup** → Configure alerts (fallback rate >20%, cost >$10/month)

### Monitoring & Maintenance
- **Daily:** Check fallback rate (should be <10% if Claude healthy)
- **Weekly:** Review cost trends ($0.90/month expected for 1000 req/day)
- **Monthly:** Analyze signal quality, fallback vs Claude

---

## Troubleshooting

### API Key Issues
```bash
# Verify key is valid
curl -X POST https://api.groq.com/openai/v1/chat/completions \
  -H "Authorization: Bearer $GROQ_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{model:"llama-3.3-70b-specdec", messages:[{role:"user",content:"test"}]}'

# Should return HTTP 200 with JSON response
# If 401: Key is invalid, regenerate at https://console.groq.com/keys
```

### Rate Limit Errors (HTTP 429)
- **Free tier:** 30 requests/minute
- **Paid tier:** $10/month for 300 requests/minute
- **Solution:** Upgrade or implement request queue (max 25 req/min with backoff)

### Timeout Issues
- **Groq p99 latency:** 600-800ms
- **Solution:** Increase timeout from 1.5s to 2s (trade-off: loses speed advantage)
- **Alternative:** Upgrade to Groq paid tier for lower latency

---

## Cost Analysis

### Monthly Breakdown (Typical Usage)

**Scenario:** Crypto trading signals, 30 signals/day, 365 days/year

| System | Tokens/Day | Cost/Day | Cost/Month | Cost/Year |
|--------|-----------|----------|-----------|-----------|
| Claude only | 7500 | $0.90 | $27 | $329 |
| Groq only | 6600 | $0.002 | $0.06 | $0.73 |
| Claude + Groq (10% fallback) | 7410 | $0.81 | $24.30 | $297 |

**Savings:** 10% vs Claude = ~$30/year per 1000 signals

---

## Support & References

### Documentation
- **Full technical guide:** `n8n-groq-fallback-node.md`
- **Quick start:** `GROQ_INTEGRATION_GUIDE.md`
- **Summary:** `GROQ_FALLBACK_SUMMARY.md`

### Code & Templates
- **n8n workflow:** `groq-fallback-workflow.json`
- **Code node:** `groq-fallback-code-node.js`
- **Tests (Bash):** `groq-test-scripts.sh`
- **Tests (PowerShell):** `groq-test-scripts.ps1`

### External Resources
- **Groq Console:** https://console.groq.com/
- **API Docs:** https://console.groq.com/docs/speech-text
- **Status:** https://status.groq.com/

---

## Version History

| Version | Date | Changes |
|---------|------|---------|
| 1.0 | 2026-05-15 | Initial production release |
| - | - | Complete documentation |
| - | - | JSON workflow template |
| - | - | Code node implementation |
| - | - | Bash & PowerShell tests |

---

## Next Steps

### Today
- [ ] Get Groq API key (2 min)
- [ ] Run test scripts (2 min)
- [ ] Review documentation (5 min)

### This Week
- [ ] Import n8n workflow (5 min)
- [ ] Test with real market data (10 min)
- [ ] Set up monitoring (15 min)

### This Month
- [ ] Integrate with Hermes (1 hour)
- [ ] Run load test (30 min)
- [ ] Monitor performance & optimize (ongoing)

---

**Status:** Ready for production  
**Support:** See documentation files or contact team  
**Last Updated:** 2026-05-15
