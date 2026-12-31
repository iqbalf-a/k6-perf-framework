import React from 'react';
import { fmtMs } from '../lib/format.js';
import { boundaryAt, parseBody, pathOf, wordBefore } from '../lib/testResults.js';
import { BTN_GHOST, cx, METHOD_COLOR, SELECT } from '../lib/ui.js';
import { Dock } from './common.jsx';
import { LogView } from './LogView.jsx';
import { VariableView } from './VariableView.jsx';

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

export const reasonOf = (call) => (/timeout/i.test(call.error || '') ? 'batas tunggu habis sebelum server menjawab' : call.error || 'tidak terkirim');

function Body({ title, clip, onPick, picked = new Map(), empty }) {
  const json = React.useMemo(() => parseBody(clip), [clip]);
  const rich = json !== undefined && json !== null && typeof json === 'object' && sizeOf(json);
  // Respons teks / HTML: nilai yang dipilih dengan mouse dijadikan extract berbatas teks.
  const pre = React.useRef(null), pickable = onPick && json === undefined && Boolean(clip?.body);
  const [range, setRange] = React.useState(null);
  React.useEffect(() => {
    setRange(null);
    if (!pickable) return undefined;
    const read = () => {
      const s = document.getSelection();
      const inside = s.anchorNode === pre.current?.firstChild && s.focusNode === s.anchorNode && !s.isCollapsed;
      setRange(inside ? [Math.min(s.anchorOffset, s.focusOffset), Math.max(s.anchorOffset, s.focusOffset)] : null);
    };
    document.addEventListener('selectionchange', read);
    return () => document.removeEventListener('selectionchange', read);
  }, [pickable, clip]);
  const rule = range && boundaryAt(clip.body, ...range);
  return (
    <div className="grid grid-rows-[auto_minmax(0,1fr)] gap-1 py-2.5 min-w-0 min-h-0">
      <span className="flex items-center gap-2 px-3.5 h-[18px] text-[12.5px] text-muted">{title}{onPick && rich && ', klik sebuah nilai untuk membuat extract'}
        {pickable && !range && ', pilih sebuah nilai dengan mouse untuk membuat extract'}
        {range && (rule ? <button type="button" className={cx(BTN_GHOST, '!h-[22px] text-accent')} onMouseDown={(e) => e.preventDefault()} onClick={() => onPick(rule, wordBefore(clip.body, range[0]))}>Buat extract dari pilihan</button> : ', pilihan ini tidak bisa dikenali secara unik')}
      </span>
      <pre ref={pre} tabIndex={0} className="m-0 px-3.5 font-mono text-[12.5px] leading-[1.6] text-head whitespace-pre-wrap break-words overflow-auto scroll-thin -outline-offset-2">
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

/* Panel bawah editor script: isi uji terakhir.
   iters: awal tiap iterasi · iter / setIter: iterasi yang dilihat
   call: request yang dilihat · onPick(aturan, kunci): buat extract (null = tidak bisa) */
export function ResponseDock({ calls, iters, iter, setIter, call, at, onSelect, onPick, picked, problems, log, busy, status, tab, setTab }) {
  const two = 'grid grid-cols-2 h-full min-h-0 divide-x divide-border-soft';
  const nothing = (
    <p className="m-0 p-3.5 text-muted">{busy ? 'Menunggu request pertama…' : calls.length ? 'Pilih request di atas untuk melihat isinya.' : 'Belum diuji. Klik Uji di kanan atas: script dijalankan dengan satu VU, lalu isi tiap request dan responsnya tampil di sini.'}</p>
  );
  const many = iters.length > 1;
  const failed = (n) => calls.some((c) => !c.ok && c.iter === n);
  return (
    <Dock label="Hasil uji" height={228} value={tab} onChange={setTab}
      tabs={[['response', 'Respons uji terakhir'], ['headers', 'Header'], ['vars', 'Variabel'], ['all', `Semua request ${calls.length || ''}`], ['problems', `Masalah ${problems.length}`], ['log', 'Log k6']]}
      actions={(
        <>
          {call && ['response', 'headers', 'vars'].includes(tab)
            ? <span className="text-muted whitespace-nowrap"><strong className={cx('font-semibold', call.ok ? 'text-good' : 'text-bad')}>{call.status || 'Tidak ada respons'}</strong> dalam {fmtMs(call.duration)}</span>
            : busy && <span className="text-good whitespace-nowrap">Sedang diuji…</span>}
          {many && (
            <select aria-label="Iterasi yang dilihat" value={iter} onChange={(e) => setIter(Number(e.target.value))} className={cx(SELECT, '!w-auto !h-[26px] !px-1.5 text-[13px]', failed(iter) && '!text-bad')}>
              {iters.map((it) => <option key={it.iter} value={it.iter} className="text-text">Iterasi {it.iter}{failed(it.iter) ? ', ada yang gagal' : ''}</option>)}
            </select>
          )}
        </>
      )}>
      {tab === 'response' && (call ? (
        <div className={two}><Body title="Dikirim" clip={call.reqBody} empty="Tidak ada body." /><Body title="Diterima" clip={call.resBody} onPick={onPick} picked={picked} empty={call.error ? `Tidak ada respons: ${reasonOf(call)}.` : 'Respons kosong.'} /></div>
      ) : nothing)}
      {tab === 'headers' && (call ? (
        <div className={two}><HeaderTable title={`Dikirim ke ${call.url}`} headers={call.reqHeaders} /><HeaderTable title="Diterima" headers={call.resHeaders} onPick={onPick} picked={picked} /></div>
      ) : nothing)}
      {tab === 'vars' && (call ? <VariableView calls={calls} at={at} start={iters.find((it) => it.iter === call.iter)} onOpen={(i) => onSelect(i, 'vars')} /> : nothing)}
      {tab === 'all' && (calls.length ? (
        <div className="h-full overflow-auto scroll-thin">
          <table className="grid-table">
            <thead><tr>{many && <th className="l">Iterasi</th>}<th className="l">Request</th><th className="l">Transaksi</th><th>Waktu</th><th>Status</th></tr></thead>
            <tbody>{calls.map((c, i) => (
              <tr key={i} onClick={() => onSelect(i)} className={cx('cursor-pointer', i === at ? 'bg-accent-soft' : 'hover:bg-surface-2')}>
                {many && <td className="l text-muted">{c.iter}{c.init && ', sekali per VU'}</td>}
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
          {problems.map((p, i) => <li key={i} className="py-2 px-3.5 border-b border-border-soft font-mono text-[12.5px] text-head break-words">{p}</li>)}
        </ul>
      )}
      {tab === 'log' && <LogView log={log} placeholder={status === 'idle' ? 'Belum ada log.' : ''} className="h-full" />}
    </Dock>
  );
}
