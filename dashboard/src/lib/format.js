export const fmtTime = (ts) => new Date(ts).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', second: '2-digit' });

// ms → "1h 02m 03s" / "2m 03s" / "3s"
export function fmtDuration(ms) {
  if (!ms) return '-';
  const sec = Math.round(ms / 1000);
  const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = String(sec % 60).padStart(2, '0');
  if (h) return `${h}h ${String(m).padStart(2, '0')}m ${s}s`;
  return m ? `${m}m ${s}s` : `${sec}s`;
}

// ms → "0:05:30" (offset from the test start, same format as the Time Filter)
export function fmtOffset(ms) {
  const sec = Math.max(0, Math.round(ms / 1000));
  const p = (n) => String(n).padStart(2, '0');
  return `${Math.floor(sec / 3600)}:${p(Math.floor((sec % 3600) / 60))}:${p(sec % 60)}`;
}

// Time axis of a chart: hours only when the test lasts that long ("5:30", "1:05:30")
export const fmtAxis = (ms, span) => (span < 3_600_000 ? fmtOffset(ms).replace(/^0:0?/, '') : fmtOffset(ms));

// "90" | "1:30" | "0:01:30" → ms; '' → null; invalid → NaN
export function parseOffset(str) {
  if (!str?.trim()) return null;
  const parts = str.trim().split(':').map((p) => (/^\d+$/.test(p) ? Number(p) : NaN));
  if (parts.length > 3) return NaN;
  return parts.reduce((acc, p) => acc * 60 + p, 0) * 1000;
}

// byte → "1.8 GB" / "640 MB"
export const fmtBytes = (n) => (n >= 1024 ** 3 ? `${(n / 1024 ** 3).toFixed(1)} GB` : n >= 1024 ** 2 ? `${Math.round(n / 1024 ** 2)} MB` : `${Math.ceil(n / 1024)} KB`);
// seconds → "3 d 4 h" / "2 h 5 min" / "5 min"
export const fmtSpan = (sec) => {
  const d = Math.floor(sec / 86400), h = Math.floor((sec % 86400) / 3600), m = Math.floor((sec % 3600) / 60);
  return d ? `${d} d ${h} h` : h ? `${h} h ${m} min` : m ? `${m} min` : 'less than a minute';
};

// Dot = decimal across the UI, same as k6 output.
export const fmtN   = (v) => (v == null || Number.isNaN(Number(v)) ? '-' : Number(v).toLocaleString('en-US'));
// (1, 'request') → "1 request"; (1200, 'request') → "1,200 requests"
export const plural = (n, word) => `${fmtN(n)} ${word}${Number(n) === 1 ? '' : 's'}`;
export const fmt2   = (v) => Number(v || 0).toFixed(2);
// iterations per second → "5 iterations/s" / "12 iterations/min", whichever reads better
export const fmtRate = (v) => (v >= 1 ? `${+v.toFixed(2)} ${v.toFixed(2) === '1.00' ? 'iteration' : 'iterations'}/s` : `${+(v * 60).toFixed(1)} iterations/min`);

// seconds → "12:24" / "1:02:03"
export function fmtClock(sec) {
  const s = Math.max(0, Math.floor(sec)), p = (n) => String(n).padStart(2, '0');
  return s >= 3600 ? `${Math.floor(s / 3600)}:${p(Math.floor((s % 3600) / 60))}:${p(s % 60)}` : `${Math.floor(s / 60)}:${p(s % 60)}`;
}
// minutes → "20 min" / "1.5 h"
export const fmtMinutes = (m) => (m >= 120 ? `${+(m / 60).toFixed(1)} h` : m >= 1 || m === 0 ? `${+m.toFixed(1)} min` : `${Math.round(m * 60)} s`);
// Value of an SLA limit or its result: key 'failed' = percent, the rest = ms
export const fmtLimit = (key, v) => (v == null ? '-' : key === 'failed' ? fmtPct(v) : fmtMs(v));
// ms as "458 ms" or "1.24 s"
export const fmtMs = (ms) => (ms == null ? '-' : ms >= 10_000 ? `${(ms / 1000).toFixed(1)} s` : ms >= 100 ? `${Math.round(ms).toLocaleString('en-US')} ms` : `${+ms.toFixed(1)} ms`);
export const fmtDay = (at) => new Date(at).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).replace(',', '');
export const fmtPct = (v) => (v == null ? '-' : v > 0 && v < 0.05 ? '<0.1%' : `${v.toFixed(v < 1 && v > 0 ? 2 : 1)}%`);
