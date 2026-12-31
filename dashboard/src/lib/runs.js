/* Dua hal yang bisa dijalankan k6: test (modul Run) dan uji 1 iterasi (modul Script).
   Server hanya menjalankan satu pada satu waktu. */
import { addPoint } from '../../lib/liveStats.js';
import { getJson } from './api.js';
import { createK6Stream } from './k6Stream.js';
import { createLog } from './logBuffer.js';
import { createStore } from './store.js';

// k6: ada di folder bin? (null = belum diketahui) · path: file yang sedang dibuka, untuk baris status
export const system = createStore({ k6: null, path: '' });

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
  },
  error: (error) => run.set({ error }),
});

// ── Uji 1 iterasi ────────────────────────────────────────────────────────────
const NO_TEST = { target: null, calls: [], error: '', startedAt: 0 };
const PREFIX = '@@REQRES ';
export const inspectLog = createLog();
export const inspect = createK6Stream('inspect', NO_TEST, {
  start(info) {
    inspectLog.clear();
    inspect.set((s) => ({ ...NO_TEST, target: info?.target || s.target, startedAt: info?.startedAt || Date.now() }));
  },
  // Server mengirim baris utuh. k6 memakai --log-format=json: baris @@REQRES = satu
  // request beserta respons-nya, sisanya log biasa.
  log(text) {
    const found = [];
    for (const line of text.split('\n')) {
      if (!line.trim()) continue;
      let entry = null;
      try { entry = JSON.parse(line); } catch { /* bukan JSON: tampilkan apa adanya */ }
      if (typeof entry?.msg !== 'string') { inspectLog.append(`${line}\n`); continue; }
      if (entry.msg.startsWith(PREFIX)) {
        try { found.push(JSON.parse(entry.msg.slice(PREFIX.length))); continue; } catch { /* jatuh ke log */ }
      }
      if (entry.level === 'error') inspect.set((s) => ({ error: s.error || entry.msg.split('\n')[0] })); // error pertama = penyebab
      inspectLog.append(`${entry.level ? `[${entry.level}] ` : ''}${entry.msg}\n`);
    }
    if (found.length) inspect.set((s) => ({ calls: [...s.calls, ...found] }));
  },
  done(d, status) { const s = inspect.get(); if (s.target) remember(s, status); },
  error(message) { inspectLog.append(`[error] ${message}\n`); inspect.set((s) => ({ error: s.error || message })); },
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

export const syncRuns = () => getJson('/api/run/status').then((all) => {
  if (system.get().k6 !== all.k6) system.set({ k6: all.k6 });
  run.sync(all);
  inspect.sync(all);
}).catch(() => {});
