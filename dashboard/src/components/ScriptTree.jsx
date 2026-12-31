import React from 'react';
import { readText } from '../lib/scriptTree.js';
import { cx, METHOD_COLOR } from '../lib/ui.js';
import { Caret } from './common.jsx';

const prop = (node, key) => node.object.items.find((it) => it.key === key)?.value?.source;
export const methodOf = (node) => { const m = prop(node, 'method'); return m ? readText(m).toUpperCase() : 'GET'; };
const short = (s, n = 60) => { const line = s.trim().split('\n')[0]; return line.length > n ? `${line.slice(0, n)}…` : line; };

const KIND = { bp: 'BP', init: 'Init', fn: 'Flow', transaction: 'Transaksi', batch: 'Paralel', block: 'Blok', delay: 'Jeda', header: 'Header', code: 'Kode' };

export function describe(node, src) {
  switch (node.kind) {
    case 'bp':          return prop(node, 'name') ? readText(prop(node, 'name')) : 'Business Process';
    case 'init':        return 'Sekali per VU';
    case 'fn':          return 'Tiap iterasi';
    case 'transaction': return readText(node.name.source);
    case 'batch':       return 'Kirim serentak';
    case 'block':       return `${node.keyword} (${short(node.condition.source, 40)})`;
    case 'api':         return readText(prop(node, 'name') || prop(node, 'url') || "''") || '(URL kosong)';
    case 'delay':       return `${node.args.map((a) => a.source).join('–')} detik`;
    case 'header':      return readText(node.args[0].source);
    default:            return short(src.slice(node.start, node.end));
  }
}

/* Tree ala JMeter. Navigasi keyboard: panah, Home/End; Alt+↑/↓ menggeser; Delete menghapus. */
export function ScriptTree({ roots, src, selected, onSelect, onMove, onRemove }) {
  const [closed, setClosed] = React.useState(() => new Set());
  const ref = React.useRef(null);
  const toggle = (path, close) => setClosed((s) => { const next = new Set(s); if (close ?? !s.has(path)) next.add(path); else next.delete(path); return next; });

  const rows = [];
  const collect = (nodes, level) => nodes.forEach((node) => {
    rows.push({ node, level });
    if (node.children && !closed.has(node.path)) collect(node.children, level + 1);
  });
  collect(roots, 1);
  // Item terpilih yang tersembunyi di dalam cabang tertutup: buka cabangnya.
  React.useEffect(() => {
    setClosed((s) => { const next = new Set([...s].filter((p) => !selected.startsWith(`${p}.`))); return next.size === s.size ? s : next; });
  }, [selected]);
  React.useEffect(() => { ref.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' }); }, [selected, src]);

  const focus = (row) => { if (row && onSelect(row.node.path)) requestAnimationFrame(() => ref.current?.querySelector('[aria-selected="true"]')?.focus()); };
  const onKeyDown = (e) => {
    const at = rows.findIndex((r) => r.node.path === selected);
    const row = rows[at];
    if (!row) return;
    const open = row.node.children && !closed.has(row.node.path);
    const act = {
      ArrowDown: () => (e.altKey ? onMove(1) : focus(rows[at + 1])),
      ArrowUp: () => (e.altKey ? onMove(-1) : focus(rows[at - 1])),
      ArrowRight: () => { if (row.node.children && !open) toggle(row.node.path, false); else if (open) focus(rows[at + 1]); },
      ArrowLeft: () => { if (open) toggle(row.node.path, true); else focus(rows.slice(0, at).findLast((r) => r.level < row.level)); },
      Home: () => focus(rows[0]), End: () => focus(rows.at(-1)), Delete: onRemove,
    }[e.key];
    if (act) { e.preventDefault(); act(); }
  };

  return (
    <ul ref={ref} role="tree" aria-label="Struktur script" onKeyDown={onKeyDown} className="m-0 p-1.5 list-none">
      {rows.map(({ node, level }) => {
        const on = node.path === selected, open = node.children && !closed.has(node.path);
        const method = node.kind === 'api' && methodOf(node);
        return (
          <li key={node.path} role="treeitem" aria-level={level} aria-selected={on} aria-expanded={node.children ? open : undefined} tabIndex={on ? 0 : -1}
            onClick={() => onSelect(node.path)} style={{ paddingLeft: `${(level - 1) * 16 + 4}px` }}
            className={cx('flex items-center gap-1.5 pr-2 py-[5px] rounded-md cursor-pointer text-[12.5px] -outline-offset-2', on ? 'bg-accent-soft text-head' : 'text-text hover:bg-border-soft')}>
            <span aria-hidden="true" className="grid place-items-center w-4 h-4 shrink-0" onClick={(e) => { if (node.children) { e.stopPropagation(); toggle(node.path); } }}>
              {node.children?.length > 0 && <Caret open={open} />}
            </span>
            <span className={cx('text-[10.5px] font-semibold shrink-0', method ? cx('font-mono w-[46px]', METHOD_COLOR[method]) : 'text-muted')}>{method || KIND[node.kind]}</span>
            <span className={cx('truncate', ['api', 'code', 'block', 'header'].includes(node.kind) ? 'font-mono text-[11.5px]' : CONTAINER_TEXT[node.kind])}>{describe(node, src)}</span>
          </li>
        );
      })}
    </ul>
  );
}
const CONTAINER_TEXT = { bp: 'font-semibold', transaction: 'font-medium' };
