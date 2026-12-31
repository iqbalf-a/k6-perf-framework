import React from 'react';
import { cleanScenarioName, generateScenarioSource } from '../../shared/scenario.js';
import { getJson, postJson } from '../lib/api.js';
import { emptyForm, toScenario, validateScenario } from '../lib/scenarioForm.js';
import { BTN, BTN_OUTLINE, cx, INPUT, LABEL, PANEL } from '../lib/ui.js';
import { CodePreview } from '../components/CodePreview.jsx';
import { ScenarioForm } from '../components/ScenarioForm.jsx';
import { Notice, PageHeader } from '../components/common.jsx';

/* Susun scenario baru lalu simpan ke workspace/scenarios. active = halaman tampil;
   onRun(nama) = buka di Run Test. */
export function ScenarioGeneratorPage({ active, onRun }) {
  const [name, setName] = React.useState('scenario_myproject');
  const [form, setForm] = React.useState(emptyForm);
  const [catalog, setCatalog] = React.useState([]);
  const [error, setError] = React.useState('');
  const [saving, setSaving] = React.useState(false);
  const [saved, setSaved] = React.useState(null);   // { name, code, backup } simpanan terakhir
  // Dimuat ulang tiap halaman dibuka: BP baru dari Script Generator langsung bisa dipilih.
  React.useEffect(() => { if (active) getJson('/api/bp-catalog').then((d) => setCatalog(d.catalog)).catch((e) => setError(e.message)); }, [active]);

  const file = cleanScenarioName(name);
  const scenario = toScenario(form);
  const problem = file ? validateScenario(scenario) : 'Isi nama scenario.';
  const code = problem ? '' : generateScenarioSource(scenario);
  React.useEffect(() => { setError(''); }, [code, file]);
  const current = saved && saved.name === file && saved.code === code ? saved : null;

  const save = async () => {
    if (problem) return setError(problem);
    setSaving(true); setError('');
    const send = (overwrite) => postJson(`/api/scenarios/${encodeURIComponent(file)}`, { ...scenario, overwrite, previous: saved?.name === file ? saved.code : undefined });
    try {
      const reply = await send(false).catch((e) => {
        if (e.status !== 409) throw e;
        return window.confirm(`${e.message}\n\nTimpa dengan yang ini?`) ? send(true) : null;
      });
      if (reply) setSaved({ ...reply, code });
    } catch (e) { setError(e.message); }
    finally { setSaving(false); }
    return undefined;
  };

  return (
    <>
      <PageHeader title="Scenario Generator" description="Susun daftar BP, alokasi VU, dan ramp-up, lalu simpan ke workspace/scenarios." />
      <div className="grid grid-cols-2 gap-4 max-[1100px]:grid-cols-[minmax(0,1fr)]">
        <section className={cx(PANEL, 'grid grid-cols-[minmax(0,1fr)] gap-4 content-start')}>
          <label className={LABEL}>Nama scenario<input className={INPUT} value={name} onChange={(e) => setName(e.target.value)} /></label>
          <ScenarioForm form={form} setForm={setForm} catalog={catalog} compact />
        </section>
        <CodePreview path={`workspace/scenarios/${file || 'nama_scenario'}.js`} code={code || `// Belum siap: ${problem}`}
          action={<button type="button" className={BTN} onClick={save} disabled={saving || Boolean(current)}>{saving ? 'Menyimpan…' : 'Simpan'}</button>}>
          {error ? <Notice>{error}</Notice> : current && (
            <>
              <Notice tone="good">Tersimpan ke workspace/scenarios/{current.name}.js{current.backup && `. Isi lama: ${current.backup}`}</Notice>
              <button type="button" className={cx(BTN_OUTLINE, 'w-fit')} onClick={() => onRun(current.name)}>Buka di Run Test</button>
            </>
          )}
        </CodePreview>
      </div>
    </>
  );
}
