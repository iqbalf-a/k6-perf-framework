import React from 'react';
import { targetTone } from '../../shared/scenario.js';
import { judgeSla, SLA_LABEL } from '../../shared/sla.js';
import { autoGranularity, buildChartView } from '../lib/chartData.js';
import { alignViews, caveats, change, compareRows, MIN_DIFF_MS, MIN_SAMPLE, rankOf, secondsOf, STATUS, summaryRows, toneOf } from '../lib/compare.js';
import { fmt2, fmtDay, fmtDuration, fmtLimit, fmtMs, fmtN, fmtOffset, fmtPct, parseOffset, plural } from '../lib/format.js';
import { analyzeRange, lengthOf, openPath } from '../lib/results.js';
import { reportHtml } from '../lib/report.js';
import { system } from '../lib/runs.js';
import { BTN_ICON, BTN_OUTLINE, BTN_QUIET, cx, download, SELECT, seriesColor } from '../lib/ui.js';
import { ChartPanel } from '../components/Chart.jsx';
import { DataTable } from '../components/DataTable.jsx';
import { Icon } from '../components/Icon.jsx';
import { Kpis } from '../components/Kpis.jsx';
import { describeResult, verdictText } from '../components/Lists.jsx';
import { Empty, FormDialog, Main, Messages, Notice, Panel, Segmented, Tabs, TextInput } from '../components/common.jsx';

const BAD = 'rgb(var(--bad))';
const NO_RANGE = { start: null, end: null, gran: 0 };
const signed = (v, digits = 1) => (v == null ? '-' : `${v > 0 ? '+' : ''}${v.toFixed(digits)}`);
const sum = (arr) => arr.reduce((s, v) => s + (v || 0), 0);

// ── Table columns ────────────────────────────────────────────────────────────
const text = (key, label, className) => ({ key, label, className: className && (() => className) });
const count = (key, label, className) => ({ key, label, format: fmtN, className });
const rate2 = (key, label) => ({ key, label, format: fmt2, csv: fmt2 });
const ms = (key, label) => ({ key, label, csvLabel: `${label} (ms)`, format: fmtMs, csv: (v) => (v == null ? '' : Number(v).toFixed(1)) });
const redIfAny = (v) => (v > 0 ? 'text-bad font-semibold' : 'text-muted');
const percent = (key, label) => ({ key, label, format: (v) => `${v}%`, csv: (v) => `${v}%` });
const LATENCY = [ms('min', 'Min'), ms('avg', 'Average'), ms('max', 'Max'), ms('p90', 'p90'), ms('p95', 'p95'), ms('p99', 'p99'),
  count('success', 'Passed'), count('error', 'Failed', redIfAny), count('sample', 'Count'), percent('successRate', 'Passed %')];
const NAME = 'text-head font-medium';
const COLS = {
  tx: [text('transaction', 'Transaction', NAME), ...LATENCY],
  api: [text('api', 'API', NAME), text('transaction', 'Transaction', 'text-muted'), ...LATENCY],
  tps: [text('tx', 'Transaction', NAME), rate2('min', 'TPS min'), rate2('avg', 'TPS average'), rate2('max', 'TPS max')],
  rps: [text('api', 'API', NAME), text('tx', 'Transaction', 'text-muted'), rate2('min', 'RPS min'), rate2('avg', 'RPS average'), rate2('p90', 'RPS p90'), rate2('max', 'RPS max')],
  checks: [text('check', 'Check', NAME), count('pass', 'Passed'), count('fail', 'Failed', redIfAny), count('total', 'Count'), percent('rate', 'Passed %')],
};

export const SLA_COLS = [
  text('transaction', 'Transaction', NAME), text('metric', 'Metric'),
  { key: 'limit', label: 'Limit', format: (v, r) => fmtLimit(r.key, v), csv: (v) => v }, { key: 'value', label: 'Actual', format: (v, r) => fmtLimit(r.key, v), csv: (v) => (v == null ? '' : +v.toFixed(2)), className: (v, r) => (r.ok === false ? 'text-bad font-semibold' : '') },
  { key: 'result', label: 'Result', className: (v, r) => (r.ok ? 'text-good' : r.ok === false ? 'text-bad font-semibold' : 'text-warn') },
];
// Crossed limits first, then those without data.
export const slaRows = (sla) => sla.rows.map((r) => ({ ...r, metric: SLA_LABEL[r.key], result: r.ok ? 'Passed' : r.ok === false ? 'Failed' : 'No data', order: r.ok === false ? 2 : r.ok ? 0 : 1 }));

/* Names ordered by total time spent → color & legend priority.
   Computed from the full data, so colors do not change when filters are used. */
function rankBy(rows, key) {
  const w = new Map();
  rows.forEach((r) => w.set(r[key], (w.get(r[key]) || 0) + r.avg * r.sample));
  return [...w.entries()].sort((a, b) => b[1] - a[1]).map(([name]) => name);
}

/* One test result. item = a row of /api/results (read from its path); data = an uploaded
   CSV. The baseline (another result) and time range apply to every section. */
export function ResultView({ tabs, active, item, data, name, list, onTrend, onReference, onLoaded }) {
  const [base, setBase] = React.useState(data || null);
  const [ref, setRef] = React.useState(null);             // { name, label, base }
  const [range, setRange] = React.useState(NO_RANGE);
  const [view, setView] = React.useState(null);           // { a?: baseline, b: this result } for the time range
  const [section, setSection] = React.useState('summary');
  const [table, setTable] = React.useState('tx');
  const [metric, setMetric] = React.useState('p95');
  const [limit, setLimit] = React.useState(10);
  const [loading, setLoading] = React.useState('');
  const [error, setError] = React.useState('');
  const [picking, setPicking] = React.useState(false);

  /* All changes go through here: load what is needed, then switch the view at once. */
  const show = async (label, { nextBase = base, nextRef = ref, nextRange = range }) => {
    setLoading(label); setError('');
    try {
      const b0 = typeof nextBase === 'function' ? await nextBase() : nextBase;
      const r0 = nextRef && !nextRef.base ? { ...nextRef, base: await openPath(nextRef.path) } : nextRef;
      if (r0 && !r0.base.buckets.length) throw new Error('The baseline file contains no metric data.');
      const filtered = nextRange.start != null || nextRange.end != null;
      const [b, a] = filtered ? await Promise.all([analyzeRange(b0, nextRange), r0 && analyzeRange(r0.base, nextRange)]) : [b0, r0?.base];
      if (filtered && (!b.buckets.length || (a && !a.buckets.length))) throw new Error(`No ${b.buckets.length ? 'baseline ' : ''}data in that time range.`);
      setBase(b0); setRef(r0); setRange(nextRange); setView({ a, b });
      onReference(r0?.name);
    } catch (e) { setError(e.message); }
    finally { setLoading(''); }
  };
  const load = () => show('Reading CSV…', { nextBase: data || (() => openPath(item.path).then((r) => { onLoaded(); return r; })) });
  React.useEffect(() => { if (active && !view && !loading) load(); }, [active]); // eslint-disable-line react-hooks/exhaustive-deps
  React.useEffect(() => { if (active) system.set({ path: item ? `results/${item.name}` : `${name}.csv` }); }, [active, item, name]);

  const pickRef = (value) => { const r = list.find((x) => x.name === value); show('Loading baseline…', { nextRef: r ? { name: r.name, path: r.path, label: fmtDay(r.mtime) } : null }); };
  const origin = base?.timeRange.start;
  const duration = base ? Math.max(lengthOf(base), ref?.base ? lengthOf(ref.base) : 0) : 0;
  const applyRange = (form) => {
    const start = parseOffset(form.get('start')), end = parseOffset(form.get('end'));
    if (Number.isNaN(start) || Number.isNaN(end)) throw new Error('Time format: hh:mm:ss, mm:ss, or seconds. Example 0:01:30.');
    if ((start ?? 0) > duration) throw new Error(`Start is beyond the test duration (${fmtDuration(duration)}).`);
    if (end != null && end <= (start ?? 0)) throw new Error('End must be after Start.');
    setPicking(false);
    show('Recalculating…', { nextRange: { start, end, gran: Math.max(0, Math.floor(Number(form.get('gran')) || 0)) } });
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
      const two = (get, extra) => { const [da, db] = pick(get); return [{ label: 'This result', data: db, color: seriesColor(0), ...extra }, { label: `Baseline ${ref.label}`, data: da, color: seriesColor(1), dash: true, ...extra }]; };
      return { times, origin: 0, trxRt: two((x) => x.trxRt), apiRt: two((x) => x.apiRt), tps: two((x) => x.tps), rps: two((x) => x.rps), errors: two((x) => x.errors), vus: two((x) => x.vus, { stepped: true }) };
    }
    // Without transaction/API names (a script outside the framework) → show the overall average.
    const orAll = (series, label, values) => (series.length ? series : one(label, values, 0));
    return {
      times: v.times, origin,
      trxRt: orAll(many(v.trxRtByTx, ranks.tx), 'Average', v.trxRt), apiRt: orAll(many(v.apiRtByApi, ranks.api), 'Average', v.apiRt),
      rate: [...one('TPS', v.tps, 0), ...one('RPS', v.rps, 1)],
      tps: orAll(many(v.tpsByTx, ranks.tx), 'TPS', v.tps), rps: orAll(many(v.rpsByApi, ranks.api), 'RPS', v.rps),
      errors: [{ label: 'Failures per second', data: v.errors, color: BAD }], vus: one('VUs', v.vus, 0, { stepped: true }), checks: one('Checks passed', v.checks, 0),
    };
  }, [a, b, ref, origin, gran, ranks]);
  const chart = (title, key, props) => <ChartPanel key={key} title={title} times={charts.times} origin={charts.origin} clock={!a} series={charts[key]} {...props} />;
  const compared = React.useMemo(() => (a ? { tx: compareRows(a.txTable, b.txTable, ['transaction'], metric, limit), api: compareRows(a.apiTable, b.apiTable, ['transaction', 'api'], metric, limit) } : null), [a, b, metric, limit]);

  // The limits stored with the result, judged on the figures on screen (so they follow the time range).
  const limits = item?.summary?.sla;
  const reached = range.start == null && range.end == null ? item?.summary?.target : null;   // of the whole test
  const sla = React.useMemo(() => (b && limits ? judgeSla(limits, b.txTable.map((t) => ({ ...t, name: t.transaction, n: t.sample, fail: t.error }))) : null), [b, limits]);

  // A single HTML file with the figures on screen: including the time range and baseline.
  const saveReport = () => {
    const by = (rows, key) => [...rows].sort((x, y) => (y[key] ?? 0) - (x[key] ?? 0)), sc = b.statCards;
    const plot = (title, key, props) => ({ title, times: charts.times, origin: charts.origin, series: charts[key], ...props }), rt = { digits: 0, unit: ' ms' };
    const html = reportHtml({
      title: sc.testid || name,
      lines: [
        [item?.scenario && `Scenario ${item.scenario}`, item?.mode, item?.summary?.by && `run by ${item.summary.by.name}`].filter(Boolean).join(', '),
        `Started ${new Date(origin).toLocaleString('en-GB', { dateStyle: 'long', timeStyle: 'short' })}, duration ${fmtDuration(lengthOf(base))}${range.start != null || range.end != null ? `. Range measured: ${fmtOffset(range.start ?? 0)} to ${range.end == null ? 'finished' : fmtOffset(range.end)}` : ''}`,
        a && `Compared with the result of ${ref.label}. Changes below ${limit}% are treated as equal.`,
      ].filter(Boolean),
      notes: [...(item?.running ? ['The test was still running when this report was created, so the figures are not final.'] : []), ...(a ? caveats(a, b) : [])],
      kpis: [...slaKpi(sla), ...kpis(a, b, limit, reached)],
      charts: [plot('Transaction response time, average', 'trxRt', rt), plot('API response time, average', 'apiRt', rt), ...(a ? [plot('Transactions per second', 'tps'), plot('Successful requests per second', 'rps')] : [plot('Throughput per second', 'rate'), plot('Transactions per second, by transaction', 'tps')]), plot('Failed requests per second', 'errors'), plot('Active VUs', 'vus', { digits: 0 })],
      tables: [
        ...(sla ? [{ title: 'SLA', columns: SLA_COLS, rows: by(slaRows(sla), 'order') }] : []),
        ...(a ? [{ title: 'Transactions vs baseline', columns: compareColumns('tx', metric), rows: by(compared.tx.map(withText), 'rank') }] : []),
        { title: 'Transactions', columns: COLS.tx, rows: by(b.txTable, 'p95') }, { title: 'API', columns: COLS.api, rows: by(b.apiTable, 'p95') }, { title: 'Checks', columns: COLS.checks, rows: by(b.checksTable, 'fail') },
      ],
    });
    download([html], 'text/html', `${name}-report.html`);
  };

  const others = list.filter((r) => r.name !== item?.name && !r.running);
  const filtered = range.start != null || range.end != null;
  const actions = (
    <>
      {loading && <span role="status" className="text-muted whitespace-nowrap">{loading}</span>}
      <label className="flex items-center gap-2 text-muted whitespace-nowrap">Compare with
        <select className={cx(SELECT, '!h-8 !w-[220px]')} value={ref?.name || ''} disabled={!base || Boolean(loading)} onChange={(e) => pickRef(e.target.value)}>
          <option value="">{others.length ? 'No comparison' : 'No other results yet'}</option>
          {others.map((r) => <option key={r.name} value={r.name}>{fmtDay(r.mtime)}, {describeResult(r)}</option>)}
        </select>
      </label>
      <button type="button" className={cx(BTN_OUTLINE, filtered && '!border-accent')} onClick={() => setPicking(true)} disabled={!base || Boolean(loading)}><Icon name="clock" />{filtered ? `${fmtOffset(range.start ?? 0)} to ${range.end == null ? 'finished' : fmtOffset(range.end)}` : 'Full duration'}<Icon name="down" size={14} /></button>
      <button type="button" className={BTN_OUTLINE} title="Download a single-file HTML report with the currently selected time range and baseline" onClick={saveReport} disabled={!b || Boolean(loading)}><Icon name="downArrow" />Report</button>
      {onTrend && <button type="button" className={BTN_QUIET} title="All runs of this scenario and mode, one after another" onClick={onTrend}><Icon name="trend" />Trend</button>}
      {item && <button type="button" className={BTN_ICON} aria-label="Reload CSV" title="Reload CSV" onClick={load} disabled={Boolean(loading)}><Icon name="reload" /></button>}
    </>
  );
  if (!b) {
    return <Main tabs={tabs} actions={actions}>{error
      ? <Empty title="Cannot open this result" actions={<button type="button" className={BTN_OUTLINE} onClick={load}>Try again</button>}>{error}</Empty>
      : <Empty title="Reading CSV…">Large files take a few seconds.</Empty>}</Main>;
  }

  const sections = [['summary', 'Summary'], ...(sla ? [['sla', `SLA ${sla.met} of ${sla.total}`]] : []), ['charts', 'Charts'], a ? ['overall', 'Overview'] : ['throughput', 'TPS and RPS'], ...(b.checksTable.length ? [['checks', `Checks ${b.checksTable.length}`]] : [])];
  const shown = sections.some(([id]) => id === section) ? section : 'summary';
  const pickTable = <Segmented label="Table content" value={table} options={[['tx', 'Transactions'], ['api', 'API']]} onChange={setTable} />;
  const PLOTS = 'grid grid-cols-2 gap-px auto-rows-[minmax(230px,1fr)]';
  const RT = { digits: 0, unit: ' ms' };
  return (
    <Main tabs={tabs} actions={actions} className="grid grid-rows-[auto_34px_minmax(0,1fr)] gap-px">
      <Messages>
        {error && <Notice onClose={() => setError('')}>{error}</Notice>}
        {item?.running && <Notice tone="warn">This test is still running. The figures below only cover data up to when the CSV was read; click Reload CSV to update them.</Notice>}
        {a && caveats(a, b).map((c) => <Notice key={c} tone="warn">{c}</Notice>)}
      </Messages>
      <div className="row-start-2 flex items-center gap-4 px-3.5 bg-surface min-w-0">
        <Tabs label="Analysis sections" tabs={sections} value={shown} onChange={setSection} />
        <span className="flex-1" />
        <span className="truncate text-muted">{b.statCards.testid || name}, {fmtDuration(lengthOf(base))}, {fmtN(base.totalRows)} metric points</span>
      </div>
      <div className={cx('row-start-3 min-h-0 overflow-auto scroll-thin', loading && 'opacity-60')}>
        {shown === 'summary' && (
          <div className="grid grid-rows-[auto_minmax(230px,1.15fr)_minmax(200px,1fr)] gap-px h-full min-h-[560px]">
            <Kpis items={[...slaKpi(sla), ...kpis(a, b, limit, reached)]} />
            <div className="grid grid-cols-2 gap-px min-h-0">
              {chart('Transaction response time, average', 'trxRt', RT)}
              {a ? chart('Transactions per second', 'tps') : chart('Throughput per second', 'rate')}
            </div>
            {a ? <Compared {...{ table, pickTable, compared, metric, setMetric, limit, setLimit }} label={ref.label} />
              : table === 'tx'
                ? <DataTable key="tx" title="Transactions" columns={COLS.tx} rows={b.txTable} file={`${name}-transactions.csv`} initialSort="p95" searchKey="transaction" searchHint="Search transactions" actions={pickTable} />
                : <DataTable key="api" title="API" columns={COLS.api} rows={b.apiTable} file={`${name}-api.csv`} initialSort="p95" searchKey="api" searchHint="Search APIs" filterKey="transaction" filterHint="All transactions" actions={pickTable} />}
          </div>
        )}
        {shown === 'sla' && <DataTable title="SLA" className="h-full" columns={SLA_COLS} rows={slaRows(sla)} file={`${name}-sla.csv`} initialSort="order" searchKey="transaction" searchHint="Search transactions" filterKey="result" filterHint="All results" />}
        {shown === 'charts' && (
          <div className={cx(PLOTS, 'min-h-full')}>
            {chart('Transaction response time, average', 'trxRt', RT)}
            {chart('API response time, average', 'apiRt', RT)}
            {chart(a ? 'Transactions per second' : 'Transactions per second, by transaction', 'tps')}
            {chart(a ? 'Successful requests per second' : 'Successful requests per second, by API', 'rps')}
            {chart('Failed requests per second', 'errors')}
            {chart('Active VUs', 'vus', { digits: 0 })}
          </div>
        )}
        {shown === 'throughput' && (
          <div className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] gap-px h-full">
            <DataTable title="TPS by transaction" columns={COLS.tps} rows={b.tpsTable} file={`${name}-tps.csv`} initialSort="avg" />
            <DataTable title="RPS by API" columns={COLS.rps} rows={b.rpsTable} file={`${name}-rps.csv`} initialSort="avg" />
          </div>
        )}
        {shown === 'overall' && <Overall rows={summaryRows(a, b)} limit={limit} label={ref.label} />}
        {shown === 'checks' && (
          <div className={cx('grid gap-px h-full', !a && 'grid-cols-[minmax(0,3fr)_minmax(0,2fr)]')}>
            <DataTable title="Checks" columns={COLS.checks} rows={b.checksTable} file={`${name}-checks.csv`} initialSort="fail" />
            {!a && chart('Checks passed', 'checks', { unit: '%', digits: 1 })}
          </div>
        )}
      </div>
      {picking && (
        <FormDialog title="Time range" submit="Apply" onClose={() => setPicking(false)} onSubmit={applyRange}>
          <p className="m-0 text-muted">Measured from the start of the test. Test duration {fmtDuration(duration)}. Useful for viewing figures without ramp-up.{a && ' Applies to this result and its baseline.'}</p>
          <div className="grid grid-cols-2 gap-3">
            <TextInput name="start" label="Start" autoFocus placeholder="0:00:00" defaultValue={range.start == null ? '' : fmtOffset(range.start)} />
            <TextInput name="end" label="End" placeholder="hh:mm:ss" defaultValue={range.end == null ? '' : fmtOffset(range.end)} />
          </div>
          <TextInput name="gran" label="Interval between chart points (seconds)" type="number" min="1" placeholder={`auto (${gran})`} defaultValue={range.gran || ''} />
          {(filtered || range.gran > 0) && <button type="button" className={cx(BTN_OUTLINE, 'w-max')} onClick={() => { setPicking(false); show('Recalculating…', { nextRange: NO_RANGE }); }}>Back to full duration</button>}
        </FormDialog>
      )}
    </Main>
  );
}

const slaKpi = (sla) => (sla ? [{ label: 'SLA', value: verdictText(sla.passed), sub: `${sla.met} of ${sla.total} met`, tone: sla.passed ? 'good' : sla.passed === false ? 'bad' : 'warn' }] : []);

function kpis(a, b, limit, target) {
  const sc = b.statCards, ref = a?.statCards;
  const perSecond = (r, arr) => (r && secondsOf(r) ? sum(arr) / secondsOf(r) : 0);
  // kind & better: same as compare.js, so the rating does not differ from the table.
  const row = (label, kind, better, now, before, format, sub) => {
    const out = { label, value: format(now), sub: a ? `baseline ${format(before)}` : sub };
    if (!a || now == null || before == null) return out;
    const diff = now - before, pct = change(before, now);
    return { ...out, diff: diff === 0 ? 'same' : kind === 'percent' ? `${signed(diff, Math.abs(diff) < 1 ? 2 : 1)} points` : pct !== null && `${signed(pct)}%`, diffTone: toneOf({ kind, better, a: before, b: now }, limit) };
  };
  const pct = (v) => (v == null ? '-' : fmtPct(v));
  return [
    { ...row('Response time p95', 'ms', 'down', sc.p95Duration, ref?.p95Duration, fmtMs, `avg ${fmtMs(sc.avgDuration)}, p99 ${fmtMs(sc.p99Duration)}`), wide: true },
    { ...row('Transactions/s', 'rate', 'up', perSecond(b, b.series.tps), a && perSecond(a, a.series.tps), fmt2, target ? `${+target.percent.toFixed(1)}% of target` : `peak ${fmtN(sc.peakTps)}`), tone: !a && target?.enough && target.percent < 95 ? targetTone(target.percent) : null },
    row('Requests/s', 'rate', 'up', perSecond(b, b.series.rps), a && perSecond(a, a.series.rps), fmt2, `peak ${fmtN(sc.peakRps)}, passed only`),
    { ...row('Failed requests', 'percent', 'down', sc.errorPct, ref?.errorPct, pct, plural(sc.errorReqs, 'request')), tone: !a && sc.errorPct >= 1 ? 'bad' : !a && sc.errorPct > 0 ? 'warn' : null },
    row('Total requests', 'count', null, sc.totalReqs, ref?.totalReqs, fmtN, `${fmtN(sc.successReqs)} passed`),
    ...(sc.checksSuccessRate == null ? [] : [row('Checks passed', 'percent', 'up', sc.checksSuccessRate, ref?.checksSuccessRate, pct, plural(b.checksTable.length, 'check'))]),
    row('Max VUs', 'count', null, sc.vusMax, ref?.vusMax, fmtN, `over ${fmtDuration(lengthOf(b))}`),
  ];
}

const TONE = { slower: 'text-bad font-semibold', error: 'text-bad font-semibold', faster: 'text-good font-semibold', few: 'text-warn' };

const withText = (r) => ({ ...r, statusText: STATUS[r.status], rank: rankOf(r) });
function compareColumns(table, metric) {
  const pct = (key, text2, cls) => ({ key, label: text2, format: (v) => (v == null ? '-' : fmtPct(v)), csv: (v) => (v == null ? '' : fmt2(v)), className: cls });
  const first = table === 'tx' ? [text('transaction', 'Transaction', NAME)] : [text('api', 'API', NAME), text('transaction', 'Transaction', 'text-muted')];
  const name = metricName(metric);
  return [
    ...first,
    { key: 'statusText', label: 'Results', className: (v, r) => TONE[r.status] || 'text-muted' },
    { ...ms('a', `${name} baseline`), className: () => 'text-muted' }, ms('b', name),
    { key: 'pct', label: 'Change', format: (v) => (v == null ? '-' : `${signed(v)}%`), csv: (v) => (v == null ? '' : v.toFixed(1)), className: (v, r) => (['slower', 'faster'].includes(r.status) ? TONE[r.status] : 'text-muted') },
    { key: 'diff', label: 'Difference', csvLabel: 'Difference (ms)', format: (v) => (v == null ? '-' : `${v > 0 ? '+' : ''}${fmtMs(v)}`.replace('+-', '-')), csv: (v) => (v == null ? '' : v.toFixed(1)) },
    pct('errA', 'Failed, baseline', () => 'text-muted'), pct('errB', 'Failed', (v, r) => (r.status === 'error' ? TONE.error : '')),
    count('sampleA', 'Count, baseline', () => 'text-muted'), count('sampleB', 'Count'),
  ];
}
const metricName = (metric) => (metric === 'avg' ? 'Average' : metric);

/* Comparison table with its rating rules. */
function Compared({ table, pickTable, compared, metric, setMetric, limit, setLimit, label }) {
  const rows = React.useMemo(() => compared[table].map(withText), [compared, table]);
  const n = (s) => compared.tx.filter((r) => r.status === s).length;
  const name = metricName(metric), columns = compareColumns(table, metric);
  return (
    <DataTable key={table} title={table === 'tx' ? 'Transactions' : 'API'} columns={columns} rows={rows} file={`comparison-${table === 'tx' ? 'transactions' : 'api'}.csv`} initialSort="rank"
      searchKey={table === 'tx' ? 'transaction' : 'api'} searchHint="Find" filterKey="statusText" filterHint="All results"
      actions={(
        <>
          <span className="text-muted whitespace-nowrap" title={`Compared with ${label}. Slower or faster = ${name} changed by at least ${limit}% and ${MIN_DIFF_MS} ms. Errors up = increased by at least 1 percentage point. Transactions with fewer than ${MIN_SAMPLE} samples are not rated.`}>
            <b className={cx('font-semibold', n('slower') > 0 && 'text-bad')}>{n('slower')}</b> slower, <b className={cx('font-semibold', n('faster') > 0 && 'text-good')}>{n('faster')}</b> faster{n('error') > 0 && <>, <b className="font-semibold text-bad">{n('error')}</b> errors up</>}
          </span>
          <select aria-label="Metric" title="Metric to compare" className={cx(SELECT, '!h-7 !w-auto')} value={metric} onChange={(e) => setMetric(e.target.value)}>{[['avg', 'Average'], ['p90', 'p90'], ['p95', 'p95'], ['p99', 'p99']].map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
          <select aria-label="Change threshold" title="Changes below this threshold are treated as equal" className={cx(SELECT, '!h-7 !w-auto')} value={limit} onChange={(e) => setLimit(Number(e.target.value))}>{[5, 10, 20].map((v) => <option key={v} value={v}>threshold {v}%</option>)}</select>
          {pickTable}
        </>
      )} />
  );
}

const FORMAT = { duration: fmtDuration, count: fmtN, rate: fmt2, ms: fmtMs, percent: (v) => (v == null ? '-' : `${fmt2(v)}%`) };
function Overall({ rows, limit, label }) {
  const COLOR = { good: 'text-good font-semibold', bad: 'text-bad font-semibold' };
  return (
    <Panel title="All metrics vs baseline" className="h-full">
      <table className="grid-table">
        <thead><tr><th className="l">Metric</th><th>Baseline {label}</th><th>This result</th><th>Change</th></tr></thead>
        <tbody>
          {rows.map((r) => {
            const diff = r.a == null || r.b == null ? null : r.b - r.a, pct = change(r.a, r.b);
            const shown = diff === 0 ? 'same' : r.kind === 'percent' ? diff != null && `${signed(diff, 2)} points` : pct !== null && `${signed(pct)}%`;
            const tone = toneOf(r, limit);
            return (
              <tr key={r.label}>
                <th scope="row">{r.label}</th><td className="text-muted">{FORMAT[r.kind](r.a)}</td><td>{FORMAT[r.kind](r.b)}</td>
                <td className={COLOR[tone] || 'text-muted'}>{shown || '-'}{tone && <span className="sr-only"> {tone === 'good' ? 'better' : 'worse'}</span>}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </Panel>
  );
}
