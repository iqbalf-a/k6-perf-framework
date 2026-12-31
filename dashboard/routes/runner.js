// ─────────────────────────────────────────────────────────────────────────────
// Runner API — list scenario/script/hasil & jalankan scenario k6 dari UI.
// Router Express terpisah agar server.js tetap ramping (satu tanggung jawab).
// ─────────────────────────────────────────────────────────────────────────────
import { Router } from 'express';
import fs from 'fs';
import path from 'path';
import { createK6Runner } from '../lib/k6Process.js';
import { isLocalRequest, readScript, saveScript } from '../lib/scriptFiles.js';
import {
  cleanBpName, cleanScenarioName, generateScenarioSource, normalizeScenario, parseScenarioSource, toInt,
} from '../shared/scenario.js';

const MODES = ['testhit', 'loadtest', 'stress', 'spike'];
const INSPECT_PREFIX = '_inspect'; // scenario temporer API Inspector — tidak ditampilkan

const cleanTag = (s) => String(s || '').trim().replace(/[^a-zA-Z0-9._:-]/g, '');

// Waktu lokal WIB sampai detik: dua run di menit yang sama tidak boleh punya
// testid sama (CSV run pertama akan tertimpa).
const stampWib = () => new Date(Date.now() + 7 * 60 * 60 * 1000).toISOString().slice(0, 19).replace(/[:T]/g, '-');

// Baca config Prometheus RW dari framework/observability/prometheus.env
// (KEY=VALUE, satu sumber yang juga dipakai k6perf.cmd). Baris '#' = komentar.
function loadPrometheusEnv(root) {
  const out = {};
  try {
    const file = path.join(root, 'framework', 'observability', 'prometheus.env');
    for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
      const s = line.trim();
      if (!s || s.startsWith('#')) continue;
      const eq = s.indexOf('=');
      if (eq > 0) out[s.slice(0, eq).trim()] = s.slice(eq + 1).trim();
    }
  } catch { /* file opsional — biar k6 yang lapor bila URL kosong */ }
  return out;
}

// "k=v,k=v" → ['--tag','k=v', ...] (hanya pasangan valid)
function parseTags(raw) {
  const args = [];
  String(raw || '').split(',').forEach((pair) => {
    const [k, v] = pair.split('=');
    const key = cleanTag(k), val = cleanTag(v);
    if (key && val) args.push('--tag', `${key}=${val}`);
  });
  return args;
}

const listDirs = (dir) => fs.readdirSync(dir, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name).sort();

/** Router API runner. `root` = folder repo (satu level di atas dashboard/). */
export function createRunnerRouter(root) {
  const SCEN_DIR    = path.join(root, 'workspace', 'scenarios');
  const SCRIPTS_DIR = path.join(root, 'workspace', 'scripts');
  const RESULTS_DIR = path.join(root, 'results');
  const K6_BIN      = path.join(root, 'bin', process.platform === 'win32' ? 'k6.exe' : 'k6');

  const router = Router();
  const runner = createK6Runner({ bin: K6_BIN, cwd: root });

  // Alasan run tidak bisa dimulai sekarang ([status, pesan]), atau null.
  const notReady = () => {
    if (!fs.existsSync(K6_BIN)) return [500, `k6 binary tidak ditemukan: ${path.relative(root, K6_BIN)}. Unduh k6 lalu letakkan di folder bin.`];
    if (runner.busy) return [409, 'Masih ada test yang berjalan. Hentikan dulu.'];
    return null;
  };

  const listScenarios = () => {
    try {
      return fs.readdirSync(SCEN_DIR)
        .filter((f) => f.endsWith('.js') && !f.startsWith(INSPECT_PREFIX))
        .map((f) => f.slice(0, -3))
        .sort();
    } catch { return []; }
  };
  const readScenario = (name) => parseScenarioSource(fs.readFileSync(path.join(SCEN_DIR, `${name}.js`), 'utf8'));

  // ── List scenario ──────────────────────────────────────────────────────────
  router.get('/api/scenarios', (req, res) => res.json({ scenarios: listScenarios() }));

  router.get('/api/scenarios/detail', (req, res) => {
    res.json({
      scenarios: listScenarios().map((name) => {
        try { return { name, ...readScenario(name) }; }
        catch { return { name, bps: [], loadConfig: null, generated: false, unparsed: 0 }; } // satu file rusak tidak mengosongkan daftar
      }),
    });
  });

  // ── Katalog BP tersedia (fn + importPath) untuk "Tambah BP" ─────────────────
  // Runnable BP = `export function Nama()` (params kosong); helper transaksi
  // seperti Login(tx,data) otomatis terabaikan.
  function buildBpCatalog() {
    const catalog = [];
    const safe = (fn) => { try { return fn(); } catch { return []; } };
    for (const channel of safe(() => listDirs(SCRIPTS_DIR))) {
      for (const bp of safe(() => listDirs(path.join(SCRIPTS_DIR, channel)))) {
        const dir = path.join(SCRIPTS_DIR, channel, bp);
        for (const file of safe(() => fs.readdirSync(dir).filter((f) => f.endsWith('.js')))) {
          const fns = safe(() => [...fs.readFileSync(path.join(dir, file), 'utf8').matchAll(/^\s*export\s+function\s+(\w+)\s*\(\s*\)/gm)]);
          for (const m of fns) catalog.push({ channel, bp, fn: m[1], importPath: `../scripts/${channel}/${bp}/${file}` });
        }
      }
    }
    return catalog;
  }

  router.get('/api/bp-catalog', (req, res) => res.json({ catalog: buildBpCatalog() }));

  // ── Simpan / buat scenario (tulis file .js dari struktur) ────────────────────
  router.post('/api/scenarios/:name', (req, res) => {
    const name = cleanScenarioName(req.params.name);
    if (!name || name.startsWith(INSPECT_PREFIX)) return res.status(400).json({ error: 'Nama scenario tidak valid' });
    const filePath = path.join(SCEN_DIR, `${name}.js`);
    if (!filePath.startsWith(SCEN_DIR + path.sep)) return res.status(400).json({ error: 'Path tidak valid' });

    const body = req.body || {};
    // previous = isi yang terakhir disimpan halaman itu: bila file masih sama, tidak perlu bertanya.
    const existing = fs.existsSync(filePath) ? fs.readFileSync(filePath, 'utf8') : null;
    if (existing !== null && body.overwrite !== true && existing !== body.previous) {
      return res.status(409).json({ error: `Scenario "${name}" sudah ada.` });
    }

    const scenario = normalizeScenario({ ...body, bps: Array.isArray(body.bps) ? body.bps : [] });
    const { bps } = scenario;
    if (bps.length === 0) return res.status(400).json({ error: 'Minimal 1 BP.' });
    // Validasi BP terhadap katalog (cegah import sembarangan).
    const known = new Set(buildBpCatalog().map((c) => `${c.fn}|${c.importPath}`));
    const stranger = bps.find((b) => !known.has(`${b.fn}|${b.importPath}`));
    if (stranger) return res.status(400).json({ error: `BP tidak dikenal: ${stranger.fn}` });
    if (bps.some((b) => !b.name)) return res.status(400).json({ error: 'Nama BP kosong.' });
    if (!bps.some((b) => b.value > 0)) return res.status(400).json({ error: 'Semua BP beralokasi 0 — isi minimal satu.' });
    if (scenario.mode === 'percent' && scenario.loadConfig.totalVus < 1) {
      return res.status(400).json({ error: 'Total VUs wajib diisi untuk alokasi persentase.' });
    }

    try {
      // File yang ditulis manual bisa berisi komentar & kode lain: simpan salinannya.
      const backup = existing !== null && !parseScenarioSource(existing).generated;
      if (backup) fs.writeFileSync(`${filePath}.bak`, existing, 'utf8');
      fs.writeFileSync(filePath, generateScenarioSource(scenario), 'utf8');
      res.json({ success: true, name, backup: backup ? `workspace/scenarios/${name}.js.bak` : null });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  // ── List script (channel → BP) ──────────────────────────────────────────────
  router.get('/api/scripts', (req, res) => {
    try {
      res.json({ channels: listDirs(SCRIPTS_DIR).map((channel) => ({ channel, bps: listDirs(path.join(SCRIPTS_DIR, channel)) })) });
    } catch { res.json({ channels: [] }); }
  });

  // ── Buka & simpan script dari Script Generator ──────────────────────────────
  const scriptAccess = (action) => (req, res) => {
    if (!isLocalRequest(req)) {
      return res.status(403).json({ error: 'Script hanya bisa dibuka dan disimpan dari komputer yang menjalankan dashboard, lewat http://localhost. Dari komputer lain, gunakan tombol Salin.' });
    }
    try { res.json(action(req)); }
    catch (err) { res.status(err.status || 500).json({ error: err.status ? err.message : `Gagal mengakses file script: ${err.message}` }); }
  };
  router.get('/api/scripts/source', scriptAccess((req) => readScript(SCRIPTS_DIR, req.query)));
  router.post('/api/scripts', scriptAccess((req) => saveScript(SCRIPTS_DIR, req.body || {})));

  // ── Riwayat run (CSV di results/) ────────────────────────────────────────────
  router.get('/api/results', (req, res) => {
    try {
      const results = fs.readdirSync(RESULTS_DIR)
        .filter((f) => f.toLowerCase().endsWith('.csv'))
        .map((f) => {
          const full = path.join(RESULTS_DIR, f);
          const st = fs.statSync(full);
          return { name: f, path: full, sizeMB: +(st.size / 1048576).toFixed(2), mtime: st.mtimeMs };
        })
        .sort((a, b) => b.mtime - a.mtime);
      res.json({ results });
    } catch { res.json({ results: [] }); }
  });

  // ── Jalankan scenario. Log & statistiknya diikuti lewat /api/run/live ─────────
  router.post('/api/run', async (req, res) => {
    const q        = req.body || {};
    const on       = (k) => q[k] === true;
    const scenario = cleanScenarioName(q.scenario);
    const mode     = MODES.includes(String(q.mode)) ? String(q.mode) : 'testhit';
    // VUS opsional: bila tidak dikirim, scenario yang menentukan.
    const vus        = toInt(q.vus);
    const iterations = Math.max(1, toInt(q.iterations, 1));

    const scenPath = path.join(SCEN_DIR, `${scenario}.js`);
    if (!scenario || !scenPath.startsWith(SCEN_DIR + path.sep) || !fs.existsSync(scenPath)) {
      return res.status(404).json({ error: `Scenario "${scenario}" tidak ditemukan.` });
    }
    const problem = notReady();
    if (problem) return res.status(problem[0]).json({ error: problem[1] });

    const testid = `${scenario}_${mode}_${stampWib()}`;
    const args = [
      'run',
      '-e', `MODE=${mode}`, ...(vus > 0 ? ['-e', `VUS=${vus}`] : []), '-e', `ITERATIONS=${iterations}`,
      '--tag', `testid=${testid}`,
      ...parseTags(q.tags),
    ];
    let csv = null;
    if (on('csv')) {
      fs.mkdirSync(RESULTS_DIR, { recursive: true });
      csv = `${testid}.csv`;
      args.push('--out', `csv=${path.join(RESULTS_DIR, csv)}`);
    }
    if (on('webdash')) args.push('--out', 'web-dashboard');
    if (on('debug'))   args.push('--http-debug=full');

    // Default Prometheus dari prometheus.env; env server yang sudah di-set menang.
    const env = {};
    if (on('prometheus')) {
      args.push('--out', 'experimental-prometheus-rw');
      for (const [k, v] of Object.entries(loadPrometheusEnv(root))) if (!process.env[k]) env[k] = v;
    }
    args.push(scenPath);

    await runner.start({
      kind: 'run', live: true, args, env, testid, cmd: `k6 ${args.join(' ')}`,
      info: { scenario, mode, webdash: on('webdash') },
      doneInfo: { csv, csvPath: csv && path.join(RESULTS_DIR, csv) },
    });
    res.json({ testid });
  });

  // ── API Inspector — jalankan 1 BP (1 VU, 1 iterasi).
  //    Framework emit baris @@REQRES (lihat framework/http/inspect.js) yang
  //    di-parse dashboard menjadi daftar request/response per API. ───────────
  router.post('/api/inspect', async (req, res) => {
    const { fn, importPath } = req.body || {};
    // Validasi terhadap katalog — cegah import file sembarangan.
    const entry = buildBpCatalog().find((c) => c.fn === fn && c.importPath === importPath);
    if (!entry) return res.status(404).json({ error: 'Script BP tidak ditemukan di katalog.' });
    const problem = notReady();
    if (problem) return res.status(problem[0]).json({ error: problem[1] });

    // Scenario temporer: 1 BP, 1 user, testhit. Dihapus setelah run selesai.
    const tmpPath = path.join(SCEN_DIR, `${INSPECT_PREFIX}_tmp.js`);
    const source = generateScenarioSource(normalizeScenario({
      mode: 'users', bps: [{ name: entry.bp, fn: entry.fn, importPath: entry.importPath, value: 1, thinkTime: 0 }],
    }));
    try { fs.writeFileSync(tmpPath, source); }
    catch (err) { return res.status(500).json({ error: `Gagal menulis scenario temporer: ${err.message}` }); }

    const testid = `inspect_${cleanBpName(entry.bp)}_${stampWib()}`;
    await runner.start({
      kind: 'inspect', live: false, testid,
      info: { target: { folder: `${entry.channel}/${entry.bp}`, fn: entry.fn, importPath: entry.importPath } },
      cmd: `k6 run (inspect) ${entry.channel}/${entry.bp} · ${entry.fn}`,
      // --log-format=json → tiap baris log (termasuk @@REQRES) jadi JSON satu
      // baris; parsing di client deterministik.
      args: ['run', '-e', 'MODE=testhit', '-e', 'ITERATIONS=1', '-e', 'INSPECT=1', '--log-format=json', '--tag', `testid=${testid}`, tmpPath],
      onExit: () => { try { fs.unlinkSync(tmpPath); } catch {} },
    });
    res.json({ testid });
  });

  // ── Ikuti run lewat SSE (?kind=run|inspect). Boleh menyambung kapan saja ─────
  router.get('/api/run/status', (req, res) => res.json(runner.status()));
  router.get('/api/run/live', (req, res) => runner.attach(req.query.kind === 'inspect' ? 'inspect' : 'run', res));

  // ── Stop run ─────────────────────────────────────────────────────────────────
  // Hanya meminta berhenti; run benar-benar selesai saat event `done` terkirim.
  router.post('/api/run/stop', (req, res) => {
    const testid = runner.stop();
    res.json(testid ? { stopped: true, testid } : { stopped: false });
  });

  return router;
}
