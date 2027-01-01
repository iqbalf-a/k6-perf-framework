import React from 'react';
import { createStore, useStore } from '../lib/store.js';
import { cx } from '../lib/ui.js';

/* Size of a panel resized by the user, stored in this browser. null = default size. */
const KEY = 'panel-sizes';
const read = () => { try { const v = JSON.parse(localStorage.getItem(KEY)); return v && typeof v === 'object' ? v : {}; } catch { return {}; } };
const sizes = createStore(read());
export const useSize = (id) => useStore(sizes, (s) => s[id] ?? null);
export function setSize(id, px) {
  sizes.set({ [id]: px === null ? undefined : Math.round(px) });
  try { localStorage.setItem(KEY, JSON.stringify(sizes.get())); } catch { /* browser storage is full or disabled */ }
}

/* A draggable line at the edge of a panel. Its parent must be `relative` and the same size as the panel.
   room: space that must remain next to it · edge: side the line is on. Arrow keys move 16px, double-click restores the default size. */
export function Splitter({ id, edge, label, min = 160, max = 900, room = 460 }) {
  const ref = React.useRef(null);
  const [held, setHeld] = React.useState(null);     // { from: mouse position, size }
  const row = edge === 'top', sign = edge === 'right' ? 1 : -1;
  const size = useSize(id);
  const now = () => { const r = ref.current.parentElement.getBoundingClientRect(); return row ? r.height : r.width; };
  const limit = (px) => Math.max(min, Math.min(max, row ? window.innerHeight * 0.62 : ref.current.parentElement.parentElement.clientWidth - room, px));
  const at = (e) => (row ? e.clientY : e.clientX);
  const onKeyDown = (e) => {
    const step = { [row ? 'ArrowDown' : 'ArrowRight']: 16, [row ? 'ArrowUp' : 'ArrowLeft']: -16 }[e.key];
    if (step) { e.preventDefault(); setSize(id, limit(now() + step * sign)); } else if (e.key === 'Home') { e.preventDefault(); setSize(id, null); }
  };
  return (
    <div ref={ref} role="separator" tabIndex={0} aria-label={label} aria-orientation={row ? 'horizontal' : 'vertical'} aria-valuemin={min} aria-valuemax={max} aria-valuenow={size ?? undefined} title={`${label}. Double-click to restore the original size.`}
      onPointerDown={(e) => { e.preventDefault(); e.currentTarget.setPointerCapture(e.pointerId); setHeld({ from: at(e), size: now() }); }}
      onPointerMove={(e) => held && setSize(id, limit(held.size + (at(e) - held.from) * sign))}
      onPointerUp={() => setHeld(null)} onPointerCancel={() => setHeld(null)} onDoubleClick={() => setSize(id, null)} onKeyDown={onKeyDown}
      className={cx('absolute z-20 touch-none select-none transition-colors delay-75 hover:bg-accent focus-visible:bg-accent focus-visible:outline-none',
        row ? 'inset-x-0 -top-[3px] h-[5px] cursor-row-resize' : cx('inset-y-0 w-[5px] cursor-col-resize', edge === 'right' ? '-right-[3px]' : '-left-[3px]'), held && 'bg-accent')} />
  );
}

/* Side panel whose width can be dragged from its left edge. */
export const Resizable = ({ id, label, min, room, children }) => <div className="relative grid min-w-0 min-h-0"><Splitter id={id} edge="left" label={label} min={min} room={room} />{children}</div>;
