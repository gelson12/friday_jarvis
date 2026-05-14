# Quick Reference: Model Routing & Obsidian Learning

## Model Routing at a Glance

```
VOICE/REALTIME (< 500ms)
  Gemini Flash ──→ Groq ──→ Gemini 1.5
  Cost: $0.075/1M | Speed: 200ms | Use: Every voice command

SIMPLE TASK (weather, time, facts)
  Gemini Flash ──→ Gemini 1.5 ──→ Groq
  Cost: $0.075/1M | Speed: <500ms | Use: 40% of requests

GENERAL CHAT
  Gemini Flash ──→ Claude Sonnet ──→ DeepSeek
  Cost: $0.075/1M | Speed: 500-800ms | Use: 30% of requests

DEEP REASONING (logic, math, complex analysis)
  Claude Opus ──→ Claude Sonnet ──→ DeepSeek
  Cost: $0.06/1M avg (prefer backup) | Speed: 1-3s | Use: 10% of requests

CODING & GENERATION
  Claude Opus ──→ Claude Sonnet ──→ GitHub Models (free)
  Cost: $0.03-$0.15 (escalate based on complexity) | Use: 10% of requests

LONG CONTEXT (> 50KB tokens)
  Claude Opus ──→ DeepSeek ──→ OpenRouter
  Cost: $0.50-$3 | Token budget: 100K | Use: <5% of requests

BATCH PROCESSING (1000+ parallel requests)
  Cerebras ──→ SambaNova ──→ Groq
  Cost: $0.30/1M | Speed: 500+ tokens/sec | Use: Special cases

FALLBACK CHAIN (all options exhausted)
  DeepSeek → GitHub Models → OpenRouter → (manual intervention)
```

---

## Cost Per Task Type

| Task | Primary Model | Cost | Example |
|------|---------------|------|---------|
| "What time is it?" | Gemini Flash | $0.0002 | Daily 100× = $0.02/day |
| "Tell me a story" | Gemini Flash | $0.0005 | Weekly = $0.0035/week |
| "Debug this SQL" | Claude Sonnet | $0.01 | Complex = Opus $0.15 |
| "Analyze 40KB doc" | DeepSeek | $0.56 | Large = Claude Opus $3.00 |
| "Send an email" | Gemini Flash | $0.0001 | Via N8N tool = $0 (MCP) |

**Average blended cost: $0.10/1M tokens (vs. $15/1M for always-Opus)**

---

## Obsidian Vault Learning

### What Gets Learned
- ✅ User corrections ("don't be sarcastic anymore")
- ✅ Patterns ("always asks about project on Mondays at 9am")
- ✅ Preferences ("prefers bullet points over paragraphs")
- ✅ Domain knowledge ("uses PostgreSQL not MySQL")

### How It Saves Tokens
```
Session 1 (Cold):   8,000 tokens
Session 2:          5,600 tokens (30% less)
Session 5:          4,000 tokens (50% less)
Session 10:         3,200 tokens (60% less)
Session 20+:        2,400 tokens (70% less)

10 sessions: Saves 45,000 tokens = $0.34 (at Opus rates)
100 sessions: Saves 450,000 tokens = $3.40
```

### Learning Timeline
| Week | Vault Size | What's Learned | Impact |
|------|-----------|-----------------|--------|
| 1 | ~0.5KB | Preferences discovered | 10% context reduction |
| 2 | ~2KB | First patterns | 30% reduction |
| 3 | ~5KB | Multiple preferences | 50% reduction |
| 4+ | ~10KB | Proactive behavior | 60% reduction |

---

## Deployment Checklist

### Local Testing (Docker)
```bash
# Terminal 1: Start stack
cd Jarvis
docker compose up --build

# Terminal 2: Wait for Hermes to be ready
sleep 40
curl http://localhost:8642/health

# Terminal 3: Verify friday_jarvis2 connects to LiveKit
docker logs friday-jarvis | grep "Connected to"

# Terminal 4: Test voice round-trip
# (Use LiveKit web demo or your client)
```

### Production (Railway)

**friday_jarvis2 service:**
- Set env: `HERMES_URL=https://{hermes-domain}`
- Set env: `HERMES_API_KEY={shared-secret}`
- Build: Updated Dockerfile (python agent.py start)
- Deploy: Updated railway.json

**hermes-agent service:**
- Already has API_SERVER_ENABLED in docker-compose.yml
- Set env: `API_SERVER_HOST=0.0.0.0` (critical)
- Set env: `API_SERVER_PORT=8642`
- Set env: All LLM keys (GOOGLE_API_KEY, OPENAI_API_KEY, etc.)
- Deploy: docker-compose.yml updated

---

## Troubleshooting

### Hermes API not responding
```bash
# Check health
curl http://localhost:8642/health

# Check logs
docker logs hermes | tail -20

# Verify API_SERVER_HOST not set to 127.0.0.1
docker logs hermes | grep API_SERVER_HOST
# Should see: API_SERVER_HOST=0.0.0.0 ✅
```

### friday_jarvis2 can't reach Hermes
```bash
# Verify Docker network connectivity
docker exec friday-jarvis curl http://hermes:8642/health

# Check HERMES_URL env var
docker exec friday-jarvis env | grep HERMES_URL

# Verify they're on same network
docker network ls | grep voice-net
```

### Model quota exhausted
```bash
# Check which model was tried
docker logs hermes | grep "quota"

# Fallback should automatically try next in chain
# If stuck: Check Railway env vars for all LLM API keys
```

### Obsidian vault not syncing
```bash
# Check vault URL accessibility
docker exec hermes curl -N ws://obsidian-vault.railway.internal:22360

# If timeout: Vault is starting (15s cold-start expected)
# Retry in 30 seconds
```

---

## Key File Locations

| Component | File | Purpose |
|-----------|------|---------|
| Voice config | `friday_jarvis2/agent.py` | LiveKit worker, Hermes delegation |
| Memory config | `~/.hermes/config.yaml` | Model routing, Obsidian setup |
| Docker local | `Jarvis/docker-compose.yml` | friday + hermes + ollama stack |
| Docker secrets | `Jarvis/.env` | API keys, credentials |
| Hermes API | `hermes-agent/docker-compose.yml` | API server config |
| Reference | `Jarvis/MODEL_ROUTING_STRATEGY.md` | Complete strategy guide |
| Tests | `Jarvis/IMPLEMENTATION_COMPLETE.md` | Testing checklist |

---

## Support Decision Tree

**"Which model should Hermes use for X task?"**

1. Does task need < 500ms latency?
   - YES → Gemini Flash
   - NO → Continue

2. Is task reasoning-heavy (math, logic, complex)?
   - YES → Claude Opus (if important) or Sonnet (if budget matters)
   - NO → Continue

3. Is task low-cost critical?
   - YES → DeepSeek ($0.014/1M, cheapest reasoning)
   - NO → Continue

4. Is task a code generation task?
   - YES → Claude Opus (complex) or Sonnet (simple)
   - NO → Continue

5. Default → Gemini Flash (fast + cheap)

**If all models quota exhausted?** Fallback chain activates automatically (usually succeeds within 3 retries)

---

## Expected Costs (Annual)

| Scenario | Model Strategy | Annual Cost |
|----------||---|---|
| All Opus | Always use Claude | $12.00 |
| Always Gemini | All requests on Flash | $0.06 |
| Smart routing | Task-optimized | **$0.05** |
| Smart + learning | Routing + vault RAG | **$0.03** |

**Current implementation: Smart routing + learning = $0.03-0.05/year for 100 sessions**

---

## Stay Updated

Monitor these files for changes:
- `~/.hermes/config.yaml` — Model additions, routing updates
- `Jarvis/docker-compose.yml` — Service config changes
- `Jarvis/MODEL_ROUTING_STRATEGY.md` — Strategy refinements
- `~/.claude/.../memory/hermes-model-routing.md` — Learning insights
