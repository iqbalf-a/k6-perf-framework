// ─────────────────────────────────────────────────────────────────────────────
// Runner API: list scenarios/scripts/results & run k6 scenarios from the UI.
// A separate Express router keeps server.js small (single responsibility).
// router.rememberResult(path, analysis) stores a summary for CSVs that have none.
// ─────────────────────────────────────────────────────────────────────────────
import express, { Router } from 'express';
import fs from 'fs';
import http from 'http';
import https from 'https';
import path from 'path';
import { createK6Runner } from '../lib/k6Process.js';
import { createNotifier } from '../lib/notify.js';
import { createQueue } from '../lib/queue.js';
import { createResultStorage } from '../lib/resultStorage.js';
import { createScheduledRuns, wallClock } from '../lib/scheduledRuns.js';
import { createSettings } from '../lib/settings.js';
import { createTrash } from '../lib/trash.js';
import { lanAddress, machineStatus } from '../lib/machine.js';
import { checkBps, hasK6 } from '../lib/readiness.js';
import { describeCsv, fromAnalysis, fromRun, listKept, listResults, previousRun, readSummary, slaMode, trendOf, writeSummary } from '../lib/runSummary.js';
import { describeUpload, isLocalRequest, listScripts, listTransactions, readConfig, readData, readScript, saveConfig, saveData, saveScenarioCode, saveScript, saveUpload, searchScripts, swapSleep } from '../lib/scriptFiles.js';
import { transactionsPerIteration } from '../src/lib/scriptTree.js';
import {
  cleanBpName, cleanScenarioName, generateScenarioSource, loadPlan, normalizeScenario, parseScenarioSource, toInt,
} from '../shared/scenario.js';

const MODES = ['testhit', 'loadtest', 'stress', 'spike'];
const SENT = Symbol('the response was already sent');
const INSPECT_PREFIX = '_inspect'; // temporary scenario for script tests, never listed

const cleanTag = (s) => String(s || '').trim().replace(/[^a-zA-Z0-9._:-]/g, '');

// Local time (WIB) down to the second: two runs in the same minute must not share a
// testid (the first run's CSV would be overwritten).
const stampWib = () => new Date(Date.now() + 7 * 60 * 60 * 1000).toISOString().slice(0, 19).replace(/[:T]/g, '-');

// Reads the Prometheus RW config from framework/observability/prometheus.env
// (KEY=VALUE, the same source used by k6perf.cmd). Lines starting with '#' = comments.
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
  } catch { /* optional file: let k6 report an empty URL */ }
  return out;
}

// HTTP status of one address. Certificates are not verified, same as k6 in the framework.
const ping = (url) => new Promise((resolve, reject) => {
  const t0 = Date.now();
  const req = (url.protocol === 'https:' ? https : http).get(url, { timeout: 8000, rejectUnauthorized: false }, (r) => {
    r.destroy();
    resolve({ status: r.statusCode, ms: Date.now() - t0 });
  });
  req.on('timeout', () => req.destroy(new Error('no response within 8 seconds')));
  req.on('error', reject);
});

// "k=v,k=v" → ['--tag','k=v', ...] (valid pairs only)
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

/** Runner API router. `root` = repo folder (one level above dashboard/).
    analyze(file) → figures of a result CSV (see lib/results.js). */
export function createRunnerRouter(root, { presence, port, analyze }) {
  const SCEN_DIR    = path.join(root, 'workspace', 'scenarios');
  const SCRIPTS_DIR = path.join(root, 'workspace', 'scripts');
  const RESULTS_DIR = path.join(root, 'results');
  const K6_BIN      = path.join(root, 'bin', process.platform === 'win32' ? 'k6.exe' : 'k6');

  const router = Router();
  const trash = createTrash(root);
  const runner = createK6Runner({ bin: K6_BIN, cwd: root });
  let writing = null; // the CSV k6 is writing
  let rev = Date.now(); // increases whenever a file or result changes: other people's pages reload too
  const changed = () => { rev++; };
  const settings = createSettings(path.join(root, '.studio', 'settings.json'));
  const notifier = createNotifier(settings, { onChange: changed });
  const storage = createResultStorage({
    dir: RESULTS_DIR, settings, running: () => writing, busy: () => runner.busy,
    summarize: async (file) => router.rememberResult(file, await analyze(file)),
  });
  const isResult = (file) => path.resolve(path.dirname(file)) === path.resolve(RESULTS_DIR);
  const byOf = ({ id, name }) => (id ? { id, name } : null);
  const mayTouch = (user, owner) => user.role === 'admin' || !owner || owner.id === user.id;

  // Why a run cannot start now ([status, message]), or null.
  const notReady = () => {
    if (!hasK6(K6_BIN)) return [500, `k6 binary not found: ${path.relative(root, K6_BIN)}. Download k6 and place it in the bin folder.`];
    if (runner.busy) {
      const { by, scenario, target } = runner.info;
      return [409, `${by ? by.name : 'Someone'} is ${scenario ? `running ${scenario}` : `testing ${target?.folder}`}. Wait until it finishes.`];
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

  // Without sign-in, script & data content is only for the computer running the dashboard.
  const SCRIPTS = 'Scripts, CSV data, and parameters can only be opened', RESULTS = 'Test results can only be deleted', SETTINGS = 'Settings can only be changed';
  const scriptAccess = (action, what = SCRIPTS) => async (req, res) => {
    if (req.user.open && !isLocalRequest(req)) {
      return res.status(403).json({ error: `${what} from the computer running the dashboard, at http://localhost. To do this from other computers, enable sign-in first.` });
    }
    try { const out = await action(req); return out === SENT ? res : res.json(out); }
    catch (err) { return res.status(err.status || 500).json({ error: err.status ? err.message : `Could not access the file: ${err.message}` }); }
  };

  router.use(['/api/scenarios', '/api/scripts', '/api/trash'], (req, res, next) => {
    if (req.method === 'POST' && req.path !== '/ping') res.on('finish', () => { if (res.statusCode < 400) rev++; });
    next();
  });

  // ── List scenarios ─────────────────────────────────────────────────────────
  router.get('/api/scenarios', (req, res) => res.json({ scenarios: listScenarios() }));

  router.get('/api/scenarios/detail', (req, res) => {
    res.json({
      scenarios: listScenarios().map((name) => {
        try { return { name, ...readScenario(name) }; }
        catch { return { name, bps: [], loadConfig: null, generated: false, unparsed: 0 }; } // one broken file does not empty the list
      }),
    });
  });

  // ── Scenario file as is (Code view) ─────────────────────────────────────────
  router.get('/api/scenarios/:name/source', (req, res) => {
    const name = cleanScenarioName(req.params.name);
    if (!listScenarios().includes(name)) return res.status(404).json({ error: `Scenario "${name}" not found.` });
    return res.json({ code: fs.readFileSync(path.join(SCEN_DIR, `${name}.js`), 'utf8').replace(/\r\n/g, '\n') });
  });

  router.post('/api/scenarios/:name/source', (req, res) => scriptAccess(() => {
    const name = cleanScenarioName(req.params.name);
    if (!name || name.startsWith(INSPECT_PREFIX)) throw Object.assign(new Error('Invalid scenario name.'), { status: 400 });
    return saveScenarioCode(SCEN_DIR, { ...req.body, name });
  })(req, res));

  // ── Ready to run? k6, scripts, CSV data, and BASE_URL used by the scenario ─────
  router.get('/api/scenarios/:name/check', (req, res) => {
    const name = cleanScenarioName(req.params.name);
    if (!listScenarios().includes(name)) return res.status(404).json({ error: `Scenario "${name}" not found.` });
    return res.json({ k6: hasK6(K6_BIN), bps: checkBps(SCRIPTS_DIR, readScenario(name).bps) });
  });

  // ── Catalog of available BPs (fn + importPath) for "Add BP" ─────────────────
  // Runnable BP = `export function Name()` (no params); transaction helpers such as
  // Login(tx, data) are ignored automatically.
  function buildBpCatalog() {
    const catalog = [];
    const safe = (fn) => { try { return fn(); } catch { return []; } };
    for (const channel of safe(() => listDirs(SCRIPTS_DIR))) {
      for (const bp of safe(() => listDirs(path.join(SCRIPTS_DIR, channel)))) {
        const dir = path.join(SCRIPTS_DIR, channel, bp);
        for (const file of safe(() => fs.readdirSync(dir).filter((f) => f.endsWith('.js')))) {
          const code = safe(() => fs.readFileSync(path.join(dir, file), 'utf8'));
          const fns = safe(() => [...code.matchAll(/^\s*export\s+function\s+(\w+)\s*\(\s*\)/gm)]);
          // perIteration: transactions of one iteration, to turn a target rate into TPS.
          const perIteration = fns.length ? transactionsPerIteration(code) : null;
          for (const m of fns) catalog.push({ channel, bp, fn: m[1], importPath: `../scripts/${channel}/${bp}/${file}`, perIteration });
        }
      }
    }
    return catalog;
  }

  router.get('/api/bp-catalog', (req, res) => res.json({ catalog: buildBpCatalog() }));

  // ── Save / create a scenario (writes a .js file from the structure) ──────────
  router.post('/api/scenarios/:name', (req, res) => {
    const name = cleanScenarioName(req.params.name);
    if (!name || name.startsWith(INSPECT_PREFIX)) return res.status(400).json({ error: 'Invalid scenario name' });
    const filePath = path.join(SCEN_DIR, `${name}.js`);
    if (!filePath.startsWith(SCEN_DIR + path.sep)) return res.status(400).json({ error: 'Invalid path' });

    const body = req.body || {};
    // previous = the content last saved by that page: if the file is unchanged, there is no need to ask.
    const existing = fs.existsSync(filePath) ? fs.readFileSync(filePath, 'utf8').replace(/\r\n/g, '\n') : null;
    if (existing !== null && body.overwrite !== true && existing !== body.previous) {
      return res.status(409).json({ error: `Scenario "${name}" already exists.` });
    }

    const scenario = normalizeScenario({ ...body, bps: Array.isArray(body.bps) ? body.bps : [] });
    const { bps } = scenario;
    if (bps.length === 0) return res.status(400).json({ error: 'At least 1 BP is required.' });
    // Validate BPs against the catalog (prevents arbitrary imports).
    const known = new Set(buildBpCatalog().map((c) => `${c.fn}|${c.importPath}`));
    const stranger = bps.find((b) => !known.has(`${b.fn}|${b.importPath}`));
    if (stranger) return res.status(400).json({ error: `Unknown BP: ${stranger.fn}` });
    if (bps.some((b) => !b.name)) return res.status(400).json({ error: 'BP name is empty.' });
    if (!bps.some((b) => b.value > 0)) return res.status(400).json({ error: 'Every BP is allocated 0. Set at least one.' });
    if (scenario.mode === 'percent' && scenario.loadConfig.totalVus < 1) {
      return res.status(400).json({ error: 'Total VUs is required for percentage allocation.' });
    }

    try {
      // A hand-written file may contain comments & other code: keep a copy.
      const backup = existing !== null && !parseScenarioSource(existing).generated;
      if (backup) fs.writeFileSync(`${filePath}.bak`, existing, 'utf8');
      fs.writeFileSync(filePath, generateScenarioSource(scenario), 'utf8');
      res.json({ success: true, name, backup: backup ? `workspace/scenarios/${name}.js.bak` : null });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  // ── Channels, BPs, and the files inside them ────────────────────────────────
  router.get('/api/scripts', (req, res) => res.json({ channels: listScripts(SCRIPTS_DIR) }));

  // ── Open & save scripts, CSV data, and channel parameters ───────────────────
  router.get('/api/scripts/source', scriptAccess((req) => readScript(SCRIPTS_DIR, req.query)));
  router.post('/api/scripts', scriptAccess((req) => saveScript(SCRIPTS_DIR, req.body || {})));
  router.get('/api/scripts/config', scriptAccess((req) => readConfig(SCRIPTS_DIR, req.query)));
  router.post('/api/scripts/config', scriptAccess((req) => saveConfig(SCRIPTS_DIR, req.body || {})));
  router.get('/api/scripts/data', scriptAccess((req) => readData(SCRIPTS_DIR, req.query)));
  router.post('/api/scripts/data', express.json({ limit: '50mb' }), scriptAccess((req) => saveData(SCRIPTS_DIR, req.body || {})));
  // Files that requests send. The content is the raw request body, so it needs no form parsing.
  router.post('/api/scripts/files', express.raw({ type: 'application/octet-stream', limit: '50mb' }), scriptAccess((req) => saveUpload(SCRIPTS_DIR, { ...req.query, overwrite: req.query.overwrite === '1' }, req.body)));
  router.get('/api/scripts/files', scriptAccess((req) => { const { at, ...info } = describeUpload(SCRIPTS_DIR, req.query); return info; }));
  // Never shown as a page: an HTML or SVG file would run its scripts with the session of the viewer.
  router.get('/api/scripts/files/content', (req, res) => scriptAccess((q) => {
    const { at, type } = describeUpload(SCRIPTS_DIR, q.query);
    res.set({ 'Content-Type': type, 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'none'; sandbox", 'Cache-Control': 'no-store' });
    res.attachment(q.query.file).type(type);
    return new Promise((done, failed) => res.sendFile(at, { dotfiles: 'allow', cacheControl: false }, (e) => (e && !res.headersSent ? failed(e) : done(SENT))));
  })(req, res));
  router.get('/api/scripts/search', scriptAccess((req) => searchScripts(SCRIPTS_DIR, req.query)));
  router.get('/api/scripts/transactions', scriptAccess(() => listTransactions(SCRIPTS_DIR)));
  router.post('/api/scripts/ping', scriptAccess(async (req) => {
    let url;
    try { url = new URL(String(req.body?.url || '')); } catch { url = null; }
    if (!/^https?:$/.test(url?.protocol)) throw Object.assign(new Error('The URL must start with http:// or https://.'), { status: 400 });
    try { return await ping(url); }
    catch (err) { throw Object.assign(new Error(`Cannot reach ${url.host}: ${err.message || err.code}`), { status: 502 }); }
  }));

  // ── Delete & restore scripts, CSV data, channels, and scenarios ─────────────
  router.get('/api/trash', scriptAccess(() => ({ items: trash.list() })));
  router.get('/api/trash/check', scriptAccess((req) => trash.inspect(req.query)));
  router.post('/api/trash', scriptAccess((req) => {
    const target = req.body || {}, { scripts, scenarios, path: at } = trash.inspect(target), now = runner.busy && runner.info;
    if (now) {
      // Used directly, or through another script (CSV, imported code).
      const viaScripts = () => scripts.some((s) => { const [channel, bp] = s.split('/'); return trash.inspect({ kind: 'bp', channel, bp }).scenarios.includes(now.scenario); });
      const inUse = now.target
        ? scripts.includes(now.target.folder) || `workspace/scripts/${now.target.folder}/`.startsWith(`${at}/`)
        : target.kind === 'scenario' ? target.name === now.scenario : scenarios.includes(now.scenario) || viaScripts();
      if (inUse) throw Object.assign(new Error('In use by a running test. Wait until it finishes, or stop it first.'), { status: 409 });
    }
    return trash.remove(target, byOf(req.user));
  }));
  router.post('/api/trash/:id/restore', scriptAccess((req) => trash.restore(req.params.id)));

  // ── State of the dashboard computer (admin) ──────────────────────────────────
  router.get('/api/server', (req, res) => (req.user.role === 'admin' && (!req.user.open || isLocalRequest(req))
    ? res.json(machineStatus({ root, resultsDir: RESULTS_DIR }))
    : res.status(403).json({ error: 'Only admins can view the state of the dashboard computer.' })));

  // ── Test results (CSVs in results/) with their summaries ────────────────────
  router.get('/api/results', (req, res) => res.json({
    results: listResults(RESULTS_DIR).map((r) => ({ ...r, running: r.name === writing })),
    kept: listKept(RESULTS_DIR).map(({ summary, ...r }) => ({ ...r, by: summary.by || null })),   // CSV deleted, figures kept
  }));

  router.get('/api/results/trend', (req, res) => res.json({
    runs: trendOf(RESULTS_DIR, { scenario: req.query.scenario, mode: req.query.mode }).filter((r) => r.name !== writing),
  }));

  router.get('/api/results/summary', (req, res) => {
    const summary = storage.summary(String(req.query.name || ''));
    return summary ? res.json({ summary }) : res.status(404).json({ error: 'The figures of this result are not stored.' });
  });

  // ?figures=0: its figures leave Trends as well. Same as Stop: their own, or an admin.
  router.delete('/api/results/:name', scriptAccess(async (req) => {
    const r = storage.find(req.params.name), owner = r?.summary?.by;
    if (!r) throw Object.assign(new Error('This result no longer exists.'), { status: 404 });
    if (!mayTouch(req.user, owner)) throw Object.assign(new Error(`This test was run by ${owner.name}. Only its owner or an admin can delete its result.`), { status: 403 });
    await storage.remove(r, { figures: req.query.figures !== '0' });
    changed();
    return { ok: true };
  }, RESULTS));

  // ── Settings (admin): how many results to keep, and who is told about finished runs ───
  const adminOnly = (action) => scriptAccess((req) => {
    if (req.user.role !== 'admin') throw Object.assign(new Error('Only admins can change this.'), { status: 403 });
    return action(req);
  }, SETTINGS);
  router.get('/api/settings/results', adminOnly(() => ({ keep: storage.keep })));
  router.post('/api/settings/results', adminOnly(async (req) => { const done = await storage.setKeep(req.body?.keep ?? null); changed(); return done; }));
  // Without an address of its own, messages link to the one the admin is using now.
  const addressFor = (req) => (isLocalRequest(req) ? `http://${lanAddress() || 'localhost'}:${port}` : `${req.protocol}://${req.get('host')}`);
  router.get('/api/settings/notifications', adminOnly((req) => notifier.state(addressFor(req))));
  router.post('/api/settings/notifications', adminOnly((req) => { notifier.save(req.body); return notifier.state(addressFor(req)); }));
  router.post('/api/settings/notifications/test', adminOnly(async (req) => { await notifier.test(req.body); return { ok: true }; }));

  // ── Run a scenario. Its log & statistics are followed through /api/run/live ───
  function toJob(q, user) {
    const mode = MODES.includes(String(q.mode)) ? String(q.mode) : 'testhit';
    const flags = Object.fromEntries(['csv', 'webdash', 'debug', 'prometheus'].map((k) => [k, q[k] === true]));
    // VUS is optional: when not sent, the scenario decides.
    return { scenario: cleanScenarioName(q.scenario), mode, vus: toInt(q.vus), iterations: Math.max(1, toInt(q.iterations, 1)), tags: String(q.tags || '').slice(0, 500), flags, by: byOf(user) };
  }
  const readPlan = ({ scenario, mode, vus, iterations }) => {
    const scenPath = path.join(SCEN_DIR, `${scenario}.js`);
    if (!scenario || !scenPath.startsWith(SCEN_DIR + path.sep) || !fs.existsSync(scenPath)) {
      throw Object.assign(new Error(`Scenario "${scenario}" not found.`), { status: 404 });
    }
    const detail = readScenario(scenario);
    return { scenPath, detail, plan: loadPlan(detail, mode, { vus, iterations }) };
  };

  // Throws an Error if it cannot start. → testid
  function launch(job) {
    const { scenario, mode, vus, iterations, tags, flags, by, scheduled: bySchedule = false } = job;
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

    // Prometheus defaults from prometheus.env; variables already set on the server win.
    const env = {};
    if (flags.prometheus) {
      args.push('--out', 'experimental-prometheus-rw');
      for (const [k, v] of Object.entries(loadPrometheusEnv(root))) if (!process.env[k]) env[k] = v;
    }
    args.push(scenPath);

    const previous = previousRun(RESULTS_DIR, scenario, mode), sla = slaMode(mode) ? detail.sla : {};
    const found = [...new Set([...checkBps(SCRIPTS_DIR, detail.bps).flatMap((b) => b.transactions), ...Object.keys(sla)])]
      .filter((n) => n && !/[{},"\\]/.test(n)); // these characters cannot be used in k6 thresholds
    const names = found.length > 100 ? found.sort((a, b) => (b in sla) - (a in sla)).slice(0, 100) : found;   // those with limits first
    const csvPath = csv && path.join(RESULTS_DIR, csv);
    let summary = null;
    writing = csv;
    rev++;
    runner.start({
      kind: 'run', live: true, args, env, testid, cmd: `k6 ${args.join(' ')}`, transactions: names,
      info: { scenario, mode, by, bySchedule, debug: flags.debug, webdash: flags.webdash, csvPath, plan, previous, sla },
      doneInfo: { csv, csvPath },
      onExit: ({ code, stopped, message }) => {
        writing = null; rev++; queue.finished('run');
        notifier.finished({ scenario, mode, by, scheduled: bySchedule, code, stopped, message, summary, result: csv && summary && testid });
        storage.cleanup().then(({ deleted }) => { if (deleted) changed(); });
      },
      onFinal: (final) => { summary = fromRun({ ...final, by, sla, plan }); if (csv) writeSummary(RESULTS_DIR, csv, summary); },
    });
    return testid;
  }
  const notStarted = ({ scenario, mode, by, scheduled: bySchedule }, message) => { notifier.finished({ scenario, mode, by, scheduled: bySchedule, message }); };
  const queue = createQueue({ start: launch, busy: () => runner.busy, onError: notStarted });
  const enqueue = (job) => queue.add({ ...job, minutes: readPlan(job).plan.minutes || null });
  const scheduled = createScheduledRuns(path.join(root, '.studio', 'schedules.json'), {
    start(job) {
      readPlan(job);   // the scenario may be gone by now
      if (!hasK6(K6_BIN)) throw new Error(notReady()[1]);
      if (runner.busy || queue.pending) enqueue({ ...job, scheduled: true }); else launch({ ...job, scheduled: true });
    },
    onError: (job, message) => notStarted({ ...job, scheduled: true }, message),
  }).run();
  const answer = (res, fn) => { try { res.json(fn()); } catch (err) { res.status(err.status || 500).json({ error: err.message }); } };

  // queue: true → when k6 is busy, join the queue ({ queued }) instead of being rejected.
  router.post('/api/run', (req, res) => answer(res, () => {
    const job = toJob(req.body || {}, req.user);
    if (!runner.busy && !queue.pending) return { testid: launch(job) };
    if (req.body?.queue !== true) throw Object.assign(new Error(notReady()?.[1] || 'There are still tests in the queue. Add this test to the queue.'), { status: 409 });
    return { queued: enqueue(job) };
  }));
  // Same as Stop: their own, or an admin.
  router.delete('/api/run/queue/:id', (req, res) => answer(res, () => {
    const job = queue.find(req.params.id);
    if (!job) throw Object.assign(new Error('This test is no longer in the queue.'), { status: 404 });
    if (!mayTouch(req.user, job.by)) throw Object.assign(new Error(`Only ${job.by.name} or an admin can cancel it.`), { status: 403 });
    queue.remove((j) => j === job);
    return { ok: true };
  }));

  // ── Runs at a set time: { …same as /api/run, date | days, time }. The list is in /api/run/status ───
  const scheduledRun = (req) => {
    const entry = scheduled.find(req.params.id);
    if (!entry) throw Object.assign(new Error('This scheduled run no longer exists.'), { status: 404 });
    if (!mayTouch(req.user, entry.job.by)) throw Object.assign(new Error(`Only ${entry.job.by.name} or an admin can change it.`), { status: 403 });
    return entry;
  };
  router.post('/api/schedules', (req, res) => answer(res, () => {
    const job = toJob(req.body || {}, req.user);
    readPlan(job);
    return { id: scheduled.add(job, req.body) };
  }));
  router.post('/api/schedules/:id', (req, res) => answer(res, () => { scheduled.pause(scheduledRun(req).id, req.body?.paused === true); return { ok: true }; }));
  router.delete('/api/schedules/:id', (req, res) => answer(res, () => { const { id } = scheduledRun(req); scheduled.remove((s) => s.id === id); return { ok: true }; }));

  // ── Script test: run 1 BP with 1 VU for 1 to 20 iterations, from a chosen data row.
  //    noThink: skip think time · keepGoing: continue when an API fails · delay: seconds between iterations
  //    The framework emits @@REQRES lines (see framework/http/inspect.js) that the
  //    dashboard parses into a list of requests/responses per API.
  router.post('/api/inspect', async (req, res) => {
    const { fn, importPath } = req.body || {};
    const iterations = Math.min(20, Math.max(1, toInt(req.body?.iterations, 1))), row = Math.max(1, toInt(req.body?.row, 1));
    const noThink = req.body?.noThink === true, keepGoing = req.body?.keepGoing === true, delay = Math.min(60, Math.max(0, Number(req.body?.delay) || 0));
    // Validate against the catalog to prevent importing arbitrary files.
    const entry = buildBpCatalog().find((c) => c.fn === fn && c.importPath === importPath);
    if (!entry) return res.status(404).json({ error: 'BP script not found in the catalog.' });
    const problem = notReady();
    if (problem) return res.status(problem[0]).json({ error: problem[1] });

    // Temporary scenario: 1 BP, 1 user, testhit. Deleted when the run finishes.
    const tmpPath = path.join(SCEN_DIR, `${INSPECT_PREFIX}_tmp.js`);
    // sleep() from 'k6' cannot be skipped from outside: the script is copied first, also temporarily,
    // into the same folder so every path inside it stays valid.
    const file = path.join(SCEN_DIR, entry.importPath), copyPath = path.join(path.dirname(file), `${INSPECT_PREFIX}_tmp.js`);
    const cleanup = () => [tmpPath, copyPath].forEach((f) => fs.rmSync(f, { force: true }));
    try {
      const copy = noThink ? swapSleep(fs.readFileSync(file, 'utf8')) : null;
      if (copy) fs.writeFileSync(copyPath, copy);
      fs.writeFileSync(tmpPath, generateScenarioSource(normalizeScenario({
        mode: 'users', bps: [{ name: entry.bp, fn: entry.fn, importPath: copy ? path.posix.join(path.posix.dirname(entry.importPath), `${INSPECT_PREFIX}_tmp.js`) : entry.importPath, value: 1, thinkTime: 0 }],
      })));
    }
    catch (err) { cleanup(); return res.status(500).json({ error: `Could not write the temporary scenario: ${err.message}` }); }

    const testid = `inspect_${cleanBpName(entry.bp)}_${stampWib()}`;
    await runner.start({
      kind: 'inspect', live: false, testid,
      info: { by: byOf(req.user), target: { folder: `${entry.channel}/${entry.bp}`, fn: entry.fn, importPath: entry.importPath, iterations, row } },
      cmd: `k6 run (inspect) ${entry.channel}/${entry.bp} · ${entry.fn}`,
      // --log-format=json → every log line (including @@REQRES) becomes one line of JSON,
      // so parsing on the client is deterministic.
      args: ['run', '-e', 'MODE=testhit', '-e', `ITERATIONS=${iterations}`, '-e', 'INSPECT=1', '-e', `DATA_ROW=${row}`, ...(noThink ? ['-e', 'NO_THINK=1'] : []), ...(keepGoing ? ['-e', 'KEEP_GOING=1'] : []), ...(delay ? ['-e', `ITER_DELAY=${delay}`] : []),
        '--log-format=json', '--tag', `testid=${testid}`, tmpPath],
      onExit: () => { cleanup(); queue.finished('inspect'); },
    });
    res.json({ testid });
  });

  // ── Follow a run over SSE (?kind=run|inspect). Can be joined at any time ─────
  //    status is also used by each tab to report itself (tab, at) & to detect changes.
  //    Request/response content and debug logs may contain passwords: not for Viewers.
  const isViewer = (req) => req.user.role === 'viewer';
  router.get('/api/run/status', (req, res) => {
    if (!req.user.open) presence.seen(req.query.tab, req.user, req.query.at);
    const { inspect, ...run } = runner.status();
    res.json({ ...run, ...(!isViewer(req) && inspect && { inspect }), k6: hasK6(K6_BIN), rev, queue: queue.list(), nextIn: queue.nextIn(), scheduled: scheduled.list(), clock: wallClock(Date.now()), ...(req.user.open ? { online: [] } : { user: req.user, online: presence.list() }) });
  });
  router.get('/api/run/live', (req, res) => {
    const inspect = req.query.kind === 'inspect';
    if (inspect && isViewer(req)) return res.status(403).json({ error: 'Your role is Viewer: request content cannot be opened.' });
    return runner.attach(inspect ? 'inspect' : 'run', res, (event, info) => event !== 'log' || !info.debug || !isViewer(req));
  });

  // ── Stop a run ───────────────────────────────────────────────────────────────
  // Only requests the stop; the run is really finished when the `done` event is sent.
  // Testers can only stop their own; admins can stop any.
  router.post('/api/run/stop', (req, res) => {
    const owner = runner.info?.by;
    if (!mayTouch(req.user, owner)) return res.status(403).json({ error: `This test was started by ${owner.name}. Only its owner or an admin can stop it.` });
    const testid = runner.stop();
    res.json(testid ? { stopped: true, testid } : { stopped: false });
  });

  router.rememberResult = (filePath, data) => {
    const csv = path.basename(filePath);
    if (!isResult(filePath) || csv === writing || !data.buckets.length || readSummary(RESULTS_DIR, csv)) return;
    const { scenario, mode } = describeCsv(csv);   // started from the terminal: the limits as they are now
    const sla = slaMode(mode) && listScenarios().includes(scenario) ? readScenario(scenario).sla : {};
    try { writeSummary(RESULTS_DIR, csv, fromAnalysis(data, sla)); } catch { /* only complements the result list */ }
  };
  router.isResult = isResult;
  router.dropQueue = (userId) => { queue.remove((j) => j.by?.id === userId); scheduled.remove((s) => s.job.by?.id === userId); };   // this person may no longer run tests
  return router;
}
