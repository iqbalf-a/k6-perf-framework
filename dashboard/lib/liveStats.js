// Live figures from the k6 REST API (/v1/metrics). k6 already computes everything, so
// the dashboard never has to read the CSV or log while it is being written.
const MAX_POINTS = 600;
const TRX = /^trx_(duration|count|count_fail)\{transaction:([\s\S]*)\}$/;

const samplesOf = (data) => Object.fromEntries((data || []).map((m) => [m.id, m.attributes.sample]));

/* data = `data` from /v1/metrics; prev = previous point (for per-second rates). */
export function toPoint(data, t, prev) {
  const sample = samplesOf(data);
  const count = (id) => sample[id]?.count ?? 0;
  const reqs = count('http_reqs');
  const point = {
    t,
    vus: sample.vus?.value ?? null,
    iterations: count('iterations'),
    reqs,
    errors: Math.round((sample.http_req_failed?.rate ?? 0) * reqs),
    trx: count('trx_count'),
    trxFail: count('trx_count_fail'),
    avg: sample.http_req_duration?.avg ?? null,        // since the test started
    p95: sample.http_req_duration?.['p(95)'] ?? null,  // since the test started
  };
  const from = prev || { t: 0, reqs: 0, errors: 0, trx: 0 };
  const dt = Math.max(t - from.t, 0.001);
  const rate = (k) => Math.max(0, (point[k] - from[k]) / dt);
  return { ...point, rps: rate('reqs'), tps: rate('trx'), eps: rate('errors') };
}

/* Figures per transaction since the test started (see trxThresholds in the framework), in the
   order of names. Transactions with unknown names are merged into one row. */
export function toTransactions(data, names) {
  const sample = samplesOf(data);
  const rows = new Map(names.map((name) => [name, { name, n: 0, fail: 0, avg: null, p95: null }]));
  for (const [id, s] of Object.entries(sample)) {
    const m = TRX.exec(id), row = m && rows.get(m[2]);
    if (!row) continue;
    if (m[1] === 'count') row.n = s.count; else if (m[1] === 'count_fail') row.fail = s.count; else { row.avg = s.avg; row.p95 = s['p(95)']; }
  }
  const list = [...rows.values()].map((r) => (r.n ? r : { ...r, avg: null, p95: null }));
  const rest = { name: null, n: sample.trx_count?.count ?? 0, fail: sample.trx_count_fail?.count ?? 0, avg: null, p95: null };
  for (const r of list) { rest.n -= r.n; rest.fail -= r.fail; }
  return rest.n > 0 ? [...list, rest] : list;
}

/* k6 --summary-export file (final figures) → same shape as /v1/metrics. */
export const fromSummary = (json) => Object.entries(json?.metrics || {}).map(([id, s]) => ({ id, attributes: { sample: 'passes' in s ? { ...s, rate: s.value ?? s.rate } : s } }));

/* Runs lasting hours: thin out old points instead of piling them up in memory & the browser. */
export const addPoint = (points, p) => (points.length >= MAX_POINTS ? points.filter((_, i) => i % 2 === 1) : points).concat(p);
