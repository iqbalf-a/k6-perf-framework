// Unit tests for CSV row rules. Run: npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import { isDefaultRule, pickRow, rowsPerVu, toRule } from '../framework/data/dataRule.js';
import { parseCSV } from '../framework/utils/csv.js';
import { coverage, writeRule } from '../dashboard/src/lib/dataRule.js';
import { csvUses } from '../dashboard/src/lib/params.js';
import { parseScript, setCsv } from '../dashboard/src/lib/scriptTree.js';

// Rows (starting at 1) used by each VU over several iterations.
const plan = (rule, rows, vus, turns) => Array.from({ length: vus }, (_, vu) => Array.from({ length: turns }, (_, turn) => {
    const r = pickRow(toRule(rule), { rows, vu, vus, turn });
    return typeof r === 'number' ? r + 1 : r;
}));

test('toRule: defaults, completion, and invalid rules', () => {
    assert.ok(isDefaultRule(toRule()));
    assert.ok(isDefaultRule(toRule({})));
    assert.deepEqual(toRule({ next: 'sequential', update: 'iteration' }), { next: 'sequential', update: 'iteration', end: 'cycle' });
    assert.equal(toRule({ update: 'iteration' }).end, 'abort');
    assert.throws(() => toRule({ next: 'shuffle' }), /unique, sequential, random/);
    assert.throws(() => toRule({ nxt: 'unique' }), /next, update, end/);
    assert.throws(() => toRule('unique'), /object/);
});

test('unique: no row is ever used by two VUs', () => {
    assert.deepEqual(plan({ update: 'once' }, 5, 3, 2), [[1, 1], [2, 2], [3, 3]]);
    assert.deepEqual(plan({ update: 'iteration' }, 7, 3, 3), [[1, 2, 'done'], [3, 4, 'done'], [5, 6, 'done']]);
    assert.deepEqual(plan({ update: 'iteration', end: 'cycle' }, 6, 2, 4), [[1, 2, 3, 1], [4, 5, 6, 4]]);
    assert.deepEqual(plan({ update: 'iteration', end: 'last' }, 6, 2, 4), [[1, 2, 3, 3], [4, 5, 6, 6]]);
    const used = plan({ update: 'iteration' }, 1000, 7, 142).flat();
    assert.equal(new Set(used).size, used.length);
});

test('unique with fewer rows than VUs', () => {
    assert.deepEqual(plan({ update: 'iteration' }, 2, 3, 2), [[1, 'done'], [2, 'done'], ['short', 'short']]);
    assert.deepEqual(plan({ update: 'once', end: 'cycle' }, 2, 3, 2), [[1, 1], [2, 2], [1, 1]]);
    assert.deepEqual(plan({ update: 'iteration', end: 'last' }, 2, 4, 1), [[1], [2], [2], [2]]);
});

test('sequential: every VU starts at the first row', () => {
    assert.deepEqual(plan({ next: 'sequential', update: 'iteration' }, 3, 2, 4), [[1, 2, 3, 1], [1, 2, 3, 1]]);
    assert.deepEqual(plan({ next: 'sequential', update: 'once' }, 3, 2, 2), [[1, 1], [1, 1]]);
    assert.deepEqual(plan({ next: 'sequential', update: 'iteration', end: 'abort' }, 2, 1, 3), [[1, 2, 'done']]);
});

test('random always stays within the file', () => {
    const rule = toRule({ next: 'random', update: 'iteration' });
    assert.deepEqual([0, 0.5, 0.999999, 1].map((v) => pickRow(rule, { rows: 4, random: () => v })), [0, 2, 3, 3]);
});

test('test from a specific row', () => {
    const at = (rule, turn) => pickRow(toRule(rule), { rows: 5, turn, skip: 2 });
    assert.deepEqual([0, 1, 2, 3].map((t) => at({ update: 'iteration' }, t)), [2, 3, 4, 'done']);
    assert.deepEqual([0, 1].map((t) => at({ next: 'sequential' }, t)), [2, 2]);
    assert.equal(at({ end: 'cycle' }, 4), 2);
});

test('share per VU', () => {
    assert.equal(rowsPerVu(toRule({ update: 'iteration' }), 100, 30), 3);
    assert.equal(rowsPerVu(toRule(), 100, 30), 1);
    assert.equal(rowsPerVu(toRule({ next: 'random' }), 100, 30), 100);
});

test('tab-separated .dat file', () => {
    assert.deepEqual(parseCSV('user\tcity\r\nbudi\tBandung, Jabar\r\nani\t\r\n'), [{ user: 'budi', city: 'Bandung, Jabar' }, { user: 'ani', city: '' }]);
});

const ruleOf = (code) => { const { rule, custom } = csvUses(code)[0]; return { rule, custom }; };
const SCRIPT = `import { runScript, loadCSV } from '../../../../framework/index.js';

const dataset = loadCSV(import.meta.resolve('./A_data.csv'));

export function A() {
    runScript({ dataset, name: 'A', fn: (data, session) => {
    }});
}
`;
const root = (src) => parseScript(src).roots[0];

test('the rule is read from & written to the script', () => {
    assert.ok(isDefaultRule(ruleOf(SCRIPT).rule));
    const each = writeRule(SCRIPT, root(SCRIPT).object, { next: 'unique', update: 'iteration' });
    assert.match(each, /dataRule: \{ next: 'unique', update: 'iteration', end: 'abort' \}/);
    assert.deepEqual(ruleOf(each), { rule: { next: 'unique', update: 'iteration', end: 'abort' }, custom: false });
    const random = writeRule(each, root(each).object, { next: 'random', update: 'once' });
    assert.match(random, /dataRule: \{ next: 'random', update: 'once' \}/);
    assert.equal(writeRule(random, root(random).object, { next: 'unique', update: 'once', end: 'abort' }), SCRIPT);   // default: not written
    assert.equal(ruleOf(each.replace("'unique'", 'choice')).custom, true);
    assert.equal(ruleOf(each.replace("'unique'", "'shuffle'")).custom, true);
    assert.ok(!/dataRule|dataset/.test(setCsv(each, root(each), false)));
});

test('whether there are enough rows', () => {
    const fit = (rule, o) => { const c = coverage(toRule(rule), { rows: 100, vus: 10, ...o }); return [c.ok, c.text, c.note || '']; };
    assert.deepEqual(fit(undefined, {}), [true, '100 rows for 10 VUs', '']);
    assert.deepEqual(fit(undefined, { rows: 5 }), [false, 'contains 5 rows, needs 10', '']);
    assert.equal(fit(undefined, { rows: 5, wraps: true })[0], true);
    assert.deepEqual(fit({ end: 'cycle' }, { rows: 5 }), [null, '5 rows shared by 10 VUs', '']);
    assert.deepEqual(fit({ update: 'iteration' }, { minutes: 5 }), [null, '10 rows per VU', 'Enough if one iteration takes at least 30 s.']);
    assert.equal(fit({ update: 'iteration' }, { minutes: 1 })[0], true);
    assert.deepEqual(fit({ update: 'iteration' }, { minutes: 5, pacing: 30 }), [true, '10 rows per VU', '']);   // 10 iterations in 5 minutes
    assert.equal(fit({ update: 'iteration' }, { minutes: 5, pacing: 20 })[0], null);
    assert.equal(fit({ update: 'iteration' }, { rows: 5, wraps: true })[0], false);
    assert.deepEqual(fit({ update: 'iteration' }, { vus: 1, rows: 3, iterations: 5 }), [null, '3 rows per VU, not enough for 5 iterations', '']);
    assert.deepEqual(fit({ update: 'iteration', end: 'cycle' }, { minutes: 60 }), [true, '10 rows per VU, then repeating', '']);
    assert.equal(fit({ next: 'sequential', update: 'iteration' }, { vus: 1000 })[0], true);
    assert.equal(fit({ next: 'random' }, { rows: 0 })[0], false);
});
