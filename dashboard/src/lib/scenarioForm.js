/* Scenario form logic (without React), used by the Scenario module. */
import { allocateVus, MAX_GROUPS, schedulePoints, vuGroups } from '../../../framework/core/loadModel.js'; // same formulas as the engine
import { normalizeScenario } from '../../shared/scenario.js';
import { uid } from './ui.js';

// BP folder = "<channel>/<bp>", taken from importPath ../scripts/<channel>/<bp>/<file>.
export const folderOf = (importPath) => /scripts\/([^/]+\/[^/]+)\//.exec(importPath || '')?.[1] || '';

const num = (v) => Number(v) || 0;
export const sum = (values) => Math.round(values.reduce((s, v) => s + num(v), 0) * 100) / 100;

/* Fields of one schedule, used for loadConfig and for a BP with its own schedule. */
const timingForm = (lc) => ({
  startAfter: lc.startAfter ?? 0,
  rampType: lc.rampStep === 0 ? 'simultaneous' : 'stepped', rampStep: lc.rampStep || 1, rampInterval: lc.rampInterval ?? 1,
  holdDuration: lc.holdDuration ?? 5,
  downType: lc.rampDownStep > 0 ? 'stepped' : 'simultaneous', rampDownStep: lc.rampDownStep || 1, rampDownInterval: lc.rampDownInterval ?? 1,
});
const fromTiming = ({ rampType, downType, ...f }) => ({
  ...f,
  rampStep: rampType === 'simultaneous' ? 0 : Math.max(1, num(f.rampStep)),
  rampDownStep: downType === 'simultaneous' ? 0 : Math.max(1, num(f.rampDownStep)),
});

// own: every BP has its own schedule (bp.schedule) · sla: limits as typed, per transaction
export const emptyForm = () => ({ mode: 'users', own: false, bps: [], loadConfig: { ...timingForm({}), totalVus: '' }, sla: {} });

/* Result of parseScenarioSource (server) → form content. */
export function formFromDetail({ bps = [], loadConfig, sla = {} }) {
  const mode = bps.some((b) => b.percent != null) ? 'percent' : 'users', own = bps.some((b) => b.schedule);
  const lc = loadConfig || {};
  return {
    mode, own, sla,
    bps: bps.map((b) => ({
      key: uid(), name: b.name, fn: b.fn, importPath: b.importPath,
      value: (mode === 'percent' ? b.percent : b.users) ?? 0, thinkTime: b.thinkTime ?? 0, pacing: b.pacing || '',
      schedule: own ? timingForm({ ...lc, ...b.schedule }) : null,
    })),
    loadConfig: { ...timingForm(lc), totalVus: lc.totalVus ?? '' },
  };
}

/* One schedule for all BPs <-> a schedule per BP. Each BP starts with its share of the shared
   ramp, so the load stays about the same until something is changed. */
export function setOwn(form, own) {
  if (!own) return { ...form, own, bps: form.bps.map((b) => ({ ...b, schedule: null })) };
  const values = form.bps.map((b) => num(b.value)), total = values.reduce((a, b) => a + b, 0) || 1, lc = form.loadConfig;
  const share = (step, v) => Math.max(1, Math.ceil((num(step) * v) / total - 1e-9));
  return { ...form, own, bps: form.bps.map((b, i) => ({ ...b, schedule: { ...timingForm({}), ...lc, totalVus: undefined, startAfter: 0, rampStep: share(lc.rampStep, values[i]), rampDownStep: share(lc.rampDownStep, values[i]) } })) };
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
  return { ...form, bps: [...form.bps, { key: uid(), name, fn: c.fn, importPath: c.importPath, value, thinkTime: 1, pacing: '', schedule: form.own ? timingForm({}) : null }] };
}

/* Form content → the clean structure sent to the server / used by the preview. */
export const toScenario = (form) => normalizeScenario({
  ...form,
  bps: form.bps.map((b) => ({ ...b, schedule: form.own ? fromTiming(b.schedule) : null })),
  loadConfig: fromTiming(form.loadConfig),
});

/* k6 scenarios needed when BPs have their own schedule, see ownSchedules() in the engine. */
function ownGroups({ mode, bps, loadConfig }) {
  const users = mode === 'percent' ? allocateVus(bps.map((b) => b.value), loadConfig.totalVus) : bps.map((b) => b.value);
  return bps.reduce((n, b, i) => n + (b.schedule ? vuGroups(schedulePoints(b.schedule, users[i])).length : 0), 0);
}

export function validateScenario({ mode, bps, loadConfig }) {
  if (bps.length === 0) return 'Add at least 1 BP.';
  if (bps.some((b) => !b.fn || !b.importPath)) return 'Some BPs have no script selected.';
  if (!bps.some((b) => b.value > 0)) return 'Every BP is allocated 0. Set at least one.';
  if (mode === 'percent' && !(loadConfig.totalVus > 0)) return 'Total VUs is required for percentage allocation.';
  const groups = ownGroups({ mode, bps, loadConfig });
  if (groups > MAX_GROUPS) return `The schedules need ${groups} steps, more than ${MAX_GROUPS}. Start or stop more VUs per step.`;
  return null;
}
