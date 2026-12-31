export const fmtTime = (ts) => new Date(ts).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', second: '2-digit' });

// ms → "1j 02m 03s" / "2m 03s" / "3s"
export function fmtDuration(ms) {
  if (!ms) return '-';
  const sec = Math.round(ms / 1000);
  const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = String(sec % 60).padStart(2, '0');
  if (h) return `${h}j ${String(m).padStart(2, '0')}m ${s}s`;
  return m ? `${m}m ${s}s` : `${sec}s`;
}

// ms → "0:05:30" (offset dari awal test, format yang sama dengan Time Filter)
export function fmtOffset(ms) {
  const sec = Math.max(0, Math.round(ms / 1000));
  const p = (n) => String(n).padStart(2, '0');
  return `${Math.floor(sec / 3600)}:${p(Math.floor((sec % 3600) / 60))}:${p(sec % 60)}`;
}

// "90" | "1:30" | "0:01:30" → ms; '' → null; tidak valid → NaN
export function parseOffset(str) {
  if (!str?.trim()) return null;
  const parts = str.trim().split(':').map((p) => (/^\d+$/.test(p) ? Number(p) : NaN));
  if (parts.length > 3) return NaN;
  return parts.reduce((acc, p) => acc * 60 + p, 0) * 1000;
}

// byte → "1.8 GB" / "640 MB"
export const fmtBytes = (n) => (n >= 1024 ** 3 ? `${(n / 1024 ** 3).toFixed(1)} GB` : n >= 1024 ** 2 ? `${Math.round(n / 1024 ** 2)} MB` : `${Math.ceil(n / 1024)} KB`);
// detik → "3 hari 4 jam" / "2 jam 5 menit" / "5 menit"
export const fmtSpan = (sec) => {
  const d = Math.floor(sec / 86400), h = Math.floor((sec % 86400) / 3600), m = Math.floor((sec % 3600) / 60);
  return d ? `${d} hari ${h} jam` : h ? `${h} jam ${m} menit` : m ? `${m} menit` : 'kurang dari semenit';
};

// Titik = desimal di seluruh UI, sama dengan output k6 (jangan campur 1.604 dan 0.500).
export const fmtN   = (v) => (v == null || Number.isNaN(Number(v)) ? '-' : Number(v).toLocaleString('en-US'));
export const fmt2   = (v) => Number(v || 0).toFixed(2);

// detik → "12:24" / "1:02:03"
export function fmtClock(sec) {
  const s = Math.max(0, Math.floor(sec)), p = (n) => String(n).padStart(2, '0');
  return s >= 3600 ? `${Math.floor(s / 3600)}:${p(Math.floor((s % 3600) / 60))}:${p(s % 60)}` : `${Math.floor(s / 60)}:${p(s % 60)}`;
}
// menit → "20 menit" / "1.5 jam"
export const fmtMinutes = (m) => (m >= 120 ? `${+(m / 60).toFixed(1)} jam` : m >= 1 || m === 0 ? `${+m.toFixed(1)} menit` : `${Math.round(m * 60)} detik`);
// ms sebagai "458 ms" atau "1.24 s"
export const fmtMs = (ms) => (ms == null ? '-' : ms >= 10_000 ? `${(ms / 1000).toFixed(1)} s` : ms >= 100 ? `${Math.round(ms).toLocaleString('en-US')} ms` : `${+ms.toFixed(1)} ms`);
export const fmtDay = (at) => new Date(at).toLocaleString('id-ID', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).replace(',', '');
export const fmtPct = (v) => (v == null ? '-' : v > 0 && v < 0.05 ? '<0.1%' : `${v.toFixed(v < 1 && v > 0 ? 2 : 1)}%`);
