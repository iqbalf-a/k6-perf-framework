// Runs that start by themselves at a set time, stored in .studio/schedules.json. Times are
// those of the computer running the dashboard, and the dashboard must be running by then:
// a run that was missed is reported, not started late at an hour nobody expects.
import fs from 'fs';
import path from 'path';
import { randomUUID } from 'crypto';

const MAX = 50, TICK_MS = 10_000, LATE_MS = 5 * 60_000;
const fail = (message, status = 400) => Object.assign(new Error(message), { status });
const pad = (n) => String(n).padStart(2, '0');
/* Date → '2027-01-31T22:30', as the clock of this computer shows it */
export const wallClock = (at) => { const d = new Date(at); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`; };

/* { date: '2027-01-31', time: '22:30' } once, or { days: [1, 2, 3, 4, 5], time } every week
   (0 = Sunday) → a clean rule; throws when something is wrong. */
export function cleanRule({ date, days, time }) {
  const clock = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(String(time ?? ''));
  if (!clock) throw fail('Enter a time, for example 22:30.');
  if (Array.isArray(days)) {
    const list = [...new Set(days)].filter((d) => Number.isInteger(d) && d >= 0 && d <= 6).sort();
    if (!list.length) throw fail('Choose at least one day.');
    return { days: list, time: clock[0] };
  }
  const at = new Date(`${date}T${clock[0]}:00`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(date ?? '')) || Number.isNaN(at.getTime()) || wallClock(at).slice(0, 10) !== date) throw fail('Choose a date.');
  return { date, time: clock[0] };
}

/* First time after `after` (ms) that fits the rule, or null when it has passed. */
export function nextTime({ date, days, time }, after) {
  const [h, m] = time.split(':').map(Number);
  if (date) { const at = new Date(`${date}T${time}:00`).getTime(); return at > after ? at : null; }
  const from = new Date(after);
  for (let i = 0; i <= 7; i++) {
    const at = new Date(from.getFullYear(), from.getMonth(), from.getDate() + i, h, m);
    if (days.includes(at.getDay()) && at.getTime() > after) return at.getTime();
  }
  return null;
}

/* start(job): run now or join the queue; throws an Error if it cannot.
   onError(job, message): it did not run at its time. */
export function createScheduledRuns(file, { start, onError = () => {}, clock = Date.now, tick = TICK_MS }) {
  let items = [], timer = null;
  try { items = JSON.parse(fs.readFileSync(file, 'utf8')).items || []; } catch { /* none yet */ }

  function save() {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const temp = `${file}.tmp`;
    fs.writeFileSync(temp, JSON.stringify({ items }, null, 2));
    fs.renameSync(temp, file);
  }
  /* Starts what is due. An entry for one date goes away once it has started; it stays, with
     the reason, when it did not. */
  function check() {
    const now = clock(), due = items.filter((s) => !s.paused && s.next !== null && s.next <= now).sort((a, b) => a.next - b.next);
    for (const s of due) {
      const at = s.next;
      s.error = null;
      if (now - at > LATE_MS) s.error = 'Missed, the dashboard was not running.';
      else try { start(s.job); } catch (err) { s.error = err.message; }
      s.errorAt = s.error ? at : null;
      if (s.error) onError(s.job, `${wallClock(at).replace('T', ' ')}: ${s.error}`);
      s.next = nextTime(s.rule, now);
      if (s.next === null && !s.error) items = items.filter((x) => x !== s);
    }
    if (due.length) save();
  }
  const find = (id) => items.find((s) => s.id === id);

  return {
    check,
    run() { check(); timer = setInterval(check, tick); timer.unref(); return this; },
    close: () => clearInterval(timer),
    find,
    /* next & errorAt as shown by the clock of this computer: the browser may be elsewhere. */
    list: () => items.map(({ id, rule, job, next, paused, error, errorAt }) => ({
      id, ...rule, scenario: job.scenario, mode: job.mode, by: job.by, paused: Boolean(paused), next: next === null ? null : wallClock(next), error: error || null, errorAt: errorAt ? wallClock(errorAt) : null,
    })).sort((a, b) => (a.next ?? '').localeCompare(b.next ?? '')),
    add(job, input) {
      const rule = cleanRule(input), next = nextTime(rule, clock());
      if (next === null) throw fail('That time has already passed.');
      if (items.length >= MAX) throw fail(`There are already ${MAX} scheduled runs. Delete some first.`, 409);
      const entry = { id: randomUUID(), rule, job, next, paused: false, error: null, errorAt: null };
      items.push(entry);
      save();
      return entry.id;
    },
    pause(id, paused) {
      const s = find(id), next = nextTime(s.rule, clock());
      if (!paused && next === null) throw fail('That time has already passed. Delete this run and schedule a new one.');
      Object.assign(s, { paused: Boolean(paused), next, error: null, errorAt: null });
      save();
    },
    remove(match) { const left = items.filter((s) => !match(s)); if (left.length !== items.length) { items = left; save(); } },
  };
}
