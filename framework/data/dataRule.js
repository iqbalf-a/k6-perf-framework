// ─────────────────────────────────────────────────────────────────────────────
// CSV row rules: PURE functions (no k6 import), used by the engine during a run and by
// the dashboard to compute whether there are enough rows, so the results agree.
//
//   dataRule: { next: 'unique', update: 'iteration', end: 'abort' }
//
// Equivalents in LoadRunner VuGen (Parameter window):
//   next   Select next row      : unique | sequential | random
//   update Update value on      : once | iteration
//   end    When out of values   : abort | cycle | last
//
// One rule applies to the whole row, not per column, so the username and password
// always come from the same row.
// ─────────────────────────────────────────────────────────────────────────────

export const RULE_VALUES = {
    next:   ['unique', 'sequential', 'random'],
    update: ['once', 'iteration'],
    end:    ['abort', 'cycle', 'last'],
};

// Complete & check the rule. Without dataRule: one fixed row per VU.
export function toRule(rule) {
    if (rule === undefined || rule === null) return { next: 'unique', update: 'once', end: 'abort' };
    if (typeof rule !== 'object') throw new Error("dataRule must be an object, e.g. { next: 'unique', update: 'iteration' }");
    for (const [key, value] of Object.entries(rule)) {
        if (!RULE_VALUES[key]) throw new Error(`Unknown dataRule.${key}. Options: ${Object.keys(RULE_VALUES).join(', ')}`);
        if (value !== undefined && !RULE_VALUES[key].includes(value)) throw new Error(`Unknown dataRule.${key} = '${value}'. Options: ${RULE_VALUES[key].join(', ')}`);
    }
    const next = rule.next ?? 'unique';
    return { next, update: rule.update ?? 'once', end: rule.end ?? (next === 'unique' ? 'abort' : 'cycle') };
}

export const isDefaultRule = (r) => r.next === 'unique' && r.update === 'once' && r.end === 'abort';

// Each VU's share of rows. Unique + iteration: the file is divided evenly, so no row is
// ever used by two VUs. The remainder is not used, same as LoadRunner.
export function rowsPerVu({ next, update }, rows, vus) {
    if (next !== 'unique') return rows;
    return update === 'once' ? 1 : Math.max(1, Math.floor(rows / Math.max(1, vus)));
}

// Row for one iteration.
//   vu   : VU order within its BP, starting at 0   vus  : number of VUs of that BP
//   turn : iteration number, starting at 0         skip : start from this row (test from the dashboard)
// → row index, 'short' (fewer rows than VUs), or 'done' (this VU's share is used up)
export function pickRow(rule, { rows, vu = 0, vus = 1, turn = 0, skip = 0, random = Math.random }) {
    const { next, update, end } = rule;
    if (next === 'random') return Math.min(rows - 1, Math.floor(random() * rows));

    const unique = next === 'unique', step = (update === 'iteration' ? turn : 0) + skip;
    if (unique && vu >= rows) {
        if (end === 'abort') return 'short';
        return end === 'last' ? rows - 1 : vu % rows;
    }
    const size = unique && update === 'once' ? rows : rowsPerVu(rule, rows, vus);
    const first = !unique ? 0 : update === 'once' ? vu : vu * size;
    if (step < size) return first + step;
    if (end === 'abort') return 'done';
    return first + (end === 'last' ? size - 1 : step % size);
}
