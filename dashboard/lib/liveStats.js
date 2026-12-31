// Angka live dari REST API k6 (/v1/metrics). k6 sudah menghitung semuanya, jadi
// dashboard tidak perlu membaca CSV atau log yang sedang ditulis.
const MAX_POINTS = 600;

/* data = isi `data` dari /v1/metrics; prev = titik sebelumnya (untuk laju per detik). */
export function toPoint(data, t, prev) {
  const sample = Object.fromEntries((data || []).map((m) => [m.id, m.attributes.sample]));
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
    avg: sample.http_req_duration?.avg ?? null,        // sejak awal test
    p95: sample.http_req_duration?.['p(95)'] ?? null,  // sejak awal test
  };
  const from = prev || { t: 0, reqs: 0, errors: 0, trx: 0 };
  const dt = Math.max(t - from.t, 0.001);
  const rate = (k) => Math.max(0, (point[k] - from[k]) / dt);
  return { ...point, rps: rate('reqs'), tps: rate('trx'), eps: rate('errors') };
}

/* Run berjam-jam: jarangkan titik lama, jangan menumpuk di memori & browser. */
export const addPoint = (points, p) => (points.length >= MAX_POINTS ? points.filter((_, i) => i % 2 === 1) : points).concat(p);
