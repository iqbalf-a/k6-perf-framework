import React from 'react';
import { buildSteps, findLinks, originOf, parseImport, pathOf } from '../lib/importSteps.js';
import { BTN, BTN_OUTLINE, EYEBROW, TEXTAREA, cx } from '../lib/ui.js';
import { Icon } from './Icon.jsx';
import { Modal, Notice } from './common.jsx';

const toggle = (set, id) => { const next = new Set(set); if (!next.delete(id)) next.add(id); return next; };
const short = (v) => { const s = String(v); return s.length > 28 ? `${s.slice(0, 25)}…` : s; };

/* Import cURL / HAR ke script: tempel/pilih file → pilih request → masukkan.
   Seluruhnya di browser; isi rekaman tidak dikirim ke server.
   base/offset/bpName/taken: keadaan form sekarang (lihat buildSteps & findLinks). */
export function ImportDialog({ onClose, onImport, bpName, base, offset, taken }) {
  const [text, setText] = React.useState('');
  const [error, setError] = React.useState('');
  const [data, setData] = React.useState(null);         // hasil parseImport
  const [picked, setPicked] = React.useState(new Set());
  const [rejected, setRejected] = React.useState(new Set()); // nilai dinamis yang dibatalkan
  const fileRef = React.useRef(null);

  const load = (source) => {
    setError('');
    try {
      const d = parseImport(source);
      setData(d); setRejected(new Set());
      setPicked(new Set(d.requests.filter((r) => r.selected).map((r) => r.id)));
    } catch (e) { setError(e.message); }
  };
  const loadFile = async (e) => {
    const file = e.target.files[0];
    e.target.value = ''; // memilih file yang sama lagi tetap memicu onChange
    if (file) load(await file.text());
  };

  const chosen = React.useMemo(() => (data ? data.requests.filter((r) => picked.has(r.id)) : []), [data, picked]);
  const links = React.useMemo(() => findLinks(chosen, taken), [chosen, taken]);
  const submit = () => {
    const accepted = links.filter((l) => !rejected.has(l.id));
    const { notes, ...result } = buildSteps(chosen, accepted, { bpName, base, offset });
    onImport({ ...result, notes: [...data.notes, ...notes] });
  };

  const sourceOf = (l) => { const r = data.requests.find((x) => x.id === l.from); return `${r.method} ${new URL(r.url).pathname}`; };
  const origins = new Set(data?.requests.map((r) => originOf(r.url)));

  return (
    <Modal onClose={onClose} label="Import cURL atau HAR" className="w-[min(860px,calc(100vw-32px))] max-h-[calc(100vh-48px)]">
      <div className="p-5 grid grid-cols-[minmax(0,1fr)] gap-4">
        <h2 className="m-0 text-[16px] font-semibold text-head">Import cURL atau HAR</h2>
        {!data ? (
          <>
            <ul className="m-0 pl-4 list-disc grid gap-1 text-muted leading-relaxed">
              <li><strong className="text-text">cURL</strong>: di tab Network, klik kanan request → Copy → Copy as cURL (bash atau cmd), lalu tempel di bawah.</li>
              <li><strong className="text-text">HAR</strong>: rekam satu alur penuh di tab Network, lalu ekspor sebagai HAR. Token dan id antar request disambungkan otomatis.</li>
            </ul>
            <textarea autoFocus aria-label="Perintah cURL" className={TEXTAREA} rows={10} spellCheck={false} value={text}
              placeholder={"curl 'https://…/api/login' -H 'content-type: application/json' --data-raw '{…}'"} onChange={(e) => setText(e.target.value)} />
            {error && <Notice>{error}</Notice>}
            <div className="flex flex-wrap items-center gap-2.5">
              <button type="button" className={BTN} disabled={!text.trim()} onClick={() => load(text)}>Baca cURL</button>
              <button type="button" className={BTN_OUTLINE} onClick={() => fileRef.current.click()}><Icon name="file" />Pilih file HAR</button>
              <input ref={fileRef} type="file" accept=".har,.json" hidden aria-label="File HAR" onChange={loadFile} />
              <span className="flex-1 text-[12.5px] text-muted">Diproses di browser ini, tidak dikirim ke server.</span>
              <button type="button" className={BTN_OUTLINE} onClick={onClose}>Batal</button>
            </div>
          </>
        ) : (
          <>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-muted">
                {picked.size} dari {data.requests.length} request dipilih{data.skipped > 0 && ` · ${data.skipped} aset statis/preflight dilewati`}
              </span>
              <span className="flex gap-2">
                <button type="button" className={BTN_OUTLINE} onClick={() => setPicked(new Set(data.requests.map((r) => r.id)))}>Pilih semua</button>
                <button type="button" className={BTN_OUTLINE} onClick={() => setPicked(new Set())}>Kosongkan</button>
              </span>
            </div>
            <ul aria-label="Request" className="m-0 p-0 list-none border border-border rounded max-h-[34vh] overflow-auto scroll-thin">
              {data.requests.map((r) => (
                <li key={r.id} className="border-b border-border-soft last:border-b-0">
                  <label className="flex items-center gap-2.5 py-1.5 px-3 cursor-pointer hover:bg-surface-2">
                    <input type="checkbox" className="m-0 accent-accent shrink-0" checked={picked.has(r.id)} onChange={() => setPicked((s) => toggle(s, r.id))} />
                    <span className="font-mono text-[12.5px] font-semibold text-muted w-[52px] shrink-0">{r.method}</span>
                    <span className="font-mono text-[12.5px] text-head truncate flex-1 min-w-0" title={r.url}>{origins.size > 1 && <span className="text-muted">{new URL(r.url).host}</span>}{pathOf(r.url)}</span>
                    {r.status > 0 && <span className={cx('font-mono text-[12.5px] shrink-0', r.status >= 400 ? 'text-bad' : 'text-muted')}>{r.status}</span>}
                  </label>
                </li>
              ))}
            </ul>
            {links.length > 0 && (
              <div className="grid grid-cols-[minmax(0,1fr)] gap-2">
                <span className={EYEBROW}>Nilai dinamis yang disambungkan</span>
                <ul aria-label="Nilai dinamis" className="m-0 p-0 list-none grid grid-cols-[minmax(0,1fr)] gap-1.5 max-h-[20vh] overflow-auto scroll-thin">
                  {links.map((l) => (
                    <li key={l.id}>
                      <label className="flex items-start gap-1.5 text-text cursor-pointer">
                        <input type="checkbox" className="mt-0.5 mb-0 mx-0 accent-accent shrink-0" checked={!rejected.has(l.id)} onChange={() => setRejected((s) => toggle(s, l.id))} />
                        <span className="min-w-0 break-words"><code className="font-mono text-accent">session.{l.name}</code> dari {sourceOf(l)} <span className="text-muted">({l.path || `header ${l.header}`} = {short(l.value)}), dipakai {l.uses} request</span></span>
                      </label>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {data.notes.map((n) => <Notice key={n} tone="warn">{n}</Notice>)}
            <div className="flex flex-wrap items-center gap-2.5">
              <button type="button" className={BTN} disabled={!picked.size} onClick={submit}>Masukkan {picked.size} request</button>
              <button type="button" className={BTN_OUTLINE} onClick={() => setData(null)}>Kembali</button>
              <button type="button" className={cx(BTN_OUTLINE, 'ml-auto')} onClick={onClose}>Batal</button>
            </div>
          </>
        )}
      </div>
    </Modal>
  );
}
