import React from 'react';
import { loadPlan } from '../../shared/scenario.js';
import { fmtDay, fmtMinutes, fmtPct } from '../lib/format.js';
import { isBusy } from '../lib/k6Stream.js';
import { run } from '../lib/runs.js';
import { useStore } from '../lib/store.js';
import { SideItem } from './common.jsx';

/* Nama scenario yang sedang dijalankan, atau null. */
export const useRunning = () => useStore(run, (s) => (isBusy(s) ? s.info?.scenario : null)) || null;
export const resultId = (r) => r.name.replace(/\.csv$/i, '');
export const describeResult = (r) => (r.scenario ? [r.scenario, r.mode, r.summary?.by?.name].filter(Boolean).join(', ') : r.name);

/* Daftar scenario di kiri. module: 'scenario' | 'run'. */
export function ScenarioItems({ list, module, current, go, dirty = () => false, onRemove }) {
  const running = useRunning();
  return list.map((s) => {
    const plan = loadPlan(s, 'loadtest');
    return (
      <SideItem key={s.name} to={`${module}/${s.name}`} go={go} icon="load" label={s.name} on={s.name === current} dirty={dirty(s.name)}
        sub={s.fresh ? 'Belum disimpan' : s.bps.length === 0 ? 'Ditulis lewat kode' : plan.vus > 0 ? `${plan.vus} VU, ${fmtMinutes(plan.minutes)}` : 'Jumlah VU belum diisi'}
        end={running === s.name && 'berjalan'} endTone="text-good"
        onRemove={onRemove && !s.fresh && running !== s.name ? () => onRemove(s.name) : undefined} />
    );
  });
}

/* Daftar hasil test. sub(r): keterangan pengganti, mis. "Acuan". */
export const ResultItems = ({ list, current, go, sub = () => null }) => list.map((r) => (
  <SideItem key={r.name} to={`analisa/${resultId(r)}`} go={go} icon="chart" label={fmtDay(r.mtime)} on={resultId(r) === current} title={`${r.name}${r.summary?.by ? `, dijalankan ${r.summary.by.name}` : ''}`}
    sub={sub(r) || describeResult(r)} end={r.running ? 'berjalan' : r.summary && fmtPct(r.summary.errorPct)} endTone={r.running ? 'text-good' : r.summary?.errorPct >= 1 && 'text-bad'} />
));
