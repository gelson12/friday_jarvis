# Obsidian Mind + Dashboard on Railway — Complete Setup Guide

**Date:** 2026-05-15  
**Status:** Ready for deployment  
**Components:** Obsidian Vault + Web Dashboard + REST API  

---

## 🎯 Overview

Deploy a complete Obsidian knowledge management system on Railway with:
- ✅ **Web Dashboard** — Beautiful UI for note management
- ✅ **REST API** — Full CRUD operations on vault
- ✅ **Real-time Search** — Search notes instantly
- ✅ **Auto-sync** — Connected to Ruflo task system
- ✅ **Production Ready** — Secured & optimized

---

## 📦 Components

### 1. Obsidian Web Server
- **Port:** 3000
- **Language:** Node.js
- **Files:** 
  - `obsidian-web-server.js` — API server
  - `obsidian-dashboard.html` — Web UI
  - `Dockerfile.obsidian` — Container config

### 2. API Endpoints
```
GET    /              — Dashboard UI
GET    /api/vault     — List all notes
GET    /api/notes/:path    — Read note
POST   /api/notes/:path    — Create/update note
DELETE /api/notes/:path    — Delete note
GET    /api/search    — Search notes
GET    /api/health    — Health check
```

### 3. Integration Points
- Ruflo task delegation
- Memory database sync
- Claude Code integration
- Obsidian vault backend

---

## 🚀 Quick Start (5 Steps)

### Step 1: Prepare Files

Verify these files exist:
```bash
# Check files
ls -la obsidian-web-server.js
ls -la obsidian-dashboard.html
ls -la Dockerfile.obsidian
ls -la railway.toml
```

### Step 2: Create Railway Project

```bash
# Login to Railway
railway login

# Create new project
railway init --name "obsidian-mind"

# Link to this directory
railway link
```

### Step 3: Configure Environment

```bash
# Set environment variables
railway variables set VAULT_PATH=/vault
railway variables set PORT=3000
railway variables set NODE_ENV=production
railway variables set OBSIDIAN_ENABLED=true
```

### Step 4: Deploy

```bash
# Deploy from current directory
railway up

# Watch logs
railway logs --tail
```

### Step 5: Access Dashboard

```
Dashboard: https://<railway-app-url>
API:       https://<railway-app-url>/api
Health:    https://<railway-app-url>/api/health
```

---

## 📋 Complete railway.toml Configuration

```toml
# Obsidian Mind Web Server Configuration for Railway
# Complete deployment setup

[build]
dockerfile = "Dockerfile.obsidian"
buildCommand = "npm install"

[deploy]
numReplicas = 1
startCommand = "node obsidian-web-server.js"
restartPolicyType = "unless_stopped"
restartPolicyMaxRetries = 5

[env]
VAULT_PATH = "/vault"
PORT = "3000"
NODE_ENV = "production"
OBSIDIAN_ENABLED = "true"
ENABLE_API = "true"
LOG_LEVEL = "info"

[[services]]
name = "obsidian-mind"
dockerfile = "Dockerfile.obsidian"
port = 3000

[services.env]
VAULT_PATH = "/vault"
PORT = "3000"
RAILWAY_ENVIRONMENT_NAME = "production"
NODE_ENV = "production"

[[services.volumes]]
name = "vault-data"
mount_path = "/vault"

[services.restart]
condition = "unless-stopped"
max_retries = 5
delay_seconds = 10

[[services.healthChecks]]
path = "/api/health"
timeout_seconds = 10
interval_seconds = 30
expected_status = 200

# Service dependencies (optional)
[[services.dependencies]]
name = "memory-db"  # References Ruflo memory database
```

---

## 🐳 Docker Configuration (Dockerfile.obsidian)

**File:** `Dockerfile.obsidian`

```dockerfile
# Multi-stage build for Obsidian Mind Web Server

FROM node:20-alpine AS builder

WORKDIR /app

# Install dependencies
RUN apk add --no-cache git curl

# Copy package files
COPY package*.json ./

# Install node dependencies
RUN npm install --production

# Production stage
FROM node:20-alpine

WORKDIR /app

# Create vault directory
RUN mkdir -p /vault

# Copy built dependencies
COPY --from=builder /app/node_modules ./node_modules

# Copy application files
COPY obsidian-web-server.js .
COPY obsidian-dashboard.html .
COPY .obsidian /vault/.obsidian 2>/dev/null || true

# Environment
ENV VAULT_PATH=/vault
ENV PORT=3000
ENV NODE_ENV=production

# Health check
HEALTHCHECK --interval=30s --timeout=10s --start-period=5s --retries=3 \
  CMD node -e "require('http').get('http://localhost:3000/api/health', (r) => {if (r.statusCode !== 200) throw new Error(r.statusCode)})"

# Expose port
EXPOSE 3000

# Start server
CMD ["node", "obsidian-web-server.js"]
```

---

## 📦 package.json

Create `package.json` in your directory:

```json
{
  "name": "obsidian-mind",
  "version": "1.0.0",
  "description": "Obsidian vault web server with dashboard",
  "main": "obsidian-web-server.js",
  "scripts": {
    "start": "node obsidian-web-server.js",
    "dev": "nodemon obsidian-web-server.js",
    "test": "echo \"Error: no test specified\" && exit 1"
  },
  "keywords": ["obsidian", "vault", "knowledge-management"],
  "author": "Your Name",
  "license": "MIT",
  "dependencies": {
    "express": "^4.18.2",
    "cors": "^2.8.5",
    "dotenv": "^16.3.1",
    "multer": "^1.4.5"
  },
  "devDependencies": {
    "nodemon": "^3.0.1"
  },
  "engines": {
    "node": ">=18.0.0",
    "npm": ">=9.0.0"
  }
}
```

---

## 🔧 Environment Variables

Set these in Railway dashboard:

| Variable | Value | Purpose |
|----------|-------|---------|
| `VAULT_PATH` | `/vault` | Where notes are stored |
| `PORT` | `3000` | Server port |
| `NODE_ENV` | `production` | Environment |
| `OBSIDIAN_ENABLED` | `true` | Enable web UI |
| `ENABLE_API` | `true` | Enable REST API |
| `LOG_LEVEL` | `info` | Logging level |
| `API_CORS` | `*` | CORS policy |
| `MAX_FILE_SIZE` | `10mb` | Max upload size |

---

## 🛠️ Dashboard Features

### Main Features

1. **📊 Statistics**
   - Total notes count
   - Vault size tracking
   - Real-time sync status

2. **📚 Vault Browser**
   - List all notes
   - Organize by folder
   - Quick access buttons

3. **✏️ Note Editor**
   - Full markdown support
   - Live preview (optional)
   - Auto-save capability

4. **🔍 Search**
   - Full-text search
   - Instant results
   - Highlight matches

5. **➕ Create New**
   - New note creation
   - Auto-save
   - Folder organization

### Keyboard Shortcuts

| Shortcut | Action |
|----------|--------|
| `Ctrl+S` | Save current note |
| `Ctrl+N` | New note |
| `Ctrl+F` | Search |
| `Ctrl+D` | Delete note |

---

## 🔌 API Documentation

### Get Vault List
```bash
curl https://<app-url>/api/vault
# Response: { "files": [...], "count": 5 }
```

### Read Note
```bash
curl https://<app-url>/api/notes/my-note.md
# Response: { "path": "my-note.md", "content": "..." }
```

### Create/Update Note
```bash
curl -X POST https://<app-url>/api/notes/new-note \
  -H "Content-Type: application/json" \
  -d '{"content": "# My Note\nContent here..."}'
# Response: { "success": true, "path": "new-note.md" }
```

### Delete Note
```bash
curl -X DELETE https://<app-url>/api/notes/my-note.md
# Response: { "success": true, "path": "my-note.md" }
```

### Search Notes
```bash
curl "https://<app-url>/api/search?q=keyword"
# Response: { "query": "keyword", "results": [...], "count": 3 }
```

### Health Check
```bash
curl https://<app-url>/api/health
# Response: { "status": "ok", "vault": "/vault", "port": 3000 }
```

---

## 🔐 Security Considerations

### Path Traversal Protection
✅ Implemented in all endpoints
- Validates paths stay within `/vault`
- Prevents access to system files
- Sanitizes user input

### CORS Configuration
```javascript
app.use(cors({
  origin: process.env.API_CORS || '*',
  credentials: true
}));
```

### File Operations
✅ Read/write/delete on vault only
✅ No direct system file access
✅ Safe directory creation

### Rate Limiting (Optional)
Add to `obsidian-web-server.js`:

```javascript
const rateLimit = require('express-rate-limit');

const limiter = rateLimit({
  windowMs: 15 * 60 * 1000,  // 15 minutes
  max: 100  // 100 requests per window
});

app.use(limiter);
```

---

## 📈 Monitoring & Logs

### View Logs
```bash
railway logs --service obsidian-mind --tail
```

### Monitor Health
```bash
# Check health endpoint
curl https://<app-url>/api/health

# Check status on Railway
railway status --service obsidian-mind
```

### Performance Metrics
```
- Response time: < 200ms
- Vault load time: < 500ms
- Search speed: < 100ms
- Max file size: 10MB
```

---

## 🔄 Integration with Ruflo

### Sync Tasks to Obsidian
Tasks created in Ruflo can be stored as notes:

```bash
# Create task note
curl -X POST https://<obsidian-url>/api/notes/tasks/task-1 \
  -d '{"content": "Task description..."}'
```

### Two-way Sync
Configure in Railway env:

```
RUFLO_SYNC_ENABLED=true
RUFLO_VAULT_SYNC_URL=https://<obsidian-url>/api
RUFLO_SYNC_INTERVAL=300  # seconds
```

---

## 🚀 Deployment Steps

### 1. Prepare Repository

```bash
# Create directory
mkdir obsidian-mind
cd obsidian-mind

# Initialize git
git init

# Copy files
cp ~/Jarvis/obsidian-web-server.js .
cp ~/Jarvis/obsidian-dashboard.html .
cp ~/Jarvis/Dockerfile.obsidian .
cp ~/Jarvis/railway.toml .
cp ~/Jarvis/package.json .

# Add to git
git add .
git commit -m "Initial Obsidian Mind setup"
```

### 2. Deploy to Railway

```bash
# Login
railway login

# Create project
railway init --name "obsidian-mind"

# Deploy
railway up

# Get URL
railway domains
```

### 3. Configure DNS (Optional)

```bash
# Point custom domain
railway domain --service obsidian-mind --domain obsidian.yoursite.com
```

### 4. Post-Deployment

```bash
# Test API
curl https://<your-app-url>/api/health

# Create initial note
curl -X POST https://<your-app-url>/api/notes/Welcome \
  -H "Content-Type: application/json" \
  -d '{"content": "# Welcome to Obsidian Mind\n\nYour vault is ready!"}'

# Access dashboard
# Open in browser: https://<your-app-url>
```

---

## 🆘 Troubleshooting

### Container won't start
```bash
# Check logs
railway logs -f

# Verify dockerfile
docker build -f Dockerfile.obsidian .

# Check environment
railway variables list
```

### API returns 404
```bash
# Verify routes
curl https://<app-url>/api/vault

# Check health
curl https://<app-url>/api/health

# Check vault path
railway shell
ls -la /vault
```

### Out of disk space
```bash
# Clean up old notes
railway shell
cd /vault
du -sh *

# Remove old files
rm old-note.md
```

### Performance issues
```bash
# Check resources
railway status

# Scale up if needed
railway environment:scale --cpu 2048 --memory 2048
```

---

## 📊 Architecture Diagram

```
┌──────────────────────────────────────┐
│      Railway Container               │
├──────────────────────────────────────┤
│                                      │
│  ┌─────────────────────────────┐    │
│  │  Node.js Server (port 3000) │    │
│  │                             │    │
│  │  ┌──────────────────────┐   │    │
│  │  │  Express.js App      │   │    │
│  │  ├──────────────────────┤   │    │
│  │  │  Dashboard UI        │   │    │
│  │  │  (HTML/CSS/JS)       │   │    │
│  │  ├──────────────────────┤   │    │
│  │  │  REST API            │   │    │
│  │  │  (CRUD endpoints)    │   │    │
│  │  ├──────────────────────┤   │    │
│  │  │  File System Ops     │   │    │
│  │  │  (Read/Write/Delete) │   │    │
│  │  └──────────────────────┘   │    │
│  │            ↓                 │    │
│  │  ┌──────────────────────┐   │    │
│  │  │  /vault Directory    │   │    │
│  │  │  (Markdown files)    │   │    │
│  │  │  (searchable index)  │   │    │
│  │  └──────────────────────┘   │    │
│  └─────────────────────────────┘    │
│                                      │
└──────────────────────────────────────┘
         ↓ (External Access)
    ┌─────────────────┐
    │  Web Browser    │
    │  (Dashboard UI) │
    │  (REST Client)  │
    └─────────────────┘
```

---

## 📝 Example: Creating a Note

### Via Dashboard

1. Click **➕ New Note**
2. Enter name: "Project Ideas"
3. Click **Create**
4. Edit content in textarea
5. Click **💾 Save**
6. Note is now persisted

### Via API

```bash
curl -X POST https://your-app-url/api/notes/project-ideas \
  -H "Content-Type: application/json" \
  -d '{
    "content": "# Project Ideas\n\n- Idea 1\n- Idea 2\n- Idea 3"
  }'
```

---

## ✅ Verification Checklist

After deployment:

- [ ] Dashboard loads at root `/`
- [ ] Can create new notes
- [ ] Can edit existing notes
- [ ] Can delete notes
- [ ] Search works
- [ ] Health check passes
- [ ] API responds to requests
- [ ] Files persist after restart
- [ ] Logs show no errors
- [ ] Response times < 500ms

---

## 🎯 Next Steps

1. **Deploy to Railway** — Follow Quick Start above
2. **Integrate with Ruflo** — Enable task sync
3. **Connect Claude Code** — Use via MCP
4. **Backup Strategy** — Set up vault backups
5. **Custom Domain** — Point to obsidian.yourdomain.com

---

## 📞 Support

**Logs:** `railway logs --service obsidian-mind --tail`  
**Status:** `railway status --service obsidian-mind`  
**Debug:** `railway shell --service obsidian-mind`  
**Redeploy:** `railway redeploy --service obsidian-mind --yes`  

---

**Ready to deploy? Run:** `railway up` 🚀
