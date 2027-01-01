import React from 'react';
import { readRule, writeRule } from '../lib/dataRule.js';
import { sampleOf, setParam, typeLabel, TYPES, writeParam } from '../lib/params.js';
import { BTN_OUTLINE, cx, LINK } from '../lib/ui.js';
import { Field } from './Field.jsx';
import { Icon } from './Icon.jsx';
import { Choice, ParamFields, ruleFromParam, Sample } from './ParamFields.jsx';
import { RuleFields } from './RuleFields.jsx';
import { CopyButton, Notice } from './common.jsx';

const Hint = ({ children }) => <p className="m-0 text-[12.5px] text-muted">{children}</p>;
const text = (v) => (typeof v === 'string' ? v : JSON.stringify(v));
const GROUPS = [
  ['declared', 'Declared', 'Values are prepared before the iteration starts. Read with data.name.', 'None yet. Click Add parameter: date, text, CSV, random number, VU number, and more.'],
  ['session', 'From responses', 'Set while the script runs, from the response of an earlier request. Read with session.name.', 'None yet. Test the script, then click a value in the Response panel to save it.'],
  ['channel', 'From channel', 'From parameter.config.js, the same for every BP. Read with parameter.name.', null],
];

/* Values used by the BP. rows: [{ id, group, name, type, text, value, count }] */
export function ParamTable({ rows, selected, onSelect }) {
  const ref = React.useRef(null);
  const order = GROUPS.flatMap(([g]) => rows.filter((r) => r.group === g));
  const onKeyDown = (e) => {
    const step = { ArrowDown: 1, ArrowUp: -1 }[e.key], next = step && order[order.findIndex((r) => r.id === selected) + step];
    if (!next) return;
    e.preventDefault();
    if (onSelect(next.id)) requestAnimationFrame(() => ref.current?.querySelector('[aria-selected="true"]')?.focus());
  };
  return (
    <table ref={ref} role="grid" aria-label="Parameter" onKeyDown={onKeyDown} className="grid-table">
      <thead><tr><th scope="col" className="l w-[24%]">Name</th><th scope="col" className="l w-[17%]">Type</th><th scope="col" className="l">Content</th><th scope="col" className="l w-[21%]">Value in test</th><th scope="col" className="w-[11%]">Used</th></tr></thead>
      {GROUPS.map(([id, title, hint, empty]) => {
        const own = rows.filter((r) => r.group === id);
        if (!own.length && !empty) return null;
        return (
          <tbody key={id} aria-label={title}>
            <tr className="bg-surface-2"><th scope="rowgroup" colSpan={5} className="!whitespace-normal"><span className="font-semibold">{title}</span> <span className="ml-1 font-normal text-[12.5px] text-muted">{hint}</span></th></tr>
            {!own.length && <tr><td colSpan={5} className="l !whitespace-normal text-muted">{empty}</td></tr>}
            {own.map((r) => {
              const on = r.id === selected;
              return (
                <tr key={r.id} aria-selected={on} tabIndex={on ? 0 : -1} onClick={() => onSelect(r.id)} className={cx('cursor-pointer -outline-offset-2', on ? 'bg-accent-soft' : 'hover:bg-surface-2')}>
                  <th scope="row" className="max-w-0 truncate !font-normal font-mono text-[13px]" title={r.name}>{r.name}</th>
                  <td className="l max-w-0 truncate text-muted">{r.label}</td>
                  <td className="l max-w-0 truncate" title={r.text}>{r.text}</td>
                  <td className="l max-w-0 truncate font-mono text-[13px]" title={r.value === undefined ? undefined : text(r.value)}>{r.live ? <span className="font-sans text-muted">keeps changing</span> : r.value === undefined ? <span className="text-muted">-</span> : text(r.value)}</td>
                  <td className={cx(!r.count && 'text-muted')}>{r.count ? `${r.count}×` : r.auto ? 'auto' : 'unused'}</td>
                </tr>
              );
            })}
          </tbody>
        );
      })}
    </table>
  );
}

/* Steps that read this value. uses: [{ path, label }] */
const UsedIn = ({ uses, auto, onOpen }) => (
  <div className="grid gap-1 border-t border-border-soft pt-3">
    <span className="text-[12.5px] text-muted">{uses.length ? 'Used in' : auto ? 'Used automatically by the framework.' : 'Not used in this script yet.'}</span>
    {uses.map((u) => <button key={u.path} type="button" className={cx(LINK, 'text-left truncate')} onClick={() => onOpen(u.path)}>{u.label}</button>)}
  </div>
);
const Code = ({ id }) => <div className="flex items-center gap-2 text-[12.5px] text-muted">In fields: <code className="font-mono text-[13px] text-head">{`\${${id}}`}</code><CopyButton text={`\${${id}}`} /></div>;

/* Fields for the selected parameter. */
export function ParamPanel({ row, root, src, apply, samples, tables, files, loadTable, onRename, onOpen, onOpenData, onOpenConfig, onCode }) {
  const [again, setAgain] = React.useState(0);
  const { def } = row;
  const sample = React.useMemo(() => { try { return sampleOf(def, samples); } catch { return undefined; } }, [def, samples, again]); // eslint-disable-line react-hooks/exhaustive-deps
  const write = (next) => { writeParam(next, 'file'); apply(setParam(src, root.path, row.name, next)); };

  if (row.group === 'channel') return (
    <>
      <Hint>Defined in parameter.config.js, and applies to every BP in this channel.</Hint>
      <button type="button" className={cx(BTN_OUTLINE, 'w-max')} onClick={onOpenConfig}><Icon name="gear" />Edit in channel settings</button>
      <Code id={row.id} /><UsedIn uses={row.uses} auto={row.auto} onOpen={onOpen} />
    </>
  );
  if (row.group === 'session') return (
    <>
      {row.node ? (
        <>
          <dl className="m-0 grid grid-cols-[88px_minmax(0,1fr)] gap-y-1.5">
            <dt className="text-muted">Extracted from</dt><dd className="m-0"><button type="button" className={cx(LINK, 'text-left break-all')} onClick={() => onOpen(row.node.path, 'extract')}>{row.from}</button></dd>
            {row.tx && <><dt className="text-muted">Transaction</dt><dd className="m-0 text-head break-all">{row.tx}</dd></>}
            <dt className="text-muted">Runs</dt><dd className="m-0 text-head">{row.init ? 'Once per VU' : 'Every iteration'}</dd>
            <dt className="text-muted">Rule</dt><dd className="m-0 font-mono text-[13px] text-head break-all">{row.rule}{row.type === 'boundary' && <> <span className="font-sans text-muted">until</span> {row.right}</>}</dd>
            {row.all && <><dt className="text-muted">All</dt><dd className="m-0 font-mono text-[13px] text-head">{row.name}_1, {row.name}_2, …</dd></>}
          </dl>
          <button type="button" className={cx(BTN_OUTLINE, 'w-max')} onClick={() => onOpen(row.node.path, 'extract')}><Icon name="gear" />Edit the rule in its request</button>
        </>
      ) : <><Hint>Set directly by code in the script, not by an extract.</Hint><button type="button" className={cx(BTN_OUTLINE, 'w-max')} onClick={() => onCode(row.at)}><Icon name="code" />Open in Code</button></>}
      <Sample label="Value in test" value={row.value === undefined ? undefined : text(row.value)} />
      <Code id={row.id} /><UsedIn uses={row.uses} onOpen={onOpen} />
    </>
  );
  if (row.column) {
    const { rule, custom } = readRule(root.object);
    return (
      <>
        <dl className="m-0 grid grid-cols-[56px_minmax(0,1fr)] gap-y-1.5"><dt className="text-muted">File</dt><dd className="m-0"><button type="button" className={LINK} onClick={() => onOpenData(row.file)}>{row.file}</button></dd><dt className="text-muted">Column</dt><dd className="m-0 font-mono text-[13px] text-head">{row.name}</dd></dl>
        <Sample label="First row" value={samples[row.name]} />
        {row.missing && <Notice>The script reads this column, but {row.file} does not have it. Add the column, or create a parameter with the same name.</Notice>}
        {custom ? <Hint>The row rule (dataRule) is written in code. Change it in the Code view.</Hint> : <RuleFields rule={rule} onChange={(r) => apply(writeRule(src, root.object, r))} />}
        <Hint>This rule applies to all columns of {row.file}, so the values always come from the same row.</Hint>
        <Code id={row.id} /><UsedIn uses={row.uses} onOpen={onOpen} />
      </>
    );
  }
  const columns = def?.type === 'csv' ? tables[def.file]?.columns || [] : [];
  const retype = (type) => {
    if (type !== 'csv') return write({ type, ...TYPES[type][2] });
    const file = files[0], column = tables[file]?.columns[0];
    return write({ type, ...TYPES.csv[2], file, column });
  };
  return (
    <>
      <Field label="Name" value={row.name} commit={onRename} hint="Renaming also updates every use of it in this script." />
      {!def ? <><Notice tone="warn">This parameter is written in code, so its content cannot be edited in the fields.</Notice><button type="button" className={cx(BTN_OUTLINE, 'w-max')} onClick={() => onCode(row.at)}><Icon name="code" />Open in Code</button></> : (
        <>
          <Choice label="Type" value={def.type} onChange={retype} options={Object.keys(TYPES).filter((t) => t !== 'csv' || def.type === 'csv' || tables[files[0]]?.columns.length).map((t) => [t, typeLabel(t)])} />
          <Sample label={def.type === 'csv' ? 'First row' : 'Sample value'} value={sample} onAgain={def.type === 'csv' ? null : () => setAgain(again + 1)} />
          {def.type === 'csv' ? (
            <>
              <div className="grid grid-cols-2 gap-3">
                <Choice label="File" value={def.file} onChange={async (file) => { const t = await loadTable(file); write({ ...def, file, column: t.columns.includes(def.column) ? def.column : t.columns[0] }); }} options={[...new Set([def.file, ...files])].map((f) => [f, f])} />
                <Choice label="Column" value={def.column} onChange={(column) => write({ ...def, column })} options={[...new Set([def.column, ...columns])].map((c) => [c, columns.length && !columns.includes(c) ? `${c} (missing)` : c])} />
              </div>
              <RuleFields rule={ruleFromParam(def)} onChange={(r) => write({ type: 'csv', file: def.file, column: def.column, ...r })} />
              <Hint>This rule applies to all parameters from {def.file}. <button type="button" className={LINK} onClick={() => onOpenData(def.file)}>Open CSV data</button></Hint>
            </>
          ) : <ParamFields def={def} onChange={write} />}
        </>
      )}
      <Code id={row.id} /><UsedIn uses={row.uses} onOpen={onOpen} />
    </>
  );
}
