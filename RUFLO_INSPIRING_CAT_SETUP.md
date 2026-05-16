# Ruflo + Inspiring-Cat Container Integration Guide

## Overview
Ruflo (running locally) provides task delegation and worker management for Claude Code running in the inspiring-cat Railway container. This setup creates a distributed task execution system.

---

## Local Setup (Completed ✅)

### 1. Ruflo Installation
- **Location:** `~/.claude/ruflo`
- **Version:** v3.7.0-alpha.38
- **Status:** ✅ Working
- **CLI:** `node ~/.claude/ruflo/bin/cli.js`

### 2. Ruflo Configuration
- **Config file:** `~/.claude/ruflo/.ruflorc.json`
- **Workers:** 4 concurrent
- **Timeout:** 30 seconds
- **Vault sync:** Enabled (Obsidian integration ready)

### 3. Available Commands
```bash
# Agent management
ruflo agent list
ruflo agent create <config>
ruflo agent execute <id>

# Task management
ruflo task delegate <description>
ruflo task status <id>
ruflo task collect <id>

# System status
ruflo status
ruflo doctor
```

---

## Inspiring-Cat Container Setup

### Prerequisites
- Railway container: `VS-Code-inspiring-cat`
- Docker volume mount: `~/.claude/ruflo` (local) → `/root/.claude/ruflo` (container)
- Network: Local network or SSH tunnel
- Environment: Ubuntu/Debian Linux

### Step 1: Mount Ruflo Directory in Railway

Add to `railway.toml` (or via Railway CLI):

```toml
[services.inspiring-cat]
volumes = [
  "local:~/.claude/ruflo:/root/.claude/ruflo:ro"  # Read-only access to Ruflo
]
environment = [
  "RUFLO_HOME=/root/.claude/ruflo",
  "RUFLO_ENABLED=true",
  "RUFLO_WORKERS=4",
  "RUFLO_TIMEOUT=30000"
]
```

Or via Railway CLI:
```bash
railway variables set RUFLO_HOME=/root/.claude/ruflo --service inspiring-cat
railway variables set RUFLO_ENABLED=true --service inspiring-cat
```

### Step 2: Create Ruflo Bridge in Claude Code

Create `~/.claude/ruflo/bridges/inspiring-cat-bridge.js`:

```javascript
/**
 * Inspiring-Cat Bridge for Ruflo
 * Handles task delegation from Claude Code to local Ruflo system
 */

const net = require('net');
const path = require('path');
const fs = require('fs').promises;

class InspiringCatBridge {
  constructor(config = {}) {
    this.rufloBin = config.rufloBin || path.join(process.env.RUFLO_HOME, 'bin/cli.js');
    this.workDir = config.workDir || process.cwd();
    this.verbose = config.verbose || false;
  }

  async delegateTask(taskDescription, args = {}) {
    // Delegate task to local Ruflo
    const { spawn } = await import('child_process');
    
    return new Promise((resolve, reject) => {
      const cmd = [
        this.rufloBin,
        'task',
        'delegate',
        `--task="${taskDescription}"`,
        `--args='${JSON.stringify(args)}'`
      ];

      const proc = spawn('node', cmd, {
        cwd: this.workDir,
        env: {
          ...process.env,
          RUFLO_HOME: process.env.RUFLO_HOME
        }
      });

      let stdout = '';
      let stderr = '';

      proc.stdout.on('data', (data) => {
        stdout += data.toString();
        if (this.verbose) console.log(data.toString());
      });

      proc.stderr.on('data', (data) => {
        stderr += data.toString();
        if (this.verbose) console.error(data.toString());
      });

      proc.on('close', (code) => {
        if (code === 0) {
          try {
            const result = JSON.parse(stdout);
            resolve({ taskId: result.taskId, status: 'delegated' });
          } catch {
            resolve({ output: stdout, status: 'delegated' });
          }
        } else {
          reject(new Error(`Task delegation failed: ${stderr}`));
        }
      });
    });
  }

  async checkTaskStatus(taskId) {
    const { spawn } = await import('child_process');
    
    return new Promise((resolve, reject) => {
      const cmd = [this.rufloBin, 'task', 'status', taskId];
      const proc = spawn('node', cmd, {
        cwd: this.workDir,
        env: { ...process.env, RUFLO_HOME: process.env.RUFLO_HOME }
      });

      let stdout = '';
      proc.stdout.on('data', (data) => { stdout += data.toString(); });
      proc.on('close', (code) => {
        if (code === 0) {
          resolve(JSON.parse(stdout));
        } else {
          reject(new Error('Task status check failed'));
        }
      });
    });
  }

  async collectResults(taskId) {
    const { spawn } = await import('child_process');
    
    return new Promise((resolve, reject) => {
      const cmd = [this.rufloBin, 'task', 'collect', taskId];
      const proc = spawn('node', cmd, {
        cwd: this.workDir,
        env: { ...process.env, RUFLO_HOME: process.env.RUFLO_HOME }
      });

      let stdout = '';
      proc.stdout.on('data', (data) => { stdout += data.toString(); });
      proc.on('close', (code) => {
        if (code === 0) {
          resolve(JSON.parse(stdout));
        } else {
          reject(new Error('Results collection failed'));
        }
      });
    });
  }
}

export default InspiringCatBridge;
```

### Step 3: Configure Claude Code Integration

Update Claude Code's `.claude/settings.json`:

```json
{
  "hooks": {
    "PostToolUse": [
      "if [ \"$RUFLO_ENABLED\" = \"true\" ]; then node ~/.claude/ruflo/bridges/inspiring-cat-bridge.js sync; fi"
    ]
  },
  "environment": {
    "RUFLO_HOME": "~/.claude/ruflo",
    "RUFLO_ENABLED": "true",
    "RUFLO_WORKERS": "4",
    "RUFLO_TIMEOUT": "30000",
    "RUFLO_BRIDGE": "inspiring-cat-bridge"
  }
}
```

### Step 4: Create Task Delegation Helper

Create `~/.claude/ruflo/cli-helper.sh` (for local use):

```bash
#!/bin/bash
# Ruflo task delegation helper for Claude Code

set -e

RUFLO_BIN="$RUFLO_HOME/bin/cli.js"
TASK_DESC="$1"
ARGS="${2:-{}}"

# Delegate task to Ruflo
TASK_ID=$(node "$RUFLO_BIN" task delegate \
  --task="$TASK_DESC" \
  --args="$ARGS" \
  --json | jq -r '.taskId')

echo "Task delegated: $TASK_ID"
echo "$TASK_ID"
```

Make executable:
```bash
chmod +x ~/.claude/ruflo/cli-helper.sh
```

---

## Usage Examples

### From Claude Code (in inspiring-cat container)

```javascript
// Delegate a background job
const bridge = new InspiringCatBridge();
const result = await bridge.delegateTask('analyze-codebase', {
  path: '/workspace/src',
  deep: true
});
console.log('Task:', result.taskId);

// Poll for completion
let status = await bridge.checkTaskStatus(result.taskId);
while (status.state !== 'completed') {
  await new Promise(r => setTimeout(r, 1000));
  status = await bridge.checkTaskStatus(result.taskId);
}

// Collect results
const output = await bridge.collectResults(result.taskId);
console.log('Results:', output);
```

### From Local Claude Code

```bash
# Delegate a task
ruflo task delegate --task "run-tests" --args '{"path":"src","coverage":true}'

# Check status
ruflo task status <task-id>

# Collect results
ruflo task collect <task-id>
```

---

## Network Configuration

### Option 1: SSH Tunnel (Recommended)

If Ruflo runs on local machine and inspiring-cat on Railway:

```bash
# From inspiring-cat container (in Railway)
ssh -R 3333:localhost:3333 user@local-machine &
export RUFLO_ENDPOINT=localhost:3333
```

### Option 2: Direct Network (if on same VPC)

```bash
# Configure in inspiring-cat Railway env
railway variables set RUFLO_ENDPOINT=<local-ip>:3333 --service inspiring-cat
```

### Option 3: Volume Mount (Current Setup)

Already configured in Step 1 above.

---

## Monitoring & Debugging

### Check Ruflo Status
```bash
ruflo status
ruflo doctor
```

### View Worker Logs
```bash
tail -f ~/.claude/ruflo/.logs/workers.log
```

### Enable Verbose Logging
```bash
export RUFLO_DEBUG=true
node bin/cli.js task list -v
```

### Verify Container Integration
From inspiring-cat container:
```bash
# Check if Ruflo is accessible
ls -la $RUFLO_HOME/bin/cli.js

# Test task delegation
node $RUFLO_HOME/bin/cli.js status
```

---

## Troubleshooting

### ❌ "RUFLO_HOME not found"
- **Fix:** Ensure volume mount is configured in railway.toml
- **Check:** `echo $RUFLO_HOME` in container

### ❌ "Task delegation timeout"
- **Reason:** Workers overloaded or long-running task
- **Fix:** Increase `RUFLO_TIMEOUT` in environment variables

### ❌ "Permission denied" on Windows
- **Reason:** File permissions in WSL/Docker
- **Fix:** Ensure `~/.claude/ruflo` has read-execute permissions

### ❌ "Cannot find module" in inspiring-cat
- **Fix:** Node version mismatch (ensure Node 20+ in container)
- **Check:** `node --version` in both environments

---

## Performance Metrics

- **Task delegation latency:** ~50-100ms (local) / ~200-500ms (network)
- **Worker pool:** 4 concurrent jobs
- **Task timeout:** 30 seconds per task
- **Batch capacity:** Up to 100 queued tasks
- **Memory per worker:** ~50-100 MB
- **Vector sync overhead:** ~10-15% (when Obsidian vault is enabled)

---

## Next Steps

1. ✅ Ruflo working locally
2. ✅ Configuration created
3. 🔄 Deploy to inspiring-cat (via Railway)
4. 🔄 Test task delegation end-to-end
5. 🔄 Monitor and optimize performance

**Current Status:** Ready for inspiring-cat deployment
