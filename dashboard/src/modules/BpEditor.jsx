import React from 'react';
import { parseTable } from '../../shared/csv.js';
import { getJson, postJson } from '../lib/api.js';
import { useJump } from '../lib/jump.js';
import { isBusy } from '../lib/k6Stream.js';
import { inspect, inspectLog, run, tests, useBlocker } from '../lib/runs.js';
import { useStore } from '../lib/store.js';
import {
  addExtract, appendScript, checkEdit, CONTAINERS, ensureImport, findNode, headerFlow, insertNode, moveNode, nodeText, readText, parentPath, parseConfig, parseScript, readExtract, removeNode, renameBp, setCsv, turnOff, turnOn, usesBaseUrl, walk,
} from '../lib/scriptTree.js';
import { importUsed } from '../lib/functions.js';
import { addParams, csvUses, paramRows, removeParam, renameParam, sampleOf } from '../lib/params.js';
import { buildScript, moduleError, quote, toIdent } from '../lib/scriptTemplate.js';
import { extractNames, matchIteration, nameFor, variablesAt } from '../lib/testResults.js';
import { BTN, BTN_GHOST, BTN_ICON, BTN_OUTLINE, cx } from '../lib/ui.js';
import { useFileDoc, useSaveKey } from '../lib/useFileDoc.js';
import { CodeArea } from '../components/CodeEditor.jsx';
import { INVALID_TEXT, InvalidContext, useInvalid } from '../components/Field.jsx';
import { FunctionList } from '../components/FunctionList.jsx';
import { Icon } from '../components/Icon.jsx';
import { ImportDialog } from '../components/ImportDialog.jsx';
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
const ADD = [['transaction', 'plus', 'Transaksi'], ['api', 'plus', 'Request'], ['delay', 'clock', 'Jeda'], ['header', 'headerAll', 'Header'], ['batch', 'swap', 'Paralel'], ['code', 'code', 'Kode']];
const TITLE = { bp: 'Pengaturan BP', init: 'Sekali per VU', fn: 'Tiap iterasi', transaction: 'Transaksi', batch: 'Request bersamaan', block: 'Blok', api: 'Request', delay: 'Jeda', header: 'Header', code: 'Kode', off: 'Langkah nonaktif' };
const NO_FILES = [];
const NO_TEST = { calls: [], iters: [], trx: [], error: '' };

/* Satu script BP: daftar langkah + isian, atau kodenya. Keduanya mengubah file yang sama.
   fresh = { code, importing } untuk script yang belum pernah disimpan. */
export function BpEditor({ tabs, active, channel, bp, fresh, files: dataFiles = NO_FILES, go, onDirty, onSaved, onRename, onCopy }) {
  const folder = `${channel}/${bp}`, template = channel === '_template';
  const [view, setView] = React.useState('tree');
  const [selected, setSelected] = React.useState(fresh ? '0.fn.0.0' : '0');
  const [param, setParam] = React.useState(null);           // parameter yang terpilih, mis. data.tanggal
  const [adding, setAdding] = React.useState(false);
  const [importing, setImporting] = React.useState(Boolean(fresh?.importing));
  const [imported, setImported] = React.useState(null);     // { base, secrets, notes }
  const [reply, setReply] = React.useState(null);           // balasan server untuk kode yang tersimpan
  const [apiTab, setApiTab] = React.useState('extract');
  const [dockTab, setDockTab] = React.useState('response');
  const [callAt, setCallAt] = React.useState(null);         // request yang dilihat, bila dipilih lewat daftar
  const [plan, setPlan] = React.useState(PLAN);
  const [iter, setIter] = React.useState(1);                // iterasi yang dilihat dari uji terakhir
  const [reveal, setReveal] = React.useState(null);         // posisi yang dituju saat pindah ke Kode
  const [functions, setFunctions] = React.useState(false);  // daftar fungsi di samping kode
  const [insert, setInsert] = React.useState(null);
  const panelSize = useSize('step'), listSize = useSize('functions');
  const caret = React.useRef(null);
  const [invalid, report] = useInvalid();

  const doc = useFileDoc({
    path: `workspace/scripts/${folder}/${bp}.js`, active, fresh: fresh?.code ?? null, backup: `${bp}.js.bak`, onDirty,
    load: () => getJson(`/api/scripts/source?${new URLSearchParams({ channel, bp })}`).then((r) => r.code),
    check: (code) => (invalid.current.size ? INVALID_TEXT : parseScript(code).error || moduleError(code)),
    store: (code, how) => postJson('/api/scripts', { channel, bp, code, ...how, baseUrl: imported?.base, ...(code.includes(`./${bp}_data.csv`) && { csvColumns: csvUses(code).find((u) => u.file === `${bp}_data.csv`)?.columns || [] }) })
      .then((r) => { setReply({ ...r, code }); return r; }),
    onSaved,
  });
  const { setMessage } = doc;
  const code = doc.text ?? '';
  const tree = React.useMemo(() => parseScript(code), [code]);
  let node = (tree.roots.length && findNode(tree, selected)) || tree.roots[0];
  if (node?.kind === 'fn' && !findNode(tree, parentPath(node.path)).children.some((c) => c.kind === 'init')) node = findNode(tree, parentPath(node.path)); // barisnya tidak ditampilkan

  const root = node && tree.roots[node.path.split('.')[0]];

  const ready = () => {
    if (!invalid.current.size) { setMessage(null); return true; }
    setMessage({ tone: 'bad', text: INVALID_TEXT });
    return false;
  };

  // ── Mengubah langkah ───────────────────────────────────────────────────────
  const places = React.useRef(new Map());   // kode → langkah yang terpilih saat itu, supaya Urungkan kembali ke sana
  const declared = React.useRef(null);      // parameter baru dari tombol { }, ditulis bersama isiannya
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
    // Transaksi & jeda tidak ditaruh di dalam transaksi: jeda akan ikut terhitung sebagai waktu respons.
    const outside = kind === 'transaction' || kind === 'delay';
    let at = node.kind === 'bp' ? findNode(tree, `${node.path}.fn`) : node;
    let index = at.children?.length;
    while (!CONTAINERS.has(at.kind) || (outside && ['transaction', 'batch'].includes(at.kind))) {
      index = Number(at.path.split('.').at(-1)) + 1;
      at = findNode(tree, parentPath(at.path));
    }
    if (kind === 'transaction') while (at.children[index]?.kind === 'delay') index++; // jeda milik transaksi sebelumnya
    let count = 0;
    walk(tree.roots, (n) => { if (n.kind === 'transaction') count++; });
    const transaction = (inner) => `transaction(${quote(`${bp}_${String(count + 1).padStart(2, '0')}`)}, () => {\n${inner.replace(/^(?=.)/gm, '    ')}${inner && '\n'}});`;
    const wrap = kind === 'api' && ['fn', 'init'].includes(at.kind);
    const [text, names] = {
      transaction: () => [transaction(''), ['transaction']],
      api:    () => (wrap ? [transaction(API), ['transaction', 'api']] : [API, ['api']]),
      delay:  () => ['think(1);', ['think']],
      header: () => ["addAutoHeader('Authorization', `Bearer ${session.token}`);", ['addAutoHeader']],
      batch:  () => [`batch(() => {\n${API.replace(/^/gm, '    ')}\n});`, ['batch', 'api']],
      code:   () => ["console.log('catatan');", []],
    }[kind]();
    return { code: ensureImport(insertNode(code, at, index, text), names), path: `${at.path}.${index}${wrap ? '.0' : ''}` };
  });
  const fixed = !node || ['bp', 'fn'].includes(node.kind);
  const remove = () => !fixed && act(() => {
    const parent = parentPath(node.path), i = Number(node.path.split('.').at(-1));
    if (node.kind === 'init') return { code: code.slice(0, node.start) + code.slice(node.end).replace(/^\s*,\s*/, ''), path: parent };
    const left = findNode(tree, parent).children.length - 1;
    return { code: removeNode(code, node), path: left ? `${parent}.${Math.min(i, left - 1)}` : parent };
  });
  const duplicate = () => act(() => {
    const parent = findNode(tree, parentPath(node.path)), i = Number(node.path.split('.').at(-1)) + 1;
    return { code: insertNode(code, parent, i, nodeText(code, node)), path: `${parent.path}.${i}` };
  });
  const move = (dir) => !fixed && node.kind !== 'init' && act(() => moveNode(code, tree, node.path, dir));
  const toggle = () => !fixed && node.kind !== 'init' && act(() => ({ code: node.kind === 'off' ? turnOn(code, node) : turnOff(code, node), path: node.path }));
  const rename = (name) => {
    const to = toIdent(name, '');
    if (to !== name.trim()) throw new Error('Hanya huruf, angka, dan _, tidak diawali angka.');
    doc.change(renameBp(code, bp, to), { step: false }); onRename(to);
  };

  const onImport = ({ steps, ...info }) => {
    setImporting(false);
    const generated = buildScript({ channel, bpName: bp, steps });
    const untouched = doc.isNew && code === newScript(channel, bp);    // contoh awal diganti, script yang sudah diisi ditambah
    try {
      doc.change(untouched ? generated : checkEdit(code, appendScript(code, generated)));
      setImported(info); setSelected('0.fn.0'); setMessage(null);
    } catch (e) { setMessage({ tone: 'bad', text: e.message }); }
  };

  // ── Uji ────────────────────────────────────────────────────────────────────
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
  // Dari daftar request: pindah ke iterasi & langkahnya.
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
    return { code: addExtract(code, ownerNode.object, { ...rule, name: nameFor(typeof key === 'number' ? 'item' : key ?? 'respons', extractNames(tree.roots, readExtract)) }), path: owner };
  }) : null;
  const problems = [
    ...(test.error && !(test.error.startsWith('[API ERROR]') && calls.some((c) => !c.ok)) ? [test.error] : []),   // sudah tertulis di bawah
    ...calls.filter((c) => !c.ok).map((c) => `${iters.length > 1 ? `Iterasi ${c.iter}: ` : ''}${c.method} ${c.url} → ${c.status ? `status ${c.status}` : reasonOf(c)}${c.bodyOk === false ? ', isi respons tidak sesuai' : ''}${c.tx ? ` (${c.tx})` : ''}`),
  ];
  React.useEffect(() => { if (status === 'error' && test.error && !calls.length) setDockTab('problems'); }, [status, test.error, calls.length]);

  useSaveKey(active && !template, doc.save);

  const latest = reply?.code === code ? reply : null;
  const relative = usesBaseUrl(code), uses = React.useMemo(() => csvUses(code), [code]);
  const transactions = []; walk(tree.roots, (n) => { if (n.kind === 'transaction') transactions.push(n); });

  // Isi file CSV yang dipakai: { [file]: { columns, first: baris pertama } }, dan nama di parameter.config.js.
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
  // Nilai contoh: baris pertama CSV, lalu parameter yang bisa dihitung di sini.
  const samples = React.useMemo(() => {
    const out = {};
    for (const [file, t] of Object.entries(tables)) for (const c of t.columns) out[`${file}|${c}`] = t.first[c];
    for (const r of own) if (r.column) out[r.name] = out[`${r.file}|${r.name}`];
    for (const texts of [false, true]) for (const r of own) if (r.def && (r.def.type === 'text') === texts) try { out[r.name] = sampleOf(r.def, out); } catch { /* isinya belum benar */ }
    return out;
  }, [rows, tables]); // eslint-disable-line react-hooks/exhaustive-deps
  const names = React.useMemo(() => {
    const of = (group, test = () => true) => rows.filter((r) => r.group === group && test(r)).map((r) => ({ label: r.name, detail: r.text }));
    const params = of('declared', (r) => !r.column), csv = of('declared', (r) => r.column), inCode = [...code.matchAll(/\bsession\.([A-Za-z_$][\w$]*)\s*=[^=]/g)].map((m) => m[1]);
    const session = of('session');
    return { params, csv, data: [...params, ...csv], session: [...session, ...new Set(inCode.filter((n) => !session.some((x) => x.label === n)))], parameter: of('channel'), taken: [...params, ...csv].map((p) => p.label) };
  }, [rows, code]);
  // Berlaku hanya untuk isian yang sedang ditulis saat itu juga.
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
      setMessage(n ? { tone: 'warn', text: row.column ? `${row.file} tidak dipakai lagi, tapi ${n} kolomnya masih dibaca script. Klik Urungkan bila tidak sengaja.` : `data.${row.name} sudah dihapus, tapi masih dipakai di ${n} tempat. Ganti nilainya di sana, atau klik Urungkan.` } : null);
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
  // Dari pencarian: langkahnya di Tree, atau barisnya di Kode bila bukan bagian dari langkah.
  useJump(folder, active, doc.text, (pos) => {
    const found = nodeAt(pos);
    if (view !== 'code' && found && found.kind !== 'bp' && ready()) { setSelected(found.kind === 'fn' ? parentPath(found.path) : found.path); setCallAt(null); setView('tree'); } else { setView('code'); setReveal({ at: pos }); }
  });
  // Tree ↔ Kode: tetap di langkah yang sama.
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

  if (doc.missing) return <Main tabs={tabs}><Empty title={`${bp}.js tidak bisa dibuka`}>{doc.missing}</Empty></Main>;
  return (
    <Main tabs={tabs} className="grid grid-rows-[auto_minmax(0,1fr)_auto] gap-px" actions={(
      <>
        <button type="button" className={BTN_ICON} aria-label="Urungkan" title="Urungkan perubahan terakhir" onClick={undo} disabled={!doc.past.length}><Icon name="undo" size={16} /></button>
        <button type="button" className={BTN_OUTLINE} onClick={() => onCopy(code)} disabled={doc.text === null}><Icon name="copy" />Salin ke script baru</button>
        {!template && <button type="button" className={BTN_OUTLINE} onClick={() => { if (ready()) setImporting(true); }} disabled={Boolean(tree.error)}><Icon name="downArrow" />Import HAR atau cURL</button>}
        {testing
          ? <button type="button" className={BTN_OUTLINE} onClick={inspect.stop} disabled={status === 'stopping'}><Icon name="stop" size={14} />Hentikan uji</button>
          : <TestButton {...{ plan, setPlan }} csv={uses.length > 0} rule={uses[0]?.rule} dirty={doc.dirty} onRun={tryIt} disabled={running || Boolean(blocker) || isBusy({ status }) || doc.text === null} title={blocker ? `${blocker}. Tunggu sampai selesai.` : 'Jalankan script ini dengan 1 VU'} />}
        <button type="button" className={BTN} onClick={() => doc.save()} disabled={template || doc.saving || !doc.dirty} title="Ctrl+S"><Icon name="save" />{doc.saving ? 'Menyimpan…' : 'Simpan'}</button>
      </>
    )}>
      <Messages>
        {doc.message && <Notice tone={doc.message.tone} onClose={() => setMessage(null)}>{doc.message.text}</Notice>}
        {template && <Notice tone="good">Contoh bawaan framework, hanya untuk dibaca. Pakai “Salin ke script baru” untuk mulai dari sini.</Notice>}
        {latest && (latest.created.length > 0 || latest.backup) && (
          <Notice tone="good" onClose={() => setReply(null)}>Tersimpan.{latest.created.length > 0 && ` Ikut dibuat: ${latest.created.join(', ')}.`}{latest.backup && ` Isi lama: ${latest.backup}.`}{latest.created.some((f) => f.endsWith('.csv')) && ' File CSV baru berisi satu baris contoh, ganti dengan data asli.'}</Notice>
        )}
        {latest && relative && !latest.baseUrl && <Notice tone="warn">Alamat dasar channel {channel} masih kosong. <button type="button" className="border-0 bg-transparent p-0 text-accent underline" onClick={() => go(`script/${channel}`)}>Isi BASE_URL</button> sebelum menjalankan script.</Notice>}
        {latest && relative && latest.baseUrl && imported && latest.baseUrl.replace(/\/$/, '') !== imported.base && (
          <Notice tone="warn">Alamat dasar channel ini {latest.baseUrl}, sedangkan rekaman berasal dari {imported.base}. Script akan memakai yang pertama.</Notice>
        )}
        {imported?.secrets.length > 0 && (
          <Notice tone="warn" onClose={() => setImported({ ...imported, secrets: [] })}>Nilai rahasia dari rekaman tertulis apa adanya di script: {imported.secrets.join(', ')}. Ganti dengan data CSV, parameter, atau hasil extract sebelum script di-commit.</Notice>
        )}
        {imported?.notes.map((n) => <Notice key={n} tone="warn" onClose={() => setImported({ ...imported, notes: imported.notes.filter((x) => x !== n) })}>{n}</Notice>)}
      </Messages>

      <div className="grid gap-px min-h-0" style={{ gridTemplateColumns: view !== 'code' && node ? `minmax(0, 1fr) ${panelSize ? `min(${panelSize}px, calc(100% - 540px))` : 'minmax(380px, 36%)'}` : view === 'code' && functions ? `minmax(0, 1fr) min(${listSize ?? 300}px, calc(100% - 460px))` : 'minmax(0, 1fr)' }}>
        <Panel title={{ tree: 'Langkah', params: 'Parameter', code: 'Kode' }[view]} className="tools" actions={(
          <>
            {view === 'tree' && node && !template && (
              <div role="toolbar" aria-label="Tambah langkah" className="flex min-w-0 overflow-x-auto [scrollbar-width:none]">
                {ADD.map(([kind, icon, text]) => <button key={kind} type="button" aria-label={`Tambah ${text}`} title={`Tambah ${text}`} className={BTN_GHOST} onClick={() => add(kind)}><Icon name={icon} size={14} />{icon === 'plus' ? text : <span className="tool-text">{text}</span>}</button>)}
              </div>
            )}
            {view === 'code' && <button type="button" className={cx(BTN_GHOST, functions && '!text-accent')} aria-pressed={functions} onClick={() => setFunctions(!functions)}><Icon name="book" size={14} />Fungsi</button>}
            {view === 'code' && !template && <button type="button" className={BTN_GHOST} title="Rapikan indentasi (Shift+Alt+F)" onClick={() => setInsert({ format: true })}><Icon name="list" size={14} />Rapikan</button>}
            {view === 'params' && node && !template && <button type="button" className={BTN_GHOST} onClick={() => { if (ready()) setAdding(true); }}><Icon name="plus" size={14} />Tambah parameter</button>}
            <Segmented label="Tampilan" value={view} options={[['tree', 'Tree'], ['params', 'Parameter'], ['code', 'Kode']]} onChange={show} />
          </>
        )}>
          {view === 'code' && <CodeArea label="Kode script" value={code} readOnly={template} names={names} reveal={reveal} insert={insert} onCaret={(at) => { caret.current = at; }} onChange={(v) => doc.change(v, { step: false })} error={doc.text !== null && !doc.message && (tree.error || moduleError(code))} />}
          {view !== 'code' && (node
            ? view === 'params' ? <ParamTable rows={rows} selected={row?.id} onSelect={(id) => { if (!ready()) return false; setParam(id); return true; }} /> : <StepTable roots={tree.roots} src={code} selected={node.path} onSelect={select} onMove={move} onToggle={toggle} onRemove={remove} calls={calls} matches={matches} />
            : doc.text !== null && <div className="p-3.5"><Notice>Script ini tidak bisa ditampilkan sebagai langkah. {tree.error} Buka tampilan Kode untuk mengubahnya.</Notice></div>)}
        </Panel>
        {view === 'code' && functions && <Resizable id="functions" label="Ubah lebar daftar fungsi" min={220}><FunctionList readOnly={template} onInsert={(name) => setInsert({ name })} onClose={() => setFunctions(false)} /></Resizable>}
        {view === 'params' && node && (
          <Resizable id="step" label="Ubah lebar isian" min={320} room={540}><Panel title={row ? <span className="font-mono text-[13.5px]">{row.id}</span> : 'Parameter'} actions={row?.group === 'declared' && !template && (
            <button type="button" className={BTN_ICON} aria-label={row.column ? `Berhenti memakai ${row.file}` : 'Hapus parameter'} title={row.column ? `Berhenti memakai ${row.file}` : 'Hapus parameter'} onClick={dropParam}><Icon name="trash" /></button>
          )}>
            <InvalidContext.Provider value={report}>
              <fieldset disabled={template} className="grid content-start gap-3 p-3.5 m-0 border-0 min-w-0">
                {row ? <ParamPanel key={row.id} {...{ row, root, samples, tables, loadTable }} src={code} apply={apply} files={dataFiles}
                  onRename={(name) => { apply(renameParam(code, root.path, row.name, name.trim())); setParam(`data.${name.trim()}`); }}
                  onOpen={openStep} onCode={openCode} onOpenData={(file) => go(`script/${folder}/${file}`)} onOpenConfig={() => go(`script/${channel}`)} />
                  : <p className="m-0 text-muted">Parameter adalah nilai yang berganti saat test berjalan, misalnya tanggal, nomor referensi, atau username dari CSV.</p>}
              </fieldset>
            </InvalidContext.Provider>
          </Panel></Resizable>
        )}
        {view === 'tree' && node && (
          <Resizable id="step" label="Ubah lebar isian" min={320} room={540}><Panel title={TITLE[node.kind]} actions={!fixed && !template && (
            <span className="flex">
              {node.kind !== 'init' && (
                <>
                  <button type="button" className={BTN_ICON} aria-label="Geser ke atas" title="Geser ke atas (Alt+↑)" onClick={() => move(-1)}><Icon name="up" /></button>
                  <button type="button" className={BTN_ICON} aria-label="Geser ke bawah" title="Geser ke bawah (Alt+↓)" onClick={() => move(1)}><Icon name="downArrow" /></button>
                  <button type="button" className={BTN_ICON} aria-label="Duplikat" title="Duplikat" onClick={duplicate}><Icon name="copy" /></button>
                  <button type="button" className={cx(BTN_ICON, node.kind === 'off' && '!text-accent')} aria-pressed={node.kind === 'off'} aria-label="Nonaktifkan langkah" title={node.kind === 'off' ? 'Aktifkan lagi (Ctrl+/)' : 'Nonaktifkan (Ctrl+/)'} onClick={toggle}><Icon name="power" /></button>
                </>
              )}
              <button type="button" className={BTN_ICON} aria-label="Hapus langkah" title="Hapus (Delete)" onClick={remove}><Icon name="trash" /></button>
            </span>
          )}>
            <InvalidContext.Provider value={report}><NamesContext.Provider value={template ? null : picker}>
              <fieldset disabled={template} className="grid content-start gap-3 p-3.5 m-0 border-0 min-w-0">
                <NodePanel key={`${node.path}${node.kind}`} sent={sent.byApi.get(node.path)} onSelect={select} node={node} src={code} apply={apply} onToggle={toggle} tab={apiTab} setTab={setApiTab} call={calls[matches.get(node.path)?.[0]]}
                  bp={{ name: bp, rename: doc.isNew ? rename : null, openData: () => go(`script/${folder}/${uses[0]?.file || `${bp}_data.csv`}`), openParams: () => show('params') }} />
              </fieldset>
            </NamesContext.Provider></InvalidContext.Provider>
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
