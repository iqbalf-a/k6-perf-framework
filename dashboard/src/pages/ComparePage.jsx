import React from 'react';
import { getJson } from '../lib/api.js';
import { autoGranularity, buildChartView } from '../lib/chartData.js';
import { alignViews, caveats, change, compareRows, MIN_DIFF_MS, MIN_SAMPLE, rankOf, STATUS, summaryRows, toneOf } from '../lib/compare.js';
import { fmt2, fmtDuration, fmtN, fmtSec } from '../lib/format.js';
import { BTN, BTN_OUTLINE, CARD, cx, EYEBROW, LABEL, PANEL, PANEL_H2R, SELECT, seriesColor } from '../lib/ui.js';
import { ChartPanel } from '../components/Chart.jsx';
import { DataTable } from '../components/DataTable.jsx';
import { TimeFilter } from '../components/TimeFilter.jsx';
import { Notice, PageHeader, Segmented } from '../components/common.jsx';
import { analyzeRange, openPath } from './ResultsPage.jsx';

const METRICS = [['avg', 'Avg'], ['p90', 'p90'], ['p95', 'p95'], ['p99', 'p99']];
const TONE = { slower: 'text-bad font-semibold', error: 'text-bad font-semibold', faster: 'text-good font-semibold', few: 'text-warn' };
const NAMES = ['Acuan', 'Pembanding'];
const signed = (v, digits = 1) => (v == null ? '-' : `${v > 0 ? '+' : ''}${v.toFixed(digits)}`);
const FORMAT = {
  duration: fmtDuration, count: fmtN, rate: fmt2, ms: (v) => `${fmtSec(v)} s`, percent: (v) => (v == null ? '-' : `${fmt2(v)}%`),
};
const label = (name) => name.replace(/\.csv$/i, '');

/* Bandingkan dua CSV hasil test. pair = { a, b } path file; hasil = { a, b } data yang
   sudah dimuat. Keduanya disimpan di App supaya tidak hilang saat pindah halaman. */
export function ComparePage({ state, setState }) {
  const [files, setFiles] = React.useState(null);
  const [error, setError] = React.useState('');
  const [loading, setLoading] = React.useState(false);
  const { a = '', b = '', data } = state;

  React.useEffect(() => { getJson('/api/results').then((d) => setFiles(d.results)).catch((e) => { setFiles([]); setError(e.message); }); }, []);

  const load = async (next = { a, b }) => {
    setLoading(true); setError('');
    try {
      const [ra, rb] = await Promise.all([openPath(next.a), openPath(next.b)]);
      for (const [r, n] of [[ra, 'acuan'], [rb, 'pembanding']]) if (!r.buckets.length) throw new Error(`File ${n} tidak berisi data metrik.`);
      setState({ ...next, data: { a: ra, b: rb } });
    } catch (e) { setError(e.message); }
    finally { setLoading(false); }
  };
  // Dibuka dari Run History dengan dua file terpilih → langsung dimuat.
  React.useEffect(() => { if (a && b && !data) load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const pick = (key, title, other) => (
    <label className={LABEL}>{title}
      <select className={cx(SELECT, 'font-mono')} value={state[key] || ''} onChange={(e) => setState({ a, b, [key]: e.target.value })} disabled={loading}>
        <option value="">Pilih hasil test…</option>
        {files?.map((f) => <option key={f.path} value={f.path} disabled={f.path === other}>{label(f.name)}</option>)}
      </select>
    </label>
  );
  return (
    <>
      <PageHeader title="Bandingkan" description="Lihat apa yang berubah antara dua hasil test, mis. sebelum dan sesudah perbaikan." />
      <section className={cx(PANEL, 'grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)_auto] gap-3 items-end mb-4')}>
        {pick('a', 'Acuan (sebelum)', b)}
        <button type="button" className={cx(BTN_OUTLINE, 'h-[35px]')} aria-label="Tukar acuan dan pembanding" title="Tukar" disabled={loading || !a || !b}
          onClick={() => setState({ a: b, b: a, data: data && { a: data.b, b: data.a } })}>⇄</button>
        {pick('b', 'Pembanding (sesudah)', a)}
        <button type="button" className={cx(BTN, 'h-[35px]')} onClick={() => load()} disabled={loading || !a || !b || Boolean(data)}>{loading ? 'Memuat…' : 'Bandingkan'}</button>
        {files && files.length < 2 && <p className="m-0 col-span-4 text-[12.5px] text-muted">Butuh minimal dua CSV di folder results/. Jalankan test dengan Export CSV aktif.</p>}
      </section>
      {error && <Notice className="mb-4">{error}</Notice>}
      {data && <Comparison key={`${data.a.id}|${data.b.id}`} base={data} />}
    </>
  );
}

function Comparison({ base }) {
  const [filter, setFilter] = React.useState({ a: base.a, b: base.b, active: false, gran: 0 });
  const [metric, setMetric] = React.useState('p90');
  const [limit, setLimit] = React.useState(10);
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState('');
  const { a, b } = filter;
  const lengthOf = (r) => r.timeRange.end - r.timeRange.start;
  const gran = filter.gran || autoGranularity(Math.max(lengthOf(a), lengthOf(b)));

  // Rentang dihitung dari awal masing-masing test.
  const apply = async ({ start, end, gran: g }) => {
    if (start == null && end == null) { setError(''); setFilter({ ...base, active: false, gran: g }); return; }
    setLoading(true); setError('');
    try {
      const [na, nb] = await Promise.all([analyzeRange(base.a, start, end), analyzeRange(base.b, start, end)]);
      if (!na.buckets.length || !nb.buckets.length) setError(`Tidak ada data ${na.buckets.length ? 'pembanding' : 'acuan'} di rentang waktu itu.`);
      else setFilter({ a: na, b: nb, active: true, gran: g });
    } catch (e) { setError(e.message); }
    finally { setLoading(false); }
  };

  const tx  = React.useMemo(() => compareRows(a.txTable, b.txTable, ['transaction'], metric, limit), [a, b, metric, limit]);
  const api = React.useMemo(() => compareRows(a.apiTable, b.apiTable, ['transaction', 'api'], metric, limit), [a, b, metric, limit]);
  const charts = React.useMemo(() => {
    const { times, pick } = alignViews(buildChartView(a, gran), base.a.timeRange.start, buildChartView(b, gran), base.b.timeRange.start, gran);
    const two = (get) => pick(get).map((data, i) => ({ label: NAMES[i], data, color: seriesColor(i) }));
    return { times, trxRt: two((v) => v.trxRt), apiRt: two((v) => v.apiRt), tps: two((v) => v.tps), rps: two((v) => v.rps), errors: two((v) => v.errors), vus: two((v) => v.vus) };
  }, [a, b, base, gran]);
  const chart = (title, key, props) => <ChartPanel title={title} times={charts.times} origin={0} clock={false} series={charts[key]} {...props} />;

  const name = METRICS.find(([k]) => k === metric)[1];
  const sec = (key, text) => ({ key, label: `${text} (s)`, format: fmtSec, csv: fmtSec });
  const pct = (key, text, cls) => ({ key, label: text, format: (v) => (v == null ? '-' : `${fmt2(v)}%`), csv: (v) => (v == null ? '' : fmt2(v)), className: cls });
  const num = (key, text) => ({ key, label: text, format: fmtN });
  const columns = (first) => [
    ...first,
    { key: 'statusText', label: 'Hasil', className: (v, r) => cx('whitespace-nowrap', TONE[r.status] || 'text-muted') },
    sec('a', `${name} acuan`), sec('b', `${name} pembanding`),
    { key: 'diff', label: 'Selisih (s)', format: (v) => (v == null ? '-' : signed(v / 1000, 3)), csv: (v) => (v == null ? '' : (v / 1000).toFixed(3)) },
    { key: 'pct', label: 'Perubahan', format: (v) => (v == null ? '-' : `${signed(v)}%`), csv: (v) => (v == null ? '' : v.toFixed(1)), className: (v, r) => (['slower', 'faster'].includes(r.status) ? TONE[r.status] : '') },
    pct('errA', 'Error acuan'), pct('errB', 'Error pembanding', (v, r) => (r.status === 'error' ? TONE.error : '')),
    num('sampleA', 'Sampel acuan'), num('sampleB', 'Sampel pembanding'),
  ];
  const text = (key, title, className) => ({ key, label: title, className: () => className });
  const named = (rows) => rows.map((r) => ({ ...r, statusText: STATUS[r.status], rank: rankOf(r) }));
  const NAME = 'text-head font-medium';

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
      <TimeFilter durationMs={Math.max(lengthOf(base.a), lengthOf(base.b))} active={filter.active} granularity={gran} loading={loading} onApply={apply} />
      {error && <Notice>{error}</Notice>}
      {caveats(a, b).map((c) => <Notice key={c} tone="warn">{c}</Notice>)}

      <div className={cx('grid grid-cols-[minmax(0,1fr)] gap-4 transition-opacity', loading && 'opacity-60')}>
        <div className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] gap-4 items-start max-[1100px]:grid-cols-[minmax(0,1fr)]">
          <Verdict tx={tx} metric={metric} setMetric={setMetric} limit={limit} setLimit={setLimit} name={name} />
          <Summary rows={summaryRows(a, b)} limit={limit} />
        </div>
        <DataTable title="Transaksi" columns={columns([text('transaction', 'Transaksi', NAME)])} rows={named(tx)} file="perbandingan-transaksi.csv" initialSort="rank" searchKey="transaction" searchHint="Cari transaksi…" filterKey="statusText" filterHint="Semua hasil" />
        <div className="grid grid-cols-2 gap-4 max-[1100px]:grid-cols-[minmax(0,1fr)]">
          {chart('Transaction Response Time', 'trxRt', { unit: ' s', digits: 3 })}
          {chart('API Response Time', 'apiRt', { unit: ' s', digits: 3 })}
          {chart('TPS', 'tps')}
          {chart('RPS', 'rps')}
          {chart('Errors/s', 'errors')}
          {chart('VUs', 'vus', { digits: 0 })}
        </div>
        <DataTable title="API" columns={columns([text('transaction', 'Transaksi', 'text-muted'), text('api', 'API', NAME)])} rows={named(api)} file="perbandingan-api.csv" initialSort="rank" searchKey="api" searchHint="Cari API…" filterKey="statusText" filterHint="Semua hasil" />
      </div>
    </div>
  );
}

/* Kesimpulan per transaksi, dan aturan yang dipakai untuk menilainya. */
function Verdict({ tx, metric, setMetric, limit, setLimit, name }) {
  const count = (s) => tx.filter((r) => r.status === s).length;
  const rows = Object.keys(STATUS).map((s) => [s, count(s)]).filter(([s, n]) => n > 0 || ['slower', 'faster', 'error'].includes(s));
  return (
    <section className={cx(PANEL, 'grid gap-4')}>
      <h2 className={PANEL_H2R}>Hasil per transaksi</h2>
      <ul className="m-0 p-0 list-none grid gap-1.5" aria-label="Jumlah transaksi per hasil">
        {rows.map(([s, n]) => (
          <li key={s} className="flex items-baseline justify-between gap-3 text-[12.5px]">
            <span className="text-text">{STATUS[s]}</span>
            <span className={cx('tabular-nums', n > 0 ? TONE[s] || 'text-text' : 'text-faint')}>{n} transaksi</span>
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2.5 border-t border-border pt-4">
        <span className="flex items-center gap-2"><span className={EYEBROW}>Ukuran</span><Segmented label="Ukuran" value={metric} options={METRICS} onChange={setMetric} /></span>
        <span className="flex items-center gap-2"><span className={EYEBROW}>Batas</span><Segmented label="Batas perubahan" value={limit} options={[[5, '5%'], [10, '10%'], [20, '20%']]} onChange={setLimit} /></span>
      </div>
      <p className="m-0 text-[11.5px] text-faint leading-relaxed">
        Lebih lambat atau cepat = {name} berubah minimal {limit}% dan {MIN_DIFF_MS} ms. Error naik = bertambah minimal 1 poin persen. Transaksi dengan kurang dari {MIN_SAMPLE} sampel tidak dinilai.
      </p>
    </section>
  );
}

function Summary({ rows, limit }) {
  const th = cx(EYEBROW, 'py-2.5 px-4 border-b border-border text-right');
  const td = 'py-2 px-4 border-b border-border-soft text-right tabular-nums';
  const COLOR = { good: 'text-good font-semibold', bad: 'text-bad font-semibold' };
  return (
    <section className={cx(CARD, 'overflow-hidden')}>
      <table className="w-full border-collapse text-[12.5px]">
        <caption className="sr-only">Ringkasan perbandingan</caption>
        <thead><tr><th className={cx(th, '!text-left')}>Keseluruhan</th>{NAMES.map((n) => <th key={n} className={th}>{n}</th>)}<th className={th}>Perubahan</th></tr></thead>
        <tbody>
          {rows.map((r) => {
            const diff = r.a == null || r.b == null ? null : r.b - r.a;
            const shown = r.kind === 'percent' ? diff != null && `${signed(diff, 2)} poin` : change(r.a, r.b) != null && `${signed(change(r.a, r.b))}%`;
            const tone = toneOf(r, limit);
            return (
              <tr key={r.label}>
                <th scope="row" className="py-2 px-4 border-b border-border-soft text-left font-normal text-text">{r.label}</th>
                <td className={td}>{FORMAT[r.kind](r.a)}</td><td className={td}>{FORMAT[r.kind](r.b)}</td>
                <td className={cx(td, COLOR[tone] || 'text-muted')}>{shown || '-'}{tone && <span className="sr-only"> {tone === 'good' ? 'membaik' : 'memburuk'}</span>}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </section>
  );
}
