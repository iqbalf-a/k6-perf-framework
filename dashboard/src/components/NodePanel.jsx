import React from 'react';
import {
  addExtract, addHeaderRow, addInit, dataColumns, ensureImport, readExpect, readExpression, readExtract, readText, removeItem, renameProp,
  replace, setCsv, setProp, statusText, walk, writeExpect, writeExpression, writeExtract, writeStatus, writeText,
} from '../lib/scriptTree.js';
import { hasBody, quote } from '../lib/scriptTemplate.js';
import { BTN_ACCENT, BTN_OUTLINE, CHECKBOX, cx, EYEBROW, LABEL, METHOD_COLOR, SELECT } from '../lib/ui.js';
import { Field } from './Field.jsx';
import { methodOf } from './ScriptTree.jsx';
import { Notice } from './common.jsx';

const METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS'];
const KNOWN = new Set(['name', 'url', 'method', 'headers', 'body', 'expectedStatus', 'expectBody', 'extract']);
const TH = cx(EYEBROW, 'text-left pb-1.5 pr-2');
const TD = 'align-top pb-1.5 pr-2';
const item = (node, key) => node.object.items.find((it) => it.key === key);

/* Isian untuk item yang dipilih di tree. apply(kode) menulis kode baru (melempar
   Error bila tidak valid). bp = { name, rename } dari editor. */
export function NodePanel({ node, src, apply, bp, onSelect }) {
  const props = { node, src, apply, bp, onSelect };
  switch (node.kind) {
    case 'bp':          return <BpPanel {...props} />;
    case 'api':         return <ApiPanel {...props} />;
    case 'transaction': return <><Field label="Nama transaksi" value={readText(node.name.source)} commit={(v) => apply(replace(src, node.name, writeText(required(v))))} /><Children {...props} /></>;
    case 'delay':       return <DelayPanel {...props} />;
    case 'header':      return <HeaderPanel {...props} />;
    case 'code':        return (
      <Field multiline rows={6} label="Kode JavaScript" value={readExpression(src, { ...node, source: src.slice(node.start, node.end) })}
        commit={(v) => apply(replace(src, node, v.trim().replace(/\n(?=.)/g, `\n${indentOf(src, node.start)}`)))} />
    );
    case 'block':       return <><Field label={node.keyword === 'if' ? 'Dijalankan bila' : 'Diulang selama'} value={node.condition.source} commit={(v) => apply(replace(src, node.condition, required(v)))} /><Children {...props} /></>;
    case 'batch':       return <><p className="m-0 text-[12.5px] text-muted">Semua API di dalamnya dikirim bersamaan.</p><Children {...props} /></>;
    default:            return <Children {...props} />;
  }
}

const required = (v) => { if (!v.trim()) throw new Error('Tidak boleh kosong.'); return v.trim(); };
const indentOf = (src, at) => /^[ \t]*/.exec(src.slice(src.lastIndexOf('\n', at - 1) + 1))[0];

function MethodSelect({ node, src, apply, bare }) {
  const value = methodOf(node);
  const select = (
    <select aria-label="Method" className={cx(SELECT, 'font-mono font-semibold', METHOD_COLOR[value])} value={value} onChange={(e) => apply(setProp(src, node.object, 'method', quote(e.target.value)))}>
      {!METHODS.includes(value) && <option>{value}</option>}
      {METHODS.map((m) => <option key={m} className="text-text">{m}</option>)}
    </select>
  );
  return bare ? select : <label className={LABEL}>Method{select}</label>;
}
const UrlField = ({ node, src, apply, bare }) => (
  <Field label="URL" bare={bare} value={readText(item(node, 'url')?.value.source ?? "''")} placeholder="/api/orders/${session.orderId}"
    hint={bare ? null : 'Diawali / = memakai BASE_URL channel. Nilai dinamis: ${session.nama} atau ${data.kolom}.'}
    commit={(v) => apply(setProp(src, node.object, 'url', writeText(required(v))))} />
);
const StatusField = ({ node, src, apply, bare }) => (
  <Field label="Status sukses" bare={bare} value={item(node, 'expectedStatus') ? statusText(item(node, 'expectedStatus').value.source) : ''} placeholder="200"
    commit={(v) => apply(setProp(src, node.object, 'expectedStatus', v.trim() ? writeStatus(v) : null))} />
);

function ApiPanel({ node, src, apply }) {
  const { object } = node;
  const optional = (key, write) => (v) => apply(setProp(src, object, key, v.trim() ? write(v.trim()) : null));
  const method = methodOf(node);
  const name = item(node, 'name'), body = item(node, 'body'), expect = item(node, 'expectBody');
  const others = object.items.filter((it) => !KNOWN.has(it.key));
  return (
    <>
      <div className="grid grid-cols-[116px_minmax(0,1fr)_110px] gap-3 max-[1100px]:grid-cols-[116px_minmax(0,1fr)]">
        <MethodSelect {...{ node, src, apply }} /><UrlField {...{ node, src, apply }} /><StatusField {...{ node, src, apply }} />
      </div>
      <Field label="Nama di laporan (opsional)" value={name ? readText(name.value.source) : ''} placeholder="Kosong = path dari URL" commit={optional('name', writeText)} />
      <Headers {...{ node, src, apply }} />
      {(hasBody(method) || body) && (
        <Field multiline rows={5} label="Body" value={body ? readExpression(src, body.value) : ''} placeholder={"{ id: session.orderId, qty: 2 }"}
          hint="Object atau JSON dikirim sebagai JSON. Teks biasa ditulis di antara tanda kutip."
          commit={(v) => apply(setProp(src, object, 'body', v.trim() ? writeExpression(src, (body?.value ?? object.items[0] ?? node).start, v) : null))} />
      )}
      <Extracts {...{ node, src, apply }} />
      <Field label="Response harus memuat (opsional)" value={expect ? readExpect(expect.value.source) : ''} placeholder={'"status":"00"'}
        hint="Teks, /pola regex/, atau function: (json) => json.status === '00'" commit={optional('expectBody', writeExpect)} />
      {others.map((it) => (
        <div key={it.start} className="grid grid-cols-[minmax(0,1fr)_auto] gap-2 items-end">
          {it.value && !it.shorthand
            ? <Field label={`Opsi ${it.key}`} value={it.value.source} commit={(v) => apply(replace(src, it.value, writeExpression(src, it.value.start, v)))} />
            : <code className="font-mono text-[12px] text-muted truncate">{it.source}</code>}
          <Remove label={`Hapus opsi ${it.key || it.source}`} onClick={() => apply(removeItem(src, object, object.items.indexOf(it)))} />
        </div>
      ))}
    </>
  );
}

const Remove = ({ label, onClick }) => (
  <button type="button" aria-label={label} title={label} onClick={onClick}
    className="grid place-items-center w-[30px] h-[35px] bg-transparent border-0 rounded-lg text-[15px] text-muted cursor-pointer hover:text-bad hover:bg-bad/10">×</button>
);
const Group = ({ title, action, children }) => (
  <section className="grid grid-cols-[minmax(0,1fr)] gap-2">
    <div className="flex items-center justify-between gap-3"><h3 className={cx(EYEBROW, 'm-0')}>{title}</h3>{action}</div>
    {children}
  </section>
);

function Headers({ node, src, apply }) {
  const headers = item(node, 'headers');
  if (headers && !headers.object) {
    return <Field label="Headers (kode)" value={headers.value.source} commit={(v) => apply(setProp(src, node.object, 'headers', v.trim() ? writeExpression(src, headers.value.start, v) : null))} />;
  }
  const rows = headers?.object.items || [];
  const add = () => {
    let name = 'X-Header';
    for (let i = 2; rows.some((r) => r.key === name); i++) name = `X-Header-${i}`;
    apply(addHeaderRow(src, node.object, name, 'nilai'));
  };
  const remove = (i) => apply(rows.length === 1 ? setProp(src, node.object, 'headers', null) : removeItem(src, headers.object, i));
  return (
    <Group title="Headers" action={<button type="button" className={BTN_OUTLINE} onClick={add}>+ Header</button>}>
      {rows.map((it, i) => (
        <div key={i} className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)_auto] gap-2">
          {it.key && !it.shorthand ? (
            <>
              <Field bare label={`Nama header ${i + 1}`} value={it.key} commit={(v) => apply(renameProp(src, it, v))} />
              <Field bare label={`Nilai header ${i + 1}`} value={readText(it.value.source)} commit={(v) => apply(replace(src, it.value, writeText(v)))} />
            </>
          ) : <code className="col-span-2 self-center font-mono text-[12px] text-muted truncate">{it.source}</code>}
          <Remove label={`Hapus header ${it.key || it.source}`} onClick={() => remove(i)} />
        </div>
      ))}
    </Group>
  );
}

const EXTRACT_TYPES = [['jsonpath', 'JSON'], ['header', 'Header'], ['regex', 'Regex']];
const RULE_HINT = { jsonpath: '$.data.id', header: 'X-Session-Id', regex: 'name="csrf" value="(.*?)"' };

function Extracts({ node, src, apply }) {
  const extract = item(node, 'extract');
  if (extract && !extract.array) {
    return <Field multiline label="Extract (kode)" value={readExpression(src, extract.value)} commit={(v) => apply(setProp(src, node.object, 'extract', v.trim() ? writeExpression(src, extract.value.start, v) : null))} />;
  }
  const items = extract?.array.items || [];
  const rows = items.map(readExtract);
  const add = () => {
    let name = 'nilai';
    for (let i = 2; rows.some((r) => r?.name === name); i++) name = `nilai${i}`;
    apply(addExtract(src, node.object, { name, type: 'jsonpath', rule: RULE_HINT.jsonpath }));
  };
  const remove = (i) => apply(items.length === 1 ? setProp(src, node.object, 'extract', null) : removeItem(src, extract.array, i));
  return (
    <Group title="Ambil dari response" action={<button type="button" className={BTN_OUTLINE} onClick={add}>+ Extract</button>}>
      {rows.map((row, i) => {
        const edit = (patch) => apply(replace(src, items[i], writeExtract({ ...row, ...patch })));
        return (
          <div key={i} className="grid grid-cols-[minmax(0,2fr)_96px_minmax(0,3fr)_auto_auto] gap-2 items-start">
            {row ? (
              <>
                <Field bare label={`Nama session ${i + 1}`} value={row.name} commit={(v) => edit({ name: v.trim() })} />
                <select aria-label={`Sumber extract ${i + 1}`} className={SELECT} value={row.type} onChange={(e) => edit({ type: e.target.value, rule: RULE_HINT[e.target.value] })}>
                  {EXTRACT_TYPES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                </select>
                <Field bare label={`Aturan extract ${i + 1}`} value={row.rule} placeholder={RULE_HINT[row.type]} commit={(v) => edit({ rule: v.trim() })} />
                <label className={cx(CHECKBOX, 'h-[35px]')} title={`Ambil semua yang cocok: session.${row.name}_1, session.${row.name}_2, …`}>
                  <input type="checkbox" className="m-0 accent-accent" checked={row.all} onChange={(e) => edit({ all: e.target.checked })} />Semua
                </label>
              </>
            ) : <div className="col-span-4"><Field bare label={`Extract ${i + 1} (kode)`} value={items[i].source} commit={(v) => apply(replace(src, items[i], writeExpression(src, items[i].start, v)))} /></div>}
            <Remove label={`Hapus extract ${row?.name || i + 1}`} onClick={() => remove(i)} />
          </div>
        );
      })}
      {rows.some(Boolean) && <span className="text-[11.5px] text-faint">Dipakai di API berikutnya sebagai <code className="font-mono">{`\${session.${rows.find(Boolean).name}}`}</code></span>}
    </Group>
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
    <div className="grid grid-cols-2 gap-3 max-w-[420px]">
      <Field label="Jeda (detik)" value={from} commit={(v) => write(v, to || '')} />
      <Field label="Sampai (opsional, acak)" value={to || ''} commit={(v) => write(from, v)} />
    </div>
  );
}

function HeaderPanel({ node, src, apply }) {
  const [name, value] = node.args;
  return (
    <>
      <p className="m-0 text-[12.5px] text-muted">Dikirim di semua API sesudah baris ini.</p>
      <div className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] gap-3">
        <Field label="Nama header" value={readText(name.source)} commit={(v) => apply(replace(src, name, writeText(required(v))))} />
        <Field label="Nilai" value={readText(value.source)} placeholder="Bearer ${session.token}" commit={(v) => apply(replace(src, value, writeText(v)))} />
      </div>
    </>
  );
}

function BpPanel({ node, src, apply, bp }) {
  const csv = node.object.items.some((it) => it.key === 'dataset');
  const columns = dataColumns(src);
  const count = { api: 0, transaction: 0 };
  walk(node.children, (n) => { if (n.kind in count) count[n.kind]++; });
  return (
    <>
      <Field label="Nama Business Process" value={bp.name} commit={bp.rename} hint="Jadi nama file dan function. Contoh: BP001_LoginInquiry" />
      <label className={CHECKBOX}>
        <input type="checkbox" className="m-0 accent-accent" checked={csv} onChange={(e) => apply(setCsv(src, node, e.target.checked, `${bp.name}_data.csv`))} />
        Pakai data CSV (nilai berbeda per VU, dibaca lewat data.namaKolom)
      </label>
      {!csv && columns.length > 0 && <Notice>Script membaca {columns.map((c) => `data.${c}`).join(', ')}, tapi data CSV tidak dipakai. Centang pilihan di atas, atau ganti nilainya.</Notice>}
      {csv && columns.length > 0 && <p className="m-0 text-[12.5px] text-muted">Kolom yang dibaca: <span className="font-mono">{columns.join(', ')}</span></p>}
      {!node.children.some((c) => c.kind === 'init') && (
        <div className="flex flex-wrap items-center gap-3">
          <button type="button" className={BTN_ACCENT} onClick={() => apply(addInit(src, node))}>+ Bagian sekali per VU</button>
          <span className="text-[12px] text-muted">Untuk login yang tidak perlu diulang tiap iterasi.</span>
        </div>
      )}
      <p className="m-0 text-[12.5px] text-muted">{count.transaction} transaksi, {count.api} API</p>
    </>
  );
}

/* Isi satu wadah sebagai tabel: tiap transaksi / API satu baris, bisa langsung diubah. */
function Children({ node, src, apply, onSelect }) {
  const apis = [], transactions = [];
  const collect = (list) => list.forEach((n) => {
    if (n.kind === 'api') apis.push(n);
    else if (n.kind === 'transaction') transactions.push(n);
    else if (n.children) collect(n.children);
  });
  collect(node.children);
  const open = (n, label) => <button type="button" className={cx(BTN_OUTLINE, 'h-[35px]')} aria-label={label} onClick={() => onSelect(n.path)}>Detail</button>;
  if (!apis.length && !transactions.length) return <p className="m-0 text-[12.5px] text-muted">Belum ada isinya. Tambahkan lewat tombol di atas tree.</p>;
  return (
    <>
      {transactions.length > 0 && (
        <table className="w-full border-collapse">
          <thead><tr><th className={TH}>Transaksi</th><th className={cx(TH, 'w-[60px]')}>API</th><th className="w-[1%]"><span className="sr-only">Aksi</span></th></tr></thead>
          <tbody>{transactions.map((t, i) => {
            let n = 0; walk(t.children, (c) => { if (c.kind === 'api') n++; });
            return (
              <tr key={t.path}>
                <td className={TD}><Field bare label={`Nama transaksi ${i + 1}`} value={readText(t.name.source)} commit={(v) => apply(replace(src, t.name, writeText(required(v))))} /></td>
                <td className={cx(TD, 'text-[12.5px] tabular-nums pt-2')}>{n}</td>
                <td className="align-top pb-1.5">{open(t, `Detail transaksi ${i + 1}`)}</td>
              </tr>
            );
          })}</tbody>
        </table>
      )}
      {apis.length > 0 && (
        <table className="w-full border-collapse">
          <thead><tr><th className={cx(TH, 'w-[116px]')}>Method</th><th className={TH}>URL</th><th className={cx(TH, 'w-[96px]')}>Status</th><th className="w-[1%]"><span className="sr-only">Aksi</span></th></tr></thead>
          <tbody>{apis.map((a, i) => (
            <tr key={a.path}>
              <td className={TD}><MethodSelect bare node={a} src={src} apply={apply} /></td>
              <td className={TD}><UrlField bare node={a} src={src} apply={apply} /></td>
              <td className={TD}><StatusField bare node={a} src={src} apply={apply} /></td>
              <td className="align-top pb-1.5">{open(a, `Detail API ${i + 1}`)}</td>
            </tr>
          ))}</tbody>
        </table>
      )}
    </>
  );
}
