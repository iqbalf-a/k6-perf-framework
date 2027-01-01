// Test queue. The server runs only one k6 at a time; the others wait here and start in
// order. In memory only: after a server restart no load starts by itself unexpectedly.
import { randomUUID } from 'crypto';

export const GAP_MS = 10_000;   // gap between tests: the target settles down, and there is still time to cancel
const MAX = 20;

/* start(job): run now, or throw an Error if it cannot. busy(): is k6 in use?
   onError(job, message): a test from the queue could not start. */
export function createQueue({ start, busy, gap = GAP_MS, onError = () => {} }) {
  let jobs = [], timer = null, nextAt = null;
  const waiting = () => jobs.filter((j) => !j.error);

  function arm(delay) {
    clearTimeout(timer);
    timer = null; nextAt = null;
    if (!waiting().length) return;
    nextAt = Date.now() + delay;
    timer = setTimeout(advance, delay);
  }
  function advance() {
    timer = null;
    if (busy()) return;   // a script test came in during the gap: resumed by finished()
    nextAt = null;
    for (const job of waiting()) {
      try { start(job); } catch (err) { job.error = err.message; onError(job, err.message); continue; }   // stays visible, the next one runs
      jobs = jobs.filter((j) => j !== job);
      return;
    }
  }

  return {
    get pending() { return waiting().length > 0; },
    list: () => jobs.map(({ id, scenario, mode, by, vus, minutes, error }) => ({ id, scenario, mode, by, vus, minutes, error })),
    nextIn: () => (nextAt && !busy() ? Math.max(0, nextAt - Date.now()) : null),
    add(job) {
      if (jobs.length >= MAX) throw Object.assign(new Error(`The queue is full (${MAX} tests).`), { status: 409 });
      const entry = { ...job, id: randomUUID() };
      jobs.push(entry);
      return entry.id;
    },
    find: (id) => jobs.find((j) => j.id === id),
    remove(match) { jobs = jobs.filter((j) => !match(j)); if (!waiting().length) arm(0); },
    /* k6 has just finished. There is a gap after a test, but none after a script test. */
    finished(kind) { arm(kind === 'run' ? gap : Math.max(0, (nextAt || 0) - Date.now())); },
  };
}
