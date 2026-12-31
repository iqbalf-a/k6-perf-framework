import { getJson, postJson } from './api.js';
import { createStore } from './store.js';

/* Satu run k6. Run hidup di server: ini hanya "menonton" lewat SSE, dan otomatis
   tersambung lagi setelah refresh atau koneksi putus.
   status: idle | running | stopping | done | stopped | error                */
export const RUN_STATUS = {
  idle:     { label: 'Siap',         color: 'text-muted' },
  running:  { label: 'Berjalan',     color: 'text-good'  },
  stopping: { label: 'Menghentikan', color: 'text-warn'  },
  done:     { label: 'Selesai',      color: 'text-good'  },
  stopped:  { label: 'Dihentikan',   color: 'text-warn'  },
  error:    { label: 'Error',        color: 'text-bad'   },
};
export const isBusy = (s) => s.status === 'running' || s.status === 'stopping';

const RETRY_MS = 2000;
const MAX_RETRY = 15;

/* kind: 'run' | 'inspect'. initial = isi store selain status. on = { start, log, stats,
   history, done, error }. on.start selalu diikuti riwayat dari awal, jadi harus
   mengosongkan tampilannya di situ. */
export function createK6Stream(kind, initial, on) {
  const store = createStore({ status: 'idle', ...initial });
  let es = null, retry = null, seen = null;
  const setStatus = (status) => store.set({ status });

  function attach() {
    es?.close();
    clearTimeout(retry);
    setStatus('running');
    const mine = es = new EventSource(`/api/run/live?kind=${kind}`);
    const listen = (event, fn) => mine.addEventListener(event, (e) => fn(JSON.parse(e.data)));
    const end = (next) => { mine.close(); es = null; clearTimeout(retry); setStatus(next); };

    listen('start', (d) => { on.start?.(d); if (d.stopping) setStatus('stopping'); });
    listen('log', (d) => on.log?.(d.text));
    listen('stats', (d) => on.stats?.(d));
    listen('history', (d) => on.history?.(d.points));
    listen('done', (d) => {
      const next = d.stopped ? 'stopped' : d.code === 0 ? 'done' : 'error';
      on.done?.(d, next);
      end(next);
    });
    // Koneksi putus ≠ test berhenti: tanya server dulu, lalu sambung lagi.
    const giveUp = (message) => { end('error'); on.error?.(message); };
    const reconnect = (left = MAX_RETRY) => {
      retry = setTimeout(async () => {
        const all = await getJson('/api/run/status').catch(() => null);
        if (es !== mine) return; // sudah pindah run
        if (all?.[kind]) attach();
        else if (all) giveUp('Server dashboard dimulai ulang, jadi test ini ikut berhenti. CSV-nya mungkin tidak lengkap.');
        else if (left > 0) reconnect(left - 1);
        else { seen = null; giveUp('Koneksi ke server dashboard terputus. Bila server masih hidup, test tetap berjalan: tampilan ini menyambung lagi sendiri begitu server menjawab.'); }
      }, RETRY_MS);
    };
    // Event 'error' dipakai dua pihak: server (punya data) dan browser (koneksi putus).
    mine.addEventListener('error', (e) => {
      if (e.data) { giveUp(JSON.parse(e.data).message); return; }
      mine.close();
      reconnect();
    });
  }

  return {
    ...store,
    // Sambungkan ke run yang ada di server, termasuk yang dimulai dari tab lain.
    sync(all) {
      const run = all[kind];
      if (run && !es && !isBusy(store.get()) && run.testid !== seen) { seen = run.testid; attach(); }
    },
    async start(url, body) {
      if (isBusy(store.get())) return;
      store.set({ ...initial, status: 'running' });
      on.start?.(null);
      try {
        const { testid } = await postJson(url, body);
        seen = testid;
        attach();
      } catch (err) {
        setStatus('error');
        on.error?.(err.message);
      }
    },
    // Stream dibiarkan terbuka: ringkasan k6 & event `done` masih menyusul.
    stop() {
      setStatus('stopping');
      postJson('/api/run/stop').catch((err) => { if (es) setStatus('running'); on.error?.(err.message); });
    },
  };
}
