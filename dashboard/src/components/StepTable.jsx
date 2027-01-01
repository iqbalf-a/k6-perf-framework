import React from 'react';
import { fmtMs, plural } from '../lib/format.js';
import { choiceShares, headerFlow, OPS, readCondition, readExtract, readLoop, readText, walk } from '../lib/scriptTree.js';
import { BTN_ICON, cx, METHOD_COLOR } from '../lib/ui.js';
import { Icon } from './Icon.jsx';

const prop = (node, key) => node.object.items.find((it) => it.key === key)?.value?.source;
export const methodOf = (node) => { const m = prop(node, 'method'); return m ? readText(m).toUpperCase() : 'GET'; };
const short = (s, n = 70) => { const line = s.trim().split('\n')[0]; return line.length > n ? `${line.slice(0, n)}…` : line; };
export const countOf = (node, kind) => { let n = 0; walk(node.children || [], (c) => { if (c.kind === kind) n++; }); return n; };

const ICON = { bp: 'gear', init: 'clock', fn: 'play', transaction: null, batch: 'swap', random: 'random', delay: 'clock', code: 'code' };

/* Header steps: [label, icon]. */
export const HEADER = {
  addAutoHeader:    ['Auto header', 'headerAll'],
  addHeader:        ['One-time header', 'headerOnce'],
  deleteAutoHeader: ['Stop auto header', 'x'],
  clearAutoHeaders: ['Stop all auto headers', 'x'],
};
const headerReach = (node, used) => {
  if (node.fn === 'deleteAutoHeader' || node.fn === 'clearAutoHeaders') return 'No longer sent after this';
  if (!used) return 'Not used by any request in this tree';
  return node.fn === 'addHeader' ? 'Next request only' : `All following requests (${used})`;
};

const plainValue = (text) => text.replace(/^\$\{([\w$.]+)\}$/, '$1');
const conditionText = (source) => {
  const c = readCondition(source);
  return c ? [plainValue(c.left), OPS.find(([op]) => op === c.op)[1], plainValue(c.right)].filter(Boolean).join(' ') : short(source, 50);
};
function blockText({ keyword, condition: { source } }) {
  if (keyword === 'if') return `If ${conditionText(source)}`;
  if (keyword === 'while') return `Repeat while ${conditionText(source)}`;
  const loop = readLoop(source);
  if (!loop) return `Repeat ${short(source, 50)}`;
  return `Repeat ${loop.times}${loop.to && ` to ${loop.to}`} ${loop.times === '1' && !loop.to ? 'time' : 'times'}${loop.until && `, while ${conditionText(loop.until)}`}`;
}
const iconOf = (node) => (node.kind === 'header' ? HEADER[node.fn][1] : node.kind === 'block' ? (node.keyword === 'if' ? 'branch' : 'reload') : ICON[node.kind]);
/* "3 options, nothing in 10%" */
const randomText = (node) => {
  const shares = choiceShares(node), rest = shares ? 100 - shares.reduce((a, b) => a + b, 0) : 0;
  return `${plural(node.children.length, 'option')}${rest > 0.01 ? `, nothing in ${+rest.toFixed(1)}%` : ''}`;
};

export function describe(node, src) {
  switch (node.kind) {
    case 'off':         return node.inner.node ? describe(node.inner.node, node.inner.src) : short(node.inner.text);
    case 'bp':          return prop(node, 'name') ? readText(prop(node, 'name')) : 'Business Process';
    case 'init':        return 'Once per VU';
    case 'fn':          return 'Every iteration';
    case 'transaction': return readText(node.name.source);
    case 'batch':       return 'Send in parallel';
    case 'block':       return blockText(node);
    case 'random':      return 'Random choice';
    case 'choice':      return prop(node, 'name') ? readText(prop(node, 'name')) : `Option ${Number(node.path.split('.').at(-1)) + 1}`;
    case 'api':         return readText(prop(node, 'url') || prop(node, 'name') || "''") || '(empty URL)';
    case 'delay':       return `Think time ${node.args.map((a) => a.source).join(' to ')} s`;
    case 'header':      return [HEADER[node.fn][0], node.args[0] && readText(node.args[0].source)].filter(Boolean).join(' ');
    default:            return short(src.slice(node.start, node.end));
  }
}

const saves = (node) => {
  const list = node.object.items.find((it) => it.key === 'extract')?.array?.items;
  if (!list?.length) return '';
  const names = list.map((e) => readExtract(e)?.name).filter(Boolean);
  return names.length === 1 && list.length === 1 ? names[0] : plural(list.length, 'variable');
};

/* Visible rows: "Every iteration" is only mentioned when there is a "Once per VU" section.
   lines: for each parent, whether its branch line continues below this row. */
export function visibleRows(roots, closed) {
  const rows = [];
  const collect = (nodes, level, parents = []) => nodes.forEach((node, i) => {
    const open = node.children && !closed.has(node.path), lines = level > 1 ? [...parents, i < nodes.length - 1] : [];
    rows.push({ node, level, open, lines });
    if (open) collect(node.children, level + 1, lines);
  });
  for (const root of roots) {
    rows.push({ node: root, level: 1, lines: [] });
    if (root.children.some((c) => c.kind === 'init')) collect(root.children, 1);
    else collect(root.children[0].children, 1);
  }
  return rows;
}

const START = 14, STEP = 24;   // px: left edge of the table, and the width of one level

/* Branch line from the parent to this step. */
function Branch({ lines, wide }) {
  return lines.map((more, i) => {
    const own = i === lines.length - 1, left = START + i * STEP + 7;
    return (
      <React.Fragment key={i}>
        {(own || more) && <span aria-hidden="true" className="absolute top-0 w-px bg-branch" style={{ left, height: more ? '100%' : '50%' }} />}
        {own && <span aria-hidden="true" className="absolute top-1/2 h-px bg-branch" style={{ left, width: wide ? 32 : 14 }} />}
      </React.Fragment>
    );
  });
}

/* Test steps. Keyboard: arrows, Home/End; Alt+↑/↓ moves; Ctrl+/ disables; Delete deletes.
   calls & matches: last test results (see testResults.js). */
export function StepTable({ roots, src, selected, onSelect, onMove, onToggle, onRemove, calls, matches }) {
  const [closed, setClosed] = React.useState(() => new Set());
  const ref = React.useRef(null);
  const toggle = (path, close) => setClosed((s) => { const next = new Set(s); if (close ?? !s.has(path)) next.add(path); else next.delete(path); return next; });
  const rows = visibleRows(roots, closed);
  const { uses } = React.useMemo(() => headerFlow(roots), [roots]);
  const shares = React.useMemo(() => { const out = new Map(); walk(roots, (n) => { if (n.kind === 'random') choiceShares(n)?.forEach((v, i) => out.set(n.children[i].path, v)); }); return out; }, [roots]);
  const branches = []; walk(roots, (n) => { if (n.kind === 'transaction') branches.push(n.path); });
  const allClosed = branches.length > 0 && branches.every((p) => closed.has(p));
  const closeAll = () => {
    const parent = branches.find((p) => selected.startsWith(`${p}.`));   // the selection must not be hidden
    if (!allClosed && parent && !onSelect(parent)) return;
    setClosed(new Set(allClosed ? [] : branches));
  };

  // The selected row is hidden inside a collapsed branch: expand it.
  React.useEffect(() => {
    setClosed((s) => { const next = new Set([...s].filter((p) => !selected.startsWith(`${p}.`))); return next.size === s.size ? s : next; });
  }, [selected]);
  React.useEffect(() => { ref.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' }); }, [selected, src]);

  const failsIn = (tx) => { let n = 0; walk(tx.children, (c) => { if ((matches.get(c.path) || []).some((i) => !calls[i].ok)) n++; }); return n; };
  // Steps behind an if or an option of a random step that the shown iteration did not reach.
  const skipped = (node) => { let apis = 0, hit = false; walk(node.children, (c) => { if (c.kind === 'api') { apis++; hit ||= matches.has(c.path); } }); return calls.length > 0 && apis > 0 && !hit; };
  const focus = (row) => { if (row && onSelect(row.node.path)) requestAnimationFrame(() => ref.current?.querySelector('[aria-selected="true"]')?.focus()); };
  // After a change the row can be a new element: keep the keyboard on it.
  const keep = (change) => { change(); requestAnimationFrame(() => ref.current?.querySelector('[aria-selected="true"]')?.focus()); };
  const onKeyDown = (e) => {
    const at = rows.findIndex((r) => r.node.path === selected);
    const row = rows[at];
    if (!row) return;
    const act = {
      ArrowDown: () => (e.altKey ? keep(() => onMove(1)) : focus(rows[at + 1])),
      ArrowUp: () => (e.altKey ? keep(() => onMove(-1)) : focus(rows[at - 1])),
      ArrowRight: () => { if (row.open === false) toggle(row.node.path, false); else if (row.open) focus(rows[at + 1]); },
      ArrowLeft: () => { if (row.open) toggle(row.node.path, true); else focus(rows.slice(0, at).findLast((r) => r.level < row.level)); },
      Home: () => focus(rows[0]), End: () => focus(rows.at(-1)), Delete: () => keep(onRemove),
      '/': (e.ctrlKey || e.metaKey) && (() => keep(onToggle)),
    }[e.key];
    if (act) { e.preventDefault(); act(); }
  };

  return (
    <table ref={ref} role="treegrid" aria-label="Test steps" onKeyDown={onKeyDown} className="grid-table step-table">
      <thead><tr><th scope="col" className="l !py-0"><span className="flex items-center gap-1">Transactions and requests
        {branches.length > 1 && <button type="button" onClick={closeAll} className={cx(BTN_ICON, '!h-[26px]')} title={allClosed ? 'Expand all transactions' : 'Collapse all transactions'} aria-label={allClosed ? 'Expand all transactions' : 'Collapse all transactions'}><Icon name={allClosed ? 'expand' : 'collapse'} size={14} /></button>}</span></th><th scope="col" className="l w-[20%]">Saves</th><th scope="col" className="w-[13%]">Last test</th><th scope="col" className="w-[12%]">Status</th></tr></thead>
      <tbody>
        {rows.map(({ node, level, open, lines }) => {
          const off = node.kind === 'off', real = off ? node.inner.node || { kind: 'code' } : node;
          const on = node.path === selected, method = real.kind === 'api' && methodOf(real);
          const part = node.kind === 'init' || node.kind === 'fn', tx = node.kind === 'transaction';
          const icon = off ? 'power' : iconOf(node), header = real.kind === 'header';
          const quiet = ['delay', 'header', 'code'].includes(real.kind), failed = tx ? failsIn(node) : 0;
          const logic = !off && ['block', 'random', 'choice'].includes(node.kind), share = shares.get(node.path);
          const hits = (matches.get(node.path) || []).map((i) => calls[i]);
          const bad = hits.find((c) => !c.ok), shown = bad || hits[0];
          return (
            <tr key={node.path} role="row" aria-level={level} aria-selected={on} aria-expanded={open} tabIndex={on ? 0 : -1} onClick={() => onSelect(node.path)}
              className={cx('cursor-pointer -outline-offset-2', part ? 'step-part' : tx ? 'step-tx' : quiet && 'step-quiet', on ? 'bg-accent-soft' : part ? 'bg-bg' : tx ? 'bg-surface-2' : 'hover:bg-surface-2')}>
              <th scope="row" colSpan={logic ? 2 : 1} className={cx('relative max-w-0 w-[55%]', part || tx ? '!font-semibold' : '!font-normal')} style={{ paddingLeft: START + (level - 1) * STEP }}>
                <Branch lines={lines} wide={!!method && !off} />
                <span className="flex items-center gap-2 min-h-[19px]">
                  {open !== undefined
                    ? <span aria-hidden="true" onClick={(e) => { e.stopPropagation(); toggle(node.path); }} className={cx('flex text-muted', !open && '-rotate-90')}><Icon name="down" size={14} /></span>
                    : <span className="flex justify-center w-[14px] shrink-0 text-muted">{icon && <Icon name={icon} size={14} />}</span>}
                  {logic && icon && <span className="flex shrink-0 text-accent"><Icon name={icon} size={14} /></span>}
                  {logic && node.kind === 'choice' && <span className="w-[46px] shrink-0 tabular-nums font-semibold text-head">{share === undefined ? '?' : `${+share.toFixed(1)}%`}</span>}
                  {method && <span className={cx('font-mono text-[12.5px] font-semibold w-[46px] shrink-0', (!off && METHOD_COLOR[method]) || 'text-muted')}>{method}</span>}
                  <span className={cx('truncate', (method || real.kind === 'code') && 'font-mono text-[13px]', quiet && 'text-muted', off && 'text-muted line-through')}>{header ? <>{HEADER[real.fn][0]}{real.args[0] && <span className={cx('ml-2 font-mono text-[12.5px]', !off && 'text-text')}>{readText(real.args[0].source)}</span>}</> : describe(node, src)}</span>
                  {logic && node.kind === 'random' && <span className="text-muted truncate">{randomText(node)}</span>}
                  {node.kind === 'bp' && <span className="text-muted">name, parameters</span>}
                </span>
              </th>
              {header && !off ? <td colSpan={3} className="l text-muted">{headerReach(node, uses.get(node.path))}</td> : <>
              {!logic && <td className="l text-muted">{method && !off && saves(node)}</td>}
              <td>{shown && <>{hits.length > 1 && <span className="text-muted">{hits.length}× </span>}{fmtMs(shown.duration)}</>}</td>
              <td>{shown ? <span className={cx('font-medium', shown.ok ? 'text-good' : 'text-bad')}>{shown.bodyOk === false ? 'unexpected content' : shown.status || 'failed'}</span>
                : off ? <span className="text-muted">Disabled</span> : failed ? <span className="font-medium text-bad">{failed} failed</span> : tx ? <span className="text-muted">{plural(countOf(node, 'api'), 'request')}</span>
                : logic && node.kind !== 'random' ? <span className="text-muted">{node.children.length === 0 ? 'Empty' : skipped(node) && 'Not run'}</span> : null}</td></>}
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
