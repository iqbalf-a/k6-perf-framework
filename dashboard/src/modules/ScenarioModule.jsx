import React from 'react';
import { cleanScenarioName, generateScenarioSource, loadPlan, parseScenarioSource } from '../../shared/scenario.js';
import { getJson, postJson } from '../lib/api.js';
import { fmtMinutes } from '../lib/format.js';
import { addBp, emptyForm, folderOf, formFromDetail, sum, switchMode, toScenario, validateScenario } from '../lib/scenarioForm.js';
import { moduleError } from '../lib/scriptTemplate.js';
import { createStore, useStore } from '../lib/store.js';
import { BTN, BTN_GHOST, BTN_ICON, BTN_OUTLINE, CODE_BLOCK, cx, INPUT } from '../lib/ui.js';
import { useFileDoc, useSaveKey } from '../lib/useFileDoc.js';
import { useScenarios, useTabs } from '../lib/useTabs.js';
import { CodeArea } from '../components/CodeEditor.jsx';
import { Icon } from '../components/Icon.jsx';
import { ScenarioItems, useRunning } from '../components/Lists.jsx';
import { useTrash } from '../components/Trash.jsx';
import { LoadChart, LoadSummary } from '../components/LoadChart.jsx';
import { CopyButton, Dock, Empty, FormDialog, Link, Main, Messages, Modal, Notice, Panel, Segmented, SideFilter, SideGroup, TextInput, UnitInput, Workspace } from '../components/common.jsx';

// Modul lain meminta scenario baru dengan newScenario.set({ at: Date.now() }).
export const newScenario = createStore({ at: 0 });

export function ScenarioModule({ active, path, go }) {
  const { list, error, reload } = useScenarios(active);
  const [creating, setCreating] = React.useState(null);   // { copy: kode, from } atau {}
  const [filter, setFilter] = React.useState('');
  const { tabs, current, patch, open, drop, bar } = useTabs({ module: 'scenario', path: path.join('/'), active, go, fallback: list?.[0]?.name });
  const trash = useTrash({ module: 'scenario', kinds: ['scenario'], active, tabs, drop, go, onChange: reload });
  const running = useRunning();
  const items = bar((t) => ({ icon: 'load', live: t.path === running }));
  const asked = useStore(newScenario).at, seen = React.useRef(0);
  React.useEffect(() => { if (active && asked > seen.current) { seen.current = asked; setCreating({}); } }, [asked, active]);

  const create = (form) => {
    const name = form.get('name').trim();
    if (!name || cleanScenarioName(name) !== name) throw new Error('Nama hanya boleh huruf, angka, titik, _ dan -.');
    if (list?.some((s) => s.name === name) || tabs.some((t) => t.path === name)) throw new Error(`${name} sudah ada.`);
    const code = creating.copy ?? generateScenarioSource(toScenario(emptyForm()));
    setCreating(null); open({ path: name, fresh: code });
  };
  const unsaved = tabs.filter((t) => t.fresh && !list?.some((s) => s.name === t.path)).map((t) => ({ name: t.path, bps: [], fresh: true }));
  const shown = [...unsaved, ...(list || [])].filter((s) => s.name.toLowerCase().includes(filter.trim().toLowerCase()));

  return (
    <Workspace label="Daftar scenario" side={(
      <>
        <SideGroup title="Scenario" add="Scenario baru" onAdd={() => setCreating({})} />
        {list?.length > 10 && <SideFilter label="Cari scenario" value={filter} onChange={setFilter} />}
        <div className="flex-1 min-h-0 overflow-auto scroll-thin pb-3">
          {error && <Notice className="mx-2">{error}</Notice>}
          <ScenarioItems list={shown} module="scenario" current={current?.path} go={go} dirty={(name) => tabs.some((t) => t.dirty && t.path === name)} onRemove={(name) => trash.ask({ kind: 'scenario', name })} />
        </div>
        {trash.footer}
      </>
    )}>
      {tabs.map((t) => (
        <div key={t.id} hidden={t !== current} className="h-full">
          <ScenarioEditor tabs={items} active={active && t === current} name={t.path} fresh={t.fresh} running={running === t.path} go={go}
            onSaved={reload} onDirty={(dirty) => patch(t.id, { dirty })} onCopy={(copy) => setCreating({ copy, from: t.path })} />
        </div>
      ))}
      {!current && list && (
        <Empty title="Buat scenario" actions={<button type="button" className={BTN} onClick={() => setCreating({})}><Icon name="plus" />Scenario baru</button>}>
          Scenario menentukan script mana yang dijalankan, oleh berapa VU, dan selama berapa lama.
        </Empty>
      )}
      {trash.dialog}
      {creating && (
        <FormDialog title={creating.from ? `Salin ${creating.from}` : 'Scenario baru'} submit="Buat" onClose={() => setCreating(null)} onSubmit={create}>
          <TextInput name="name" label="Nama scenario" autoFocus defaultValue={creating.from ? `${creating.from}_salinan` : ''} placeholder="scenario_nama_project" hint="Jadi nama file di workspace/scenarios." />
        </FormDialog>
      )}
    </Workspace>
  );
}

/* Isi scenario ditulis ke kode; form hanyalah cara lain untuk mengubah kode yang sama. */
function ScenarioEditor({ tabs, active, name, fresh, running, go, onSaved, onDirty, onCopy }) {
  const [view, setView] = React.useState('form');
  const [form, setForm] = React.useState(emptyForm);
  const [catalog, setCatalog] = React.useState([]);
  const [adding, setAdding] = React.useState(false);
  const [saved, setSaved] = React.useState(null);         // salinan lama yang dibuat saat menyimpan
  const url = `/api/scenarios/${encodeURIComponent(name)}`;
  const structured = (code) => { const d = parseScenarioSource(code); return d.generated ? toScenario(formFromDetail(d)) : null; };

  const doc = useFileDoc({
    path: `workspace/scenarios/${name}.js`, active, fresh: fresh ?? null, backup: `${name}.js.bak`, onDirty,
    load: () => getJson(`${url}/source`).then((r) => r.code),
    check: (code) => { const s = structured(code); return s ? validateScenario(s) : moduleError(code); },
    store: (code, how) => { const s = structured(code); return s ? postJson(url, { ...s, ...how }) : postJson(`${url}/source`, { code, ...how }); },
    onSaved: (r) => { setSaved(r.backup); onSaved(); },
  });
  const code = doc.text ?? '';
  const detail = React.useMemo(() => parseScenarioSource(code), [code]);
  const original = React.useMemo(() => (doc.disk === null ? null : parseScenarioSource(doc.disk)), [doc.disk]);

  // Kode berubah bukan dari form (dibuka, diurungkan, diketik): isi form mengikuti.
  const written = React.useRef(null);
  React.useEffect(() => { if (code !== written.current) { written.current = code; setForm(formFromDetail(detail)); } }, [code, detail]);
  const field = React.useRef('');
  const update = (key, next) => {
    setForm(next);
    written.current = generateScenarioSource(toScenario(next));
    doc.change(written.current, { step: field.current !== key || !key });   // mengetik di satu isian = satu langkah Urungkan
    field.current = key;
  };
  const setBp = (i, key, value) => update(`${i}.${key}`, { ...form, bps: form.bps.map((b, k) => (k === i ? { ...b, [key]: value } : b)) });
  const setLc = (key) => (e) => update(key, { ...form, loadConfig: { ...form.loadConfig, [key]: e.target.value } });

  const save = async () => {
    // Menulis ulang file manual dari form membuang komentar & kode tambahannya.
    if (doc.dirty && original && !original.generated && detail.generated && !window.confirm(`${name}.js ditulis manual. Komentar dan kode tambahan di dalamnya tidak ikut ditulis ulang; isi lamanya disimpan sebagai ${name}.js.bak.\n\nTulis ulang file ini?`)) return null;
    return doc.save();
  };
  useSaveKey(active, save);
  React.useEffect(() => { if (active) getJson('/api/bp-catalog').then((d) => setCatalog(d.catalog)).catch(() => {}); }, [active]);
  const toRun = async () => { if (!doc.dirty || await save()) go(`run/${name}`); };

  const percent = form.mode === 'percent', { loadConfig: lc } = form;
  const plan = loadPlan(detail, 'loadtest');
  const total = percent ? sum(form.bps.map((b) => b.value)) : 0;
  const readable = detail.bps.length > 0 || detail.generated;
  const [head, tail] = code.split(/\n(?=const loadConfig = \{)/);

  if (doc.missing) return <Main tabs={tabs}><Empty title={`Scenario ${name} tidak bisa dibuka`}>{doc.missing}</Empty></Main>;
  return (
    <Main tabs={tabs} className={cx('grid gap-px', view === 'form' ? 'grid-rows-[auto_auto_minmax(0,1fr)_auto]' : 'grid-rows-[auto_minmax(0,1fr)]')} actions={(
      <>
        <button type="button" className={BTN_ICON} aria-label="Urungkan" title="Urungkan perubahan terakhir" onClick={() => { field.current = ''; doc.undo(); }} disabled={!doc.past.length}><Icon name="undo" size={16} /></button>
        <Segmented label="Tampilan" value={view} options={[['form', 'Form'], ['code', 'Kode']]} onChange={setView} />
        <button type="button" className={BTN_OUTLINE} onClick={() => onCopy(code)} disabled={doc.text === null}><Icon name="copy" />Salin ke scenario baru</button>
        <button type="button" className={BTN_OUTLINE} onClick={save} disabled={doc.saving || !doc.dirty} title="Ctrl+S"><Icon name="save" />{doc.saving ? 'Menyimpan…' : 'Simpan'}</button>
        <button type="button" className={BTN} onClick={toRun} disabled={doc.text === null || doc.saving} title="Pilih mode dan mulai test di modul Run"><Icon name="play" size={14} />{running ? 'Lihat di Run' : 'Jalankan'}</button>
      </>
    )}>
      <Messages>
        {doc.message && <Notice tone={doc.message.tone} onClose={() => doc.setMessage(null)}>{doc.message.text}</Notice>}
        {saved && !doc.dirty && <Notice tone="good" onClose={() => setSaved(null)}>Tersimpan. Isi lama: {saved}.</Notice>}
        {running && <Notice tone="warn">Scenario ini sedang berjalan. Perubahan baru dipakai di test berikutnya.</Notice>}
        {view === 'form' && readable && original && !original.generated && (
          <Notice tone="warn">File ini ditulis manual. Mengubahnya lewat form menulis ulang seluruh isinya tanpa komentar dan kode tambahan{original.unparsed > 0 && `, juga tanpa ${original.unparsed} BP yang tidak terbaca di form`}. Pakai tampilan Kode bila isinya ingin dipertahankan.</Notice>
        )}
      </Messages>
      {view === 'code' && <CodeArea label="Kode scenario" value={code} onChange={(v) => doc.change(v, { step: false })} error={doc.text !== null && !doc.message && moduleError(code)} />}
      {view === 'form' && !readable && (
        <Empty title={doc.text === null ? 'Membuka…' : 'Isi scenario ini hanya bisa dilihat sebagai kode'} actions={doc.text !== null && <button type="button" className={BTN_OUTLINE} onClick={() => setView('code')}>Buka tampilan Kode</button>}>
          {doc.text !== null && 'Daftar BP-nya ditulis dengan cara yang tidak bisa dibaca form. Test tetap bisa dijalankan seperti biasa.'}
        </Empty>
      )}
      {view === 'form' && readable && (
        <>
          <Panel title="BP yang dijalankan" bodyClass="overflow-auto scroll-thin max-h-[34vh]" actions={(
            <>
              {percent && form.bps.length > 0 && <span className={cx('tabular-nums whitespace-nowrap', total === 100 ? 'text-good' : 'text-warn')}>Total {total}%{total !== 100 && ', dibagi sebagai rasio'}</span>}
              <span className="text-muted whitespace-nowrap">Pembagian VU</span>
              <Segmented label="Pembagian VU" value={form.mode} options={[['percent', 'Persentase', 'Bagian dari total VU'], ['users', 'Jumlah tetap', 'Jumlah VU tiap BP']]} onChange={(m) => update('', switchMode(form, m))} />
            </>
          )}>
            <table className="grid-table">
              <thead><tr><th className="l">BP</th><th className="l">Channel</th><th className="l w-[170px]">{percent ? 'Porsi' : 'Jumlah'}</th><th>VU</th><th className="l w-[170px]">Think time</th><th className="w-12"><span className="sr-only">Hapus</span></th></tr></thead>
              <tbody>
                {form.bps.map((b, i) => {
                  const folder = folderOf(b.importPath), vus = plan.bps[i]?.vus ?? 0;
                  return (
                    <tr key={b.key}>
                      <th scope="row">{folder ? <Link to={`script/${folder}`} go={go} title={`Buka ${b.fn}`} className="text-head no-underline hover:underline">{b.name}</Link> : b.name}</th>
                      <td className="l text-muted">{folder.split('/')[0] || '-'}</td>
                      <td className="l"><UnitInput className="bare" height={30} label={`${percent ? 'Porsi' : 'Jumlah VU'} ${b.name}`} unit={percent ? '%' : 'VU'} step={percent ? 'any' : 1} value={b.value} onChange={(e) => setBp(i, 'value', e.target.value)} /></td>
                      <td className={cx('font-semibold', vus ? 'text-head' : 'text-warn')} title={vus ? undefined : 'BP ini tidak kebagian VU'}>{vus}</td>
                      <td className="l"><UnitInput className="bare" height={30} label={`Think time ${b.name}`} unit="detik" value={b.thinkTime} onChange={(e) => setBp(i, 'thinkTime', e.target.value)} /></td>
                      <td><button type="button" className={cx(BTN_ICON, 'hover:!text-bad')} aria-label={`Hapus ${b.name}`} title={`Hapus ${b.name}`} onClick={() => update('', { ...form, bps: form.bps.filter((x) => x !== b) })}><Icon name="trash" /></button></td>
                    </tr>
                  );
                })}
                <tr><td colSpan="6" className="l !py-2.5"><button type="button" className={BTN_OUTLINE} onClick={() => setAdding(true)}><Icon name="plus" size={14} />Tambah BP</button></td></tr>
              </tbody>
            </table>
          </Panel>
          <div className="grid grid-cols-[minmax(0,1fr)_330px] gap-px min-h-0">
            <Panel title="Bentuk beban" bodyClass="" actions={plan.minutes > 0 && <LoadSummary plan={plan} />}>
              {plan.minutes > 0 ? <LoadChart plan={plan} /> : <p className="m-0 p-3.5 text-muted">{form.bps.length === 0 ? 'Tambahkan BP dulu.' : 'Isi jumlah VU untuk melihat bentuk bebannya.'}</p>}
            </Panel>
            <Panel title="Pengaturan beban">
              <div className="grid content-start gap-3 p-3.5">
                {percent && <UnitInput label="Total VU" unit="VU" min="1" step="1" value={lc.totalVus} onChange={setLc('totalVus')} />}
                <div className="grid gap-1 text-[12.5px] text-muted">Cara mulai
                  <Segmented label="Cara mulai" value={form.rampType} options={[['bertahap', 'Bertahap', 'Tambah beberapa VU tiap selang waktu'], ['simultan', 'Bersamaan', 'Semua VU mulai sekaligus']]} onChange={(v) => update('', { ...form, rampType: v })} />
                </div>
                {form.rampType === 'bertahap' && (
                  <div className="grid grid-cols-2 gap-2.5">
                    <UnitInput label="Tambah" unit="VU" min="1" step="1" value={lc.rampStep} onChange={setLc('rampStep')} />
                    <UnitInput label="Setiap" unit="menit" value={lc.rampInterval} onChange={setLc('rampInterval')} />
                  </div>
                )}
                <UnitInput label="Tahan di puncak" unit="menit" value={lc.holdDuration} onChange={setLc('holdDuration')} />
                <p className="m-0 pt-2.5 border-t border-border text-[12.5px] text-muted">Berlaku untuk mode loadtest dan stress.{plan.minutes > 0 && ` Total ${fmtMinutes(plan.minutes)}.`}</p>
              </div>
            </Panel>
          </div>
          <Dock label="Kode" height="min(190px, 15vh)" tabs={[['code', doc.dirty ? 'Kode yang akan ditulis' : 'Isi file']]} value="code" onChange={() => {}} actions={<><CopyButton text={code} /><button type="button" className={BTN_GHOST} onClick={() => setView('code')}><Icon name="code" size={14} />Edit kode</button></>}>
            <div className={cx('grid h-full min-h-0 divide-x divide-border-soft', tail && 'grid-cols-2')}>
              <pre tabIndex={0} aria-label="Daftar BP di kode" className={cx(CODE_BLOCK, 'py-2 px-3.5 text-head')}>{detail.generated ? head.replace(/^(?:\/\/.*\n)+/, '') : head}</pre>
              {tail && <pre tabIndex={0} aria-label="Pengaturan beban di kode" className={cx(CODE_BLOCK, 'py-2 px-3.5 text-head')}>{tail}</pre>}
            </div>
          </Dock>
        </>
      )}
      {adding && <PickBp catalog={catalog} used={form.bps} onClose={() => setAdding(false)} onPick={(c) => { setAdding(false); update('', addBp(form, c)); }} />}
    </Main>
  );
}

function PickBp({ catalog, used, onPick, onClose }) {
  const [query, setQuery] = React.useState('');
  const q = query.trim().toLowerCase();
  const shown = catalog.filter((c) => `${c.channel}/${c.bp} ${c.fn}`.toLowerCase().includes(q)).sort((a, b) => (a.channel === '_template') - (b.channel === '_template'));
  return (
    <Modal label="Tambah BP" onClose={onClose} className="w-[520px]">
      <div className="grid gap-3 p-4 border-b border-border">
        <h2 className="m-0 text-[16px] font-semibold text-head">Tambah BP</h2>
        <input autoFocus type="search" aria-label="Cari BP" placeholder="Cari nama BP atau channel" className={INPUT} value={query} onChange={(e) => setQuery(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && shown[0]) onPick(shown[0]); }} />
      </div>
      <ul className="m-0 p-0 list-none max-h-[46vh] overflow-auto scroll-thin">
        {shown.map((c) => (
          <li key={`${c.fn}|${c.importPath}`}>
            <button type="button" onClick={() => onPick(c)} className="flex items-center gap-2.5 w-full min-h-[46px] px-4 border-0 border-b border-solid border-border-soft bg-transparent text-left hover:bg-surface-2 -outline-offset-2">
              <span className="flex text-accent"><Icon name="code" /></span>
              <span className="min-w-0 flex-1"><span className="block text-head truncate">{c.bp}{c.fn !== c.bp && <span className="text-muted">, {c.fn}</span>}</span><span className="block text-[12.5px] text-muted">{c.channel}</span></span>
              {used.some((b) => b.importPath === c.importPath && b.fn === c.fn) && <span className="text-[12.5px] text-muted">sudah dipakai</span>}
            </button>
          </li>
        ))}
        {shown.length === 0 && <li className="p-4 text-muted">{catalog.length ? 'Tidak ditemukan.' : 'Belum ada script BP di workspace/scripts. Buat dulu di modul Script.'}</li>}
      </ul>
    </Modal>
  );
}
