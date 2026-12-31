/* Kelas Tailwind & helper kecil yang dipakai lintas halaman. */
export const cx = (...a) => a.filter(Boolean).join(' ');

export const MAIN      = 'min-w-0 px-6 py-6 max-[900px]:px-3 max-[900px]:py-4';
export const CARD      = 'bg-surface border border-border rounded-xl min-w-0';   // tanpa padding
export const PANEL     = `${CARD} p-6`;
export const PANEL_H2  = 'm-0 mb-4 text-[13px] font-semibold text-head';
export const PANEL_H2R = 'm-0 text-[13px] font-semibold text-head';   // varian judul dalam 1 baris flex (tanpa margin-bawah)
export const INPUT     = 'w-full border border-border rounded-lg bg-input text-text py-2 px-3 font-sans text-[12.5px] normal-case tracking-normal font-normal placeholder:text-faint focus:outline-none focus:border-accent';
export const SELECT    = INPUT;
export const TEXTAREA  = 'w-full resize-y border border-border rounded-lg bg-input text-text py-2 px-3 font-mono text-[12px] leading-[1.6] normal-case tracking-normal font-normal placeholder:text-faint focus:outline-none focus:border-accent';
export const LABEL     = 'grid gap-1.5 content-start text-muted text-[10.5px] font-semibold uppercase tracking-[.08em]';
export const EYEBROW   = 'text-[10.5px] font-semibold uppercase tracking-[.08em] text-muted';
export const CHECKBOX  = 'flex items-center gap-1.5 text-[12px] text-text cursor-pointer';

export const BTN         = 'border-0 bg-accent-strong text-white font-semibold rounded-lg text-[12px] px-3.5 py-[7px] cursor-pointer hover:brightness-110 disabled:opacity-50 disabled:cursor-not-allowed';
export const BTN_DANGER  = 'border-0 bg-danger-strong text-white font-semibold rounded-lg text-[12px] px-3.5 py-[7px] cursor-pointer hover:brightness-110 disabled:opacity-60 disabled:cursor-wait';
export const BTN_OUTLINE = 'bg-transparent border border-border text-text text-[11px] font-medium py-1 px-3 rounded-lg cursor-pointer whitespace-nowrap hover:border-accent hover:text-accent disabled:opacity-50 disabled:cursor-not-allowed transition-colors';
export const BTN_ACCENT  = 'w-fit bg-transparent border border-accent text-accent text-[12px] font-medium py-1.5 px-3.5 rounded-lg cursor-pointer hover:bg-accent-soft disabled:opacity-50 disabled:cursor-not-allowed';
export const BTN_REMOVE  = 'bg-transparent border border-bad/60 text-bad text-[11px] py-1 px-2.5 rounded-lg cursor-pointer hover:bg-bad/10';
export const CODE_BLOCK  = 'm-0 bg-code text-text font-mono text-[11.5px] leading-[1.55] overflow-auto scroll-thin';

export const METHOD_COLOR = { GET: 'text-cyan', POST: 'text-good', PUT: 'text-warn', PATCH: 'text-purple', DELETE: 'text-bad' };

// 7 warna seri (nilainya per tema di index.css, sudah dicek aman buta warna).
// Warna mengikuti ENTITAS, bukan urutan tampil; di luar 7 besar memakai abu-abu.
export const MAX_COLORS = 7;
export const seriesColor = (i) => (i >= 0 && i < MAX_COLORS ? `var(--s${i + 1})` : 'var(--faint)');

// crypto.randomUUID hanya tersedia di secure context (https/localhost).
// Fallback supaya dashboard tetap jalan saat diakses via IP jaringan
// (http://10.x.x.x:3000) — tanpa ini klik Add Step/Tambah BP bikin blank page.
export const uid = () => (window.crypto?.randomUUID
  ? crypto.randomUUID()
  : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`);

// navigator.clipboard juga butuh secure context → fallback execCommand untuk akses via IP.
export async function copyText(text) {
  if (navigator.clipboard && window.isSecureContext) return navigator.clipboard.writeText(text);
  const ta = document.createElement('textarea');
  ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
  document.body.appendChild(ta); ta.select();
  const ok = document.execCommand('copy');
  ta.remove();
  if (!ok) throw new Error('copy gagal');
}
