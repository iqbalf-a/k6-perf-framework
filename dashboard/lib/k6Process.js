// ─────────────────────────────────────────────────────────────────────────────
// Runs the k6 process, one run at a time (shared by the Run module and script
// tests). A run belongs to the SERVER, not to a browser tab: closing or refreshing
// a tab does not stop the test, and any tab can join through attach() and receive
// the history again.
//
// SSE events: start {testid, cmd, …} · log {text} · history {points} ·
//             stats {point, progress, top, tx} · done {code, stopped, …} · error {message}
// ─────────────────────────────────────────────────────────────────────────────
import { spawn } from 'child_process';
import fs from 'fs';
import net from 'net';
import os from 'os';
import path from 'path';
import { createLogFilter } from './liveLog.js';
import { addPoint, fromSummary, toPoint, toTransactions } from './liveStats.js';

const STOP_TIMEOUT_MS = 15 * 1000;
const FLUSH_MS        = 250;          // logs are sent in batches, not per line
const TAIL_LIVE       = 300_000;      // log characters kept for tabs that join later
const TAIL_FULL       = 30_000_000;   // inspector: request/response content, must be complete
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
  let current = null;    // the run in progress
  const latest = {};     // kind → last run (still running or finished)

  // Stop through the k6 REST API so the CSV is flushed and the summary is still printed.
  // child.kill() on Windows = forced termination → only used when k6 does not respond.
  function stop() {
    if (!current) return null;
    if (!current.stopping) {
      current.stopping = true;
      current.requestStop?.();
    }
    return current.testid;
  }

  /* kind: 'run' | 'inspect'. live=true: filtered log + statistics (Run module);
     live=false: the log is passed through untouched (the script test parses it).
     transactions: names of transactions whose figures are shown individually.
     onFinal({ code, stopped, points, tx }): called with the final figures when the run finishes.
     onExit({ code, stopped } | { message }): called after it, also when k6 did not start. */
  async function start({ kind, live, args, env, testid, cmd, info = {}, doneInfo = {}, transactions = [], onExit = () => {}, onFinal = () => {} }) {
    const run = { testid, cmd, info, startedAt: Date.now(), stopping: false, clients: new Set(), tail: '', points: [], stats: null, end: null };
    current = latest[kind] = run; // lock first, before any await
    const emit = (event, data) => run.clients.forEach((c) => c.send(event, data));

    let pending = '', flushTimer = null, pollTimer = null, killTimer = null;
    const filter = live ? createLogFilter() : null;
    const flush = () => {
      clearTimeout(flushTimer); flushTimer = null;
      const skipped = filter?.takeSkipped();
      if (skipped) pending += `… ${skipped} log lines skipped to keep the browser responsive\n`;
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
    // Final figures from k6 itself: polling can miss the last seconds, and a short
    // testhit often finishes before it is polled at all.
    const readSummary = () => {
      let data = null;
      try { data = fromSummary(JSON.parse(fs.readFileSync(summaryFile, 'utf8'))); } catch { return; } // the scenario has its own handleSummary, or k6 failed to start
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
          try { onFinal({ ...data, points: run.points, tx: run.stats.tx || [] }); } catch (err) { console.error('[k6] run summary was not saved:', err.message); }
        }
      }
      if (current === run) current = null;
      onExit(data);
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
      } catch { /* k6 is not ready yet or is finishing: try again later */ }
      // k6 sorts all samples to compute percentiles. The longer it takes to answer,
      // the less often it is polled: polling load stays within ±5%.
      if (!run.end) pollTimer = setTimeout(poll, Math.max(POLL_MS, (Date.now() - t0) * 20));
    };

    try {
      const port = await freePort();
      api = `http://127.0.0.1:${port}`;
      // No shell + arguments as an array → safe from command injection.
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

      // Whole lines, per stream: stdout & stderr do not cut into each other and
      // multi-byte characters do not break at chunk boundaries.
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
      child.on('error', (err) => finish('error', { message: `failed to start k6: ${err.message}` }));
      if (live) pollTimer = setTimeout(poll, 1000);
      if (run.stopping) run.requestStop(); // stop arrived before the process was created
    } catch (err) {
      finish('error', { message: err.message });
    }
  }

  // Attach one tab: send the history, then follow until the run finishes.
  // allow(event, info): filters out what that person may not see.
  function attach(kind, res, allow = () => true) {
    const run = latest[kind];
    if (!run) return res.status(404).json({ error: 'No run.' });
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
