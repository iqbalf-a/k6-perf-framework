import React from 'react';
import { buildScript, hasBody, toIdent, usesCsvData } from '../lib/scriptTemplate.js';
import { BTN, BTN_ACCENT, BTN_REMOVE, CHECKBOX, cx, INPUT, LABEL, PANEL, SELECT, TEXTAREA, uid } from '../lib/ui.js';
import { CodePreview } from '../components/CodePreview.jsx';
import { Notice, PageHeader } from '../components/common.jsx';

const pad = (n, w) => String(n).padStart(w, '0');
const newApi = (step, no) => ({
  id: uid(), name: `${pad(step, 3)}_${pad(no, 2)}_/api/example`, method: 'GET', path: '/api/example', headers: '', body: 'JSON.stringify({})',
});

export function ScriptGeneratorPage() {
  const [form, setForm] = React.useState({ channel: '_exampleChannel', bpName: 'BP001_LoginInquiry', baseUrl: 'parameter.BASE_URL', useCsv: false });
  const [steps, setSteps] = React.useState([]);

  const editStep = (id, fn) => setSteps((cur) => cur.map((s) => (s.id === id ? fn(s) : s)));
  const editApi = (stepId, apiId, patch) => editStep(stepId, (s) => ({ ...s, apis: s.apis.map((a) => (a.id === apiId ? { ...a, ...patch } : a)) }));
  const addStep = () => setSteps((cur) => {
    const no = cur.length + 1;
    return [...cur, { id: uid(), transaction: `${form.bpName}_${pad(no, 2)}`, apis: [newApi(no, 1)] }];
  });

  const code = React.useMemo(() => buildScript({ ...form, steps }), [form, steps]);
  const field = (label, value, onChange, props) => (
    <label className={LABEL}>{label}<input className={INPUT} value={value} onChange={(e) => onChange(e.target.value)} {...props} /></label>
  );
  const top = (label, key) => field(label, form[key], (v) => setForm((f) => ({ ...f, [key]: v })));

  return (
    <>
      <PageHeader eyebrow="Generator" title="Script Generator" description="Susun transaksi dan API, lalu salin kodenya ke file BP di workspace/scripts." />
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
          {steps.map((step, i) => (
            <fieldset key={step.id} className="grid gap-3 border border-border rounded-lg bg-surface-2 p-3.5 m-0 min-w-0">
              <div className="flex items-center justify-between">
                <strong className="text-[12.5px] text-head">Step {i + 1}</strong>
                <button type="button" className={BTN_REMOVE} onClick={() => setSteps((cur) => cur.filter((s) => s.id !== step.id))}>Hapus step</button>
              </div>
              {field('Transaction', step.transaction, (v) => editStep(step.id, (s) => ({ ...s, transaction: v })))}
              {step.apis.map((a, j) => (
                <div key={a.id} className="grid gap-3 border border-border rounded-lg bg-surface p-3">
                  <div className="flex items-center justify-between">
                    <strong className="text-[12px] text-text">API {j + 1}</strong>
                    <button type="button" className={BTN_REMOVE} onClick={() => editStep(step.id, (s) => ({ ...s, apis: s.apis.filter((x) => x.id !== a.id) }))}>Hapus API</button>
                  </div>
                  {field('Nama API', a.name, (v) => editApi(step.id, a.id, { name: v }))}
                  <div className="grid grid-cols-[110px_minmax(0,1fr)] gap-3">
                    <label className={LABEL}>Method
                      <select className={SELECT} value={a.method} onChange={(e) => editApi(step.id, a.id, { method: e.target.value })}>
                        {['GET', 'POST', 'PUT', 'PATCH', 'DELETE'].map((m) => <option key={m}>{m}</option>)}
                      </select>
                    </label>
                    {field('Path', a.path, (v) => editApi(step.id, a.id, { path: v }))}
                  </div>
                  {field('Headers (opsional)', a.headers, (v) => editApi(step.id, a.id, { headers: v }), { placeholder: "{ 'Content-Type': 'application/json' }" })}
                  {hasBody(a.method) && (
                    <label className={LABEL}>Body (ekspresi JS)
                      <textarea className={TEXTAREA} value={a.body} placeholder={form.useCsv ? 'JSON.stringify({ id: data.id })' : 'JSON.stringify({ id: 1 })'} onChange={(e) => editApi(step.id, a.id, { body: e.target.value })} />
                    </label>
                  )}
                </div>
              ))}
              <button type="button" className={BTN_ACCENT} onClick={() => editStep(step.id, (s) => ({ ...s, apis: [...s.apis, newApi(i + 1, s.apis.length + 1)] }))}>+ Tambah API</button>
            </fieldset>
          ))}
          <button type="button" className={cx(BTN, 'w-fit')} onClick={addStep}>+ Tambah Step</button>
        </section>
        <CodePreview code={code} path={`workspace/scripts/${form.channel || 'NamaProject'}/${toIdent(form.bpName)}/${toIdent(form.bpName)}.js`} />
      </div>
    </>
  );
}
