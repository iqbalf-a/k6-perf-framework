/* Membandingkan dua hasil analisa (a = acuan, b = pembanding). Fungsi murni. */
export const MIN_SAMPLE  = 30;  // di bawah ini percentile terlalu kasar untuk dinilai
export const MIN_DIFF_MS = 10;  // selisih sekecil ini tidak berarti walau persennya besar

export const STATUS = {
  slower: 'Lebih lambat', faster: 'Lebih cepat', error: 'Error naik', same: 'Setara',
  few: 'Sampel sedikit', onlyA: 'Hanya di acuan', onlyB: 'Hanya di pembanding',
};

// Urutan awal tabel: yang perlu dilihat dulu di atas, lalu menurut besar perubahannya.
const PRIORITY = ['faster', 'same', 'few', 'onlyA', 'onlyB', 'slower', 'error'];
export const rankOf = (r) => PRIORITY.indexOf(r.status) * 1e6 + Math.min(1e5, Math.abs(r.pct ?? 0));

// Perubahan dalam persen; null bila tidak bisa dihitung (acuan 0 / tidak ada data).
export const change = (a, b) => (a > 0 && b != null ? ((b - a) / a) * 100 : null);

function judge(a, b, metric, limit) {
  if (!b) return 'onlyA';
  if (!a) return 'onlyB';
  if (Math.min(a.sample, b.sample) < MIN_SAMPLE) return 'few';
  // Error yang naik lebih penting daripada waktu respons: request gagal sering justru cepat.
  if (b.errorPct - a.errorPct >= 1) return 'error';
  const diff = b[metric] - a[metric], pct = change(a[metric], b[metric]);
  if (pct === null || Math.abs(diff) < MIN_DIFF_MS || Math.abs(pct) < limit) return 'same';
  return diff > 0 ? 'slower' : 'faster';
}

/* Gabungkan baris dua tabel menurut `keys`. metric: 'avg' | 'p90' | 'p95' | 'p99' */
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

/* Angka keseluruhan. better: arah yang baik ('up' / 'down'), null = hanya keterangan. */
export function summaryRows(a, b) {
  const per = (r, arr) => (secondsOf(r) ? sum(arr) / secondsOf(r) : 0);
  const row = (label, kind, better, get) => ({ label, kind, better, a: get(a), b: get(b) });
  return [
    row('Durasi', 'duration', null, (r) => secondsOf(r) * 1000),
    row('VU maksimum', 'count', null, (r) => r.statCards.vusMax),
    row('Total request', 'count', null, (r) => r.statCards.totalReqs),
    row('Rata-rata TPS', 'rate', 'up', (r) => per(r, r.series.tps)),
    row('Rata-rata RPS (sukses)', 'rate', 'up', (r) => per(r, r.series.rps)),
    row('Response time rata-rata', 'ms', 'down', (r) => r.statCards.avgDuration),
    row('Response time p90', 'ms', 'down', (r) => r.statCards.p90Duration),
    row('Response time p95', 'ms', 'down', (r) => r.statCards.p95Duration),
    row('Response time p99', 'ms', 'down', (r) => r.statCards.p99Duration),
    row('Request gagal', 'percent', 'down', (r) => r.statCards.errorPct),
    row('Check lolos', 'percent', 'up', (r) => r.statCards.checksSuccessRate),
  ];
}

/* Baik / buruk / netral untuk satu baris ringkasan. Persentase dinilai dari selisih poinnya. */
export function toneOf({ kind, better, a, b }, limit) {
  if (!better || a == null || b == null) return null;
  const diff = b - a;
  const matters = kind === 'percent' ? Math.abs(diff) >= 1 : Math.abs(change(a, b) ?? 0) >= limit && (kind !== 'ms' || Math.abs(diff) >= MIN_DIFF_MS);
  if (!matters) return null;
  return (diff > 0) === (better === 'up') ? 'good' : 'bad';
}

/* Hal yang membuat kedua test tidak setara, supaya angkanya tidak salah dibaca. */
export function caveats(a, b) {
  const out = [];
  const far = (x, y) => Math.abs(x - y) > 0.1 * Math.max(x, y);
  const [va, vb] = [a.statCards.vusMax, b.statCards.vusMax];
  if (far(va, vb)) out.push(`Jumlah VU berbeda (${va} dan ${vb}). Perubahan waktu respons bisa berasal dari bebannya, bukan dari aplikasinya.`);
  if (far(secondsOf(a), secondsOf(b))) out.push('Durasi kedua test berbeda. Pakai filter waktu untuk membandingkan rentang yang sama, mis. tanpa ramp-up.');
  return out;
}

/* Dua tampilan chart (buildChartView) → satu sumbu waktu berupa offset dari awal test.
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
