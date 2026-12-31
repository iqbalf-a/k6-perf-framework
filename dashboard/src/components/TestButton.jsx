import React from 'react';
import { BTN_OUTLINE, cx } from '../lib/ui.js';
import { Icon } from './Icon.jsx';
import { UnitInput } from './common.jsx';

export const MAX_ITER = 20;
const whole = (v, max) => Math.min(max, Math.max(1, Math.floor(Number(v)) || 1));

/* Tombol uji + pengaturannya. plan = { iterations, row }; csv = script memakai data CSV. */
export function TestButton({ plan, setPlan, csv, dirty, disabled, title, onRun }) {
  const [open, setOpen] = React.useState(false);
  const box = React.useRef(null);
  React.useEffect(() => {
    if (!open) return undefined;
    const outside = (e) => { if (!box.current.contains(e.target)) setOpen(false); };
    const esc = (e) => { if (e.key === 'Escape') { setOpen(false); box.current.querySelector('[aria-expanded]').focus(); } };
    document.addEventListener('mousedown', outside); document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', outside); document.removeEventListener('keydown', esc); };
  }, [open]);
  const start = () => { setOpen(false); onRun(); };
  return (
    <div ref={box} className="relative flex">
      <button type="button" className={cx(BTN_OUTLINE, 'rounded-r-none')} onClick={start} disabled={disabled} title={title}>
        <Icon name="play" size={14} />{dirty ? 'Simpan & uji' : 'Uji'} {plan.iterations} iterasi{csv && plan.row > 1 && `, baris ${plan.row}`}
      </button>
      <button type="button" className={cx(BTN_OUTLINE, 'rounded-l-none border-l-0 !px-1.5')} aria-label="Pengaturan uji" title="Jumlah iterasi dan baris data" aria-expanded={open} onClick={() => setOpen(!open)}><Icon name="down" size={14} /></button>
      {open && (
        <form role="dialog" aria-label="Pengaturan uji" onSubmit={(e) => { e.preventDefault(); if (!disabled) start(); }} className="absolute right-0 top-[38px] z-30 grid gap-3 w-[270px] p-3.5 bg-surface text-text border border-border rounded-md shadow-2xl">
          <UnitInput label="Jumlah iterasi" unit={`dari ${MAX_ITER}`} min="1" max={MAX_ITER} step="1" autoFocus defaultValue={plan.iterations} onChange={(e) => setPlan({ ...plan, iterations: whole(e.target.value, MAX_ITER) })} />
          {csv && <UnitInput label="Baris data" unit="di CSV" min="1" step="1" defaultValue={plan.row} onChange={(e) => setPlan({ ...plan, row: whole(e.target.value, 1e7) })} />}
          <p className="m-0 text-[12.5px] text-muted">Dijalankan dengan 1 VU.{csv && ' Semua iterasi memakai baris data yang sama, seperti satu VU saat test.'}</p>
        </form>
      )}
    </div>
  );
}
