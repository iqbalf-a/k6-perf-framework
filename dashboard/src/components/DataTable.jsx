import React from 'react';
import { BTN_GHOST, INPUT, SELECT, cx, download } from '../lib/ui.js';
import { Icon } from './Icon.jsx';
import { Panel } from './common.jsx';

const quote = (v) => (typeof v === 'string' ? `"${v.replace(/"/g, '""')}"` : v ?? '');

// BOM so Excel reads UTF-8 correctly.
const downloadCsv = (lines, filename) => download(['\uFEFF', lines.join('\r\n')], 'text/csv', filename);

/* Table with sorting, search, and CSV export.
   columns: [{ key, label, format?(v,row), csv?(v,row), className?(v,row) }]
     columns without `format` = text (left-aligned); columns with `format` = numbers (right-aligned)
   actions: extra buttons before the search box; children: content above the table
   onRow(row): called when a row is clicked (the first column becomes a button)
   searchKey / filterKey: column for the search box / dropdown (optional) */
export function DataTable({ title, columns, rows, file, initialSort, searchKey, searchHint, filterKey, filterHint, actions, className, onRow, initialDir = 'desc', empty }) {
  const [sort, setSort] = React.useState({ key: initialSort, dir: initialDir });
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

  // First click: text A→Z, numbers largest first.
  const toggle = (c) => setSort((s) => (s.key === c.key
    ? { key: c.key, dir: s.dir === 'asc' ? 'desc' : 'asc' }
    : { key: c.key, dir: c.format ? 'desc' : 'asc' }));

  const exportCsv = () => downloadCsv([
    columns.map((c) => c.csvLabel || c.label).join(','),
    ...shown.map((r) => columns.map((c) => (c.csv ? c.csv(r[c.key], r) : quote(r[c.key]))).join(',')),
  ], file);

  return (
    <Panel className={className} title={<>{title} <span className="font-normal text-muted tabular-nums">{shown.length === rows.length ? rows.length : `${shown.length} of ${rows.length}`}</span></>}
      actions={(
        <>
          {actions}
          {options.length > 1 && (
            <select aria-label={filterHint} value={filter} onChange={(e) => setFilter(e.target.value)} className={cx(SELECT, '!h-7 !w-auto max-w-[200px]')}>
              <option value="">{filterHint}</option>
              {options.map((o) => <option key={o}>{o}</option>)}
            </select>
          )}
          {searchKey && rows.length > 5 && <input type="search" aria-label={searchHint} className={cx(INPUT, '!h-7 !w-[160px]')} placeholder={searchHint} value={search} onChange={(e) => setSearch(e.target.value)} />}
          <button type="button" className={BTN_GHOST} onClick={exportCsv} disabled={shown.length === 0}><Icon name="downArrow" size={14} />Export CSV</button>
        </>
      )}>
      <table className="grid-table" aria-label={`Table ${title}`}>
        <thead>
          <tr>
            {columns.map((c) => {
              const on = sort.key === c.key;
              return (
                <th key={c.key} scope="col" aria-sort={on ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none'} className={cx(!c.format && 'l')}>
                  <button type="button" onClick={() => toggle(c)} className={cx('inline-flex items-center gap-1 border-0 bg-transparent p-0 font-medium hover:text-head', on && 'text-head')}>
                    {c.label}<span aria-hidden="true" className={cx('text-[8px]', c.format && '-order-1', !on && 'invisible')}>{sort.dir === 'asc' ? '▲' : '▼'}</span>
                  </button>
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {shown.map((r, i) => (
            <tr key={i} className={cx('hover:bg-surface-2', onRow && 'cursor-pointer')} onClick={onRow && (() => onRow(r))}>
              {columns.map((c, n) => <td key={c.key} title={c.format ? undefined : r[c.key]} className={cx(!c.format && 'l max-w-[360px] truncate', c.className?.(r[c.key], r))}>{c.format ? c.format(r[c.key], r) : onRow && n === 0 ? <button type="button" className="border-0 bg-transparent p-0 text-head font-medium">{r[c.key]}</button> : r[c.key]}</td>)}
            </tr>
          ))}
          {shown.length === 0 && <tr><td colSpan={columns.length} className="l text-muted">{(!rows.length && empty) || 'No matching rows.'}</td></tr>}
        </tbody>
      </table>
    </Panel>
  );
}
