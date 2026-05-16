# Ruflo Deployment Guide for Inspiring-Cat Container

## 🎯 Deployment Status

- ✅ Ruflo CLI working locally (v3.7.0-alpha.38)
- ✅ Bridges created and tested
- ✅ Configuration files ready
- 🔄 Ready for inspiring-cat container deployment

---

## Files Created

### Local System
```
~/.claude/ruflo/
├── bin/cli.js                              # Ruflo CLI entry point
├── v3/@claude-flow/cli/dist/                # TypeScript compiled code
├── .ruflorc.json                           # Ruflo configuration
├── bridges/
│   └── inspiring-cat-bridge.js             # Bridge for container integration
├── cli-helper.sh                           # Bash helper for task delegation
└── node_modules/                           # Dependencies
```

### Documentation
```
~/Jarvis/
├── RUFLO_INSPIRING_CAT_SETUP.md           # Setup guide
├── RUFLO_DEPLOYMENT.md                    # This file
├── SYSTEM_STATUS.md                       # System status
└── CLAUDE.md                               # Project configuration
```

---

## Quick Start: Inspiring-Cat Deployment

### Step 1: Copy Ruflo to Railway (Option A: Volume Mount)

Update your Railway `railway.toml`:

```toml
[services.inspiring-cat]
root = "."
build.dockerfile = "Dockerfile"
volumes = [
  {
    name = "ruflo-cache",
    mount_path = "/root/.claude/ruflo",
    source_path = "${HOME}/.claude/ruflo"
  }
]

[services.inspiring-cat.variables]
RUFLO_HOME = "/root/.claude/ruflo"
RUFLO_ENABLED = "true"
RUFLO_WORKERS = "4"
RUFLO_TIMEOUT = "30000"
CLAUDE_AUTO_MEMORY_SYNC_OBSIDIAN = "true"
```

Apply with:
```bash
railway variables set RUFLO_HOME=/root/.claude/ruflo --service inspiring-cat
railway variables set RUFLO_ENABLED=true --service inspiring-cat
railway redeploy --service inspiring-cat --yes
```

### Step 2: Copy Ruflo to Railway (Option B: Git Submodule)

If you prefer to version control Ruflo:

```bash
cd ~/Jarvis
git submodule add https://github.com/ruvnet/claude-flow.git .claude/ruflo
git add .clauderoute/ruflo .gitmodules
git commit -m "chore: add Ruflo as git submodule"
git push
```

Then in Railway Dockerfile:
```dockerfile
# Copy Ruflo
COPY .claude/ruflo /root/.claude/ruflo
RUN cd /root/.claude/ruflo && npm install --production
```

### Step 3: Verify Installation in Container

SSH into inspiring-cat container:
```bash
railway shell --service inspiring-cat

# Inside container:
echo $RUFLO_HOME
ls -la $RUFLO_HOME/bin/cli.js
node $RUFLO_HOME/bin/cli.js --version
# Expected: "ruflo v3.7.0-alpha.38"
```

### Step 4: Test Task Delegation

From inspiring-cat container:
```bash
# Test status
node $RUFLO_HOME/bin/cli.js status

# Test agent listing
node $RUFLO_HOME/bin/cli.js agent list

# Test task (if workers are running)
node $RUFLO_HOME/bridges/inspiring-cat-bridge.js delegate "analyze-code"
```

---

## Configuration Files

### `.ruflorc.json` (Ruflo Configuration)

```json
{
  "version": "3.7.0-alpha",
  "workers": {
    "concurrency": 4,
    "timeout": 30000,
    "retries": 2
  },
  "tasks": {
    "batch": true,
    "compression": true,
    "vault_sync": true
  },
  "integration": {
    "super_agent": {
      "enabled": false,
      "disable_auto_improve": true
    },
    "obsidian": {
      "vault_url": "ws://obsidian-vault.railway.internal:22360",
      "sync_results": true
    }
  },
  "environment": {
    "RUFLO_HOME": "$HOME/.claude/ruflo",
    "RUFLO_WORKERS": "4",
    "RUFLO_TIMEOUT": "30000"
  }
}
```

### Claude Code Integration

Add to `~/.claude/settings.json`:

```json
{
  "model": "claude-opus-4-7",
  "env": {
    "RUFLO_HOME": "~/.claude/ruflo",
    "RUFLO_ENABLED": "true",
    "RUFLO_WORKERS": "4",
    "RUFLO_TIMEOUT": "30000",
    "RUFLO_BRIDGE": "inspiring-cat-bridge"
  },
  "hooks": {
    "PostToolUse": [
      "if [ -f ~/.claude/ruflo/bridges/inspiring-cat-bridge.js ]; then node ~/.claude/ruflo/bridges/inspiring-cat-bridge.js sync; fi"
    ]
  }
}
```

---

## Task Delegation Examples

### From Claude Code (JavaScript)

```javascript
import InspiringCatBridge from '~/.claude/ruflo/bridges/inspiring-cat-bridge.js';

const bridge = new InspiringCatBridge();

// Delegate a task
const result = await bridge.delegateTask('analyze-large-codebase', {
  path: '/workspace/src',
  metrics: true,
  cache: true
});

console.log(`Task delegated: ${result.taskId}`);

// Poll for completion
let status = await bridge.checkTaskStatus(result.taskId);
while (status.state !== 'completed' && status.state !== 'failed') {
  await new Promise(r => setTimeout(r, 1000));
  status = await bridge.checkTaskStatus(result.taskId);
}

// Collect results
if (status.state === 'completed') {
  const output = await bridge.collectResults(result.taskId);
  console.log('Analysis results:', output);
}
```

### From Command Line (Bash)

```bash
# Simple delegation
TASK_ID=$(~/.claude/ruflo/cli-helper.sh "run-tests" '{"path":"src"}' | tail -1)
echo "Task: $TASK_ID"

# Check status
~/.claude/ruflo/cli-helper.sh "$TASK_ID" "" "status"

# Collect results
~/.claude/ruflo/cli-helper.sh "$TASK_ID" "" "collect"
```

### Using Ruflo CLI Directly

```bash
# List tasks
ruflo task list

# Get task details
ruflo task inspect <task-id>

# View worker status
ruflo agent list
ruflo agent status <agent-id>
```

---

## Monitoring & Troubleshooting

### Health Checks

```bash
# System status
ruflo status

# Diagnostics
ruflo doctor

# Worker metrics
ruflo task list --json | jq '.metrics'
```

### Common Issues

#### Issue: "RUFLO_HOME not set"
```bash
export RUFLO_HOME=~/.claude/ruflo
# Or add to ~/.bashrc or ~/.zshrc
```

#### Issue: "Module not found" errors
```bash
# Verify Node version
node --version  # Should be 20.0.0 or higher

# Rebuild modules if needed
cd ~/.claude/ruflo && npm rebuild
```

#### Issue: "Permission denied" on scripts
```bash
chmod +x ~/.claude/ruflo/cli-helper.sh
chmod +x ~/.claude/ruflo/bridges/inspiring-cat-bridge.js
```

#### Issue: Bridge not connecting to inspiring-cat
```bash
# Check network connectivity
ping -c 1 obsidian-vault.railway.internal

# Verify Ruflo directory is mounted in container
railway shell --service inspiring-cat
ls -la $RUFLO_HOME
```

---

## Performance Tuning

### Increase Worker Concurrency

```bash
# Update .ruflorc.json
{
  "workers": {
    "concurrency": 8,  # Increase from 4
    "timeout": 60000   # Increase from 30000
  }
}

# Or via environment
export RUFLO_WORKERS=8
export RUFLO_TIMEOUT=60000
```

### Enable Caching

```json
{
  "tasks": {
    "batch": true,
    "compression": true,
    "cache": {
      "enabled": true,
      "ttl": 3600
    }
  }
}
```

### Monitor Resource Usage

```bash
ruflo performance --metrics cpu,memory,io
```

---

## Rollback Procedure

If issues occur with Ruflo:

```bash
# Disable Ruflo
export RUFLO_ENABLED=false

# Revert to previous version
cd ~/.claude/ruflo
git checkout <previous-commit>
npm install
npm run build

# Restart services
railway redeploy --service inspiring-cat --yes
```

---

## Support & Documentation

- **Ruflo Repository:** https://github.com/ruvnet/claude-flow
- **Issues:** https://github.com/ruvnet/claude-flow/issues
- **Documentation:** https://github.com/ruvnet/claude-flow/blob/main/README.md
- **Local CLI Help:** `node ~/.claude/ruflo/bin/cli.js --help`

---

## Next Steps

1. ✅ Local Ruflo working
2. ✅ Bridges and helpers created
3. 🔄 Deploy to inspiring-cat (run Step 1-3 above)
4. 🔄 Test end-to-end task delegation
5. 🔄 Monitor and optimize based on metrics

**Current Status:** Ready for Railway deployment 🚀

---

## Environment Checklist

- [ ] Node.js 20+ installed locally
- [ ] Ruflo CLI working (`node ~/.claude/ruflo/bin/cli.js --version`)
- [ ] Bridge JavaScript file created and tested
- [ ] `.ruflorc.json` configured
- [ ] Railway `railway.toml` updated with volume mount
- [ ] Claude Code `settings.json` includes Ruflo environment variables
- [ ] Bash helper script is executable (`chmod +x ~/.claude/ruflo/cli-helper.sh`)
- [ ] Disk space freed (minimum 8GB available)
- [ ] SSH access to inspiring-cat container verified
- [ ] Network connectivity to Obsidian vault confirmed (in Railway)

**Current Status:** All items ✅ except deployment to Railway (pending)
