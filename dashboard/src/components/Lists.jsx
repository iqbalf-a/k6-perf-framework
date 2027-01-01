import React from 'react';
import { loadPlan } from '../../shared/scenario.js';
import { fmtDay, fmtMinutes, fmtPct, plural } from '../lib/format.js';
import { isBusy } from '../lib/k6Stream.js';
import { mayStop, run } from '../lib/runs.js';
import { useStore } from '../lib/store.js';
import { cx } from '../lib/ui.js';
import { SideItem } from './common.jsx';

/* Name of the scenario being run, or null. */
export const useRunning = () => useStore(run, (s) => (isBusy(s) ? s.info?.scenario : null)) || null;
export const resultId = (r) => r.name.replace(/\.csv$/i, '');
export const describeResult = (r) => (r.scenario ? [r.scenario, r.mode, r.summary?.by?.name].filter(Boolean).join(', ') : r.name);

/* SLA verdict of a result: true | false | null (some limits have no data) | undefined (no SLA). */
const VERDICT = { true: ['Passed', 'text-good'], false: ['Failed', 'text-bad'], null: ['Incomplete', 'text-warn'] };
export const verdictText = (passed) => VERDICT[passed]?.[0];
export const SlaBadge = ({ passed, prefix }) => (passed === undefined ? null : <span className={cx('font-semibold', VERDICT[passed][1])}>{prefix && 'SLA '}{prefix ? VERDICT[passed][0].toLowerCase() : VERDICT[passed][0]}</span>);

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

/* Test result list. sub(r): replacement caption, e.g. "Baseline". onRemove(r): when it may be deleted. */
export const ResultItems = ({ list, current, go, sub = () => null, onRemove }) => list.map((r) => (
  <SideItem key={r.name} to={`analysis/${resultId(r)}`} go={go} icon="chart" label={fmtDay(r.mtime)} on={resultId(r) === current} title={`${r.name}${r.summary?.by ? `, run by ${r.summary.by.name}` : ''}${r.summary?.slaPassed === undefined ? '' : `, SLA ${verdictText(r.summary.slaPassed).toLowerCase()}`}`}
    sub={sub(r) || describeResult(r)} end={r.running ? 'running' : r.summary && (r.summary.slaPassed === undefined ? fmtPct(r.summary.errorPct) : verdictText(r.summary.slaPassed))}
    endTone={r.running ? 'text-good' : !r.summary ? '' : r.summary.slaPassed === undefined ? r.summary.errorPct >= 1 && 'text-bad' : VERDICT[r.summary.slaPassed][1]}
    onRemove={onRemove && !r.running && mayStop(r.summary?.by) ? () => onRemove(r) : undefined} />
));
