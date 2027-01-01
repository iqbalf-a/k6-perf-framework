import React from 'react';
import { fmtClock, fmtMinutes, plural } from '../lib/format.js';
import { cx } from '../lib/ui.js';

const NICE = [0.1, 0.25, 0.5, 1, 2, 5, 10, 15, 20, 30, 60, 120, 240, 480];
/* Planned step points (loadPlan) → [[minute, vu]] until the end. */
export function planPoints({ steps, minutes }) {
  const pts = [[0, 0]];
  steps.forEach((s, i) => { if (i > 0) pts.push([s.t, steps[i - 1].vus]); pts.push([s.t, s.vus]); });
  if (steps.length) pts.push([minutes, steps.at(-1).vus]);
  return pts;
}
export const planAt = ({ steps }, minute) => steps.findLast((s) => s.t <= minute)?.vus ?? 0;

export const LoadSummary = ({ plan }) => (
  <span className="text-muted whitespace-nowrap">
    {plan.rampMinutes > 0 ? `Ramp up ${fmtMinutes(plan.rampMinutes)}, hold ${fmtMinutes(plan.minutes - plan.rampMinutes)}` : `All VUs start together, ${fmtMinutes(plan.minutes)}`}, peak <strong className="font-semibold text-head">{plural(plan.vus, 'VU')}</strong>
  </span>
);

/* Load shape: number of VUs over time, filling the available space. */
export function LoadChart({ plan }) {
  const { minutes, vus, steps, rampMinutes } = plan;
  const [hover, setHover] = React.useState(null);
  const x = (m) => (m / minutes) * 100, y = (v) => 100 - (v / vus) * 100;
  const line = planPoints(plan).map(([m, v]) => `${x(m).toFixed(2)},${y(v).toFixed(2)}`).join(' ');
  const step = NICE.find((s) => minutes / s <= 6) || Math.ceil(minutes / 6);
  const ticks = [];
  for (let m = 0; m < minutes - step * 0.4; m += step) ticks.push(m);
  ticks.push(minutes);
  const rows = vus > 1 ? [vus, Math.round(vus / 2), 0] : [vus, 0];
  const onMove = (e) => { const r = e.currentTarget.getBoundingClientRect(); setHover(Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)) * minutes); };
  return (
    <div className="grid grid-cols-[auto_minmax(0,1fr)] grid-rows-[minmax(0,1fr)_18px] gap-x-2.5 gap-y-1.5 h-full pt-5 pb-2 px-4 text-[12.5px] text-muted tabular-nums">
      <div className="relative min-w-[26px]">{rows.map((v) => <span key={v} className="absolute right-0 -translate-y-1/2" style={{ top: `${y(v)}%` }}>{v}</span>)}<span className="invisible">{vus}</span></div>
      <div className="relative" onMouseMove={onMove} onMouseLeave={() => setHover(null)}>
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 w-full h-full overflow-visible" role="img" aria-label={`Load shape: ramps up to ${plural(vus, 'VU')}, ${fmtMinutes(minutes)} in total`}>
          {rows.map((v) => <line key={v} x1="0" x2="100" y1={y(v)} y2={y(v)} stroke="var(--chart-grid)" vectorEffect="non-scaling-stroke" />)}
          <polygon points={`${line} 100,100 0,100`} fill="var(--fill)" />
          <polyline points={line} fill="none" stroke="var(--accent)" strokeWidth="2.5" vectorEffect="non-scaling-stroke" />
          {rampMinutes > 0 && <line x1={x(rampMinutes)} x2={x(rampMinutes)} y1="0" y2="100" stroke="var(--muted)" strokeDasharray="4 4" vectorEffect="non-scaling-stroke" />}
        </svg>
        {hover !== null && (
          <>
            <span className="absolute inset-y-0 w-px bg-muted pointer-events-none" style={{ left: `${x(hover)}%` }} />
            <span className={cx('absolute top-1 py-1 px-2 rounded border border-border bg-surface text-head whitespace-nowrap pointer-events-none', hover > minutes / 2 ? '-translate-x-[calc(100%+6px)]' : 'translate-x-1.5')} style={{ left: `${x(hover)}%` }}>{fmtClock(hover * 60)}, {plural(planAt({ steps }, hover), 'VU')}</span>
          </>
        )}
      </div>
      <span />
      <div className="relative">{ticks.map((m, i) => <span key={m} className={cx('absolute', i === ticks.length - 1 ? '-translate-x-full' : i > 0 && '-translate-x-1/2')} style={{ left: `${x(m)}%` }}>{fmtClock(m * 60)}</span>)}</div>
    </div>
  );
}
