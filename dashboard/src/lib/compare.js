/* Compares two analyses (a = baseline, b = comparison). Pure functions. */
export const MIN_SAMPLE  = 30;  // below this, percentiles are too coarse to rate
export const MIN_DIFF_MS = 10;  // a difference this small means nothing even when its percentage is large

export const STATUS = {
  slower: 'Slower', faster: 'Faster', error: 'Errors up', same: 'Similar',
  few: 'Few samples', onlyA: 'Baseline only', onlyB: 'This result only',
};

// Initial table order: what needs attention first, then by size of change.
const PRIORITY = ['faster', 'same', 'few', 'onlyA', 'onlyB', 'slower', 'error'];
export const rankOf = (r) => PRIORITY.indexOf(r.status) * 1e6 + Math.min(1e5, Math.abs(r.pct ?? 0));

// Change in percent; null when it cannot be computed (baseline 0 / no data).
export const change = (a, b) => (a > 0 && b != null ? ((b - a) / a) * 100 : null);

function judge(a, b, metric, limit) {
  if (!b) return 'onlyA';
  if (!a) return 'onlyB';
  if (Math.min(a.sample, b.sample) < MIN_SAMPLE) return 'few';
  // More errors matter more than response time: failed requests are often fast.
  if (b.errorPct - a.errorPct >= 1) return 'error';
  const diff = b[metric] - a[metric], pct = change(a[metric], b[metric]);
  if (pct === null || Math.abs(diff) < MIN_DIFF_MS || Math.abs(pct) < limit) return 'same';
  return diff > 0 ? 'slower' : 'faster';
}

/* Merges the rows of two tables by `keys`. metric: 'avg' | 'p90' | 'p95' | 'p99' */
export function compareRows(rowsA, rowsB, keys, metric, limit) {
  const idOf = (r) => keys.map((k) => r[k]).join('\0');
  const withError = (r) => r && { ...r, errorPct: r.sample ? (r.error / r.sample) * 100 : 0 };
  const mapA = new Map(rowsA.map((r) => [idOf(r), withError(r)])), mapB = new Map(rowsB.map((r) => [idOf(r), withError(r)]));
  return [...new Set([...mapA.keys(), ...mapB.keys()])].map((id) => {
    const a = mapA.get(id), b = mapB.get(id);
    return {
      ...Object.fromEntries(keys.map((k) => [k, (a || b)[k]])),
      a: a?.[metric] ?? null, b: b?.[metric] ?? null,
      diff: a && b ? b[metric] - a[metric] : null, pct: a && b ? change(a[metric], b[metric]) : null,
      errA: a?.errorPct ?? null, errB: b?.errorPct ?? null, sampleA: a?.sample ?? null, sampleB: b?.sample ?? null,
      status: judge(a, b, metric, limit),
    };
  });
}

const sum = (arr) => arr.reduce((s, v) => s + (v || 0), 0);
export const secondsOf = (r) => (r.buckets.length ? (r.timeRange.end - r.timeRange.start) / 1000 + 1 : 0);

/* Overall figures. better: the good direction ('up' / 'down'), null = information only. */
export function summaryRows(a, b) {
  const per = (r, arr) => (secondsOf(r) ? sum(arr) / secondsOf(r) : 0);
  const row = (label, kind, better, get) => ({ label, kind, better, a: get(a), b: get(b) });
  return [
    row('Duration', 'duration', null, (r) => secondsOf(r) * 1000),
    row('Max VUs', 'count', null, (r) => r.statCards.vusMax),
    row('Total requests', 'count', null, (r) => r.statCards.totalReqs),
    row('Average TPS', 'rate', 'up', (r) => per(r, r.series.tps)),
    row('Average RPS (successful)', 'rate', 'up', (r) => per(r, r.series.rps)),
    row('Response time average', 'ms', 'down', (r) => r.statCards.avgDuration),
    row('Response time p90', 'ms', 'down', (r) => r.statCards.p90Duration),
    row('Response time p95', 'ms', 'down', (r) => r.statCards.p95Duration),
    row('Response time p99', 'ms', 'down', (r) => r.statCards.p99Duration),
    row('Failed requests', 'percent', 'down', (r) => r.statCards.errorPct),
    row('Checks passed', 'percent', 'up', (r) => r.statCards.checksSuccessRate),
  ];
}

/* Good / bad / neutral for one summary row. Percentages are rated by their point difference. */
export function toneOf({ kind, better, a, b }, limit) {
  if (!better || a == null || b == null) return null;
  const diff = b - a;
  const matters = kind === 'percent' ? Math.abs(diff) >= 1 : Math.abs(change(a, b) ?? 0) >= limit && (kind !== 'ms' || Math.abs(diff) >= MIN_DIFF_MS);
  if (!matters) return null;
  return (diff > 0) === (better === 'up') ? 'good' : 'bad';
}

/* What makes the two tests not comparable, so the figures are not misread. */
export function caveats(a, b) {
  const out = [];
  const far = (x, y) => Math.abs(x - y) > 0.1 * Math.max(x, y);
  const [va, vb] = [a.statCards.vusMax, b.statCards.vusMax];
  if (far(va, vb)) out.push(`The number of VUs differs (${va} and ${vb}). Changes in response time may come from the load, not the application.`);
  if (far(secondsOf(a), secondsOf(b))) out.push('The two tests have different durations. Use the time filter to compare the same range, e.g. without ramp-up.');
  return out;
}

/* Two chart views (buildChartView) → one time axis as offsets from the test start.
   → { times, pick(fnView) → [dataA, dataB] } */
export function alignViews(viewA, startA, viewB, startB, granularitySec) {
  const step = granularitySec * 1000;
  const slots = (view, start) => view.times.map((t) => Math.floor((t - start) / step));
  const a = slots(viewA, startA), b = slots(viewB, startB);
  const all = [...a, ...b];
  if (!all.length) return { times: [], pick: () => [[], []] };
  const first = all.reduce((m, v) => Math.min(m, v)), last = all.reduce((m, v) => Math.max(m, v));
  const times = Array.from({ length: last - first + 1 }, (_, i) => (first + i) * step);
  const place = (idx, values) => { const out = new Array(times.length).fill(null); idx.forEach((s, i) => { out[s - first] = values[i]; }); return out; };
  return { times, pick: (get) => [place(a, get(viewA)), place(b, get(viewB))] };
}
