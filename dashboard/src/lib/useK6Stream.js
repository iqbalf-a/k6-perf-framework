import React from 'react';
import { postJson } from './api.js';

/* Satu run k6 via SSE — dipakai Run Test & API Inspector.
   status: idle | running | stopping | done | stopped | error                */
export const RUN_STATUS = {
  idle:     { label: 'Siap',          color: 'text-muted'  },
  running:  { label: 'Berjalan…',     color: 'text-accent' },
  stopping: { label: 'Menghentikan…', color: 'text-warn'   },
  done:     { label: 'Selesai',       color: 'text-good'   },
  stopped:  { label: 'Dihentikan',    color: 'text-warn'   },
  error:    { label: 'Error',         color: 'text-bad'    },
};

export function useK6Stream({ onStart, onLog, onDone, onError }) {
  const [status, setStatus] = React.useState('idle');
  const esRef = React.useRef(null);
  const cb = React.useRef({});
  cb.current = { onStart, onLog, onDone, onError };

  const busy = status === 'running' || status === 'stopping';

  React.useEffect(() => () => esRef.current?.close(), []);

  // Menutup tab menghentikan test di server → minta konfirmasi dulu.
  React.useEffect(() => {
    if (!busy) return undefined;
    const warn = (e) => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [busy]);

  const start = (url) => {
    if (busy) return;
    setStatus('running');
    let started = false;
    const es = new EventSource(url);
    esRef.current = es;
    const end = (next) => { es.close(); esRef.current = null; setStatus(next); };
    es.addEventListener('start', (e) => { started = true; cb.current.onStart?.(JSON.parse(e.data)); });
    es.addEventListener('log', (e) => cb.current.onLog?.(JSON.parse(e.data).text));
    es.addEventListener('done', (e) => {
      const d = JSON.parse(e.data);
      const next = d.stopped ? 'stopped' : d.code === 0 ? 'done' : 'error';
      end(next);
      cb.current.onDone?.(d, next);
    });
    // Event 'error' dipakai dua pihak: server (punya data) dan browser (koneksi putus).
    es.addEventListener('error', (e) => {
      const message = e.data ? JSON.parse(e.data).message
        : started ? 'Koneksi ke server terputus. Test ikut dihentikan oleh server.'
          : 'Server dashboard tidak bisa dihubungi.';
      end('error');
      cb.current.onError?.(message);
    });
  };

  // Stream dibiarkan terbuka: ringkasan k6 & event `done` masih menyusul.
  const stop = () => {
    setStatus('stopping');
    postJson('/api/run/stop').catch((err) => cb.current.onError?.(err.message));
  };

  return { status, busy, start, stop };
}

/* Log panjang: tulis ke ref, render paling cepat tiap 150 ms, dan simpan hanya
   bagian akhir — load test berjam-jam tidak boleh membuat browser macet. */
const MAX_LOG = 300_000;
export function useLogBuffer() {
  const [text, setText] = React.useState('');
  const buf = React.useRef('');
  const timer = React.useRef(null);
  React.useEffect(() => () => clearTimeout(timer.current), []);

  const append = React.useCallback((s) => {
    buf.current += s;
    if (buf.current.length > MAX_LOG * 1.2) {
      const cut = buf.current.slice(-MAX_LOG);
      buf.current = `… (log awal dipotong)\n${cut.slice(cut.indexOf('\n') + 1)}`;
    }
    timer.current ??= setTimeout(() => { timer.current = null; setText(buf.current); }, 150);
  }, []);
  const clear = React.useCallback(() => { buf.current = ''; setText(''); }, []);
  return [text, append, clear];
}
