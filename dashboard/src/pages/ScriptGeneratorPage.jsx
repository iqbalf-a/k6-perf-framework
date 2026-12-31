import React from 'react';
import { getJson, postJson } from '../lib/api.js';
import {
  appendScript, checkEdit, CONTAINERS, dataColumns, ensureImport, findNode, insertNode, moveNode, nodeText, parentPath, parseScript, readExtract, removeNode, renameBp, walk,
} from '../lib/scriptTree.js';
import { buildScript, moduleError, quote, toIdent } from '../lib/scriptTemplate.js';
import { BTN, BTN_ACCENT, BTN_OUTLINE, BTN_REMOVE, CARD, copyText, cx, INPUT, SELECT } from '../lib/ui.js';
import { InvalidContext } from '../components/Field.jsx';
import { ImportDialog } from '../components/ImportDialog.jsx';
import { NodePanel } from '../components/NodePanel.jsx';
import { ScriptTree } from '../components/ScriptTree.jsx';
import { Notice, Segmented } from '../components/common.jsx';

const API = "api({\n    url: '/api/example',\n    method: 'GET',\n});";
const sample = (bp) => ({ transaction: `${bp}_01`, think: '1', autoHeaders: '', apis: [{ name: '', method: 'GET', path: '/api/example', headers: '', body: '', expectedStatus: '', extract: '' }] });
const blank = (channel = '', bp = 'BP001_NamaBP') => {
  const code = buildScript({ channel, bpName: bp, steps: [sample(bp)] });
  return { channel, bp, code, start: code, disk: null };      // disk = isi file terakhir yang dibuka/disimpan
};
const ADD = [['transaction', 'Transaksi'], ['api', 'API'], ['delay', 'Jeda'], ['header', 'Header'], ['batch', 'Paralel'], ['code', 'Kode']];
const TITLE = { bp: 'Business Process', init: 'Sekali per VU', fn: 'Tiap iterasi', transaction: 'Transaksi', batch: 'Paralel', block: 'Blok', api: 'API', delay: 'Jeda', header: 'Header otomatis', code: 'Kode' };

/* Script editor dengan dua tampilan atas kode yang sama: Tree (isian per transaksi
   & API) dan Script. active = halaman tampil; wanted = { channel, bp } untuk dibuka;
   onTry(target) = jalankan di API Inspector. */
export function ScriptGeneratorPage({ active, wanted, onTry }) {
  const [doc, setDoc] = React.useState(blank);
  const [past, setPast] = React.useState([]);               // untuk Urungkan
  const [selected, setSelected] = React.useState('0.fn.0.0');
  const [view, setView] = React.useState('tree');
  const [message, setMessage] = React.useState(null);       // { tone, text }
  const [saved, setSaved] = React.useState(null);           // balasan server untuk kode yang tersimpan
  const [saving, setSaving] = React.useState(false);
  const [importing, setImporting] = React.useState(false);
  const [imported, setImported] = React.useState(null);     // { base, secrets, notes }
  const [files, setFiles] = React.useState([]);             // "channel/bp" yang bisa dibuka
  const [copied, setCopied] = React.useState('');

  const { channel, bp, code } = doc;
  const tree = React.useMemo(() => parseScript(code), [code]);
  const node = (tree.roots.length && findNode(tree, selected)) || tree.roots[0];
  const dirty = code !== doc.disk && code !== doc.start;
  const path = `workspace/scripts/${channel.trim() || '…'}/${bp}/${bp}.js`;

  const invalid = React.useRef(new Set());
  const report = React.useCallback((id, bad) => { if (bad) invalid.current.add(id); else invalid.current.delete(id); }, []);
  const ready = () => {
    if (!invalid.current.size) { setMessage(null); return true; }
    setMessage({ tone: 'bad', text: 'Perbaiki dulu isian yang bertanda merah, atau tekan Esc di isian itu untuk mengembalikan nilainya.' });
    return false;
  };

  React.useEffect(() => {
    if (!active) return;
    getJson('/api/bp-catalog').then((d) => setFiles([...new Set(d.catalog.filter((c) => c.channel !== '_template' && c.importPath.endsWith(`/${c.bp}/${c.bp}.js`)).map((c) => `${c.channel}/${c.bp}`))])).catch(() => {});
  }, [active, saved]);
  React.useEffect(() => {
    if (!dirty) return undefined;
    const warn = (e) => e.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);
  React.useEffect(() => { setCopied(''); }, [code]);

  // ── Mengubah kode ──────────────────────────────────────────────────────────
  const change = (patch) => { setPast((p) => [...p.slice(-99), doc]); setDoc((d) => ({ ...d, ...patch })); };
  const apply = (next) => { if (next !== code) change({ code: checkEdit(code, next) }); };
  const act = (fn) => { // tombol: perubahan struktur + pilih item hasilnya
    if (!ready()) return;
    try {
      const out = fn();
      if (!out) return;
      apply(out.code); setSelected(out.path);
    } catch (e) { setMessage({ tone: 'bad', text: e.message }); }
  };
  const select = (to) => { if (!ready()) return false; setSelected(to); return true; };
  const undo = () => {
    const last = past.at(-1);
    if (!last) return;
    setPast((p) => p.slice(0, -1)); setDoc((d) => ({ ...last, disk: d.disk })); setMessage(null);
  };
  const rename = (name) => {
    const to = toIdent(name, '');
    if (to !== name.trim()) throw new Error('Hanya huruf, angka, dan _, tidak diawali angka.');
    change({ bp: to, code: renameBp(code, bp, to) });
  };
  const setChannel = (value) => setDoc((d) => ({ ...d, channel: value, code: d.code.replace(/^(\/\/ File: workspace\/scripts\/)[^/\n]*/, (_, head) => head + (value.trim() || 'NamaProject')) }));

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

  // ── File ───────────────────────────────────────────────────────────────────
  const replaceDoc = (next, at) => { invalid.current.clear(); setDoc(next); setPast([]); setSelected(at); setImported(null); setSaved(null); setMessage(null); };
  const mayLeave = () => !dirty || window.confirm('Perubahan yang belum disimpan akan hilang. Lanjutkan?');
  const open = async (target) => {
    if (!mayLeave()) return;
    try {
      const { code: source } = await getJson(`/api/scripts/source?${new URLSearchParams(target)}`);
      replaceDoc({ ...target, code: source, start: source, disk: source }, '0');
    } catch (e) { setMessage({ tone: 'bad', text: e.message }); }
  };
  React.useEffect(() => { if (wanted) open({ channel: wanted.channel, bp: wanted.bp }); }, [wanted]); // eslint-disable-line react-hooks/exhaustive-deps

  const onImport = ({ steps, ...info }) => {
    setImporting(false);
    const generated = buildScript({ channel, bpName: bp, steps });
    const fresh = code === doc.start && doc.disk === null;   // contoh awal diganti, script yang sudah diisi ditambah
    try {
      change({ code: fresh ? generated : checkEdit(code, appendScript(code, generated)) });
      setImported(info); setSelected('0.fn'); setMessage(null);
    } catch (e) { setMessage({ tone: 'bad', text: e.message }); }
  };
  const names = [], transactions = [];
  walk(tree.roots, (n) => {
    if (n.kind === 'transaction') transactions.push(n);
    if (n.kind === 'api') n.object.items.find((it) => it.array)?.array.items.forEach((e) => names.push(readExtract(e)?.name));
  });

  const save = async () => {
    if (!ready()) return;
    const at = channel.trim();
    const problem = !at ? 'Isi Channel dulu: script disimpan di folder dengan nama itu.' : tree.error || moduleError(code);
    if (problem) { setMessage({ tone: 'bad', text: problem }); return; }
    setSaving(true);
    const send = (overwrite) => postJson('/api/scripts', {
      channel: at, bp, code, previous: doc.disk, overwrite, baseUrl: imported?.base, ...(code.includes(`./${bp}_data.csv`) && { csvColumns: dataColumns(code) }),
    });
    try {
      const reply = await send(false).catch((e) => {
        if (e.status !== 409) throw e;
        return window.confirm(`${e.message}\n\nTimpa? Isi lamanya disimpan sebagai ${bp}.js.bak.`) ? send(true) : null;
      });
      if (reply) { setDoc((d) => ({ ...d, disk: code })); setSaved({ ...reply, code }); }
    } catch (e) { setMessage({ tone: 'bad', text: e.message }); }
    finally { setSaving(false); }
  };
  const stored = code === doc.disk;
  const tryIt = () => {
    const fns = [...code.matchAll(/^\s*export\s+function\s+(\w+)\s*\(\s*\)/gm)].map((m) => m[1]);
    onTry({ folder: `${channel.trim()}/${bp}`, fn: fns.includes(bp) ? bp : fns[0], importPath: `../scripts/${channel.trim()}/${bp}/${bp}.js` });
  };
  const relative = /\burl\s*:\s*['`]\//.test(code);
  const current = saved?.code === code ? saved : null;

  const onKeyDown = (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); document.activeElement?.blur(); setTimeout(() => saveRef.current(), 0); }
  };
  const saveRef = React.useRef(save);
  saveRef.current = save;

  return (
    <div onKeyDown={onKeyDown} className="grid grid-cols-[minmax(0,1fr)] gap-3">
      <h1 className="sr-only">Script Generator</h1>
      <div className="flex flex-wrap items-center gap-2">
        <Segmented label="Tampilan" value={view} options={[['tree', 'Tree'], ['script', 'Script']]} onChange={(v) => { if (ready()) { setView(v); if (v === 'script') setPast((p) => [...p, doc]); } }} />
        <select aria-label="Buka script" className={cx(SELECT, 'max-w-[190px]')} value="" onChange={(e) => { const [c, b] = e.target.value.split('/'); open({ channel: c, bp: b }); }}>
          <option value="">Buka script…</option>
          {files.map((f) => <option key={f}>{f}</option>)}
        </select>
        <button type="button" className={cx(BTN_OUTLINE, 'h-[35px]')} onClick={() => { if (mayLeave()) replaceDoc(blank(channel), '0.fn.0.0'); }}>Baru</button>
        <button type="button" className={cx(BTN_OUTLINE, 'h-[35px]')} onClick={() => { if (ready()) setImporting(true); }} disabled={Boolean(tree.error)}>Import cURL / HAR</button>
        <button type="button" className={cx(BTN_OUTLINE, 'h-[35px]')} onClick={undo} disabled={!past.length}>Urungkan</button>
        <span className="flex-1" />
        <button type="button" className={cx(BTN_OUTLINE, 'h-[35px]')} onClick={() => copyText(code).then(() => setCopied('Tersalin'), () => setCopied('Gagal menyalin'))}><span role="status">{copied || 'Salin'}</span></button>
        <button type="button" className={cx(BTN_ACCENT, 'h-[35px]')} onClick={tryIt} disabled={!stored} title={stored ? undefined : 'Simpan dulu'}>Coba di API Inspector</button>
        <button type="button" className={cx(BTN, 'h-[35px]')} onClick={save} disabled={saving || stored} title="Ctrl+S">{saving ? 'Menyimpan…' : 'Simpan'}</button>
      </div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-[12px] text-muted">
        <label className="flex items-center gap-2">Channel
          <input className={cx(INPUT, 'max-w-[200px]')} list="channels" placeholder="NamaProject" value={channel} onChange={(e) => setChannel(e.target.value)} />
        </label>
        <datalist id="channels">{[...new Set(files.map((f) => f.split('/')[0]))].map((c) => <option key={c} value={c} />)}</datalist>
        <span className="font-mono text-[11.5px] break-all">{path}</span>
        <span className={stored ? 'text-good' : 'text-warn'}>{stored ? 'Tersimpan' : 'Belum disimpan'}</span>
      </div>

      {message && <Notice tone={message.tone}>{message.text}</Notice>}
      {current && (current.created.length > 0 || current.backup) && (
        <Notice tone="good">Tersimpan.{current.created.length > 0 && ` Ikut dibuat: ${current.created.join(', ')}.`}{current.backup && ` Isi lama: ${current.backup}.`}</Notice>
      )}
      {current && relative && !current.baseUrl && <Notice tone="warn">BASE_URL di workspace/scripts/{channel}/parameter.config.js masih kosong. Isi dulu sebelum menjalankan script.</Notice>}
      {current && relative && current.baseUrl && imported && current.baseUrl.replace(/\/$/, '') !== imported.base && (
        <Notice tone="warn">BASE_URL channel ini {current.baseUrl}, sedangkan rekaman berasal dari {imported.base}. Script akan memakai yang pertama.</Notice>
      )}
      {current?.created.some((f) => f.endsWith('.csv')) && <Notice tone="warn">File CSV baru berisi satu baris contoh. Ganti dengan data asli.</Notice>}
      {imported?.secrets.length > 0 && (
        <Notice tone="warn">Nilai rahasia dari rekaman tertulis apa adanya di script: {imported.secrets.join(', ')}. Ganti dengan data CSV, parameter, atau hasil extract sebelum script di-commit.</Notice>
      )}
      {imported?.notes.map((n) => <Notice key={n} tone="warn">{n}</Notice>)}

      {view === 'script' && <CodeEditor code={code} onChange={(v) => setDoc((d) => ({ ...d, code: v }))} error={tree.error || moduleError(code)} />}
      {view === 'tree' && !node && (
        <Notice>Script ini tidak bisa ditampilkan sebagai tree. {tree.error} Buka tampilan Script untuk mengubahnya.</Notice>
      )}
      {view === 'tree' && node && (
        <div className="grid grid-cols-[minmax(280px,2fr)_minmax(0,3fr)] gap-3 items-start max-[900px]:grid-cols-[minmax(0,1fr)]">
          <section className={cx(CARD, 'overflow-hidden')}>
            <div role="toolbar" aria-label="Tambah" className="flex flex-wrap items-center gap-1.5 p-2 border-b border-border">
              {ADD.map(([kind, text]) => <button key={kind} type="button" aria-label={`Tambah ${text}`} className={BTN_OUTLINE} onClick={() => add(kind)}>+ {text}</button>)}
            </div>
            <div className="max-h-[calc(100vh-260px)] min-h-[200px] overflow-auto scroll-thin">
              <ScriptTree roots={tree.roots} src={code} selected={node.path} onSelect={select} onMove={move} onRemove={remove} />
            </div>
          </section>
          <section aria-label="Isian" className={cx(CARD, 'grid grid-cols-[minmax(0,1fr)] gap-4 p-4')}>
            <div className="flex flex-wrap items-center gap-1.5">
              <h2 className="m-0 mr-auto text-[13.5px] font-semibold text-head">{TITLE[node.kind]}</h2>
              {!fixed && (
                <>
                  {node.kind !== 'init' && (
                    <>
                      <button type="button" className={BTN_OUTLINE} aria-label="Geser ke atas" title="Alt+↑ di tree" onClick={() => move(-1)}>↑</button>
                      <button type="button" className={BTN_OUTLINE} aria-label="Geser ke bawah" title="Alt+↓ di tree" onClick={() => move(1)}>↓</button>
                      <button type="button" className={BTN_OUTLINE} onClick={duplicate}>Duplikat</button>
                    </>
                  )}
                  <button type="button" className={BTN_REMOVE} onClick={remove}>Hapus</button>
                </>
              )}
            </div>
            <InvalidContext.Provider value={report}>
              <NodePanel key={node.path} node={node} src={code} apply={apply} bp={{ name: bp, rename }} onSelect={select} />
            </InvalidContext.Provider>
          </section>
        </div>
      )}
      {importing && <ImportDialog onClose={() => setImporting(false)} onImport={onImport} bpName={bp} offset={code === doc.start && doc.disk === null ? 0 : transactions.length}
        base={imported?.base} taken={names.filter(Boolean)} />}
    </div>
  );
}

function CodeEditor({ code, onChange, error }) {
  return (
    <>
      {error && <Notice>{error}</Notice>}
      <textarea aria-label="Kode script" spellCheck={false} wrap="off" value={code} onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => { // Tab = indentasi; execCommand menjaga Ctrl+Z browser. Shift+Tab tetap untuk pindah fokus.
          if (e.key === 'Tab' && !e.shiftKey) { e.preventDefault(); document.execCommand('insertText', false, '    '); }
        }}
        className="w-full h-[calc(100vh-230px)] min-h-[360px] resize-y border border-border rounded-xl bg-code text-text font-mono text-[12px] leading-[1.6] p-4 scroll-thin [tab-size:4] focus:outline-none focus:border-accent" />
    </>
  );
}
