import React from 'react';
import { autoGranularity, buildChartView } from '../lib/chartData.js';
import { alignViews, caveats, change, compareRows, MIN_DIFF_MS, MIN_SAMPLE, rankOf, secondsOf, STATUS, summaryRows, toneOf } from '../lib/compare.js';
import { fmt2, fmtDay, fmtDuration, fmtMs, fmtN, fmtOffset, fmtPct, parseOffset } from '../lib/format.js';
import { analyzeRange, lengthOf, openPath } from '../lib/results.js';
import { reportHtml } from '../lib/report.js';
import { system } from '../lib/runs.js';
import { BTN_ICON, BTN_OUTLINE, cx, download, SELECT, seriesColor } from '../lib/ui.js';
import { ChartPanel } from '../components/Chart.jsx';
import { DataTable } from '../components/DataTable.jsx';
import { Icon } from '../components/Icon.jsx';
import { Kpis } from '../components/Kpis.jsx';
import { describeResult } from '../components/Lists.jsx';
import { Empty, FormDialog, Main, Messages, Notice, Panel, Segmented, Tabs, TextInput } from '../components/common.jsx';

const BAD = 'rgb(var(--bad))';
const NO_RANGE = { start: null, end: null, gran: 0 };
const signed = (v, digits = 1) => (v == null ? '-' : `${v > 0 ? '+' : ''}${v.toFixed(digits)}`);
const sum = (arr) => arr.reduce((s, v) => s + (v || 0), 0);

// ── Kolom tabel ──────────────────────────────────────────────────────────────
const text = (key, label, className) => ({ key, label, className: className && (() => className) });
const count = (key, label, className) => ({ key, label, format: fmtN, className });
const rate2 = (key, label) => ({ key, label, format: fmt2, csv: fmt2 });
const ms = (key, label) => ({ key, label, csvLabel: `${label} (ms)`, format: fmtMs, csv: (v) => (v == null ? '' : Number(v).toFixed(1)) });
const redIfAny = (v) => (v > 0 ? 'text-bad font-semibold' : 'text-muted');
const percent = (key, label) => ({ key, label, format: (v) => `${v}%`, csv: (v) => `${v}%` });
const LATENCY = [ms('min', 'Min'), ms('avg', 'Rata-rata'), ms('max', 'Maks'), ms('p90', 'p90'), ms('p95', 'p95'), ms('p99', 'p99'),
  count('success', 'Sukses'), count('error', 'Gagal', redIfAny), count('sample', 'Jumlah'), percent('successRate', 'Sukses %')];
const NAME = 'text-head font-medium';
const COLS = {
  tx: [text('transaction', 'Transaksi', NAME), ...LATENCY],
  api: [text('api', 'API', NAME), text('transaction', 'Transaksi', 'text-muted'), ...LATENCY],
  tps: [text('tx', 'Transaksi', NAME), rate2('min', 'TPS min'), rate2('avg', 'TPS rata-rata'), rate2('max', 'TPS maks')],
  rps: [text('api', 'API', NAME), text('tx', 'Transaksi', 'text-muted'), rate2('min', 'RPS min'), rate2('avg', 'RPS rata-rata'), rate2('p90', 'RPS p90'), rate2('max', 'RPS maks')],
  checks: [text('check', 'Check', NAME), count('pass', 'Lolos'), count('fail', 'Gagal', redIfAny), count('total', 'Jumlah'), percent('rate', 'Lolos %')],
};

/* Urutan nama berdasar total waktu yang dihabiskan → warna & prioritas legenda.
   Dihitung dari data penuh, jadi warna tidak berubah saat filter dipakai. */
function rankBy(rows, key) {
  const w = new Map();
  rows.forEach((r) => w.set(r[key], (w.get(r[key]) || 0) + r.avg * r.sample));
  return [...w.entries()].sort((a, b) => b[1] - a[1]).map(([name]) => name);
}

/* Satu hasil test. item = baris /api/results (dibaca dari path-nya); data = CSV yang
   di-upload. Acuan (hasil lain) dan rentang waktu berlaku untuk semua bagian. */
export function ResultView({ tabs, active, item, data, name, list, onReference, onLoaded }) {
  const [base, setBase] = React.useState(data || null);
  const [ref, setRef] = React.useState(null);             // { name, label, base }
  const [range, setRange] = React.useState(NO_RANGE);
  const [view, setView] = React.useState(null);           // { a?: acuan, b: hasil ini } menurut rentang
  const [section, setSection] = React.useState('summary');
  const [table, setTable] = React.useState('tx');
  const [metric, setMetric] = React.useState('p95');
  const [limit, setLimit] = React.useState(10);
  const [loading, setLoading] = React.useState('');
  const [error, setError] = React.useState('');
  const [picking, setPicking] = React.useState(false);

  /* Semua perubahan lewat sini: muat yang diperlukan, lalu ganti tampilannya sekaligus. */
  const show = async (label, { nextBase = base, nextRef = ref, nextRange = range }) => {
    setLoading(label); setError('');
    try {
      const b0 = typeof nextBase === 'function' ? await nextBase() : nextBase;
      const r0 = nextRef && !nextRef.base ? { ...nextRef, base: await openPath(nextRef.path) } : nextRef;
      if (r0 && !r0.base.buckets.length) throw new Error('File acuan tidak berisi data metrik.');
      const filtered = nextRange.start != null || nextRange.end != null;
      const [b, a] = filtered ? await Promise.all([analyzeRange(b0, nextRange), r0 && analyzeRange(r0.base, nextRange)]) : [b0, r0?.base];
      if (filtered && (!b.buckets.length || (a && !a.buckets.length))) throw new Error(`Tidak ada data ${b.buckets.length ? 'acuan ' : ''}di rentang waktu itu.`);
      setBase(b0); setRef(r0); setRange(nextRange); setView({ a, b });
      onReference(r0?.name);
    } catch (e) { setError(e.message); }
    finally { setLoading(''); }
  };
  const load = () => show('Membaca CSV…', { nextBase: data || (() => openPath(item.path).then((r) => { onLoaded(); return r; })) });
  React.useEffect(() => { if (active && !view && !loading) load(); }, [active]); // eslint-disable-line react-hooks/exhaustive-deps
  React.useEffect(() => { if (active) system.set({ path: item ? `results/${item.name}` : `${name}.csv` }); }, [active, item, name]);

  const pickRef = (value) => { const r = list.find((x) => x.name === value); show('Memuat acuan…', { nextRef: r ? { name: r.name, path: r.path, label: fmtDay(r.mtime) } : null }); };
  const origin = base?.timeRange.start;
  const duration = base ? Math.max(lengthOf(base), ref?.base ? lengthOf(ref.base) : 0) : 0;
  const applyRange = (form) => {
    const start = parseOffset(form.get('start')), end = parseOffset(form.get('end'));
    if (Number.isNaN(start) || Number.isNaN(end)) throw new Error('Format waktu: jj:mm:dd, mm:dd, atau detik. Contoh 0:01:30.');
    if ((start ?? 0) > duration) throw new Error(`Mulai melebihi durasi test (${fmtDuration(duration)}).`);
    if (end != null && end <= (start ?? 0)) throw new Error('Selesai harus setelah Mulai.');
    setPicking(false);
    show('Menghitung ulang…', { nextRange: { start, end, gran: Math.max(0, Math.floor(Number(form.get('gran')) || 0)) } });
  };

  const { a, b } = view || {};
  const gran = range.gran || (b ? autoGranularity(Math.max(lengthOf(b), a ? lengthOf(a) : 0)) : 1);
  const ranks = React.useMemo(() => (base ? { tx: rankBy(base.txTable, 'transaction'), api: rankBy(base.apiTable, 'api') } : null), [base]);
  const charts = React.useMemo(() => {
    if (!b) return null;
    const v = buildChartView(b, gran);
    const many = (map, names) => names.map((label, i) => ({ label, data: map[label], color: seriesColor(i) })).filter((s) => s.data);
    const one = (label, values, color, extra) => [{ label, data: values, color: seriesColor(color), ...extra }];
    if (a) {
      const { times, pick } = alignViews(buildChartView(a, gran), ref.base.timeRange.start, v, origin, gran);
      const two = (get, extra) => { const [da, db] = pick(get); return [{ label: 'Hasil ini', data: db, color: seriesColor(0), ...extra }, { label: `Acuan ${ref.label}`, data: da, color: seriesColor(1), dash: true, ...extra }]; };
      return { times, origin: 0, trxRt: two((x) => x.trxRt), apiRt: two((x) => x.apiRt), tps: two((x) => x.tps), rps: two((x) => x.rps), errors: two((x) => x.errors), vus: two((x) => x.vus, { stepped: true }) };
    }
    // Tanpa nama transaksi/API (script di luar framework) → tampilkan rata-rata keseluruhan.
    const orAll = (series, label, values) => (series.length ? series : one(label, values, 0));
    return {
      times: v.times, origin,
      trxRt: orAll(many(v.trxRtByTx, ranks.tx), 'Rata-rata', v.trxRt), apiRt: orAll(many(v.apiRtByApi, ranks.api), 'Rata-rata', v.apiRt),
      rate: [...one('TPS', v.tps, 0), ...one('RPS', v.rps, 1)],
      tps: orAll(many(v.tpsByTx, ranks.tx), 'TPS', v.tps), rps: orAll(many(v.rpsByApi, ranks.api), 'RPS', v.rps),
      errors: [{ label: 'Gagal per detik', data: v.errors, color: BAD }], vus: one('VU', v.vus, 0, { stepped: true }), checks: one('Check lolos', v.checks, 0),
    };
  }, [a, b, ref, origin, gran, ranks]);
  const chart = (title, key, props) => <ChartPanel key={key} title={title} times={charts.times} origin={charts.origin} clock={!a} series={charts[key]} {...props} />;
  const compared = React.useMemo(() => (a ? { tx: compareRows(a.txTable, b.txTable, ['transaction'], metric, limit), api: compareRows(a.apiTable, b.apiTable, ['transaction', 'api'], metric, limit) } : null), [a, b, metric, limit]);

  // Satu file HTML dengan angka yang sedang tampil: rentang waktu dan acuannya ikut.
  const saveReport = () => {
    const by = (rows, key) => [...rows].sort((x, y) => (y[key] ?? 0) - (x[key] ?? 0)), sc = b.statCards;
    const plot = (title, key, props) => ({ title, times: charts.times, origin: charts.origin, series: charts[key], ...props }), rt = { digits: 0, unit: ' ms' };
    const html = reportHtml({
      title: sc.testid || name,
      lines: [
        [item?.scenario && `Scenario ${item.scenario}`, item?.mode, item?.summary?.by && `dijalankan ${item.summary.by.name}`].filter(Boolean).join(', '),
        `Mulai ${new Date(origin).toLocaleString('id-ID', { dateStyle: 'long', timeStyle: 'short' })}, durasi ${fmtDuration(lengthOf(base))}${range.start != null || range.end != null ? `. Yang dihitung: ${fmtOffset(range.start ?? 0)} sampai ${range.end == null ? 'selesai' : fmtOffset(range.end)}` : ''}`,
        a && `Dibandingkan dengan hasil ${ref.label}. Perubahan di bawah ${limit}% dianggap setara.`,
      ].filter(Boolean),
      notes: [...(item?.running ? ['Test masih berjalan saat laporan ini dibuat, jadi angkanya belum final.'] : []), ...(a ? caveats(a, b) : [])],
      kpis: kpis(a, b, limit),
      charts: [plot('Response time transaksi, rata-rata', 'trxRt', rt), plot('Response time API, rata-rata', 'apiRt', rt), ...(a ? [plot('Transaksi per detik', 'tps'), plot('Request sukses per detik', 'rps')] : [plot('Throughput per detik', 'rate'), plot('Transaksi per detik, tiap transaksi', 'tps')]), plot('Request gagal per detik', 'errors'), plot('VU aktif', 'vus', { digits: 0 })],
      tables: [
        ...(a ? [{ title: 'Transaksi dibanding acuan', columns: compareColumns('tx', metric), rows: by(compared.tx.map(withText), 'rank') }] : []),
        { title: 'Transaksi', columns: COLS.tx, rows: by(b.txTable, 'p95') }, { title: 'API', columns: COLS.api, rows: by(b.apiTable, 'p95') }, { title: 'Checks', columns: COLS.checks, rows: by(b.checksTable, 'fail') },
      ],
    });
    download([html], 'text/html', `${name}-laporan.html`);
  };

  const others = list.filter((r) => r.name !== item?.name && !r.running);
  const filtered = range.start != null || range.end != null;
  const actions = (
    <>
      {loading && <span role="status" className="text-muted whitespace-nowrap">{loading}</span>}
      <label className="flex items-center gap-2 text-muted whitespace-nowrap">Bandingkan dengan
        <select className={cx(SELECT, '!h-8 !w-[250px]')} value={ref?.name || ''} disabled={!base || Boolean(loading)} onChange={(e) => pickRef(e.target.value)}>
          <option value="">{others.length ? 'Tidak dibandingkan' : 'Belum ada hasil lain'}</option>
          {others.map((r) => <option key={r.name} value={r.name}>{fmtDay(r.mtime)}, {describeResult(r)}</option>)}
        </select>
      </label>
      <button type="button" className={cx(BTN_OUTLINE, filtered && '!border-accent')} onClick={() => setPicking(true)} disabled={!base || Boolean(loading)}><Icon name="clock" />{filtered ? `${fmtOffset(range.start ?? 0)} sampai ${range.end == null ? 'selesai' : fmtOffset(range.end)}` : 'Seluruh durasi'}<Icon name="down" size={14} /></button>
      <button type="button" className={BTN_OUTLINE} title="Unduh laporan HTML satu file, dengan rentang waktu dan acuan yang sedang dipilih" onClick={saveReport} disabled={!b || Boolean(loading)}><Icon name="downArrow" />Laporan</button>
      {item && <button type="button" className={BTN_ICON} aria-label="Baca ulang CSV" title="Baca ulang CSV" onClick={load} disabled={Boolean(loading)}><Icon name="reload" /></button>}
    </>
  );
  if (!b) {
    return <Main tabs={tabs} actions={actions}>{error
      ? <Empty title="Hasil ini tidak bisa dibuka" actions={<button type="button" className={BTN_OUTLINE} onClick={load}>Coba lagi</button>}>{error}</Empty>
      : <Empty title="Membaca CSV…">File besar perlu beberapa detik.</Empty>}</Main>;
  }

  const sections = [['summary', 'Ringkasan'], ['charts', 'Grafik'], a ? ['overall', 'Keseluruhan'] : ['throughput', 'TPS dan RPS'], ...(b.checksTable.length ? [['checks', `Checks ${b.checksTable.length}`]] : [])];
  const shown = sections.some(([id]) => id === section) ? section : 'summary';
  const pickTable = <Segmented label="Isi tabel" value={table} options={[['tx', 'Transaksi'], ['api', 'API']]} onChange={setTable} />;
  const PLOTS = 'grid grid-cols-2 gap-px auto-rows-[minmax(230px,1fr)]';
  const RT = { digits: 0, unit: ' ms' };
  return (
    <Main tabs={tabs} actions={actions} className="grid grid-rows-[auto_34px_minmax(0,1fr)] gap-px">
      <Messages>
        {error && <Notice onClose={() => setError('')}>{error}</Notice>}
        {item?.running && <Notice tone="warn">Test ini masih berjalan. Angka di bawah hanya sampai saat CSV dibaca; tekan Baca ulang untuk memperbaruinya.</Notice>}
        {a && caveats(a, b).map((c) => <Notice key={c} tone="warn">{c}</Notice>)}
      </Messages>
      <div className="row-start-2 flex items-center gap-4 px-3.5 bg-surface min-w-0">
        <Tabs label="Bagian analisa" tabs={sections} value={shown} onChange={setSection} />
        <span className="flex-1" />
        <span className="truncate text-muted">{b.statCards.testid || name}, {fmtDuration(lengthOf(base))}, {fmtN(base.totalRows)} data metrik</span>
      </div>
      <div className={cx('row-start-3 min-h-0 overflow-auto scroll-thin', loading && 'opacity-60')}>
        {shown === 'summary' && (
          <div className="grid grid-rows-[auto_minmax(230px,1.15fr)_minmax(200px,1fr)] gap-px h-full min-h-[560px]">
            <Kpis items={kpis(a, b, limit)} />
            <div className="grid grid-cols-2 gap-px min-h-0">
              {chart('Response time transaksi, rata-rata', 'trxRt', RT)}
              {a ? chart('Transaksi per detik', 'tps') : chart('Throughput per detik', 'rate')}
            </div>
            {a ? <Compared {...{ table, pickTable, compared, metric, setMetric, limit, setLimit }} label={ref.label} />
              : table === 'tx'
                ? <DataTable key="tx" title="Transaksi" columns={COLS.tx} rows={b.txTable} file={`${name}-transaksi.csv`} initialSort="p95" searchKey="transaction" searchHint="Cari transaksi" actions={pickTable} />
                : <DataTable key="api" title="API" columns={COLS.api} rows={b.apiTable} file={`${name}-api.csv`} initialSort="p95" searchKey="api" searchHint="Cari API" filterKey="transaction" filterHint="Semua transaksi" actions={pickTable} />}
          </div>
        )}
        {shown === 'charts' && (
          <div className={cx(PLOTS, 'min-h-full')}>
            {chart('Response time transaksi, rata-rata', 'trxRt', RT)}
            {chart('Response time API, rata-rata', 'apiRt', RT)}
            {chart(a ? 'Transaksi per detik' : 'Transaksi per detik, tiap transaksi', 'tps')}
            {chart(a ? 'Request sukses per detik' : 'Request sukses per detik, tiap API', 'rps')}
            {chart('Request gagal per detik', 'errors')}
            {chart('VU aktif', 'vus', { digits: 0 })}
          </div>
        )}
        {shown === 'throughput' && (
          <div className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] gap-px h-full">
            <DataTable title="TPS tiap transaksi" columns={COLS.tps} rows={b.tpsTable} file={`${name}-tps.csv`} initialSort="avg" />
            <DataTable title="RPS tiap API" columns={COLS.rps} rows={b.rpsTable} file={`${name}-rps.csv`} initialSort="avg" />
          </div>
        )}
        {shown === 'overall' && <Overall rows={summaryRows(a, b)} limit={limit} label={ref.label} />}
        {shown === 'checks' && (
          <div className={cx('grid gap-px h-full', !a && 'grid-cols-[minmax(0,3fr)_minmax(0,2fr)]')}>
            <DataTable title="Checks" columns={COLS.checks} rows={b.checksTable} file={`${name}-checks.csv`} initialSort="fail" />
            {!a && chart('Check yang lolos', 'checks', { unit: '%', digits: 1 })}
          </div>
        )}
      </div>
      {picking && (
        <FormDialog title="Rentang waktu" submit="Terapkan" onClose={() => setPicking(false)} onSubmit={applyRange}>
          <p className="m-0 text-muted">Dihitung dari awal test. Durasi test {fmtDuration(duration)}. Berguna untuk melihat angka tanpa ramp-up.{a && ' Berlaku untuk hasil ini dan acuannya.'}</p>
          <div className="grid grid-cols-2 gap-3">
            <TextInput name="start" label="Mulai" autoFocus placeholder="0:00:00" defaultValue={range.start == null ? '' : fmtOffset(range.start)} />
            <TextInput name="end" label="Selesai" placeholder="jj:mm:dd" defaultValue={range.end == null ? '' : fmtOffset(range.end)} />
          </div>
          <TextInput name="gran" label="Jarak antar titik grafik (detik)" type="number" min="1" placeholder={`otomatis (${gran})`} defaultValue={range.gran || ''} />
          {(filtered || range.gran > 0) && <button type="button" className={cx(BTN_OUTLINE, 'w-max')} onClick={() => { setPicking(false); show('Menghitung ulang…', { nextRange: NO_RANGE }); }}>Kembali ke seluruh durasi</button>}
        </FormDialog>
      )}
    </Main>
  );
}

function kpis(a, b, limit) {
  const sc = b.statCards, ref = a?.statCards;
  const perSecond = (r, arr) => (r && secondsOf(r) ? sum(arr) / secondsOf(r) : 0);
  // kind & better: sama dengan compare.js, supaya penilaiannya tidak berbeda dari tabel.
  const row = (label, kind, better, now, before, format, sub) => {
    const out = { label, value: format(now), sub: a ? `acuan ${format(before)}` : sub };
    if (!a || now == null || before == null) return out;
    const diff = now - before, pct = change(before, now);
    return { ...out, diff: diff === 0 ? 'sama' : kind === 'percent' ? `${signed(diff, Math.abs(diff) < 1 ? 2 : 1)} poin` : pct !== null && `${signed(pct)}%`, diffTone: toneOf({ kind, better, a: before, b: now }, limit) };
  };
  const pct = (v) => (v == null ? '-' : fmtPct(v));
  return [
    row('Response time p95', 'ms', 'down', sc.p95Duration, ref?.p95Duration, fmtMs, `avg ${fmtMs(sc.avgDuration)}, p99 ${fmtMs(sc.p99Duration)}`),
    row('Transaksi per detik', 'rate', 'up', perSecond(b, b.series.tps), a && perSecond(a, a.series.tps), fmt2, `puncak ${fmtN(sc.peakTps)}`),
    row('Request per detik', 'rate', 'up', perSecond(b, b.series.rps), a && perSecond(a, a.series.rps), fmt2, `puncak ${fmtN(sc.peakRps)}, sukses saja`),
    { ...row('Request gagal', 'percent', 'down', sc.errorPct, ref?.errorPct, pct, `${fmtN(sc.errorReqs)} request`), tone: !a && sc.errorPct >= 1 ? 'bad' : !a && sc.errorPct > 0 ? 'warn' : null },
    row('Total request', 'count', null, sc.totalReqs, ref?.totalReqs, fmtN, `${fmtN(sc.successReqs)} sukses`),
    ...(sc.checksSuccessRate == null ? [] : [row('Check lolos', 'percent', 'up', sc.checksSuccessRate, ref?.checksSuccessRate, pct, `${b.checksTable.length} jenis check`)]),
    row('VU maksimum', 'count', null, sc.vusMax, ref?.vusMax, fmtN, `selama ${fmtDuration(lengthOf(b))}`),
  ];
}

const TONE = { slower: 'text-bad font-semibold', error: 'text-bad font-semibold', faster: 'text-good font-semibold', few: 'text-warn' };

const withText = (r) => ({ ...r, statusText: STATUS[r.status], rank: rankOf(r) });
function compareColumns(table, metric) {
  const pct = (key, text2, cls) => ({ key, label: text2, format: (v) => (v == null ? '-' : fmtPct(v)), csv: (v) => (v == null ? '' : fmt2(v)), className: cls });
  const first = table === 'tx' ? [text('transaction', 'Transaksi', NAME)] : [text('api', 'API', NAME), text('transaction', 'Transaksi', 'text-muted')];
  const name = metricName(metric);
  return [
    ...first,
    { key: 'statusText', label: 'Hasil', className: (v, r) => TONE[r.status] || 'text-muted' },
    { ...ms('a', `${name} acuan`), className: () => 'text-muted' }, ms('b', name),
    { key: 'pct', label: 'Perubahan', format: (v) => (v == null ? '-' : `${signed(v)}%`), csv: (v) => (v == null ? '' : v.toFixed(1)), className: (v, r) => (['slower', 'faster'].includes(r.status) ? TONE[r.status] : 'text-muted') },
    { key: 'diff', label: 'Selisih', csvLabel: 'Selisih (ms)', format: (v) => (v == null ? '-' : `${v > 0 ? '+' : ''}${fmtMs(v)}`.replace('+-', '-')), csv: (v) => (v == null ? '' : v.toFixed(1)) },
    pct('errA', 'Gagal acuan', () => 'text-muted'), pct('errB', 'Gagal', (v, r) => (r.status === 'error' ? TONE.error : '')),
    count('sampleA', 'Jumlah acuan', () => 'text-muted'), count('sampleB', 'Jumlah'),
  ];
}
const metricName = (metric) => (metric === 'avg' ? 'Rata-rata' : metric);

/* Tabel perbandingan beserta aturan penilaiannya. */
function Compared({ table, pickTable, compared, metric, setMetric, limit, setLimit, label }) {
  const rows = React.useMemo(() => compared[table].map(withText), [compared, table]);
  const n = (s) => compared.tx.filter((r) => r.status === s).length;
  const name = metricName(metric), columns = compareColumns(table, metric);
  return (
    <DataTable key={table} title={table === 'tx' ? 'Transaksi' : 'API'} columns={columns} rows={rows} file={`perbandingan-${table === 'tx' ? 'transaksi' : 'api'}.csv`} initialSort="rank"
      searchKey={table === 'tx' ? 'transaction' : 'api'} searchHint="Cari" filterKey="statusText" filterHint="Semua hasil"
      actions={(
        <>
          <span className="text-muted whitespace-nowrap" title={`Dibanding ${label}. Lebih lambat atau cepat = ${name} berubah minimal ${limit}% dan ${MIN_DIFF_MS} ms. Error naik = bertambah minimal 1 poin persen. Transaksi dengan kurang dari ${MIN_SAMPLE} sampel tidak dinilai.`}>
            <b className={cx('font-semibold', n('slower') > 0 && 'text-bad')}>{n('slower')}</b> lebih lambat, <b className={cx('font-semibold', n('faster') > 0 && 'text-good')}>{n('faster')}</b> lebih cepat{n('error') > 0 && <>, <b className="font-semibold text-bad">{n('error')}</b> error naik</>}
          </span>
          <select aria-label="Ukuran" title="Angka yang dibandingkan" className={cx(SELECT, '!h-7 !w-auto')} value={metric} onChange={(e) => setMetric(e.target.value)}>{[['avg', 'Rata-rata'], ['p90', 'p90'], ['p95', 'p95'], ['p99', 'p99']].map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
          <select aria-label="Batas perubahan" title="Perubahan di bawah batas ini dianggap setara" className={cx(SELECT, '!h-7 !w-auto')} value={limit} onChange={(e) => setLimit(Number(e.target.value))}>{[5, 10, 20].map((v) => <option key={v} value={v}>batas {v}%</option>)}</select>
          {pickTable}
        </>
      )} />
  );
}

const FORMAT = { duration: fmtDuration, count: fmtN, rate: fmt2, ms: fmtMs, percent: (v) => (v == null ? '-' : `${fmt2(v)}%`) };
function Overall({ rows, limit, label }) {
  const COLOR = { good: 'text-good font-semibold', bad: 'text-bad font-semibold' };
  return (
    <Panel title="Semua angka dibanding acuan" className="h-full">
      <table className="grid-table">
        <thead><tr><th className="l">Ukuran</th><th>Acuan {label}</th><th>Hasil ini</th><th>Perubahan</th></tr></thead>
        <tbody>
          {rows.map((r) => {
            const diff = r.a == null || r.b == null ? null : r.b - r.a, pct = change(r.a, r.b);
            const shown = diff === 0 ? 'sama' : r.kind === 'percent' ? diff != null && `${signed(diff, 2)} poin` : pct !== null && `${signed(pct)}%`;
            const tone = toneOf(r, limit);
            return (
              <tr key={r.label}>
                <th scope="row">{r.label}</th><td className="text-muted">{FORMAT[r.kind](r.a)}</td><td>{FORMAT[r.kind](r.b)}</td>
                <td className={COLOR[tone] || 'text-muted'}>{shown || '-'}{tone && <span className="sr-only"> {tone === 'good' ? 'membaik' : 'memburuk'}</span>}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </Panel>
  );
}
