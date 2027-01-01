import React from 'react';
import { SLA_KEYS } from '../../../framework/core/loadModel.js';
import { canLimit } from '../../shared/scenario.js';
import { SLA_LABEL } from '../../shared/sla.js';
import { getJson } from '../lib/api.js';
import { folderOf } from '../lib/scenarioForm.js';
import { BTN_ICON, cx, INPUT } from '../lib/ui.js';
import { Icon } from './Icon.jsx';
import { Notice } from './common.jsx';

const Limit = ({ label, max, ...props }) => (
  <input type="number" min="0" max={max} step="any" aria-label={label} className={cx(INPUT, '!h-[30px] !w-[92px] text-right tabular-nums [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none')} {...props} />
);

/* Limits per transaction. sla = { name: { p95: '2000' } } as typed; empty = no limit.
   onChange(next, key): key = the field being typed in, for Undo. */
export function SlaTable({ bps, sla, onChange, active }) {
  const [all, setAll] = React.useState(null);   // transactions of every script
  const [error, setError] = React.useState('');
  React.useEffect(() => {
    if (active) getJson('/api/scripts/transactions').then((d) => { setAll(d.transactions); setError(''); }, (e) => setError(e.message));
  }, [active]);

  // In the order of the BPs in the scenario, then as written in the script.
  const folders = [...new Set(bps.map((b) => folderOf(b.importPath)))];
  const found = new Map(folders.flatMap((f) => (all || []).filter((t) => t.name && f === `${t.channel}/${t.bp}`)).map((t) => [t.name, t.bp]));
  const names = [...found.keys()], gone = Object.keys(sla).filter((n) => !found.has(n)), open = names.filter(canLimit);
  const set = (targets, key, value) => {
    const next = { ...sla };
    for (const name of targets) {
      const { [key]: old, ...rest } = next[name] || {}; // eslint-disable-line no-unused-vars
      next[name] = value === '' ? rest : { ...rest, [key]: value };
      if (!Object.keys(next[name]).length) delete next[name];
    }
    onChange(next, `sla.${targets.length > 1 ? '*' : targets[0]}.${key}`);
  };
  const common = (key) => { const values = new Set(open.map((n) => String(sla[n]?.[key] ?? ''))); return values.size === 1 ? { value: [...values][0] } : { value: '', placeholder: 'mixed' }; };
  const row = (name, missing) => (
    <tr key={name}>
      <th scope="row" className="max-w-[320px] truncate" title={name}>{name}</th>
      <td className={cx('l', missing ? 'text-warn' : 'text-muted')}>{missing ? (all ? 'Not in the scripts of this scenario' : '') : found.get(name)}</td>
      {SLA_KEYS.map((key) => <td key={key}><Limit label={`${SLA_LABEL[key]} ${name}`} max={key === 'failed' ? 100 : undefined} disabled={!canLimit(name)} title={canLimit(name) ? undefined : 'k6 cannot set limits on a name with { } , " \' or \\'} value={sla[name]?.[key] ?? ''} onChange={(e) => set([name], key, e.target.value)} /></td>)}
      <td className="w-12">{sla[name] && <button type="button" className={cx(BTN_ICON, 'hover:!text-bad')} aria-label={`Clear limits of ${name}`} title="Clear these limits" onClick={() => { const { [name]: _, ...rest } = sla; onChange(rest, ''); }}><Icon name="x" /></button>}</td>
    </tr>
  );

  return (
    <div className="h-full overflow-auto scroll-thin">
      {error && <Notice tone="warn" className="m-2">{error}</Notice>}
      <table className="grid-table" aria-label="SLA">
        <thead><tr><th className="l">Transaction</th><th className="l">Script</th>{SLA_KEYS.map((key) => <th key={key}>{SLA_LABEL[key]} ({key === 'failed' ? '%' : 'ms'})</th>)}<th><span className="sr-only">Clear</span></th></tr></thead>
        <tbody>
          {open.length > 1 && (
            <tr className="bg-surface-2"><th scope="row">All transactions</th><td className="l text-muted">Fills every row below</td>
              {SLA_KEYS.map((key) => <td key={key}><Limit label={`${SLA_LABEL[key]} for all transactions`} max={key === 'failed' ? 100 : undefined} {...common(key)} onChange={(e) => set(open, key, e.target.value)} /></td>)}<td />
            </tr>
          )}
          {names.map((name) => row(name, false))}
          {gone.map((name) => row(name, true))}
          {names.length + gone.length === 0 && <tr><td colSpan="8" className="l text-muted">{all || error ? 'The scripts of this scenario have no transactions.' : 'Loading…'}</td></tr>}
        </tbody>
      </table>
    </div>
  );
}
