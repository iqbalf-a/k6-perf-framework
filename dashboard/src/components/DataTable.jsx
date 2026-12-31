import React from 'react';
import { BTN_OUTLINE, CARD, INPUT, PANEL_H2R, cx } from '../lib/ui.js';

const quote = (v) => (typeof v === 'string' ? `"${v.replace(/"/g, '""')}"` : v ?? '');

function downloadCsv(lines, filename) {
  // BOM supaya Excel membaca UTF-8 dengan benar.
  const url = URL.createObjectURL(new Blob(['\uFEFF', lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' }));
  const a = Object.assign(document.createElement('a'), { href: url, download: filename });
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/* Tabel dengan sort, pencarian, dan ekspor CSV.
   columns: [{ key, label, format?(v,row), csv?(v,row), className?(v,row) }]
     kolom tanpa `format` = teks (rata kiri); kolom dengan `format` = angka (rata kanan)
   searchKey / filterKey: kolom untuk kotak cari / dropdown (opsional) */
export function DataTable({ title, columns, rows, file, initialSort, searchKey, searchHint, filterKey, filterHint }) {
  const [sort, setSort] = React.useState({ key: initialSort, dir: 'desc' });
  const [search, setSearch] = React.useState('');
  const [filter, setFilter] = React.useState('');

  const options = React.useMemo(() => (filterKey ? [...new Set(rows.map((r) => r[filterKey]).filter(Boolean))].sort() : []), [rows, filterKey]);
  const shown = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    const cmp = (a, b) => (typeof a === 'string' ? a.localeCompare(b) : (a ?? 0) - (b ?? 0));
    return rows
      .filter((r) => (!filter || r[filterKey] === filter) && (!q || r[searchKey].toLowerCase().includes(q)))
      .sort((a, b) => cmp(a[sort.key], b[sort.key]) * (sort.dir === 'asc' ? 1 : -1));
  }, [rows, search, filter, sort, searchKey, filterKey]);

  // Klik pertama: teks A→Z, angka terbesar dulu.
  const toggle = (c) => setSort((s) => (s.key === c.key
    ? { key: c.key, dir: s.dir === 'asc' ? 'desc' : 'asc' }
    : { key: c.key, dir: c.format ? 'desc' : 'asc' }));

  const exportCsv = () => downloadCsv([
    columns.map((c) => c.label).join(','),
    ...shown.map((r) => columns.map((c) => (c.csv ? c.csv(r[c.key], r) : quote(r[c.key]))).join(',')),
  ], file);

  return (
    <div className={cx(CARD, 'overflow-hidden')}>
      <div className="flex items-center gap-2.5 py-3 px-5 flex-wrap">
        <h3 className={cx(PANEL_H2R, 'mr-auto')}>{title} <span className="font-normal text-faint tabular-nums">{shown.length === rows.length ? rows.length : `${shown.length} dari ${rows.length}`}</span></h3>
        {options.length > 1 && (
          <select aria-label={filterHint} value={filter} onChange={(e) => setFilter(e.target.value)} className={cx(INPUT, '!w-auto max-w-[220px] !py-1')}>
            <option value="">{filterHint}</option>
            {options.map((o) => <option key={o}>{o}</option>)}
          </select>
        )}
        {searchKey && <input aria-label={searchHint} className={cx(INPUT, '!w-[180px] !py-1')} placeholder={searchHint} value={search} onChange={(e) => setSearch(e.target.value)} />}
        <button type="button" className={BTN_OUTLINE} onClick={exportCsv} disabled={shown.length === 0}>Export CSV</button>
      </div>
      <div className="max-h-[340px] overflow-auto scroll-thin border-t border-border" tabIndex={0} role="region" aria-label={`Tabel ${title}`}>
        <table className="w-full border-separate border-spacing-0 text-[12px]">
          <thead>
            <tr>
              {columns.map((c, i) => {
                const on = sort.key === c.key;
                return (
                  <th key={c.key} aria-sort={on ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none'}
                    className={cx('sticky top-0 z-10 bg-surface-2 border-b border-border p-0 whitespace-nowrap', i === 0 && 'pl-2.5', i === columns.length - 1 && 'pr-2.5')}>
                    <button type="button" onClick={() => toggle(c)}
                      className={cx('w-full flex items-center gap-1 bg-transparent border-0 py-2 px-2.5 text-[11px] font-semibold cursor-pointer hover:text-head',
                        c.format && 'justify-end', on ? 'text-head' : 'text-muted')}>
                      {c.label}<span aria-hidden="true" className={cx('text-[8px]', !on && 'invisible')}>{sort.dir === 'asc' ? '▲' : '▼'}</span>
                    </button>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {shown.map((r, i) => (
              <tr key={i} className="hover:bg-border-soft">
                {columns.map((c, j) => (
                  <td key={c.key} className={cx('py-2 px-2.5 border-b border-border-soft', j === 0 && 'pl-5', j === columns.length - 1 && 'pr-5',
                    c.format ? 'text-right tabular-nums whitespace-nowrap' : 'text-left break-words max-w-[360px]', c.className?.(r[c.key], r))}>
                    {c.format ? c.format(r[c.key], r) : r[c.key]}
                  </td>
                ))}
              </tr>
            ))}
            {shown.length === 0 && <tr><td colSpan={columns.length} className="py-4 px-5 text-muted">Tidak ada baris yang cocok.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}
