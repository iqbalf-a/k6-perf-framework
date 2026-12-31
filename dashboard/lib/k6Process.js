// ─────────────────────────────────────────────────────────────────────────────
// Menjalankan proses k6. Satu run pada satu waktu (dipakai bersama oleh Run Test
// dan API Inspector). Run adalah milik SERVER, bukan milik tab browser: menutup
// atau me-refresh tab tidak menghentikan test, dan tab mana pun bisa menyambung
// lewat attach() lalu menerima ulang riwayatnya.
//
// Event SSE: start {testid, cmd, …} · log {text} · history {points} ·
//            stats {point, progress, top} · done {code, stopped, …} · error {message}
// ─────────────────────────────────────────────────────────────────────────────
import { spawn } from 'child_process';
import net from 'net';
import { createLogFilter } from './liveLog.js';
import { addPoint, toPoint } from './liveStats.js';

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

  /* kind: 'run' | 'inspect'. live=true: log disaring + statistik (Run Test);
     live=false: log diteruskan utuh (API Inspector mem-parse isinya). */
  async function start({ kind, live, args, env, testid, cmd, info = {}, doneInfo = {}, onExit = () => {} }) {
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
    const finish = (event, data) => {
      if (run.end) return;
      clearTimeout(killTimer); clearTimeout(pollTimer);
      flush();
      if (filter && run.stats) { // hitungan error terakhir
        run.stats = { ...run.stats, top: filter.top() };
        emit('stats', { ...run.stats, point: null });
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
        run.stats = { progress: filter.progress, top: filter.top() };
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
      const child = spawn(bin, ['--address', `127.0.0.1:${port}`, ...args], { cwd, env: { ...process.env, ...env } });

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
  function attach(kind, res) {
    const run = latest[kind];
    if (!run) return res.status(404).json({ error: 'Tidak ada run.' });
    const client = { res, send: openSse(res) };
    client.send('start', { testid: run.testid, cmd: run.cmd, startedAt: run.startedAt, stopping: run.stopping, ...run.info });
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
    status: () => Object.fromEntries(Object.entries(latest).map(([kind, r]) => [kind, { testid: r.testid, running: !r.end }])),
  };
}
