import React from 'react';
import { parseTable } from '../../shared/csv.js';
import { getJson, postJson } from '../lib/api.js';
import { useJump } from '../lib/jump.js';
import { isBusy } from '../lib/k6Stream.js';
import { inspect, inspectLog, run, tests, useBlocker } from '../lib/runs.js';
import { useStore } from '../lib/store.js';
import {
  addExtract, appendScript, checkEdit, CONTAINERS, copyChoice, ensureImport, findNode, headerFlow, insertNode, inTransaction, logicText, loopsAround, moveNode, nodeText, readText, parentPath, parseConfig, parseScript, readExtract, removeStep, renameBp, setCsv, turnOff, turnOn,
  usesBaseUrl, walk, wrapNode,
} from '../lib/scriptTree.js';
import { importUsed } from '../lib/functions.js';
import { addParams, csvUses, paramRows, removeParam, renameParam, sampleOf } from '../lib/params.js';
import { buildScript, moduleError, quote, toIdent } from '../lib/scriptTemplate.js';
import { extractNames, matchIteration, nameFor, variablesAt } from '../lib/testResults.js';
import { BTN, BTN_GHOST, BTN_ICON, BTN_OUTLINE, cx } from '../lib/ui.js';
import { useFileDoc, useSaveKey } from '../lib/useFileDoc.js';
import { FilesContext, useUploads } from '../components/BodyFields.jsx';
import { CodeArea } from '../components/CodeEditor.jsx';
import { INVALID_TEXT, InvalidContext, useInvalid } from '../components/Field.jsx';
import { FunctionList } from '../components/FunctionList.jsx';
import { Icon } from '../components/Icon.jsx';
import { ImportDialog } from '../components/ImportDialog.jsx';
import { LogicMenu } from '../components/LogicFields.jsx';
import { NodePanel } from '../components/NodePanel.jsx';
import { AddParam } from '../components/ParamFields.jsx';
import { ParamPanel, ParamTable } from '../components/ParamView.jsx';
import { reasonOf, ResponseDock } from '../components/ResponseDock.jsx';
import { Resizable, useSize } from '../components/Splitter.jsx';
import { describe, methodOf, StepTable } from '../components/StepTable.jsx';
import { writeRule } from '../lib/dataRule.js';
import { PLAN, TestButton } from '../components/TestButton.jsx';
import { NamesContext } from '../components/ValuePicker.jsx';
import { Empty, Main, Messages, Notice, Panel, Segmented } from '../components/common.jsx';

const API = "api({\n    url: '/api/example',\n    method: 'GET',\n});";
export const newScript = (channel, bp) => buildScript({ channel, bpName: bp, steps: [{ transaction: `${bp}_01`, think: '1', autoHeaders: '', apis: [{ name: '', method: 'GET', path: '/api/example', headers: '', body: '', expectedStatus: '', extract: '' }] }] });
const ADD = [['transaction', 'plus', 'Transaction'], ['api', 'plus', 'Request'], ['delay', 'clock', 'Think time'], ['header', 'headerAll', 'Header'], ['batch', 'swap', 'Parallel'], ['code', 'code', 'Code']];
const TITLE = { bp: 'BP settings', init: 'Once per VU', fn: 'Every iteration', transaction: 'Transaction', batch: 'Parallel requests', random: 'Random choice', choice: 'Random option', api: 'Request', delay: 'Think time', header: 'Header', code: 'Code', off: 'Disabled step' };
const titleOf = (node) => TITLE[node.kind] || { if: 'If', for: 'Loop', while: 'Loop' }[node.keyword];
const NO_FILES = [];
const NO_TEST = { calls: [], iters: [], trx: [], error: '' };

/* One BP script: step list + fields, or its code. Both change the same file.
   fresh = { code, importing } for a script that was never saved. */
export function BpEditor({ tabs, active, channel, bp, fresh, files: dataFiles = NO_FILES, uploads: uploadedFiles = NO_FILES, go, onDirty, onSaved, onRename, onCopy }) {
  const folder = `${channel}/${bp}`, template = channel === '_template';
  const sendable = React.useMemo(() => [...uploadedFiles, ...dataFiles], [uploadedFiles, dataFiles]);
  const uploads = useUploads({ channel, bp, files: sendable, enabled: !template, onDone: onSaved });
  const [view, setView] = React.useState('tree');
  const [selected, setSelected] = React.useState(fresh ? '0.fn.0.0' : '0');
  const [filesFrom, setFilesFrom] = React.useState(fresh?.from ? [fresh.from] : NO_FILES);   // folders a copied / renamed script brings its files from
  const [param, setParam] = React.useState(null);           // selected parameter, e.g. data.date
  const [adding, setAdding] = React.useState(false);
  const [importing, setImporting] = React.useState(Boolean(fresh?.importing));
  const [imported, setImported] = React.useState(null);     // { base, secrets, notes }
  const [reply, setReply] = React.useState(null);           // server reply for the saved code
  const [apiTab, setApiTab] = React.useState('extract');
  const [dockTab, setDockTab] = React.useState('response');
  const [callAt, setCallAt] = React.useState(null);         // request shown, when selected from the list
  const [plan, setPlan] = React.useState(PLAN);
  const [iter, setIter] = React.useState(1);                // iteration shown from the last test
  const [reveal, setReveal] = React.useState(null);         // position to go to when switching to Code
  const [functions, setFunctions] = React.useState(false);  // function list next to the code
  const [insert, setInsert] = React.useState(null);
  const panelSize = useSize('step'), listSize = useSize('functions');
  const caret = React.useRef(null);
  const [invalid, report] = useInvalid();

  const doc = useFileDoc({
    path: `workspace/scripts/${folder}/${bp}.js`, active, fresh: fresh?.code ?? null, backup: `${bp}.js.bak`, onDirty,
    load: () => getJson(`/api/scripts/source?${new URLSearchParams({ channel, bp })}`).then((r) => r.code),
    check: (code) => (invalid.current.size ? INVALID_TEXT : parseScript(code).error || moduleError(code)),
    store: (code, how) => postJson('/api/scripts', { channel, bp, code, ...how, ...(doc.isNew && filesFrom.length && { filesFrom }), baseUrl: imported?.base, ...(code.includes(`./${bp}_data.csv`) && { csvColumns: csvUses(code).find((u) => u.file === `${bp}_data.csv`)?.columns || [] }) })
      .then((r) => { setReply({ ...r, code }); return r; }),
    onSaved,
  });
  const { setMessage } = doc;
  const code = doc.text ?? '';
  const tree = React.useMemo(() => parseScript(code), [code]);
  let node = (tree.roots.length && findNode(tree, selected)) || tree.roots[0];
  if (node?.kind === 'fn' && !findNode(tree, parentPath(node.path)).children.some((c) => c.kind === 'init')) node = findNode(tree, parentPath(node.path)); // its row is not displayed

  const root = node && tree.roots[node.path.split('.')[0]];

  const ready = () => {
    if (!invalid.current.size) { setMessage(null); return true; }
    setMessage({ tone: 'bad', text: INVALID_TEXT });
    return false;
  };

  // ── Changing steps ─────────────────────────────────────────────────────────
  const places = React.useRef(new Map());   // code → step selected at that time, so Undo returns there
  const declared = React.useRef(null);      // new parameters from the { } button, written together with the field
  const apply = (next) => {
    if (next === code) return;
    const full = declared.current ? addParams(next, root.path, [declared.current]) : next;
    doc.change(checkEdit(code, importUsed(code, full))); places.current.set(code, node.path);
  };
  const undo = () => { const place = places.current.get(doc.past.at(-1)); doc.undo(); if (place) setSelected(place); };
  const act = (fn) => {
    if (!ready()) return;
    try {
      const out = fn();
      if (!out) return;
      apply(out.code); setSelected(out.path);
    } catch (e) { setMessage({ tone: 'bad', text: e.message }); }
  };
  const select = (to) => { if (!ready()) return false; setSelected(to); setCallAt(null); return true; };
  const add = (kind) => act(() => {
    // Transactions & think time are not placed inside transactions: think time would count as response time.
    const outside = kind === 'transaction' || kind === 'delay';
    let at = node.kind === 'bp' ? findNode(tree, `${node.path}.fn`) : node;
    let index = at.children?.length;
    while (!CONTAINERS.has(at.kind) || (outside && inTransaction(tree, at.path))) {
      index = Number(at.path.split('.').at(-1)) + 1;
      at = findNode(tree, parentPath(at.path));
    }
    if (kind === 'transaction') while (at.children[index]?.kind === 'delay') index++; // think time that belongs to the previous transaction
    let count = 0;
    walk(tree.roots, (n) => { if (n.kind === 'transaction') count++; });
    const transaction = (inner) => `transaction(${quote(`${bp}_${String(count + 1).padStart(2, '0')}`)}, () => {\n${inner.replace(/^(?=.)/gm, '    ')}${inner && '\n'}});`;
    const wrap = kind === 'api' && !inTransaction(tree, at.path);
    const [text, names] = {
      transaction: () => [transaction(''), ['transaction']],
      api:    () => (wrap ? [transaction(API), ['transaction', 'api']] : [API, ['api']]),
      delay:  () => ['think(1);', ['think']],
      header: () => ["addAutoHeader('Authorization', `Bearer ${session.token}`);", ['addAutoHeader']],
      batch:  () => [`batch(() => {\n${API.replace(/^/gm, '    ')}\n});`, ['batch', 'api']],
      code:   () => ["console.log('note');", []],
      if:     () => [logicText('if', '', 0, extractedBefore(node.kind === 'bp' ? Infinity : node.end)), []],
      loop:   () => [logicText('loop', '', loopsAround(tree, at.path)), []],
      random: () => [logicText('random'), ['oneOf']],
    }[kind]();
    return { code: ensureImport(insertNode(code, at, index, text), names), path: `${at.path}.${index}${wrap ? '.0' : ''}` };
  });
  const extractedBefore = (pos) => { let last = null; walk(tree.roots, (n) => { if (n.kind === 'api' && n.end <= pos) last = extractNames([n], readExtract).at(-1) ?? last; }); return last; };
  // The selected step goes inside a new if, loop, or random step.
  const wrapIn = (kind) => act(() => { const out = wrapNode(code, tree, node.path, kind, extractedBefore(node.start)); return { ...out, code: ensureImport(out.code, kind === 'random' ? ['oneOf'] : []) }; });
  const fixed = !node || ['bp', 'fn'].includes(node.kind);
  const remove = () => !fixed && act(() => {
    const parent = parentPath(node.path), i = Number(node.path.split('.').at(-1));
    if (node.kind === 'choice' && findNode(tree, parent).children.length === 1) return { code: removeStep(code, tree, parent), path: parentPath(parent) };
    if (node.kind === 'init') return { code: code.slice(0, node.start) + code.slice(node.end).replace(/^\s*,\s*/, ''), path: parent };
    const left = findNode(tree, parent).children.length - 1;
    return { code: removeStep(code, tree, node.path), path: left ? `${parent}.${Math.min(i, left - 1)}` : parent };
  });
  const duplicate = () => act(() => {
    const parent = findNode(tree, parentPath(node.path)), i = Number(node.path.split('.').at(-1)) + 1;
    if (node.kind === 'choice') return { code: copyChoice(code, parent, i - 1), path: `${parent.path}.${parent.children.length}` };
    return { code: insertNode(code, parent, i, nodeText(code, node)), path: `${parent.path}.${i}` };
  });
  const move = (dir) => !fixed && node.kind !== 'init' && act(() => moveNode(code, tree, node.path, dir));
  const toggle = () => !fixed && !['init', 'choice'].includes(node.kind) && act(() => ({ code: node.kind === 'off' ? turnOn(code, node) : turnOff(code, node), path: node.path }));
  const rename = (name) => {
    const to = toIdent(name, '');
    if (to !== name.trim()) throw new Error('Only letters, digits, and _, and cannot start with a digit.');
    doc.change(renameBp(code, bp, to), { step: false }); setFilesFrom((l) => [{ channel, bp }, ...l]); onRename(to);
  };

  const onImport = ({ steps, ...info }) => {
    setImporting(false);
    const generated = buildScript({ channel, bpName: bp, steps });
    const untouched = doc.isNew && code === newScript(channel, bp);    // the initial sample is replaced, a script with content is appended to
    try {
      doc.change(untouched ? generated : checkEdit(code, appendScript(code, generated)));
      setImported(info); setSelected('0.fn.0'); setMessage(null);
    } catch (e) { setMessage({ tone: 'bad', text: e.message }); }
  };

  // ── Test ───────────────────────────────────────────────────────────────────
  const test = useStore(tests, (s) => s[folder]) || NO_TEST;
  const status = useStore(inspect, (s) => s.status), running = useStore(run, isBusy);
  const blocker = useBlocker();
  const testing = isBusy({ status }) && inspect.get().target?.folder === folder;
  const tryIt = async () => {
    if (doc.dirty && !(await doc.save())) return;
    const fns = [...code.matchAll(/^\s*export\s+function\s+(\w+)\s*\(\s*\)/gm)].map((m) => m[1]);
    setCallAt(null); setIter(1); setDockTab((t) => (t === 'problems' ? 'response' : t));
    inspect.start('/api/inspect', { fn: fns.includes(bp) ? bp : fns[0], importPath: `../scripts/${channel}/${bp}/${bp}.js`, ...plan });
  };
  const { calls, iters } = test;
  const sent = React.useMemo(() => headerFlow(tree.roots), [tree]);
  const matches = React.useMemo(() => matchIteration(tree.roots, calls, iter), [tree, calls, iter]);
  const pathFor = (i, list = matches) => [...list].find(([, own]) => own.includes(i))?.[0];
  // From the request list: go to its iteration & step.
  const openCall = (i, tab = 'response') => {
    const n = pathFor(i) ? iter : calls[i].iter, path = pathFor(i, matchIteration(tree.roots, calls, n));
    if (path && !select(path)) return;
    setIter(n); setCallAt(i); setDockTab(tab);
  };
  const openTransaction = (name) => { const n = transactions.find((t) => readText(t.name.source) === name); if (n) { if (view === 'code') setReveal({ at: n.start }); select(n.path); } };
  const at = callAt ?? (node && matches.get(node.path)?.[0]) ?? null;
  const call = calls[at] || null;
  const owner = at === null ? null : pathFor(at);
  const ownerNode = owner && findNode(tree, owner);
  const extracts = ownerNode?.object.items.find((it) => it.key === 'extract')?.array?.items.map(readExtract).filter(Boolean) || [];
  const picked = new Map(extracts.map((e) => [e.type === 'header' ? e.rule.toLowerCase() : e.rule, e.name]));
  const onPick = ownerNode && !template ? (rule, key) => act(() => {
    setApiTab('extract');
    return { code: addExtract(code, ownerNode.object, { ...rule, name: nameFor(typeof key === 'number' ? 'item' : key ?? 'response', extractNames(tree.roots, readExtract)) }), path: owner };
  }) : null;
  const problems = [
    ...(test.error && !(test.error.startsWith('[API ERROR]') && calls.some((c) => !c.ok)) ? [test.error] : []),   // already shown below
    ...calls.filter((c) => !c.ok).map((c) => `${iters.length > 1 ? `Iteration ${c.iter}: ` : ''}${c.method} ${c.url} → ${c.status ? `status ${c.status}` : reasonOf(c)}${c.bodyOk === false ? ', unexpected response content' : ''}${c.tx ? ` (${c.tx})` : ''}`),
  ];
  React.useEffect(() => { if (status === 'error' && test.error && !calls.length) setDockTab('problems'); }, [status, test.error, calls.length]);

  useSaveKey(active && !template, doc.save);

  const latest = reply?.code === code ? reply : null;
  const relative = usesBaseUrl(code), uses = React.useMemo(() => csvUses(code), [code]);
  const transactions = []; walk(tree.roots, (n) => { if (n.kind === 'transaction') transactions.push(n); });

  // Content of the CSV files used: { [file]: { columns, first: first row } }, and names in parameter.config.js.
  const [tables, setTables] = React.useState({});
  const [config, setConfig] = React.useState([]);
  const loadTable = React.useCallback((file) => getJson(`/api/scripts/data?${new URLSearchParams({ channel, bp, file })}`).then((r) => parseTable(r.text || ''), () => ({ columns: [], rows: [] }))
    .then(({ columns, rows }) => { const t = { columns, first: Object.fromEntries(columns.map((c, i) => [c, rows[0]?.[i] ?? ''])) }; setTables((all) => ({ ...all, [file]: t })); return t; }), [channel, bp]);
  const used = uses.map((u) => u.file).join('\n');
  React.useEffect(() => {
    if (!active) return;
    getJson(`/api/scripts/config?${new URLSearchParams({ channel, bp })}`).then((r) => setConfig((parseConfig(r.code).object?.items || []).map((it) => it.key).filter(Boolean)), () => setConfig([]));
    if (used) used.split('\n').forEach(loadTable);
  }, [active, channel, bp, used, loadTable]);

  // ── Parameter ──────────────────────────────────────────────────────────────
  const end = calls.findLastIndex((c) => c.iter === iter);
  const rows = React.useMemo(() => {
    if (!root) return [];
    const label = (n) => (n.kind === 'api' ? `${methodOf(n)} ${describe(n, code)}` : describe(n, code));
    const step = (pos) => { let found = null; walk(tree.roots, (n) => { if (n.start <= pos && pos <= n.end) found = n; }); return found && found.kind !== 'bp' ? { path: found.path, label: label(found) } : null; };
    return paramRows({ src: code, tree, root, tables, channel: config, step, label, start: iters.find((it) => it.iter === iter), vars: variablesAt(calls, end) });
  }, [code, tree, root, tables, config, iters, iter, calls, end]);
  const row = rows.find((r) => r.id === param) || rows[0];
  const own = rows.filter((r) => r.group === 'declared');
  // Sample values: first CSV row, then parameters that can be computed here.
  const samples = React.useMemo(() => {
    const out = {};
    for (const [file, t] of Object.entries(tables)) for (const c of t.columns) out[`${file}|${c}`] = t.first[c];
    for (const r of own) if (r.column) out[r.name] = out[`${r.file}|${r.name}`];
    for (const texts of [false, true]) for (const r of own) if (r.def && (r.def.type === 'text') === texts) try { out[r.name] = sampleOf(r.def, out); } catch { /* its content is not valid yet */ }
    return out;
  }, [rows, tables]); // eslint-disable-line react-hooks/exhaustive-deps
  const names = React.useMemo(() => {
    const of = (group, test = () => true) => rows.filter((r) => r.group === group && test(r)).map((r) => ({ label: r.name, detail: r.text }));
    const params = of('declared', (r) => !r.column), csv = of('declared', (r) => r.column), inCode = [...code.matchAll(/\bsession\.([A-Za-z_$][\w$]*)\s*=[^=]/g)].map((m) => m[1]);
    const session = of('session');
    return { params, csv, data: [...params, ...csv], session: [...session, ...new Set(inCode.filter((n) => !session.some((x) => x.label === n)))], parameter: of('channel'), taken: [...params, ...csv].map((p) => p.label) };
  }, [rows, code]);
  // Only applies to the field being written at that moment.
  const declare = (name, def) => { declared.current = [name, def]; queueMicrotask(() => { declared.current = null; }); };
  const picker = React.useMemo(() => ({ ...names, declare }), [names]);

  const addOne = ({ name, def }) => { apply(addParams(code, root.path, [[name, def]])); setParam(`data.${name}`); setAdding(false); };
  const addCsv = ({ file, columns, rule, whole }) => {
    if (whole) {
      const on = setCsv(code, root, true, file), at = parseScript(on).roots.find((r) => r.path === root.path);
      apply(writeRule(on, at.object, rule));
    } else apply(addParams(code, root.path, columns.map((c) => [nameFree(c), { type: 'csv', file, column: c, ...rule }])));
    setParam(`data.${whole ? columns[0] : nameFree(columns[0])}`); setAdding(false); onSaved?.();
  };
  const nameFree = (c) => (names.taken.includes(c) || !/^[A-Za-z_$][\w$]*$/.test(c) ? nameFor(c, names.taken) : c);
  const dropParam = () => {
    if (!row || row.group !== 'declared') return;
    try {
      const n = row.column ? own.filter((r) => r.column && r.count).length : row.count;
      apply(row.column ? setCsv(code, root, false) : removeParam(code, root.path, row.name));
      setMessage(n ? { tone: 'warn', text: row.column ? `${row.file} is no longer used, but ${n} of its columns are still read by the script. Click Undo if this was not intended.` : `data.${row.name} was deleted but is still used in ${n} places. Replace the value there, or click Undo.` } : null);
    } catch (e) { setMessage({ tone: 'bad', text: e.message }); }
  };
  const openStep = (path, tab) => {
    if (path.startsWith('data.')) { if (ready()) setParam(path); return; }
    if (!select(path)) return;
    if (tab) setApiTab(tab);
    setView('tree');
  };
  const openCode = (at) => { if (ready()) { setView('code'); setReveal({ at }); } };

  const nodeAt = (pos) => { let found = null; walk(tree.roots, (n) => { if (n.start <= pos && pos <= n.end) found = n; }); return found; };
  // From search: the step in the Tree, or the line in Code when it is not part of a step.
  useJump(folder, active, doc.text, (pos) => {
    const found = nodeAt(pos);
    if (view !== 'code' && found && found.kind !== 'bp' && ready()) { setSelected(found.kind === 'fn' ? parentPath(found.path) : found.path); setCallAt(null); setView('tree'); } else { setView('code'); setReveal({ at: pos }); }
  });
  // Tree ↔ Code: stay on the same step.
  const show = (to) => {
    if (!ready()) return;
    if (to === 'code' && node) setReveal({ at: view === 'params' ? row?.at ?? root.start : node.first ?? node.start });
    if (to === 'tree' && caret.current !== null) {
      const found = nodeAt(caret.current);
      if (found) { setSelected(found.path); setCallAt(null); }
    }
    caret.current = null;
    setView(to);
  };

  if (doc.missing) return <Main tabs={tabs}><Empty title={`Cannot open ${bp}.js`}>{doc.missing}</Empty></Main>;
  return (
    <Main tabs={tabs} className="grid grid-rows-[auto_minmax(0,1fr)_auto] gap-px" actions={(
      <>
        <button type="button" className={BTN_ICON} aria-label="Undo" title="Undo the last change" onClick={undo} disabled={!doc.past.length}><Icon name="undo" size={16} /></button>
        <button type="button" className={BTN_OUTLINE} onClick={() => onCopy(code)} disabled={doc.text === null}><Icon name="copy" />Copy to new script</button>
        {!template && <button type="button" className={BTN_OUTLINE} onClick={() => { if (ready()) setImporting(true); }} disabled={Boolean(tree.error)}><Icon name="downArrow" />Import HAR or cURL</button>}
        {testing
          ? <button type="button" className={BTN_OUTLINE} onClick={inspect.stop} disabled={status === 'stopping'}><Icon name="stop" size={14} />Stop test</button>
          : <TestButton {...{ plan, setPlan }} csv={uses.length > 0} rule={uses[0]?.rule} dirty={doc.dirty} onRun={tryIt} disabled={running || Boolean(blocker) || isBusy({ status }) || doc.text === null} title={blocker ? `${blocker}. Wait until it finishes.` : 'Run this script with 1 VU'} />}
        <button type="button" className={BTN} onClick={() => doc.save()} disabled={template || doc.saving || !doc.dirty} title="Ctrl+S"><Icon name="save" />{doc.saving ? 'Saving…' : 'Save'}</button>
      </>
    )}>
      <Messages>
        {doc.message && <Notice tone={doc.message.tone} onClose={() => setMessage(null)}>{doc.message.text}</Notice>}
        {template && <Notice tone="good">Built-in framework sample, read only. Use “Copy to new script” to start from it.</Notice>}
        {latest && (latest.created.length > 0 || latest.backup) && (
          <Notice tone="good" onClose={() => setReply(null)}>Saved.{latest.created.length > 0 && ` Also created: ${latest.created.join(', ')}.`}{latest.backup && ` Previous content: ${latest.backup}.`}{latest.created.some((f) => f.endsWith('.csv')) && ' The new CSV file contains one sample row. Replace it with real data.'}</Notice>
        )}
        {latest && relative && !latest.baseUrl && <Notice tone="warn">The base URL of channel {channel} is still empty. <button type="button" className="border-0 bg-transparent p-0 text-accent underline" onClick={() => go(`script/${channel}`)}>Set BASE_URL</button> before running the script.</Notice>}
        {latest && relative && latest.baseUrl && imported && latest.baseUrl.replace(/\/$/, '') !== imported.base && (
          <Notice tone="warn">The base URL of this channel is {latest.baseUrl}, but the recording is from {imported.base}. The script will use the channel's.</Notice>
        )}
        {imported?.secrets.length > 0 && (
          <Notice tone="warn" onClose={() => setImported({ ...imported, secrets: [] })}>Secrets from the recording are written as is in the script: {imported.secrets.join(', ')}. Replace them with CSV data, parameters, or extracted values before committing the script.</Notice>
        )}
        {imported?.notes.map((n) => <Notice key={n} tone="warn" onClose={() => setImported({ ...imported, notes: imported.notes.filter((x) => x !== n) })}>{n}</Notice>)}
      </Messages>

      <div className="grid gap-px min-h-0" style={{ gridTemplateColumns: view !== 'code' && node ? `minmax(0, 1fr) ${panelSize ? `min(${panelSize}px, calc(100% - 540px))` : 'minmax(380px, 36%)'}` : view === 'code' && functions ? `minmax(0, 1fr) min(${listSize ?? 300}px, calc(100% - 460px))` : 'minmax(0, 1fr)' }}>
        <Panel title={{ tree: 'Steps', params: 'Parameters', code: 'Code' }[view]} className="tools" actions={(
          <>
            {view === 'tree' && node && !template && (
              <div role="toolbar" aria-label="Add step" className="flex min-w-0 overflow-x-auto [scrollbar-width:none]">
                {ADD.map(([kind, icon, text]) => <button key={kind} type="button" aria-label={`Add ${text}`} title={`Add ${text}`} className={BTN_GHOST} onClick={() => add(kind)}><Icon name={icon} size={14} />{icon === 'plus' ? text : <span className="tool-text">{text}</span>}</button>)}
              </div>
            )}
            {view === 'tree' && node && !template && <LogicMenu around={!fixed && !['init', 'choice'].includes(node.kind)} onAdd={(kind, around) => (around ? wrapIn(kind) : add(kind))} />}
            {view === 'code' && <button type="button" className={cx(BTN_GHOST, functions && '!text-accent')} aria-pressed={functions} onClick={() => setFunctions(!functions)}><Icon name="book" size={14} />Functions</button>}
            {view === 'code' && !template && <button type="button" className={BTN_GHOST} title="Format indentation (Shift+Alt+F)" onClick={() => setInsert({ format: true })}><Icon name="list" size={14} />Format</button>}
            {view === 'params' && node && !template && <button type="button" className={BTN_GHOST} onClick={() => { if (ready()) setAdding(true); }}><Icon name="plus" size={14} />Add parameter</button>}
            <Segmented label="View" value={view} options={[['tree', 'Tree'], ['params', 'Parameters'], ['code', 'Code']]} onChange={show} />
          </>
        )}>
          {view === 'code' && <CodeArea label="Script code" value={code} readOnly={template} names={names} reveal={reveal} insert={insert} onCaret={(at) => { caret.current = at; }} onChange={(v) => doc.change(v, { step: false })} error={doc.text !== null && !doc.message && (tree.error || moduleError(code))} />}
          {view !== 'code' && (node
            ? view === 'params' ? <ParamTable rows={rows} selected={row?.id} onSelect={(id) => { if (!ready()) return false; setParam(id); return true; }} /> : <StepTable roots={tree.roots} src={code} selected={node.path} onSelect={select} onMove={move} onToggle={toggle} onRemove={remove} calls={calls} matches={matches} />
            : doc.text !== null && <div className="p-3.5"><Notice>This script cannot be shown as steps. {tree.error} Open the Code view to edit it.</Notice></div>)}
        </Panel>
        {view === 'code' && functions && <Resizable id="functions" label="Resize the function list" min={220}><FunctionList readOnly={template} onInsert={(name) => setInsert({ name })} onClose={() => setFunctions(false)} /></Resizable>}
        {view === 'params' && node && (
          <Resizable id="step" label="Resize the fields panel" min={320} room={540}><Panel title={row ? <span className="font-mono text-[13.5px]">{row.id}</span> : 'Parameter'} actions={row?.group === 'declared' && !template && (
            <button type="button" className={BTN_ICON} aria-label={row.column ? `Stop using ${row.file}` : 'Delete parameter'} title={row.column ? `Stop using ${row.file}` : 'Delete parameter'} onClick={dropParam}><Icon name="trash" /></button>
          )}>
            <InvalidContext.Provider value={report}>
              <fieldset disabled={template} className="grid content-start gap-3 p-3.5 m-0 border-0 min-w-0">
                {row ? <ParamPanel key={row.id} {...{ row, root, samples, tables, loadTable }} src={code} apply={apply} files={dataFiles}
                  onRename={(name) => { apply(renameParam(code, root.path, row.name, name.trim())); setParam(`data.${name.trim()}`); }}
                  onOpen={openStep} onCode={openCode} onOpenData={(file) => go(`script/${folder}/${file}`)} onOpenConfig={() => go(`script/${channel}`)} />
                  : <p className="m-0 text-muted">A parameter is a value that changes while the test runs, such as a date, a reference number, or a username from a CSV.</p>}
              </fieldset>
            </InvalidContext.Provider>
          </Panel></Resizable>
        )}
        {view === 'tree' && node && (
          <Resizable id="step" label="Resize the fields panel" min={320} room={540}><Panel title={titleOf(node)} actions={!fixed && !template && (
            <span className="flex">
              {node.kind !== 'init' && (
                <>
                  <button type="button" className={BTN_ICON} aria-label="Move up" title="Move up (Alt+↑)" onClick={() => move(-1)}><Icon name="up" /></button>
                  <button type="button" className={BTN_ICON} aria-label="Move down" title="Move down (Alt+↓)" onClick={() => move(1)}><Icon name="downArrow" /></button>
                  <button type="button" className={BTN_ICON} aria-label="Duplicate" title="Duplicate" onClick={duplicate}><Icon name="copy" /></button>
                  {node.kind !== 'choice' && <button type="button" className={cx(BTN_ICON, node.kind === 'off' && '!text-accent')} aria-pressed={node.kind === 'off'} aria-label="Disable step" title={node.kind === 'off' ? 'Enable again (Ctrl+/)' : 'Disable (Ctrl+/)'} onClick={toggle}><Icon name="power" /></button>}
                </>
              )}
              <button type="button" className={BTN_ICON} aria-label="Delete step" title="Delete (Delete)" onClick={remove}><Icon name="trash" /></button>
            </span>
          )}>
            <InvalidContext.Provider value={report}><FilesContext.Provider value={uploads}><NamesContext.Provider value={template ? null : picker}>
              <fieldset disabled={template} className="grid content-start gap-3 p-3.5 m-0 border-0 min-w-0">
                <NodePanel key={`${node.path}${node.kind}`} sent={sent.byApi.get(node.path)} onSelect={select} node={node} src={code} apply={apply} onToggle={toggle} tab={apiTab} setTab={setApiTab} call={calls[matches.get(node.path)?.[0]]}
                  bp={{ name: bp, rename: doc.isNew ? rename : null, openData: () => go(`script/${folder}/${uses[0]?.file || `${bp}_data.csv`}`), openParams: () => show('params') }} />
              </fieldset>
            </NamesContext.Provider></FilesContext.Provider></InvalidContext.Provider>
          </Panel></Resizable>
        )}
      </div>

      <ResponseDock trx={test.trx || []} onTransaction={openTransaction} {...{ calls, iters, iter, call, at, onPick, picked, problems, status }} log={inspectLog} busy={testing} tab={dockTab} setTab={setDockTab}
        setIter={(n) => { setIter(n); setCallAt(null); }} onSelect={openCall} />
      {adding && root && <AddParam {...{ folder, tables, loadTable, samples }} files={dataFiles} main={uses.find((u) => u.main)?.file} taken={names.taken} onAdd={addOne} onAddCsv={addCsv} onClose={() => setAdding(false)} />}
      {importing && <ImportDialog onClose={() => setImporting(false)} onImport={onImport} bpName={bp} offset={doc.isNew && code === newScript(channel, bp) ? 0 : transactions.length}
        base={imported?.base} taken={extractNames(tree.roots, readExtract)} />}
    </Main>
  );
}
