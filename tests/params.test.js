import test from 'node:test';
import assert from 'node:assert/strict';
import { formatDate, moveDate } from '../framework/utils/dateHelper.js';
import { attachParams, checkParam } from '../framework/data/params.js';
import { addParams, csvUses, readParams, removeParam, renameParam, sampleOf, sessionValues, setParam } from '../dashboard/src/lib/params.js';
import { parseScript } from '../dashboard/src/lib/scriptTree.js';
import { moduleError } from '../dashboard/src/lib/scriptTemplate.js';

const at = new Date(2026, 2, 5, 7, 9, 57, 42);   // March 5, 2026 07:09:57.042

test('formatDate: free format, MM is read as minutes next to an hour', () => {
    const f = (format) => formatDate(at, format);
    assert.equal(f('uniqHHMMSS'), 'uniq070957');
    assert.equal(f('YYYYMMDDHHMMSS'), '20260305070957');
    assert.equal(f('YYYYMMDDHHmmss'), '20260305070957');
    assert.equal(f('yyyy-MM-dd hh:mm'), '2026-03-05 07:09');
    assert.equal(f('HHmmssSSS'), '070957042');
    assert.equal(f('MMSS'), '0957');
    assert.equal(f('DD MMMM YY'), '05 March 26');
    assert.equal(f('YYYY-MM-DDTHH:mm:ss+07:00'), '2026-03-05T07:09:57+07:00');
    assert.equal(f('[ADD]-DD'), 'ADD-05');
    assert.equal(f('EPOCH_MS'), String(at.getTime()));
    assert.equal(f('START_OF_DAY_TZ'), '2026-03-05T00:00:00+07:00');
});

test('moveDate: months do not overflow', () => {
    assert.equal(formatDate(moveDate(new Date(2026, 0, 31), 1, 'month'), 'YYYY-MM-DD'), '2026-02-28');
    assert.equal(formatDate(moveDate(new Date(2024, 1, 29), 1, 'year'), 'YYYY-MM-DD'), '2025-02-28');
    assert.equal(formatDate(moveDate(at, -8, 'hour'), 'YYYY-MM-DD HH:mm'), '2026-03-04 23:09');
});

test('attachParams: when values change', () => {
    const memory = {}, params = {
        once: { type: 'number', min: 1, max: 1e9, update: 'once' }, seq: { type: 'list', values: ['a', 'b'], next: 'sequential' },
        each: { type: 'list', values: ['x', 'y', 'z'], next: 'sequential', update: 'use' }, vu: { type: 'vuser', digits: 4 }, it: { type: 'iteration' },
        ref: { type: 'text', value: 'INV-{vu}-{seq}-{other}' }, mixed: { type: 'text', value: '{each}!' },
    };
    const run = (iteration) => { const d = { column: 'K1' }; const live = attachParams(d, params, { vu: 7, iteration, memory }); return { d, live }; };
    const a = run(1), b = run(2), c = run(3);
    assert.deepEqual([a.d.seq, a.d.seq, b.d.seq, c.d.seq], ['a', 'a', 'b', 'a']);
    assert.equal(a.d.once, c.d.once);
    assert.deepEqual([a.d.each, a.d.each, b.d.each, b.d.mixed], ['x', 'y', 'z', 'x!']);
    assert.deepEqual(a.live, ['each', 'mixed']);
    assert.deepEqual([b.d.ref, b.d.it, b.d.column], ['INV-0007-b-{other}', 2, 'K1']);
});

test('attachParams: mistakes are reported clearly', () => {
    const run = (params, target = {}) => () => attachParams(target, params, { vu: 1, iteration: 1, memory: {} });
    assert.throws(run({ a: { type: 'text', value: 'x' } }, { a: 1 }), /a: this name is already used by a CSV column/);
    assert.throws(run({ a: { type: 'clock' } }), /parameter a: unknown type 'clock'/);
    assert.throws(run({ a: { type: 'time', format: 'uniq' } }), /contains no date or time/);
    assert.throws(run({ a: { type: 'uuid', prefix: 'x' } }), /unknown 'prefix'/);
    assert.throws(() => checkParam({ type: 'csv', column: 'a' }), /file must be/);
    assert.throws(run({ a: { type: 'text', value: '{b}' }, b: { type: 'text', value: '{a}' } }), /a: its content refers to itself \(a → b → a\)/);
});

const SRC = `import { runScript, transaction, api } from '../../../../framework/index.js';
import { parameter } from '../parameter.config.js';

export function A() {
    runScript({ name: 'A', parameter,
    fn: (data, session) => {
        transaction('A_01', () => {
            api({ url: \`/x?t=\${data.date}\`, method: 'POST', body: { t: data['date'], k: data.code }, extract: [{ name: 'token', type: 'jsonpath', path: '$.t' }] });
        });
        session.counter = 1;
    }});
}
`;
const names = (code) => readParams(code, parseScript(code).roots[0]).map((p) => p.name);

test('params in code: add, change, rename, delete', () => {
    let code = addParams(SRC, '0', [['date', { type: 'time', format: 'uniqHHMMSS', offset: 0, unit: 'day' }]]);
    assert.match(code, /parameter,\n    params: \{\n        date: \{ type: 'time', format: 'uniqHHMMSS' \},\n    \},\n    fn:/);
    code = addParams(code, '0', [['content', { type: 'text', value: "it's {date}" }], ['qty', { type: 'number', min: -5, max: 5, update: 'use' }]]);
    assert.deepEqual(names(code), ['date', 'content', 'qty']);
    assert.deepEqual(readParams(code, parseScript(code).roots[0]).map((p) => p.def)[2], { type: 'number', min: -5, max: 5, update: 'use' });
    assert.throws(() => addParams(code, '0', [['date', { type: 'uuid' }]]), /already in use/);

    code = renameParam(code, '0', 'date', 'time');
    assert.match(code, /\$\{data\.time\}/); assert.match(code, /data\['time'\]/); assert.match(code, /it\\'s \{time\}/);
    code = setParam(code, '0', 'time', { type: 'time', format: 'YYYY', offset: -1, unit: 'year' });
    assert.match(code, /time: \{ type: 'time', format: 'YYYY', offset: -1, unit: 'year' \}/);
    assert.equal(moduleError(code), null);
    assert.throws(() => setParam(code, '0', 'content', { type: 'text', value: '{content}' }), /refers to itself/);
    for (const n of names(code)) code = removeParam(code, '0', n);
    assert.equal(code, SRC.replaceAll('date', 'time'));
});

test('csv params: one rule per file, loadCSV is added & removed along with them', () => {
    const csv = (column, more) => ({ type: 'csv', file: 'stock-items.csv', column, next: 'unique', update: 'iteration', ...more });
    let code = addParams(SRC, '0', [['code', csv('code')], ['price', csv('price')]]);
    assert.match(code, /const stockItems = loadCSV\(import\.meta\.resolve\('\.\/stock-items\.csv'\)\);/);
    assert.match(code, /code: \{ type: 'csv', file: stockItems, column: 'code', next: 'unique', update: 'iteration' \}/);
    code = setParam(code, '0', 'price', csv('price', { next: 'random', update: 'once' }));
    assert.deepEqual(csvUses(code), [{ file: 'stock-items.csv', main: false, rule: { next: 'random', update: 'once', end: 'cycle' }, custom: false, columns: ['code', 'price'] }]);
    code = removeParam(removeParam(code, '0', 'code'), '0', 'price');
    assert.ok(!code.includes('loadCSV(')); assert.ok(!code.includes('params'));
});

test('csvUses: dataset columns do not include parameters', () => {
    const code = addParams(SRC.replace('{ name:', '{ dataset, name:').replace('\n\nexport', "\n\nconst dataset = loadCSV(import.meta.resolve('./A_data.csv'));\n\nexport"), '0', [['date', { type: 'uuid' }]]);
    assert.deepEqual(csvUses(code).map((u) => [u.file, u.main, u.columns]), [['A_data.csv', true, ['code']]]);
});

test('sessionValues: from responses and from code', () => {
    const rows = sessionValues(SRC, parseScript(SRC));
    assert.deepEqual(rows.map((r) => [r.name, r.type, r.rule, r.tx ?? null]), [['token', 'jsonpath', '$.t', 'A_01'], ['counter', 'code', '', null]]);
});

test('sampleOf & parameters written as code', () => {
    assert.equal(sampleOf({ type: 'text', value: 'a-{b}-{c}' }, { b: 1 }), 'a-1-{c}');
    const code = SRC.replace('parameter,\n', "parameter, params: { a: { type: 'text', value: parameter.X }, b: make() },\n");
    assert.deepEqual(readParams(code, parseScript(code).roots[0]).map((p) => p.def), [null, null]);
});
