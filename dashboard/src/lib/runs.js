/* Dua hal yang bisa dijalankan k6: test (modul Run) dan uji script (modul Script).
   Server hanya menjalankan satu pada satu waktu. */
import { addPoint } from '../../lib/liveStats.js';
import { getJson, postJson } from './api.js';
import { createK6Stream } from './k6Stream.js';
import { createLog } from './logBuffer.js';
import { session, syncUser } from './session.js';
import { createStore, useStore } from './store.js';
import { uid } from './ui.js';

// k6: ada di folder bin? (null = belum diketahui) · path: file yang sedang dibuka, untuk baris status
// rev: berubah tiap ada file atau hasil yang berubah, oleh siapa pun · online: orang yang membuka dashboard
// jobs: { run, inspect } milik siapa pun → { testid, running, stopping, by, name }
// queue: test yang menunggu giliran · nextIn: ms sampai yang pertama mulai, di masa jeda antar test
export const system = createStore({ k6: null, path: '', rev: null, online: [], jobs: {}, queue: [], nextIn: null });

const mine = (by) => !by || by.id === session.get().user?.id;
/* Penguji hanya menghentikan miliknya; aturan yang sama ditegakkan server. */
export const mayStop = (by) => { const role = session.get().user?.role; return role === 'admin' || (role === 'penguji' && mine(by)); };
export const stopAny = () => postJson('/api/run/stop').then(syncRuns, syncRuns);
/* Masuk antrean, atau langsung mulai bila k6 ternyata sudah bebas. */
export const enqueue = (body) => postJson('/api/run', { ...body, queue: true }).then(syncRuns);
/* Kenapa test belum bisa dimulai, mis. "Budi sedang menjalankan scenario_x", atau ''. */
export const useBlocker = () => useStore(system, ({ jobs }) => {
  const kind = ['run', 'inspect'].find((k) => jobs[k]?.running);
  if (!kind) return '';
  const { by, name } = jobs[kind];
  return `${by ? (mine(by) ? 'Kamu' : by.name) : 'Seseorang'} sedang ${kind === 'run' ? 'menjalankan' : 'menguji'} ${name}`;
});

// ── Test ─────────────────────────────────────────────────────────────────────
const NO_RUN = { info: null, points: [], progress: null, top: [], tx: [], error: '', csvPath: null };
export const runLog = createLog();
export const run = createK6Stream('run', NO_RUN, {
  start(info) {
    runLog.clear();
    run.set({ ...NO_RUN, info: info && { ...info, clock: Date.now() - info.now } }); // clock: selisih jam browser & server
    if (info) runLog.append(`$ ${info.cmd}\n\n`);
  },
  log: runLog.append,
  history: (points) => run.set({ points }),
  stats: ({ point, progress, top, tx }) => run.set((s) => ({ progress, top, tx: tx || s.tx, points: point ? addPoint(s.points, point) : s.points })),
  done(d, status) {
    runLog.append(status === 'stopped' ? '\n[dihentikan] test berhenti atas permintaan\n' : `\n[selesai] exit code ${d.code}\n`);
    run.set({ csvPath: d.csvPath });
    setTimeout(syncRuns);   // k6 bebas: antrean bergerak
  },
  error(error) { run.set({ error }); setTimeout(syncRuns); },
});

// ── Uji script ───────────────────────────────────────────────────────────────
// calls: request yang terkirim · iters: awal tiap iterasi { iter, row, data }
// trx: transaksi yang selesai { iter, name, ok, duration, init }
const NO_TEST = { target: null, calls: [], iters: [], trx: [], error: '', startedAt: 0 };
const PREFIX = { calls: '@@REQRES ', iters: '@@ITER ', trx: '@@TRX ' };
export const inspectLog = createLog();
export const inspect = createK6Stream('inspect', NO_TEST, {
  start(info) {
    inspectLog.clear();
    inspect.set((s) => ({ ...NO_TEST, target: info?.target || s.target, startedAt: info?.startedAt || Date.now() }));
    if (info) setTimeout(syncRuns);   // baris atas langsung ikut berubah, juga saat selesai
  },
  // Server mengirim baris utuh. k6 memakai --log-format=json: baris @@REQRES = satu
  // request beserta respons-nya, @@ITER = awal satu iterasi, sisanya log biasa.
  log(text) {
    const found = { calls: [], iters: [], trx: [] };
    for (const line of text.split('\n')) {
      if (!line.trim()) continue;
      let entry = null;
      try { entry = JSON.parse(line); } catch { /* bukan JSON: tampilkan apa adanya */ }
      if (typeof entry?.msg !== 'string') { inspectLog.append(`${line}\n`); continue; }
      const kind = Object.keys(PREFIX).find((k) => entry.msg.startsWith(PREFIX[k]));
      if (kind) {
        try { found[kind].push(JSON.parse(entry.msg.slice(PREFIX[kind].length))); continue; } catch { /* jatuh ke log */ }
      }
      if (entry.level === 'error') inspect.set((s) => ({ error: s.error || entry.msg.split('\n')[0] })); // error pertama = penyebab
      inspectLog.append(`${entry.level ? `[${entry.level}] ` : ''}${entry.msg}\n`);
    }
    if (Object.values(found).some((l) => l.length)) inspect.set((s) => Object.fromEntries(Object.entries(found).map(([k, l]) => [k, l.length ? [...s[k], ...l] : s[k]])));
  },
  done(d, status) { const s = inspect.get(); if (s.target) remember(s, status); setTimeout(syncRuns); },
  error(message) { inspectLog.append(`[error] ${message}\n`); inspect.set((s) => ({ error: s.error || message })); setTimeout(syncRuns); },
});

/* Hasil uji terakhir tiap script ('channel/bp'). Request & respons-nya hanya selama tab
   ini terbuka; ringkasannya disimpan di browser supaya masih terlihat besok. */
export const tests = createStore({});
inspect.subscribe(() => {
  const s = inspect.get();
  if (s.target && s.startedAt) tests.set({ [s.target.folder]: s });
});
const KEY = 'uji:';
function remember({ target, calls, startedAt, error }, status) {
  if (lastTest(target.folder)?.at === startedAt) return; // halaman dimuat ulang: uji yang sama diputar lagi
  const last = calls.at(-1);
  const summary = { at: startedAt, total: calls.length, failed: calls.filter((c) => !c.ok).length, ms: Date.now() - startedAt, ok: status === 'done' && !error && Boolean(last) };
  try { localStorage.setItem(KEY + target.folder, JSON.stringify(summary)); } catch { /* penyimpanan penuh / diblokir */ }
}
/* → { at, total, failed, ms, ok } atau null */
export function lastTest(folder) {
  try { return JSON.parse(localStorage.getItem(KEY + folder)); } catch { return null; }
}

/* Ditanya tiap beberapa detik, sekaligus melaporkan layar mana yang sedang dibuka. */
const TAB = uid();
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
export const syncRuns = () => getJson(`/api/run/status?tab=${TAB}&at=${window.location.pathname.slice(1)}`).then((all) => {
  const { user, k6, rev, online, queue, nextIn, ...jobs } = all, now = system.get();
  syncUser(user);
  if (now.k6 !== k6 || now.rev !== rev || !same(now.online, online) || !same(now.jobs, jobs) || !same(now.queue, queue) || now.nextIn !== nextIn) {
    system.set({ k6, rev, nextIn, queue: same(now.queue, queue) ? now.queue : queue, online: same(now.online, online) ? now.online : online, jobs: same(now.jobs, jobs) ? now.jobs : jobs });
  }
  run.sync(all);
  if (mine(all.inspect?.by)) inspect.sync(all);   // isi request orang lain tidak ikut diunduh
}).catch(() => {});
