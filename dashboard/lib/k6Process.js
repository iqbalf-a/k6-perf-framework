// ─────────────────────────────────────────────────────────────────────────────
// Menjalankan proses k6 dan men-stream log-nya via SSE. Satu run pada satu waktu
// (dipakai bersama oleh Run Test dan API Inspector).
//
// Event SSE: start {testid, cmd} · log {text} · done {code, stopped, ...} · error {message}
// ─────────────────────────────────────────────────────────────────────────────
import { spawn } from 'child_process';
import net from 'net';

const STOP_TIMEOUT_MS = 15 * 1000;

export function openSse(res) {
  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
  });
  return (event, data) => { if (!res.writableEnded && !res.destroyed) res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`); };
}

// Tolak run dengan alasan yang bisa dibaca UI. EventSource tidak bisa membaca
// body respons 4xx, jadi untuk SSE alasannya dikirim sebagai event error.
export function rejectRun(req, res, status, message) {
  if (!String(req.headers.accept || '').includes('text/event-stream')) {
    return res.status(status).json({ error: message });
  }
  openSse(res)('error', { message });
  res.end();
}

const freePort = () => new Promise((resolve, reject) => {
  const srv = net.createServer();
  srv.once('error', reject);
  srv.listen(0, '127.0.0.1', () => { const { port } = srv.address(); srv.close(() => resolve(port)); });
});

export function createK6Runner({ bin, cwd }) {
  let current = null; // { testid, child, port, stopping }

  // Hentikan lewat REST API k6 supaya CSV ter-flush dan ringkasan tetap keluar.
  // child.kill() di Windows = terminate paksa → dipakai hanya bila k6 tidak merespons.
  function stop() {
    if (!current) return null;
    const run = current;
    if (!run.stopping) {
      run.stopping = true;
      run.requestStop?.();
    }
    return run.testid;
  }

  async function start(req, res, { args, env, testid, cmd, doneInfo = {}, onExit = () => {} }) {
    const run = { testid, stopping: false };
    current = run; // kunci dulu, sebelum await apa pun
    let finished = false;
    const send = openSse(res);
    const finish = (event, data) => {
      if (finished) return;
      finished = true;
      if (current === run) current = null;
      clearTimeout(run.killTimer);
      onExit();
      send(event, data);
      res.end();
    };

    // Tab ditutup / koneksi putus → jangan biarkan beban jalan tanpa pengawasan.
    res.on('close', () => { if (!finished && current === run) stop(); });

    try {
      const port = await freePort();
      // Tanpa shell + argumen berbentuk array → aman dari injeksi perintah.
      const child = spawn(bin, ['--address', `127.0.0.1:${port}`, ...args], { cwd, env: { ...process.env, ...env } });

      run.requestStop = () => {
        run.killTimer = setTimeout(() => child.kill(), STOP_TIMEOUT_MS);
        fetch(`http://127.0.0.1:${port}/v1/status`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ data: { type: 'status', id: 'default', attributes: { stopped: true } } }),
        }).then((r) => { if (!r.ok) child.kill(); }).catch(() => child.kill());
      };

      send('start', { testid, cmd });
      // Kirim per baris utuh, per stream: stdout & stderr tidak saling memotong
      // dan karakter multi-byte tidak pecah di batas chunk.
      const streams = [child.stdout, child.stderr].map((stream) => {
        let buf = '';
        stream.setEncoding('utf8');
        stream.on('data', (d) => {
          buf += d;
          const end = buf.lastIndexOf('\n') + 1;
          if (end > 0) { send('log', { text: buf.slice(0, end) }); buf = buf.slice(end); }
        });
        return () => { if (buf) send('log', { text: `${buf}\n` }); buf = ''; };
      });

      child.on('close', (code) => {
        streams.forEach((flush) => flush());
        finish('done', { code, stopped: run.stopping, ...doneInfo });
      });
      child.on('error', (err) => finish('error', { message: `k6 gagal dijalankan: ${err.message}` }));
      if (run.stopping) run.requestStop(); // stop datang sebelum proses sempat dibuat
    } catch (err) {
      finish('error', { message: err.message });
    }
  }

  return { start, stop, get busy() { return current !== null; } };
}
