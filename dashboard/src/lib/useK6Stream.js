import React from 'react';
import { getJson, postJson } from './api.js';

/* Satu run k6 — dipakai Run Test & API Inspector. Run hidup di server: hook ini
   hanya "menonton" lewat SSE, dan otomatis tersambung lagi setelah refresh.
   status: idle | running | stopping | done | stopped | error                */
export const RUN_STATUS = {
  idle:     { label: 'Siap',          color: 'text-muted'  },
  running:  { label: 'Berjalan…',     color: 'text-accent' },
  stopping: { label: 'Menghentikan…', color: 'text-warn'   },
  done:     { label: 'Selesai',       color: 'text-good'   },
  stopped:  { label: 'Dihentikan',    color: 'text-warn'   },
  error:    { label: 'Error',         color: 'text-bad'    },
};

const RETRY_MS = 2000;
const MAX_RETRY = 15;

/* kind: 'run' | 'inspect'. onStart selalu diikuti riwayat dari awal, jadi
   pemakai harus mengosongkan tampilannya di situ. */
export function useK6Stream(kind, { active, onStart, onLog, onStats, onHistory, onDone, onError }) {
  const [status, setStatus] = React.useState('idle');
  const esRef = React.useRef(null);
  const retry = React.useRef(null);
  const cb = React.useRef({});
  cb.current = { onStart, onLog, onStats, onHistory, onDone, onError };

  const busy = status === 'running' || status === 'stopping';

  const attach = React.useCallback(() => {
    esRef.current?.close();
    clearTimeout(retry.current);
    setStatus('running');
    const es = new EventSource(`/api/run/live?kind=${kind}`);
    esRef.current = es;
    const on = (event, fn) => es.addEventListener(event, (e) => fn(JSON.parse(e.data)));
    const end = (next) => { es.close(); esRef.current = null; clearTimeout(retry.current); setStatus(next); };

    on('start', (d) => { if (d.stopping) setStatus('stopping'); cb.current.onStart?.(d); });
    on('log', (d) => cb.current.onLog?.(d.text));
    on('stats', (d) => cb.current.onStats?.(d));
    on('history', (d) => cb.current.onHistory?.(d.points));
    on('done', (d) => {
      const next = d.stopped ? 'stopped' : d.code === 0 ? 'done' : 'error';
      end(next);
      cb.current.onDone?.(d, next);
    });
    // Koneksi putus ≠ test berhenti: tanya server dulu, lalu sambung lagi.
    const giveUp = (message) => { end('error'); cb.current.onError?.(message); };
    const reconnect = (left = MAX_RETRY) => {
      retry.current = setTimeout(async () => {
        const all = await getJson('/api/run/status').catch(() => null);
        if (esRef.current !== es) return; // halaman ditutup / sudah pindah run
        if (all?.[kind]) attach();
        else if (all) giveUp('Server dashboard dimulai ulang, jadi test ini ikut berhenti. CSV-nya mungkin tidak lengkap.');
        else if (left > 0) reconnect(left - 1);
        else giveUp('Koneksi ke server dashboard terputus. Bila server masih hidup, test tetap berjalan: muat ulang halaman ini untuk menyambung lagi.');
      }, RETRY_MS);
    };
    // Event 'error' dipakai dua pihak: server (punya data) dan browser (koneksi putus).
    es.addEventListener('error', (e) => {
      if (e.data) { giveUp(JSON.parse(e.data).message); return; }
      es.close();
      reconnect();
    });
  }, [kind]);

  React.useEffect(() => () => { esRef.current?.close(); esRef.current = null; clearTimeout(retry.current); }, []);

  // Halaman dibuka: sambungkan ke run yang ada, termasuk yang dimulai dari tab lain.
  const seen = React.useRef(null);
  const sync = React.useCallback(() => getJson('/api/run/status').then((all) => {
    const run = all[kind];
    if (run && !esRef.current && run.testid !== seen.current) { seen.current = run.testid; attach(); }
  }).catch(() => {}), [kind, attach]);
  React.useEffect(() => { if (active && !busy) sync(); }, [active, busy, sync]);

  const start = async (url, body) => {
    if (busy) return;
    setStatus('running');
    try {
      const { testid } = await postJson(url, body);
      seen.current = testid;
      attach();
    } catch (err) {
      setStatus('error');
      cb.current.onError?.(err.message);
    }
  };

  // Stream dibiarkan terbuka: ringkasan k6 & event `done` masih menyusul.
  const stop = () => {
    setStatus('stopping');
    postJson('/api/run/stop').catch((err) => cb.current.onError?.(err.message));
  };

  return { status, busy, start, stop };
}
