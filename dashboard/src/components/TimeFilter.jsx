import React from 'react';
import { fmtDuration, parseOffset } from '../lib/format.js';
import { BTN, BTN_OUTLINE, CARD, INPUT, cx } from '../lib/ui.js';
import { Notice } from './common.jsx';

/* Rentang waktu (offset dari awal test) & granularitas grafik. onApply({ start, end, gran }) */
export function TimeFilter({ durationMs, active, granularity, loading, onApply }) {
  const [v, setV] = React.useState({ start: '', end: '', gran: '' });
  const [error, setError] = React.useState('');
  const field = (label, key, props) => (
    <label className="grid gap-1 text-[11.5px] text-muted">{label}
      <input className={cx(INPUT, '!w-[104px] !py-1')} value={v[key]} onChange={(e) => setV({ ...v, [key]: e.target.value })} {...props} />
    </label>
  );
  const submit = (e) => {
    e.preventDefault();
    const start = parseOffset(v.start), end = parseOffset(v.end);
    if (Number.isNaN(start) || Number.isNaN(end)) return setError('Format waktu: jj:mm:dd, mm:dd, atau detik. Contoh 0:01:30.');
    if ((start ?? 0) > durationMs) return setError(`Mulai melebihi durasi test (${fmtDuration(durationMs)}).`);
    if (end != null && end <= (start ?? 0)) return setError('Selesai harus setelah Mulai.');
    setError('');
    return onApply({ start, end, gran: Math.max(0, Math.floor(Number(v.gran) || 0)) });
  };
  const reset = () => { setV({ start: '', end: '', gran: '' }); setError(''); onApply({ start: null, end: null, gran: 0 }); };
  return (
    <form onSubmit={submit} className={cx(CARD, 'py-3 px-5')}>
      <div className="flex items-end gap-3 flex-wrap">
        {field('Mulai', 'start', { placeholder: '0:00:00' })}
        {field('Selesai', 'end', { placeholder: 'jj:mm:dd' })}
        {field('Granularity (s)', 'gran', { type: 'number', min: 1, placeholder: `auto (${granularity})` })}
        <button type="submit" className={BTN} disabled={loading}>{loading ? 'Menghitung…' : 'Terapkan'}</button>
        <button type="button" className={cx(BTN_OUTLINE, 'py-[7px]')} onClick={reset} disabled={loading}>Reset</button>
        <span className="ml-auto text-[12px] text-muted self-center">
          {active && <strong className="text-accent font-medium">Rentang difilter · </strong>}Durasi test {fmtDuration(durationMs)}
        </span>
      </div>
      {error && <Notice className="mt-3">{error}</Notice>}
    </form>
  );
}
