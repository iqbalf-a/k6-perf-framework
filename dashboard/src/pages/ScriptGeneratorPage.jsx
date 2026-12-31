import React from 'react';
import { getJson, postJson } from '../lib/api.js';
import { buildScript, csvColumns, hasBody, parseExtract, parseHeaderLines, syntaxError, toIdent, usesCsvData } from '../lib/scriptTemplate.js';
import { extractNames } from '../lib/importSteps.js';
import { BTN, BTN_ACCENT, BTN_OUTLINE, BTN_REMOVE, CHECKBOX, cx, INPUT, LABEL, PANEL, SELECT, TEXTAREA, uid } from '../lib/ui.js';
import { CodePreview } from '../components/CodePreview.jsx';
import { ImportDialog } from '../components/ImportDialog.jsx';
import { Notice, PageHeader } from '../components/common.jsx';

const pad = (n, w) => String(n).padStart(w, '0');
const newApi = (step, no) => ({
  id: uid(), name: `${pad(step, 3)}_${pad(no, 2)}_/api/example`, method: 'GET', path: '/api/example', headers: '', body: '{}', expectedStatus: '200', extract: '',
});

/* `active` = halaman sedang tampil; onTry(target) = buka & jalankan di API Inspector. */
export function ScriptGeneratorPage({ active, onTry }) {
  const [form, setForm] = React.useState({ channel: '', bpName: 'BP001_LoginInquiry', baseUrl: 'parameter.BASE_URL', useCsv: false });
  const [steps, setSteps] = React.useState([]);
  const [importing, setImporting] = React.useState(false);
  const [imported, setImported] = React.useState(null); // { base, secrets, notes } dari import terakhir

  const editStep = (id, fn) => setSteps((cur) => cur.map((s) => (s.id === id ? fn(s) : s)));
  const editApi = (stepId, apiId, patch) => editStep(stepId, (s) => ({ ...s, apis: s.apis.map((a) => (a.id === apiId ? { ...a, ...patch } : a)) }));
  const addStep = () => setSteps((cur) => {
    const no = cur.length + 1;
    return [...cur, { id: uid(), transaction: `${form.bpName}_${pad(no, 2)}`, think: '1', autoHeaders: '', apis: [newApi(no, 1)] }];
  });
  const literalBase = /^https?:\/\//.test(form.baseUrl.trim()) ? form.baseUrl.trim() : '';
  const onImport = ({ steps: added, ...info }) => {
    setSteps((cur) => [...cur, ...added.map((s) => ({ ...s, id: uid(), apis: s.apis.map((a) => ({ ...a, id: uid(), folded: true })) }))]);
    setImported(info);
    setImporting(false);
  };
  const taken = React.useMemo(() => extractNames(steps), [steps]);
  const badLines = steps.flatMap((s) => [...parseHeaderLines(s.autoHeaders).bad, ...s.apis.flatMap((a) => parseExtract(a.extract).bad)]);

  const code = React.useMemo(() => buildScript({ ...form, steps }), [form, steps]);
  // ── Simpan ke workspace ────────────────────────────────────────────────────
  const [channels, setChannels] = React.useState([]);
  React.useEffect(() => {
    if (active) getJson('/api/scripts').then((d) => setChannels(d.channels.map((c) => c.channel).filter((c) => c !== '_template'))).catch(() => {});
  }, [active]);
  const [saved, setSaved] = React.useState(null);       // { code, …balasan server }
  const [saveError, setSaveError] = React.useState('');
  const [saving, setSaving] = React.useState(false);
  React.useEffect(() => { setSaveError(''); }, [code]);
  const history = React.useRef({});                     // "channel/bp" → kode terakhir yang disimpan dari sini

  const save = async () => {
    const channel = form.channel.trim(), bp = toIdent(form.bpName), key = `${channel}/${bp}`;
    const problem = !channel ? 'Isi Channel dulu: script disimpan di folder dengan nama itu.'
      : !steps.some((s) => s.apis.length) ? 'Belum ada API. Tambahkan step atau import dulu.'
        : syntaxError(code, steps);
    if (problem) { setSaveError(problem); return; }
    setSaving(true); setSaveError('');
    const send = (overwrite) => postJson('/api/scripts', {
      channel, bp, code, previous: history.current[key], overwrite, baseUrl: imported?.base, ...(form.useCsv && { csvColumns: csvColumns(code) }),
    });
    try {
      const reply = await send(false).catch((e) => {
        if (e.status !== 409) throw e;
        return window.confirm(`${e.message}\n\nTimpa? Isi lamanya disimpan sebagai ${bp}.js.bak.`) ? send(true) : null;
      });
      if (reply) { history.current[key] = code; setSaved({ ...reply, code, target: { folder: key, fn: bp, importPath: reply.importPath } }); }
    } catch (e) { setSaveError(e.message); }
    finally { setSaving(false); }
  };
  const current = saved?.code === code ? saved : null;  // pesan hilang begitu isian berubah
  const relative = !literalBase && /url: ['`]\//.test(code);

  const field = (label, value, onChange, props) => (
    <label className={LABEL}>{label}<input className={INPUT} value={value} onChange={(e) => onChange(e.target.value)} {...props} /></label>
  );
  const top = (label, key) => field(label, form[key], (v) => setForm((f) => ({ ...f, [key]: v })));

  return (
    <>
      <PageHeader eyebrow="Generator" title="Script Generator" description="Susun transaksi dan API sendiri atau import dari cURL/HAR, lalu simpan ke workspace/scripts." />
      <div className="grid grid-cols-2 gap-4 max-[900px]:grid-cols-[minmax(0,1fr)]">
        <section className={cx(PANEL, 'grid gap-4 content-start')}>
          {field('Channel', form.channel, (v) => setForm((f) => ({ ...f, channel: v })), { list: 'channels', placeholder: 'NamaProject' })}
          <datalist id="channels">{channels.map((c) => <option key={c} value={c} />)}</datalist>
          {top('Nama Business Process', 'bpName')}
          {top('Base URL (parameter atau https://…)', 'baseUrl')}
          <label className={CHECKBOX}>
            <input type="checkbox" className="m-0 accent-accent" checked={form.useCsv} onChange={(e) => setForm((f) => ({ ...f, useCsv: e.target.checked }))} />
            Pakai data CSV (nilai berbeda per VU, dibaca lewat data.namaKolom)
          </label>
          {!form.useCsv && usesCsvData(steps) && (
            <Notice>Ada isian yang membaca data.xxx, tapi data CSV tidak dipakai. Centang "Pakai data CSV", atau ganti nilainya.</Notice>
          )}
          {badLines.length > 0 && <Notice>Baris ini tidak terbaca dan tidak ditulis ke script: {badLines.join(' · ')}</Notice>}
          <div className="flex flex-wrap gap-2.5">
            <button type="button" className={BTN} onClick={() => setImporting(true)}>Import cURL / HAR</button>
            {steps.length > 0 && <button type="button" className={BTN_REMOVE} onClick={() => { setSteps([]); setImported(null); }}>Hapus semua step</button>}
          </div>
          {imported && !literalBase && !current && (
            <Notice tone="good">Server hasil rekaman: <code className="font-mono">{imported.base}</code>. Untuk channel baru, BASE_URL diisi otomatis saat disimpan.</Notice>
          )}
          {imported?.secrets.length > 0 && (
            <Notice tone="warn">Nilai rahasia dari rekaman tertulis apa adanya di script: {imported.secrets.join(', ')}. Ganti dengan data CSV, parameter, atau hasil extract sebelum script di-commit.</Notice>
          )}
          {imported?.notes.map((n) => <Notice key={n} tone="warn">{n}</Notice>)}
          {steps.map((step, i) => (
            <fieldset key={step.id} className="grid gap-3 border border-border rounded-lg bg-surface-2 p-3.5 m-0 min-w-0">
              <div className="flex items-center justify-between">
                <strong className="text-[12.5px] text-head">Step {i + 1}</strong>
                <button type="button" className={BTN_REMOVE} onClick={() => setSteps((cur) => cur.filter((s) => s.id !== step.id))}>Hapus step</button>
              </div>
              {field('Transaction', step.transaction, (v) => editStep(step.id, (s) => ({ ...s, transaction: v })))}
              <label className={LABEL}>Header mulai step ini (opsional)
                <textarea className={TEXTAREA} rows={Math.max(1, step.autoHeaders.split('\n').length)} value={step.autoHeaders} placeholder={'Authorization: Bearer ${session.authToken}'}
                  onChange={(e) => editStep(step.id, (s) => ({ ...s, autoHeaders: e.target.value }))} />
              </label>
              {step.apis.map((a, j) => (
                <details key={a.id} open={!a.folded} onToggle={(e) => { const folded = !e.currentTarget.open; if (folded !== Boolean(a.folded)) editApi(step.id, a.id, { folded }); }}
                  className="group border border-border rounded-lg bg-surface min-w-0">
                  <summary className="flex items-center gap-2 p-3 cursor-pointer list-none [&::-webkit-details-marker]:hidden rounded-lg">
                    <span aria-hidden="true" className="text-[10px] text-muted transition-transform group-open:rotate-90">▶</span>
                    <strong className="text-[12px] text-text shrink-0">API {j + 1}</strong>
                    <span className="font-mono text-[11.5px] text-muted truncate" title={a.path}>{a.method} {a.path}</span>
                  </summary>
                  <div className="grid grid-cols-[minmax(0,1fr)] gap-3 px-3 pb-3">
                  {field('Nama API', a.name, (v) => editApi(step.id, a.id, { name: v }))}
                  <div className="grid grid-cols-[110px_minmax(0,1fr)] gap-3">
                    <label className={LABEL}>Method
                      <select className={SELECT} value={a.method} onChange={(e) => editApi(step.id, a.id, { method: e.target.value })}>
                        {['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD'].map((m) => <option key={m}>{m}</option>)}
                      </select>
                    </label>
                    {field('Path', a.path, (v) => editApi(step.id, a.id, { path: v }))}
                  </div>
                  {field('Headers (opsional)', a.headers, (v) => editApi(step.id, a.id, { headers: v }), { placeholder: "{ 'Content-Type': 'application/json' }" })}
                  <div className="grid grid-cols-[110px_minmax(0,1fr)] gap-3">
                    {field('Status sukses', a.expectedStatus, (v) => editApi(step.id, a.id, { expectedStatus: v }), { placeholder: '200, 201' })}
                    <label className={LABEL}>Extract ke session (opsional)
                      <textarea className={TEXTAREA} rows={Math.max(1, a.extract.split('\n').length)} value={a.extract} placeholder="authToken = $.data.token"
                        onChange={(e) => editApi(step.id, a.id, { extract: e.target.value })} />
                    </label>
                  </div>
                  {hasBody(a.method) && (
                    <label className={LABEL}>Body (object = JSON)
                      <textarea className={TEXTAREA} rows={Math.min(14, Math.max(3, a.body.split('\n').length))} value={a.body} placeholder={form.useCsv ? '{ id: data.id }' : '{ id: 1 }'} onChange={(e) => editApi(step.id, a.id, { body: e.target.value })} />
                    </label>
                  )}
                  <button type="button" className={cx(BTN_REMOVE, 'w-fit')} onClick={() => editStep(step.id, (s) => ({ ...s, apis: s.apis.filter((x) => x.id !== a.id) }))}>Hapus API</button>
                  </div>
                </details>
              ))}
              <button type="button" className={BTN_ACCENT} onClick={() => editStep(step.id, (s) => ({ ...s, apis: [...s.apis, newApi(i + 1, s.apis.length + 1)] }))}>+ Tambah API</button>
              {field('Think time setelah step (detik)', step.think, (v) => editStep(step.id, (s) => ({ ...s, think: v })), { type: 'number', min: 0, step: 0.5 })}
            </fieldset>
          ))}
          <button type="button" className={cx(BTN, 'w-fit')} onClick={addStep}>+ Tambah Step</button>
        </section>
        {importing && <ImportDialog onClose={() => setImporting(false)} onImport={onImport} bpName={form.bpName} offset={steps.length}
          base={literalBase || imported?.base} taken={taken} />}
        <CodePreview code={code} path={`workspace/scripts/${form.channel || 'NamaProject'}/${toIdent(form.bpName)}/${toIdent(form.bpName)}.js`}
          action={<button type="button" className={BTN} onClick={save} disabled={saving}>{saving ? 'Menyimpan…' : 'Simpan'}</button>}>
          {saveError ? <Notice>{saveError}</Notice> : current && (
            <>
              <Notice tone="good">
                Tersimpan ke {current.path}
                {current.created.length > 0 && <>. Ikut dibuat: {current.created.join(', ')}</>}
                {current.backup && <>. Isi lama: {current.backup}</>}
              </Notice>
              {relative && !current.baseUrl && <Notice tone="warn">BASE_URL di parameter.config.js channel ini masih kosong. Isi dulu sebelum menjalankan script.</Notice>}
              {relative && current.baseUrl && imported && current.baseUrl.replace(/\/$/, '') !== imported.base && (
                <Notice tone="warn">BASE_URL channel ini {current.baseUrl}, sedangkan rekaman berasal dari {imported.base}. Script akan memakai yang pertama.</Notice>
              )}
              {current.created.some((f) => f.endsWith('.csv')) && <Notice tone="warn">File CSV baru berisi satu baris contoh. Ganti dengan data asli.</Notice>}
              <button type="button" className={cx(BTN_OUTLINE, 'w-fit')} onClick={() => onTry(current.target)}>Coba di API Inspector</button>
            </>
          )}
        </CodePreview>
      </div>
    </>
  );
}
