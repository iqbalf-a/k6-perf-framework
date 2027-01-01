import React from 'react';
import { beyondKeep, KEEP_MAX } from '../../shared/retention.js';
import { getJson, postJson, sendDelete } from '../lib/api.js';
import { fmtBytes, fmtDay, plural } from '../lib/format.js';
import { CHECKBOX } from '../lib/ui.js';
import { FormDialog, Notice, Segmented, SideButton, UnitInput } from './common.jsx';

const sizeOf = (list) => list.reduce((n, r) => n + r.sizeMB * 1048576, 0);

/* Size of the results folder, and how many runs to keep. Admins only. */
export function StorageItem({ list, onDone }) {
  const [keep, setKeep] = React.useState(undefined);     // undefined = not known: no access, or still loading
  const [open, setOpen] = React.useState(false);
  React.useEffect(() => { getJson('/api/settings/results').then((d) => setKeep(d.keep), () => {}); }, []);
  if (keep === undefined) return null;
  return (
    <>
      <SideButton icon="save" label="Storage" title="Size of the results folder, and how many runs to keep" end={`${fmtBytes(sizeOf(list))}${keep ? `, last ${keep}` : ''}`} onClick={() => setOpen(true)} />
      {open && <StorageDialog list={list} keep={keep} onClose={() => setOpen(false)} onSaved={(next, done) => { setKeep(next); setOpen(false); onDone(next, done); }} />}
    </>
  );
}

function StorageDialog({ list, keep, onClose, onSaved }) {
  const [limited, setLimited] = React.useState(keep !== null);
  const [count, setCount] = React.useState(String(keep ?? 30));
  const next = limited ? Number(count) : null, gone = beyondKeep(list, next);
  const save = async () => onSaved(next, await postJson('/api/settings/results', { keep: next }));
  return (
    <FormDialog title="Result storage" submit={gone.length ? `Save and delete ${plural(gone.length, 'CSV')}` : 'Save'} danger={gone.length > 0} width={480} onClose={onClose} onSubmit={save}>
      <p className="m-0">{plural(list.length, 'result CSV')} {list.length === 1 ? 'uses' : 'use'} <strong className="font-semibold text-head">{fmtBytes(sizeOf(list))}</strong> in the results folder.</p>
      <Segmented label="Results to keep" value={limited ? 'last' : 'all'} onChange={(v) => setLimited(v === 'last')} options={[['all', 'Keep everything'], ['last', 'Keep the last runs']]} />
      {limited && (
        <>
          <UnitInput label="Runs to keep of each scenario and mode" unit="runs" min="1" max={KEEP_MAX} step="1" required value={count} onChange={(e) => setCount(e.target.value)} />
          {gone.length > 0
            ? <Notice tone="warn">{plural(gone.length, 'older CSV')} ({fmtBytes(sizeOf(gone))}) will be deleted now, for everyone. This cannot be undone.</Notice>
            : <p className="m-0 text-muted">Nothing to delete right now.</p>}
          <p className="m-0 text-muted">From then on, older CSVs are deleted after every run. Their figures per transaction stay in Trends; their charts and API tables do not.</p>
        </>
      )}
    </FormDialog>
  );
}

/* Delete one result. r = a row of /api/results, kept = its CSV is already gone. */
export function DeleteResult({ result: r, onClose, onDone }) {
  const [figures, setFigures] = React.useState(!r.kept);
  const send = async () => {
    await sendDelete(`/api/results/${encodeURIComponent(r.name)}${figures ? '' : '?figures=0'}`);
    onDone(r, figures);
  };
  return (
    <FormDialog title={r.kept ? 'Remove from Trends?' : 'Delete this result?'} submit={r.kept ? 'Remove' : 'Delete'} danger onClose={onClose} onSubmit={send}>
      <p className="m-0"><strong className="font-semibold text-head">{r.scenario ? `${r.scenario}, ${r.mode}` : r.name}</strong>, {fmtDay(r.mtime)}{r.sizeMB >= 1 && `, ${fmtBytes(r.sizeMB * 1048576)}`}</p>
      {r.kept ? <p className="m-0">The CSV of this result was deleted earlier. Its figures are deleted as well. This cannot be undone.</p> : (
        <>
          <p className="m-0">Its CSV is deleted from the dashboard computer, for everyone. This cannot be undone.</p>
          {r.scenario && <label className={CHECKBOX}><input type="checkbox" className="m-0 w-4 h-4 accent-accent" checked={figures} onChange={(e) => setFigures(e.target.checked)} />Keep its figures in Trends</label>}
        </>
      )}
    </FormDialog>
  );
}
