import React from 'react';
import {
  addExtract, addHeaderRow, addInit, dataNames, ensureImport, HEADER_FNS, readExpect, readExpression, readExtract, readText, removeItem, renameProp,
  replace, setCsv, setProp, statusText, writeExpect, writeExpression, writeExtract, writeStatus, writeText,
} from '../lib/scriptTree.js';
import { toTimeout } from '../../../framework/utils/timeout.js';
import { readRule, writeRule } from '../lib/dataRule.js';
import { allParams } from '../lib/params.js';
import { hasBody, quote } from '../lib/scriptTemplate.js';
import { nameFor, tryExtract } from '../lib/testResults.js';
import { BTN_ICON, BTN_OUTLINE, CHECKBOX, cx, LABEL, LINK, METHOD_COLOR, SELECT } from '../lib/ui.js';
import { Field } from './Field.jsx';
import { Icon } from './Icon.jsx';
import { RuleFields } from './RuleFields.jsx';
import { countOf, methodOf } from './StepTable.jsx';
import { Notice, Tabs } from './common.jsx';

const METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS'];
const KNOWN = new Set(['name', 'url', 'method', 'headers', 'body', 'expectedStatus', 'expectBody', 'extract', 'timeout']);
const item = (node, key) => node.object.items.find((it) => it.key === key);
const Hint = ({ children }) => <p className="m-0 text-[12.5px] text-muted">{children}</p>;

/* Isian untuk langkah yang dipilih. apply(kode) menulis kode baru (melempar Error bila
   tidak valid). bp = { name, rename, openData }; call = respons uji terakhir langkah ini. */
export function NodePanel(props) {
  const { node, src, apply } = props;
  switch (node.kind) {
    case 'bp':          return <BpPanel {...props} />;
    case 'api':         return <ApiPanel {...props} />;
    case 'transaction': return (
      <>
        <Field label="Nama transaksi" value={readText(node.name.source)} hint="Dipakai sebagai nama baris di Analisa dan Grafana."
          commit={(v) => apply(replace(src, node.name, writeText(required(v))))} />
        <Hint>{countOf(node, 'api')} request di dalamnya. Waktu respons transaksi = jumlah semua request ini.</Hint>
      </>
    );
    case 'off':         return (
      <>
        <Hint>Langkah ini dilewati saat script dijalankan. Kodenya tetap tersimpan di file sebagai komentar.</Hint>
        <button type="button" className={cx(BTN_OUTLINE, 'w-max')} onClick={props.onToggle}><Icon name="power" size={14} />Aktifkan lagi</button>
        <pre className="m-0 p-2.5 rounded border border-border-soft bg-surface-2 font-mono text-[12.5px] leading-[1.6] text-muted whitespace-pre-wrap break-words">{node.inner.text.replace(new RegExp(`\\n${indentOf(src, node.start)}`, 'g'), '\n')}</pre>
      </>
    );
    case 'delay':       return <DelayPanel {...props} />;
    case 'header':      return <HeaderPanel {...props} />;
    case 'code':        return (
      <Field multiline rows={8} label="Kode JavaScript" value={readExpression(src, { ...node, source: src.slice(node.start, node.end) })}
        commit={(v) => apply(replace(src, node, v.trim().replace(/\n(?=.)/g, `\n${indentOf(src, node.start)}`)))} />
    );
    case 'block':       return <Field label={node.keyword === 'if' ? 'Dijalankan bila' : 'Diulang selama'} value={node.condition.source} commit={(v) => apply(replace(src, node.condition, required(v)))} />;
    case 'batch':       return <Hint>Semua request di dalamnya dikirim bersamaan, seperti browser memuat beberapa data sekaligus.</Hint>;
    case 'init':        return <Hint>Dijalankan satu kali di awal oleh tiap VU, misalnya login yang tidak perlu diulang.</Hint>;
    default:            return <Hint>Diulang terus oleh tiap VU selama test berjalan.</Hint>;
  }
}

const required = (v) => { if (!v.trim()) throw new Error('Tidak boleh kosong.'); return v.trim(); };
const indentOf = (src, at) => /^[ \t]*/.exec(src.slice(src.lastIndexOf('\n', at - 1) + 1))[0];
/* Batas tunggu: angka dalam detik, durasi k6 ('500ms'), atau nama variabel. */
export function writeTimeout(text) {
  const v = text.trim();
  if (/^[A-Za-z_$][\w$]*(\.[\w$]+)+$/.test(v)) return v;
  try { toTimeout(v); } catch { throw new Error('Isi angka lebih dari 0, dalam detik.'); }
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
        <Field values="text" label="URL" value={readText(url?.value.source ?? "''")} placeholder="/api/orders/${session.orderId}" title="Diawali / = memakai alamat dasar channel. Nilai dinamis: ${session.nama} atau ${data.kolom}."
          commit={(v) => apply(setProp(src, object, 'url', writeText(required(v))))} />
      </div>
      <Field label="Nama di laporan" value={name ? readText(name.value.source) : ''} placeholder="Kosong = path dari URL" commit={optional('name', writeText)} />
      <div className="border-b border-border">
        <Tabs label="Bagian request" height={32} value={tab} onChange={setTab}
          tabs={[['extract', badge('Extract', extracts)], ['body', 'Body'], ['headers', badge('Headers', headers + inherited.filter((h) => !h.replaced).length)], ['check', 'Cek respons']]} />
      </div>
      {/* Semua tab tetap ada supaya isian yang belum valid tidak hilang saat pindah tab. */}
      <div hidden={tab !== 'extract'}><Extracts {...{ node, src, apply, call }} /></div>
      <div hidden={tab !== 'body'}>
        {hasBody(method) || body ? (
          <Field values="code" multiline rows={7} label="Body" value={body ? readExpression(src, body.value) : ''} placeholder={'{ id: session.orderId, qty: 2 }'}
            hint="Object atau JSON dikirim sebagai JSON. Letakkan kursor di nilai yang mau diganti, lalu klik { } untuk nilai otomatis."
            commit={(v) => apply(setProp(src, object, 'body', v.trim() ? writeExpression(src, (body?.value ?? object.items[0] ?? node).start, v) : null))} />
        ) : <Hint>{method} tidak mengirim body.</Hint>}
      </div>
      <div hidden={tab !== 'headers'}><Headers {...{ node, src, apply, inherited, onSelect }} /></div>
      <div hidden={tab !== 'check'}>
        <div className="grid gap-3">
          <Field label="Status sukses" value={status ? statusText(status.value.source) : ''} placeholder="200" hint="Selain status ini, request dihitung gagal. Boleh lebih dari satu: 200, 201"
            commit={(v) => apply(setProp(src, object, 'expectedStatus', v.trim() ? writeStatus(v) : null))} />
          <Field label="Respons harus memuat" value={expect ? readExpect(expect.value.source) : ''} placeholder={'"status":"00"'}
            hint="Teks, /pola regex/, atau function: (json) => json.status === '00'" commit={optional('expectBody', writeExpect)} />
          <Field label="Batas tunggu (detik)" value={timeout ? readTimeout(timeout.value.source) : ''} placeholder="60" hint="Lewat dari ini request dihentikan dan dihitung gagal. Kosong = ikut pengaturan channel." commit={optional('timeout', writeTimeout)} />
          {others.map((it) => (
            <div key={it.start} className="grid grid-cols-[minmax(0,1fr)_auto] gap-2 items-end">
              {it.value && !it.shorthand
                ? <Field label={`Opsi ${it.key}`} value={it.value.source} commit={(v) => apply(replace(src, it.value, writeExpression(src, it.value.start, v)))} />
                : <code className="font-mono text-[12.5px] text-muted truncate">{it.source}</code>}
              <Remove label={`Hapus opsi ${it.key || it.source}`} onClick={() => apply(removeItem(src, object, object.items.indexOf(it)))} />
            </div>
          ))}
        </div>
      </div>
    </>
  );
}

/* Header dari langkah di atasnya yang ikut terkirim di request ini. */
const Inherited = ({ list, onSelect }) => list.length > 0 && (
  <div className="grid gap-1 rounded bg-surface-2 px-3 py-2.5">
    <span className="text-[12.5px] text-muted">Ikut terkirim dari langkah di atasnya</span>
    {list.map((h) => (
      <div key={h.path} className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 items-baseline text-[12.5px]">
        <span className={cx('font-mono break-all', h.replaced && 'line-through text-muted')}>{h.name}: {h.value}</span>
        <button type="button" className={LINK} onClick={() => onSelect(h.path)}>{h.once ? 'Sekali pakai' : 'Otomatis'}</button>
        {h.replaced && <span className="col-span-2 text-muted">Tidak dipakai: request ini mengaturnya sendiri.</span>}
      </div>
    ))}
  </div>
);

function Headers({ node, src, apply, inherited, onSelect }) {
  const headers = item(node, 'headers');
  if (headers && !headers.object) {
    return <><Inherited list={inherited} onSelect={onSelect} /><Field label="Headers (kode)" value={headers.value.source} commit={(v) => apply(setProp(src, node.object, 'headers', v.trim() ? writeExpression(src, headers.value.start, v) : null))} /></>;
  }
  const rows = headers?.object.items || [];
  const add = () => {
    let name = 'X-Header';
    for (let i = 2; rows.some((r) => r.key === name); i++) name = `X-Header-${i}`;
    apply(addHeaderRow(src, node.object, name, 'nilai'));
  };
  const remove = (i) => apply(rows.length === 1 ? setProp(src, node.object, 'headers', null) : removeItem(src, headers.object, i));
  return (
    <div className="grid gap-2">
      <Inherited list={inherited} onSelect={onSelect} />
      {rows.length === 0 && <Hint>Belum ada header khusus untuk request ini. Header yang sama untuk banyak request lebih mudah lewat langkah Header.</Hint>}
      {rows.map((it, i) => (
        <div key={i} className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)_auto] gap-2 items-start">
          {it.key && !it.shorthand ? (
            <>
              <Field bare label={`Nama header ${i + 1}`} value={it.key} commit={(v) => apply(renameProp(src, it, v))} />
              <Field bare values="text" label={`Nilai header ${i + 1}`} value={readText(it.value.source)} commit={(v) => apply(replace(src, it.value, writeText(v)))} />
            </>
          ) : <code className="col-span-2 self-center font-mono text-[12.5px] text-muted truncate">{it.source}</code>}
          <Remove label={`Hapus header ${it.key || it.source}`} onClick={() => remove(i)} />
        </div>
      ))}
      <Add onClick={add}>Tambah header</Add>
    </div>
  );
}

const EXTRACT_TYPES = [['jsonpath', 'JSON'], ['header', 'Header'], ['regex', 'Regex'], ['boundary', 'Batas']];
const RULE_HINT = { jsonpath: '$.data.id', header: 'X-Session-Id', regex: 'name="csrf" value="(.*?)"', boundary: 'name="csrf" value="' };
const showValue = (v) => { const s = typeof v === 'string' ? v : JSON.stringify(v); return s.length > 80 ? `${s.slice(0, 80)}…` : s; };

function Extracts({ node, src, apply, call }) {
  const extract = item(node, 'extract');
  if (extract && !extract.array) {
    return <Field multiline label="Extract (kode)" value={readExpression(src, extract.value)} commit={(v) => apply(setProp(src, node.object, 'extract', v.trim() ? writeExpression(src, extract.value.start, v) : null))} />;
  }
  const items = extract?.array.items || [];
  const rows = items.map(readExtract);
  const add = () => apply(addExtract(src, node.object, { name: nameFor('nilai', rows.map((r) => r?.name)), type: 'jsonpath', rule: RULE_HINT.jsonpath }));
  const remove = (i) => apply(items.length === 1 ? setProp(src, node.object, 'extract', null) : removeItem(src, extract.array, i));
  return (
    <div className="grid gap-2">
      {rows.length > 0 && (
        <div aria-hidden="true" className="grid grid-cols-[minmax(0,5fr)_80px_minmax(0,6fr)_28px] gap-2 text-[12.5px] text-muted"><span>Variabel</span><span>Sumber</span><span>Ambil dari</span></div>
      )}
      {rows.map((row, i) => {
        const edit = (patch) => apply(replace(src, items[i], writeExtract({ ...row, ...patch })));
        const value = row && call ? tryExtract(row, call) : undefined;
        return (
          <div key={i} className="grid grid-cols-[minmax(0,5fr)_80px_minmax(0,6fr)_28px] gap-x-2 gap-y-1 items-start border-b border-border-soft pb-2">
            {row ? (
              <>
                <Field bare label={`Nama variabel ${i + 1}`} value={row.name} commit={(v) => edit({ name: v.trim() })} />
                <select aria-label={`Sumber extract ${i + 1}`} className={cx(SELECT, '!px-1.5')} value={row.type} title={row.type === 'boundary' ? 'Teks di antara dua batas, seperti LB dan RB' : undefined} onChange={(e) => edit({ type: e.target.value, rule: RULE_HINT[e.target.value], right: '"' })}>
                  {EXTRACT_TYPES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                </select>
                {row.type === 'boundary' ? (
                  <div className="grid gap-1.5 min-w-0">
                    <Field label="Sesudah teks" title="Teks tepat sebelum nilainya (LB). Spasi ikut dihitung." value={row.rule} commit={(v) => edit({ rule: v })} />
                    <Field label="Sampai teks" title="Teks tepat sesudah nilainya (RB). Spasi ikut dihitung." value={row.right} commit={(v) => edit({ right: v })} />
                  </div>
                ) : <Field bare label={`Aturan extract ${i + 1}`} value={row.rule} placeholder={RULE_HINT[row.type]} commit={(v) => edit({ rule: v.trim() })} />}
              </>
            ) : <div className="col-span-3"><Field bare label={`Extract ${i + 1} (kode)`} value={items[i].source} commit={(v) => apply(replace(src, items[i], writeExpression(src, items[i].start, v)))} /></div>}
            <Remove label={`Hapus extract ${row?.name || i + 1}`} onClick={() => remove(i)} />
            {row && (
              <div className="col-span-4 flex items-center gap-3 text-[12.5px] text-muted min-w-0">
                <span className="flex-1 truncate">{call && (value === undefined ? <span className="text-bad">Tidak ketemu di uji terakhir</span> : <>Saat uji: <span className="font-mono text-good">{showValue(value)}</span></>)}</span>
                <label className={cx(CHECKBOX, 'text-muted shrink-0')} title={`Ambil semua yang cocok: session.${row.name}_1, session.${row.name}_2, …`}>
                  <input type="checkbox" className="m-0 accent-accent" checked={row.all} onChange={(e) => edit({ all: e.target.checked })} />Ambil semua
                </label>
              </div>
            )}
          </div>
        );
      })}
      <Hint>{rows.some(Boolean)
        ? <>Pakai di request berikutnya: <code className="font-mono text-head">{`\${session.${rows.find(Boolean).name}}`}</code></>
        : 'Simpan nilai dari respons untuk request berikutnya, misalnya token atau id. Setelah diuji, cukup klik nilainya di panel bawah.'}</Hint>
      <Add onClick={add}>Tambah extract</Add>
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
        <Field label="Jeda (detik)" value={from} commit={(v) => write(v, to || '')} />
        <Field label="Sampai (opsional, acak)" value={to || ''} commit={(v) => write(from, v)} />
      </div>
      <Hint>Waktu user membaca atau mengetik. Tidak dihitung sebagai waktu respons.</Hint>
    </>
  );
}

const REACH = [
  ['addAutoHeader', 'Semua request sesudahnya (addAutoHeader)', 'Dikirim di semua request sesudah langkah ini, sampai iterasi selesai atau dihentikan. Cocok untuk Authorization.'],
  ['addHeader', 'Satu request berikutnya (addHeader)', 'Dikirim di satu request berikutnya saja, lalu terhapus sendiri. Bila namanya sama dengan header otomatis, nilai ini yang dipakai di request itu.'],
  ['deleteAutoHeader', 'Hentikan header otomatis ini (deleteAutoHeader)', 'Header dengan nama ini tidak dikirim lagi sesudah langkah ini.'],
  ['clearAutoHeaders', 'Hentikan semua header otomatis (clearAutoHeaders)', 'Semua header otomatis berhenti dikirim sesudah langkah ini. Di akhir iterasi ini terjadi sendiri.'],
];

function HeaderPanel({ node, src, apply }) {
  const [name, value] = node.args;
  const change = (fn) => apply(ensureImport(replace(src, node.call, `${fn}(${[name?.source ?? "'Authorization'", value?.source ?? '`Bearer ${session.token}`'].slice(0, HEADER_FNS[fn]).join(', ')})`), [fn]));
  const reach = (
    <div className="grid gap-1.5">
      <label className={LABEL}>Berlaku untuk
      <select className={SELECT} value={node.fn} onChange={(e) => change(e.target.value)}>{REACH.map(([fn, text]) => <option key={fn} value={fn}>{text}</option>)}</select></label>
      <Hint>{REACH.find(([fn]) => fn === node.fn)[2]}</Hint>
    </div>
  );
  return (
    <>
      {reach}
      {name && <Field label="Nama header" value={readText(name.source)} commit={(v) => apply(replace(src, name, writeText(required(v))))} />}
      {value && <Field values="text" label="Nilai" value={readText(value.source)} placeholder="Bearer ${session.token}" commit={(v) => apply(replace(src, value, writeText(v)))} />}
    </>
  );
}

/* Cara memilih baris CSV untuk seluruh dataset BP ini. */
function DataRule({ node, src, apply }) {
  const { rule, custom } = readRule(node.object);
  if (custom) return <Hint>Aturan barisnya (dataRule) ditulis dengan kode. Ubah di tampilan Kode.</Hint>;
  return (
    <>
      <RuleFields rule={rule} onChange={(r) => apply(writeRule(src, node.object, r))} />
      {rule.update === 'iteration' && node.children.some((c) => c.kind === 'init' && /\bdata\s*\./.test(src.slice(c.start, c.end))) && <Notice tone="warn">Bagian sekali per VU membaca data, jadi login-nya tetap memakai baris pertama VU itu walau barisnya berganti tiap iterasi.</Notice>}
    </>
  );
}

function BpPanel({ node, src, apply, bp }) {
  const csv = node.object.items.some((it) => it.key === 'dataset');
  const params = allParams(src).map((p) => p.name), columns = dataNames(src).filter((c) => !params.includes(c));
  return (
    <>
      <Field label="Nama BP" value={bp.name} commit={bp.rename} readOnly={!bp.rename} hint={bp.rename ? 'Jadi nama file dan function. Contoh: BP001_LoginInquiry' : 'Untuk memakai nama lain, salin ke script baru.'} />
      <label className={cx(CHECKBOX, '!items-start')}>
        <input type="checkbox" className="m-0 mt-0.5 w-4 h-4 accent-accent" checked={csv} onChange={(e) => apply(setCsv(src, node, e.target.checked, `${bp.name}_data.csv`))} />
        <span><span className="block font-medium text-head">Pakai data CSV</span><span className="block text-[12.5px] text-muted">Dibaca lewat data.namaKolom</span></span>
      </label>
      {csv && <DataRule node={node} src={src} apply={apply} />}
      {csv && (
        <Hint>
          {columns.length > 0 && <>Kolom yang dibaca: <span className="font-mono text-head">{columns.join(', ')}</span>. </>}
          <button type="button" className={LINK} onClick={bp.openData}>Buka data CSV</button>
        </Hint>
      )}
      {!csv && columns.length > 0 && <Notice>Script membaca {columns.map((c) => `data.${c}`).join(', ')}, tapi belum ada parameter dengan nama itu. Tambahkan di tab Parameter, atau centang data CSV di atas.</Notice>}
      <Hint>{params.length > 0 ? <>Parameter: <span className="font-mono text-head">{params.join(', ')}</span>. </> : 'Butuh tanggal, nomor acak, atau nilai lain yang berganti? '}<button type="button" className={LINK} onClick={bp.openParams}>{params.length > 0 ? 'Atur parameter' : 'Tambah parameter'}</button></Hint>
      {!node.children.some((c) => c.kind === 'init') && (
        <div className="grid gap-1.5 border-t border-border-soft pt-3">
          <Hint>Ada login yang cukup sekali per VU? Pisahkan dari langkah yang diulang.</Hint>
          <Add onClick={() => apply(addInit(src, node))}>Bagian sekali per VU</Add>
        </div>
      )}
    </>
  );
}
