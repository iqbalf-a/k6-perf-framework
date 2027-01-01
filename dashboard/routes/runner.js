// ─────────────────────────────────────────────────────────────────────────────
// Runner API — list scenario/script/hasil & jalankan scenario k6 dari UI.
// Router Express terpisah agar server.js tetap ramping (satu tanggung jawab).
// router.rememberResult(path, analisa) menyimpan ringkasan CSV yang belum punya.
// ─────────────────────────────────────────────────────────────────────────────
import express, { Router } from 'express';
import fs from 'fs';
import http from 'http';
import https from 'https';
import path from 'path';
import { createK6Runner } from '../lib/k6Process.js';
import { createQueue } from '../lib/queue.js';
import { createTrash } from '../lib/trash.js';
import { machineStatus } from '../lib/machine.js';
import { checkBps, hasK6 } from '../lib/readiness.js';
import { fromAnalysis, fromRun, listResults, previousRun, readSummary, writeSummary } from '../lib/runSummary.js';
import { isLocalRequest, listScripts, listTransactions, readConfig, readData, readScript, saveConfig, saveData, saveScenarioCode, saveScript, searchScripts, swapSleep } from '../lib/scriptFiles.js';
import {
  cleanBpName, cleanScenarioName, generateScenarioSource, loadPlan, normalizeScenario, parseScenarioSource, toInt,
} from '../shared/scenario.js';

const MODES = ['testhit', 'loadtest', 'stress', 'spike'];
const INSPECT_PREFIX = '_inspect'; // scenario temporer uji script — tidak ditampilkan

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

// Status HTTP satu alamat. Sertifikat tidak diperiksa, sama dengan k6 di framework.
const ping = (url) => new Promise((resolve, reject) => {
  const t0 = Date.now();
  const req = (url.protocol === 'https:' ? https : http).get(url, { timeout: 8000, rejectUnauthorized: false }, (r) => {
    r.destroy();
    resolve({ status: r.statusCode, ms: Date.now() - t0 });
  });
  req.on('timeout', () => req.destroy(new Error('tidak menjawab dalam 8 detik')));
  req.on('error', reject);
});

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
export function createRunnerRouter(root, { presence }) {
  const SCEN_DIR    = path.join(root, 'workspace', 'scenarios');
  const SCRIPTS_DIR = path.join(root, 'workspace', 'scripts');
  const RESULTS_DIR = path.join(root, 'results');
  const K6_BIN      = path.join(root, 'bin', process.platform === 'win32' ? 'k6.exe' : 'k6');

  const router = Router();
  const trash = createTrash(root);
  const runner = createK6Runner({ bin: K6_BIN, cwd: root });
  let writing = null; // CSV yang sedang ditulis k6
  let rev = Date.now(); // naik tiap ada file atau hasil yang berubah: halaman orang lain ikut memuat ulang
  const isResult = (file) => path.resolve(path.dirname(file)) === path.resolve(RESULTS_DIR);
  const byOf = ({ id, name }) => (id ? { id, name } : null);
  const mayTouch = (user, owner) => user.role === 'admin' || !owner || owner.id === user.id;

  // Alasan run tidak bisa dimulai sekarang ([status, pesan]), atau null.
  const notReady = () => {
    if (!hasK6(K6_BIN)) return [500, `k6 binary tidak ditemukan: ${path.relative(root, K6_BIN)}. Unduh k6 lalu letakkan di folder bin.`];
    if (runner.busy) {
      const { by, scenario, target } = runner.info;
      return [409, `${by ? by.name : 'Seseorang'} sedang ${scenario ? `menjalankan ${scenario}` : `menguji ${target?.folder}`}. Tunggu sampai selesai.`];
    }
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

  // Tanpa login, isi file script & data hanya untuk komputer yang menjalankan dashboard.
  const scriptAccess = (action) => async (req, res) => {
    if (req.user.open && !isLocalRequest(req)) {
      return res.status(403).json({ error: 'Script, data CSV, dan parameter hanya bisa dibuka dari komputer yang menjalankan dashboard, lewat http://localhost. Supaya bisa dari komputer lain, aktifkan login dulu.' });
    }
    try { return res.json(await action(req)); }
    catch (err) { return res.status(err.status || 500).json({ error: err.status ? err.message : `Gagal mengakses file: ${err.message}` }); }
  };

  router.use(['/api/scenarios', '/api/scripts', '/api/trash'], (req, res, next) => {
    if (req.method === 'POST' && req.path !== '/ping') res.on('finish', () => { if (res.statusCode < 400) rev++; });
    next();
  });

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

  // ── Isi file scenario apa adanya (tampilan Kode) ────────────────────────────
  router.get('/api/scenarios/:name/source', (req, res) => {
    const name = cleanScenarioName(req.params.name);
    if (!listScenarios().includes(name)) return res.status(404).json({ error: `Scenario "${name}" tidak ditemukan.` });
    return res.json({ code: fs.readFileSync(path.join(SCEN_DIR, `${name}.js`), 'utf8').replace(/\r\n/g, '\n') });
  });

  router.post('/api/scenarios/:name/source', (req, res) => scriptAccess(() => {
    const name = cleanScenarioName(req.params.name);
    if (!name || name.startsWith(INSPECT_PREFIX)) throw Object.assign(new Error('Nama scenario tidak valid.'), { status: 400 });
    return saveScenarioCode(SCEN_DIR, { ...req.body, name });
  })(req, res));

  // ── Siap dijalankan? k6, script, data CSV, dan BASE_URL yang dipakai scenario ──
  router.get('/api/scenarios/:name/check', (req, res) => {
    const name = cleanScenarioName(req.params.name);
    if (!listScenarios().includes(name)) return res.status(404).json({ error: `Scenario "${name}" tidak ditemukan.` });
    return res.json({ k6: hasK6(K6_BIN), bps: checkBps(SCRIPTS_DIR, readScenario(name).bps) });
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
    const existing = fs.existsSync(filePath) ? fs.readFileSync(filePath, 'utf8').replace(/\r\n/g, '\n') : null;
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

  // ── Channel, BP, dan file di dalamnya ───────────────────────────────────────
  router.get('/api/scripts', (req, res) => res.json({ channels: listScripts(SCRIPTS_DIR) }));

  // ── Buka & simpan script, data CSV, dan parameter channel ───────────────────
  router.get('/api/scripts/source', scriptAccess((req) => readScript(SCRIPTS_DIR, req.query)));
  router.post('/api/scripts', scriptAccess((req) => saveScript(SCRIPTS_DIR, req.body || {})));
  router.get('/api/scripts/config', scriptAccess((req) => readConfig(SCRIPTS_DIR, req.query)));
  router.post('/api/scripts/config', scriptAccess((req) => saveConfig(SCRIPTS_DIR, req.body || {})));
  router.get('/api/scripts/data', scriptAccess((req) => readData(SCRIPTS_DIR, req.query)));
  router.post('/api/scripts/data', express.json({ limit: '50mb' }), scriptAccess((req) => saveData(SCRIPTS_DIR, req.body || {})));
  router.get('/api/scripts/search', scriptAccess((req) => searchScripts(SCRIPTS_DIR, req.query)));
  router.get('/api/scripts/transactions', scriptAccess(() => listTransactions(SCRIPTS_DIR)));
  router.post('/api/scripts/ping', scriptAccess(async (req) => {
    let url;
    try { url = new URL(String(req.body?.url || '')); } catch { url = null; }
    if (!/^https?:$/.test(url?.protocol)) throw Object.assign(new Error('Alamat harus diawali http:// atau https://.'), { status: 400 });
    try { return await ping(url); }
    catch (err) { throw Object.assign(new Error(`${url.host} tidak bisa dihubungi: ${err.message || err.code}`), { status: 502 }); }
  }));

  // ── Hapus & pulihkan script, data CSV, channel, dan scenario ────────────────
  router.get('/api/trash', scriptAccess(() => ({ items: trash.list() })));
  router.get('/api/trash/check', scriptAccess((req) => trash.inspect(req.query)));
  router.post('/api/trash', scriptAccess((req) => {
    const target = req.body || {}, { scripts, scenarios, path: at } = trash.inspect(target), now = runner.busy && runner.info;
    if (now) {
      // Dipakai langsung, atau lewat script lain (CSV, kode yang diimpor).
      const viaScripts = () => scripts.some((s) => { const [channel, bp] = s.split('/'); return trash.inspect({ kind: 'bp', channel, bp }).scenarios.includes(now.scenario); });
      const inUse = now.target
        ? scripts.includes(now.target.folder) || `workspace/scripts/${now.target.folder}/`.startsWith(`${at}/`)
        : target.kind === 'scenario' ? target.name === now.scenario : scenarios.includes(now.scenario) || viaScripts();
      if (inUse) throw Object.assign(new Error('Sedang dipakai test yang berjalan. Tunggu sampai selesai, atau hentikan dulu.'), { status: 409 });
    }
    return trash.remove(target, byOf(req.user));
  }));
  router.post('/api/trash/:id/restore', scriptAccess((req) => trash.restore(req.params.id)));

  // ── Keadaan komputer dashboard (admin) ───────────────────────────────────────
  router.get('/api/server', (req, res) => (req.user.role === 'admin' && (!req.user.open || isLocalRequest(req))
    ? res.json(machineStatus({ root, resultsDir: RESULTS_DIR }))
    : res.status(403).json({ error: 'Hanya admin yang bisa melihat keadaan komputer dashboard.' })));

  // ── Hasil test (CSV di results/) beserta ringkasannya ───────────────────────
  router.get('/api/results', (req, res) => res.json({ results: listResults(RESULTS_DIR).map((r) => ({ ...r, running: r.name === writing })) }));

  // ── Jalankan scenario. Log & statistiknya diikuti lewat /api/run/live ─────────
  function toJob(q, user) {
    const mode = MODES.includes(String(q.mode)) ? String(q.mode) : 'testhit';
    const flags = Object.fromEntries(['csv', 'webdash', 'debug', 'prometheus'].map((k) => [k, q[k] === true]));
    // VUS opsional: bila tidak dikirim, scenario yang menentukan.
    return { scenario: cleanScenarioName(q.scenario), mode, vus: toInt(q.vus), iterations: Math.max(1, toInt(q.iterations, 1)), tags: String(q.tags || '').slice(0, 500), flags, by: byOf(user) };
  }
  const readPlan = ({ scenario, mode, vus, iterations }) => {
    const scenPath = path.join(SCEN_DIR, `${scenario}.js`);
    if (!scenario || !scenPath.startsWith(SCEN_DIR + path.sep) || !fs.existsSync(scenPath)) {
      throw Object.assign(new Error(`Scenario "${scenario}" tidak ditemukan.`), { status: 404 });
    }
    const detail = readScenario(scenario);
    return { scenPath, detail, plan: loadPlan(detail, mode, { vus, iterations }) };
  };

  // Melempar Error bila tidak bisa dimulai. → testid
  function launch(job) {
    const { scenario, mode, vus, iterations, tags, flags, by } = job;
    const { scenPath, detail, plan } = readPlan(job);
    const problem = notReady();
    if (problem) throw Object.assign(new Error(problem[1]), { status: problem[0] });

    const testid = `${scenario}_${mode}_${stampWib()}`;
    const args = [
      'run',
      '-e', `MODE=${mode}`, ...(vus > 0 ? ['-e', `VUS=${vus}`] : []), '-e', `ITERATIONS=${iterations}`,
      '--tag', `testid=${testid}`,
      ...parseTags(tags),
    ];
    let csv = null;
    if (flags.csv) {
      fs.mkdirSync(RESULTS_DIR, { recursive: true });
      csv = `${testid}.csv`;
      args.push('--out', `csv=${path.join(RESULTS_DIR, csv)}`);
    }
    if (flags.webdash) args.push('--out', 'web-dashboard');
    if (flags.debug)   args.push('--http-debug=full');

    // Default Prometheus dari prometheus.env; env server yang sudah di-set menang.
    const env = {};
    if (flags.prometheus) {
      args.push('--out', 'experimental-prometheus-rw');
      for (const [k, v] of Object.entries(loadPrometheusEnv(root))) if (!process.env[k]) env[k] = v;
    }
    args.push(scenPath);

    const names = [...new Set(checkBps(SCRIPTS_DIR, detail.bps).flatMap((b) => b.transactions))]
      .filter((n) => n && !/[{},"\\]/.test(n)).slice(0, 100); // tanda ini tidak bisa dipakai di threshold k6
    const previous = previousRun(RESULTS_DIR, scenario, mode);
    const csvPath = csv && path.join(RESULTS_DIR, csv);
    writing = csv;
    rev++;
    runner.start({
      kind: 'run', live: true, args, env, testid, cmd: `k6 ${args.join(' ')}`, transactions: names,
      info: { scenario, mode, by, debug: flags.debug, webdash: flags.webdash, csvPath, plan, previous },
      doneInfo: { csv, csvPath },
      onExit: () => { writing = null; rev++; queue.finished('run'); },
      onFinal: (final) => { if (csv) writeSummary(RESULTS_DIR, csv, fromRun({ ...final, by })); },
    });
    return testid;
  }
  const queue = createQueue({ start: launch, busy: () => runner.busy });
  const answer = (res, fn) => { try { res.json(fn()); } catch (err) { res.status(err.status || 500).json({ error: err.message }); } };

  // queue: true → bila k6 sedang dipakai, masuk antrean ({ queued }) alih-alih ditolak.
  router.post('/api/run', (req, res) => answer(res, () => {
    const job = toJob(req.body || {}, req.user);
    if (!runner.busy && !queue.pending) return { testid: launch(job) };
    if (req.body?.queue !== true) throw Object.assign(new Error(notReady()?.[1] || 'Masih ada test di antrean. Masukkan test ini ke antrean.'), { status: 409 });
    const { plan } = readPlan(job);
    return { queued: queue.add({ ...job, minutes: plan.minutes || null }) };
  }));
  // Seperti Stop: miliknya sendiri, atau admin.
  router.delete('/api/run/queue/:id', (req, res) => answer(res, () => {
    const job = queue.find(req.params.id);
    if (!job) throw Object.assign(new Error('Test ini sudah tidak ada di antrean.'), { status: 404 });
    if (!mayTouch(req.user, job.by)) throw Object.assign(new Error(`Hanya ${job.by.name} atau admin yang bisa membatalkannya.`), { status: 403 });
    queue.remove((j) => j === job);
    return { ok: true };
  }));

  // ── Uji script — jalankan 1 BP dengan 1 VU: 1 sampai 20 iterasi, dari baris data pilihan.
  //    noThink: lewati jeda · keepGoing: lanjut walau ada API gagal · delay: detik antar iterasi
  //    Framework emit baris @@REQRES (lihat framework/http/inspect.js) yang
  //    di-parse dashboard menjadi daftar request/response per API. ───────────
  router.post('/api/inspect', async (req, res) => {
    const { fn, importPath } = req.body || {};
    const iterations = Math.min(20, Math.max(1, toInt(req.body?.iterations, 1))), row = Math.max(1, toInt(req.body?.row, 1));
    const noThink = req.body?.noThink === true, keepGoing = req.body?.keepGoing === true, delay = Math.min(60, Math.max(0, Number(req.body?.delay) || 0));
    // Validasi terhadap katalog — cegah import file sembarangan.
    const entry = buildBpCatalog().find((c) => c.fn === fn && c.importPath === importPath);
    if (!entry) return res.status(404).json({ error: 'Script BP tidak ditemukan di katalog.' });
    const problem = notReady();
    if (problem) return res.status(problem[0]).json({ error: problem[1] });

    // Scenario temporer: 1 BP, 1 user, testhit. Dihapus setelah run selesai.
    const tmpPath = path.join(SCEN_DIR, `${INSPECT_PREFIX}_tmp.js`);
    // sleep() dari 'k6' tidak bisa dilewati dari luar: script-nya disalin dulu, juga sementara,
    // di folder yang sama supaya semua path di dalamnya tetap benar.
    const file = path.join(SCEN_DIR, entry.importPath), copyPath = path.join(path.dirname(file), `${INSPECT_PREFIX}_tmp.js`);
    const cleanup = () => [tmpPath, copyPath].forEach((f) => fs.rmSync(f, { force: true }));
    try {
      const copy = noThink ? swapSleep(fs.readFileSync(file, 'utf8')) : null;
      if (copy) fs.writeFileSync(copyPath, copy);
      fs.writeFileSync(tmpPath, generateScenarioSource(normalizeScenario({
        mode: 'users', bps: [{ name: entry.bp, fn: entry.fn, importPath: copy ? path.posix.join(path.posix.dirname(entry.importPath), `${INSPECT_PREFIX}_tmp.js`) : entry.importPath, value: 1, thinkTime: 0 }],
      })));
    }
    catch (err) { cleanup(); return res.status(500).json({ error: `Gagal menulis scenario temporer: ${err.message}` }); }

    const testid = `inspect_${cleanBpName(entry.bp)}_${stampWib()}`;
    await runner.start({
      kind: 'inspect', live: false, testid,
      info: { by: byOf(req.user), target: { folder: `${entry.channel}/${entry.bp}`, fn: entry.fn, importPath: entry.importPath, iterations, row } },
      cmd: `k6 run (inspect) ${entry.channel}/${entry.bp} · ${entry.fn}`,
      // --log-format=json → tiap baris log (termasuk @@REQRES) jadi JSON satu
      // baris; parsing di client deterministik.
      args: ['run', '-e', 'MODE=testhit', '-e', `ITERATIONS=${iterations}`, '-e', 'INSPECT=1', '-e', `DATA_ROW=${row}`, ...(noThink ? ['-e', 'NO_THINK=1'] : []), ...(keepGoing ? ['-e', 'KEEP_GOING=1'] : []), ...(delay ? ['-e', `ITER_DELAY=${delay}`] : []),
        '--log-format=json', '--tag', `testid=${testid}`, tmpPath],
      onExit: () => { cleanup(); queue.finished('inspect'); },
    });
    res.json({ testid });
  });

  // ── Ikuti run lewat SSE (?kind=run|inspect). Boleh menyambung kapan saja ─────
  //    status juga dipakai tiap tab untuk melapor (tab, at) & mengetahui perubahan.
  //    Isi request/response dan log debug bisa memuat password: tidak untuk Pemantau.
  const isViewer = (req) => req.user.role === 'pemantau';
  router.get('/api/run/status', (req, res) => {
    if (!req.user.open) presence.seen(req.query.tab, req.user, req.query.at);
    const { inspect, ...run } = runner.status();
    res.json({ ...run, ...(!isViewer(req) && inspect && { inspect }), k6: hasK6(K6_BIN), rev, queue: queue.list(), nextIn: queue.nextIn(), ...(req.user.open ? { online: [] } : { user: req.user, online: presence.list() }) });
  });
  router.get('/api/run/live', (req, res) => {
    const inspect = req.query.kind === 'inspect';
    if (inspect && isViewer(req)) return res.status(403).json({ error: 'Peranmu Pemantau: isi request tidak bisa dibuka.' });
    return runner.attach(inspect ? 'inspect' : 'run', res, (event, info) => event !== 'log' || !info.debug || !isViewer(req));
  });

  // ── Stop run ─────────────────────────────────────────────────────────────────
  // Hanya meminta berhenti; run benar-benar selesai saat event `done` terkirim.
  // Penguji hanya menghentikan miliknya; admin bisa semua.
  router.post('/api/run/stop', (req, res) => {
    const owner = runner.info?.by;
    if (!mayTouch(req.user, owner)) return res.status(403).json({ error: `Test ini dijalankan ${owner.name}. Hanya pemiliknya atau admin yang bisa menghentikannya.` });
    const testid = runner.stop();
    res.json(testid ? { stopped: true, testid } : { stopped: false });
  });

  router.rememberResult = (filePath, data) => {
    const csv = path.basename(filePath);
    if (!isResult(filePath) || csv === writing || !data.buckets.length || readSummary(RESULTS_DIR, csv)) return;
    try { writeSummary(RESULTS_DIR, csv, fromAnalysis(data)); } catch { /* hanya pelengkap daftar hasil */ }
  };
  router.isResult = isResult;
  router.dropQueue = (userId) => queue.remove((j) => j.by?.id === userId);   // orangnya tidak lagi boleh menjalankan test
  return router;
}
