/* Results of the same scenario and mode, run after run. Pure functions.
   run = { name, path (null = its CSV was deleted), at, summary } from /api/results/trend (see lib/runSummary.js), oldest first. */
import { compareRows } from './compare.js';

export const METRICS = [['p95', 'p95'], ['avg', 'Average']];
export const LIMIT = 10;      // percent: a smaller change counts as the same
const sum = (list) => list.reduce((a, b) => a + b, 0);
const near = (a, b, by) => Math.abs(a - b) <= by * Math.max(a, b);

/* results: rows with or without their CSV (`results` and `kept` of /api/results).
   Scenario & mode pairs that have results, the most recent first → [{ id, scenario, mode, count }] */
export function trendGroups(results) {
  const groups = new Map();
  for (const r of [...results].sort((a, b) => b.mtime - a.mtime)) {
    if (!r.scenario || r.running) continue;
    const id = `${r.scenario}/${r.mode}`;
    if (!groups.has(id)) groups.set(id, { id, scenario: r.scenario, mode: r.mode, count: 0 });
    groups.get(id).count++;
  }
  return [...groups.values()];
}

/* Only runs with about the same load can show whether the application got slower. */
export const sameLoad = (a, b) => near(a.vus, b.vus, 0.1) && near(a.seconds, b.seconds, 0.2);

/* The runs to show: the last `max`, and with sameOnly those with the load of the latest complete
   run. → { runs, unread: results without a summary yet, other: runs left out by sameOnly } */
export function pickRuns(all, { max, sameOnly }) {
  const unread = all.filter((r) => !r.summary), read = all.filter((r) => r.summary);
  const latest = read.findLast((r) => !r.summary.stopped) || read.at(-1);
  const fits = (r) => !r.summary.stopped && sameLoad(r.summary, latest.summary);
  const runs = sameOnly ? read.filter((r) => r === latest || fits(r)) : read;
  return { runs: runs.slice(-max), unread, other: read.length - runs.length };
}

export function median(list) {
  const s = list.filter((v) => v != null).sort((a, b) => a - b), mid = s.length >> 1;
  return !s.length ? null : s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

/* Points of the three charts, for all requests or one transaction. null = it did not run. */
export function trendLines(runs, { metric, transaction }) {
  const points = runs.map(({ summary: s }) => {
    if (!transaction) return { time: s[metric], failed: s.errorPct, rate: sum((s.tx || []).map((t) => t.n)) / Math.max(s.seconds, 1), limit: null };
    const t = (s.tx || []).find((x) => x.name === transaction);
    return t ? { time: t[metric], failed: t.n ? (t.fail / t.n) * 100 : 0, rate: t.n / Math.max(s.seconds, 1), limit: s.sla?.[transaction]?.[metric] ?? null } : { time: null, failed: null, rate: null, limit: null };
  });
  return Object.fromEntries(['time', 'failed', 'rate', 'limit'].map((k) => [k, points.map((p) => p[k] ?? null)]));
}

/* One row per transaction: the latest run against the middle of the earlier ones, so a single
   odd run does not decide. → rows of compareRows + { points } */
export function trendRows(runs, metric) {
  const latest = runs.at(-1), before = runs.slice(0, -1);
  if (!latest) return [];
  const of = (r) => (r.summary.tx || []).map((t) => ({ transaction: t.name, sample: t.n, error: t.fail, [metric]: t[metric] }));
  const names = [...new Set(runs.flatMap((r) => (r.summary.tx || []).map((t) => t.name)))];
  const usual = names.map((name) => {
    const seen = before.flatMap((r) => (r.summary.tx || []).filter((t) => t.name === name && t.n > 0));
    if (!seen.length) return null;
    const sample = median(seen.map((t) => t.n));
    return { transaction: name, sample, error: median(seen.map((t) => t.fail / t.n)) * sample, [metric]: median(seen.map((t) => t[metric])) };
  }).filter(Boolean);
  return compareRows(usual, of(latest), ['transaction'], metric, LIMIT)
    .map((row) => ({ ...row, points: trendLines(runs, { metric, transaction: row.transaction }).time }));
}
