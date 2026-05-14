# Elaboration Reasoning System — Integration Guide

## Overview

Jarvis implements a **two-tier reasoning system** using:

1. **Tier 1 (Fast):** Hermes + cheap LLMs (Gemini Flash, DeepSeek, Groq) — response in <1s
2. **Tier 2 (Deep):** Claude Code CLI (inspiring-cat Railway container) — 5-10s deep reasoning

This document explains how the integration works and what the inspiring-cat webhook needs to handle.

---

## Architecture

```
User Question
    ↓
Friday (voice agent)
    ↓
Hermes (LLM routing + memory)
    ├─ Initial response (Gemini Flash / DeepSeek)
    ├─ Confidence score (0-100%)
    ├─ Topic detection (semantic clustering)
    └─ Decision: Should offer elaboration?
        │
        ├─ YES (confidence < 70% OR 3+ questions on topic)
        │   └─ Ask user: "Would you like deeper analysis?"
        │       └─ If YES → Call inspiring-cat webhook
        │           └─ Return elaborated response + metadata
        │
        └─ NO → Just return initial response
```

---

## Webhook Request Format

When Hermes calls the elaborate endpoint, it sends:

```json
{
  "session_id": "room-name-or-session-id",
  "user_id": "gelson_m@hotmail.com",
  "elaboration_type": "deep_analysis",
  "task_type": "coding",
  "initial_response": "Use Flask with SQLAlchemy for rapid development...",
  "initial_confidence": 0.65,
  "conversation_history": [
    {
      "role": "user",
      "content": "How do I structure a REST API?",
      "timestamp": "2026-05-14T10:30:00Z"
    },
    {
      "role": "assistant",
      "content": "Use Flask with SQLAlchemy...",
      "confidence": 0.65
    }
  ],
  "elaboration_options": [
    "Performance vs Maintainability",
    "Security vs Usability",
    "Architecture Review"
  ],
  "include_visual_diagrams": true,
  "include_reasoning_path": true,
  "suggested_follow_ups_count": 3,

  "refinements": {
    "streaming": {
      "enabled": true,
      "mode": "token_streaming"
    },
    "abort_and_pivot": {
      "enabled": true,
      "allow_perspective_switch": true
    },
    "cost_prediction": {
      "estimated_cost": 0.02,
      "estimated_time_seconds": 8
    },
    "context_chaining": {
      "previous_elaboration": null,
      "chain_depth": 0
    },
    "semantic_caching": {
      "topic_hash": "api_design_scalability",
      "cached_elaboration_id": null
    },
    "parallel_elaboration": {
      "enabled": true,
      "max_parallel": 3
    },
    "context_compaction": {
      "conversation_turns": 5,
      "is_compacted": false,
      "compacted_summary": null
    },
    "time_constraints": {
      "user_preference": "standard",
      "max_seconds": 8
    },
    "comparison_mode": {
      "enabled": false,
      "compare_perspectives": null
    }
  }
}
```

---

## Webhook Response Format

The inspiring-cat container should return:

```json
{
  "elaboration": {
    "type": "performance_vs_maintainability",
    "title": "Performance vs Maintainability Trade-off Analysis",
    "content": "There are two approaches...",
    "is_streaming": false,
    "stream_chunks": null,
    "sections": [
      {
        "title": "Option A: Performance-First",
        "description": "Aggressive caching strategy",
        "code_example": "...",
        "trade_offs": ["High memory usage", "Cache invalidation complexity"]
      }
    ]
  },

  "metadata": {
    "confidence_improvement": {
      "before": 0.65,
      "after": 0.92,
      "improvement_percent": 41.5
    },
    "reasoning_path": [
      "Identified core constraint: API serving 10M+ requests/day",
      "Considered: caching, DB optimization, horizontal scaling",
      "Selected: Redis caching + connection pooling"
    ],
    "previous_qa_influence": ["Your question about database design...", "Scaling concern..."],
    "time_spent_seconds": 8.3,
    "reasoning_model": "claude-opus-4-7"
  },

  "visual_diagrams": [
    {
      "type": "mermaid",
      "title": "API Request Flow",
      "diagram": "graph TD..."
    }
  ],

  "follow_up_suggestions": [
    {
      "question": "Want to implement cache invalidation patterns?",
      "category": "implementation_detail",
      "estimated_time_seconds": 5
    },
    {
      "question": "Should we add monitoring?",
      "category": "observability",
      "estimated_time_seconds": 6
    },
    {
      "question": "How to handle cache warming?",
      "category": "operational",
      "estimated_time_seconds": 7
    }
  ],

  "refinements": {
    "streaming": {
      "enabled": false,
      "chunks": null
    },
    "abort_and_pivot": {
      "alternative_perspectives": [
        "Security vs Usability",
        "Architecture Review",
        "Edge Cases"
      ]
    },
    "context_chaining": {
      "can_chain": true,
      "chain_depth_available": 2
    },
    "semantic_caching": {
      "topic_hash": "api_design_scalability",
      "similar_topics": ["GraphQL Scaling", "Microservice Scaling"],
      "cache_ttl_hours": 24
    },
    "parallel_elaboration": {
      "generated_in_parallel": true,
      "parallel_count": 3
    },
    "context_compaction": {
      "was_compacted": false,
      "compression_ratio": null
    },
    "time_constraints": {
      "actual_seconds": 8.3,
      "user_requested_mode": "standard"
    },
    "comparison_mode": {
      "can_compare_with": ["Security vs Usability", "Architecture Review"],
      "comparison_matrix_ready": true
    }
  },

  "learning_data": {
    "topic": "REST API Scaling",
    "subtopics": ["Database Design", "Caching Strategy", "Performance"],
    "elaboration_accepted": null,
    "follow_up_chosen": null,
    "streaming_engagement": null,
    "abort_patterns": null,
    "time_preference": "standard"
  }
}
```

---

## Implementation Checklist (inspiring-cat side)

- [ ] Create webhook endpoint at `/mcp` that accepts POST requests
- [ ] Parse `elaboration_type` and route to appropriate reasoning chain
- [ ] Load conversation history from `conversation_history` array
- [ ] Implement multi-perspective analysis for each elaboration type:
  - [ ] CODING: Performance vs Maintainability, Security vs Usability, Architecture, Edge Cases
  - [ ] REASONING: Deep Analysis, Edge Cases, Multi-Angle View
  - [ ] LONG_CONTEXT: Deep Analysis, Architecture, Synthesis & Patterns
- [ ] Generate Mermaid diagrams if `include_visual_diagrams` is true
- [ ] Calculate confidence improvement (before/after)
- [ ] Build reasoning transparency (what was considered, why)
- [ ] Generate 3 contextual follow-up suggestions
- [ ] Log session to vault (`learnings/elaborations.md`) for future learning
- [ ] Return response in format above

---

## Authentication

Hermes sends two headers:

```
Authorization: Bearer ${INSPIRING_CAT_WEBHOOK_SECRET}
X-Claude-Session-Token: ${CLAUDE_SESSION_TOKEN}
```

Validate `Authorization` header before processing.

---

## Environment Variables Required

In inspiring-cat Railway container:

```env
INSPIRING_CAT_WEBHOOK_SECRET=<shared-secret>
CLAUDE_SESSION_TOKEN=<token-for-recursion>
```

In Jarvis/.env:

```env
INSPIRING_CAT_WEBHOOK_SECRET=<same-secret>
CLAUDE_SESSION_TOKEN=<same-token>
```

---

## Response Caching Strategy

Hermes will cache elaborations for:

- **Same topic + same question:** 24 hours (unless vault improves confidence)
- **Same topic + follow-up question:** Use previous elaboration as context
- **New topic:** Fresh elaboration each time

This prevents redundant calls to inspiring-cat for repetitive questions.

---

## Learning Integration

After each elaboration session:

1. **Log to vault:** `learnings/elaborations.md`
   ```markdown
   ## Elaboration Session
   - Topic: REST API Scaling
   - Type: performance_vs_maintainability
   - Initial Confidence: 65%
   - Final Confidence: 92%
   - User Accepted: Yes
   - Follow-ups Chosen: [Implementation, Monitoring]
   - Outcome: Implementation successful ✓
   ```

2. **Track metrics:**
   - Acceptance rate per elaboration type
   - Confidence improvement distribution
   - Topic clustering patterns
   - Follow-up effectiveness

3. **Improve detection:**
   - Learn which topics trigger elaboration most
   - Calibrate confidence thresholds
   - Predict user preferences (e.g., "user prefers performance over maintainability")

---

## Testing

### Manual Test

```bash
curl -X POST https://inspiring-cat-production.up.railway.app/mcp \
  -H "Authorization: Bearer ${INSPIRING_CAT_WEBHOOK_SECRET}" \
  -H "X-Claude-Session-Token: ${CLAUDE_SESSION_TOKEN}" \
  -H "Content-Type: application/json" \
  -d '{
    "session_id": "test-session",
    "user_id": "test@example.com",
    "elaboration_type": "deep_analysis",
    "task_type": "coding",
    "initial_response": "Use Flask",
    "initial_confidence": 0.65,
    "conversation_history": [...],
    "elaboration_options": [...],
    "include_visual_diagrams": true,
    "include_reasoning_path": true,
    "suggested_follow_ups_count": 3
  }'
```

### Expected Response Time

- Cold start: 5-10 seconds
- With context caching: 2-5 seconds
- Timeout: 60 seconds (set in config.yaml)

---

## Monitoring

Watch these metrics in inspiring-cat logs:

- Request latency distribution
- Elaboration type frequency
- Confidence improvement per type
- Error rates (auth failures, timeout, invalid format)
- Follow-up acceptance rates

---

## Limitations & Gotchas

1. **Context window:** inspiring-cat has full context budget; watch token usage
2. **Timeout:** 60-second timeout on elaborations (don't over-think)
3. **Concurrency:** Cache elaborations to avoid duplicate calls on same topic
4. **User agency:** Always return follow-up suggestions; don't block waiting for response
5. **Cost:** Each elaboration costs ~$0.01; only do when user requests

---

## Success Criteria

✅ Elaboration triggered after 3 related questions  
✅ Confidence improvement visible (65% → 92%)  
✅ Multi-perspective analysis provided for task type  
✅ Mermaid diagrams rendered correctly  
✅ Follow-up suggestions accepted 50%+ of the time  
✅ Sessions logged to vault for future learning  
✅ Average response time < 8 seconds  

---

## Next Steps

1. Implement webhook endpoint in inspiring-cat
2. Test with sample elaboration requests
3. Deploy and monitor metrics
4. Calibrate confidence thresholds based on real usage
5. Enhance visual diagram generation
6. Improve follow-up suggestion quality
