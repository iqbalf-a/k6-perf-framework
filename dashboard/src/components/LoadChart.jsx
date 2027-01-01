import React from 'react';
import { fmtClock, fmtMinutes, plural } from '../lib/format.js';
import { planMix } from '../../shared/scenario.js';
import { cx, MAX_COLORS, seriesColor } from '../lib/ui.js';

const NICE = [0.1, 0.25, 0.5, 1, 2, 5, 10, 15, 20, 30, 60, 120, 240, 480];
/* Planned step points (loadPlan) → [[minute, vu]] until the end. */
export function planPoints({ steps, minutes }) {
  const pts = [[0, 0]];
  steps.forEach((s, i) => { if (i > 0) pts.push([s.t, steps[i - 1].vus]); pts.push([s.t, s.vus]); });
  if (steps.length) pts.push([minutes, steps.at(-1).vus]);
  return pts;
}
export const planAt = ({ steps }, minute) => steps.findLast((s) => s.t <= minute)?.vus ?? 0;

function describe({ own, minutes, rampMinutes, holdMinutes }) {
  const down = minutes - rampMinutes - holdMinutes;
  if (own) return `Ends after ${fmtMinutes(minutes)}`;
  return [rampMinutes > 0 ? `Ramp up ${fmtMinutes(rampMinutes)}, hold ${fmtMinutes(holdMinutes)}` : `All VUs start together, ${down > 0 ? 'hold ' : ''}${fmtMinutes(holdMinutes)}`, down > 0.001 && `ramp down ${fmtMinutes(down)}`].filter(Boolean).join(', ');
}
export const LoadSummary = ({ plan }) => (
  <span className="text-muted whitespace-nowrap">
    {describe(plan)}, peak <strong className="font-semibold text-head">{plural(plan.vus, 'VU')}</strong>
  </span>
);

// VUs of one BP over time, without the time before it starts and after it ends.
const linePoints = (plan, vus) => planPoints({ minutes: plan.minutes, steps: plan.steps.map((s, k) => ({ t: s.t, vus: vus[k] })) })
  .filter(([, v], i, all) => v > 0 || all[i - 1]?.[1] > 0 || all[i + 1]?.[1] > 0);

/* Load shape: number of VUs over time, filling the available space. With one schedule for all BPs it
   is one shape; BPs with their own schedule each have a line, up to the number of colors.
   picked: index of the BP to emphasize.
   legend: false when the colors are explained elsewhere. */
export function LoadChart({ plan, picked, legend = true }) {
  const { minutes, vus, steps, rampMinutes, holdMinutes, own } = plan;
  const key = JSON.stringify([steps, plan.bps]);
  const mix = React.useMemo(() => (plan.bps.length > 1 && plan.bps.length <= MAX_COLORS ? planMix(plan) : []), [key]); // eslint-disable-line react-hooks/exhaustive-deps
  const names = plan.bps.length > 1 ? plan.bps.map((b) => b.name) : [];
  const [hover, setHover] = React.useState(null);
  const perBp = own && mix.length > 0, top = perBp ? Math.max(1, ...mix.flatMap((b) => b.vus)) : vus;
  const x = (m) => (m / minutes) * 100, y = (v) => 100 - (v / top) * 100;
  const path = (pts) => pts.map(([m, v]) => `${x(m).toFixed(2)},${y(v).toFixed(2)}`);
  const line = path(planPoints(plan)).join(' ');
  const lines = perBp ? mix.map((b) => path(linePoints(plan, b.vus)).join(' ')) : [];
  // A line that runs exactly under a later one is drawn wider, so both stay visible.
  const widthOf = (i) => 2 + 3 * lines.slice(i + 1).filter((other) => other === lines[i]).length;
  const now = hover === null ? -1 : steps.findLastIndex((s) => s.t <= hover);
  const step = NICE.find((s) => minutes / s <= 6) || Math.ceil(minutes / 6);
  const ticks = [];
  for (let m = 0; m < minutes - step * 0.4; m += step) ticks.push(m);
  ticks.push(minutes);
  const rows = top > 1 ? [top, Math.round(top / 2), 0] : [top, 0];
  const onMove = (e) => { const r = e.currentTarget.getBoundingClientRect(); setHover(Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)) * minutes); };
  return (
    <div className={cx('grid grid-cols-[auto_minmax(0,1fr)] gap-x-2.5 gap-y-1.5 h-full pb-2 px-4 text-[12.5px] text-muted tabular-nums', lines.length && legend ? 'grid-rows-[auto_minmax(0,1fr)_18px] pt-2.5' : 'grid-rows-[minmax(0,1fr)_18px] pt-5')}>
      {lines.length > 0 && legend && <ul aria-label="BPs" className="col-span-2 m-0 mb-2 p-0 list-none flex flex-wrap gap-x-3.5 gap-y-0.5">{names.map((n, i) => <li key={n} className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-[2px]" style={{ background: seriesColor(i) }} />{n}</li>)}</ul>}
      <div className="relative min-w-[26px]">{rows.map((v) => <span key={v} className="absolute right-0 -translate-y-1/2" style={{ top: `${y(v)}%` }}>{v}</span>)}<span className="invisible">{top}</span></div>
      <div className="relative" onMouseMove={onMove} onMouseLeave={() => setHover(null)}>
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 w-full h-full overflow-visible" role="img" aria-label={`Load shape: ramps up to ${plural(vus, 'VU')}, ${fmtMinutes(minutes)} in total`}>
          {rows.map((v) => <line key={v} x1="0" x2="100" y1={y(v)} y2={y(v)} stroke="var(--chart-grid)" vectorEffect="non-scaling-stroke" />)}
          {lines.length === 0 && <><polygon points={`${line} 100,100 0,100`} fill="var(--fill)" /><polyline points={line} fill="none" stroke="var(--accent)" strokeWidth="2.5" vectorEffect="non-scaling-stroke" /></>}
          {lines[picked] && <polygon points={`${lines[picked]} ${lines[picked].split(' ').at(-1).split(',')[0]},100 ${lines[picked].split(',')[0]},100`} fill={seriesColor(picked)} fillOpacity="0.16" />}
          {lines.map((points, i) => <polyline key={names[i]} points={points} fill="none" stroke={seriesColor(i)} strokeWidth={widthOf(i)} vectorEffect="non-scaling-stroke" />)}
          {!own && [rampMinutes, rampMinutes + holdMinutes].filter((m) => m > 0 && m < minutes).map((m) => <line key={m} x1={x(m)} x2={x(m)} y1="0" y2="100" stroke="var(--muted)" strokeDasharray="4 4" vectorEffect="non-scaling-stroke" />)}
        </svg>
        {hover !== null && (
          <>
            <span className="absolute inset-y-0 w-px bg-muted pointer-events-none" style={{ left: `${x(hover)}%` }} />
            <span className={cx('absolute top-1 py-1 px-2 rounded border border-border bg-surface text-head whitespace-nowrap pointer-events-none', hover > minutes / 2 ? '-translate-x-[calc(100%+6px)]' : 'translate-x-1.5')} style={{ left: `${x(hover)}%` }}>{fmtClock(hover * 60)}, {plural(planAt({ steps }, hover), 'VU')}{mix.map((b, i) => now >= 0 && b.vus[now] > 0 && <span key={b.name} className="flex items-center gap-1.5 text-text">{perBp && <span className="w-2 h-2 rounded-full" style={{ background: seriesColor(i) }} />}{b.name}: {b.vus[now]}</span>)}</span>
          </>
        )}
      </div>
      <span />
      <div className="relative">{ticks.map((m, i) => <span key={m} className={cx('absolute', i === ticks.length - 1 ? '-translate-x-full' : i > 0 && '-translate-x-1/2')} style={{ left: `${x(m)}%` }}>{fmtClock(m * 60)}</span>)}</div>
    </div>
  );
}
