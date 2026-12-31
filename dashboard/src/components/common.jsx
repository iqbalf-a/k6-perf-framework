import React from 'react';
import { cx, EYEBROW } from '../lib/ui.js';

export function PageHeader({ title, eyebrow, description }) {
  return (
    <header className="max-w-[920px] mb-6">
      <span className={EYEBROW}>{eyebrow}</span>
      <h1 className="mt-1.5 mb-2 text-[22px] font-bold tracking-[-.02em] text-head">{title}</h1>
      <p className="m-0 max-w-[700px] text-muted text-[13px] leading-[1.7]">{description}</p>
    </header>
  );
}

/* Bagian yang bisa dilipat. */
export function Section({ title, children, defaultOpen = true, badge = null }) {
  const [open, setOpen] = React.useState(defaultOpen);
  return (
    <section className="min-w-0">
      <button type="button" aria-expanded={open} onClick={() => setOpen((o) => !o)}
        className="w-full flex items-center gap-2.5 bg-transparent border-0 cursor-pointer py-2.5 text-left rounded-lg group">
        <Caret open={open} />
        <span className="text-[12px] text-muted group-hover:text-head uppercase tracking-[.06em] font-semibold whitespace-nowrap">{title}</span>
        {badge != null && <span className="text-[10.5px] bg-border text-text py-px px-1.5 rounded-full tabular-nums">{badge}</span>}
        <span className="flex-1 h-px bg-border" />
      </button>
      {open && <div className="grid grid-cols-[minmax(0,1fr)] gap-4 pt-1 pb-3">{children}</div>}
    </section>
  );
}

export const Caret = ({ open }) => (
  <span aria-hidden="true" className={cx('text-[10px] text-muted transition-transform', open && 'rotate-90')}>▶</span>
);

/* Pilihan tunggal berbentuk tombol berjajar. options: [value, label, title?][] */
export function Segmented({ value, options, onChange, label }) {
  return (
    <div role="group" aria-label={label} className="inline-flex w-fit rounded-lg border border-border p-0.5 bg-input">
      {options.map(([val, text, title]) => (
        <button key={val} type="button" title={title} aria-pressed={value === val} onClick={() => value !== val && onChange(val)}
          className={cx('border-0 rounded-md text-[11.5px] font-medium py-1 px-3 cursor-pointer transition-colors',
            value === val ? 'bg-accent-strong text-white' : 'bg-transparent text-muted hover:text-head')}>
          {text}
        </button>
      ))}
    </div>
  );
}

const NOTICE = {
  good: 'border-good/40 bg-good/10 text-good',
  warn: 'border-warn/40 bg-warn/10 text-warn',
  bad:  'border-bad/40 bg-bad/10 text-bad',
};
export function Notice({ tone = 'bad', children, className }) {
  return (
    <div role={tone === 'bad' ? 'alert' : 'status'}
      className={cx('border rounded-lg py-2 px-3 text-[12px] leading-relaxed break-words', NOTICE[tone], className)}>
      {children}
    </div>
  );
}

/* Dialog native: fokus terkunci di dalam & Esc menutup, tanpa kode tambahan. */
export function Modal({ onClose, label, className, children }) {
  const ref = React.useRef(null);
  React.useEffect(() => {
    const el = ref.current;
    if (!el.open) el.showModal();
    return () => el.close();
  }, []);
  return (
    <dialog ref={ref} aria-label={label}
      onCancel={(e) => { e.preventDefault(); onClose(); }}
      onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}
      className={cx('p-0 bg-surface text-text border border-border rounded-xl shadow-2xl backdrop:bg-black/60', className)}>
      {children}
    </dialog>
  );
}
