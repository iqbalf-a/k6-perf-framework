/* The two things k6 can run: a test (Run module) and a script test (Script module).
   The server runs only one at a time. */
import { addPoint } from '../../lib/liveStats.js';
import { getJson, postJson } from './api.js';
import { createK6Stream } from './k6Stream.js';
import { createLog } from './logBuffer.js';
import { offsetOf } from './scheduledRuns.js';
import { session, syncUser } from './session.js';
import { createStore, useStore } from './store.js';
import { uid } from './ui.js';

// k6: is it in the bin folder? (null = not known yet) · path: the open file, for the status bar
// rev: changes whenever anyone changes a file or result · online: people who have the dashboard open
// jobs: { run, inspect } whoever owns them → { testid, running, stopping, by, name }
// scheduled: runs at a set time · offset: minutes the dashboard computer's clock is ahead of this browser
// queue: tests waiting for their turn · nextIn: ms until the first one starts, in the gap between tests
export const system = createStore({ k6: null, path: '', rev: null, online: [], jobs: {}, queue: [], nextIn: null, scheduled: [], offset: 0 });

const mine = (by) => !by || by.id === session.get().user?.id;
/* Testers can only stop their own; the server enforces the same rule. */
export const mayStop = (by) => { const role = session.get().user?.role; return role === 'admin' || (role === 'tester' && mine(by)); };
export const stopAny = () => postJson('/api/run/stop').then(syncRuns, syncRuns);
/* Join the queue, or start right away when k6 turns out to be free. */
export const enqueue = (body) => postJson('/api/run', { ...body, queue: true }).then(syncRuns);
/* Why a test cannot start yet, e.g. "Budi is running scenario_x", or ''. */
export const useBlocker = () => useStore(system, ({ jobs }) => {
  const kind = ['run', 'inspect'].find((k) => jobs[k]?.running);
  if (!kind) return '';
  const { by, name } = jobs[kind];
  return `${!by ? 'Someone is' : mine(by) ? 'You are' : `${by.name} is`} ${kind === 'run' ? 'running' : 'testing'} ${name}`;
});

// ── Test ─────────────────────────────────────────────────────────────────────
const NO_RUN = { info: null, points: [], progress: null, top: [], tx: [], error: '', csvPath: null, crossed: false };
export const runLog = createLog();
export const run = createK6Stream('run', NO_RUN, {
  start(info) {
    runLog.clear();
    run.set({ ...NO_RUN, info: info && { ...info, clock: Date.now() - info.now } }); // clock: difference between the browser & server clocks
    if (info) runLog.append(`$ ${info.cmd}\n\n`);
  },
  log: runLog.append,
  history: (points) => run.set({ points }),
  stats: ({ point, progress, top, tx }) => run.set((s) => ({ progress, top, tx: tx || s.tx, points: point ? addPoint(s.points, point) : s.points })),
  done(d, status) {
    runLog.append(status === 'stopped' ? '\n[stopped] the test was stopped on request\n' : `\n[finished] exit code ${d.code}${d.code === 99 ? ', a limit was crossed' : ''}\n`);
    run.set({ csvPath: d.csvPath, crossed: d.code === 99 });
    setTimeout(syncRuns);   // k6 is free: the queue moves
  },
  error(error) { run.set({ error }); setTimeout(syncRuns); },
});

// ── Script test ──────────────────────────────────────────────────────────────
// calls: requests sent · iters: start of each iteration { iter, row, data }
// trx: completed transactions { iter, name, ok, duration, init }
const NO_TEST = { target: null, calls: [], iters: [], trx: [], error: '', startedAt: 0 };
const PREFIX = { calls: '@@REQRES ', iters: '@@ITER ', trx: '@@TRX ' };
export const inspectLog = createLog();
export const inspect = createK6Stream('inspect', NO_TEST, {
  start(info) {
    inspectLog.clear();
    inspect.set((s) => ({ ...NO_TEST, target: info?.target || s.target, startedAt: info?.startedAt || Date.now() }));
    if (info) setTimeout(syncRuns);   // the top bar changes right away, also when it finishes
  },
  // The server sends whole lines. k6 uses --log-format=json: a @@REQRES line = one request
  // with its response, @@ITER = start of an iteration, the rest is regular log.
  log(text) {
    const found = { calls: [], iters: [], trx: [] };
    for (const line of text.split('\n')) {
      if (!line.trim()) continue;
      let entry = null;
      try { entry = JSON.parse(line); } catch { /* not JSON: show as is */ }
      if (typeof entry?.msg !== 'string') { inspectLog.append(`${line}\n`); continue; }
      const kind = Object.keys(PREFIX).find((k) => entry.msg.startsWith(PREFIX[k]));
      if (kind) {
        try { found[kind].push(JSON.parse(entry.msg.slice(PREFIX[kind].length))); continue; } catch { /* fall through to the log */ }
      }
      if (entry.level === 'error') inspect.set((s) => ({ error: s.error || entry.msg.split('\n')[0] })); // the first error = the cause
      inspectLog.append(`${entry.level ? `[${entry.level}] ` : ''}${entry.msg}\n`);
    }
    if (Object.values(found).some((l) => l.length)) inspect.set((s) => Object.fromEntries(Object.entries(found).map(([k, l]) => [k, l.length ? [...s[k], ...l] : s[k]])));
  },
  done(d, status) { const s = inspect.get(); if (s.target) remember(s, status); setTimeout(syncRuns); },
  error(message) { inspectLog.append(`[error] ${message}\n`); inspect.set((s) => ({ error: s.error || message })); setTimeout(syncRuns); },
});

/* Last test result of each script ('channel/bp'). Requests & responses only last while this tab
   is open; the summary is stored in the browser so it is still visible tomorrow. */
export const tests = createStore({});
inspect.subscribe(() => {
  const s = inspect.get();
  if (s.target && s.startedAt) tests.set({ [s.target.folder]: s });
});
const KEY = 'test:';
function remember({ target, calls, startedAt, error }, status) {
  if (lastTest(target.folder)?.at === startedAt) return; // page reloaded: the same test is replayed
  const last = calls.at(-1);
  const summary = { at: startedAt, total: calls.length, failed: calls.filter((c) => !c.ok).length, ms: Date.now() - startedAt, ok: status === 'done' && !error && Boolean(last) };
  try { localStorage.setItem(KEY + target.folder, JSON.stringify(summary)); } catch { /* storage is full / blocked */ }
}
/* → { at, total, failed, ms, ok } or null */
export function lastTest(folder) {
  try { return JSON.parse(localStorage.getItem(KEY + folder)); } catch { return null; }
}

/* Polled every few seconds, and reports which screen is open at the same time. */
const TAB = uid();
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
export const syncRuns = () => getJson(`/api/run/status?tab=${TAB}&at=${window.location.pathname.slice(1)}`).then((all) => {
  const { user, k6, rev, online, queue, nextIn, scheduled, clock, ...jobs } = all, now = system.get(), offset = offsetOf(clock);
  syncUser(user);
  if (now.k6 !== k6 || now.rev !== rev || !same(now.online, online) || !same(now.jobs, jobs) || !same(now.queue, queue) || now.nextIn !== nextIn || now.offset !== offset || !same(now.scheduled, scheduled)) {
    system.set({ k6, rev, nextIn, offset, scheduled: same(now.scheduled, scheduled) ? now.scheduled : scheduled, queue: same(now.queue, queue) ? now.queue : queue, online: same(now.online, online) ? now.online : online, jobs: same(now.jobs, jobs) ? now.jobs : jobs });
  }
  run.sync(all);
  if (mine(all.inspect?.by)) inspect.sync(all);   // other people's request content is not downloaded
}).catch(() => {});
