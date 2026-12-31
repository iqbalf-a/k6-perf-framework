import React from 'react';
import { buildScript, hasBody, parseExtract, parseHeaderLines, toIdent, usesCsvData } from '../lib/scriptTemplate.js';
import { extractNames } from '../lib/importSteps.js';
import { BTN, BTN_ACCENT, BTN_REMOVE, CHECKBOX, cx, INPUT, LABEL, PANEL, SELECT, TEXTAREA, uid } from '../lib/ui.js';
import { CodePreview } from '../components/CodePreview.jsx';
import { ImportDialog } from '../components/ImportDialog.jsx';
import { Notice, PageHeader } from '../components/common.jsx';

const pad = (n, w) => String(n).padStart(w, '0');
const newApi = (step, no) => ({
  id: uid(), name: `${pad(step, 3)}_${pad(no, 2)}_/api/example`, method: 'GET', path: '/api/example', headers: '', body: '{}', expectedStatus: '200', extract: '',
});

export function ScriptGeneratorPage() {
  const [form, setForm] = React.useState({ channel: '_exampleChannel', bpName: 'BP001_LoginInquiry', baseUrl: 'parameter.BASE_URL', useCsv: false });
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
  const field = (label, value, onChange, props) => (
    <label className={LABEL}>{label}<input className={INPUT} value={value} onChange={(e) => onChange(e.target.value)} {...props} /></label>
  );
  const top = (label, key) => field(label, form[key], (v) => setForm((f) => ({ ...f, [key]: v })));

  return (
    <>
      <PageHeader eyebrow="Generator" title="Script Generator" description="Susun transaksi dan API sendiri atau import dari cURL/HAR, lalu salin kodenya ke file BP di workspace/scripts." />
      <div className="grid grid-cols-2 gap-4 max-[900px]:grid-cols-[minmax(0,1fr)]">
        <section className={cx(PANEL, 'grid gap-4 content-start')}>
          {top('Channel', 'channel')}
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
          {imported && !literalBase && (
            <Notice tone="good">Isi <code className="font-mono">BASE_URL: '{imported.base}'</code> di parameter.config.js channel ini.</Notice>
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
        <CodePreview code={code} path={`workspace/scripts/${form.channel || 'NamaProject'}/${toIdent(form.bpName)}/${toIdent(form.bpName)}.js`} />
      </div>
    </>
  );
}
