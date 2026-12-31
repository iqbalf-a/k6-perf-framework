// ─────────────────────────────────────────────────────────────────────────────
// Menjalankan proses k6. Satu run pada satu waktu (dipakai bersama oleh modul Run
// dan Uji 1 iterasi). Run adalah milik SERVER, bukan milik tab browser: menutup
// atau me-refresh tab tidak menghentikan test, dan tab mana pun bisa menyambung
// lewat attach() lalu menerima ulang riwayatnya.
//
// Event SSE: start {testid, cmd, …} · log {text} · history {points} ·
//            stats {point, progress, top, tx} · done {code, stopped, …} · error {message}
// ─────────────────────────────────────────────────────────────────────────────
import { spawn } from 'child_process';
import fs from 'fs';
import net from 'net';
import os from 'os';
import path from 'path';
import { createLogFilter } from './liveLog.js';
import { addPoint, fromSummary, toPoint, toTransactions } from './liveStats.js';

const STOP_TIMEOUT_MS = 15 * 1000;
const FLUSH_MS        = 250;          // log dikirim berkelompok, bukan per baris
const TAIL_LIVE       = 300_000;      // karakter log yang disimpan untuk tab yang baru menyambung
const TAIL_FULL       = 30_000_000;   // inspector: isi request/response, harus utuh
const POLL_MS         = 2000;

const freePort = () => new Promise((resolve, reject) => {
  const srv = net.createServer();
  srv.once('error', reject);
  srv.listen(0, '127.0.0.1', () => { const { port } = srv.address(); srv.close(() => resolve(port)); });
});

function openSse(res) {
  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
  });
  return (event, data) => { if (!res.writableEnded && !res.destroyed) res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`); };
}

export function createK6Runner({ bin, cwd }) {
  let current = null;    // run yang sedang berjalan
  const latest = {};     // kind → run terakhir (masih berjalan atau sudah selesai)

  // Hentikan lewat REST API k6 supaya CSV ter-flush dan ringkasan tetap keluar.
  // child.kill() di Windows = terminate paksa → dipakai hanya bila k6 tidak merespons.
  function stop() {
    if (!current) return null;
    if (!current.stopping) {
      current.stopping = true;
      current.requestStop?.();
    }
    return current.testid;
  }

  /* kind: 'run' | 'inspect'. live=true: log disaring + statistik (modul Run);
     live=false: log diteruskan utuh (uji 1 iterasi mem-parse isinya).
     transactions: nama transaksi yang angkanya ditampilkan sendiri-sendiri.
     onFinal({ code, stopped, points, tx }): dipanggil saat run selesai dengan angka akhir. */
  async function start({ kind, live, args, env, testid, cmd, info = {}, doneInfo = {}, transactions = [], onExit = () => {}, onFinal = () => {} }) {
    const run = { testid, cmd, info, startedAt: Date.now(), stopping: false, clients: new Set(), tail: '', points: [], stats: null, end: null };
    current = latest[kind] = run; // kunci dulu, sebelum await apa pun
    const emit = (event, data) => run.clients.forEach((c) => c.send(event, data));

    let pending = '', flushTimer = null, pollTimer = null, killTimer = null;
    const filter = live ? createLogFilter() : null;
    const flush = () => {
      clearTimeout(flushTimer); flushTimer = null;
      const skipped = filter?.takeSkipped();
      if (skipped) pending += `… ${skipped} baris log dilewati supaya browser tetap ringan\n`;
      if (!pending) return;
      run.tail += pending;
      const max = live ? TAIL_LIVE : TAIL_FULL;
      if (run.tail.length > max * 1.2) run.tail = run.tail.slice(run.tail.indexOf('\n', run.tail.length - max) + 1);
      emit('log', { text: pending });
      pending = '';
    };
    const addLine = (line, isStderr) => {
      const text = filter ? filter.push(line, isStderr) : line;
      if (text !== null) pending += `${text}\n`;
      flushTimer ??= setTimeout(flush, FLUSH_MS);
    };
    const summaryFile = live ? path.join(os.tmpdir(), `k6_${testid}.json`) : null;
    // Angka akhir dari k6 sendiri: polling bisa melewatkan detik-detik terakhir, dan
    // testhit yang singkat sering selesai sebelum sempat ditanya sama sekali.
    const readSummary = () => {
      let data = null;
      try { data = fromSummary(JSON.parse(fs.readFileSync(summaryFile, 'utf8'))); } catch { return; } // scenario punya handleSummary sendiri, atau k6 gagal mulai
      finally { fs.rm(summaryFile, { force: true }, () => {}); }
      const prev = run.points.at(-1);
      const last = toPoint(data, (Date.now() - run.startedAt) / 1000, prev);
      if (prev) Object.assign(last, { vus: prev.vus }, last.t - prev.t < 1 && { rps: prev.rps, tps: prev.tps, eps: prev.eps });
      run.points = addPoint(run.points, last);
      run.stats = { ...run.stats, tx: toTransactions(data, transactions) };
      return last;
    };
    const finish = (event, data) => {
      if (run.end) return;
      clearTimeout(killTimer); clearTimeout(pollTimer);
      flush();
      if (filter) {
        const point = readSummary() ?? null;
        if (run.points.length) {
          run.stats = { ...run.stats, progress: filter.progress, top: filter.top() };
          emit('stats', { ...run.stats, point });
          try { onFinal({ ...data, points: run.points, tx: run.stats.tx || [] }); } catch (err) { console.error('[k6] ringkasan run tidak tersimpan:', err.message); }
        }
      }
      if (current === run) current = null;
      onExit();
      run.end = [event, data];
      emit(event, data);
      run.clients.forEach((c) => c.res.end());
      run.clients.clear();
    };

    let api;
    const poll = async () => {
      const t0 = Date.now();
      try {
        const { data } = await (await fetch(`${api}/v1/metrics`, { signal: AbortSignal.timeout(10_000) })).json();
        if (run.end) return;
        const point = toPoint(data, (t0 - run.startedAt) / 1000, run.points.at(-1));
        run.points = addPoint(run.points, point);
        run.stats = { progress: filter.progress, top: filter.top(), tx: toTransactions(data, transactions) };
        emit('stats', { ...run.stats, point });
      } catch { /* k6 belum siap atau sedang selesai: coba lagi nanti */ }
      // k6 mengurutkan semua sampel untuk menghitung percentile. Makin lama ia
      // menjawab, makin jarang ditanya: beban polling maksimal ±5%.
      if (!run.end) pollTimer = setTimeout(poll, Math.max(POLL_MS, (Date.now() - t0) * 20));
    };

    try {
      const port = await freePort();
      api = `http://127.0.0.1:${port}`;
      // Tanpa shell + argumen berbentuk array → aman dari injeksi perintah.
      const [command, ...rest] = args;
      const child = spawn(bin, ['--address', `127.0.0.1:${port}`, command, ...(live ? ['--summary-export', summaryFile] : []), ...rest], {
        cwd, env: { ...process.env, ...env, ...(transactions.length && { K6PERF_TRX: JSON.stringify(transactions) }) },
      });

      run.requestStop = () => {
        killTimer = setTimeout(() => child.kill(), STOP_TIMEOUT_MS);
        fetch(`${api}/v1/status`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ data: { type: 'status', id: 'default', attributes: { stopped: true } } }),
        }).then((r) => { if (!r.ok) child.kill(); }).catch(() => child.kill());
      };

      // Per baris utuh, per stream: stdout & stderr tidak saling memotong dan
      // karakter multi-byte tidak pecah di batas chunk.
      const streams = [child.stdout, child.stderr].map((stream, i) => {
        let buf = '';
        stream.setEncoding('utf8');
        stream.on('data', (d) => {
          const lines = (buf + d).split('\n');
          buf = lines.pop();
          for (const line of lines) addLine(line.replace(/\r$/, ''), i === 1);
        });
        return () => { if (buf) addLine(buf, i === 1); buf = ''; };
      });

      child.on('close', (code) => {
        streams.forEach((rest) => rest());
        finish('done', { code, stopped: run.stopping, ...doneInfo });
      });
      child.on('error', (err) => finish('error', { message: `k6 gagal dijalankan: ${err.message}` }));
      if (live) pollTimer = setTimeout(poll, 1000);
      if (run.stopping) run.requestStop(); // stop datang sebelum proses sempat dibuat
    } catch (err) {
      finish('error', { message: err.message });
    }
  }

  // Sambungkan satu tab: kirim riwayat, lalu ikuti sampai run selesai.
  // allow(event, info): saring yang tidak boleh dilihat orang itu.
  function attach(kind, res, allow = () => true) {
    const run = latest[kind];
    if (!run) return res.status(404).json({ error: 'Tidak ada run.' });
    const push = openSse(res);
    const client = { res, send: (event, data) => { if (allow(event, run.info)) push(event, data); } };
    client.send('start', { testid: run.testid, cmd: run.cmd, startedAt: run.startedAt, now: Date.now(), stopping: run.stopping, ...run.info });
    if (run.tail) client.send('log', { text: run.tail });
    if (run.points.length) {
      client.send('history', { points: run.points });
      client.send('stats', { ...run.stats, point: null });
    }
    if (run.end) { client.send(...run.end); return res.end(); }
    run.clients.add(client);
    res.on('close', () => run.clients.delete(client));
  }

  return {
    start, stop, attach,
    get busy() { return current !== null; },
    get info() { return current && current.info; },
    status: () => Object.fromEntries(Object.entries(latest).map(([kind, r]) => [kind, { testid: r.testid, running: !r.end, stopping: r.stopping && !r.end, by: r.info.by, name: r.info.scenario ?? r.info.target?.folder }])),
  };
}
