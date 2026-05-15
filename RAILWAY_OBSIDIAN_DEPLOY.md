# 🚂 Deploy Obsidian Web Server to Railway

**Status:** Ready to deploy  
**What you'll get:** Web-accessible Obsidian vault + REST API  
**URL after deploy:** `https://obsidian-mind-web.railway.app` (example)

---

## 📋 Prerequisites

- ✅ Railway CLI installed (you have it: v4.42.0)
- ✅ GitHub account with Jarvis repo
- ✅ Railway project access
- ✅ Obsidian vault cloned locally

---

## 🚀 Deployment Steps

### **Step 1: Link to Railway Project**

```powershell
cd C:\Users\Gelson\Downloads\Jarvis

# Link to your existing Railway project
railway link

# When prompted:
# - Select your existing project: "super-agent-production" (or similar)
# - Select environment: "production"
```

### **Step 2: Deploy Obsidian Web Service**

```powershell
# Option A: Deploy from this directory
railway deploy --dockerfile Dockerfile.obsidian --name obsidian-mind-web

# Option B: Push to GitHub first, Railway auto-deploys
git add .
git commit -m "feat: Add Obsidian web server for Railway deployment"
git push origin main
```

### **Step 3: Configure Environment Variables**

After deploy starts, set environment variables:

```powershell
railway variables --service obsidian-mind-web

# Set these:
# VAULT_PATH = /vault
# PORT = 3000
# NODE_ENV = production
```

Or via Railway dashboard:
1. Go to Railway dashboard
2. Select service: `obsidian-mind-web`
3. Go to "Variables" tab
4. Add:
   - `VAULT_PATH`: `/vault`
   - `PORT`: `3000`
   - `NODE_ENV`: `production`

### **Step 4: Configure Domain**

In Railway dashboard:
1. Select `obsidian-mind-web` service
2. Go to "Settings" tab
3. Under "Domains", add custom domain or use Railway's default
4. Example: `obsidian-mind.your-railway-app.app`

---

## ✅ After Deployment

### **Test the API:**

```bash
# Health check
curl https://obsidian-mind-web.railway.app/api/health

# List vault files
curl https://obsidian-mind-web.railway.app/api/vault

# Search notes
curl "https://obsidian-mind-web.railway.app/api/search?q=North%20Star"

# Read a note
curl https://obsidian-mind-web.railway.app/api/notes/brain/North%20Star.md
```

### **Create/Update Notes from Claude Code:**

```bash
# Create a new note
curl -X POST https://obsidian-mind-web.railway.app/api/notes/work/new-note.md \
  -H "Content-Type: application/json" \
  -d '{"content": "# My New Note\n\nContent here..."}'

# Update a note
curl -X POST https://obsidian-mind-web.railway.app/api/notes/brain/North%20Star.md \
  -H "Content-Type: application/json" \
  -d '{"content": "# Updated North Star\n\nNew content..."}'
```

---

## 🔌 Connect to Claude Code

### **Add to Claude Code settings.json:**

```json
{
  "obsidian_vault_url": "https://obsidian-mind-web.railway.app",
  "obsidian_vault_api": "https://obsidian-mind-web.railway.app/api",
  "vault_sync_enabled": true
}
```

### **Use in Claude Code:**

```
/om-dump This is a test note

Agent → Sends to: https://obsidian-mind-web.railway.app/api/notes/work/dated-note.md
        Syncs → Local vault
        Updates → Railway vault
```

---

## 📊 Architecture

```
Local (Windows)
└── Obsidian Desktop App
    └── ~/.claude/obsidian-vaults/obsidian-mind/
        (Your working copy)

Railway (Cloud)
├── obsidian-mind-web service (Node.js)
│   └── REST API on port 3000
│       ├── GET  /api/vault
│       ├── GET  /api/notes/:path
│       ├── POST /api/notes/:path (create/update)
│       └── GET  /api/search?q=query
│
└── obsidian-vault (existing)
    └── WebSocket service
        (Used by Super-Agent system)
```

---

## 🔄 Sync Strategy

### **Daily Workflow:**
```
Claude Code (local)
    ↓
Write notes → ~/.claude/obsidian-vaults/obsidian-mind/
    ↓
SessionStart hook → injects context
    ↓
/om-standup → loads North Star
```

### **When You Want Cloud Sync:**
```
Local vault changes
    ↓
`git commit` → version control
    ↓
`git push` → GitHub
    ↓
Railway auto-deploys
    ↓
obsidian-mind-web pulls latest
    ↓
Super-Agent system has fresh context
```

---

## 🐛 Troubleshooting

### **"Deployment fails"**
```bash
# Check logs
railway logs --service obsidian-mind-web

# Check environment variables
railway variables --service obsidian-mind-web

# Redeploy with verbose output
railway deploy --dockerfile Dockerfile.obsidian --name obsidian-mind-web --verbose
```

### **"API returns 404"**
- Make sure vault files exist in `/vault` 
- Check VAULT_PATH environment variable
- Verify file paths in API calls (case-sensitive)

### **"Cannot connect from Claude Code"**
- Verify Railway domain is publicly accessible
- Check CORS headers (should be enabled)
- Test with: `curl https://your-domain/api/health`

---

## 📈 Monitoring

### **View deployment metrics:**
```bash
railway metrics --service obsidian-mind-web
```

### **Set up alerts in Railway dashboard:**
1. Select service: `obsidian-mind-web`
2. Go to "Alerts"
3. Create alert for: CPU > 80%, Memory > 500MB, Failed deploys

---

## 🎯 Next Steps

1. Run deployment steps above
2. Test API endpoints
3. Configure custom domain
4. Connect Claude Code to Railway vault
5. Set up git sync (optional)

---

## 📞 API Reference

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/api/health` | Health check |
| GET | `/api/vault` | List all notes |
| GET | `/api/notes/:path` | Read note |
| POST | `/api/notes/:path` | Create/update note |
| DELETE | `/api/notes/:path` | Delete note |
| GET | `/api/search?q=query` | Search notes |

---

**Ready to deploy?** Run:
```bash
cd C:\Users\Gelson\Downloads\Jarvis
railway link
railway deploy --dockerfile Dockerfile.obsidian --name obsidian-mind-web
```
