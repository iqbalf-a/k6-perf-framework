import React from 'react';
import { judgeSla } from '../../shared/sla.js';
import { getJson } from '../lib/api.js';
import { fmtDay, fmtDuration, fmtMs, fmtN, fmtPct, plural } from '../lib/format.js';
import { system } from '../lib/runs.js';
import { BTN_OUTLINE } from '../lib/ui.js';
import { DataTable } from '../components/DataTable.jsx';
import { Icon } from '../components/Icon.jsx';
import { Kpis } from '../components/Kpis.jsx';
import { resultId, verdictText } from '../components/Lists.jsx';
import { Main, Messages, Notice } from '../components/common.jsx';
import { SLA_COLS, slaRows } from './ResultView.jsx';

const ms = (key, label) => ({ key, label, csvLabel: `${label} (ms)`, format: fmtMs, csv: (v) => (v == null ? '' : Number(v).toFixed(1)) });
const COLS = [
  { key: 'name', label: 'Transaction', className: () => 'text-head font-medium' }, { key: 'n', label: 'Count', format: fmtN },
  { key: 'fail', label: 'Failed', format: fmtN, className: (v) => (v > 0 ? 'text-bad font-semibold' : 'text-muted') },
  ms('avg', 'Average'), ms('p90', 'p90'), ms('p95', 'p95'), ms('p99', 'p99'),
];

/* A result whose CSV was deleted: the figures that were kept for Trends. item = a row of `kept`
   in /api/results. */
export function KeptResult({ tabs, active, item, onTrend, onDelete }) {
  const [s, setS] = React.useState(null);
  const [error, setError] = React.useState('');
  React.useEffect(() => { getJson(`/api/results/summary?${new URLSearchParams({ name: item.name })}`).then((d) => setS(d.summary), (e) => setError(e.message)); }, [item.name]);
  React.useEffect(() => { if (active) system.set({ path: 'CSV deleted, figures kept' }); }, [active]);
  const sla = React.useMemo(() => s && judgeSla(s.sla, s.tx || []), [s]);
  const actions = (
    <>
      <button type="button" className={BTN_OUTLINE} onClick={onTrend}><Icon name="trend" />Trend</button>
      {onDelete && <button type="button" className={BTN_OUTLINE} onClick={onDelete}><Icon name="trash" />Remove from Trends</button>}
    </>
  );
  return (
    <Main tabs={tabs} actions={actions} className="grid grid-rows-[auto_auto_minmax(0,1fr)] gap-px">
      <Messages>
        {error ? <Notice>{error}</Notice> : <Notice tone="warn">The CSV of this result was deleted. These are the figures that were kept; the charts and API tables are no longer available.</Notice>}
      </Messages>
      {s && (
        <>
          <div className="row-start-2"><Kpis items={[
            { label: 'Run', value: fmtDay(item.mtime), sub: [item.scenario, item.mode, s.by?.name].filter(Boolean).join(', '), wide: true },
            ...(sla ? [{ label: 'SLA', value: verdictText(sla.passed), sub: `${sla.met} of ${plural(sla.total, 'transaction')} passed`, tone: sla.passed ? 'good' : sla.passed === false ? 'bad' : 'warn' }] : []),
            { label: 'p95', value: fmtMs(s.p95), sub: `average ${fmtMs(s.avg)}` },
            { label: 'Requests', value: fmtN(s.reqs), sub: `${(s.reqs / Math.max(1, s.seconds)).toFixed(1)} per second` },
            { label: 'Failed', value: fmtPct(s.errorPct), sub: plural(s.errors, 'request'), tone: s.errors > 0 ? 'bad' : undefined },
            { label: 'VUs', value: fmtN(s.vus), sub: `${fmtDuration(s.seconds * 1000)}${s.stopped ? ', stopped early' : ''}` },
          ]} /></div>
          <div className="row-start-3 grid gap-px min-h-0" style={{ gridTemplateRows: sla ? 'minmax(0,1.5fr) minmax(0,1fr)' : 'minmax(0,1fr)' }}>
            <DataTable title="Transactions" columns={COLS} rows={s.tx || []} file={`${resultId(item)}-transactions.csv`} initialSort="p95" searchKey="name" searchHint="Search transactions" />
            {sla && <DataTable title="SLA" columns={SLA_COLS} rows={slaRows(sla)} file={`${resultId(item)}-sla.csv`} initialSort="order" />}
          </div>
        </>
      )}
    </Main>
  );
}
