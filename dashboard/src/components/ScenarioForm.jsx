import React from 'react';
import { BTN_ACCENT, BTN_REMOVE, cx, EYEBROW, INPUT, LABEL } from '../lib/ui.js';
import {
  comboOf, listFolders, newBp, pickFolder, scriptOptions, sum, switchMode, toScenario, totalVusOf,
} from '../lib/scenarioForm.js';
import { LoadProfile } from './LoadProfile.jsx';
import { SearchableSelect } from './SearchableSelect.jsx';
import { Segmented } from './common.jsx';

export function PercentTotal({ total }) {
  const diff = Math.round((100 - total) * 100) / 100;
  return (
    <span className={cx('text-[12px] tabular-nums', diff === 0 ? 'text-good' : 'text-warn')}>
      Total {total}%{diff !== 0 && ` (${diff > 0 ? `kurang ${diff}%` : `lebih ${-diff}%`}; dibagi sebagai rasio)`}
    </span>
  );
}

const FIELD = { folder: 'Folder (channel/BP)', script: 'Script (fn)', think: 'Think (s)' };
const COLS = 'md:grid-cols-[minmax(0,1.2fr)_minmax(0,1.2fr)_110px_90px_auto]';

/* Isi scenario: daftar BP + alokasi + profil beban. Dikendalikan lewat form/setForm.
   compact: panel sempit → tiap BP dua baris dengan label di atas input. */
export function ScenarioForm({ form, setForm, catalog, compact = false }) {
  const { mode, bps, rampType, loadConfig: lc } = form;
  const percent = mode === 'percent';
  const setBp = (key, patch) => setForm((f) => ({ ...f, bps: f.bps.map((b) => (b.key === key ? { ...b, ...patch } : b)) }));
  const setLc = (key) => (e) => { const { value } = e.target; setForm((f) => ({ ...f, loadConfig: { ...f.loadConfig, [key]: value } })); };
  const folders = React.useMemo(() => listFolders(catalog), [catalog]);
  const scenario = toScenario(form);
  const valueLabel = percent ? 'Porsi (%)' : 'Users (VU)';

  // Di tata letak tabel, label kolom sudah ada di header → cukup untuk pembaca layar.
  const cell = (label, span, input) => (
    <label className={cx(LABEL, 'min-w-0', span, !compact && span && 'md:col-span-1')}>
      <span className={cx(!compact && 'md:sr-only')}>{label}</span>
      {input}
    </label>
  );
  const numberField = (label, key, props = {}) => (
    <label className={LABEL}>{label}
      <input className={INPUT} type="number" min="0" step="any" value={lc[key]} onChange={setLc(key)} {...props} />
    </label>
  );

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
      <div className="flex items-center gap-3 flex-wrap">
        <span className={EYEBROW}>Alokasi VU</span>
        <Segmented label="Alokasi VU" value={mode} onChange={(m) => setForm((f) => switchMode(f, m))}
          options={[['users', 'Absolut', 'Jumlah VU per BP'], ['percent', 'Persentase', 'Bagian dari Total VUs']]} />
        {percent && bps.length > 0 && <PercentTotal total={sum(bps.map((b) => b.value))} />}
      </div>

      <div className="grid grid-cols-[minmax(0,1fr)] gap-2">
        {bps.length > 0 && !compact && (
          <div className={cx('hidden md:grid gap-2 px-2', COLS, EYEBROW)}>
            <span>{FIELD.folder}</span><span>{FIELD.script}</span><span>{valueLabel}</span><span>{FIELD.think}</span>
            <span className={cx(BTN_REMOVE, 'invisible h-0 py-0 border-y-0')}>Hapus</span>
          </div>
        )}
        {bps.map((b, i) => (
          <div key={b.key} role="group" aria-label={`BP ${i + 1}`}
            className={cx('grid grid-cols-[1fr_1fr_auto] gap-2 items-end border border-border rounded-lg bg-surface-2 p-2', !compact && COLS)}>
            {cell(FIELD.folder, 'col-span-3', (
              <SearchableSelect value={b.folder} options={folders} onChange={(v) => setBp(b.key, pickFolder(catalog, v))} placeholder="Pilih folder…" />
            ))}
            {cell(FIELD.script, 'col-span-3', (
              <SearchableSelect value={comboOf(b)} options={scriptOptions(catalog, b.folder)} disabled={!b.folder}
                onChange={(v) => { const at = v.indexOf('|'); setBp(b.key, { fn: v.slice(0, at), importPath: v.slice(at + 1) }); }}
                placeholder={b.folder ? 'Pilih script…' : 'Pilih folder dulu'} />
            ))}
            {cell(valueLabel, '', (
              <input className={INPUT} type="number" min="0" step={percent ? 'any' : '1'} value={b.value} onChange={(e) => setBp(b.key, { value: e.target.value })} />
            ))}
            {cell(FIELD.think, '', (
              <input className={INPUT} type="number" min="0" step="any" value={b.thinkTime} onChange={(e) => setBp(b.key, { thinkTime: e.target.value })} />
            ))}
            <button type="button" className={cx(BTN_REMOVE, 'self-center', compact ? 'mt-[18px]' : 'max-md:mt-[18px]')} aria-label={`Hapus BP ${i + 1}`}
              onClick={() => setForm((f) => ({ ...f, bps: f.bps.filter((x) => x.key !== b.key) }))}>Hapus</button>
          </div>
        ))}
        <button type="button" className={BTN_ACCENT} disabled={catalog.length === 0}
          title={catalog.length === 0 ? 'Belum ada script BP di workspace/scripts' : undefined}
          onClick={() => setForm((f) => ({ ...f, bps: [...f.bps, newBp(f)] }))}>+ Tambah BP</button>
      </div>

      <div className="grid gap-3 border-t border-border pt-4">
        <div className="flex items-center gap-3 flex-wrap">
          <span className={EYEBROW}>Load Profile</span>
          <Segmented label="Cara mulai VU" value={rampType} onChange={(v) => setForm((f) => ({ ...f, rampType: v }))}
            options={[['simultan', 'Simultan', 'Semua VU mulai bersamaan'], ['bertahap', 'Bertahap', 'Tambah N VU tiap interval (gaya LoadRunner)']]} />
          <span className="text-[11.5px] text-faint">Hanya dipakai mode loadtest.</span>
        </div>
        <div className="grid grid-cols-[repeat(auto-fit,minmax(130px,1fr))] gap-3">
          {rampType === 'bertahap' && numberField('Ramp Step (VU)', 'rampStep', { min: 1, step: 1 })}
          {rampType === 'bertahap' && numberField('Interval (menit)', 'rampInterval')}
          {numberField('Hold (menit)', 'holdDuration')}
          {percent && numberField('Total VUs', 'totalVus', { min: 1, step: 1, placeholder: 'wajib' })}
        </div>
      </div>
      <LoadProfile {...scenario.loadConfig} total={totalVusOf(scenario)} />
    </div>
  );
}
