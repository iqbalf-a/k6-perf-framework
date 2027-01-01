import React from 'react';
import {
  addExtract, addHeaderRow, addInit, dataNames, ensureImport, HEADER_FNS, readExpect, readExpression, readExtract, readText, removeItem, renameProp,
  replace, setCsv, setProp, statusText, writeExpect, writeExpression, writeExtract, writeStatus, writeText,
} from '../lib/scriptTree.js';
import { toTimeout } from '../../../framework/utils/timeout.js';
import { plural } from '../lib/format.js';
import { readRule, writeRule } from '../lib/dataRule.js';
import { allParams } from '../lib/params.js';
import { hasBody, quote } from '../lib/scriptTemplate.js';
import { nameFor, tryExtract } from '../lib/testResults.js';
import { BTN_ICON, BTN_OUTLINE, CHECKBOX, cx, LABEL, LINK, METHOD_COLOR, SELECT } from '../lib/ui.js';
import { Field } from './Field.jsx';
import { Icon } from './Icon.jsx';
import { BlockPanel, ChoicePanel, RandomPanel } from './LogicFields.jsx';
import { RuleFields } from './RuleFields.jsx';
import { countOf, methodOf } from './StepTable.jsx';
import { Notice, Tabs } from './common.jsx';

const METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS'];
const KNOWN = new Set(['name', 'url', 'method', 'headers', 'body', 'expectedStatus', 'expectBody', 'extract', 'timeout']);
const item = (node, key) => node.object.items.find((it) => it.key === key);
const Hint = ({ children }) => <p className="m-0 text-[12.5px] text-muted">{children}</p>;

/* Fields for the selected step. apply(code) writes the new code (throws an Error when
   invalid). bp = { name, rename, openData }; call = this step's response in the last test. */
export function NodePanel(props) {
  const { node, src, apply } = props;
  switch (node.kind) {
    case 'bp':          return <BpPanel {...props} />;
    case 'api':         return <ApiPanel {...props} />;
    case 'transaction': return (
      <>
        <Field label="Transaction name" value={readText(node.name.source)} hint="Used as the row name in Analysis and Grafana."
          commit={(v) => apply(replace(src, node.name, writeText(required(v))))} />
        <Hint>{plural(countOf(node, 'api'), 'request')} inside. Transaction response time = the sum of all of these requests.</Hint>
      </>
    );
    case 'off':         return (
      <>
        <Hint>This step is skipped when the script runs. Its code stays in the file as a comment.</Hint>
        <button type="button" className={cx(BTN_OUTLINE, 'w-max')} onClick={props.onToggle}><Icon name="power" size={14} />Enable again</button>
        <pre className="m-0 p-2.5 rounded border border-border-soft bg-surface-2 font-mono text-[12.5px] leading-[1.6] text-muted whitespace-pre-wrap break-words">{node.inner.text.replace(new RegExp(`\\n${indentOf(src, node.start)}`, 'g'), '\n')}</pre>
      </>
    );
    case 'delay':       return <DelayPanel {...props} />;
    case 'header':      return <HeaderPanel {...props} />;
    case 'code':        return (
      <Field multiline rows={8} label="JavaScript code" value={readExpression(src, { ...node, source: src.slice(node.start, node.end) })}
        commit={(v) => apply(replace(src, node, v.trim().replace(/\n(?=.)/g, `\n${indentOf(src, node.start)}`)))} />
    );
    case 'block':       return <BlockPanel {...props} />;
    case 'random':      return <RandomPanel {...props} />;
    case 'choice':      return <ChoicePanel {...props} />;
    case 'batch':       return <Hint>All requests inside are sent at the same time, like a browser loading several resources at once.</Hint>;
    case 'init':        return <Hint>Runs once at the start for each VU, for example a login that does not need to be repeated.</Hint>;
    default:            return <Hint>Repeated by each VU for as long as the test runs.</Hint>;
  }
}

const required = (v) => { if (!v.trim()) throw new Error('Cannot be empty.'); return v.trim(); };
const indentOf = (src, at) => /^[ \t]*/.exec(src.slice(src.lastIndexOf('\n', at - 1) + 1))[0];
/* Timeout: a number in seconds, a k6 duration ('500ms'), or a variable name. */
export function writeTimeout(text) {
  const v = text.trim();
  if (/^[A-Za-z_$][\w$]*(\.[\w$]+)+$/.test(v)) return v;
  try { toTimeout(v); } catch { throw new Error('Enter a number greater than 0, in seconds.'); }
  return Number.isFinite(Number(v)) ? String(Number(v)) : quote(v);
}
export const readTimeout = (source) => (/^['"]/.test(source) ? readText(source) : source);
const Remove = ({ label, onClick }) => <button type="button" aria-label={label} title={label} onClick={onClick} className={cx(BTN_ICON, 'mt-[3px] hover:!text-bad')}><Icon name="trash" size={14} /></button>;
const Add = ({ onClick, children }) => <button type="button" className={cx(BTN_OUTLINE, 'w-max')} onClick={onClick}><Icon name="plus" size={14} />{children}</button>;

function ApiPanel({ node, src, apply, tab, setTab, call, sent, onSelect }) {
  const { object } = node;
  const optional = (key, write) => (v) => apply(setProp(src, object, key, v.trim() ? write(v.trim()) : null));
  const method = methodOf(node);
  const name = item(node, 'name'), url = item(node, 'url'), body = item(node, 'body'), expect = item(node, 'expectBody'), status = item(node, 'expectedStatus'), timeout = item(node, 'timeout');
  const extracts = item(node, 'extract')?.array?.items.length ?? (item(node, 'extract') ? 1 : 0), headers = item(node, 'headers')?.object?.items.length ?? (item(node, 'headers') ? 1 : 0);
  const inherited = sent || [];
  const others = object.items.filter((it) => !KNOWN.has(it.key));
  const badge = (text, n) => (n ? `${text} ${n}` : text);
  return (
    <>
      <div className="grid grid-cols-[104px_minmax(0,1fr)] gap-2.5">
        <label className={LABEL}>Method
          <select className={cx(SELECT, '!px-1.5 font-mono text-[13px] font-semibold', METHOD_COLOR[method])} value={method} onChange={(e) => apply(setProp(src, object, 'method', quote(e.target.value)))}>
            {!METHODS.includes(method) && <option>{method}</option>}
            {METHODS.map((m) => <option key={m} className="text-text">{m}</option>)}
          </select>
        </label>
        <Field values="text" label="URL" value={readText(url?.value.source ?? "''")} placeholder="/api/orders/${session.orderId}" title="Starts with / = uses the channel base URL. Dynamic values: ${session.name} or ${data.column}."
          commit={(v) => apply(setProp(src, object, 'url', writeText(required(v))))} />
      </div>
      <Field label="Name in reports" value={name ? readText(name.value.source) : ''} placeholder="Empty = path from the URL" commit={optional('name', writeText)} />
      <div className="border-b border-border">
        <Tabs label="Request sections" height={32} value={tab} onChange={setTab}
          tabs={[['extract', badge('Extract', extracts)], ['body', 'Body'], ['headers', badge('Headers', headers + inherited.filter((h) => !h.replaced).length)], ['check', 'Response check']]} />
      </div>
      {/* All tabs stay mounted so an invalid field is not lost when switching tabs. */}
      <div hidden={tab !== 'extract'}><Extracts {...{ node, src, apply, call }} /></div>
      <div hidden={tab !== 'body'}>
        {hasBody(method) || body ? (
          <Field values="code" multiline rows={7} label="Body" value={body ? readExpression(src, body.value) : ''} placeholder={'{ id: session.orderId, qty: 2 }'}
            hint="An object or JSON is sent as JSON. Place the cursor on the value to replace, then click { } for a dynamic value."
            commit={(v) => apply(setProp(src, object, 'body', v.trim() ? writeExpression(src, (body?.value ?? object.items[0] ?? node).start, v) : null))} />
        ) : <Hint>{method} does not send a body.</Hint>}
      </div>
      <div hidden={tab !== 'headers'}><Headers {...{ node, src, apply, inherited, onSelect }} /></div>
      <div hidden={tab !== 'check'}>
        <div className="grid gap-3">
          <Field label="Success status" value={status ? statusText(status.value.source) : ''} placeholder="200" hint="Any other status counts as a failed request. Multiple values are allowed: 200, 201"
            commit={(v) => apply(setProp(src, object, 'expectedStatus', v.trim() ? writeStatus(v) : null))} />
          <Field label="Response must contain" value={expect ? readExpect(expect.value.source) : ''} placeholder={'"status":"00"'}
            hint="Text, /regex pattern/, or function: (json) => json.status === '00'" commit={optional('expectBody', writeExpect)} />
          <Field label="Timeout (seconds)" value={timeout ? readTimeout(timeout.value.source) : ''} placeholder="60" hint="Requests that take longer are stopped and counted as failed. Empty = use the channel setting." commit={optional('timeout', writeTimeout)} />
          {others.map((it) => (
            <div key={it.start} className="grid grid-cols-[minmax(0,1fr)_auto] gap-2 items-end">
              {it.value && !it.shorthand
                ? <Field label={`Option ${it.key}`} value={it.value.source} commit={(v) => apply(replace(src, it.value, writeExpression(src, it.value.start, v)))} />
                : <code className="font-mono text-[12.5px] text-muted truncate">{it.source}</code>}
              <Remove label={`Delete option ${it.key || it.source}`} onClick={() => apply(removeItem(src, object, object.items.indexOf(it)))} />
            </div>
          ))}
        </div>
      </div>
    </>
  );
}

/* Headers from earlier steps that are also sent with this request. */
const Inherited = ({ list, onSelect }) => list.length > 0 && (
  <div className="grid gap-1 rounded bg-surface-2 px-3 py-2.5">
    <span className="text-[12.5px] text-muted">Also sent, from earlier steps</span>
    {list.map((h) => (
      <div key={h.path} className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 items-baseline text-[12.5px]">
        <span className={cx('font-mono break-all', h.replaced && 'line-through text-muted')}>{h.name}: {h.value}</span>
        <button type="button" className={LINK} onClick={() => onSelect(h.path)}>{h.once ? 'One-time' : 'Auto'}</button>
        {h.replaced && <span className="col-span-2 text-muted">Not used: this request sets its own value.</span>}
      </div>
    ))}
  </div>
);

function Headers({ node, src, apply, inherited, onSelect }) {
  const headers = item(node, 'headers');
  if (headers && !headers.object) {
    return <><Inherited list={inherited} onSelect={onSelect} /><Field label="Headers (code)" value={headers.value.source} commit={(v) => apply(setProp(src, node.object, 'headers', v.trim() ? writeExpression(src, headers.value.start, v) : null))} /></>;
  }
  const rows = headers?.object.items || [];
  const add = () => {
    let name = 'X-Header';
    for (let i = 2; rows.some((r) => r.key === name); i++) name = `X-Header-${i}`;
    apply(addHeaderRow(src, node.object, name, 'value'));
  };
  const remove = (i) => apply(rows.length === 1 ? setProp(src, node.object, 'headers', null) : removeItem(src, headers.object, i));
  return (
    <div className="grid gap-2">
      <Inherited list={inherited} onSelect={onSelect} />
      {rows.length === 0 && <Hint>No headers specific to this request. For a header shared by many requests, a Header step is easier.</Hint>}
      {rows.map((it, i) => (
        <div key={i} className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)_auto] gap-2 items-start">
          {it.key && !it.shorthand ? (
            <>
              <Field bare label={`Header name ${i + 1}`} value={it.key} commit={(v) => apply(renameProp(src, it, v))} />
              <Field bare values="text" label={`Header value ${i + 1}`} value={readText(it.value.source)} commit={(v) => apply(replace(src, it.value, writeText(v)))} />
            </>
          ) : <code className="col-span-2 self-center font-mono text-[12.5px] text-muted truncate">{it.source}</code>}
          <Remove label={`Delete header ${it.key || it.source}`} onClick={() => remove(i)} />
        </div>
      ))}
      <Add onClick={add}>Add header</Add>
    </div>
  );
}

const EXTRACT_TYPES = [['jsonpath', 'JSON'], ['header', 'Header'], ['regex', 'Regex'], ['boundary', 'Boundary']];
const RULE_HINT = { jsonpath: '$.data.id', header: 'X-Session-Id', regex: 'name="csrf" value="(.*?)"', boundary: 'name="csrf" value="' };
const showValue = (v) => { const s = typeof v === 'string' ? v : JSON.stringify(v); return s.length > 80 ? `${s.slice(0, 80)}…` : s; };

function Extracts({ node, src, apply, call }) {
  const extract = item(node, 'extract');
  if (extract && !extract.array) {
    return <Field multiline label="Extract (code)" value={readExpression(src, extract.value)} commit={(v) => apply(setProp(src, node.object, 'extract', v.trim() ? writeExpression(src, extract.value.start, v) : null))} />;
  }
  const items = extract?.array.items || [];
  const rows = items.map(readExtract);
  const add = () => apply(addExtract(src, node.object, { name: nameFor('value', rows.map((r) => r?.name)), type: 'jsonpath', rule: RULE_HINT.jsonpath }));
  const remove = (i) => apply(items.length === 1 ? setProp(src, node.object, 'extract', null) : removeItem(src, extract.array, i));
  return (
    <div className="grid gap-2">
      {rows.length > 0 && (
        <div aria-hidden="true" className="grid grid-cols-[minmax(0,5fr)_80px_minmax(0,6fr)_28px] gap-2 text-[12.5px] text-muted"><span>Variable</span><span>Source</span><span>Extract from</span></div>
      )}
      {rows.map((row, i) => {
        const edit = (patch) => apply(replace(src, items[i], writeExtract({ ...row, ...patch })));
        const value = row && call ? tryExtract(row, call) : undefined;
        return (
          <div key={i} className="grid grid-cols-[minmax(0,5fr)_80px_minmax(0,6fr)_28px] gap-x-2 gap-y-1 items-start border-b border-border-soft pb-2">
            {row ? (
              <>
                <Field bare label={`Variable name ${i + 1}`} value={row.name} commit={(v) => edit({ name: v.trim() })} />
                <select aria-label={`Extract source ${i + 1}`} className={cx(SELECT, '!px-1.5')} value={row.type} title={row.type === 'boundary' ? 'Text between two boundaries, like LB and RB' : undefined} onChange={(e) => edit({ type: e.target.value, rule: RULE_HINT[e.target.value], right: '"' })}>
                  {EXTRACT_TYPES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                </select>
                {row.type === 'boundary' ? (
                  <div className="grid gap-1.5 min-w-0">
                    <Field label="After text" title="Text immediately before the value (LB). Spaces count." value={row.rule} commit={(v) => edit({ rule: v })} />
                    <Field label="Until text" title="Text immediately after the value (RB). Spaces count." value={row.right} commit={(v) => edit({ right: v })} />
                  </div>
                ) : <Field bare label={`Extract rule ${i + 1}`} value={row.rule} placeholder={RULE_HINT[row.type]} commit={(v) => edit({ rule: v.trim() })} />}
              </>
            ) : <div className="col-span-3"><Field bare label={`Extract ${i + 1} (code)`} value={items[i].source} commit={(v) => apply(replace(src, items[i], writeExpression(src, items[i].start, v)))} /></div>}
            <Remove label={`Delete extract ${row?.name || i + 1}`} onClick={() => remove(i)} />
            {row && (
              <div className="col-span-4 flex items-center gap-3 text-[12.5px] text-muted min-w-0">
                <span className="flex-1 truncate">{call && (value === undefined ? <span className="text-bad">Not found in the last test</span> : <>In the test: <span className="font-mono text-good">{showValue(value)}</span></>)}</span>
                <label className={cx(CHECKBOX, 'text-muted shrink-0')} title={`Capture every match: session.${row.name}_1, session.${row.name}_2, …`}>
                  <input type="checkbox" className="m-0 accent-accent" checked={row.all} onChange={(e) => edit({ all: e.target.checked })} />Capture all
                </label>
              </div>
            )}
          </div>
        );
      })}
      <Hint>{rows.some(Boolean)
        ? <>Use in later requests: <code className="font-mono text-head">{`\${session.${rows.find(Boolean).name}}`}</code></>
        : 'Save a value from the response for later requests, such as a token or id. After testing, just click the value in the panel below.'}</Hint>
      <Add onClick={add}>Add extract</Add>
    </div>
  );
}

function DelayPanel({ node, src, apply }) {
  const [from, to] = node.args.map((a) => a.source);
  const write = (a, b) => {
    const value = writeExpression(src, node.start, a);
    if (!b.trim()) return apply(replace(src, node.call, `${node.fn}(${value})`));
    return apply(ensureImport(replace(src, node.call, `think(${value}, ${writeExpression(src, node.start, b)})`), ['think']));
  };
  return (
    <>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Think time (seconds)" value={from} commit={(v) => write(v, to || '')} />
        <Field label="Up to (optional, random)" value={to || ''} commit={(v) => write(from, v)} />
      </div>
      <Hint>Time the user spends reading or typing. Not counted as response time.</Hint>
    </>
  );
}

const REACH = [
  ['addAutoHeader', 'All following requests (addAutoHeader)', 'Sent with every request after this step, until the iteration ends or it is stopped. Suited to Authorization.'],
  ['addHeader', 'The next request only (addHeader)', 'Sent with the next request only, then removed automatically. If an auto header has the same name, this value is used for that request.'],
  ['deleteAutoHeader', 'Stop this auto header (deleteAutoHeader)', 'The header with this name is no longer sent after this step.'],
  ['clearAutoHeaders', 'Stop all auto headers (clearAutoHeaders)', 'No auto headers are sent after this step. This happens automatically at the end of each iteration.'],
];

function HeaderPanel({ node, src, apply }) {
  const [name, value] = node.args;
  const change = (fn) => apply(ensureImport(replace(src, node.call, `${fn}(${[name?.source ?? "'Authorization'", value?.source ?? '`Bearer ${session.token}`'].slice(0, HEADER_FNS[fn]).join(', ')})`), [fn]));
  const reach = (
    <div className="grid gap-1.5">
      <label className={LABEL}>Applies to
      <select className={SELECT} value={node.fn} onChange={(e) => change(e.target.value)}>{REACH.map(([fn, text]) => <option key={fn} value={fn}>{text}</option>)}</select></label>
      <Hint>{REACH.find(([fn]) => fn === node.fn)[2]}</Hint>
    </div>
  );
  return (
    <>
      {reach}
      {name && <Field label="Header name" value={readText(name.source)} commit={(v) => apply(replace(src, name, writeText(required(v))))} />}
      {value && <Field values="text" label="Value" value={readText(value.source)} placeholder="Bearer ${session.token}" commit={(v) => apply(replace(src, value, writeText(v)))} />}
    </>
  );
}

/* How CSV rows are selected for this BP's entire dataset. */
function DataRule({ node, src, apply }) {
  const { rule, custom } = readRule(node.object);
  if (custom) return <Hint>The row rule (dataRule) is written in code. Change it in the Code view.</Hint>;
  return (
    <>
      <RuleFields rule={rule} onChange={(r) => apply(writeRule(src, node.object, r))} />
      {rule.update === 'iteration' && node.children.some((c) => c.kind === 'init' && /\bdata\s*\./.test(src.slice(c.start, c.end))) && <Notice tone="warn">The once-per-VU section reads data, so its login keeps using the VU's first row even if the row changes every iteration.</Notice>}
    </>
  );
}

function BpPanel({ node, src, apply, bp }) {
  const csv = node.object.items.some((it) => it.key === 'dataset');
  const params = allParams(src).map((p) => p.name), columns = dataNames(src).filter((c) => !params.includes(c));
  return (
    <>
      <Field label="BP name" value={bp.name} commit={bp.rename} readOnly={!bp.rename} hint={bp.rename ? 'Used as the file and function name. Example: BP001_LoginInquiry' : 'To use a different name, copy it to a new script.'} />
      <label className={cx(CHECKBOX, '!items-start')}>
        <input type="checkbox" className="m-0 mt-0.5 w-4 h-4 accent-accent" checked={csv} onChange={(e) => apply(setCsv(src, node, e.target.checked, `${bp.name}_data.csv`))} />
        <span><span className="block font-medium text-head">Use CSV data</span><span className="block text-[12.5px] text-muted">Read with data.columnName</span></span>
      </label>
      {csv && <DataRule node={node} src={src} apply={apply} />}
      {csv && (
        <Hint>
          {columns.length > 0 && <>Columns read: <span className="font-mono text-head">{columns.join(', ')}</span>. </>}
          <button type="button" className={LINK} onClick={bp.openData}>Open CSV data</button>
        </Hint>
      )}
      {!csv && columns.length > 0 && <Notice>The script reads {columns.map((c) => `data.${c}`).join(', ')}, but no parameter has that name. Add it in the Parameters tab, or select CSV data above.</Notice>}
      <Hint>{params.length > 0 ? <>Parameters: <span className="font-mono text-head">{params.join(', ')}</span>. </> : 'Need a date, a random number, or another value that changes? '}<button type="button" className={LINK} onClick={bp.openParams}>{params.length > 0 ? 'Manage parameters' : 'Add parameter'}</button></Hint>
      {!node.children.some((c) => c.kind === 'init') && (
        <div className="grid gap-1.5 border-t border-border-soft pt-3">
          <Hint>Is there a login that only needs to run once per VU? Separate it from the repeated steps.</Hint>
          <Add onClick={() => apply(addInit(src, node))}>Once-per-VU section</Add>
        </div>
      )}
    </>
  );
}
