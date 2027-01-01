/* Aggregates the server's 1-second series into chart points per granularity.
   All series line up with `buckets`, so the results share one time axis. */
const NICE = [1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 900, 1800, 3600];

export function autoGranularity(durationMs) {
  const sec = Math.ceil(Math.max(1, durationMs / 1000) / 250);
  return NICE.find((s) => s >= sec) || NICE[NICE.length - 1];
}

export function buildChartView({ buckets, series, timeRange }, granularitySec) {
  const granMs = granularitySec * 1000;
  const { start, end } = timeRange;
  // bucket index → chart point index
  const times = [];
  const slot = buckets.map((t) => {
    const key = start + Math.floor((t - start) / granMs) * granMs;
    if (times[times.length - 1] !== key) times.push(key);
    return times.length - 1;
  });
  // The last point may not span a full interval; divide by its actual seconds
  // so the end of the chart does not appear to drop.
  const seconds = times.map((t) => Math.min(granMs, end - t + 1000) / 1000);

  const sumBy = (arr) => {
    const out = new Array(times.length).fill(0);
    arr.forEach((v, i) => { if (v != null) out[slot[i]] += v; });
    return out;
  };
  const rate = (arr) => sumBy(arr).map((v, i) => v / seconds[i]);
  const mean = ({ sum, n }) => {
    const s = sumBy(sum), c = sumBy(n);
    return s.map((v, i) => (c[i] ? v / c[i] : null));
  };
  const each = (map, fn) => Object.fromEntries(Object.entries(map).map(([k, v]) => [k, fn(v)]));

  return {
    times,
    vus: mean({ sum: series.vus, n: series.vus.map((v) => (v == null ? 0 : 1)) }),
    tps: rate(series.tps),
    rps: rate(series.rps),
    errors: rate(series.errors),
    checks: mean(series.checks),
    tpsByTx: each(series.tpsByTx, rate),
    rpsByApi: each(series.rpsByApi, rate),
    trxRt: mean(series.trxRt),
    apiRt: mean(series.apiRt),
    trxRtByTx: each(series.trxRtByTx, (s) => mean(s)),
    apiRtByApi: each(series.apiRtByApi, (s) => mean(s)),
  };
}
