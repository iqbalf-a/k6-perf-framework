import React from 'react';
import { loadPlan } from '../../shared/scenario.js';
import { fmtDay, fmtMinutes, fmtPct, plural } from '../lib/format.js';
import { isBusy } from '../lib/k6Stream.js';
import { run } from '../lib/runs.js';
import { useStore } from '../lib/store.js';
import { SideItem } from './common.jsx';

/* Name of the scenario being run, or null. */
export const useRunning = () => useStore(run, (s) => (isBusy(s) ? s.info?.scenario : null)) || null;
export const resultId = (r) => r.name.replace(/\.csv$/i, '');
export const describeResult = (r) => (r.scenario ? [r.scenario, r.mode, r.summary?.by?.name].filter(Boolean).join(', ') : r.name);

/* Scenario list on the left. module: 'scenario' | 'run'. */
export function ScenarioItems({ list, module, current, go, dirty = () => false, onRemove }) {
  const running = useRunning();
  return list.map((s) => {
    const plan = loadPlan(s, 'loadtest');
    return (
      <SideItem key={s.name} to={`${module}/${s.name}`} go={go} icon="load" label={s.name} on={s.name === current} dirty={dirty(s.name)}
        sub={s.fresh ? 'Not saved' : s.bps.length === 0 ? 'Written in code' : plan.vus > 0 ? `${plural(plan.vus, 'VU')}, ${fmtMinutes(plan.minutes)}` : 'Number of VUs not set'}
        end={running === s.name && 'running'} endTone="text-good"
        onRemove={onRemove && !s.fresh && running !== s.name ? () => onRemove(s.name) : undefined} />
    );
  });
}

/* Test result list. sub(r): replacement caption, e.g. "Baseline". */
export const ResultItems = ({ list, current, go, sub = () => null }) => list.map((r) => (
  <SideItem key={r.name} to={`analysis/${resultId(r)}`} go={go} icon="chart" label={fmtDay(r.mtime)} on={resultId(r) === current} title={`${r.name}${r.summary?.by ? `, run by ${r.summary.by.name}` : ''}`}
    sub={sub(r) || describeResult(r)} end={r.running ? 'running' : r.summary && fmtPct(r.summary.errorPct)} endTone={r.running ? 'text-good' : r.summary?.errorPct >= 1 && 'text-bad'} />
));
