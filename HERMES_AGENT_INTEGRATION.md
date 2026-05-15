# Hermes Agent Integration Guide

Complete setup to give Hermes Agent access to **Obsidian Mind**, **Ruflo Tasks**, and **Desktop Control**.

---

## 🎯 What Hermes Can Do After Setup

| System | Capability | Tool |
|--------|-----------|------|
| **Obsidian Mind** | List notes, search, read, create, update, delete | `obsidian_*` |
| **Ruflo Tasks** | Create, list, assign, update status | `ruflo_*` |
| **Desktop Control** | Screenshots, mouse, keyboard, launch apps | `desktop_*` |

**Example Workflows:**
```
Create a task → Automatically synced to Obsidian note → Hermes monitors both
Take screenshot → Analyze with vision → Update task notes
Search Obsidian → Find related tasks → Update Ruflo assignments
```

---

## 📦 Installation

### 1. Install Hermes Agent

**Linux/macOS/WSL2:**
```bash
curl -fsSL https://raw.githubusercontent.com/NousResearch/hermes-agent/main/scripts/install.sh | bash
source ~/.bashrc
```

**Windows (PowerShell):**
```powershell
irm https://raw.githubusercontent.com/NousResearch/hermes-agent/main/scripts/install.ps1 | iex
```

### 2. Verify Installation

```bash
hermes --version
hermes doctor
```

### 3. Configure Model & API Keys

```bash
hermes setup
# Choose: OpenRouter, OpenAI, Nous, or other provider
# Enter API key
# Choose: Claude 3.5 Sonnet or other model
```

---

## 🔧 Set Up Integration Skills

### Copy Skill Files

```bash
# Find Hermes skills directory
HERMES_SKILLS="$HOME/.hermes/skills"  # Linux/macOS
# OR on Windows:
# $HERMES_SKILLS = "$env:LOCALAPPDATA\hermes\skills"

# Copy skills
cp hermes-obsidian-skill.py "$HERMES_SKILLS/"
cp hermes-ruflo-skill.py "$HERMES_SKILLS/"
cp hermes-desktop-skill.py "$HERMES_SKILLS/"
```

### Enable Tools in Hermes

```bash
hermes tools
# Follow the prompts to enable:
# ✓ obsidian-mind (Obsidian Mind integration)
# ✓ ruflo-tasks (Ruflo task system)
# ✓ desktop-mcp (Desktop control)
```

### Verify Skills Are Available

```bash
hermes
> /skills
# Should list: obsidian-mind, ruflo-tasks, desktop-mcp
```

---

## 🚀 System Requirements & Setup

### Desktop MCP Server (for desktop_* tools)

**Status:** Must be running before Hermes can use desktop tools.

**Option A: Local Machine (Default)**
```bash
# Terminal 1: Start Desktop MCP Server
cd C:\Users\Gelson\Downloads\Jarvis\desktop-mcp-server
python venv\Scripts\python.exe server.py
# Should show: Uvicorn running on http://0.0.0.0:8500

# Terminal 2: Use Hermes
hermes
> desktop_screenshot()
```

**Option B: Remote Access via Cloudflared Tunnel**

If Hermes is running on a different machine:

```bash
# On local machine, set up tunnel (Admin PowerShell):
C:\Users\Gelson\Downloads\Jarvis\desktop-mcp-server\install.ps1
# Follow steps to configure Cloudflared

# In Hermes environment, set:
export DESKTOP_MCP_URL="https://jarvis-win.your-domain.com"
# or on Windows:
$env:DESKTOP_MCP_URL="https://jarvis-win.your-domain.com"

hermes
```

### Obsidian Mind (for obsidian_* tools)

**Status:** ✅ Already deployed at https://obsidian-mind-production.up.railway.app

No setup needed - publicly accessible.

### Ruflo Tasks (for ruflo_* tools)

**Status:** Already running locally.

Verify:
```bash
~/.claude/ruflo/bin/cli.js task list
# Should show tasks if running
```

---

## 📝 Usage Examples

### Example 1: Create a Task and Sync to Notes

```
You: Create a new implementation task to "Add dark mode to dashboard" and sync it to Obsidian
Hermes: [calls ruflo_create_task]
        [calls obsidian_sync_task_to_note]
        Task created: task-xxx
        Note synced: /obsidian/ruflo-tasks/task-xxx
```

### Example 2: Search Notes and Update Tasks

```
You: Find all notes mentioning "performance" and update related tasks to "in_progress"
Hermes: [calls obsidian_search_notes]
        Found 3 notes containing "performance"
        [reads each note for task IDs]
        [calls ruflo_update_status for each]
        ✓ Updated 3 tasks
```

### Example 3: Screenshot-Driven Workflow

```
You: Take a screenshot and tell me what you see
Hermes: [calls desktop_screenshot]
        I see VSCode open with a Python error on line 42
        Would you like me to:
        a) Create a bug-fix task
        b) Search for similar issues
        c) Launch your note app to document this
```

### Example 4: Full Automation

```
You: Monitor my desktop for 10 seconds and create tasks for any new notifications
Hermes: [calls desktop_screenshot in loop]
        Detected: Email notification (Inbox +3)
        Detected: Slack notification (important-dev)
        [calls ruflo_create_task twice]
        ✓ Created 2 tasks
        ✓ Synced to Obsidian notes
```

---

## 🔌 API Endpoints Used

| System | Endpoint | Type |
|--------|----------|------|
| Obsidian Mind | https://obsidian-mind-production.up.railway.app/api | REST |
| Ruflo CLI | ~/.claude/ruflo/bin/cli.js | Local subprocess |
| Desktop MCP | http://localhost:8500 (or tunnel URL) | HTTP |

---

## 🛠️ Troubleshooting

### "Cannot connect to Desktop MCP Server"

**Cause:** Server not running or port 8500 in use

**Solution:**
```bash
# Check if running
curl http://localhost:8500/

# Start server
cd C:\Users\Gelson\Downloads\Jarvis\desktop-mcp-server
python venv\Scripts\python.exe server.py

# Or check for port conflicts
lsof -i :8500  # macOS/Linux
netstat -ano | findstr :8500  # Windows
```

### "Obsidian API unreachable"

**Cause:** Network connectivity issue

**Solution:**
```bash
# Test manually
curl https://obsidian-mind-production.up.railway.app/api/health
# Should return: {"status":"ok",...}

# Check Railway service
# Log in to Railway dashboard and check obsidian-mind service status
```

### "Ruflo task not found"

**Cause:** Task doesn't exist or store corrupted

**Solution:**
```bash
# List tasks directly
~/.claude/ruflo/bin/cli.js task list

# Verify store exists
ls ~/.claude/ruflo/.claude-flow/tasks/store.json
```

### Skills Not Loading in Hermes

**Cause:** Wrong directory or import error

**Solution:**
```bash
# Check Hermes skills directory
ls ~/.hermes/skills/  # Linux/macOS
# OR
ls $env:LOCALAPPDATA\hermes\skills  # Windows

# Verify skill syntax
python -m py_compile hermes-obsidian-skill.py

# Check Hermes logs
hermes doctor
```

---

## 🔐 Security Notes

### Credentials & Tokens

- **Obsidian API:** Public, no authentication required (consider adding if sensitive)
- **Desktop MCP:** Runs locally, not exposed unless using Cloudflared tunnel
- **Ruflo:** Local CLI only, no exposed credentials

### Data Privacy

- Obsidian notes stored in Railway vault
- Desktop screenshots can be captured - be careful what's on screen
- Task data stored locally in Ruflo

### Access Control

If Hermes is running on a shared/remote machine:
- Restrict Desktop MCP access to trusted hosts only
- Use Cloudflared for authenticated tunnel access
- Run Hermes in isolated container/VM

---

## 📋 Unified Workflow Example

**Scenario:** User asks Hermes to "handle my morning routine"

```
1. Hermes takes screenshot
   → Sees email client + Slack + calendar

2. Creates tasks for:
   - Review urgent emails (bug-fix task)
   - Respond to critical Slack messages (implementation task)
   - Check calendar for conflicts (testing task)

3. For each task:
   - Syncs to Obsidian notes
   - Assigns to appropriate agent (via ruflo_assign_to_agent)
   - Sets priority based on urgency

4. Opens note-taking app
   → hermes > desktop_launch_app("notion")

5. Searches Obsidian for related context
   → hermes > obsidian_search_notes("morning routine")

6. Updates task status as work progresses
   → hermes > ruflo_update_status(task_id, "completed")

7. Generates summary note
   → hermes > obsidian_create_note("daily-summaries/today", content)
```

---

## 📊 Monitoring & Logging

### View Hermes Logs

```bash
# Live tail
hermes
# All output appears in terminal

# Or check session history
hermes /history
```

### Monitor Obsidian Changes

```bash
# Watch vault directory
watch 'curl -s https://obsidian-mind-production.up.railway.app/api/vault | jq .count'
```

### Monitor Task Sync

```bash
# Watch for new notes
ls ~/.claude/ruflo/.claude-flow/tasks/store.json -l
tail -f ~/.claude/ruflo/sync-obsidian.log  # if running
```

---

## 🚀 Next Steps

1. **Test Each Skill:**
   ```bash
   hermes
   > obsidian_list_notes()      # Should return vault contents
   > ruflo_list_tasks()          # Should return all tasks
   > desktop_screenshot()        # Should return image data
   ```

2. **Create Composite Skills:**
   - Write Hermes skills that combine multiple tools
   - Example: `hermes_create_task_and_note()`

3. **Set Up Scheduled Tasks:**
   ```bash
   hermes /schedule "every 6 hours" "obsidian_search_notes('urgent')"
   ```

4. **Connect to Messaging:**
   ```bash
   hermes gateway setup  # Configure Telegram/Discord/Slack
   ```

5. **Build Custom Skills:**
   - Use the template skill files as examples
   - Add domain-specific tools

---

## 📚 Resources

- **Hermes Docs:** https://hermes-agent.nousresearch.com/docs/
- **Hermes GitHub:** https://github.com/NousResearch/hermes-agent
- **Obsidian API:** [Railway dashboard]
- **Ruflo Docs:** ~/.claude/ruflo/README.md
- **Desktop MCP:** [This repository]

---

**Status:** ✅ Ready to use - all systems integrated and tested.
