import React from 'react';
import { getJson, postJson } from '../lib/api.js';
import { fmtN } from '../lib/format.js';
import { useJump } from '../lib/jump.js';
import { lastTest } from '../lib/runs.js';
import { parseConfig, readText, removeItem, replace, setProp, writeExpression, writeText } from '../lib/scriptTree.js';
import { moduleError, quote } from '../lib/scriptTemplate.js';
import { BTN, BTN_GHOST, BTN_ICON, BTN_OUTLINE, CODE_BLOCK, cx } from '../lib/ui.js';
import { useFileDoc, useSaveKey } from '../lib/useFileDoc.js';
import { CodeArea } from '../components/CodeEditor.jsx';
import { Field, INVALID_TEXT, InvalidContext, useInvalid } from '../components/Field.jsx';
import { Icon } from '../components/Icon.jsx';
import { readTimeout, writeTimeout } from '../components/NodePanel.jsx';
import { Dock, Empty, FormDialog, Link, Main, Messages, Notice, Panel, Segmented, TextInput } from '../components/common.jsx';

const MAIN = ['BASE_URL', 'CHANNEL', 'TIMEOUT'];
const isText = (source) => /^['"`]/.test(source);
export function testLabel(folder) {
  const t = lastTest(folder);
  if (!t) return ['Belum diuji', 'text-muted'];
  if (t.ok) return [`Berhasil, ${(t.ms / 1000).toFixed(1)} detik`, 'text-good font-medium'];
  return [!t.total ? 'Gagal dijalankan' : t.failed ? `${t.failed} dari ${t.total} request gagal` : 'Ada masalah, lihat tab Masalah', 'text-bad font-medium'];
}

/* Satu channel: daftar BP-nya dan parameter.config.js (alamat dasar, label, nilai bersama). */
export function ChannelEditor({ tabs, active, channel, go, onDirty, onSaved, onNew }) {
  const template = channel === '_template';
  const [bps, setBps] = React.useState([]);
  const [view, setView] = React.useState('form');
  const [adding, setAdding] = React.useState(false);
  const [ping, setPing] = React.useState(null);     // { tone, text } | 'loading'
  const [invalid, report] = useInvalid();
  const doc = useFileDoc({
    path: `workspace/scripts/${channel}/parameter.config.js`, active, backup: 'parameter.config.js.bak', onDirty, onSaved,
    load: () => getJson(`/api/scripts/config?${new URLSearchParams({ channel })}`).then((r) => { setBps(r.bps); return r.code; }),
    check: (code) => (invalid.current.size ? INVALID_TEXT : moduleError(code)),
    store: (code, how) => postJson('/api/scripts/config', { channel, code, ...how }),
  });
  useSaveKey(active && !template, doc.save);
  const [reveal, setReveal] = React.useState(null);
  useJump(channel, active, doc.text, (at) => { setView('code'); setReveal({ at }); });
  const code = doc.text ?? '';
  const { object, error } = React.useMemo(() => parseConfig(code), [code]);
  const items = object?.items || [];
  const base = items.find((it) => it.key === 'BASE_URL');
  const timeout = items.find((it) => it.key === 'TIMEOUT');
  const others = items.filter((it) => !MAIN.includes(it.key));

  const apply = (next) => { if (moduleError(next) || parseConfig(next).error) throw new Error('Isian ini membuat file tidak valid.'); doc.change(next); };
  const write = (source, v) => (isText(source) ? writeText(v) : writeExpression(code, 0, v));
  const set = (key) => (v) => apply(setProp(code, object, key, quote(v.trim())));
  const add = (form) => {
    const key = form.get('key').trim();
    if (!/^[A-Za-z_$][\w$]*$/.test(key)) throw new Error('Nama hanya boleh huruf, angka, dan _.');
    if (items.some((it) => it.key === key)) throw new Error(`${key} sudah ada.`);
    apply(setProp(code, object, key, quote(form.get('value'))));
    setAdding(false);
  };
  const url = base ? readText(base.value.source) : '';
  React.useEffect(() => { setPing(null); }, [url]);
  const test = async () => {
    setPing('loading');
    try { const r = await postJson('/api/scripts/ping', { url }); setPing({ tone: 'good', text: `Terhubung dalam ${fmtN(r.ms)} ms (status ${r.status}).` }); }
    catch (e) { setPing({ tone: 'bad', text: e.message }); }
  };

  if (doc.missing) return <Main tabs={tabs}><Empty title={`Channel ${channel} tidak bisa dibuka`}>{doc.missing}</Empty></Main>;
  const extra = (it) => (
    <Field key={it.key} label={it.key} value={isText(it.value.source) ? readText(it.value.source) : it.value.source} commit={(v) => apply(replace(code, it.value, write(it.value.source, v)))}
      side={!template && <button type="button" className={cx(BTN_ICON, 'mt-[3px] hover:!text-bad')} aria-label={`Hapus ${it.key}`} title={`Hapus ${it.key}`} onClick={() => apply(removeItem(code, object, items.indexOf(it)))}><Icon name="trash" size={14} /></button>} />
  );
  return (
    <Main tabs={tabs} className={cx('grid gap-px', view === 'form' ? 'grid-rows-[auto_auto_minmax(0,1fr)_auto]' : 'grid-rows-[auto_minmax(0,1fr)]')} actions={(
      <>
        <button type="button" className={BTN_ICON} aria-label="Urungkan" title="Urungkan perubahan terakhir" onClick={doc.undo} disabled={!doc.past.length}><Icon name="undo" size={16} /></button>
        <Segmented label="Tampilan" value={view} options={[['form', 'Form'], ['code', 'Kode']]} onChange={setView} />
        <button type="button" className={BTN} onClick={() => doc.save()} disabled={template || doc.saving || !doc.dirty} title="Ctrl+S"><Icon name="save" />{doc.saving ? 'Menyimpan…' : 'Simpan'}</button>
      </>
    )}>
      <Messages>
        {doc.message && <Notice tone={doc.message.tone} onClose={() => doc.setMessage(null)}>{doc.message.text}</Notice>}
        {template && <Notice tone="good">Contoh bawaan framework, hanya untuk dibaca.</Notice>}
      </Messages>
      {view === 'code' && <CodeArea label="Kode parameter.config.js" value={code} readOnly={template} reveal={reveal} onChange={(v) => doc.change(v, { step: false })} error={doc.text !== null && !doc.message && (error || moduleError(code))} />}
      {view === 'form' && (
        <>
          <Panel title="BP di channel ini" bodyClass="overflow-auto scroll-thin max-h-[32vh]" actions={!template && (
            <span className="flex">
              <button type="button" className={BTN_GHOST} onClick={() => onNew(false)}><Icon name="plus" size={14} />BP baru</button>
              <button type="button" className={BTN_GHOST} onClick={() => onNew(true)}><Icon name="downArrow" size={14} />BP dari HAR</button>
            </span>
          )}>
            <table className="grid-table">
              <thead><tr><th className="l">BP</th><th className="l">Isi</th><th className="l">Data</th><th className="l">Uji terakhir</th><th><span className="sr-only">Aksi</span></th></tr></thead>
              <tbody>
                {bps.length === 0 && <tr><td colSpan="5" className="l text-muted">Belum ada BP di channel ini.</td></tr>}
                {bps.map((b) => {
                  const folder = `${channel}/${b.bp}`, [text, tone] = testLabel(folder);
                  return (
                    <tr key={b.bp}>
                      <th scope="row">{b.bp}</th>
                      <td className="l">{b.script ? `${b.transactions} transaksi, ${b.requests} request` : <span className="text-muted">Bukan script BP</span>}</td>
                      <td className="l">{b.data.length ? b.data.map((d) => <Link key={d.file} to={`script/${folder}/${d.file}`} go={go} className="mr-3 text-text no-underline hover:underline">{d.file}, {fmtN(d.rows)} baris</Link>) : <span className="text-muted">Tidak ada</span>}</td>
                      <td className={cx('l', tone)}>{b.script && text}</td>
                      <td>{b.script && <Link to={`script/${folder}`} go={go} className="text-accent font-medium no-underline hover:underline">Buka</Link>}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </Panel>
          <InvalidContext.Provider value={report}>
            {object ? (
              <div className="grid grid-cols-2 gap-px min-h-0">
                <Panel title="Alamat dan label">
                  <fieldset disabled={template} className="grid content-start gap-4 p-3.5 m-0 border-0 min-w-0">
                    <Field label="Alamat dasar (BASE_URL)" value={url} placeholder="https://uat.contoh.co.id" hint="Dipakai semua request yang URL-nya diawali garis miring." commit={set('BASE_URL')}
                      side={<button type="button" className={cx(BTN_OUTLINE, '!h-[34px]')} disabled={!url || ping === 'loading'} onClick={(e) => { e.preventDefault(); test(); }}>{ping === 'loading' ? 'Menghubungi…' : 'Tes koneksi'}</button>} />
                    {ping?.text && <Notice tone={ping.tone}>{ping.text}</Notice>}
                    <Field label="Nama channel (CHANNEL)" value={items.some((it) => it.key === 'CHANNEL') ? readText(items.find((it) => it.key === 'CHANNEL').value.source) : ''} hint="Jadi label kelompok di Grafana dan laporan." commit={set('CHANNEL')} />
                    <Field label="Batas tunggu tiap request (TIMEOUT), detik" value={timeout?.value ? readTimeout(timeout.value.source) : ''} placeholder="60" hint="Lewat dari ini request dihentikan dan dihitung gagal. Bisa diganti per request."
                      commit={(v) => apply(setProp(code, object, 'TIMEOUT', v.trim() ? writeTimeout(v) : null))} />
                  </fieldset>
                </Panel>
                <Panel title="Parameter lain" actions={!template && <button type="button" className={BTN_GHOST} onClick={() => setAdding(true)}><Icon name="plus" size={14} />Parameter</button>}>
                  <fieldset disabled={template} className="grid content-start gap-3 p-3.5 m-0 border-0 min-w-0">
                    {others.length === 0 && <p className="m-0 text-muted">Belum ada. Tambahkan nilai yang dipakai bersama oleh semua BP, misalnya versi aplikasi atau kode cabang, lalu panggil di script lewat <span className="font-mono text-head">parameter.NAMA</span>.</p>}
                    {others.map((it) => (it.key && it.value && !it.shorthand ? extra(it) : <code key={it.start} className="font-mono text-[12.5px] text-muted truncate">{it.source}</code>))}
                  </fieldset>
                </Panel>
              </div>
            ) : <div className="bg-surface p-3.5">{doc.text !== null && <Notice>{error} Buka tampilan Kode untuk mengubahnya.</Notice>}</div>}
          </InvalidContext.Provider>
          <Dock label="Kode" height={170} tabs={[['code', 'Kode yang akan ditulis']]} value="code" onChange={() => {}} actions={<button type="button" className={BTN_GHOST} onClick={() => setView('code')}><Icon name="code" size={14} />Edit kode</button>}>
            <pre tabIndex={0} className={cx(CODE_BLOCK, 'h-full py-2 px-3.5 text-head')}>{code}</pre>
          </Dock>
        </>
      )}
      {adding && (
        <FormDialog title="Parameter baru" submit="Tambah" onClose={() => setAdding(false)} onSubmit={add}>
          <TextInput name="key" label="Nama" autoFocus placeholder="KODE_CABANG" /><TextInput name="value" label="Nilai" placeholder="001" />
        </FormDialog>
      )}
    </Main>
  );
}
