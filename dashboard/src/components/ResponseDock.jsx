import React from 'react';
import { fmtMs } from '../lib/format.js';
import { parseBody, pathOf } from '../lib/testResults.js';
import { cx, METHOD_COLOR } from '../lib/ui.js';
import { Dock } from './common.jsx';
import { LogView } from './LogView.jsx';

const MAX_NODES = 3000; // di atas ini body ditampilkan sebagai teks biasa
const VALUE = 'border-0 bg-transparent p-0 font-mono rounded-[2px] text-left break-all';

const sizeOf = (v, left = { n: MAX_NODES }) => { if (left.n-- <= 0) return false; return v === null || typeof v !== 'object' || Object.values(v).every((x) => sizeOf(x, left)); };

/* JSON dengan nilai yang bisa diklik. picked: path yang sudah disimpan → nama variabel. */
function JsonView({ value, onPick, picked }) {
  const leaf = (v, keys) => {
    const path = pathOf(keys), name = picked.get(path);
    return onPick
      ? <button type="button" title={name ? `Tersimpan sebagai ${name}` : `Simpan ${path}`} onClick={() => !name && onPick({ type: 'jsonpath', rule: path }, keys.at(-1))} className={cx(VALUE, name ? 'bg-accent-soft text-head' : 'text-head hover:bg-accent-soft hover:underline')}>{JSON.stringify(v)}</button>
      : JSON.stringify(v);
  };
  const render = (v, keys, pad) => {
    if (v === null || typeof v !== 'object') return leaf(v, keys);
    const list = Array.isArray(v), entries = list ? v.map((x, i) => [i, x]) : Object.entries(v);
    if (!entries.length) return list ? '[]' : '{}';
    return (
      <>{list ? '[' : '{'}{'\n'}
        {entries.map(([k, x], i) => <React.Fragment key={k}>{`${pad}  `}{!list && <span className="text-muted">{JSON.stringify(k)}: </span>}{render(x, [...keys, k], `${pad}  `)}{i < entries.length - 1 && ','}{'\n'}</React.Fragment>)}
        {pad}{list ? ']' : '}'}</>
    );
  };
  return render(value, [], '');
}

function Body({ title, clip, onPick, picked = new Map(), empty }) {
  const json = React.useMemo(() => parseBody(clip), [clip]);
  const rich = json !== undefined && json !== null && typeof json === 'object' && sizeOf(json);
  return (
    <div className="grid grid-rows-[auto_minmax(0,1fr)] gap-1 py-2.5 min-w-0 min-h-0">
      <span className="px-3.5 text-[12.5px] text-muted">{title}{onPick && rich && ', klik sebuah nilai untuk membuat extract'}</span>
      <pre tabIndex={0} className="m-0 px-3.5 font-mono text-[12.5px] leading-[1.6] text-head whitespace-pre-wrap break-words overflow-auto scroll-thin -outline-offset-2">
        {!clip?.body ? <span className="font-sans text-muted">{empty}</span> : rich ? <JsonView value={json} onPick={onPick} picked={picked} /> : json !== undefined ? JSON.stringify(json, null, 2) : clip.body}
        {clip?.truncated && <span className="text-muted">{`\n… terpotong, total ${clip.size.toLocaleString('en-US')} karakter`}</span>}
      </pre>
    </div>
  );
}

const HeaderTable = ({ title, headers, onPick, picked }) => (
  <div className="py-2.5 px-3.5 min-w-0 overflow-auto scroll-thin">
    <span className="text-[12.5px] text-muted">{title}</span>
    <table className="w-full mt-1 border-collapse font-mono text-[12.5px]"><tbody>
      {Object.entries(headers || {}).map(([k, v]) => {
        const name = picked?.get(k.toLowerCase());
        return (
          <tr key={k} className="align-top border-b border-border-soft last:border-0">
            <td className="py-1 pr-3 text-muted whitespace-nowrap">{k}</td>
            <td className="py-1 text-head break-all">{onPick
              ? <button type="button" title={name ? `Tersimpan sebagai ${name}` : `Simpan header ${k}`} onClick={() => !name && onPick({ type: 'header', rule: k }, k)} className={cx(VALUE, name ? 'bg-accent-soft' : 'hover:bg-accent-soft hover:underline')}>{String(v)}</button>
              : String(v)}</td>
          </tr>
        );
      })}
    </tbody></table>
  </div>
);

/* Panel bawah editor script: isi uji 1 iterasi terakhir.
   call: request yang dilihat · onPick(aturan, kunci): buat extract (null = tidak bisa) */
export function ResponseDock({ calls, call, at, onSelect, onPick, picked, problems, log, busy, status, tab, setTab }) {
  const two = 'grid grid-cols-2 h-full min-h-0 divide-x divide-border-soft';
  const nothing = (
    <p className="m-0 p-3.5 text-muted">{busy ? 'Menunggu request pertama…' : calls.length ? 'Pilih request di atas untuk melihat isinya.' : 'Belum diuji. Klik Uji 1 iterasi: script dijalankan sekali dengan satu VU, lalu isi tiap request dan responsnya tampil di sini.'}</p>
  );
  return (
    <Dock label="Hasil uji" height={228} value={tab} onChange={setTab}
      tabs={[['response', 'Respons uji terakhir'], ['headers', 'Header'], ['all', `Semua request ${calls.length || ''}`], ['problems', `Masalah ${problems.length}`], ['log', 'Log k6']]}
      actions={call && (tab === 'response' || tab === 'headers')
        ? <span className="text-muted whitespace-nowrap"><strong className={cx('font-semibold', call.ok ? 'text-good' : 'text-bad')}>{call.status || 'Tidak terkirim'}</strong> dalam {fmtMs(call.duration)}</span>
        : busy && <span className="text-good">Sedang diuji…</span>}>
      {tab === 'response' && (call ? (
        <div className={two}><Body title="Dikirim" clip={call.reqBody} empty="Tidak ada body." /><Body title="Diterima" clip={call.resBody} onPick={onPick} picked={picked} empty="Respons kosong." /></div>
      ) : nothing)}
      {tab === 'headers' && (call ? (
        <div className={two}><HeaderTable title={`Dikirim ke ${call.url}`} headers={call.reqHeaders} /><HeaderTable title="Diterima" headers={call.resHeaders} onPick={onPick} picked={picked} /></div>
      ) : nothing)}
      {tab === 'all' && (calls.length ? (
        <div className="h-full overflow-auto scroll-thin">
          <table className="grid-table">
            <thead><tr><th className="l">Request</th><th className="l">Transaksi</th><th>Waktu</th><th>Status</th></tr></thead>
            <tbody>{calls.map((c, i) => (
              <tr key={i} onClick={() => onSelect(i)} className={cx('cursor-pointer', i === at ? 'bg-accent-soft' : 'hover:bg-surface-2')}>
                <th scope="row"><button type="button" className="flex items-center gap-2 border-0 bg-transparent p-0 font-mono text-[13px] text-head"><span className={cx('w-[46px] text-left font-semibold', METHOD_COLOR[c.method])}>{c.method}</span><span className="truncate max-w-[46vw]" title={c.url}>{c.url.replace(/^https?:\/\/[^/]+/, '')}</span></button></th>
                <td className="l text-muted">{c.tx || '-'}</td><td>{fmtMs(c.duration)}</td>
                <td className={cx('font-medium', c.ok ? 'text-good' : 'text-bad')}>{c.bodyOk === false ? `${c.status}, isi salah` : c.status || 'gagal'}</td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      ) : nothing)}
      {tab === 'problems' && (
        <ul className="m-0 p-0 list-none h-full overflow-auto scroll-thin">
          {problems.length === 0 && <li className="p-3.5 text-muted">Tidak ada masalah.</li>}
          {problems.map((p) => <li key={p} className="py-2 px-3.5 border-b border-border-soft font-mono text-[12.5px] text-head break-words">{p}</li>)}
        </ul>
      )}
      {tab === 'log' && <LogView log={log} placeholder={status === 'idle' ? 'Belum ada log.' : ''} className="h-full" />}
    </Dock>
  );
}
