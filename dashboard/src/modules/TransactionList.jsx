import React from 'react';
import { jumpTo } from '../lib/jump.js';
import { useList } from '../lib/useTabs.js';
import { DataTable } from '../components/DataTable.jsx';
import { Main, Notice } from '../components/common.jsx';

const COLUMNS = [
  { key: 'name', label: 'Transaksi' }, { key: 'channel', label: 'Channel' }, { key: 'bp', label: 'Script' },
  { key: 'requests', label: 'Request', format: (v) => v }, { key: 'note', label: 'Catatan', className: () => 'text-muted' },
];

/* Semua transaksi dari seluruh script. Klik satu baris untuk membuka langkahnya. */
export function TransactionList({ tabs, active, go }) {
  const { list, error } = useList('/api/scripts/transactions', (d) => d, active);
  const rows = React.useMemo(() => {
    const at = new Map();
    for (const t of list?.transactions || []) at.set(t.name, new Set(at.get(t.name)).add(`${t.channel}/${t.bp}`));
    return (list?.transactions || []).map((t) => {
      const others = [...at.get(t.name)].filter((p) => p !== `${t.channel}/${t.bp}`);
      return { ...t, note: others.length ? `Nama sama dengan ${others.join(', ')}` : t.once ? 'Sekali per VU' : '' };
    });
  }, [list]);
  const same = rows.filter((r) => r.note.startsWith('Nama')).length;
  return (
    <Main tabs={tabs} className="grid grid-rows-[auto_minmax(0,1fr)]">
      <div className={error || list?.skipped.length || same ? 'grid gap-1.5 p-2 bg-surface' : undefined}>
        {error && <Notice>{error}</Notice>}
        {same > 0 && <Notice tone="warn">{same} transaksi memakai nama yang sama dengan script lain. Bila dijalankan dalam satu scenario, angkanya tergabung jadi satu baris di hasil test.</Notice>}
        {list?.skipped.length > 0 && <Notice tone="warn">Tidak terbaca sebagai langkah, jadi tidak ikut di daftar: {list.skipped.join(', ')}.</Notice>}
      </div>
      <DataTable title="Transaksi" columns={COLUMNS} rows={rows} file="daftar-transaksi.csv" initialSort="name" initialDir="asc" searchKey="name" searchHint="Cari transaksi" filterKey="channel" filterHint="Semua channel"
        empty={list ? 'Belum ada transaksi.' : 'Memuat…'} onRow={(r) => { jumpTo(`${r.channel}/${r.bp}`, r.line); go(`script/${r.channel}/${r.bp}`); }} />
    </Main>
  );
}
