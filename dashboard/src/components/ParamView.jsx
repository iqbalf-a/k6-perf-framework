import React from 'react';
import { readRule, writeRule } from '../lib/dataRule.js';
import { sampleOf, setParam, typeLabel, TYPES, writeParam } from '../lib/params.js';
import { BTN_OUTLINE, cx, LINK } from '../lib/ui.js';
import { Field } from './Field.jsx';
import { Icon } from './Icon.jsx';
import { Choice, ParamFields, ruleFromParam, Sample } from './ParamFields.jsx';
import { RuleFields } from './RuleFields.jsx';
import { CopyButton, Notice } from './common.jsx';

const Hint = ({ children }) => <p className="m-0 text-[12.5px] text-muted">{children}</p>;
const text = (v) => (typeof v === 'string' ? v : JSON.stringify(v));
const GROUPS = [
  ['declared', 'Dideklarasikan', 'Nilainya disiapkan sebelum iterasi dimulai. Dibaca lewat data.nama.', 'Belum ada. Klik Tambah parameter: tanggal, teks, CSV, angka acak, nomor VU, dan lainnya.'],
  ['session', 'Dari respons', 'Diisi saat script berjalan, dari respons request sebelumnya. Dibaca lewat session.nama.', 'Belum ada. Uji script, lalu klik nilai di panel Respons untuk menyimpannya.'],
  ['channel', 'Milik channel', 'Dari parameter.config.js, sama untuk semua BP. Dibaca lewat parameter.nama.', null],
];

/* Daftar nilai yang dipakai BP. rows: [{ id, group, name, type, text, value, count }] */
export function ParamTable({ rows, selected, onSelect }) {
  const ref = React.useRef(null);
  const order = GROUPS.flatMap(([g]) => rows.filter((r) => r.group === g));
  const onKeyDown = (e) => {
    const step = { ArrowDown: 1, ArrowUp: -1 }[e.key], next = step && order[order.findIndex((r) => r.id === selected) + step];
    if (!next) return;
    e.preventDefault();
    if (onSelect(next.id)) requestAnimationFrame(() => ref.current?.querySelector('[aria-selected="true"]')?.focus());
  };
  return (
    <table ref={ref} role="grid" aria-label="Parameter" onKeyDown={onKeyDown} className="grid-table">
      <thead><tr><th scope="col" className="l w-[24%]">Nama</th><th scope="col" className="l w-[17%]">Jenis</th><th scope="col" className="l">Isi</th><th scope="col" className="l w-[21%]">Nilai saat uji</th><th scope="col" className="w-[11%]">Dipakai</th></tr></thead>
      {GROUPS.map(([id, title, hint, empty]) => {
        const own = rows.filter((r) => r.group === id);
        if (!own.length && !empty) return null;
        return (
          <tbody key={id} aria-label={title}>
            <tr className="bg-surface-2"><th scope="rowgroup" colSpan={5} className="!whitespace-normal"><span className="font-semibold">{title}</span> <span className="ml-1 font-normal text-[12.5px] text-muted">{hint}</span></th></tr>
            {!own.length && <tr><td colSpan={5} className="l !whitespace-normal text-muted">{empty}</td></tr>}
            {own.map((r) => {
              const on = r.id === selected;
              return (
                <tr key={r.id} aria-selected={on} tabIndex={on ? 0 : -1} onClick={() => onSelect(r.id)} className={cx('cursor-pointer -outline-offset-2', on ? 'bg-accent-soft' : 'hover:bg-surface-2')}>
                  <th scope="row" className="max-w-0 truncate !font-normal font-mono text-[13px]" title={r.name}>{r.name}</th>
                  <td className="l max-w-0 truncate text-muted">{r.label}</td>
                  <td className="l max-w-0 truncate" title={r.text}>{r.text}</td>
                  <td className="l max-w-0 truncate font-mono text-[13px]" title={r.value === undefined ? undefined : text(r.value)}>{r.live ? <span className="font-sans text-muted">berganti terus</span> : r.value === undefined ? <span className="text-muted">-</span> : text(r.value)}</td>
                  <td className={cx(!r.count && 'text-muted')}>{r.count ? `${r.count}×` : r.auto ? 'otomatis' : 'belum'}</td>
                </tr>
              );
            })}
          </tbody>
        );
      })}
    </table>
  );
}

/* Langkah yang membaca nilai ini. uses: [{ path, label }] */
const UsedIn = ({ uses, auto, onOpen }) => (
  <div className="grid gap-1 border-t border-border-soft pt-3">
    <span className="text-[12.5px] text-muted">{uses.length ? 'Dipakai di' : auto ? 'Dipakai framework secara otomatis.' : 'Belum dipakai di script ini.'}</span>
    {uses.map((u) => <button key={u.path} type="button" className={cx(LINK, 'text-left truncate')} onClick={() => onOpen(u.path)}>{u.label}</button>)}
  </div>
);
const Code = ({ id }) => <div className="flex items-center gap-2 text-[12.5px] text-muted">Di isian: <code className="font-mono text-[13px] text-head">{`\${${id}}`}</code><CopyButton text={`\${${id}}`} /></div>;

/* Isian untuk parameter yang dipilih. */
export function ParamPanel({ row, root, src, apply, samples, tables, files, loadTable, onRename, onOpen, onOpenData, onOpenConfig, onCode }) {
  const [again, setAgain] = React.useState(0);
  const { def } = row;
  const sample = React.useMemo(() => { try { return sampleOf(def, samples); } catch { return undefined; } }, [def, samples, again]); // eslint-disable-line react-hooks/exhaustive-deps
  const write = (next) => { writeParam(next, 'file'); apply(setParam(src, root.path, row.name, next)); };

  if (row.group === 'channel') return (
    <>
      <Hint>Ditulis di parameter.config.js, dan berlaku untuk semua BP di channel ini.</Hint>
      <button type="button" className={cx(BTN_OUTLINE, 'w-max')} onClick={onOpenConfig}><Icon name="gear" />Ubah di pengaturan channel</button>
      <Code id={row.id} /><UsedIn uses={row.uses} auto={row.auto} onOpen={onOpen} />
    </>
  );
  if (row.group === 'session') return (
    <>
      {row.node ? (
        <>
          <dl className="m-0 grid grid-cols-[88px_minmax(0,1fr)] gap-y-1.5">
            <dt className="text-muted">Diambil dari</dt><dd className="m-0"><button type="button" className={cx(LINK, 'text-left break-all')} onClick={() => onOpen(row.node.path, 'extract')}>{row.from}</button></dd>
            {row.tx && <><dt className="text-muted">Transaksi</dt><dd className="m-0 text-head break-all">{row.tx}</dd></>}
            <dt className="text-muted">Jalan</dt><dd className="m-0 text-head">{row.init ? 'Sekali per VU' : 'Tiap iterasi'}</dd>
            <dt className="text-muted">Aturan</dt><dd className="m-0 font-mono text-[13px] text-head break-all">{row.rule}{row.type === 'boundary' && <> <span className="font-sans text-muted">sampai</span> {row.right}</>}</dd>
            {row.all && <><dt className="text-muted">Semua</dt><dd className="m-0 font-mono text-[13px] text-head">{row.name}_1, {row.name}_2, …</dd></>}
          </dl>
          <button type="button" className={cx(BTN_OUTLINE, 'w-max')} onClick={() => onOpen(row.node.path, 'extract')}><Icon name="gear" />Ubah aturan di request-nya</button>
        </>
      ) : <><Hint>Diisi langsung oleh kode di script, bukan oleh extract.</Hint><button type="button" className={cx(BTN_OUTLINE, 'w-max')} onClick={() => onCode(row.at)}><Icon name="code" />Buka di Kode</button></>}
      <Sample label="Nilai saat uji" value={row.value === undefined ? undefined : text(row.value)} />
      <Code id={row.id} /><UsedIn uses={row.uses} onOpen={onOpen} />
    </>
  );
  if (row.column) {
    const { rule, custom } = readRule(root.object);
    return (
      <>
        <dl className="m-0 grid grid-cols-[56px_minmax(0,1fr)] gap-y-1.5"><dt className="text-muted">File</dt><dd className="m-0"><button type="button" className={LINK} onClick={() => onOpenData(row.file)}>{row.file}</button></dd><dt className="text-muted">Kolom</dt><dd className="m-0 font-mono text-[13px] text-head">{row.name}</dd></dl>
        <Sample label="Baris pertama" value={samples[row.name]} />
        {row.missing && <Notice>Script membaca kolom ini, tapi {row.file} tidak memilikinya. Tambahkan kolomnya, atau buat parameter dengan nama yang sama.</Notice>}
        {custom ? <Hint>Aturan barisnya (dataRule) ditulis dengan kode. Ubah di tampilan Kode.</Hint> : <RuleFields rule={rule} onChange={(r) => apply(writeRule(src, root.object, r))} />}
        <Hint>Aturan ini berlaku untuk semua kolom {row.file}, supaya nilainya selalu dari baris yang sama.</Hint>
        <Code id={row.id} /><UsedIn uses={row.uses} onOpen={onOpen} />
      </>
    );
  }
  const columns = def?.type === 'csv' ? tables[def.file]?.columns || [] : [];
  const retype = (type) => {
    if (type !== 'csv') return write({ type, ...TYPES[type][2] });
    const file = files[0], column = tables[file]?.columns[0];
    return write({ type, ...TYPES.csv[2], file, column });
  };
  return (
    <>
      <Field label="Nama" value={row.name} commit={onRename} hint="Mengganti nama ikut mengganti semua pemakaiannya di script ini." />
      {!def ? <><Notice tone="warn">Parameter ini ditulis dengan kode, jadi isinya tidak bisa diubah lewat isian.</Notice><button type="button" className={cx(BTN_OUTLINE, 'w-max')} onClick={() => onCode(row.at)}><Icon name="code" />Buka di Kode</button></> : (
        <>
          <Choice label="Jenis" value={def.type} onChange={retype} options={Object.keys(TYPES).filter((t) => t !== 'csv' || def.type === 'csv' || tables[files[0]]?.columns.length).map((t) => [t, typeLabel(t)])} />
          <Sample label={def.type === 'csv' ? 'Baris pertama' : 'Contoh nilai'} value={sample} onAgain={def.type === 'csv' ? null : () => setAgain(again + 1)} />
          {def.type === 'csv' ? (
            <>
              <div className="grid grid-cols-2 gap-3">
                <Choice label="File" value={def.file} onChange={async (file) => { const t = await loadTable(file); write({ ...def, file, column: t.columns.includes(def.column) ? def.column : t.columns[0] }); }} options={[...new Set([def.file, ...files])].map((f) => [f, f])} />
                <Choice label="Kolom" value={def.column} onChange={(column) => write({ ...def, column })} options={[...new Set([def.column, ...columns])].map((c) => [c, columns.length && !columns.includes(c) ? `${c} (tidak ada)` : c])} />
              </div>
              <RuleFields rule={ruleFromParam(def)} onChange={(r) => write({ type: 'csv', file: def.file, column: def.column, ...r })} />
              <Hint>Aturan ini berlaku untuk semua parameter dari {def.file}. <button type="button" className={LINK} onClick={() => onOpenData(def.file)}>Buka data CSV</button></Hint>
            </>
          ) : <ParamFields def={def} onChange={write} />}
        </>
      )}
      <Code id={row.id} /><UsedIn uses={row.uses} onOpen={onOpen} />
    </>
  );
}
