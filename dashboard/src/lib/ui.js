/* Tailwind classes & small helpers shared across screens. */
export const cx = (...a) => a.filter(Boolean).join(' ');

const BOX = 'w-full border border-border rounded bg-surface text-head font-normal placeholder:text-muted focus:outline-none focus:border-accent focus:ring-1 focus:ring-accent disabled:bg-surface-2 disabled:text-muted';
export const INPUT     = `${BOX} h-[34px] px-2.5`;
export const SELECT    = INPUT;
export const TEXTAREA  = `${BOX} resize-y py-2 px-2.5 font-mono text-[12.5px] leading-[1.6]`;
export const LABEL     = 'grid gap-1 content-start text-muted text-[12.5px]';
export const EYEBROW   = 'text-[12.5px] text-muted';
export const CHECKBOX  = 'flex items-center gap-2 text-text cursor-pointer';
export const PANEL_H2  = 'm-0 text-[14px] font-semibold text-head whitespace-nowrap';

const BTN_BASE = 'inline-flex items-center justify-center gap-[7px] h-8 px-3 rounded border font-medium whitespace-nowrap no-underline';
// One BTN per screen: the main action. BTN_OUTLINE: other actions. BTN_QUIET: going elsewhere, copying, importing.
export const BTN         = `${BTN_BASE} border-accent bg-accent text-on-accent !font-semibold enabled:hover:brightness-110 disabled:border-border disabled:bg-transparent disabled:text-muted disabled:opacity-70`;
export const BTN_OUTLINE = `${BTN_BASE} border-border bg-surface text-head enabled:hover:bg-surface-2 disabled:opacity-50`;
export const BTN_QUIET   = `${BTN_BASE} !px-2 border-transparent bg-transparent text-text hover:bg-surface hover:text-head disabled:opacity-50`;
export const BTN_GHOST   = 'inline-flex items-center gap-1.5 h-7 px-2 rounded border-0 bg-transparent text-text whitespace-nowrap enabled:hover:bg-surface-2 disabled:opacity-50';
export const BTN_ICON    = 'grid place-items-center w-7 h-7 shrink-0 rounded border-0 bg-transparent text-muted enabled:hover:bg-surface-2 enabled:hover:text-head disabled:opacity-40';
export const LINK        = 'border-0 bg-transparent p-0 text-accent no-underline hover:underline';
export const CODE_BLOCK  = 'm-0 bg-surface text-text font-mono text-[12.5px] leading-[1.6] overflow-auto scroll-thin';

export const METHOD_COLOR = { GET: 'text-cyan', POST: 'text-good', PUT: 'text-warn', PATCH: 'text-purple', DELETE: 'text-bad' };

// 7 series colors (values per theme in index.css, checked for color blindness).
// Color follows the ENTITY, not the display order; anything beyond the top 7 is gray.
export const MAX_COLORS = 7;
export const seriesColor = (i) => (i >= 0 && i < MAX_COLORS ? `var(--s${i + 1})` : 'var(--muted)');

// crypto.randomUUID only exists in a secure context (https/localhost).
// The fallback keeps the dashboard working when opened by network IP
// (http://10.x.x.x:3000); without it the Add BP button leads to a blank page.
export const uid = () => (globalThis.crypto?.randomUUID
  ? crypto.randomUUID()
  : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`);

export function download(parts, type, filename) {
  const url = URL.createObjectURL(new Blob(parts, { type: `${type};charset=utf-8` }));
  Object.assign(document.createElement('a'), { href: url, download: filename }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// navigator.clipboard also needs a secure context → execCommand fallback for access by IP.
export async function copyText(text) {
  if (navigator.clipboard && window.isSecureContext) return navigator.clipboard.writeText(text);
  const ta = document.createElement('textarea');
  ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
  document.body.appendChild(ta); ta.select();
  const ok = document.execCommand('copy');
  ta.remove();
  if (!ok) throw new Error('copy failed');
}
