import React from 'react';
import { fmtMs } from '../lib/format.js';
import { readExtract, readText, walk } from '../lib/scriptTree.js';
import { cx, METHOD_COLOR } from '../lib/ui.js';
import { Icon } from './Icon.jsx';

const prop = (node, key) => node.object.items.find((it) => it.key === key)?.value?.source;
export const methodOf = (node) => { const m = prop(node, 'method'); return m ? readText(m).toUpperCase() : 'GET'; };
const short = (s, n = 70) => { const line = s.trim().split('\n')[0]; return line.length > n ? `${line.slice(0, n)}…` : line; };
export const countOf = (node, kind) => { let n = 0; walk(node.children || [], (c) => { if (c.kind === kind) n++; }); return n; };

const ICON = { bp: 'gear', init: 'clock', fn: 'play', transaction: null, batch: 'swap', block: 'code', delay: 'clock', header: 'gear', code: 'code' };

export function describe(node, src) {
  switch (node.kind) {
    case 'off':         return node.inner.node ? describe(node.inner.node, node.inner.src) : short(node.inner.text);
    case 'bp':          return prop(node, 'name') ? readText(prop(node, 'name')) : 'Business Process';
    case 'init':        return 'Sekali per VU';
    case 'fn':          return 'Tiap iterasi';
    case 'transaction': return readText(node.name.source);
    case 'batch':       return 'Kirim bersamaan';
    case 'block':       return `${node.keyword === 'if' ? 'Bila' : 'Ulangi'} ${short(node.condition.source, 50)}`;
    case 'api':         return readText(prop(node, 'url') || prop(node, 'name') || "''") || '(URL kosong)';
    case 'delay':       return `Jeda ${node.args.map((a) => a.source).join(' sampai ')} detik`;
    case 'header':      return `Header ${readText(node.args[0].source)}`;
    default:            return short(src.slice(node.start, node.end));
  }
}

const saves = (node) => {
  const list = node.object.items.find((it) => it.key === 'extract')?.array?.items;
  if (!list?.length) return '';
  const names = list.map((e) => readExtract(e)?.name).filter(Boolean);
  return names.length === 1 && list.length === 1 ? names[0] : `${list.length} variabel`;
};

/* Baris yang tampil: "Tiap iterasi" hanya perlu disebut bila ada bagian "Sekali per VU". */
export function visibleRows(roots, closed) {
  const rows = [];
  const collect = (nodes, level) => nodes.forEach((node) => {
    const open = node.children && !closed.has(node.path);
    rows.push({ node, level, open });
    if (open) collect(node.children, level + 1);
  });
  for (const root of roots) {
    rows.push({ node: root, level: 1 });
    if (root.children.some((c) => c.kind === 'init')) collect(root.children, 1);
    else collect(root.children[0].children, 1);
  }
  return rows;
}

/* Langkah test. Keyboard: panah, Home/End; Alt+↑/↓ menggeser; Ctrl+/ menonaktifkan; Delete menghapus.
   calls & matches: hasil uji terakhir (lihat testResults.js). */
export function StepTable({ roots, src, selected, onSelect, onMove, onToggle, onRemove, calls, matches }) {
  const [closed, setClosed] = React.useState(() => new Set());
  const ref = React.useRef(null);
  const toggle = (path, close) => setClosed((s) => { const next = new Set(s); if (close ?? !s.has(path)) next.add(path); else next.delete(path); return next; });
  const rows = visibleRows(roots, closed);

  // Baris terpilih yang tersembunyi di dalam cabang tertutup: buka cabangnya.
  React.useEffect(() => {
    setClosed((s) => { const next = new Set([...s].filter((p) => !selected.startsWith(`${p}.`))); return next.size === s.size ? s : next; });
  }, [selected]);
  React.useEffect(() => { ref.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' }); }, [selected, src]);

  const focus = (row) => { if (row && onSelect(row.node.path)) requestAnimationFrame(() => ref.current?.querySelector('[aria-selected="true"]')?.focus()); };
  const onKeyDown = (e) => {
    const at = rows.findIndex((r) => r.node.path === selected);
    const row = rows[at];
    if (!row) return;
    const act = {
      ArrowDown: () => (e.altKey ? onMove(1) : focus(rows[at + 1])),
      ArrowUp: () => (e.altKey ? onMove(-1) : focus(rows[at - 1])),
      ArrowRight: () => { if (row.open === false) toggle(row.node.path, false); else if (row.open) focus(rows[at + 1]); },
      ArrowLeft: () => { if (row.open) toggle(row.node.path, true); else focus(rows.slice(0, at).findLast((r) => r.level < row.level)); },
      Home: () => focus(rows[0]), End: () => focus(rows.at(-1)), Delete: onRemove,
      '/': (e.ctrlKey || e.metaKey) && onToggle,
    }[e.key];
    if (act) { e.preventDefault(); act(); }
  };

  return (
    <table ref={ref} role="treegrid" aria-label="Langkah test" onKeyDown={onKeyDown} className="grid-table">
      <thead><tr><th scope="col" className="l">Transaksi dan request</th><th scope="col" className="l w-[20%]">Menyimpan</th><th scope="col" className="w-[13%]">Uji terakhir</th><th scope="col" className="w-[12%]">Status</th></tr></thead>
      <tbody>
        {rows.map(({ node, level, open }) => {
          const off = node.kind === 'off', real = off ? node.inner.node || { kind: 'code' } : node;
          const on = node.path === selected, method = real.kind === 'api' && methodOf(real);
          const group = node.kind === 'transaction' || node.kind === 'init' || node.kind === 'fn';
          const hits = (matches.get(node.path) || []).map((i) => calls[i]);
          const bad = hits.find((c) => !c.ok), shown = bad || hits[0];
          return (
            <tr key={node.path} role="row" aria-level={level} aria-selected={on} aria-expanded={open} tabIndex={on ? 0 : -1} onClick={() => onSelect(node.path)}
              className={cx('cursor-pointer -outline-offset-2', on ? 'bg-accent-soft' : group ? 'bg-surface-2' : 'hover:bg-surface-2')}>
              <th scope="row" className={cx('max-w-0 w-[55%]', group ? '!font-semibold' : '!font-normal')} style={{ paddingLeft: 12 + (level - 1) * 22 }}>
                <span className="flex items-center gap-2 min-h-[19px]">
                  {open !== undefined
                    ? <span aria-hidden="true" onClick={(e) => { e.stopPropagation(); toggle(node.path); }} className={cx('flex text-muted', !open && '-rotate-90')}><Icon name="down" size={14} /></span>
                    : (off ? 'power' : ICON[node.kind]) && <span className="flex text-muted"><Icon name={off ? 'power' : ICON[node.kind]} size={14} /></span>}
                  {method && <span className={cx('font-mono text-[12.5px] font-semibold w-[46px] shrink-0', (!off && METHOD_COLOR[method]) || 'text-muted')}>{method}</span>}
                  <span className={cx('truncate', (method || real.kind === 'code') && 'font-mono text-[13px]', off && 'text-muted line-through')}>{describe(node, src)}</span>
                  {node.kind === 'bp' && <span className="text-muted">nama, parameter</span>}
                </span>
              </th>
              <td className="l text-muted">{method && !off && saves(node)}</td>
              <td>{shown && <>{hits.length > 1 && <span className="text-muted">{hits.length}× </span>}{fmtMs(shown.duration)}</>}</td>
              <td>{shown ? <span className={cx('font-medium', shown.ok ? 'text-good' : 'text-bad')}>{shown.bodyOk === false ? 'isi salah' : shown.status || 'gagal'}</span>
                : off ? <span className="text-muted">Nonaktif</span> : node.kind === 'transaction' ? <span className="text-muted">{countOf(node, 'api')} request</span> : null}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
