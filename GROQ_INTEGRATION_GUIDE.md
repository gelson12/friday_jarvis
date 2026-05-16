# Groq Fallback Integration Guide

Quick start for adding Groq fallback to your Claude-based n8n workflows.

---

## 1. SETUP (5 minutes)

### Step 1: Get Groq API Key

```bash
# Visit https://console.groq.com/
# Sign up (free tier: 30 req/min, $0.0002 per 1000 tokens)
# Create API key
# Copy: gsk_xxxxxxxxxxxxxxxxxxxxxxxx
```

### Step 2: Add to Railway/Environment

In your deployment platform (Railway, Vercel, Docker):

```bash
GROQ_API_KEY=gsk_xxxxxxxxxxxxxxxxxxxxxxxx
```

Local `.env`:

```bash
echo "GROQ_API_KEY=gsk_xxxxxxxxxxxxxxxxxxxxxxxx" >> .env
```

### Step 3: Import n8n Workflow

```bash
# Option A: Manual import
# 1. Open n8n admin → Workflows → Import
# 2. Upload: groq-fallback-workflow.json

# Option B: API import
curl -X POST http://localhost:5678/rest/workflows \
  -H "X-N8N-API-KEY: $N8N_API_KEY" \
  -H "Content-Type: application/json" \
  -d @groq-fallback-workflow.json
```

### Step 4: Activate Workflow

- Open workflow: "Claude → Groq Fallback Pipeline"
- Click: **Activate** (top right)
- Set trigger: Webhook or scheduled interval

---

## 2. INTEGRATION PATTERNS

### Pattern A: Webhook Trigger (Real-time)

```
External System
  ↓ POST /webhook/claude-groq
N8N Workflow
  ├─ Get market context
  ├─ Call Claude API (30s timeout)
  └─ If error → Call Groq (1.5s) → Return signal
```

**Trigger URL:**
```
https://your-n8n.com/webhook/claude-groq
```

**Request Body:**
```json
{
  "market_context": {
    "symbol": "BTC/USD",
    "price": 45230.50,
    "rsi": 65,
    "macd": "bullish"
  }
}
```

**Response (instant):**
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

### Pattern B: Scheduled Cron (Periodic Analysis)

```
Every 5 minutes
  → Fetch BTC/USD market data
  → Try Claude for deep analysis
  → If Claude slow/fails → Groq fallback
  → Store result in database
```

**n8n Cron:** `0 */5 * * * *` (every 5 min)

### Pattern C: Circuit Breaker (Hermes Integration)

```python
# In Hermes orchestrator (Python)

async def get_trading_signal(market_context):
    """Try Claude first, fallback to Groq via n8n"""
    
    # Try Claude directly (fast path)
    try:
        signal = await claude_api.signal(market_context, timeout=5)
        signal['source'] = 'claude'
        return signal
    except (TimeoutError, RateLimitError) as e:
        logger.info(f"Claude failed: {e}, invoking Groq fallback")
    
    # Invoke n8n workflow (fallback path)
    try:
        response = await http.post(
            'https://your-n8n.com/webhook/claude-groq',
            json={'market_context': market_context},
            timeout=2
        )
        return response.json()
    except Exception as e:
        logger.error(f"Both Claude and Groq failed: {e}")
        return {
            'signal': 'HOLD',
            'confidence': 0,
            'reasoning': 'All AI models unavailable'
        }
```

---

## 3. COST COMPARISON

### Per 1000 Requests

| Model | Avg Tokens | Cost | Total Cost |
|-------|-----------|------|-----------|
| Claude Sonnet | 250 | $0.003 | **$3.00** |
| Groq Fallback | 220 | $0.00003 | **$0.03** |
| **Savings** | — | — | **99%** |

### Monthly Estimates

**100 requests/day** (crypto trading signals):
- Claude only: $90/month
- Claude + Groq fallback: $3/month (if 10% hit Groq)
- **Savings: $87/month**

**1000 requests/day**:
- Claude only: $900/month
- Claude + Groq fallback: $30/month (if 10% hit Groq)
- **Savings: $870/month**

---

## 4. TESTING

### Quick CURL Test

```bash
#!/bin/bash

GROQ_API_KEY="gsk_xxxxxxxxxxxxxxxxxxxxxxxx"

# Test 1: Simple signal
curl -s -X POST https://api.groq.com/openai/v1/chat/completions \
  -H "Authorization: Bearer $GROQ_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{
    "model": "llama-3.3-70b-specdec",
    "temperature": 0.1,
    "max_tokens": 512,
    "messages": [
      {
        "role": "system",
        "content": "Respond with JSON: {\"signal\": \"BUY\"|\"SELL\"|\"HOLD\", \"confidence\": 0-100}"
      },
      {
        "role": "user",
        "content": "BTC at 45230, RSI 65, above 200MA. Signal?"
      }
    ]
  }' | jq '.choices[0].message.content | fromjson'

# Expected output:
# {
#   "signal": "BUY",
#   "confidence": 78
# }
```

### Load Test (100 req/min)

```bash
#!/bin/bash

GROQ_API_KEY="gsk_xxxxxxxxxxxxxxxxxxxxxxxx"
N8N_WEBHOOK="https://your-n8n.com/webhook/claude-groq"

echo "Groq Load Test (100 requests)"
echo "=============================="

for i in {1..100}; do
  curl -s -X POST "$N8N_WEBHOOK" \
    -H "Content-Type: application/json" \
    -d '{
      "market_context": {
        "symbol": "BTC/USD",
        "price": 45230,
        "rsi": 65,
        "macd": "bullish"
      }
    }' &
  
  # Limit concurrency
  if (( i % 10 == 0 )); then
    wait
  fi
done

wait
echo "Load test complete"
```

### Performance Benchmark

```bash
#!/bin/bash

GROQ_API_KEY="gsk_xxxxxxxxxxxxxxxxxxxxxxxx"

echo "Groq Latency Test (p50, p95, p99)"
echo "=================================="

times=()
for i in {1..50}; do
  start=$(date +%s%N)
  curl -s -X POST https://api.groq.com/openai/v1/chat/completions \
    -H "Authorization: Bearer $GROQ_API_KEY" \
    -H "Content-Type: application/json" \
    -d '{
      "model": "llama-3.3-70b-specdec",
      "temperature": 0.1,
      "max_tokens": 512,
      "messages": [{"role": "user", "content": "BTC signal?"}]
    }' > /dev/null
  end=$(date +%s%N)
  latency=$(( (end - start) / 1000000 ))
  times+=($latency)
done

# Calculate percentiles
sorted=($(printf '%s\n' "${times[@]}" | sort -n))
p50=${sorted[24]}
p95=${sorted[47]}
p99=${sorted[49]}

echo "p50 (median):  ${p50}ms"
echo "p95:           ${p95}ms"
echo "p99:           ${p99}ms"
```

**Expected Results:**
- p50: 200-300ms
- p95: 400-500ms
- p99: 600-800ms

---

## 5. MONITORING & ALERTS

### n8n Metrics

```sql
-- Query n8n database for Groq fallback usage
SELECT 
  DATE(createdAt) as date,
  COUNT(*) as total_requests,
  SUM(CASE WHEN metadata->>'source' = 'groq_fallback' THEN 1 ELSE 0 END) as groq_fallback_count,
  ROUND(100.0 * SUM(CASE WHEN metadata->>'source' = 'groq_fallback' THEN 1 ELSE 0 END) / COUNT(*), 2) as groq_percent,
  ROUND(AVG(CAST(metadata->>'latency_ms' AS DECIMAL)), 0) as avg_latency_ms,
  ROUND(SUM(CAST(metadata->>'cost_usd' AS DECIMAL)), 4) as total_cost_usd
FROM workflow_execution
WHERE name = 'Claude → Groq Fallback Pipeline'
GROUP BY DATE(createdAt)
ORDER BY date DESC;
```

### Cost Alert (Monthly)

```javascript
// n8n Code node: Monthly cost check
const month = new Date().getMonth() + 1;
const year = new Date().getFullYear();

const monthlyQuery = `
  SELECT SUM(CAST(metadata->>'cost_usd' AS DECIMAL)) as total_cost
  FROM workflow_execution
  WHERE MONTH(createdAt) = ${month}
  AND YEAR(createdAt) = ${year}
`;

const cost = await db.query(monthlyQuery);
const monthlyBudget = 10; // $10/month

if (cost > monthlyBudget) {
  sendAlert(`Groq cost exceeded budget: $${cost.toFixed(2)} > $${monthlyBudget}`);
}
```

### Fallback Rate Alert

```javascript
// Alert if Groq fallback > 20%
const fallbackQuery = `
  SELECT 
    COUNT(*) as total,
    SUM(CASE WHEN metadata->>'source' = 'groq_fallback' THEN 1 ELSE 0 END) as fallback_count
  FROM workflow_execution
  WHERE createdAt > NOW() - INTERVAL '1 hour'
  AND name = 'Claude → Groq Fallback Pipeline'
`;

const result = await db.query(fallbackQuery);
const fallbackRate = result.fallback_count / result.total;

if (fallbackRate > 0.2) {
  sendAlert(`Groq fallback rate high: ${(fallbackRate*100).toFixed(1)}%\nCheck Claude API status`);
}
```

---

## 6. TROUBLESHOOTING

### Groq API Key Invalid

```bash
# Test API key
curl -X POST https://api.groq.com/openai/v1/chat/completions \
  -H "Authorization: Bearer $GROQ_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{"model":"llama-3.3-70b-specdec","messages":[{"role":"user","content":"test"}]}'

# Should return 200 OK, not 401
```

**Fix:** Regenerate API key at https://console.groq.com/keys

### Rate Limit Hit (429)

```
Error: "You are being rate limited. Please reduce the frequency of requests."
```

**Current limits:**
- Free tier: 30 requests/minute
- Paid tier: 300 requests/minute

**Solution:**
1. Upgrade to paid tier ($10/month for unlimited)
2. Implement request queue: max 25 req/min with backoff
3. Add jitter: sleep 100-500ms between requests

### Response Parse Error

```json
{
  "error": "Groq returned non-JSON response",
  "raw_response": "I can't parse this..."
}
```

**Cause:** Groq returning text instead of JSON format

**Fix:** Check system prompt enforces JSON:
```
"You are a fast financial signal analyzer. Respond ONLY with JSON."
```

### Timeout After 1.5s

```
Error: "Groq API timeout (>1.5s)"
```

**Cause:** Groq overloaded or network latency

**Solution:**
1. Increase timeout to 2s (trade-off: loses "fast fallback" value)
2. Retry with exponential backoff
3. Check Groq status: https://status.groq.com/

---

## 7. PRODUCTION CHECKLIST

- [ ] Groq API key stored in Railway env vars
- [ ] n8n workflow imported and activated
- [ ] Webhook trigger configured with auth token
- [ ] Market context format validated
- [ ] Response parsing tested with 10 real signals
- [ ] Fallback latency <500ms average (test with load)
- [ ] Cost tracking enabled in n8n
- [ ] Monitoring dashboard created (Grafana or n8n built-in)
- [ ] Alert: fallback rate >20%
- [ ] Alert: monthly cost >$10
- [ ] Runbook for "Groq API down" scenario
- [ ] Team trained on fallback behavior

---

## 8. ADVANCED OPTIMIZATIONS

### Caching (Avoid Redundant Calls)

```javascript
// n8n Code node: Cache recent signals (5 min TTL)
const cacheKey = `signal_${$json.market_context.symbol}`;
const cached = await cache.get(cacheKey);

if (cached && Date.now() - cached.timestamp < 5 * 60 * 1000) {
  return cached.signal;
}

// If not cached, call Claude/Groq
const signal = await callClaudeOrGroq($json.market_context);
await cache.set(cacheKey, { signal, timestamp: Date.now() });

return signal;
```

### Batch Processing (Cost Reduction)

```javascript
// Batch 100 market contexts, call Groq 1 time per symbol
const grouped = groupBy($json.contexts, 'symbol');

for (const [symbol, contexts] of grouped) {
  const signal = await groqSignal({
    symbol,
    latest_price: contexts[contexts.length - 1].price,
    analysis: contexts.map(c => `${c.rsi} ${c.macd}`)
  });
  // Broadcast signal to all consumers
}
```

### Parallel Fallback (Fastest Wins)

```javascript
// Call both Claude AND Groq in parallel, return whichever finishes first
const signals = await Promise.race([
  claude.signal(context),
  groq.signal(context)
]);

return signals;
```

---

## 9. NEXT STEPS

1. **Today:** Get Groq API key, test CURL command
2. **Tomorrow:** Import n8n workflow, activate, test webhook
3. **This week:** Integrate with Hermes, run load test
4. **This month:** Monitor cost/latency, optimize threshold

---

**Questions?** Check the full docs in `n8n-groq-fallback-node.md`

**Last Updated:** 2026-05-15
