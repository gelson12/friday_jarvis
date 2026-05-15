#!/usr/bin/env node
/**
 * Obsidian Web Server
 * Serve your Obsidian vault as a web interface + REST API
 *
 * Endpoints:
 * GET    /                    - Web UI
 * GET    /api/vault           - List all files in vault
 * GET    /api/notes/:path     - Read note
 * POST   /api/notes/:path     - Create/update note
 * DELETE /api/notes/:path     - Delete note
 * GET    /api/search?q=query  - Search notes
 */

const express = require('express');
const cors = require('cors');
const fs = require('fs');
const path = require('path');
const dotenv = require('dotenv');

dotenv.config();

const app = express();
const PORT = process.env.PORT || 3000;
const VAULT_PATH = process.env.VAULT_PATH || '/vault';

// Middleware
app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// Serve dashboard as index
app.get('/', (req, res) => {
  const dashboardPath = path.join(__dirname, 'obsidian-dashboard.html');
  if (fs.existsSync(dashboardPath)) {
    res.sendFile(dashboardPath);
  } else {
    res.send('<h1>🧠 Obsidian Mind Web Server</h1><p>Dashboard not found. API available at /api</p>');
  }
});

// ============================================
// API Endpoints
// ============================================

/**
 * GET /api/vault
 * List all markdown files in vault (recursive)
 */
app.get('/api/vault', (req, res) => {
  try {
    const files = walkDir(VAULT_PATH).filter(f =>
      f.endsWith('.md') && !f.includes('/.obsidian')
    );
    res.json({ files, count: files.length });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

/**
 * GET /api/notes/:path
 * Read a specific note
 */
app.get('/api/notes/*', (req, res) => {
  try {
    const notePath = req.params[0];
    const fullPath = path.join(VAULT_PATH, notePath.endsWith('.md') ? notePath : notePath + '.md');

    // Security: prevent path traversal
    if (!fullPath.startsWith(VAULT_PATH)) {
      return res.status(403).json({ error: 'Access denied' });
    }

    if (!fs.existsSync(fullPath)) {
      return res.status(404).json({ error: 'Note not found' });
    }

    const content = fs.readFileSync(fullPath, 'utf-8');
    res.json({ path: notePath, content });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

/**
 * POST /api/notes/:path
 * Create or update a note
 */
app.post('/api/notes/*', (req, res) => {
  try {
    const notePath = req.params[0];
    const { content } = req.body;

    if (!content) {
      return res.status(400).json({ error: 'Content required' });
    }

    const fullPath = path.join(VAULT_PATH, notePath.endsWith('.md') ? notePath : notePath + '.md');

    // Security: prevent path traversal
    if (!fullPath.startsWith(VAULT_PATH)) {
      return res.status(403).json({ error: 'Access denied' });
    }

    // Create directories if needed
    const dir = path.dirname(fullPath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }

    fs.writeFileSync(fullPath, content, 'utf-8');
    res.json({ success: true, path: notePath });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

/**
 * DELETE /api/notes/:path
 * Delete a note
 */
app.delete('/api/notes/*', (req, res) => {
  try {
    const notePath = req.params[0];
    const fullPath = path.join(VAULT_PATH, notePath.endsWith('.md') ? notePath : notePath + '.md');

    // Security: prevent path traversal
    if (!fullPath.startsWith(VAULT_PATH)) {
      return res.status(403).json({ error: 'Access denied' });
    }

    if (!fs.existsSync(fullPath)) {
      return res.status(404).json({ error: 'Note not found' });
    }

    fs.unlinkSync(fullPath);
    res.json({ success: true, path: notePath });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

/**
 * GET /api/search?q=query
 * Search notes by content
 */
app.get('/api/search', (req, res) => {
  try {
    const query = req.query.q;
    if (!query) {
      return res.status(400).json({ error: 'Query parameter required' });
    }

    const files = walkDir(VAULT_PATH).filter(f =>
      f.endsWith('.md') && !f.includes('/.obsidian')
    );

    const results = [];
    files.forEach(file => {
      const fullPath = path.join(VAULT_PATH, file);
      const content = fs.readFileSync(fullPath, 'utf-8');

      if (content.toLowerCase().includes(query.toLowerCase())) {
        results.push({
          path: file,
          matches: content.split('\n').filter(line =>
            line.toLowerCase().includes(query.toLowerCase())
          )
        });
      }
    });

    res.json({ query, results, count: results.length });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

/**
 * GET /api/health
 * Health check
 */
app.get('/api/health', (req, res) => {
  res.json({
    status: 'ok',
    vault: VAULT_PATH,
    port: PORT,
    timestamp: new Date().toISOString()
  });
});

// ============================================
// Utility Functions
// ============================================

function walkDir(dir, fileList = []) {
  const files = fs.readdirSync(dir);

  files.forEach(file => {
    const filePath = path.join(dir, file);
    const relPath = path.relative(VAULT_PATH, filePath);

    if (fs.statSync(filePath).isDirectory()) {
      // Skip hidden directories
      if (!file.startsWith('.')) {
        walkDir(filePath, fileList);
      }
    } else {
      fileList.push(relPath);
    }
  });

  return fileList;
}

// ============================================
// Server
// ============================================

app.listen(PORT, () => {
  console.log(`
╔══════════════════════════════════════════════════════╗
║         🧠 Obsidian Web Server                       ║
║                                                      ║
║  Running on: http://localhost:${PORT}                   ║
║  Vault path: ${VAULT_PATH}                 ║
║                                                      ║
║  API Endpoints:                                      ║
║  GET    /api/vault                                   ║
║  GET    /api/notes/:path                             ║
║  POST   /api/notes/:path                             ║
║  DELETE /api/notes/:path                             ║
║  GET    /api/search?q=query                          ║
║  GET    /api/health                                  ║
║                                                      ║
╚══════════════════════════════════════════════════════╝
  `);
});
