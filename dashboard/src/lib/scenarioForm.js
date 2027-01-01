/* Scenario form logic (without React), used by the Scenario module. */
import { allocateVus } from '../../../framework/core/loadModel.js'; // same VU allocation as the engine
import { normalizeScenario } from '../../shared/scenario.js';
import { uid } from './ui.js';

// BP folder = "<channel>/<bp>", taken from importPath ../scripts/<channel>/<bp>/<file>.
export const folderOf = (importPath) => /scripts\/([^/]+\/[^/]+)\//.exec(importPath || '')?.[1] || '';

const num = (v) => Number(v) || 0;
export const sum = (values) => Math.round(values.reduce((s, v) => s + num(v), 0) * 100) / 100;

export const emptyForm = () => ({
  mode: 'users', bps: [], rampType: 'stepped',
  loadConfig: { rampStep: 1, rampInterval: 1, holdDuration: 5, totalVus: '' },
});

/* Result of parseScenarioSource (server) → form content. */
export function formFromDetail({ bps = [], loadConfig }) {
  const mode = bps.some((b) => b.percent != null) ? 'percent' : 'users';
  const lc = loadConfig || {};
  return {
    mode,
    rampType: lc.rampStep === 0 ? 'simultaneous' : 'stepped',
    bps: bps.map((b) => ({
      key: uid(), name: b.name, fn: b.fn, importPath: b.importPath,
      value: (mode === 'percent' ? b.percent : b.users) ?? 0, thinkTime: b.thinkTime ?? 0,
    })),
    loadConfig: {
      rampStep: lc.rampStep || 1, rampInterval: lc.rampInterval ?? 1,
      holdDuration: lc.holdDuration ?? 5, totalVus: lc.totalVus ?? '',
    },
  };
}

/* Switch the allocation method without changing how the load is divided. */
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

/* c = one row of /api/bp-catalog */
export function addBp(form, c) {
  const names = form.bps.map((b) => b.name);
  let name = c.bp;
  for (let i = 2; names.includes(name); i++) name = `${c.bp}_${i}`;
  const value = form.mode !== 'percent' ? 1 : form.bps.length ? 0 : 100;
  return { ...form, bps: [...form.bps, { key: uid(), name, fn: c.fn, importPath: c.importPath, value, thinkTime: 1 }] };
}

/* Form content → the clean structure sent to the server / used by the preview. */
export const toScenario = (form) => normalizeScenario({
  ...form,
  loadConfig: { ...form.loadConfig, rampStep: form.rampType === 'simultaneous' ? 0 : Math.max(1, num(form.loadConfig.rampStep)) },
});


export function validateScenario({ mode, bps, loadConfig }) {
  if (bps.length === 0) return 'Add at least 1 BP.';
  if (bps.some((b) => !b.fn || !b.importPath)) return 'Some BPs have no script selected.';
  if (!bps.some((b) => b.value > 0)) return 'Every BP is allocated 0. Set at least one.';
  if (mode === 'percent' && !(loadConfig.totalVus > 0)) return 'Total VUs is required for percentage allocation.';
  return null;
}
