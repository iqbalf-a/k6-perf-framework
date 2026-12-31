/* Logika form scenario (tanpa React) — dipakai Edit Scenario & Scenario Generator. */
import { allocateVus } from '../../../framework/core/loadModel.js'; // pembagian VU yang sama dengan engine
import { normalizeScenario } from '../../shared/scenario.js';
import { uid } from './ui.js';

export const comboOf = (c) => (c?.fn ? `${c.fn}|${c.importPath}` : '');
export const folderOfEntry = (c) => `${c.channel}/${c.bp}`;
export const listFolders = (catalog) => [...new Set(catalog.map(folderOfEntry))];
export const scriptOptions = (catalog, folder) => catalog.filter((c) => folderOfEntry(c) === folder)
  .map((c) => ({ value: comboOf(c), label: `${c.importPath.split('/').pop()} · ${c.fn}` }));

// Folder BP = "<channel>/<bp>", diambil dari importPath ../scripts/<channel>/<bp>/<file>.
export const folderOf = (importPath) => /scripts\/([^/]+\/[^/]+)\//.exec(importPath || '')?.[1] || '';

const num = (v) => Number(v) || 0;
export const sum = (values) => Math.round(values.reduce((s, v) => s + num(v), 0) * 100) / 100;

export const emptyForm = () => ({
  mode: 'users', bps: [], rampType: 'bertahap',
  loadConfig: { rampStep: 1, rampInterval: 1, holdDuration: 5, totalVus: '' },
});

/* Hasil parseScenarioSource (server) → isi form. */
export function formFromDetail({ bps = [], loadConfig }) {
  const mode = bps.some((b) => b.percent != null) ? 'percent' : 'users';
  const lc = loadConfig || {};
  return {
    mode,
    rampType: lc.rampStep === 0 ? 'simultan' : 'bertahap',
    bps: bps.map((b) => ({
      key: uid(), name: b.name, fn: b.fn, importPath: b.importPath, folder: folderOf(b.importPath),
      value: (mode === 'percent' ? b.percent : b.users) ?? 0, thinkTime: b.thinkTime ?? 0,
    })),
    loadConfig: {
      rampStep: lc.rampStep || 1, rampInterval: lc.rampInterval ?? 1,
      holdDuration: lc.holdDuration ?? 5, totalVus: lc.totalVus ?? '',
    },
  };
}

/* Ganti cara alokasi tanpa mengubah pembagian bebannya. */
export function switchMode(form, mode) {
  const values = form.bps.map((b) => num(b.value));
  const total = sum(values);
  const next = mode === 'percent' ? allocateVus(values, 100) : allocateVus(values, num(form.loadConfig.totalVus) || 100);
  return {
    ...form, mode,
    bps: form.bps.map((b, i) => ({ ...b, value: next[i] })),
    loadConfig: mode === 'percent' ? { ...form.loadConfig, totalVus: total || form.loadConfig.totalVus } : form.loadConfig,
  };
}

export const newBp = (form) => ({
  key: uid(), name: '', fn: '', importPath: '', folder: '', value: form.mode === 'percent' ? 50 : 1, thinkTime: 1,
});

export function pickFolder(catalog, folder) {
  const scripts = catalog.filter((c) => folderOfEntry(c) === folder);
  // Folder dengan satu script langsung terpilih; selain itu user memilih sendiri.
  const c = scripts.length === 1 ? scripts[0] : null;
  return { folder, fn: c?.fn || '', importPath: c?.importPath || '', name: folder.split('/')[1] || '' };
}

/* Isi form → struktur bersih yang dikirim ke server / dipakai preview. */
export const toScenario = (form) => normalizeScenario({
  ...form,
  loadConfig: { ...form.loadConfig, rampStep: form.rampType === 'simultan' ? 0 : Math.max(1, num(form.loadConfig.rampStep)) },
});

export const totalVusOf = ({ mode, bps, loadConfig }) => (mode === 'percent' ? num(loadConfig?.totalVus) : sum(bps.map((b) => b.value)));

export function validateScenario({ mode, bps, loadConfig }) {
  if (bps.length === 0) return 'Tambahkan minimal 1 BP.';
  if (bps.some((b) => !b.fn || !b.importPath)) return 'Ada BP yang script-nya belum dipilih.';
  if (!bps.some((b) => b.value > 0)) return 'Semua BP beralokasi 0. Isi minimal satu.';
  if (mode === 'percent' && !(loadConfig.totalVus > 0)) return 'Total VUs wajib diisi untuk alokasi persentase.';
  return null;
}
