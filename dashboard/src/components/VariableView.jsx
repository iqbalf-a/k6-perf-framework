import React from 'react';
import { variablesAt } from '../lib/testResults.js';
import { cx } from '../lib/ui.js';

const text = (v) => (typeof v === 'string' ? v : JSON.stringify(v));
const LIVE = Symbol('live');
const short = (call) => `${call.method} ${call.url.replace(/^https?:\/\/[^/]+/, '').split('?')[0]}`;

/* Isi session sesudah request ke-`at`, dan baris data CSV yang dipakai iterasi itu.
   start = { row, data } iterasi itu · onOpen(indeks): buka request yang mengisi nilainya */
export function VariableView({ calls, at, start, onOpen }) {
  const vars = variablesAt(calls, at), data = Object.entries({ ...start?.data, ...Object.fromEntries((start?.live || []).map((n) => [n, LIVE])) });
  const name = (n) => <td className="py-1 pr-4 font-mono text-[12.5px] text-head whitespace-nowrap">{n}</td>;
  const head = 'sticky top-0 bg-surface py-1 pr-4 text-left text-[12.5px] font-normal text-muted';
  return (
    <div className="grid grid-cols-[minmax(0,3fr)_minmax(0,2fr)] h-full min-h-0 divide-x divide-border-soft">
      <div className="px-3.5 pb-2 overflow-auto scroll-thin">
        <table className="w-full border-collapse">
          <thead><tr><th scope="col" className={head}>session</th><th scope="col" className={cx(head, 'w-1/2')}>Nilai sesudah {short(calls[at])}</th><th scope="col" className={head}>Diisi oleh</th></tr></thead>
          <tbody>
            {vars.length === 0 && <tr><td colSpan="3" className="py-1 text-muted">Belum ada yang disimpan sampai request ini.</td></tr>}
            {vars.map((v) => (
              <tr key={v.name} className={cx('align-top border-b border-border-soft last:border-0', v.changed && 'bg-good/10')}>
                {name(v.name)}
                <td className="py-1 pr-4 font-mono text-[12.5px] text-head break-all">{text(v.value) === '' ? <span className="font-sans text-muted">(kosong)</span> : text(v.value)}</td>
                <td className="py-1 text-[12.5px] text-muted">
                  {v.changed ? (v.extracted ? 'Extract request ini' : 'Kode sebelum request ini')
                    : <button type="button" onClick={() => onOpen(v.from)} className="border-0 bg-transparent p-0 text-left text-accent hover:underline">{v.extracted ? '' : 'Kode sebelum '}{short(calls[v.from])}</button>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="px-3.5 pb-2 overflow-auto scroll-thin">
        <table className="w-full border-collapse">
          <thead><tr><th scope="col" className={head}>data</th><th scope="col" className={cx(head, 'w-3/5')}>{start?.row ? `Baris ${start.row} di file CSV` : 'Nilai'}</th></tr></thead>
          <tbody>
            {data.length === 0 && <tr><td colSpan="2" className="py-1 text-muted">Script ini tidak memakai parameter atau data CSV.</td></tr>}
            {data.map(([k, v]) => <tr key={k} className="align-top border-b border-border-soft last:border-0">{name(k)}<td className="py-1 font-mono text-[12.5px] text-head break-all">{v === LIVE ? <span className="font-sans text-muted">berganti setiap dipakai</span> : text(v)}</td></tr>)}
          </tbody>
        </table>
      </div>
    </div>
  );
}
