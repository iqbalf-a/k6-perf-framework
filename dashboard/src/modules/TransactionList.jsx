import React from 'react';
import { jumpTo } from '../lib/jump.js';
import { useList } from '../lib/useTabs.js';
import { DataTable } from '../components/DataTable.jsx';
import { Main, Notice } from '../components/common.jsx';

const COLUMNS = [
  { key: 'name', label: 'Transaction' }, { key: 'channel', label: 'Channel' }, { key: 'bp', label: 'Script' },
  { key: 'requests', label: 'Requests', format: (v) => v }, { key: 'note', label: 'Notes', className: () => 'text-muted' },
];

/* All transactions from every script. Click a row to open its step. */
export function TransactionList({ tabs, active, go }) {
  const { list, error } = useList('/api/scripts/transactions', (d) => d, active);
  const rows = React.useMemo(() => {
    const at = new Map();
    for (const t of list?.transactions || []) at.set(t.name, new Set(at.get(t.name)).add(`${t.channel}/${t.bp}`));
    return (list?.transactions || []).map((t) => {
      const others = [...at.get(t.name)].filter((p) => p !== `${t.channel}/${t.bp}`);
      return { ...t, shared: others.length > 0, note: others.length ? `Same name as ${others.join(', ')}` : t.once ? 'Once per VU' : '' };
    });
  }, [list]);
  const same = rows.filter((r) => r.shared).length;
  return (
    <Main tabs={tabs} className="grid grid-rows-[auto_minmax(0,1fr)]">
      <div className={error || list?.skipped.length || same ? 'grid gap-1.5 p-2 bg-surface' : undefined}>
        {error && <Notice>{error}</Notice>}
        {same > 0 && <Notice tone="warn">Transactions that share a name with another script: {same}. If both run in the same scenario, their figures are merged into one row in the test results.</Notice>}
        {list?.skipped.length > 0 && <Notice tone="warn">Cannot be read as steps, so not included in the list: {list.skipped.join(', ')}.</Notice>}
      </div>
      <DataTable title="Transactions" columns={COLUMNS} rows={rows} file="transactions.csv" initialSort="name" initialDir="asc" searchKey="name" searchHint="Search transactions" filterKey="channel" filterHint="All channels"
        empty={list ? 'No transactions yet.' : 'Loading…'} onRow={(r) => { jumpTo(`${r.channel}/${r.bp}`, r.line); go(`script/${r.channel}/${r.bp}`); }} />
    </Main>
  );
}
