import React from 'react';
import { getJson } from '../lib/api.js';
import { rankOf, STATUS } from '../lib/compare.js';
import { fmt2, fmtDay, fmtDuration, fmtMs, fmtN, fmtPct, plural } from '../lib/format.js';
import { openPath } from '../lib/results.js';
import { LIMIT, METRICS, pickRuns, trendLines, trendRows } from '../lib/trend.js';
import { BTN_OUTLINE, CHECKBOX, cx, SELECT, seriesColor } from '../lib/ui.js';
import { ChartPanel } from '../components/Chart.jsx';
import { DataTable } from '../components/DataTable.jsx';
import { Icon } from '../components/Icon.jsx';
import { resultId, verdictText } from '../components/Lists.jsx';
import { Empty, Main, Messages, Notice, Segmented } from '../components/common.jsx';

const BAD = 'rgb(var(--bad))';
const TONE = { slower: 'text-bad font-semibold', error: 'text-bad font-semibold', faster: 'text-good font-semibold', few: 'text-warn' };
const LABEL = { ...STATUS, onlyA: 'Not in the latest run', onlyB: 'New' };
const RED = (v) => (v > 0 ? 'text-bad font-semibold' : 'text-muted');

/* Small line of one transaction over the runs, ending in a dot at the latest. */
function Spark({ points }) {
  const seen = points.filter((v) => v != null), top = Math.max(...seen, 1), W = 64, H = 20;
  const at = points.map((v, i) => (v == null ? null : [3 + (points.length > 1 ? i / (points.length - 1) : 1) * (W - 6), H - 3 - (v / top) * (H - 6)])).filter(Boolean);
  return (
    <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} aria-hidden="true" className="inline-block align-middle">
      <polyline points={at.map((p) => p.map((v) => v.toFixed(1)).join(',')).join(' ')} fill="none" stroke="var(--muted)" strokeWidth="1.5" strokeLinejoin="round" />
      {at.length > 0 && <circle cx={at.at(-1)[0]} cy={at.at(-1)[1]} r="2.5" fill="var(--s1)" />}
    </svg>
  );
}

const time = (key, label) => ({ key, label, csvLabel: `${label} (ms)`, format: fmtMs, csv: (v) => (v == null ? '' : Number(v).toFixed(1)) });
const TX_COLS = [
  { key: 'transaction', label: 'Transaction', className: () => 'text-head font-medium' },
  { key: 'points', label: 'Trend', format: (v) => <Spark points={v} />, csv: (v) => `"${v.map((x) => (x == null ? '' : Math.round(x))).join(' ')}"` },
  time('a', 'Usual'), time('b', 'Latest'),
  { key: 'pct', label: 'Change', format: (v) => (v == null ? '-' : `${v > 0 ? '+' : ''}${v.toFixed(1)}%`), csv: (v) => (v == null ? '' : v.toFixed(1)), className: (v, r) => TONE[r.status] },
  { key: 'errB', label: 'Failed', format: fmtPct, csv: (v) => (v == null ? '' : v.toFixed(2)), className: RED },
  { key: 'rank', label: 'Rating', format: (v, r) => LABEL[r.status], csv: (v, r) => LABEL[r.status], className: (v, r) => TONE[r.status] || 'text-muted' },
];
/* With the same load everywhere, the load columns say nothing; with different loads, the small line is misleading. */
const txCols = (sameOnly) => TX_COLS.filter((c) => sameOnly || c.key !== 'points');
const runCols = (metric, label, sameOnly) => [
  { key: 'day', label: 'Run', className: () => 'text-head font-medium' },
  ...(sameOnly ? [] : [{ key: 'vus', label: 'VUs', format: fmtN, csv: (v) => v }, { key: 'seconds', label: 'Duration', csvLabel: 'Duration (s)', format: (v) => fmtDuration(v * 1000), csv: (v) => v }]),
  time(metric, label), { key: 'errorPct', label: 'Failed', format: fmtPct, csv: (v) => v, className: RED },
  { key: 'sla', label: 'SLA', format: (v) => v || '-', csv: (v) => v || '', className: (v) => (v === 'Passed' ? 'text-good' : v === 'Failed' ? 'text-bad font-semibold' : 'text-muted') },
];

/* The results of one scenario and mode, run after run. group = { scenario, mode, count },
   groups = every pair that can be chosen, onGroup(id) = show another one. */
export function TrendView({ tabs, active, group, groups, onGroup, go }) {
  const [all, setAll] = React.useState(null);      // { id, runs }
  const [error, setError] = React.useState('');
  const [metric, setMetric] = React.useState('p95');
  const [max, setMax] = React.useState(20);
  const [sameOnly, setSameOnly] = React.useState(true);
  const [picked, setPicked] = React.useState('');  // transaction
  const [reading, setReading] = React.useState('');
  const { id, scenario, mode, count } = group;
  const alive = React.useRef(true);
  React.useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);

  const load = () => getJson(`/api/results/trend?${new URLSearchParams({ scenario, mode })}`).then((d) => { if (alive.current) { setAll({ id, runs: d.runs }); setError(''); } }).catch((e) => setError(e.message));
  React.useEffect(() => { if (active) load(); }, [active, id, count]); // eslint-disable-line react-hooks/exhaustive-deps

  const ready = all?.id === id;
  const { runs, unread, other } = React.useMemo(() => pickRuns(ready ? all.runs : [], { max, sameOnly }), [all, ready, max, sameOnly]);
  const names = React.useMemo(() => [...new Set(runs.flatMap((r) => (r.summary.tx || []).map((t) => t.name)))].sort(), [runs]);
  const transaction = names.includes(picked) ? picked : '';
  const label = METRICS.find(([m]) => m === metric)[1];
  const lines = React.useMemo(() => {
    const d = trendLines(runs, { metric, transaction }), one = (name, data, color = seriesColor(0)) => [{ label: name, data, color }];
    return {
      times: runs.map((r) => r.at), labels: runs.map((r) => fmtDay(r.at)), hints: runs.map((r) => `${fmtDay(r.at)}, ${plural(r.summary.vus, 'VU')}, ${fmtDuration(r.summary.seconds * 1000)}`),
      time: [...one(label, d.time), ...(d.limit.some((v) => v != null) ? [{ label: 'SLA limit', data: d.limit, color: BAD, dash: true }] : [])], failed: one('Failed', d.failed, BAD), rate: one('Transactions/s', d.rate),
    };
  }, [runs, metric, transaction, label]);
  const rows = React.useMemo(() => trendRows(runs, metric).map((r) => ({ ...r, rank: rankOf(r) })), [runs, metric]);
  const table = React.useMemo(() => runs.map((r) => ({ ...r.summary, name: r.name, day: fmtDay(r.at), sla: verdictText(r.summary.slaPassed) })).reverse(), [runs]);
  const openRun = (name) => go(`analysis/${resultId({ name })}`);

  // Results from the terminal get their summary when their CSV is read for the first time.
  const readAll = async () => {
    setError('');
    for (const [i, r] of unread.entries()) {
      if (!alive.current) return;
      setReading(`Reading ${i + 1} of ${unread.length}…`);
      try { await openPath(r.path); } catch (e) { setError(`${r.name}: ${e.message}`); }
    }
    setReading('');
    await load();
  };

  const actions = (
    <>
      <select aria-label="Scenario and mode" className={cx(SELECT, '!h-8 !w-[260px]')} value={id} onChange={(e) => onGroup(e.target.value)}>
        {groups.map((g) => <option key={g.id} value={g.id}>{g.scenario}, {g.mode} ({g.count})</option>)}
      </select>
      <select aria-label="Number of runs" className={cx(SELECT, '!h-8 !w-[130px]')} value={max} onChange={(e) => setMax(Number(e.target.value))}>
        {[10, 20, 50, 100].map((n) => <option key={n} value={n}>Last {n} runs</option>)}
      </select>
    </>
  );
  const panel = (title, key, props) => <ChartPanel title={title} times={lines.times} origin={0} labels={lines.labels} hints={lines.hints} series={lines[key]} onPick={(i) => openRun(runs[i].name)} {...props} />;
  const needed = ready && runs.length < 2;
  return (
    <Main tabs={tabs} actions={actions} className="grid grid-rows-[auto_42px_minmax(0,1fr)] gap-px">
      <Messages>
        {error && <Notice onClose={() => setError('')}>{error}</Notice>}
        {unread.length > 0 && (
          <Notice tone="warn">{plural(unread.length, 'result')} {unread.length === 1 ? 'is' : 'are'} not in the trend yet, because {unread.length === 1 ? 'its CSV has' : 'their CSVs have'} not been read.{' '}
            {reading ? <span role="status">{reading}</span> : <button type="button" className="border-0 bg-transparent p-0 text-accent underline" onClick={readAll}>Read {unread.length === 1 ? 'it' : 'them'} now</button>}</Notice>
        )}
      </Messages>
      <div className="row-start-2 flex items-center gap-4 px-3.5 bg-surface min-w-0">
        <label className="flex items-center gap-2 text-muted whitespace-nowrap">Show
          <select className={cx(SELECT, '!h-7 !w-[280px]')} value={transaction} onChange={(e) => setPicked(e.target.value)}>
            <option value="">All requests</option>
            {names.map((n) => <option key={n}>{n}</option>)}
          </select>
        </label>
        <Segmented label="Response time" value={metric} options={METRICS} onChange={setMetric} />
        <span className="flex-1" />
        <label className={cx(CHECKBOX, 'whitespace-nowrap')} title="Runs that were stopped, or whose VUs or duration differ from the latest run, are left out: their response times cannot be compared.">
          <input type="checkbox" className="m-0 w-4 h-4 accent-accent" checked={sameOnly} onChange={(e) => setSameOnly(e.target.checked)} />
          Same load only{sameOnly && other > 0 && <span className="text-muted">({plural(other, 'run')} left out)</span>}
        </label>
      </div>
      {needed ? (
        <div className="row-start-3 bg-surface"><Empty title={other ? 'No other run with the same load' : 'A trend needs at least two runs'} actions={other > 0 && <button type="button" className={BTN_OUTLINE} onClick={() => setSameOnly(false)}><Icon name="chart" />Show all runs</button>}>
          {other ? `The other ${plural(other, 'run')} used a different number of VUs or duration, or ${other === 1 ? 'was' : 'were'} stopped.` : `Run ${scenario} in ${mode} mode again with “Save results to CSV” enabled.`}</Empty></div>
      ) : ready && (
        <div className="row-start-3 grid grid-rows-[minmax(220px,1fr)_minmax(220px,1.15fr)] gap-px min-h-0 overflow-auto scroll-thin">
          <div className="grid grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)_minmax(0,1fr)] gap-px min-h-0">
            {panel(`Response time ${metric === 'avg' ? 'average' : metric}`, 'time', { digits: 0, unit: ' ms', note: transaction || 'all requests' })}
            {panel('Failed', 'failed', { digits: 2, unit: '%', note: transaction ? 'of transactions' : 'of requests' })}
            {panel('Transactions per second', 'rate')}
          </div>
          <div className={cx('grid gap-px min-h-0', sameOnly ? 'grid-cols-[minmax(0,1.8fr)_minmax(0,1fr)]' : 'grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]')}>
            <DataTable key={metric} title="Transactions" columns={txCols(sameOnly)} rows={rows} file={`${scenario}-${mode}-trend.csv`} initialSort="rank" searchKey="transaction" searchHint="Search transactions" onRow={(r) => setPicked(r.transaction === transaction ? '' : r.transaction)}
              actions={<span className="text-[12.5px] text-muted truncate" title={`Usual = the middle value of the earlier runs shown. Changes below ${LIMIT}% are treated as equal.`}>Latest run vs the usual</span>} />
            <DataTable key={`runs-${metric}`} title="Runs" columns={runCols(metric, label, sameOnly)} rows={table} file={`${scenario}-${mode}-runs.csv`} initialSort="" onRow={(r) => openRun(r.name)} />
          </div>
        </div>
      )}
    </Main>
  );
}
