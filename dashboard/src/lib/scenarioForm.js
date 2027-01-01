/* Scenario form logic (without React), used by the Scenario module. */
import { allocateVus, MAX_GROUPS, schedulePoints, vuGroups } from '../../../framework/core/loadModel.js'; // same formulas as the engine
import { modeOf, normalizeScenario } from '../../shared/scenario.js';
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

/* '300/m' ↔ { rate: 300, rateUnit: 'm' } */
export const RATE_UNITS = [['s', 'per second'], ['m', 'per minute'], ['h', 'per hour']];
const rateForm = (text) => { const [rate, rateUnit] = text ? text.split('/') : ['', 'm']; return { rate, rateUnit }; };
const fromRate = ({ rate, rateUnit }) => (num(rate) > 0 ? `${num(rate)}/${rateUnit}` : '');

// mode: 'users' | 'percent' | 'group' (value = VUs | share | turns per round; a group is one set of VUs for all BPs)
// own: every BP has its own schedule (bp.schedule); false only for a group, and for files with one schedule for all BPs · byRate: a target rate instead of pacing · sla: limits as typed, per transaction
export const emptyForm = () => ({ mode: 'users', own: true, byRate: false, bps: [], loadConfig: { ...timingForm({}), totalVus: '' }, sla: {} });

/* Result of parseScenarioSource (server) → form content. */
export function formFromDetail({ bps = [], loadConfig, sla = {} }) {
  const mode = modeOf(bps), own = bps.length === 0 || bps.some((b) => b.schedule), byRate = bps.some((b) => b.rate);
  const lc = loadConfig || {};
  return {
    mode, own, byRate, sla,
    bps: bps.map((b) => ({
      key: uid(), name: b.name, fn: b.fn, importPath: b.importPath,
      value: (mode === 'group' ? b.weight : mode === 'percent' ? b.percent : b.users) ?? 0, thinkTime: b.thinkTime ?? 0, pacing: b.pacing || '', ...rateForm(b.rate),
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

/* Pacing <-> target rate, converted where it is filled in. vus = VUs per BP. */
export function setByRate(form, byRate, vus) {
  const round = (v) => Math.round(v * 100) / 100, perMinute = { s: 60, m: 1, h: 1 / 60 };
  return {
    ...form, byRate,
    bps: form.bps.map((b, i) => (byRate
      ? { ...b, pacing: '', rateUnit: 'm', rate: num(b.pacing) > 0 && vus[i] ? round((vus[i] * 60) / num(b.pacing)) : '' }
      : { ...b, rate: '', pacing: num(b.rate) > 0 && vus[i] ? round((vus[i] * 60) / (num(b.rate) * perMinute[b.rateUnit])) : '' })),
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

/* One group of VUs for all BPs <-> VUs per BP. A group starts with one turn for each BP. vus = VUs per
   BP now, all together the size of the group. */
export function setGroup(form, group, vus) {
  const total = sum(vus) || num(form.loadConfig.totalVus) || Math.max(1, form.bps.length);
  if (group) {
    const plain = setOwn(form.byRate ? setByRate(form, false, vus) : form, false);
    return { ...plain, mode: 'group', bps: plain.bps.map((b) => ({ ...b, value: 1 })), loadConfig: { ...plain.loadConfig, totalVus: total } };
  }
  const users = allocateVus(form.bps.map((b) => b.value), num(form.loadConfig.totalVus));
  return setOwn({ ...form, mode: 'users', bps: form.bps.map((b, i) => ({ ...b, value: users[i] })) }, true);
}

/* c = one row of /api/bp-catalog */
export function addBp(form, c) {
  const names = form.bps.map((b) => b.name);
  let name = c.bp;
  for (let i = 2; names.includes(name); i++) name = `${c.bp}_${i}`;
  const value = form.mode !== 'percent' ? 1 : form.bps.length ? 0 : 100;
  return { ...form, bps: [...form.bps, { key: uid(), name, fn: c.fn, importPath: c.importPath, value, thinkTime: 1, pacing: '', rate: '', rateUnit: 'm', schedule: form.own ? timingForm({}) : null }] };
}

/* Form content → the clean structure sent to the server / used by the preview. */
export const toScenario = (form) => normalizeScenario({
  ...form,
  bps: form.bps.map((b) => ({ ...b, rate: fromRate(b), schedule: form.own ? fromTiming(b.schedule) : null })),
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
  if (mode !== 'users' && !(loadConfig.totalVus > 0)) return 'Total VUs is not set.';
  const groups = ownGroups({ mode, bps, loadConfig });
  if (groups > MAX_GROUPS) return `The schedules need ${groups} steps, more than ${MAX_GROUPS}. Start or stop more VUs per step.`;
  return null;
}
