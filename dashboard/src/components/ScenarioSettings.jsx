import React from 'react';
import { allocateVus } from '../../../framework/core/loadModel.js';
import { getJson, postJson } from '../lib/api.js';
import { BTN, BTN_ACCENT, BTN_OUTLINE, cx, INPUT, PANEL, PANEL_H2R, seriesColor } from '../lib/ui.js';
import { folderOf, formFromDetail, sum, toScenario, totalVusOf, validateScenario } from '../lib/scenarioForm.js';
import { LoadProfile } from './LoadProfile.jsx';
import { PercentTotal, ScenarioForm } from './ScenarioForm.jsx';
import { Notice } from './common.jsx';

const Chip = ({ children, tone, title }) => (
  <span title={title} className={cx('text-[11px] py-px px-1.5 rounded shrink-0', tone === 'warn' ? 'text-warn bg-warn/10' : 'text-text bg-border')}>{children}</span>
);

/* Lihat & edit setting scenario; simpan, atau simpan sebagai scenario baru. */
export function ScenarioSettings({ detail, onSaved }) {
  const [form, setForm] = React.useState(null); // null = mode lihat
  const [msg, setMsg] = React.useState(null);   // { tone, text, name }

  // Scenario lain dipilih → tutup edit. Pesan "tersimpan" untuk scenario ini tetap tampil.
  React.useEffect(() => { setForm(null); setMsg((m) => (m?.name === detail.name ? m : null)); }, [detail.name]);

  if (form) {
    return <Editor detail={detail} form={form} setForm={setForm}
      onClose={() => { setForm(null); setMsg(null); }}
      onSaved={async ({ name, backup }) => {
        await onSaved(name); // daftar scenario termuat ulang dulu, baru form ditutup
        setForm(null);
        setMsg({ name, tone: 'good', text: `Tersimpan ke workspace/scenarios/${name}.js${backup ? `. Isi lama: ${backup}` : ''}` });
      }} />;
  }
  const edit = () => { setMsg(null); setForm(formFromDetail(detail)); };
  return <Breakdown detail={detail} onEdit={edit} msg={msg} />;
}

function Breakdown({ detail, onEdit, msg }) {
  const { bps, loadConfig } = detail;
  const { mode, bps: rows } = React.useMemo(() => formFromDetail(detail), [detail]);
  const percent = mode === 'percent';
  const total = totalVusOf({ mode, bps: rows, loadConfig });
  const values = rows.map((b) => b.value);
  const vus = percent ? allocateVus(values, total) : values;
  const weight = sum(values);

  return (
    <section className={cx(PANEL, 'mb-4 grid grid-cols-[minmax(0,1fr)] gap-4')}>
      <div className="flex items-center gap-2.5 flex-wrap">
        <h2 className={PANEL_H2R}>Scenario: {detail.name}</h2>
        {bps.length > 0 && <Chip>{percent ? 'Persentase' : 'Absolut'}</Chip>}
        <button type="button" onClick={onEdit} className={cx(BTN_OUTLINE, 'ml-auto')}>Edit Scenario</button>
      </div>
      {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}
      {detail.unparsed > 0 && <Notice tone="warn">{detail.unparsed} BP ditulis dengan format yang tidak bisa dibaca dashboard, jadi tidak tampil di sini. Test tetap menjalankannya.</Notice>}
      {bps.length === 0
        ? <p className="m-0 text-muted text-[12.5px]">Daftar BP di file ini tidak bisa dibaca dashboard. Test tetap bisa dijalankan; edit langsung di <code className="font-mono text-text">workspace/scenarios/{detail.name}.js</code>.</p>
        : (
          <ul className="list-none m-0 p-0 grid grid-cols-[minmax(0,1fr)] gap-2">
            {bps.map((bp, i) => {
              const zero = vus[i] === 0 && total > 0;
              const share = weight > 0 ? (values[i] / weight) * 100 : 0;
              return (
                <li key={i} className="border border-border rounded-lg bg-surface-2 py-2.5 px-3.5">
                  <div className="flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 min-w-0">
                        <strong className="text-[12.5px] text-head font-mono truncate">{bp.name}</strong>
                        {bp.thinkTime > 0 && <Chip>think {bp.thinkTime}s</Chip>}
                        {zero && <Chip tone="warn" title="Naikkan alokasi atau Total VUs.">tidak kebagian VU</Chip>}
                      </div>
                      <div className="text-[11.5px] text-muted font-mono truncate mt-0.5">{[folderOf(bp.importPath), bp.fn].filter(Boolean).join(' · ')}</div>
                    </div>
                    <div className="flex items-baseline gap-1.5 shrink-0">
                      {percent && <span className="text-[12px] text-muted mr-1.5 tabular-nums">{bp.percent}%</span>}
                      <span className={cx('text-[20px] font-semibold leading-none tabular-nums', zero ? 'text-warn' : 'text-head')}>{percent && !total ? '-' : vus[i]}</span>
                      <span className="text-[11.5px] text-muted">VU</span>
                    </div>
                  </div>
                  <div className="mt-2 h-1 rounded-full bg-border overflow-hidden" title={`${Math.round(share)}% dari total`}>
                    <div className="h-full rounded-full" style={{ width: `${share}%`, background: seriesColor(i) }} />
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      {loadConfig && <LoadProfile rampStep={loadConfig.rampStep ?? 1} rampInterval={loadConfig.rampInterval ?? 1} holdDuration={loadConfig.holdDuration ?? 1} total={total} />}
      {bps.length > 0 && (
        <div className="flex flex-wrap gap-x-5 gap-y-1 text-[12px] text-muted">
          <span>Total <strong className="text-text tabular-nums">{total || '-'}</strong> VU{percent && !total && <span className="text-warn"> (totalVus belum diisi, klik Edit Scenario)</span>}</span>
          {percent && <PercentTotal total={weight} />}
          {loadConfig?.rampStep > 0 && <span>Ramp +{loadConfig.rampStep} VU tiap {loadConfig.rampInterval ?? 1} menit</span>}
          {loadConfig?.holdDuration != null && <span>Hold {loadConfig.holdDuration} menit</span>}
        </div>
      )}
    </section>
  );
}

function Editor({ detail, form, setForm, onClose, onSaved }) {
  const [catalog, setCatalog] = React.useState([]);
  const [saveAs, setSaveAs] = React.useState('');
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState('');
  const manual = !detail.generated;

  React.useEffect(() => {
    getJson('/api/bp-catalog').then((d) => setCatalog(d.catalog)).catch((e) => setError(e.message));
  }, []);

  const save = async (name, overwrite) => {
    const scenario = toScenario(form);
    const problem = validateScenario(scenario);
    if (problem) return setError(problem);
    if (overwrite && manual && !window.confirm(`${name}.js ditulis manual. Komentar dan kode tambahan di dalamnya tidak ikut ditulis ulang; isi lamanya disimpan sebagai ${name}.js.bak.\n\nTimpa file ini?`)) return undefined;
    setSaving(true); setError('');
    try {
      const j = await postJson(`/api/scenarios/${encodeURIComponent(name)}`, { overwrite, ...scenario });
      return await onSaved(j);
    } catch (e) { setSaving(false); return setError(e.message); }
  };

  return (
    <section className={cx(PANEL, 'mb-4 grid grid-cols-[minmax(0,1fr)] gap-4')}>
      <div className="flex items-center gap-2 flex-wrap">
        <h2 className={PANEL_H2R}>Edit Scenario: {detail.name}</h2>
        <button type="button" onClick={onClose} className={cx(BTN_OUTLINE, 'ml-auto')}>Batal</button>
      </div>
      {manual && (
        <Notice tone="warn">
          File ini ditulis manual. <strong>Simpan</strong> menulis ulang seluruh isinya tanpa komentar dan kode tambahan
          {detail.unparsed > 0 && `, juga tanpa ${detail.unparsed} BP yang tidak terbaca`}. Isi lamanya disimpan sebagai .js.bak. Pakai <strong>Simpan sebagai baru</strong> bila ingin aslinya tetap ada.
        </Notice>
      )}
      <ScenarioForm form={form} setForm={setForm} catalog={catalog} />
      {error && <Notice>{error}</Notice>}
      <div className="flex items-center gap-2.5 flex-wrap border-t border-border pt-4">
        <button type="button" onClick={() => save(detail.name, true)} disabled={saving} className={BTN}>{saving ? 'Menyimpan…' : 'Simpan'}</button>
        <form className="flex items-center gap-2 flex-wrap" onSubmit={(e) => { e.preventDefault(); if (saveAs.trim()) save(saveAs.trim(), false); }}>
          <input className={cx(INPUT, '!w-[200px]')} value={saveAs} onChange={(e) => setSaveAs(e.target.value)} placeholder="nama_scenario_baru" aria-label="Nama scenario baru" />
          <button type="submit" disabled={saving || !saveAs.trim()} className={BTN_ACCENT}>Simpan sebagai baru</button>
        </form>
      </div>
    </section>
  );
}
