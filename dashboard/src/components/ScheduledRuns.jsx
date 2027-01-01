import React from 'react';
import { postJson, sendDelete } from '../lib/api.js';
import { mayStop, syncRuns, system } from '../lib/runs.js';
import { dateText, DAYS, repeatText, whenText } from '../lib/scheduledRuns.js';
import { useMe } from '../lib/session.js';
import { useStore } from '../lib/store.js';
import { BTN_ICON, cx, INPUT, LABEL } from '../lib/ui.js';
import { Icon } from './Icon.jsx';
import { FormDialog, Link, Notice, Segmented, SideGroup } from './common.jsx';

const nowThere = (offset) => new Date(Date.now() + offset * 60_000);

/* Runs that start by themselves, whoever owns them. */
export function ScheduledRuns({ go }) {
  const { scheduled, offset } = useStore(system);
  const me = useMe();
  const [error, setError] = React.useState('');
  if (!scheduled.length) return null;
  const send = (request) => { setError(''); request.catch((e) => setError(e.message)).then(syncRuns); };
  return (
    <section aria-label="Scheduled runs" className="shrink-0 border-b border-border">
      <SideGroup title={`Scheduled (${scheduled.length})`} />
      {error && <Notice className="mx-2 mb-1">{error}</Notice>}
      <ul className="m-0 p-0 list-none max-h-[150px] overflow-auto scroll-thin">
        {scheduled.map((s) => {
          const now = nowThere(offset), owner = s.by && (s.by.id === me.id ? 'you' : s.by.name), repeat = repeatText(s);
          const next = s.paused ? 'Paused' : s.next ? whenText(s.next, now) : 'Did not run';
          const text = [next, /day/.test(repeat) ? repeat.toLowerCase() : repeat, owner].filter(Boolean).join(', '), problem = s.error && `${whenText(s.errorAt, now)}: ${s.error}`;
          return (
            <li key={s.id} className="flex items-center pr-2 hover:bg-surface-2">
              <Link to={`run/${s.scenario}`} go={go} title={[`${s.scenario}, ${s.mode}. ${text}`, problem].filter(Boolean).join('. ')} className="flex items-center gap-2 flex-1 min-w-0 min-h-[46px] pl-3 pr-1 no-underline text-text -outline-offset-2">
                <span className={cx('flex', problem ? 'text-bad' : 'text-muted')}><Icon name={problem ? 'warn' : 'calendar'} /></span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate">{s.scenario}<span className="text-muted">, {s.mode}</span></span>
                  <span className="block truncate text-[12.5px] text-muted">{text}</span>
                  {problem && <span className="block text-[12.5px] text-bad">{problem}</span>}
                </span>
              </Link>
              {mayStop(s.by) && (
                <>
                  {(s.next || s.paused) && <button type="button" className={BTN_ICON} aria-label={`${s.paused ? 'Resume' : 'Pause'} the scheduled run of ${s.scenario}`} title={s.paused ? 'Resume' : 'Pause'} onClick={() => send(postJson(`/api/schedules/${s.id}`, { paused: !s.paused }))}><Icon name={s.paused ? 'play' : 'pause'} size={13} /></button>}
                  <button type="button" className={BTN_ICON} aria-label={`Delete the scheduled run of ${s.scenario}`} title="Delete" onClick={() => send(sendDelete(`/api/schedules/${s.id}`))}><Icon name="x" size={13} /></button>
                </>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

const WEEKDAYS = [1, 2, 3, 4, 5], ALL = [0, 1, 2, 3, 4, 5, 6];
/* request = body of /api/run with the options now on screen. summary = what it will run. */
export function ScheduleDialog({ request, summary, onClose, onDone }) {
  const offset = useStore(system, (s) => s.offset), now = nowThere(offset);
  const [repeat, setRepeat] = React.useState('once');
  const [days, setDays] = React.useState(WEEKDAYS);
  const [time, setTime] = React.useState('22:00');
  // The first evening that is still ahead.
  const [date, setDate] = React.useState(() => { const d = nowThere(offset); if (d.getHours() >= 22) d.setDate(d.getDate() + 1); return dateText(d); });
  const chosen = { daily: ALL, weekdays: WEEKDAYS, days }[repeat];
  const save = async () => {
    await postJson('/api/schedules', { ...request, time, ...(chosen ? { days: chosen } : { date }) });
    await syncRuns();
    onDone(`${request.scenario} is scheduled: ${chosen ? `${repeatText({ days: chosen })} at ${time}` : whenText(`${date}T${time}`, now)}. It is listed under Scheduled, on the left.`);
  };
  return (
    <FormDialog title="Schedule run" submit="Schedule" onSubmit={save} onClose={onClose} width={460}>
      <p className="m-0"><strong className="font-semibold text-head">{request.scenario}</strong>, {summary}</p>
      <div className={LABEL}>Repeat<Segmented label="Repeat" value={repeat} onChange={setRepeat} options={[['once', 'Once'], ['daily', 'Every day'], ['weekdays', 'Weekdays'], ['days', 'Choose days']]} /></div>
      {repeat === 'days' && (
        <div role="group" aria-label="Days" className="flex gap-1.5">
          {DAYS.map(([d, name]) => (
            <button key={d} type="button" aria-pressed={days.includes(d)} onClick={() => setDays(days.includes(d) ? days.filter((x) => x !== d) : [...days, d])}
              className={cx('flex-1 h-[30px] rounded border text-[13px]', days.includes(d) ? 'border-accent bg-accent-soft text-head font-semibold' : 'border-border bg-transparent text-muted hover:text-head')}>{name}</button>
          ))}
        </div>
      )}
      <div className="grid grid-cols-2 gap-3">
        {repeat === 'once' && <label className={LABEL}>Date<input type="date" required aria-label="Date" className={INPUT} min={dateText(now)} value={date} onChange={(e) => setDate(e.target.value)} /></label>}
        <label className={LABEL}>Time<input type="time" required aria-label="Time" className={INPUT} value={time} onChange={(e) => setTime(e.target.value)} /></label>
      </div>
      {offset !== 0 && <Notice tone="warn">This is the time of the dashboard computer, where it is now {now.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}.</Notice>}
      {!request.csv && <Notice tone="warn">Save results to CSV is off, so there will be no results to open in Analysis.</Notice>}
      <p className="m-0 text-[12.5px] text-muted">The dashboard must be running at that time, and the computer must be awake. If another test is running, this one joins the queue. The scenario and scripts are used as they are at that time.</p>
    </FormDialog>
  );
}
