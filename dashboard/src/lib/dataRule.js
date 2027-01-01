/* CSV row rules in the UI: reads & writes runScript({ dataRule }), and computes whether there are
   enough rows. The rules themselves are in framework/data/dataRule.js. */
import { isDefaultRule, rowsPerVu, toRule } from '../../../framework/data/dataRule.js';
import { fmtN, plural } from './format.js';
import { setProp } from './scriptTree.js';

/* Rule of one runScript. custom = written as code, cannot be changed in the fields. */
export function readRule(object) {
  const it = object.items.find((i) => i.key === 'dataRule');
  if (!it) return { rule: toRule(), custom: false };
  try {
    const inner = it.value.source.trim().replace(/^\{|\}$/g, '').split(',').map((p) => p.trim()).filter(Boolean);
    const given = Object.fromEntries(inner.map((p) => { const m = /^(\w+)\s*:\s*((['"`])\w+\3)$/.exec(p); if (!m) throw new Error(); return [m[1], m[2].slice(1, -1)]; }));
    return { rule: toRule(given), custom: false };
  } catch { return { rule: toRule(), custom: true }; }
}
/* end is only written when it applies; the default rule = no dataRule. */
export const writeRule = (src, object, rule) => {
  const full = toRule(rule);
  const text = `{ next: '${full.next}', update: '${full.update}'${runsOut(full) ? `, end: '${full.end}'` : ''} }`;
  return setProp(src, object, 'dataRule', isDefaultRule(full) ? null : text);
};

/* Can the rows run out? */
export const runsOut = ({ next, update }) => next === 'unique' || (next === 'sequential' && update === 'iteration');

const END = { abort: 'that VU stops', cycle: 'it returns to its first row', last: 'it keeps using its last row' };
export function describeRule(rule) {
  const { next, update, end } = rule, each = update === 'iteration';
  if (next === 'random') return each ? 'Each iteration uses a random row. Two VUs can use the same row.' : 'Each VU picks one random row and keeps using it. Two VUs can use the same row.';
  if (next === 'sequential') return each ? `All VUs start at row 1 and move one row forward every iteration. After the last row, ${END[end]}.` : 'All VUs keep using row 1.';
  if (each) return `Rows are divided evenly among the VUs. Each VU moves one row forward every iteration, and no row is used by two VUs. When its share runs out, ${END[end]}.`;
  return `Each VU keeps one row: VU 1 uses row 1, VU 2 uses row 2. ${{ abort: 'The test stops if there are not enough rows.', cycle: 'If there are not enough rows, they are reused in turn.', last: 'If there are not enough rows, the remaining VUs use the last row.' }[end]}`;
}

const TIGHT = 10;   // seconds per iteration; above this the data most likely runs out before the test ends
const long = (sec) => (sec >= 90 ? `${Number((sec / 60).toFixed(1))} min` : `${Number(sec.toFixed(1))} s`);

/* Are there enough rows? minutes = test duration (null = unknown), iterations = testhit iterations.
   pacing = seconds from one iteration to the next (0 = none).
   wraps = testhit/spike mode, which reuses rows in turn when the rule is the default.
   → { ok: true | false (the test fails) | null (needs attention), need: minimum number of rows, label, text, note } */
export function coverage(rule, { rows, vus, minutes = null, iterations = null, pacing = 0, wraps = false }) {
  const n = plural(rows, 'row'), each = rule.update === 'iteration';
  if (rows === 0) return { ok: false, need: 1, label: 'no rows yet', text: 'This file has no data yet.' };
  if (rule.next !== 'unique' && !(rule.next === 'sequential' && each && rule.end === 'abort')) {
    return { ok: true, need: 1, label: 'enough for any number of VUs', text: `${n}, ${rule.next === 'random' ? 'picked at random' : each ? 'used in sequence by all VUs' : 'all VUs use row 1'}` };
  }
  const shared = isDefaultRule(rule) && wraps;
  if (rule.next === 'unique' && rows < vus && !shared) {
    return rule.end === 'abort'
      ? { ok: false, need: vus, label: `${fmtN(vus - rows)} short for ${plural(vus, 'VU')}`, text: `contains ${n}, needs ${fmtN(vus)}` }
      : { ok: null, need: vus, label: `${fmtN(vus - rows)} short for ${plural(vus, 'VU')}`, text: `${n} shared by ${plural(vus, 'VU')}` };
  }
  if (!each) return { ok: true, need: shared ? 1 : vus, label: vus ? `enough for ${plural(vus, 'VU')}` : '', text: shared || !vus ? n : `${n} for ${plural(vus, 'VU')}` };

  const each1 = rowsPerVu(rule, rows, vus), share = `${plural(each1, 'row')} per VU`;
  if (rule.end !== 'abort') return { ok: true, need: vus, label: share, text: `${share}, then ${rule.end === 'cycle' ? 'repeating' : 'stays on the last row'}` };
  const needed = minutes ? (minutes * 60) / each1 : 0, least = needed > pacing ? needed : 0;   // seconds per iteration
  const few = iterations !== null ? each1 < Math.ceil(iterations / Math.max(1, vus)) : least > TIGHT;
  return { ok: few ? null : true, need: vus, label: share, text: `${share}${!least && few ? `, not enough for ${plural(iterations, 'iteration')}` : ''}`, note: least ? `Enough if one iteration takes at least ${long(least)}.` : '' };
}
