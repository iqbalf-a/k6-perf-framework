import React from 'react';
import { cx, INPUT } from '../lib/ui.js';

/* Dropdown dengan pencarian. options: string[] atau { value, label }[]
   Keyboard: ↑↓ pilih, Enter ambil, Esc tutup. */
export function SearchableSelect({ value, options, onChange, placeholder = 'Pilih…', disabled }) {
  const [open, setOpen] = React.useState(false);
  const [query, setQuery] = React.useState('');
  const [active, setActive] = React.useState(0);
  const listRef = React.useRef(null);
  const id = React.useId();

  const items = options.map((o) => (typeof o === 'object' ? o : { value: o, label: o }));
  const current = items.find((o) => o.value === value);
  const filtered = items.filter((o) => o.label.toLowerCase().includes(query.toLowerCase()));

  const show = () => { if (open || disabled) return; setQuery(''); setActive(Math.max(0, items.findIndex((o) => o.value === value))); setOpen(true); };
  const pick = (o) => { setOpen(false); if (o.value !== value) onChange(o.value); };

  React.useEffect(() => {
    if (open) listRef.current?.children[active]?.scrollIntoView({ block: 'nearest' });
  }, [open, active]);

  const onKeyDown = (e) => {
    if (e.key === 'Escape') { if (open) { e.stopPropagation(); setOpen(false); } return; }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (!open) return show();
      setActive((a) => Math.max(0, Math.min(filtered.length - 1, a + (e.key === 'ArrowDown' ? 1 : -1))));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (!open) show(); else if (filtered[active]) pick(filtered[active]);
    }
  };

  return (
    <div className="relative">
      <input className={cx(INPUT, 'pr-7 cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed')} disabled={disabled}
        role="combobox" aria-expanded={open} aria-controls={id} aria-autocomplete="list"
        aria-activedescendant={open && filtered[active] ? `${id}-${active}` : undefined}
        value={open ? query : (current?.label ?? value ?? '')} placeholder={open && current ? current.label : placeholder}
        onClick={show} onBlur={() => setOpen(false)} onKeyDown={onKeyDown}
        onChange={(e) => { setQuery(e.target.value); setActive(0); setOpen(true); }} />
      <span aria-hidden="true" className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[9px] text-muted pointer-events-none">▼</span>
      {open && (
        // preventDefault: fokus tetap di input, dan klik di dalam <label> tidak membuka ulang daftar.
        <div ref={listRef} id={id} role="listbox" onMouseDown={(e) => e.preventDefault()} onClick={(e) => e.preventDefault()}
          className="absolute z-50 mt-1 min-w-full w-max max-w-[min(420px,80vw)] max-h-[220px] overflow-auto rounded-lg border border-border bg-surface shadow-lg scroll-thin normal-case tracking-normal">
          {filtered.map((o, i) => (
            <div key={o.value} id={`${id}-${i}`} role="option" aria-selected={o.value === value}
              onMouseMove={() => setActive(i)} onClick={() => pick(o)}
              className={cx('py-2 px-3 text-[12.5px] cursor-pointer truncate', i === active && 'bg-accent-soft',
                o.value === value ? 'text-accent font-semibold' : 'text-text font-normal')}>
              {o.label}
            </div>
          ))}
          {filtered.length === 0 && <div className="py-2 px-3 text-[12px] font-normal text-muted">Tidak ditemukan</div>}
        </div>
      )}
    </div>
  );
}
