const GAP_MINUTES = 10 / 60;   // same as GAP_MS in lib/queue.js

/* Estimated minutes until each queued test starts. left: time left in the running test (minutes),
   null = unknown. A test without a fixed duration (testhit) makes the ones behind it
   unpredictable. → { [id]: minutes | null } */
export function waitTimes(queue, left) {
  let at = left;
  const out = {};
  for (const job of queue) {
    if (job.error) continue;
    out[job.id] = at;
    at = at === null || !job.minutes ? null : at + job.minutes + GAP_MINUTES;
  }
  return out;
}
