import React from 'react';
import { BTN_OUTLINE, CHECKBOX, cx } from '../lib/ui.js';
import { Icon } from './Icon.jsx';
import { UnitInput } from './common.jsx';

export const MAX_ITER = 20;
export const PLAN = { iterations: 1, row: 1, noThink: false, keepGoing: false, delay: 0 };
const whole = (v, max) => Math.min(max, Math.max(1, Math.floor(Number(v)) || 1));

const OPTIONS = [
  ['noThink', 'Lewati jeda', 'think() dan sleep() tidak ditunggu'],
  ['keepGoing', 'Lanjut walau gagal', 'Request gagal tidak menghentikan iterasi'],
];

/* Tombol uji + pengaturannya. rule = aturan baris CSV-nya. plan = { iterations, row, noThink, keepGoing, delay }; csv = script memakai data CSV. */
export function TestButton({ plan, setPlan, csv: used, rule, dirty, disabled, title, onRun }) {
  const [open, setOpen] = React.useState(false);
  const csv = used && rule.next !== 'random', each = rule?.update === 'iteration';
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
      <button type="button" className={cx(BTN_OUTLINE, 'rounded-l-none border-l-0 !px-1.5')} aria-label="Pengaturan uji" title="Iterasi, baris data, jeda, dan error" aria-expanded={open} onClick={() => setOpen(!open)}><Icon name="down" size={14} /></button>
      {open && (
        <form role="dialog" aria-label="Pengaturan uji" onSubmit={(e) => { e.preventDefault(); if (!disabled) start(); }} className="absolute right-0 top-[38px] z-30 grid gap-3 w-[270px] p-3.5 bg-surface text-text border border-border rounded-md shadow-2xl">
          <UnitInput label="Jumlah iterasi" unit={`dari ${MAX_ITER}`} min="1" max={MAX_ITER} step="1" autoFocus defaultValue={plan.iterations} onChange={(e) => setPlan({ ...plan, iterations: whole(e.target.value, MAX_ITER) })} />
          {csv && <UnitInput label="Baris data" unit="di CSV" min="1" step="1" defaultValue={plan.row} onChange={(e) => setPlan({ ...plan, row: whole(e.target.value, 1e7) })} />}
          <UnitInput label="Jeda antar iterasi" unit="detik" min="0" max="60" defaultValue={plan.delay || ''} placeholder="0" onChange={(e) => setPlan({ ...plan, delay: Math.min(60, Math.max(0, Number(e.target.value) || 0)) })} />
          {OPTIONS.map(([key, label, hint]) => (
            <label key={key} className={cx(CHECKBOX, '!items-start')}>
              <input type="checkbox" className="m-0 mt-0.5 w-4 h-4 accent-accent" checked={plan[key]} onChange={(e) => setPlan({ ...plan, [key]: e.target.checked })} />
              <span><span className="block text-head">{label}</span><span className="block text-[12.5px] text-muted">{hint}</span></span>
            </label>
          ))}
          <p className="m-0 text-[12.5px] text-muted">Dijalankan dengan 1 VU.{csv && (each ? ' Tiap iterasi maju satu baris, mulai dari baris di atas.' : ' Semua iterasi memakai baris data yang sama, seperti satu VU saat test.')}{used && !csv && ' Baris datanya dipilih acak.'}</p>
        </form>
      )}
    </div>
  );
}
