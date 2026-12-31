import React from 'react';
import { cleanScenarioName, generateScenarioSource } from '../../shared/scenario.js';
import { getJson } from '../lib/api.js';
import { emptyForm, toScenario, validateScenario } from '../lib/scenarioForm.js';
import { cx, INPUT, LABEL, PANEL } from '../lib/ui.js';
import { CodePreview } from '../components/CodePreview.jsx';
import { ScenarioForm } from '../components/ScenarioForm.jsx';
import { Notice, PageHeader } from '../components/common.jsx';

/* Susun scenario baru lalu salin kodenya. Isinya sama persis dengan file yang
   ditulis tombol Simpan di Run Test (generator yang sama). */
export function ScenarioGeneratorPage() {
  const [name, setName] = React.useState('scenario_myproject');
  const [form, setForm] = React.useState(emptyForm);
  const [catalog, setCatalog] = React.useState([]);
  const [error, setError] = React.useState('');
  React.useEffect(() => { getJson('/api/bp-catalog').then((d) => setCatalog(d.catalog)).catch((e) => setError(e.message)); }, []);

  const scenario = toScenario(form);
  const problem = validateScenario(scenario);
  return (
    <>
      <PageHeader eyebrow="Generator" title="Scenario Generator" description="Susun daftar BP, alokasi VU, dan ramp-up, lalu salin kodenya ke workspace/scenarios." />
      {error && <Notice className="mb-4">{error}</Notice>}
      <div className="grid grid-cols-2 gap-4 max-[1100px]:grid-cols-[minmax(0,1fr)]">
        <section className={cx(PANEL, 'grid grid-cols-[minmax(0,1fr)] gap-4 content-start')}>
          <label className={LABEL}>Nama scenario<input className={INPUT} value={name} onChange={(e) => setName(e.target.value)} /></label>
          <ScenarioForm form={form} setForm={setForm} catalog={catalog} compact />
        </section>
        <CodePreview path={`workspace/scenarios/${cleanScenarioName(name) || 'nama_scenario'}.js`}
          code={problem ? `// Belum siap: ${problem}` : generateScenarioSource(scenario)} />
      </div>
    </>
  );
}
