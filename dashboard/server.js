import express  from 'express';
import multer   from 'multer';
import fs       from 'fs';
import path     from 'path';
import os       from 'os';
import { randomUUID } from 'crypto';
import { fileURLToPath } from 'url';
import { createRunnerRouter } from './routes/runner.js';
import { createUsersRouter } from './routes/users.js';
import { createPresence } from './lib/presence.js';
import { openResult, analyzeResult } from './lib/results.js';
import { createUsers } from './lib/users.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..'); // repo root = one level above dashboard/

const app    = express();
const PORT   = process.env.PORT || 3000;
// Reachable from the local network by default. HOST=127.0.0.1 → this machine only.
const HOST   = process.env.HOST || '0.0.0.0';
const isDev  = process.argv.includes('--dev');

app.disable('x-powered-by');

// ── Cross-site protection ────────────────────────────────────────────────────
// Sign-in is optional. Without this check, any web page the user opens could
// trigger http://localhost:3000/api/run in the background.
app.use('/api', (req, res, next) => {
  const site = req.get('sec-fetch-site');
  let ok = !site || site === 'same-origin' || site === 'none';
  if (!site && req.get('origin')) {
    try { ok = new URL(req.get('origin')).host === (req.get('x-forwarded-host') || req.get('host')); } catch { ok = false; }
  }
  if (!ok) return res.status(403).json({ error: 'Cross-site request rejected.' });
  next();
});
const json = express.json({ limit: '1mb' });
app.use((req, res, next) => (req.path === '/api/scripts/data' ? next() : json(req, res, next))); // CSV data may be larger, see routes/runner.js

// Outside dashboard/, so Vite (dev mode) does not serve it.
const users = createUsers(path.join(ROOT, '.studio', 'users.json'));
const presence = createPresence();
const runner = createRunnerRouter(ROOT, { presence, port: PORT, analyze: async (file) => analyzeResult(await openResult(file)) });
app.use(createUsersRouter({ users, presence, onDenied: runner.dropQueue }));

// A single React app is served DIRECTLY at the root "/" (no redirect, no /app).
// API routes are registered first; the static build + SPA fallback are added
// after them (see below). Dev mode uses the Vite middleware in start().

// ── Docs API — serve raw markdown, React renders it ──────────────────────────
const DOCS_DIR = path.join(__dirname, 'docs');
app.get(['/api/docs/:page', '/api/docs/:section/:page'], (req, res) => {
  const file = path.join(DOCS_DIR, `${[req.params.section, req.params.page].filter(Boolean).join('/')}.md`);
  if (!file.startsWith(DOCS_DIR + path.sep)) return res.status(400).json({ error: 'Bad request' });
  if (!fs.existsSync(file)) return res.status(404).json({ error: 'Page not found' });
  res.json({ content: fs.readFileSync(file, 'utf8').replace(/^---[\s\S]*?---\n?/, '') });
});

// ── Test results: upload / open a path / recompute for a time range ──────────
const upload = multer({
  storage: multer.diskStorage({
    destination: os.tmpdir(),
    filename: (req, file, cb) => cb(null, `k6_${randomUUID()}.csv`), // never use the name sent by the client
  }),
  limits: { fileSize: 10 * 1024 * 1024 * 1024, files: 1 },
});

app.post('/api/upload', upload.single('csvFile'), async (req, res, next) => {
  if (!req.file) return res.status(400).json({ error: 'No file was uploaded' });
  try {
    res.json({ success: true, ...await analyzeResult(await openResult(req.file.path)) });
  } catch (err) { next(err); }
  finally { fs.unlink(req.file.path, () => {}); }
});

app.post('/api/parse-path', async (req, res, next) => {
  try {
    const filePath = String(req.body?.filePath || '').trim().replace(/^"(.*)"$/, '$1'); // "Copy as path" on Windows includes quotes
    if (!filePath) return res.status(400).json({ error: 'A file path is required' });
    if (!filePath.toLowerCase().endsWith('.csv')) return res.status(400).json({ error: 'Only .csv files are supported' });
    if (req.user.role === 'viewer' && !runner.isResult(filePath)) return res.status(403).json({ error: 'Your role is Viewer: only results in the results folder can be opened by path.' });
    if (!fs.statSync(filePath, { throwIfNoEntry: false })?.isFile()) return res.status(404).json({ error: `File not found: ${filePath}` });
    const data = await analyzeResult(await openResult(filePath));
    runner.rememberResult(filePath, data);
    res.json({ success: true, ...data });
  } catch (err) { next(err); }
});

// Time Filter: all figures are recomputed exactly from the data still in memory.
app.post('/api/analyze', async (req, res, next) => {
  try {
    const { id, from, to } = req.body || {};
    const data = await analyzeResult(String(id), { from: from ?? undefined, to: to ?? undefined });
    if (!data) return res.status(410).json({ error: 'The result data has been released from server memory. Reload its CSV.' });
    res.json({ success: true, ...data });
  } catch (err) { next(err); }
});

// ── Runner API (list scenarios/scripts/results, run via SSE, stop) ──────────
app.use(runner);

// Unknown endpoints & API errors are always JSON (the UI parses JSON).
app.use('/api', (req, res) => res.status(404).json({ error: 'Endpoint not found' }));
app.use('/api', (err, req, res, next) => { // eslint-disable-line no-unused-vars
  const status = err.status || (err instanceof multer.MulterError ? 400 : 500);
  if (status >= 500) console.error(err);
  if (res.headersSent) return res.end();
  res.status(status).json({ error: status === 413 ? 'The file is too large. The limit is 50 MB.' : err.message });
});

// ── Serve the React app at root (production build) ──────────────────────────
const reactDist = path.join(__dirname, 'dist');
if (!isDev) {
  if (fs.existsSync(reactDist)) {
    // Files in assets/ are hashed → safe to cache forever.
    app.use('/assets', express.static(path.join(reactDist, 'assets'), { immutable: true, maxAge: '1y', fallthrough: false }));
    app.use(express.static(reactDist));
    app.get('*', (req, res) => res.sendFile(path.join(reactDist, 'index.html')));
  } else {
    app.get('*', (req, res) => res.status(503).send(
      '<!doctype html><meta charset="utf-8">' +
      '<body style="font-family:Segoe UI,sans-serif;background:#0b0c10;color:#d7d9e0;padding:40px">' +
      '<h2>The React app has not been built</h2>' +
      '<p>Run <code>npm run build</code> in the <code>dashboard</code> folder, or use dev mode.</p></body>'
    ));
  }
}

async function start() {
  if (isDev) {
    const { createServer: createVite } = await import('vite');
    const vite = await createVite({
      configFile: path.join(__dirname, 'vite.config.js'),
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
    console.log('[k6] Vite HMR middleware attached');
  }

  const server = app.listen(PORT, HOST, () => {
    const ips = Object.values(os.networkInterfaces()).flat()
      .filter((a) => a.family === 'IPv4' && !a.internal).map((a) => a.address);
    console.log('\n  k6 Dashboard running\n');
    console.log(`   Local    →  http://localhost:${PORT}`);
    if (HOST === '0.0.0.0') {
      ips.forEach((ip) => console.log(`   Network  →  http://${ip}:${PORT}`));
      if (!users.enabled) console.log('   Note     →  no sign-in: anyone on this network can run tests. Enable sign-in from the user icon, or set HOST=127.0.0.1.');
    }
    console.log(`   Docs     →  http://localhost:${PORT}/docs`);
    console.log(`   Mode     →  ${isDev ? 'development (Vite HMR)' : 'production'}\n`);
  });
  server.on('error', (err) => {
    console.error(err.code === 'EADDRINUSE' ? `[k6] Port ${PORT} is already in use. Close the other dashboard, or set PORT=3001.` : err);
    process.exit(1);
  });
}

start().catch(err => { console.error(err); process.exit(1); });
