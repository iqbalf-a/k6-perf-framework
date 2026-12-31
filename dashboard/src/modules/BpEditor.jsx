import React from 'react';
import { getJson, postJson } from '../lib/api.js';
import { isBusy } from '../lib/k6Stream.js';
import { inspect, inspectLog, run, tests, useBlocker } from '../lib/runs.js';
import { useStore } from '../lib/store.js';
import {
  addExtract, appendScript, checkEdit, CONTAINERS, dataColumns, ensureImport, findNode, insertNode, moveNode, nodeText, parentPath, parseScript, readExtract, removeNode, renameBp, usesBaseUrl, walk,
} from '../lib/scriptTree.js';
import { buildScript, moduleError, quote, toIdent } from '../lib/scriptTemplate.js';
import { extractNames, matchCalls, nameFor } from '../lib/testResults.js';
import { BTN, BTN_GHOST, BTN_ICON, BTN_OUTLINE, cx } from '../lib/ui.js';
import { useFileDoc, useSaveKey } from '../lib/useFileDoc.js';
import { INVALID_TEXT, InvalidContext, useInvalid } from '../components/Field.jsx';
import { Icon } from '../components/Icon.jsx';
import { ImportDialog } from '../components/ImportDialog.jsx';
import { NodePanel } from '../components/NodePanel.jsx';
import { ResponseDock } from '../components/ResponseDock.jsx';
import { StepTable } from '../components/StepTable.jsx';
import { CodeArea, Empty, Main, Messages, Notice, Panel, Segmented } from '../components/common.jsx';

const API = "api({\n    url: '/api/example',\n    method: 'GET',\n});";
export const newScript = (channel, bp) => buildScript({ channel, bpName: bp, steps: [{ transaction: `${bp}_01`, think: '1', autoHeaders: '', apis: [{ name: '', method: 'GET', path: '/api/example', headers: '', body: '', expectedStatus: '', extract: '' }] }] });
const ADD = [['transaction', 'plus', 'Transaksi'], ['api', 'plus', 'Request'], ['delay', 'clock', 'Jeda'], ['header', 'gear', 'Header'], ['batch', 'swap', 'Paralel'], ['code', 'code', 'Kode']];
const TITLE = { bp: 'Pengaturan BP', init: 'Sekali per VU', fn: 'Tiap iterasi', transaction: 'Transaksi', batch: 'Request bersamaan', block: 'Blok', api: 'Request', delay: 'Jeda', header: 'Header otomatis', code: 'Kode' };
const NO_TEST = { calls: [], error: '' };

/* Satu script BP: daftar langkah + isian, atau kodenya. Keduanya mengubah file yang sama.
   fresh = { code, importing } untuk script yang belum pernah disimpan. */
export function BpEditor({ tabs, active, channel, bp, fresh, go, onDirty, onSaved, onRename, onCopy }) {
  const folder = `${channel}/${bp}`, template = channel === '_template';
  const [view, setView] = React.useState('tree');
  const [selected, setSelected] = React.useState(fresh ? '0.fn.0.0' : '0');
  const [importing, setImporting] = React.useState(Boolean(fresh?.importing));
  const [imported, setImported] = React.useState(null);     // { base, secrets, notes }
  const [reply, setReply] = React.useState(null);           // balasan server untuk kode yang tersimpan
  const [apiTab, setApiTab] = React.useState('extract');
  const [dockTab, setDockTab] = React.useState('response');
  const [callAt, setCallAt] = React.useState(null);         // request yang dilihat, bila dipilih lewat daftar
  const [invalid, report] = useInvalid();

  const doc = useFileDoc({
    path: `workspace/scripts/${folder}/${bp}.js`, active, fresh: fresh?.code ?? null, backup: `${bp}.js.bak`, onDirty,
    load: () => getJson(`/api/scripts/source?${new URLSearchParams({ channel, bp })}`).then((r) => r.code),
    check: (code) => (invalid.current.size ? INVALID_TEXT : parseScript(code).error || moduleError(code)),
    store: (code, how) => postJson('/api/scripts', { channel, bp, code, ...how, baseUrl: imported?.base, ...(code.includes(`./${bp}_data.csv`) && { csvColumns: dataColumns(code) }) })
      .then((r) => { setReply({ ...r, code }); return r; }),
    onSaved,
  });
  const { setMessage } = doc;
  const code = doc.text ?? '';
  const tree = React.useMemo(() => parseScript(code), [code]);
  let node = (tree.roots.length && findNode(tree, selected)) || tree.roots[0];
  if (node?.kind === 'fn' && !findNode(tree, parentPath(node.path)).children.some((c) => c.kind === 'init')) node = findNode(tree, parentPath(node.path)); // barisnya tidak ditampilkan

  const ready = () => {
    if (!invalid.current.size) { setMessage(null); return true; }
    setMessage({ tone: 'bad', text: INVALID_TEXT });
    return false;
  };

  // ── Mengubah langkah ───────────────────────────────────────────────────────
  const places = React.useRef(new Map());   // kode → langkah yang terpilih saat itu, supaya Urungkan kembali ke sana
  const apply = (next) => { if (next === code) return; doc.change(checkEdit(code, next)); places.current.set(code, node.path); };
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

  // ── Uji 1 iterasi ──────────────────────────────────────────────────────────
  const test = useStore(tests, (s) => s[folder]) || NO_TEST;
  const status = useStore(inspect, (s) => s.status), running = useStore(run, isBusy);
  const blocker = useBlocker();
  const testing = isBusy({ status }) && inspect.get().target?.folder === folder;
  const tryIt = async () => {
    if (doc.dirty && !(await doc.save())) return;
    const fns = [...code.matchAll(/^\s*export\s+function\s+(\w+)\s*\(\s*\)/gm)].map((m) => m[1]);
    setCallAt(null); setDockTab((t) => (t === 'problems' ? 'response' : t));
    inspect.start('/api/inspect', { fn: fns.includes(bp) ? bp : fns[0], importPath: `../scripts/${channel}/${bp}/${bp}.js` });
  };
  const { calls } = test;
  const matches = React.useMemo(() => matchCalls(tree.roots, calls), [tree, calls]);
  const at = callAt ?? (node && matches.get(node.path)?.[0]) ?? null;
  const call = calls[at] || null;
  const owner = at === null ? null : [...matches].find(([, list]) => list.includes(at))?.[0];
  const ownerNode = owner && findNode(tree, owner);
  const extracts = ownerNode?.object.items.find((it) => it.key === 'extract')?.array?.items.map(readExtract).filter(Boolean) || [];
  const picked = new Map(extracts.map((e) => [e.type === 'header' ? e.rule.toLowerCase() : e.rule, e.name]));
  const onPick = ownerNode && !template ? (rule, key) => act(() => {
    setApiTab('extract');
    return { code: addExtract(code, ownerNode.object, { ...rule, name: nameFor(typeof key === 'number' ? 'item' : key ?? 'respons', extractNames(tree.roots, readExtract)) }), path: owner };
  }) : null;
  const problems = [
    ...(test.error ? [test.error] : []),
    ...calls.filter((c) => !c.ok).map((c) => `${c.method} ${c.url} → ${c.status ? `status ${c.status}` : 'tidak terkirim'}${c.bodyOk === false ? ', isi respons tidak sesuai' : ''}${c.tx ? ` (${c.tx})` : ''}`),
  ];
  React.useEffect(() => { if (status === 'error' && test.error && !calls.length) setDockTab('problems'); }, [status, test.error, calls.length]);

  useSaveKey(active && !template, doc.save);

  const latest = reply?.code === code ? reply : null;
  const relative = usesBaseUrl(code);
  const transactions = []; walk(tree.roots, (n) => { if (n.kind === 'transaction') transactions.push(n); });

  if (doc.missing) return <Main tabs={tabs}><Empty title={`${bp}.js tidak bisa dibuka`}>{doc.missing}</Empty></Main>;
  return (
    <Main tabs={tabs} className="grid grid-rows-[auto_minmax(0,1fr)_auto] gap-px" actions={(
      <>
        <button type="button" className={BTN_ICON} aria-label="Urungkan" title="Urungkan perubahan terakhir" onClick={undo} disabled={!doc.past.length}><Icon name="undo" size={16} /></button>
        <button type="button" className={BTN_OUTLINE} onClick={() => onCopy(code)} disabled={doc.text === null}><Icon name="copy" />Salin ke script baru</button>
        {!template && <button type="button" className={BTN_OUTLINE} onClick={() => { if (ready()) setImporting(true); }} disabled={Boolean(tree.error)}><Icon name="downArrow" />Import HAR atau cURL</button>}
        {testing
          ? <button type="button" className={BTN_OUTLINE} onClick={inspect.stop} disabled={status === 'stopping'}><Icon name="stop" size={14} />Hentikan uji</button>
          : <button type="button" className={BTN_OUTLINE} onClick={tryIt} disabled={running || Boolean(blocker) || isBusy({ status }) || doc.text === null} title={blocker ? `${blocker}. Tunggu sampai selesai.` : 'Jalankan script ini sekali dengan 1 VU'}><Icon name="play" size={14} />{doc.dirty ? 'Simpan & uji' : 'Uji 1 iterasi'}</button>}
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

      <div className={cx('grid gap-px min-h-0', view === 'tree' && node && 'grid-cols-[minmax(0,1fr)_minmax(380px,36%)]')}>
        <Panel title={view === 'tree' ? 'Langkah' : 'Kode'} actions={(
          <>
            {view === 'tree' && node && !template && (
              <div role="toolbar" aria-label="Tambah langkah" className="flex min-w-0 overflow-x-auto [scrollbar-width:none]">
                {ADD.map(([kind, icon, text]) => <button key={kind} type="button" aria-label={`Tambah ${text}`} title={`Tambah ${text}`} className={BTN_GHOST} onClick={() => add(kind)}><Icon name={icon} size={14} />{text}</button>)}
              </div>
            )}
            <Segmented label="Tampilan" value={view} options={[['tree', 'Tree'], ['code', 'Kode']]} onChange={(v) => { if (ready()) setView(v); }} />
          </>
        )}>
          {view === 'code' && <CodeArea label="Kode script" value={code} readOnly={template} onChange={(v) => doc.change(v, { step: false })} error={doc.text !== null && !doc.message && (tree.error || moduleError(code))} />}
          {view === 'tree' && (node
            ? <StepTable roots={tree.roots} src={code} selected={node.path} onSelect={select} onMove={move} onRemove={remove} calls={calls} matches={matches} />
            : doc.text !== null && <div className="p-3.5"><Notice>Script ini tidak bisa ditampilkan sebagai langkah. {tree.error} Buka tampilan Kode untuk mengubahnya.</Notice></div>)}
        </Panel>
        {view === 'tree' && node && (
          <Panel title={TITLE[node.kind]} actions={!fixed && !template && (
            <span className="flex">
              {node.kind !== 'init' && (
                <>
                  <button type="button" className={BTN_ICON} aria-label="Geser ke atas" title="Geser ke atas (Alt+↑)" onClick={() => move(-1)}><Icon name="up" /></button>
                  <button type="button" className={BTN_ICON} aria-label="Geser ke bawah" title="Geser ke bawah (Alt+↓)" onClick={() => move(1)}><Icon name="downArrow" /></button>
                  <button type="button" className={BTN_ICON} aria-label="Duplikat" title="Duplikat" onClick={duplicate}><Icon name="copy" /></button>
                </>
              )}
              <button type="button" className={BTN_ICON} aria-label="Hapus langkah" title="Hapus (Delete)" onClick={remove}><Icon name="trash" /></button>
            </span>
          )}>
            <InvalidContext.Provider value={report}>
              <fieldset disabled={template} className="grid content-start gap-3 p-3.5 m-0 border-0 min-w-0">
                <NodePanel key={node.path} node={node} src={code} apply={apply} tab={apiTab} setTab={setApiTab} call={calls[matches.get(node.path)?.[0]]}
                  bp={{ name: bp, rename: doc.isNew ? rename : null, openData: () => go(`script/${folder}/${bp}_data.csv`) }} />
              </fieldset>
            </InvalidContext.Provider>
          </Panel>
        )}
      </div>

      <ResponseDock {...{ calls, call, at, onPick, picked, problems, status }} log={inspectLog} busy={testing} tab={dockTab} setTab={setDockTab}
        onSelect={(i) => { const path = [...matches].find(([, list]) => list.includes(i))?.[0]; if (path && !select(path)) return; setCallAt(i); setDockTab('response'); }} />
      {importing && <ImportDialog onClose={() => setImporting(false)} onImport={onImport} bpName={bp} offset={doc.isNew && code === newScript(channel, bp) ? 0 : transactions.length}
        base={imported?.base} taken={extractNames(tree.roots, readExtract)} />}
    </Main>
  );
}
