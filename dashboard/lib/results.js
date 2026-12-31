// ─────────────────────────────────────────────────────────────────────────────
// Analisa CSV hasil k6 dengan DuckDB (embedded).
//
//   openResult(file)          → baca CSV sekali ke tabel in-memory, kembalikan id
//   analyzeResult(id, range)  → hitung semua angka dashboard, opsional untuk
//                               rentang waktu tertentu [from, to] (epoch ms)
//
// Tabel disimpan sebentar di memori supaya Time Filter bisa menghitung ulang
// SEMUA angka (termasuk percentile) secara exact tanpa membaca ulang CSV.
// ─────────────────────────────────────────────────────────────────────────────
import fs from 'fs';
import { randomUUID } from 'crypto';
import duckdb from 'duckdb';

const MAX_OPEN = 3;                 // hasil terakhir yang disimpan di memori
const IDLE_MS  = 30 * 60 * 1000;    // dibuang setelah 30 menit tidak dipakai

// Hanya metrik yang ditampilkan dashboard yang dimuat. k6 menulis ±12 baris per
// request; sisanya (blocked, sending, tls, …) tidak dipakai → hemat memori.
const METRICS = [
  'http_reqs', 'http_req_duration', 'trx_duration',
  'trx_count', 'trx_count_total', 'trx_count_pass', 'trx_count_fail',
  'checks', 'vus', 'vus_max',
];

const store = new Map(); // id → { db, key, usedAt, busy, loadMs }

const ddl = (db, sql) => new Promise((res, rej) => {
  const conn = db.connect();
  conn.run(sql, (err) => { conn.close(); err ? rej(err) : res(); });
});
// Tiap SELECT pakai koneksi sendiri → DuckDB menjalankannya paralel.
const select = (db, sql) => new Promise((res, rej) => {
  const conn = db.connect();
  conn.all(sql, (err, rows) => { conn.close(); err ? rej(err) : res(rows || []); });
});

function evict(maxOpen = MAX_OPEN) {
  const idle = [...store.entries()].filter(([, r]) => r.busy === 0).sort((a, b) => a[1].usedAt - b[1].usedAt);
  for (const [id, r] of idle) {
    if (store.size <= maxOpen && Date.now() - r.usedAt < IDLE_MS) break;
    store.delete(id);
    r.db.close();
  }
}
setInterval(evict, 60 * 1000).unref();

export async function openResult(filePath) {
  const st  = fs.statSync(filePath);
  const key = `${filePath}|${st.size}|${st.mtimeMs}`;
  for (const [id, r] of store) if (r.key === key) { r.usedAt = Date.now(); return id; }

  const t0 = Date.now();
  const db = new duckdb.Database(':memory:');
  const fp = filePath.replace(/\\/g, '/').replace(/'/g, "''");
  // Jangkar (^|&) supaya tag 'api' tidak tertukar dengan mis. 'subapi'.
  const tag = (name) => `regexp_extract(COALESCE(extra_tags, ''), '(?:^|&)${name}=([^&]*)', 1)`;
  try {
    // all_varchar: tanpa tebak-tipe. Kalau tipe ditebak dari sampel awal, baris
    // yang tidak cocok akan dibuang diam-diam oleh ignore_errors.
    await ddl(db, `
      CREATE TABLE k6 AS
      SELECT * FROM (
        SELECT
          metric_name                              AS metric,
          TRY_CAST(timestamp AS BIGINT) * 1000     AS bucket,
          TRY_CAST(metric_value AS DOUBLE)         AS val,
          COALESCE(expected_response, '') = 'true' AS is_ok,
          COALESCE("check", '')                    AS chk,
          ${tag('transaction')}                    AS tx,
          ${tag('api')}                            AS api,
          ${tag('testid')}                         AS testid
        FROM read_csv('${fp}', header=true, all_varchar=true, ignore_errors=true, delim=',', quote='"', escape='"')
        WHERE metric_name IN (${METRICS.map((m) => `'${m}'`).join(',')})
      )
      WHERE bucket IS NOT NULL AND val IS NOT NULL AND tx <> '_observability'
    `);
  } catch (err) {
    db.close();
    throw /not found in FROM|Binder Error/i.test(err.message)
      ? Object.assign(new Error('File ini bukan CSV hasil k6 (kolom metric_name/timestamp/metric_value tidak ada).'), { status: 400 })
      : err;
  }

  const id = randomUUID();
  store.set(id, { db, key, usedAt: Date.now(), busy: 0, loadMs: Date.now() - t0 });
  evict();
  return id;
}

/** @returns hasil analisa, atau null bila id sudah tidak ada di memori. */
export async function analyzeResult(id, range = {}) {
  const entry = store.get(id);
  if (!entry) return null;
  entry.busy++; entry.usedAt = Date.now();
  try {
    const t0 = Date.now();
    const data = await analyze(entry.db, range);
    const queriesMs = Date.now() - t0;
    console.log(`[k6] hasil ${data.statCards.testid || id}: load ${entry.loadMs} ms, analisa ${queriesMs} ms`);
    return { id, ...data, loadTiming: { csvMs: entry.loadMs, queriesMs, totalMs: entry.loadMs + queriesMs } };
  } finally {
    entry.busy--; entry.usedAt = Date.now();
  }
}

const pct  = (part, total, digits = 1) => (total ? parseFloat((part / total * 100).toFixed(digits)) : 0);
const num  = (v) => Number(v || 0);
const r2   = (v) => Math.round(v * 100) / 100;
const STAT = `COUNT(*) AS n, AVG(val) AS avg, MIN(val) AS mn, MAX(val) AS mx, QUANTILE_CONT(val, [0.9, 0.95, 0.99]) AS p`;
const toStats = (r) => ({
  n: num(r?.n), avg: num(r?.avg), min: num(r?.mn), max: num(r?.mx),
  p90: num(r?.p?.[0]), p95: num(r?.p?.[1]), p99: num(r?.p?.[2]),
});

async function analyze(db, { from, to }) {
  const cond = [];
  if (Number.isFinite(from)) cond.push(`bucket >= ${Math.floor(from)}`);
  if (Number.isFinite(to))   cond.push(`bucket <= ${Math.floor(to)}`);
  const rangeSql = cond.length ? ` AND ${cond.join(' AND ')}` : '';
  const where = (metrics) => `WHERE metric IN (${metrics.map((m) => `'${m}'`).join(',')})${rangeSql}`;

  const [meta, bucketRows, httpRows, httpStats, trxRows, trxStats, trxCounts, checkBuckets, checkNames, vuRows] = await Promise.all([
    select(db, `SELECT MAX(testid) AS testid, COUNT(*) AS n FROM k6 WHERE true${rangeSql}`),
    select(db, `SELECT DISTINCT bucket FROM k6 WHERE true${rangeSql} ORDER BY bucket`),
    select(db, `SELECT bucket, tx, api,
                  COUNT(*) FILTER (WHERE metric = 'http_reqs' AND is_ok)     AS ok,
                  COUNT(*) FILTER (WHERE metric = 'http_reqs' AND NOT is_ok) AS err,
                  SUM(val) FILTER (WHERE metric = 'http_req_duration')       AS sum,
                  COUNT(*) FILTER (WHERE metric = 'http_req_duration')       AS n
                FROM k6 ${where(['http_reqs', 'http_req_duration'])} GROUP BY tx, api, bucket ORDER BY tx, api, bucket`),
    select(db, `SELECT tx, api, GROUPING(tx) AS gtx, GROUPING(api) AS gapi, ${STAT}
                FROM k6 ${where(['http_req_duration'])} GROUP BY GROUPING SETS ((tx, api), (tx), ())`),
    select(db, `SELECT bucket, tx, SUM(val) AS sum, COUNT(*) AS n
                FROM k6 ${where(['trx_duration'])} AND tx <> '' GROUP BY tx, bucket ORDER BY tx, bucket`),
    select(db, `SELECT tx, ${STAT} FROM k6 ${where(['trx_duration'])} AND tx <> '' GROUP BY tx`),
    select(db, `SELECT tx, metric, SUM(val) AS total
                FROM k6 ${where(['trx_count', 'trx_count_total', 'trx_count_pass', 'trx_count_fail'])} AND tx <> '' GROUP BY tx, metric`),
    select(db, `SELECT bucket, SUM(val) AS pass, COUNT(*) AS total FROM k6 ${where(['checks'])} GROUP BY bucket`),
    select(db, `SELECT chk, SUM(val) AS pass, COUNT(*) AS total FROM k6 ${where(['checks'])} AND chk <> '' GROUP BY chk ORDER BY total DESC, chk`),
    select(db, `SELECT bucket, MAX(val) FILTER (WHERE metric = 'vus') AS vus, MAX(val) FILTER (WHERE metric = 'vus_max') AS vus_max
                FROM k6 ${where(['vus', 'vus_max'])} GROUP BY bucket`),
  ]);

  // (ORDER BY di atas membuat urutan tabel & warna garis selalu sama.)
  // Semua deret waktu adalah array yang indeksnya sejajar dengan `buckets`,
  // jadi garis-garis di satu chart selalu memakai sumbu waktu yang sama.
  const buckets = bucketRows.map((r) => Number(r.bucket));
  const at      = new Map(buckets.map((t, i) => [t, i]));
  const zeros   = () => new Array(buckets.length).fill(0);
  const idx     = (r) => at.get(Number(r.bucket));

  // ── HTTP ──
  const rps = zeros(), errors = zeros();
  const apiRt = { sum: zeros(), n: zeros() };
  const rpsByApi = {}, apiRtByApi = {};
  const apiAgg = new Map();   // "tx\0api" → { tx, api, ok, err, series }
  const txReq  = {};          // tx → { ok, err }
  for (const r of httpRows) {
    const i = idx(r), ok = num(r.ok), err = num(r.err), sum = num(r.sum), n = num(r.n);
    rps[i] += ok; errors[i] += err; apiRt.sum[i] += sum; apiRt.n[i] += n;
    if (r.tx) { (txReq[r.tx] ??= { ok: 0, err: 0 }).ok += ok; txReq[r.tx].err += err; }
    if (!r.api) continue;
    (rpsByApi[r.api] ??= zeros())[i] += ok;
    const rt = (apiRtByApi[r.api] ??= { sum: zeros(), n: zeros() });
    rt.sum[i] += sum; rt.n[i] += n;
    const key = `${r.tx}\0${r.api}`;
    if (!apiAgg.has(key)) apiAgg.set(key, { transaction: r.tx, api: r.api, ok: 0, err: 0, perSec: [] });
    const a = apiAgg.get(key);
    a.ok += ok; a.err += err;
    if (ok > 0) a.perSec.push(ok);
  }

  const httpAll = toStats(httpStats.find((r) => Number(r.gtx) === 1));
  const httpByTx = {}, httpByApi = {};
  for (const r of httpStats) {
    if (Number(r.gtx) === 1) continue;
    if (Number(r.gapi) === 1) httpByTx[r.tx] = toStats(r);
    else httpByApi[`${r.tx}\0${r.api}`] = toStats(r);
  }

  // ── Transaksi ──
  const tps = zeros();
  const trxRt = { sum: zeros(), n: tps };
  const tpsByTx = {}, trxRtByTx = {};
  for (const r of trxRows) {
    const i = idx(r), n = num(r.n), sum = num(r.sum);
    tps[i] += n; trxRt.sum[i] += sum;
    (tpsByTx[r.tx] ??= zeros())[i] += n;
    (trxRtByTx[r.tx] ??= { sum: zeros(), n: tpsByTx[r.tx] }).sum[i] += sum;
  }
  const trxStat = Object.fromEntries(trxStats.map((r) => [r.tx, toStats(r)]));
  const trxCount = {};
  for (const r of trxCounts) {
    const c = (trxCount[r.tx] ??= { pass: 0, fail: 0, total: 0 });
    if (r.metric === 'trx_count_pass') c.pass += num(r.total);
    else if (r.metric === 'trx_count_fail') c.fail += num(r.total);
    else c.total += num(r.total);
  }

  const transactions = [...new Set([...Object.keys(trxStat), ...Object.keys(txReq)])].sort();
  const txTable = transactions.map((tx) => {
    // Tanpa trx_duration (script di luar framework / transaksi belum selesai):
    // pakai statistik request HTTP-nya sebagai perkiraan.
    const s = trxStat[tx] || httpByTx[tx] || toStats();
    const c = trxCount[tx];
    let sample, success, error;
    if (c && (c.total > 0 || c.pass > 0 || c.fail > 0)) {
      success = c.pass; error = c.fail; sample = c.total || c.pass + c.fail;
    } else {
      const req = txReq[tx] || { ok: 0, err: 0 };
      sample = trxStat[tx] ? s.n : req.ok + req.err;
      error = Math.round(sample * (req.err / Math.max(1, req.ok + req.err)));
      success = sample - error;
    }
    const { n, ...stats } = s;
    return { transaction: tx, ...stats, success, error, sample, successRate: pct(success, sample) };
  });

  const apiTable = [...apiAgg.entries()].map(([key, a]) => {
    const { n, ...stats } = httpByApi[key] || toStats();
    const sample = a.ok + a.err;
    return { transaction: a.transaction, api: a.api, ...stats, success: a.ok, error: a.err, sample, successRate: pct(a.ok, sample) };
  }).sort((a, b) => a.transaction.localeCompare(b.transaction) || a.api.localeCompare(b.api));

  // ── TPS/RPS summary (min & p90 dihitung dari detik yang ada trafiknya) ──
  const seconds = Math.max(1, buckets.length);
  const minMax = (vals) => vals.reduce((m, v) => [Math.min(m[0], v), Math.max(m[1], v)], vals.length ? [Infinity, 0] : [0, 0]);
  const tpsTable = Object.entries(tpsByTx).map(([tx, s]) => {
    const [min, max] = minMax(s.filter((v) => v > 0));
    return { tx, min, max, avg: s.reduce((x, v) => x + v, 0) / seconds };
  });
  const rpsTable = [...apiAgg.values()].map((a) => {
    const [min, max] = minMax(a.perSec);
    const sorted = a.perSec.sort((x, y) => x - y);
    return { tx: a.transaction, api: a.api, min, max, avg: a.ok / seconds, p90: sorted[Math.floor(sorted.length * 0.9)] || 0 };
  });

  // ── Checks & VU ──
  const checksTable = checkNames.map((r) => {
    const pass = num(r.pass), total = num(r.total);
    return { check: r.chk, pass, fail: total - pass, total, rate: pct(pass, total) };
  });
  const checks = { sum: zeros(), n: zeros() };
  for (const r of checkBuckets) { checks.sum[idx(r)] = num(r.pass) * 100; checks.n[idx(r)] = num(r.total); }

  // `vus` = VU aktif. `vus_max` hanya jumlah VU yang dialokasikan (garis datar),
  // dipakai bila CSV tidak punya metrik vus.
  const vus = new Array(buckets.length).fill(null);
  const hasVus = vuRows.some((r) => r.vus != null);
  let vusMax = 0;
  for (const r of vuRows) {
    const v = hasVus ? r.vus : r.vus_max;
    if (v != null) vus[idx(r)] = Number(v);
    vusMax = Math.max(vusMax, num(r.vus), num(r.vus_max));
  }

  const add = (arr) => arr.reduce((s, v) => s + v, 0);
  const peak = (arr) => arr.reduce((m, v) => Math.max(m, v), 0);
  const successReqs = add(rps), errorReqs = add(errors);
  const round = (o) => ({ sum: o.sum.map(r2), n: o.n });
  const roundAll = (m) => Object.fromEntries(Object.entries(m).map(([k, o]) => [k, round(o)]));

  return {
    statCards: {
      testid: meta[0]?.testid || '',
      totalReqs: successReqs + errorReqs, successReqs, errorReqs,
      errorPct: pct(errorReqs, successReqs + errorReqs, 2),
      peakRps: peak(rps), peakTps: peak(tps), vusMax,
      avgDuration: httpAll.avg, p90Duration: httpAll.p90, p95Duration: httpAll.p95, p99Duration: httpAll.p99,
      checksSuccessRate: checksTable.length ? pct(add(checks.sum) / 100, add(checks.n)) : null,
    },
    timeRange: { start: buckets[0] || 0, end: buckets[buckets.length - 1] || 0 },
    totalRows: num(meta[0]?.n),
    buckets,
    series: {
      vus, tps, rps, errors, checks,
      tpsByTx, rpsByApi,
      trxRt: round(trxRt), trxRtByTx: roundAll(trxRtByTx),
      apiRt: round(apiRt), apiRtByApi: roundAll(apiRtByApi),
    },
    txTable, apiTable, tpsTable, rpsTable, checksTable,
  };
}
