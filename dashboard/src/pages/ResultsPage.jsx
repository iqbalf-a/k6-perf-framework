import React from 'react';
import { postJson, uploadCsv } from '../lib/api.js';
import { autoGranularity, buildChartView } from '../lib/chartData.js';
import { fmt2, fmtDuration, fmtN, fmtSec, parseOffset } from '../lib/format.js';
import { BTN, BTN_OUTLINE, CARD, INPUT, LABEL, PANEL, PANEL_H2, cx, seriesColor } from '../lib/ui.js';
import { ChartPanel } from '../components/Chart.jsx';
import { DataTable } from '../components/DataTable.jsx';
import { Notice, PageHeader, Section } from '../components/common.jsx';

export const openPath = (filePath) => postJson('/api/parse-path', { filePath }).then((r) => ({ ...r, source: filePath }));

/* Hasil dimuat → analisa; belum ada → form muat CSV. */
export function ResultsPage({ result, setResult }) {
  return result
    ? <ResultsView key={result.id} base={result} setResult={setResult} />
    : <LoadPage onData={setResult} />;
}

function usePathLoader(onData) {
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState('');
  const load = async (request) => {
    if (loading) return;
    setLoading(true); setError('');
    try { onData(await request()); }
    catch (err) { setError(err.message); }
    finally { setLoading(false); }
  };
  return { loading, error, load };
}

function PathForm({ loader, className }) {
  const [path, setPath] = React.useState('');
  return (
    <form className={cx('flex gap-2 min-w-0', className)} onSubmit={(e) => { e.preventDefault(); if (path.trim()) loader.load(() => openPath(path.trim())); }}>
      <input className={cx(INPUT, 'font-mono')} aria-label="Path file CSV di komputer yang menjalankan dashboard" value={path}
        placeholder="D:\path\ke\hasil.csv" onChange={(e) => setPath(e.target.value)} />
      <button type="submit" className={BTN} disabled={loader.loading || !path.trim()}>{loader.loading ? 'Memuat…' : 'Muat'}</button>
    </form>
  );
}

const Code = ({ children }) => <code className="font-mono text-[11.5px] bg-accent-soft text-accent py-0.5 px-1.5 rounded">{children}</code>;

function LoadPage({ onData }) {
  const loader = usePathLoader(onData);
  const [drag, setDrag] = React.useState(false);
  return (
    <>
      <PageHeader eyebrow="Analisa Hasil" title="Results Dashboard"
        description="Muat file CSV hasil k6 untuk melihat TPS/RPS, latency, checks, dan detail per transaksi & API." />
      <section className={cx(PANEL, 'grid grid-cols-[minmax(240px,360px)_minmax(0,1fr)] gap-6 mb-4 max-[900px]:grid-cols-1')}>
        <div className={cx('relative grid place-content-center gap-1 min-h-[130px] border border-dashed rounded-lg text-center transition-colors focus-within:border-accent',
          drag ? 'border-accent bg-accent-soft' : 'border-border bg-code hover:border-accent')}>
          <input type="file" accept=".csv" aria-label="Upload CSV k6" disabled={loader.loading}
            onDragEnter={() => setDrag(true)} onDragLeave={() => setDrag(false)} onDrop={() => setDrag(false)}
            onChange={(e) => { const file = e.target.files?.[0]; e.target.value = ''; if (file) loader.load(() => uploadCsv(file)); }}
            className="absolute inset-0 w-full h-full opacity-0 cursor-pointer disabled:cursor-wait" />
          <strong className="text-head text-[13px]">{loader.loading ? 'Membaca CSV…' : 'Upload CSV k6'}</strong>
          <span className="text-muted text-[12px]">Klik atau seret file ke sini</span>
        </div>
        <div className="grid content-center gap-2.5">
          <span className="text-[12px] text-muted">File besar lebih cepat dibuka lewat path di komputer ini:</span>
          <PathForm loader={loader} />
          {loader.error && <Notice>{loader.error}</Notice>}
        </div>
      </section>
      <section className={PANEL}>
        <h2 className={PANEL_H2}>Cara mendapatkan CSV</h2>
        <ol className="m-0 pl-5 text-[12.5px] text-muted leading-[1.9] list-decimal">
          <li>Jalankan dari Run Test dengan Export CSV aktif, atau <Code>k6perf run -Scenario &lt;nama&gt; -Mode loadtest -Csv</Code>.</li>
          <li>File tersimpan di folder <Code>results/</Code> dan muncul di Run History.</li>
        </ol>
      </section>
    </>
  );
}

/* ─── Time filter ───────────────────────────────────────────────────────── */
function TimeFilter({ durationMs, active, granularity, loading, onApply }) {
  const [v, setV] = React.useState({ start: '', end: '', gran: '' });
  const [error, setError] = React.useState('');
  const field = (label, key, props) => (
    <label className="grid gap-1 text-[11.5px] text-muted">{label}
      <input className={cx(INPUT, '!w-[104px] !py-1')} value={v[key]} onChange={(e) => setV({ ...v, [key]: e.target.value })} {...props} />
    </label>
  );
  const submit = (e) => {
    e.preventDefault();
    const start = parseOffset(v.start), end = parseOffset(v.end);
    if (Number.isNaN(start) || Number.isNaN(end)) return setError('Format waktu: jj:mm:dd, mm:dd, atau detik. Contoh 0:01:30.');
    if ((start ?? 0) > durationMs) return setError(`Mulai melebihi durasi test (${fmtDuration(durationMs)}).`);
    if (end != null && end <= (start ?? 0)) return setError('Selesai harus setelah Mulai.');
    setError('');
    return onApply({ start, end, gran: Math.max(0, Math.floor(Number(v.gran) || 0)) });
  };
  const reset = () => { setV({ start: '', end: '', gran: '' }); setError(''); onApply({ start: null, end: null, gran: 0 }); };
  return (
    <form onSubmit={submit} className={cx(CARD, 'py-3 px-5')}>
      <div className="flex items-end gap-3 flex-wrap">
        {field('Mulai', 'start', { placeholder: '0:00:00' })}
        {field('Selesai', 'end', { placeholder: 'jj:mm:dd' })}
        {field('Granularity (s)', 'gran', { type: 'number', min: 1, placeholder: `auto (${granularity})` })}
        <button type="submit" className={BTN} disabled={loading}>{loading ? 'Menghitung…' : 'Terapkan'}</button>
        <button type="button" className={cx(BTN_OUTLINE, 'py-[7px]')} onClick={reset} disabled={loading}>Reset</button>
        <span className="ml-auto text-[12px] text-muted self-center">
          {active && <strong className="text-accent font-medium">Rentang difilter · </strong>}Durasi test {fmtDuration(durationMs)}
        </span>
      </div>
      {error && <Notice className="mt-3">{error}</Notice>}
    </form>
  );
}

function StatCard({ label, value, sub, tone = 'text-head' }) {
  return (
    <div className="border border-border rounded-xl bg-surface py-4 px-5 min-w-0">
      <span className="block text-muted text-[12px]">{label}</span>
      <strong className={cx('block mt-1.5 mb-1 text-[25px] font-semibold tracking-tight leading-tight', tone)}>{value}</strong>
      <small className="block text-faint text-[12px]">{sub}</small>
    </div>
  );
}

const CHART_GRID = 'grid grid-cols-2 gap-4 max-[1100px]:grid-cols-[minmax(0,1fr)]';
const BAD = 'rgb(var(--bad))';

const text = (key, label, className) => ({ key, label, className: className && (() => className) });
const count = (key, label, className) => ({ key, label, format: fmtN, className });
const rate2 = (key, label) => ({ key, label, format: fmt2, csv: fmt2 });
const sec = (key, label) => ({ key, label: `${label} (s)`, format: fmtSec, csv: fmtSec });
const redIfAny = (v) => (v > 0 ? 'text-bad font-semibold' : '');
const LATENCY = [sec('min', 'Min'), sec('avg', 'Avg'), sec('max', 'Max'), sec('p90', 'p90'), sec('p95', 'p95'), sec('p99', 'p99'),
  count('success', 'Success'), count('error', 'Error', redIfAny), count('sample', 'Sample'),
  { key: 'successRate', label: 'Rate', format: (v) => `${v}%`, csv: (v) => `${v}%` }];
const NAME = 'text-head font-medium';
const COLS = {
  tx: [text('transaction', 'Transaction', NAME), ...LATENCY],
  api: [text('transaction', 'Transaction', 'text-muted'), text('api', 'API', NAME), ...LATENCY],
  tps: [text('tx', 'Transaction', NAME), rate2('min', 'Min TPS'), rate2('avg', 'Avg TPS'), rate2('max', 'Max TPS')],
  rps: [text('tx', 'Transaction', 'text-muted'), text('api', 'API', NAME), rate2('min', 'Min RPS'), rate2('avg', 'Avg RPS'), rate2('p90', 'p90 RPS'), rate2('max', 'Max RPS')],
  checks: [text('check', 'Check', NAME), count('pass', 'Pass'), count('fail', 'Fail', redIfAny), count('total', 'Total'),
    { key: 'rate', label: 'Pass rate', format: (v) => `${v}%`, csv: (v) => `${v}%` }],
};

/* Urutan nama berdasar total waktu yang dihabiskan → warna & prioritas legend.
   Dihitung dari data penuh, jadi warna tidak berubah saat filter dipakai. */
function rankBy(rows, key) {
  const w = new Map();
  rows.forEach((r) => w.set(r[key], (w.get(r[key]) || 0) + r.avg * r.sample));
  return [...w.entries()].sort((a, b) => b[1] - a[1]).map(([name]) => name);
}

function ResultsView({ base, setResult }) {
  const [filter, setFilter] = React.useState({ data: base, active: false, gran: 0 });
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState('');
  const loader = usePathLoader(setResult);
  const { data, active } = filter;
  const { statCards: sc, timeRange } = data;
  const origin = base.timeRange.start;
  const gran = filter.gran || autoGranularity(timeRange.end - timeRange.start);

  const apply = async ({ start, end, gran: g }) => {
    if (start == null && end == null) { setError(''); return setFilter({ data: base, active: false, gran: g }); }
    setLoading(true); setError('');
    const range = { from: origin + (start ?? 0), ...(end != null && { to: origin + end }) };
    try {
      let next;
      try { next = await postJson('/api/analyze', { id: base.id, ...range }); }
      catch (err) {
        // Server sudah melepas datanya dari memori (lama tidak dipakai) → baca ulang.
        if (err.status !== 410 || !base.source) throw err;
        next = await postJson('/api/analyze', { id: (await openPath(base.source)).id, ...range });
      }
      if (next.buckets.length === 0) setError('Tidak ada data di rentang waktu itu.');
      else setFilter({ data: next, active: true, gran: g });
    } catch (err) { setError(err.message); }
    finally { setLoading(false); }
    return undefined;
  };

  const ranks = React.useMemo(() => ({ tx: rankBy(base.txTable, 'transaction'), api: rankBy(base.apiTable, 'api') }), [base]);
  const charts = React.useMemo(() => {
    const view = buildChartView(data, gran);
    const one = (label, values, color, extra) => [{ label, data: values, color: seriesColor(color), ...extra }];
    const many = (map, names) => names.map((label, i) => ({ label, data: map[label], color: seriesColor(i) })).filter((s) => s.data);
    // Tanpa nama transaksi/API (script di luar framework) → tampilkan rata-rata keseluruhan.
    const orAll = (list, label, values) => (list.length ? list : one(label, values, 0));
    return {
      times: view.times,
      overview: [...one('VUs', view.vus, 0), ...one('RPS', view.rps, 2), { label: 'Errors/s', data: view.errors, color: BAD }],
      vus: one('VUs', view.vus, 0, { stepped: true }),
      tps: one('TPS', view.tps, 0), rps: one('RPS', view.rps, 2),
      tpsByTx: orAll(many(view.tpsByTx, ranks.tx), 'TPS', view.tps),
      rpsByApi: orAll(many(view.rpsByApi, ranks.api), 'RPS', view.rps),
      trxRt: orAll(many(view.trxRtByTx, ranks.tx), 'Rata-rata', view.trxRt),
      apiRt: orAll(many(view.apiRtByApi, ranks.api), 'Rata-rata', view.apiRt),
      checks: one('Pass rate', view.checks, 5),
    };
  }, [data, gran, ranks]);

  const chart = (title, series, props) => <ChartPanel title={title} times={charts.times} origin={origin} series={series} {...props} />;

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
      <header className="flex items-center gap-x-5 gap-y-3 flex-wrap">
        <div className="min-w-0 mr-auto">
          <h1 className="m-0 text-[20px] font-bold tracking-[-.02em] text-head break-all">{base.statCards.testid || 'Hasil test'}</h1>
          <p className="m-0 mt-1 text-[12px] text-muted">
            {fmtN(base.totalRows)} data metrik · {fmtDuration(base.timeRange.end - origin)} · dimuat dalam {(base.loadTiming.totalMs / 1000).toFixed(1)}s
          </p>
        </div>
        <PathForm loader={loader} className="w-[360px] max-w-full" />
        <button type="button" onClick={() => setResult(null)} className={cx(BTN_OUTLINE, 'py-[7px]')}>Tutup hasil</button>
      </header>
      {loader.error && <Notice>{loader.error}</Notice>}
      <TimeFilter durationMs={base.timeRange.end - origin} active={active} granularity={gran} loading={loading} onApply={apply} />
      {error && <Notice>{error}</Notice>}

      <div className={cx('grid grid-cols-[minmax(0,1fr)] gap-2 transition-opacity', loading && 'opacity-60')}>
        <Section title="Performance Overview">
          <div className="grid grid-cols-4 gap-4 max-[1100px]:grid-cols-2">
            <StatCard label="Total requests" value={fmtN(sc.totalReqs)} sub={`Maks ${fmtN(sc.vusMax)} VU`} />
            <StatCard label="Success" value={fmtN(sc.successReqs)} sub={`${sc.totalReqs ? (100 - sc.errorPct).toFixed(2) : '0.00'}% dari total`} />
            <StatCard label="Errors" value={fmtN(sc.errorReqs)} sub={`${sc.errorPct}% dari total`} tone={sc.errorReqs > 0 ? 'text-bad' : 'text-head'} />
            <StatCard label="Checks" value={sc.checksSuccessRate == null ? '-' : `${sc.checksSuccessRate}%`} sub={sc.checksSuccessRate == null ? 'tidak ada check' : 'check lolos'}
              tone={sc.checksSuccessRate == null ? 'text-head' : sc.checksSuccessRate >= 99 ? 'text-good' : 'text-bad'} />
            <StatCard label="Peak TPS" value={fmtN(sc.peakTps)} sub="transaksi per detik" />
            <StatCard label="Peak RPS" value={fmtN(sc.peakRps)} sub="request sukses per detik" />
            <StatCard label="Avg response time" value={`${fmtSec(sc.avgDuration)} s`} sub="semua request HTTP" />
            <StatCard label="p95 response time" value={`${fmtSec(sc.p95Duration)} s`} sub={`p99 ${fmtSec(sc.p99Duration)} s`} />
          </div>
          <div className={CHART_GRID}>
            {chart('VUs · RPS · Errors', charts.overview)}
            {chart('VU Progression', charts.vus, { digits: 0 })}
          </div>
        </Section>

        <Section title="TPS · RPS · Response Time">
          <div className={CHART_GRID}>
            {chart('TPS Overall', charts.tps)}
            {chart('RPS Overall', charts.rps)}
            {chart('TPS by Transaction', charts.tpsByTx)}
            {chart('RPS by API', charts.rpsByApi)}
            {chart('Transaction Response Time', charts.trxRt, { unit: ' s', digits: 3 })}
            {chart('API Response Time', charts.apiRt, { unit: ' s', digits: 3 })}
          </div>
          {data.tpsTable.length > 0 && <DataTable title="TPS Summary" columns={COLS.tps} rows={data.tpsTable} file="tps-summary.csv" initialSort="avg" />}
          {data.rpsTable.length > 0 && <DataTable title="RPS Summary" columns={COLS.rps} rows={data.rpsTable} file="rps-summary.csv" initialSort="avg" />}
        </Section>

        {data.checksTable.length > 0 && (
          <Section title="Checks" defaultOpen={false} badge={data.checksTable.length}>
            <div className={CHART_GRID}>
              <DataTable title="Checks" columns={COLS.checks} rows={data.checksTable} file="checks.csv" initialSort="fail" />
              {chart('Checks Pass Rate', charts.checks, { unit: '%', digits: 1 })}
            </div>
          </Section>
        )}

        <Section title="Run Result">
          <DataTable title="Transactions" columns={COLS.tx} rows={data.txTable} file="transactions.csv" initialSort="p90" searchKey="transaction" searchHint="Cari transaksi…" />
          <DataTable title="APIs" columns={COLS.api} rows={data.apiTable} file="apis.csv" initialSort="p90" searchKey="api" searchHint="Cari API…" filterKey="transaction" filterHint="Semua transaksi" />
        </Section>
      </div>
    </div>
  );
}
