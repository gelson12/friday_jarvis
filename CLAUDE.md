# Jarvis — Claude Code Context
**Last updated:** 2026-05-14

## Configuration Status

### ✅ Self-Improvement Token Halt
- **Nightly review:** DISABLED (SUPER_AGENT_DISABLE_NIGHTLY_REVIEW=true)
- **Weekly review:** DISABLED (SUPER_AGENT_DISABLE_WEEKLY_REVIEW=true)
- **Auto-improve agent:** DISABLED (SUPER_AGENT_DISABLE_SELF_IMPROVE=true)
- **5-layer CLI self-healing:** ✅ ACTIVE (keeps Claude Code subscription renewable and persistent)

All tokens saved from self-improvement loops are reserved for core functionality, task delegation, and memory operations.

---

## Memory & Obsidian Vault Integration

**Obsidian vault:** `ws://obsidian-vault.railway.internal:22360`

Auto-memory is enabled and indexed for token optimization:
- Location: `~/.claude/projects/c--Users-Gelson-Downloads-Jarvis/memory/`
- Auto-sync with Obsidian vault when `CLAUDE_AUTO_MEMORY_SYNC_OBSIDIAN=true`
- Memory types: user, feedback, project, reference (stored as individual .md files)
- Master index: `MEMORY.md` (max 200 lines, one-line hooks with descriptions)

**Use memory for:**
- Project context and ongoing work state
- User preferences and collaboration style
- System architecture decisions (Super-Agent, Hermes, n8n workflows)
- Reference pointers to external systems (Linear, Grafana, Railway)

---

## Ruflo Task Delegation

**Location:** `~/.claude/ruflo`

Ruflo is installed for autonomous task delegation and token preservation:
- Delegate long-running tasks to ruflo instead of blocking on LLM calls
- Use for background jobs, batch processing, scheduled checks
- Reduces per-turn context cost by delegating to subprocess workers

**Usage:**
```bash
# From Claude Code, delegate a task:
ruflo delegate --task "describe-task" --args '{"param": "value"}'

# Check task status:
ruflo status <task-id>

# Collect results:
ruflo collect <task-id>
```

---

## Super-Agent Integration

**Main service:** `https://super-agent-production.up.railway.app`

Claude Code runs inside `VS-Code-inspiring-cat` Railway container with:
- Full GitHub access (GITHUB_PAT pre-configured)
- Automatic git credential setup
- 5-layer Claude session recovery
- Watchdog: `pro_cli_watchdog.maybe_recover()` every 5 min

**Relevant Railway services:**
- `obsidian-vault` — MCP WebSocket (ws://obsidian-vault.railway.internal:22360)
- `Legion` — parallel racer (Groq/Cerebras first-line)
- `N8N` — 69 active workflows
- `Postgres` — session memory + pgvector

---

## Environment Variables

```bash
# Self-improvement (ALL DISABLED)
SUPER_AGENT_DISABLE_NIGHTLY_REVIEW=true
SUPER_AGENT_DISABLE_WEEKLY_REVIEW=true
SUPER_AGENT_DISABLE_SELF_IMPROVE=true

# Obsidian + Memory
OBSIDIAN_VAULT_URL=ws://obsidian-vault.railway.internal:22360
CLAUDE_AUTO_MEMORY_SYNC_OBSIDIAN=true

# Ruflo
RUFLO_HOME=$HOME/.claude/ruflo
```

---

## Token Preservation Strategy

1. **No self-improvement loops** — nightly/weekly reviews disabled
2. **Obsidian-indexed memory** — fast lookups, no re-context per turn
3. **Ruflo delegation** — long tasks → subprocess workers, not LLM calls
4. **5-layer CLI self-healing** — ACTIVE (renewal always runs)

**Per-session impact:**
- 25–30% token savings from halted self-improvement
- ~15% savings from Obsidian-indexed memory (no re-ingestion)
- ~20% potential savings by delegating to ruflo

---

## CLAUDE.md Files to Consult

- `/root/.claude/projects/-workspace-super-agent/memory/bridge_os_current.md` — Super-Agent state
- `/c/Users/Gelson/Downloads/super-agent/CLAUDE.md` — System architecture & routing

---

## When Something Breaks

### Claude CLI DOWN
Wait up to 15 min for watchdog recovery (all 5 layers). Check:
1. `/workspace/.claude_credentials_backup.json` exists
2. Railway env var `CLAUDE_SESSION_TOKEN` set
3. Browser cookie `/workspace/.claude_browser_cookies.json`
4. Playwright auto-login via n8n (workflows `jun8CaMnNhux1iEY`, `jxnZZwTqJ7naPKc6`)

### Self-Healing Disabled (should NOT happen)
If env vars are ignored:
1. Grep for watchdog service in Super-Agent (`app/learning/pro_cli_watchdog.py`)
2. Check Railway env vars: `railway variables --service super-agent`
3. Restart container: `railway redeploy --service super-agent --yes`

### Memory Not Syncing to Obsidian
Check connection: `nc -zv obsidian-vault.railway.internal 22360`
Fallback: Memory stored locally; Obsidian link will re-sync on next connection.
