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
const ROOT = path.resolve(__dirname, '..'); // root repo = satu level di atas dashboard/

const app    = express();
const PORT   = process.env.PORT || 3000;
// Default bisa diakses dari jaringan lokal. HOST=127.0.0.1 → hanya mesin ini.
const HOST   = process.env.HOST || '0.0.0.0';
const isDev  = process.argv.includes('--dev');

app.disable('x-powered-by');

// ── Proteksi lintas-situs ────────────────────────────────────────────────────
// Login bersifat opsional. Tanpa cek ini, halaman web mana pun yang dibuka
// user bisa memicu http://localhost:3000/api/run di belakang layar.
app.use('/api', (req, res, next) => {
  const site = req.get('sec-fetch-site');
  let ok = !site || site === 'same-origin' || site === 'none';
  if (!site && req.get('origin')) {
    try { ok = new URL(req.get('origin')).host === (req.get('x-forwarded-host') || req.get('host')); } catch { ok = false; }
  }
  if (!ok) return res.status(403).json({ error: 'Request lintas situs ditolak.' });
  next();
});
const json = express.json({ limit: '1mb' });
app.use((req, res, next) => (req.path === '/api/scripts/data' ? next() : json(req, res, next))); // data CSV boleh lebih besar, lihat routes/runner.js

// Di luar dashboard/, supaya Vite (mode dev) tidak ikut menyajikannya.
const users = createUsers(path.join(ROOT, '.studio', 'users.json'));
const presence = createPresence();
const runner = createRunnerRouter(ROOT, { presence });
app.use(createUsersRouter({ users, presence, onDenied: runner.dropQueue }));

// Satu aplikasi React disajikan LANGSUNG di root "/" (tanpa redirect, tanpa /app).
// Route API didaftarkan lebih dulu; static build + fallback SPA ditambahkan
// setelah route API (lihat bawah). Mode dev memakai Vite middleware di start().

// ── Docs API — serve raw markdown, React renders it ──────────────────────────
const DOCS_DIR = path.join(__dirname, 'docs');
app.get(['/api/docs/:page', '/api/docs/:section/:page'], (req, res) => {
  const file = path.join(DOCS_DIR, `${[req.params.section, req.params.page].filter(Boolean).join('/')}.md`);
  if (!file.startsWith(DOCS_DIR + path.sep)) return res.status(400).json({ error: 'Bad request' });
  if (!fs.existsSync(file)) return res.status(404).json({ error: 'Halaman tidak ditemukan' });
  res.json({ content: fs.readFileSync(file, 'utf8').replace(/^---[\s\S]*?---\n?/, '') });
});

// ── Hasil test: upload / buka path / hitung ulang untuk rentang waktu ────────
const upload = multer({
  storage: multer.diskStorage({
    destination: os.tmpdir(),
    filename: (req, file, cb) => cb(null, `k6_${randomUUID()}.csv`), // jangan pakai nama kiriman client
  }),
  limits: { fileSize: 10 * 1024 * 1024 * 1024, files: 1 },
});

app.post('/api/upload', upload.single('csvFile'), async (req, res, next) => {
  if (!req.file) return res.status(400).json({ error: 'Tidak ada file yang diunggah' });
  try {
    res.json({ success: true, ...await analyzeResult(await openResult(req.file.path)) });
  } catch (err) { next(err); }
  finally { fs.unlink(req.file.path, () => {}); }
});

app.post('/api/parse-path', async (req, res, next) => {
  try {
    const filePath = String(req.body?.filePath || '').trim().replace(/^"(.*)"$/, '$1'); // "Copy as path" Windows menyertakan kutip
    if (!filePath) return res.status(400).json({ error: 'Path file wajib diisi' });
    if (!filePath.toLowerCase().endsWith('.csv')) return res.status(400).json({ error: 'Hanya file .csv yang didukung' });
    if (req.user.role === 'pemantau' && !runner.isResult(filePath)) return res.status(403).json({ error: 'Peranmu Pemantau: hanya hasil di folder results yang bisa dibuka lewat letaknya.' });
    if (!fs.statSync(filePath, { throwIfNoEntry: false })?.isFile()) return res.status(404).json({ error: `File tidak ditemukan: ${filePath}` });
    const data = await analyzeResult(await openResult(filePath));
    runner.rememberResult(filePath, data);
    res.json({ success: true, ...data });
  } catch (err) { next(err); }
});

// Time Filter: semua angka dihitung ulang exact dari data yang masih di memori.
app.post('/api/analyze', async (req, res, next) => {
  try {
    const { id, from, to } = req.body || {};
    const data = await analyzeResult(String(id), { from: from ?? undefined, to: to ?? undefined });
    if (!data) return res.status(410).json({ error: 'Data hasil sudah dilepas dari memori server. Muat ulang CSV-nya.' });
    res.json({ success: true, ...data });
  } catch (err) { next(err); }
});

// ── Runner API (list scenario/script/hasil, run via SSE, stop) ──────────────
app.use(runner);

// Endpoint tak dikenal & error API selalu JSON (UI mem-parse JSON).
app.use('/api', (req, res) => res.status(404).json({ error: 'Endpoint tidak ditemukan' }));
app.use('/api', (err, req, res, next) => { // eslint-disable-line no-unused-vars
  const status = err.status || (err instanceof multer.MulterError ? 400 : 500);
  if (status >= 500) console.error(err);
  if (res.headersSent) return res.end();
  res.status(status).json({ error: err.message });
});

// ── Serve the React app at root (production build) ──────────────────────────
const reactDist = path.join(__dirname, 'dist');
if (!isDev) {
  if (fs.existsSync(reactDist)) {
    // File di assets/ ber-hash → aman di-cache selamanya.
    app.use('/assets', express.static(path.join(reactDist, 'assets'), { immutable: true, maxAge: '1y', fallthrough: false }));
    app.use(express.static(reactDist));
    app.get('*', (req, res) => res.sendFile(path.join(reactDist, 'index.html')));
  } else {
    app.get('*', (req, res) => res.status(503).send(
      '<!doctype html><meta charset="utf-8">' +
      '<body style="font-family:Segoe UI,sans-serif;background:#0b0c10;color:#d7d9e0;padding:40px">' +
      '<h2>React app belum dibuild</h2>' +
      '<p>Jalankan <code>npm run build</code> di folder <code>dashboard</code>, atau gunakan mode dev.</p></body>'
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
      if (!users.enabled) console.log('   Catatan  →  tanpa login: siapa pun di jaringan ini bisa menjalankan test. Aktifkan login dari ikon pengguna, atau set HOST=127.0.0.1.');
    }
    console.log(`   Docs     →  http://localhost:${PORT}/docs`);
    console.log(`   Mode     →  ${isDev ? 'development (Vite HMR)' : 'production'}\n`);
  });
  server.on('error', (err) => {
    console.error(err.code === 'EADDRINUSE' ? `[k6] Port ${PORT} sudah dipakai. Tutup dashboard lain, atau set PORT=3001.` : err);
    process.exit(1);
  });
}

start().catch(err => { console.error(err); process.exit(1); });
