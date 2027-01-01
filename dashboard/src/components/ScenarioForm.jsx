import React from 'react';
import { fmt2, fmtClock, fmtMinutes, fmtRate, plural } from '../lib/format.js';
import { folderOf, RATE_UNITS, sum } from '../lib/scenarioForm.js';
import { BTN_ICON, BTN_OUTLINE, cx, INPUT, MAX_COLORS, SELECT, seriesColor } from '../lib/ui.js';
import { Icon } from './Icon.jsx';
import { Link, Segmented, UnitInput } from './common.jsx';

const short = (v) => String(+v.toFixed(2)), fmtSeconds = (s) => `${short(s)} s`;
/* The time an iteration may take: one figure, or the range over the BPs with a target rate. */
function pacingText({ bps }) {
  const all = bps.filter((b) => b.rate > 0).map((b) => b.pacing), low = Math.min(...all), high = Math.max(...all);
  return short(low) === short(high) ? fmtSeconds(low) : `${short(low)} to ${fmtSeconds(high)}`;
}

/* Column heading with its meaning below it, so nobody has to know the terms. */
const Head = ({ title, hint, className }) => <th className={cx('l !py-[5px] !leading-[15px]', className)}><span className="block text-head">{title}</span><span className="block font-normal text-[12px]">{hint}</span></th>;
const H = 24;   // height of a field in the table: rows stay low, so more BPs fit

/* Which BPs run, with how many VUs, and how fast. tps = transactions per second per BP at the target rate.
   setBp(i, key, value) · setTotal(value) · turn = BP whose schedule is shown, null when it is not on screen */
export function BpTable({ form, plan, tps, turn, go, setBp, setTotal, onSchedule, onAdd, onRemove }) {
  const percent = form.mode === 'percent', group = form.mode === 'group', { own, byRate, bps } = form;
  const vusOf = (i) => plan.bps[i]?.vus ?? 0, vus = bps.reduce((n, _, i) => n + vusOf(i), 0), turns = group ? sum(bps.map((b) => b.value)) : 0;
  const share = percent ? sum(bps.map((b) => b.value)) : 0, known = tps.filter(Boolean);
  const colored = !group && bps.length > 1 && bps.length <= MAX_COLORS;     // the same colors as in the chart

  const result = (b, i) => {
    const { rate, pacing } = plan.bps[i] || {};
    if (!vusOf(i)) return group && !(b.value > 0) ? 'Does not run: no turns' : 'Does not run: no VUs';
    if (rate > 0) return `${tps[i] ? `${tps[i].about ? '±' : ''}${fmt2(tps[i].value)} TPS, ` : ''}each VU every ${fmtSeconds(pacing)}`;
    return pacing > 0 ? `At most ${fmtRate(vusOf(i) / pacing)}` : 'As fast as the server responds';
  };
  return (
    <table className="grid-table text-[13px] [&_tbody_td]:!py-[2px] [&_tbody_th]:!py-[2px] [&_input]:!text-[13px] [&_select]:!text-[13px]">
      <thead><tr>
        <Head title="BP" hint="Script to run" className="min-w-[170px]" />
        {group ? <Head title="Turns" hint="Per round" /> : percent ? <Head title="Share" hint="Part of all VUs" /> : <Head title="VUs" hint="Virtual users" />}
        <Head title="Think time" hint="After an iteration" />
        {byRate ? <Head title="Target rate" hint="Iterations of all VUs" /> : <Head title="Pacing" hint="One iteration every" />}
        {own && <Head title="Schedule" hint="Start to end" />}
        <Head title="Result" hint="At the peak" className="w-full" />
        <th className="w-12"><span className="sr-only">Delete</span></th>
      </tr></thead>
      <tbody>
        {bps.map((b, i) => {
          const folder = folderOf(b.importPath), n = vusOf(i), part = group ? (turns ? Math.round((b.value / turns) * 100) : 0) : vus ? Math.round((n / vus) * 100) : 0, text = result(b, i);
          return (
            <tr key={b.key}>
              <th scope="row"><span className="flex items-center gap-2.5">
                {colored && <span className="w-2.5 h-2.5 rounded-[2px] shrink-0" style={{ background: seriesColor(i) }} />}
                {folder ? <Link to={`script/${folder}`} go={go} title={`Open ${b.fn}`} className="text-head no-underline hover:underline">{b.name}</Link> : b.name}
                {folder && <span className="font-normal text-muted">{folder.split('/')[0]}</span>}
              </span></th>
              <td className="l"><span className="flex items-center gap-2.5">
                <span className="w-[84px]"><UnitInput className="bare" height={H} label={`${group ? 'Turns' : percent ? 'Share' : 'Number of VUs'} ${b.name}`} unit={group ? '×' : percent ? '%' : 'VU'} step={percent ? 'any' : 1} value={b.value} onChange={(e) => setBp(i, 'value', e.target.value)} /></span>
                <span className={cx('min-w-[52px]', n ? 'text-muted' : 'text-warn')}>{percent ? plural(n, 'VU') : `${part}%`}</span>
              </span></td>
              <td className="l"><span className="block w-[84px]"><UnitInput className="bare" height={H} label={`Think time ${b.name}`} unit="s" value={b.thinkTime} onChange={(e) => setBp(i, 'thinkTime', e.target.value)} /></span></td>
              <td className="l">{byRate ? (
                <span className="flex gap-1.5"><input type="number" min="0" step="any" aria-label={`Target rate ${b.name}`} placeholder="none" className={cx(INPUT, '!h-[24px] !w-[76px] tabular-nums [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none')} value={b.rate} onChange={(e) => setBp(i, 'rate', e.target.value)} />
                  <select aria-label={`Unit of the target rate ${b.name}`} className={cx(SELECT, '!h-[24px] !w-[106px] shrink-0 !px-1.5')} value={b.rateUnit} onChange={(e) => setBp(i, 'rateUnit', e.target.value)}>{RATE_UNITS.map(([v, unit]) => <option key={v} value={v}>{unit}</option>)}</select></span>
              ) : <span className="block w-[84px]"><UnitInput className="bare" height={H} label={`Pacing ${b.name}`} unit="s" placeholder="none" value={b.pacing} onChange={(e) => setBp(i, 'pacing', e.target.value)} /></span>}</td>
              {own && <td className="l"><button type="button" aria-pressed={i === turn} title={`Edit the schedule of ${b.name}`} className={cx('h-[24px] px-2 rounded border tabular-nums', i === turn ? 'border-accent bg-accent-soft text-head font-semibold' : 'border-border bg-transparent text-text hover:bg-surface-2')} onClick={() => onSchedule(i)}>{n ? `${fmtClock(plan.bps[i].start * 60)} to ${fmtClock((plan.bps[i].start + plan.bps[i].minutes) * 60)}` : 'No VUs'}</button></td>}
              <td className={cx('l max-w-0 truncate', n ? 'text-muted' : 'text-warn')} title={text}>{text}</td>
              <td><button type="button" className={cx(BTN_ICON, '!w-6 !h-6 hover:!text-bad')} aria-label={`Delete ${b.name}`} title={`Delete ${b.name}`} onClick={() => onRemove(b)}><Icon name="trash" /></button></td>
            </tr>
          );
        })}
        <tr>
          <th scope="row"><span className="flex items-center justify-between gap-4 py-[3px]"><button type="button" className={cx(BTN_OUTLINE, '!h-[26px] !px-2.5 !text-[13px]')} onClick={onAdd}><Icon name="plus" size={14} />Add BP</button>{bps.length > 0 && <span className="font-normal text-muted">Total</span>}</span></th>
          <td className="l">{bps.length > 0 && (percent || group ? (
            <span className="flex items-center gap-2.5"><span className="w-[84px]"><UnitInput className="bare" height={H} label="Total VUs" unit="VU" min="1" step="1" value={form.loadConfig.totalVus} onChange={(e) => setTotal(e.target.value)} /></span>{percent && <span className={cx('font-semibold', share === 100 ? 'text-head' : 'text-warn')} title={share === 100 ? undefined : 'The shares do not add up to 100%, so they are used as a ratio.'}>{share}%{share !== 100 && ', as a ratio'}</span>}</span>
          ) : <strong className="font-semibold text-head pl-[10px]">{plural(vus, 'VU')}</strong>)}</td>
          <td colSpan={own ? 5 : 4} className="l max-w-0 truncate text-muted">{group && bps.length > 0 && 'One group for all BPs. After every iteration, a VU takes the next BP.'}{plan.rate > 0 && <>{fmtRate(plan.rate)}{known.length > 0 && <>, {known.some((t) => t.about) && 'about '}<strong className="font-semibold text-head">{fmt2(known.reduce((n, t) => n + t.value, 0))} TPS</strong></>} at the peak. Iterations must finish within {pacingText(plan)}, otherwise add VUs.</>}</td>
        </tr>
      </tbody>
    </table>
  );
}

const STEPS = { up: [['stepped', 'Gradual', 'Add a number of VUs at each interval'], ['simultaneous', 'All at once', 'All VUs start together']], down: [['stepped', 'Gradual', 'Stop a number of VUs at each interval'], ['simultaneous', 'All at once', 'All VUs stop together']] };
const Phase = ({ title, time, control, children }) => (
  <section aria-label={title} className="grid content-start gap-1.5 py-2 px-3.5 bg-surface min-w-0">
    <div className="flex items-center gap-2.5 min-h-[28px]"><h3 className="m-0 text-[13.5px] font-semibold text-head whitespace-nowrap">{title}</h3><span className="text-muted tabular-nums whitespace-nowrap">{time}</span><span className="flex-1" />{control}</div>
    <div className="flex items-center gap-2 min-h-[26px] text-muted whitespace-nowrap">{children}</div>
  </section>
);

/* The three phases of a schedule, left to right like the chart below them. times = minutes per phase
   { up, down }, when known. own = the schedule of one BP, which may also start later.
   shared = several BPs follow this schedule together. */
export function Phases({ value, onChange, times = {}, own = false, shared = false }) {
  const field = (key, label, unit, width, props) => <span className="shrink-0" style={{ width }}><UnitInput className="bare" height={26} label={label} unit={unit} value={value[key]} onChange={(e) => onChange(key, e.target.value)} {...props} /></span>;
  const type = (key, label, options) => <Segmented label={label} value={value[key]} options={options} onChange={(v) => onChange(key, v)} />;
  const took = (m) => (m > 0.001 ? fmtMinutes(m) : '');
  return (
    <div className={cx('grid gap-px bg-border', own ? 'grid-cols-[minmax(0,15fr)_minmax(0,6fr)_minmax(0,11fr)]' : 'grid-cols-[minmax(0,10fr)_minmax(0,6fr)_minmax(0,10fr)]')}>
      <Phase title="Ramp up" time={took(times.up)} control={type('rampType', 'Ramp up', STEPS.up)}>
        {own && <>Start after {field('startAfter', 'Start after', 'min', 84)}</>}
        {value.rampType === 'stepped' ? <>{own ? 'then add' : 'Add'} {field('rampStep', 'Add', 'VU', 84, { min: 1, step: 1 })} every {field('rampInterval', 'Ramp up every', 'min', 84)}{shared && 'over all BPs'}</> : own ? 'with all VUs at the same moment.' : 'All VUs start at the same moment.'}
      </Phase>
      <Phase title="Hold" time="at the peak">
        For {field('holdDuration', 'Hold at peak', 'min', 84)}
      </Phase>
      <Phase title="Ramp down" time={took(times.down)} control={type('downType', 'Ramp down', STEPS.down)}>
        {value.downType === 'stepped' ? <>Stop {field('rampDownStep', 'Stop', 'VU', 84, { min: 1, step: 1 })} every {field('rampDownInterval', 'Ramp down every', 'min', 84)}</> : 'All VUs stop at the same moment.'}
      </Phase>
    </div>
  );
}
