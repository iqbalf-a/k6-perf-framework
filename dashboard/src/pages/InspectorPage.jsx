import React from 'react';
import { getJson } from '../lib/api.js';
import { BTN, BTN_DANGER, CARD, CODE_BLOCK, EYEBROW, LABEL, PANEL, cx } from '../lib/ui.js';
import { listFolders, pickFolder, comboOf, scriptOptions } from '../lib/scenarioForm.js';
import { RUN_STATUS, useK6Stream } from '../lib/useK6Stream.js';
import { Caret, Notice, PageHeader } from '../components/common.jsx';
import { LogView, useLogBuffer } from '../components/LogView.jsx';
import { SearchableSelect } from '../components/SearchableSelect.jsx';

const METHOD = { GET: 'text-cyan', POST: 'text-good', PUT: 'text-warn', PATCH: 'text-purple', DELETE: 'text-bad' };
const PREFIX = '@@REQRES ';

const prettyBody = (clip) => {
  if (!clip?.body) return null;
  try { return JSON.stringify(JSON.parse(clip.body), null, 2); } catch { return clip.body; }
};

const StatusBadge = ({ code }) => (
  <span className={cx('text-[11px] font-mono font-semibold border rounded px-1 shrink-0',
    code >= 200 && code < 300 ? 'text-good bg-good/10 border-good/30' : code >= 400 || !code ? 'text-bad bg-bad/10 border-bad/30' : 'text-warn bg-warn/10 border-warn/30')}>
    {code || 'gagal'}
  </span>
);

/* Panel Request / Response dengan tab Body & Headers. */
function Exchange({ title, info, call, headers, clip }) {
  const [tab, setTab] = React.useState('body');
  const entries = Object.entries(headers || {});
  const body = prettyBody(clip);
  return (
    <div className={cx(CARD, 'overflow-hidden flex flex-col min-h-[220px]')}>
      <div className="flex items-center gap-2 py-2 px-3 border-b border-border min-w-0">
        <span className={EYEBROW}>{title}</span>
        {info}
        <span className="ml-auto flex gap-1 shrink-0">
          {[['body', 'Body'], ['headers', 'Headers']].map(([id, label]) => (
            <button key={id} type="button" aria-pressed={tab === id} onClick={() => setTab(id)}
              className={cx('border-0 cursor-pointer text-[11.5px] py-0.5 px-2 rounded', tab === id ? 'text-accent font-semibold bg-accent-soft' : 'bg-transparent text-muted hover:text-head')}>{label}</button>
          ))}
        </span>
      </div>
      <div tabIndex={0} className={cx(CODE_BLOCK, 'flex-1 min-h-0 py-2.5 px-3')}>
        {!call && <p className="font-sans text-faint text-[12px] m-0">Pilih API call di daftar kiri.</p>}
        {call && tab === 'body' && (body
          ? <pre className="m-0 whitespace-pre-wrap break-words">{body}{clip.truncated && `\n… (terpotong, total ${clip.size} karakter)`}</pre>
          : <p className="font-sans text-faint text-[12px] m-0">Tidak ada body.</p>)}
        {call && tab === 'headers' && (entries.length === 0
          ? <p className="font-sans text-faint text-[12px] m-0">Tidak ada header.</p>
          : (
            <table className="w-full border-collapse"><tbody>
              {entries.map(([k, v]) => (
                <tr key={k} className="align-top border-b border-border-soft last:border-0">
                  <td className="py-1 pr-3 text-accent whitespace-nowrap">{k}</td>
                  <td className="py-1 break-all">{String(v)}</td>
                </tr>
              ))}
            </tbody></table>
          ))}
      </div>
    </div>
  );
}

/* Jalankan 1 script BP (1 VU, 1 iterasi) dan periksa request/response tiap API. */
export function InspectorPage({ active, wanted, onBusy }) {
  const [catalog, setCatalog] = React.useState([]);
  const [target, setTarget] = React.useState({ folder: '', fn: '', importPath: '' });
  const [calls, setCalls] = React.useState([]);
  const [selected, setSelected] = React.useState(0);
  const [log, appendLog, clearLog] = useLogBuffer();
  const [showLog, setShowLog] = React.useState(false);
  const [error, setError] = React.useState('');

  React.useEffect(() => {
    if (active) getJson('/api/bp-catalog').then((d) => setCatalog(d.catalog)).catch((e) => setError(e.message));
  }, [active]);

  const reset = () => { setCalls([]); setSelected(0); clearLog(); setError(''); setShowLog(false); };
  const stream = useK6Stream('inspect', {
    active,
    onStart: ({ target: t }) => { reset(); if (t) setTarget(t); },
    // Server mengirim baris utuh. k6 memakai --log-format=json: baris @@REQRES =
    // satu panggilan API, sisanya log biasa.
    onLog: (text) => {
      const found = [];
      for (const line of text.split('\n')) {
        if (!line.trim()) continue;
        let entry = null;
        try { entry = JSON.parse(line); } catch { /* bukan JSON: tampilkan apa adanya */ }
        if (typeof entry?.msg !== 'string') { appendLog(`${line}\n`); continue; }
        if (entry.msg.startsWith(PREFIX)) {
          try { found.push(JSON.parse(entry.msg.slice(PREFIX.length))); continue; } catch { /* jatuh ke log */ }
        }
        if (entry.level === 'error') setError((cur) => cur || entry.msg.split('\n')[0]); // error pertama = penyebab
        appendLog(`${entry.level ? `[${entry.level}] ` : ''}${entry.msg}\n`);
      }
      if (found.length) setCalls((cur) => [...cur, ...found]);
    },
    onDone: (d, status) => { if (status === 'error') setShowLog(true); },
    onError: (message) => { appendLog(`[error] ${message}\n`); setError((cur) => cur || message); setShowLog(true); },
  });
  const { status, busy } = stream;
  React.useEffect(() => { onBusy(busy); }, [busy, onBusy]);

  const run = ({ fn, importPath } = target) => {
    reset();
    stream.start('/api/inspect', { fn, importPath });
  };
  // "Coba di API Inspector" dari Script Generator → langsung dijalankan.
  React.useEffect(() => {
    if (wanted && !busy) { setTarget(wanted); run(wanted); }
  }, [wanted]); // eslint-disable-line react-hooks/exhaustive-deps

  const call = calls[selected] || null;
  const st = RUN_STATUS[status];

  return (
    <>
      <PageHeader eyebrow="Workspace" title="API Inspector"
        description="Jalankan satu script BP (1 VU, 1 iterasi) dan periksa request/response tiap API, untuk memastikan script benar sebelum load test." />

      <section className={cx(PANEL, 'grid gap-4 mb-4')}>
        <div className="grid grid-cols-[repeat(auto-fit,minmax(220px,1fr))] gap-3">
          <label className={LABEL}>Folder (channel/BP)
            <SearchableSelect value={target.folder} options={listFolders(catalog)} onChange={(v) => setTarget(pickFolder(catalog, v))} disabled={busy} placeholder="Pilih folder…" />
          </label>
          <label className={LABEL}>Script (fn)
            <SearchableSelect value={comboOf(target)} options={scriptOptions(catalog, target.folder)} disabled={busy || !target.folder}
              onChange={(v) => { const at = v.indexOf('|'); setTarget((t) => ({ ...t, fn: v.slice(0, at), importPath: v.slice(at + 1) })); }}
              placeholder={target.folder ? 'Pilih script…' : 'Pilih folder dulu'} />
          </label>
        </div>
        <div className="flex items-center gap-3 flex-wrap">
          {busy
            ? <button type="button" className={BTN_DANGER} onClick={stream.stop} disabled={status === 'stopping'}>■ Stop</button>
            : <button type="button" className={BTN} onClick={() => run()} disabled={!target.fn}>▶ Run &amp; Inspect</button>}
          <span role="status" className={cx('text-[12px]', st.color)}>{st.label}</span>
          {calls.length > 0 && <span className="text-[12px] text-muted">{calls.length} API call</span>}
        </div>
        {error && !busy && (
          <Notice>
            <strong>{status === 'error' && calls.length === 0 ? 'Run gagal sebelum ada API yang terkirim' : 'Ada error saat run'}</strong>
            <div className="mt-1 font-mono text-[11.5px] text-text">{error}</div>
          </Notice>
        )}
      </section>

      <section className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] gap-4 mb-4 max-[900px]:grid-cols-[minmax(0,1fr)]">
        <div className={cx(CARD, 'overflow-hidden flex flex-col max-h-[62vh]')}>
          <div className={cx(EYEBROW, 'py-2.5 px-3 border-b border-border')}>API Calls</div>
          <div className="overflow-auto scroll-thin flex-1">
            {calls.length === 0 && <p className="text-muted text-[12px] py-3 px-3 m-0">{busy ? 'Menunggu API call pertama…' : 'Pilih script lalu klik Run & Inspect.'}</p>}
            {calls.map((c, i) => (
              <React.Fragment key={i}>
                {c.tx && calls[i - 1]?.tx !== c.tx && <div className="py-1.5 px-3 bg-surface-2 border-b border-border-soft text-[11px] font-semibold text-head font-mono truncate">{c.tx}</div>}
                <button type="button" aria-pressed={i === selected} onClick={() => setSelected(i)}
                  className={cx('w-full flex items-center gap-2 py-2 px-3 text-left cursor-pointer border-0 border-b border-border-soft -outline-offset-2', i === selected ? 'bg-accent-soft' : 'bg-transparent hover:bg-border-soft')}>
                  <span className={cx('text-[11px] font-mono font-bold w-[50px] shrink-0', METHOD[c.method] || 'text-muted')}>{c.method}</span>
                  <span className="text-[12px] text-text font-mono truncate flex-1" title={c.url}>{c.api}</span>
                  {c.batch && <span className="text-[10px] text-text bg-border px-1 rounded shrink-0">batch</span>}
                  {c.bodyOk === false && <span className="text-[10px] text-bad bg-bad/10 border border-bad/30 px-1 rounded shrink-0" title="Status benar, tapi isi response tidak sesuai expectBody">isi salah</span>}
                  <StatusBadge code={c.status} />
                  <span className="text-[11px] text-muted font-mono min-w-[56px] text-right shrink-0 tabular-nums">{c.duration} ms</span>
                </button>
              </React.Fragment>
            ))}
          </div>
        </div>
        <div className="grid grid-cols-[minmax(0,1fr)] grid-rows-2 gap-4 h-[62vh] max-[900px]:h-auto">
          <Exchange title="Request" call={call} headers={call?.reqHeaders} clip={call?.reqBody}
            info={call && <span className="text-[11.5px] font-mono truncate text-muted" title={call.url}><strong className={METHOD[call.method] || 'text-text'}>{call.method}</strong> {call.url}</span>} />
          <Exchange title="Response" call={call} headers={call?.resHeaders} clip={call?.resBody}
            info={call && <><StatusBadge code={call.status} /><span className="text-[11.5px] text-muted font-mono tabular-nums">{call.duration} ms</span></>} />
        </div>
      </section>

      <section className={cx(CARD, 'overflow-hidden')}>
        <button type="button" aria-expanded={showLog} onClick={() => setShowLog((v) => !v)}
          className={cx(EYEBROW, 'w-full flex items-center gap-2 bg-transparent border-0 py-2.5 px-3 cursor-pointer hover:text-head -outline-offset-2')}>
          <Caret open={showLog} /> Log k6
        </button>
        {showLog && <LogView chunks={log} placeholder="Belum ada log." className="max-h-[40vh] border-t border-border" />}
      </section>
    </>
  );
}
