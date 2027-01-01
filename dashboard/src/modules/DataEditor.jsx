import React from 'react';
import { parsePasted, parseTable, tableProblem, tableText } from '../../shared/csv.js';
import { loadPlan } from '../../shared/scenario.js';
import { getJson, postJson } from '../lib/api.js';
import { fmtMinutes, fmtN } from '../lib/format.js';
import { coverage, describeRule } from '../lib/dataRule.js';
import { csvUses } from '../lib/params.js';
import { BTN, BTN_GHOST, BTN_OUTLINE, CHECKBOX, cx, LINK, TEXTAREA } from '../lib/ui.js';
import { useFileDoc, useSaveKey } from '../lib/useFileDoc.js';
import { CodeArea } from '../components/CodeEditor.jsx';
import { Icon } from '../components/Icon.jsx';
import { Empty, FormDialog, Link, Main, Messages, Notice, Panel, Segmented } from '../components/common.jsx';

const ROW = 30, SPARE = 12;
const DEFAULT = { next: 'unique', update: 'once', end: 'abort' };
const useOf = (code, file) => csvUses(code || '').find((u) => u.file === file) || { rule: DEFAULT, columns: [] };
const SECRET = /pass|pwd|pin$|^pin|secret|token|sandi|otp/i;

/* Data CSV satu BP sebagai tabel. Hanya baris yang terlihat yang digambar, jadi file
   puluhan ribu baris tetap ringan. */
export function DataEditor({ tabs, active, channel, bp, file, go, onDirty, onSaved }) {
  const folder = `${channel}/${bp}`, template = channel === '_template';
  const [view, setView] = React.useState('table');
  const [script, setScript] = React.useState({ code: '', used: false });
  const [usage, setUsage] = React.useState([]);          // [{ name, vus }] scenario yang memakai BP ini
  const [show, setShow] = React.useState(false);
  const [pasting, setPasting] = React.useState(false);
  const fileRef = React.useRef(null);

  const doc = useFileDoc({
    path: `workspace/scripts/${folder}/${file}`, active, backup: `${file}.bak`, onDirty, onSaved,
    load: async () => {
      const r = await getJson(`/api/scripts/data?${new URLSearchParams({ channel, bp, file })}`);
      setScript({ code: r.script || '', used: r.used });
      if (r.text !== null) return r.text;
      const { columns } = useOf(r.script, file);   // file belum ada: siapkan kolom yang dibaca script
      return tableText({ columns: columns.length ? columns : ['username'], rows: [] });
    },
    check: (text) => tableProblem(parseTable(text)),
    store: (text, how) => postJson('/api/scripts/data', { channel, bp, file, text, ...how }),
  });
  React.useEffect(() => {
    if (!active) return;
    getJson('/api/scenarios/detail').then(({ scenarios }) => setUsage(scenarios.flatMap((s) => {
      const i = s.bps.findIndex((b) => b.importPath?.includes(`/scripts/${folder}/`));
      if (i < 0) return [];
      const plan = loadPlan(s, 'loadtest');
      return [{ name: s.name, vus: plan.bps[i].vus, minutes: plan.minutes }];
    }).sort((a, b) => b.vus - a.vus))).catch(() => {});
  }, [active, folder]);

  // Tabel yang sedang diedit; teksnya disusun saat perlu (simpan / pindah tampilan), bukan tiap ketikan.
  const [table, setTable] = React.useState({ columns: [], rows: [] });
  const text = doc.text;
  const written = React.useRef(null);
  React.useEffect(() => { if (text !== null && text !== written.current) { written.current = text; setTable(parseTable(text)); } }, [text]);
  const timer = React.useRef(null);
  const pending = React.useRef(null);
  const flush = () => {
    clearTimeout(timer.current);
    if (!pending.current) return doc.text;
    const next = tableText(pending.current);
    pending.current = null; written.current = next;
    doc.change(next, { step: false });
    return next;
  };
  const edit = (next) => { setTable(next); pending.current = next; clearTimeout(timer.current); timer.current = setTimeout(flush, 400); };
  const { columns, rows } = table;
  const save = async () => { const next = flush(); return doc.save(next); };
  useSaveKey(active && !template, save);

  const setCell = (r, c, v) => edit({ ...table, rows: rows.map((row, i) => (i === r ? row.map((x, j) => (j === c ? v : x)) : row)) });
  const addRow = () => { edit({ ...table, rows: [...rows, columns.map(() => '')] }); requestAnimationFrame(() => { box.current.scrollTop = box.current.scrollHeight; }); };
  const addColumn = (name) => {
    let label = name || 'kolom';
    for (let i = 2; columns.includes(label); i++) label = `kolom${i}`;
    edit({ ...table, columns: [...columns, label], rows: rows.map((r) => [...r, '']) });
  };
  const dropColumn = (c) => {
    if (rows.some((r) => r[c]) && !window.confirm(`Hapus kolom ${columns[c]} beserta isinya?`)) return;
    edit({ ...table, columns: columns.filter((_, j) => j !== c), rows: rows.map((r) => r.filter((_, j) => j !== c)) });
  };
  // Tempel beberapa sel dari Excel mulai dari sel yang dipilih.
  const onPaste = (e, r, c) => {
    const block = parsePasted(e.clipboardData.getData('text'));
    if (block.length < 2 && (block[0]?.length || 0) < 2) return;
    if (!e.clipboardData.getData('text').includes('\t') && block.length < 2) return;
    e.preventDefault();
    const next = rows.map((row) => [...row]);
    block.forEach((line, i) => {
      if (!next[r + i]) next[r + i] = columns.map(() => '');
      line.forEach((v, j) => { if (c + j < columns.length) next[r + i][c + j] = v; });
    });
    edit({ ...table, rows: next });
  };
  const replaceAll = (list, head) => {
    if (!list.length) throw new Error('Tidak ada data yang terbaca.');
    const cols = head ? list[0] : columns.length ? columns : list[0].map((_, i) => `kolom${i + 1}`);
    const body = head ? list.slice(1) : list;
    const width = Math.max(cols.length, ...body.map((r) => r.length));
    const pad = (r, fill) => Array.from({ length: width }, (_, i) => r[i] ?? fill(i));
    return { ...table, columns: pad(cols, (i) => `kolom${i + 1}`), rows: body.map((r) => pad(r, () => '')) };
  };
  const paste = (form) => {
    const list = parsePasted(form.get('text')), head = form.get('head') === 'on', append = form.get('how') === 'append';
    const next = replaceAll(list, head);
    if (!append) edit(next);
    else {
      const order = head ? columns.map((c) => next.columns.indexOf(c)) : columns.map((_, i) => i);
      edit({ ...table, rows: [...rows, ...next.rows.map((r) => order.map((i) => r[i] ?? ''))] });
    }
    setPasting(false);
  };
  const openCsv = async (e) => {
    const f = e.target.files[0];
    e.target.value = '';
    if (f) { const next = parseTable(await f.text()); if (next.columns.length) edit(next); }
  };

  // ── Baris yang terlihat ────────────────────────────────────────────────────
  const box = React.useRef(null);
  const [range, setRange] = React.useState([0, 60]);
  const onScroll = () => { const el = box.current; const from = Math.max(0, Math.floor(el.scrollTop / ROW) - SPARE); setRange((r) => (Math.abs(r[0] - from) < SPARE / 2 && from !== 0 ? r : [from, from + Math.ceil(el.clientHeight / ROW) + SPARE * 2])); };
  React.useEffect(() => { if (active && box.current) onScroll(); }, [active, view]);
  const from = Math.min(range[0], Math.max(0, rows.length - 1)), to = Math.min(rows.length, range[1]);

  const { rule, columns: used } = React.useMemo(() => useOf(script.code, file), [script.code, file]);
  const missing = used.filter((c) => !columns.includes(c));
  const top = usage[0], fit = top && top.vus > 0 ? coverage(rule, { rows: rows.length, vus: top.vus, minutes: top.minutes }) : null;
  const secret = columns.some((c) => SECRET.test(c));
  if (doc.missing) return <Main tabs={tabs}><Empty title={`${file} tidak bisa dibuka`}>{doc.missing}</Empty></Main>;
  return (
    <Main tabs={tabs} className="grid grid-rows-[auto_minmax(0,1fr)] gap-px" actions={(
      <>
        <Segmented label="Tampilan" value={view} options={[['table', 'Tabel'], ['text', 'Teks CSV']]} onChange={(v) => { flush(); setView(v); }} />
        {!template && <button type="button" className={BTN_OUTLINE} onClick={() => fileRef.current.click()}><Icon name="file" />Buka CSV</button>}
        <input ref={fileRef} type="file" accept=".csv,.dat,.txt" hidden aria-label="File CSV" onChange={openCsv} />
        {!template && <button type="button" className={BTN_OUTLINE} onClick={() => setPasting(true)}><Icon name="copy" />Tempel dari Excel</button>}
        <button type="button" className={BTN} onClick={save} disabled={template || doc.saving || (!doc.dirty && !pending.current)} title="Ctrl+S"><Icon name="save" />{doc.saving ? 'Menyimpan…' : 'Simpan'}</button>
      </>
    )}>
      <Messages>
        {doc.message && <Notice tone={doc.message.tone} onClose={() => doc.setMessage(null)}>{doc.message.text}</Notice>}
        {template && <Notice tone="good">Contoh bawaan framework, hanya untuk dibaca.</Notice>}
      </Messages>
      {view === 'text' ? <CodeArea plain label="Teks CSV" value={text ?? ''} readOnly={template} onChange={(v) => doc.change(v, { step: false })} /> : (
        <div className="grid grid-cols-[minmax(0,1fr)_340px] gap-px min-h-0">
          <Panel title={`${fmtN(rows.length)} baris`} bodyClass="overflow-hidden" actions={!template && (
            <span className="flex">
              <button type="button" className={BTN_GHOST} onClick={addRow}><Icon name="plus" size={14} />Baris</button>
              <button type="button" className={BTN_GHOST} onClick={() => addColumn()}><Icon name="plus" size={14} />Kolom</button>
              {secret && <button type="button" className={BTN_GHOST} aria-pressed={show} onClick={() => setShow((x) => !x)}><Icon name="eye" size={14} />{show ? 'Sembunyikan' : 'Tampilkan'} password</button>}
            </span>
          )}>
            <div ref={box} onScroll={onScroll} className="h-full overflow-auto scroll-thin">
              <table className="border-separate border-spacing-0 min-w-full">
                <thead><tr>
                  <th scope="col" className="sticky top-0 z-10 w-[64px] bg-surface px-3.5 text-right font-medium text-[12.5px] text-muted border-b border-border">{rule.next === 'unique' && rule.update === 'once' ? 'VU' : 'Baris'}</th>
                  {columns.map((c, j) => (
                    <th key={j} scope="col" className="sticky top-0 z-10 p-0 bg-surface border-b border-l border-border min-w-[150px]">
                      <span className="flex items-center">
                        <input aria-label={`Nama kolom ${j + 1}`} disabled={template} value={c} onChange={(e) => edit({ ...table, columns: columns.map((x, k) => (k === j ? e.target.value : x)) })}
                          className={cx('w-full h-[30px] px-3 border-0 bg-transparent font-mono text-[13px] font-semibold focus:outline-none focus:shadow-[inset_0_0_0_2px_var(--accent)]', used.length && !used.includes(c) ? 'text-muted' : 'text-head')} title={used.length && !used.includes(c) ? 'Tidak dipakai di script' : undefined} />
                        {!template && <button type="button" aria-label={`Hapus kolom ${c}`} title="Hapus kolom" onClick={() => dropColumn(j)} className="grid place-items-center w-6 h-6 mr-1 shrink-0 rounded border-0 bg-transparent text-muted hover:text-bad"><Icon name="x" size={12} /></button>}
                      </span>
                    </th>
                  ))}
                  <th className="sticky top-0 z-10 w-9 bg-surface border-b border-border"><span className="sr-only">Hapus</span></th>
                </tr></thead>
                <tbody>
                  {from > 0 && <tr style={{ height: from * ROW }}><td colSpan={columns.length + 2} /></tr>}
                  {rows.slice(from, to).map((row, i) => {
                    const r = from + i;
                    return (
                      <tr key={r} style={{ height: ROW }}>
                        <th scope="row" className="px-3.5 text-right font-normal tabular-nums text-muted bg-surface-2 border-b border-border-soft">{r + 1}</th>
                        {row.map((v, c) => (
                          <td key={c} className="p-0 border-b border-l border-border-soft">
                            <input aria-label={`${columns[c]} baris ${r + 1}`} disabled={template} value={v} autoComplete="off" spellCheck={false} onChange={(e) => setCell(r, c, e.target.value)} onPaste={(e) => onPaste(e, r, c)}
                              className={cx('w-full h-[29px] px-3 border-0 bg-transparent font-mono text-[13px] text-head focus:outline-none focus:shadow-[inset_0_0_0_2px_var(--accent)]', !show && SECRET.test(columns[c]) && '[-webkit-text-security:disc]')} />
                          </td>
                        ))}
                        <td className="p-0 text-center border-b border-border-soft">{!template && <button type="button" aria-label={`Hapus baris ${r + 1}`} onClick={() => edit({ ...table, rows: rows.filter((_, k) => k !== r) })} className="p-1 border-0 bg-transparent text-muted hover:text-bad align-middle"><Icon name="trash" size={14} /></button>}</td>
                      </tr>
                    );
                  })}
                  {to < rows.length && <tr style={{ height: (rows.length - to) * ROW }}><td colSpan={columns.length + 2} /></tr>}
                </tbody>
              </table>
              {rows.length === 0 && <p className="m-0 p-3.5 text-muted">Belum ada baris. Klik + Baris, tempel dari Excel, atau buka file CSV.</p>}
            </div>
          </Panel>
          <div className="grid grid-rows-[auto_minmax(0,1fr)] gap-px min-h-0">
            <Panel title={rule.update === 'once' && rule.next === 'unique' ? 'Cukup untuk berapa VU?' : 'Pembagian baris'} bodyClass="p-3.5 grid gap-2">
              <div className="flex flex-wrap items-baseline gap-x-2"><strong className="text-[24px] leading-tight font-semibold text-head tabular-nums">{fmtN(rows.length)} baris</strong>
                {fit && <span className={cx('font-semibold', fit.ok ? 'text-good' : fit.ok === false ? 'text-bad' : 'text-warn')}>{fit.label}</span>}
              </div>
              {fit && fit.need > 1 && rule.next === 'unique' && <div className="h-2 rounded-sm bg-plan overflow-hidden"><div className="h-full bg-done" style={{ width: `${Math.min(100, (rows.length / fit.need) * 100)}%` }} /></div>}
              <p className="m-0 text-muted">{describeRule(rule)} {top
                ? <><Link to={`scenario/${top.name}`} go={go} className="text-accent no-underline hover:underline">{top.name}</Link> menjalankan {bp} dengan {fmtN(top.vus)} VU.{fit?.note && ` Test ini ${fmtMinutes(top.minutes)}. ${fit.note}`}</>
                : 'Belum ada scenario yang memakai BP ini.'}</p>
            </Panel>
            <Panel title="Dipakai di script" actions={used.length > 0 && (missing.length ? <span className="text-bad font-medium">{missing.length} kolom belum ada</span> : <span className="text-good font-medium">semua kolom ada</span>)}>
              {used.map((c) => (
                <div key={c} className="flex items-center gap-2 min-h-[38px] px-3.5 border-b border-border-soft">
                  <span className="font-mono text-[13px] text-head flex-1 truncate">{c}</span>
                  {columns.includes(c) ? <span className="flex text-good"><Icon name="check" /></span> : <button type="button" className={cx(LINK, 'font-medium')} onClick={() => addColumn(c)}>Tambah kolom</button>}
                </div>
              ))}
              <p className="m-0 p-3.5 text-muted">
                {!script.used && script.code && 'Script BP ini belum memakai file ini. '}
                {used.length === 0 && 'Belum ada kolom yang dibaca script. '}
                Atur pemakaian data di <Link to={`script/${folder}`} go={go} className="text-accent no-underline hover:underline">{bp}.js</Link>.
              </p>
            </Panel>
          </div>
        </div>
      )}
      {pasting && (
        <FormDialog title="Tempel dari Excel" submit="Masukkan" width={560} onClose={() => setPasting(false)} onSubmit={paste}>
          <textarea name="text" autoFocus aria-label="Data yang ditempel" rows={10} spellCheck={false} className={TEXTAREA} placeholder={'Salin sel di Excel, lalu tekan Ctrl+V di sini'} />
          <label className={CHECKBOX}><input type="checkbox" name="head" defaultChecked className="m-0 w-4 h-4 accent-accent" />Baris pertama berisi nama kolom</label>
          <div role="radiogroup" aria-label="Cara memasukkan" className="flex gap-5">
            <label className={CHECKBOX}><input type="radio" name="how" value="replace" defaultChecked className="m-0 w-4 h-4 accent-accent" />Ganti semua isi</label>
            <label className={CHECKBOX}><input type="radio" name="how" value="append" className="m-0 w-4 h-4 accent-accent" />Tambah di bawah</label>
          </div>
        </FormDialog>
      )}
    </Main>
  );
}
