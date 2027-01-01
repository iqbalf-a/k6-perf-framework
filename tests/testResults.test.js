// Unit tests for script test results → script steps, extracts, and saving scenario code. Run: npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { readConfig, saveScenarioCode } from '../dashboard/lib/scriptFiles.js';
import { generateScenarioSource } from '../dashboard/shared/scenario.js';
import { moduleError } from '../dashboard/src/lib/scriptTemplate.js';
import { parseScript, walk } from '../dashboard/src/lib/scriptTree.js';
import { boundaryAt, matchCalls, matchIteration, nameFor, pathOf, tryExtract, variablesAt, wordBefore } from '../dashboard/src/lib/testResults.js';

const temp = (t) => { const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'k6-test-')); t.after(() => fs.rmSync(dir, { recursive: true })); return dir; };

test('sent requests are matched with their steps', () => {
    const { roots, error } = parseScript(`
import { runScript, transaction, api } from '../../../../framework/index.js';
export function BP001_X() {
    runScript({
        name: 'BP001_X',
        fn: (data, session) => {
            transaction('T1', () => { api({ method: 'POST', url: '/login' }); });
            transaction('T2', () => {
                api({ url: \`/item/\${session.id}\` });
                api({ url: \`/item/\${session.id}\` });
                api({ url: '/not-sent' });
            });
        },
    });
}
`);
    assert.equal(error ?? null, null);
    const call = (method, url, tx) => ({ method, url: `https://x.id${url}`, tx });
    // the third /item/9 comes from a loop: it goes to the first matching step.
    const got = matchCalls(roots, [call('POST', '/login', 'T1'), call('GET', '/item/7', 'T2'), call('GET', '/item/8', 'T2'), call('GET', '/item/9', 'T2'), call('GET', '/login', 'T1')]);
    const paths = [];
    walk(roots, (n) => { if (n.kind === 'api') paths.push(n.path); });
    assert.deepEqual(paths.map((p) => got.get(p)), [[0], [1, 3], [2], undefined]);
});

test('extract rules are tried against test responses', () => {
    const call = { resHeaders: { 'X-Id': 'h1' }, resBody: { body: '{"data":{"items":[{"x-id":5},{"x-id":6}]},"zero":0}' } };
    assert.equal(tryExtract({ type: 'json', rule: pathOf(['data', 'items', 1, 'x-id']) }, call), 6);
    assert.equal(tryExtract({ type: 'json', rule: '$.zero' }, call), 0);
    assert.equal(tryExtract({ type: 'json', rule: '$.no.such' }, call), undefined);
    assert.equal(tryExtract({ type: 'header', rule: 'x-id' }, call), 'h1');
    assert.equal(tryExtract({ type: 'regex', rule: '"x-id":(\\d)' }, call), '5');
    assert.deepEqual(tryExtract({ type: 'regex', rule: '"x-id":(\\d)', all: true }, call), ['5', '6']);
    assert.equal(tryExtract({ type: 'regex', rule: '(' }, call), undefined);
    assert.equal(tryExtract({ type: 'json', rule: '$.a' }, { resBody: { body: '{"a":1', truncated: true } }), undefined);
    assert.deepEqual([nameFor('x-request-id', []), nameFor('token', ['token', 'token2']), nameFor('2fa', []), nameFor('--', [])], ['xRequestId', 'token3', 'n2fa', 'value']);
});

test('syntax: export default forms used by k6 are accepted', () => {
    for (const code of ['export default function () { a(); }', 'export default function main() {}\nexport function setup() {}', 'export default () => {};', 'const f = 1;\nexport default f;', 'export default async function () {}']) assert.equal(moduleError(code), null, code);
    assert.ok(moduleError('export default function () {'));
    assert.ok(moduleError('export default function () {}\n)'));
});

test('scenario code is saved as is, conflicts are rejected, old content is backed up', (t) => {
    const dir = temp(t), file = path.join(dir, 'a.js');
    const code = `// note\nconst x = 1;\n${generateScenarioSource({ bps: [{ name: 'A', fn: 'A', importPath: '../scripts/c/A/A.js', users: 1, percent: null, thinkTime: 1 }], loadConfig: { rampStep: 1, rampInterval: 1, holdDuration: 1, totalVus: 1 } })}`;
    saveScenarioCode(dir, { name: 'a', code, previous: null });
    assert.equal(fs.readFileSync(file, 'utf8'), code);
    assert.throws(() => saveScenarioCode(dir, { name: 'a', code: 'export default function () {', previous: code }), /Invalid/);
    assert.throws(() => saveScenarioCode(dir, { name: 'a', code: 'const a = 1;', previous: code }), /export default/);
    fs.writeFileSync(file, `${code}// from outside\n`);
    assert.throws(() => saveScenarioCode(dir, { name: 'a', code, previous: code }), (e) => e.status === 409);
    saveScenarioCode(dir, { name: 'a', code, previous: code, overwrite: true });
    assert.ok(fs.readFileSync(`${file}.bak`, 'utf8').endsWith('// from outside\n'));
});

test('channel: the BP list includes the number of steps and CSV data', () => {
    const { bps } = readConfig(path.join(import.meta.dirname, '../workspace/scripts'), { channel: '_exampleChannel' });
    assert.equal(bps.length, 1);
    assert.equal(bps[0].bp, 'PizzaOrder');
    assert.equal(bps[0].transactions, 5);
    assert.equal(bps[0].requests, 6);
});

test('boundaryAt: the shortest boundaries that point exactly at the selected text', () => {
    const html = '<input name="a" value="one">\n<input name="csrf" value="two">';
    const at = html.indexOf('two');
    const rule = boundaryAt(html, at, at + 3);
    assert.equal(tryExtract(rule, { resBody: { body: html } }), 'two');
    assert.equal(rule.right, '"');
    assert.equal(boundaryAt(html, 0, 3), null);
    assert.equal(boundaryAt('empty x x x', 7, 8) === null || tryExtract(boundaryAt('empty x x x', 7, 8), { resBody: { body: 'empty x x x' } }) === 'x', true);
    assert.deepEqual(tryExtract({ type: 'boundary', rule: 'value="', right: '"', all: true }, { resBody: { body: html } }), ['one', 'two']);
});

test('variablesAt: session content after each request', () => {
    const calls = [
        { vars: { token: 'a', x: 1 }, saved: ['token'], gone: [] },
        { vars: { id_1: 5, id_count: 1 }, saved: ['id'], gone: ['x'] },
        { vars: { token: 'b' }, saved: [], gone: [] },
    ];
    assert.deepEqual(variablesAt(calls, 0).map((v) => [v.name, v.value, v.from, v.extracted, v.changed]), [['token', 'a', 0, true, true], ['x', 1, 0, false, true]]);
    assert.deepEqual(variablesAt(calls, 2).map((v) => [v.name, v.value, v.from, v.extracted, v.changed]), [['id_1', 5, 1, true, false], ['id_count', 1, 1, true, false], ['token', 'b', 2, false, true]]);
    assert.deepEqual(variablesAt([{ }], 0), []);
    // the next iteration extracts the same value: its source is still the latest request
    const again = [{ vars: { id: 7 }, saved: ['id'] }, { vars: {}, saved: ['id'] }];
    assert.deepEqual(variablesAt(again, 1), [{ name: 'id', value: 7, from: 1, extracted: true, changed: true }]);
    assert.equal(variablesAt([{ vars: { accessToken: 'a', token: 'a' }, saved: ['accessToken'] }], 0)[1].extracted, true);
});

test('matchIteration: only requests of that iteration, the once-per-VU section is kept', () => {
    const { roots } = parseScript("runScript({ init: () => { api({ url: '/login' }); }, fn: () => { api({ url: '/a' }); } });");
    const calls = [{ init: true, iter: 1, url: 'http://x/login' }, { iter: 1, url: 'http://x/a' }, { iter: 2, url: 'http://x/a' }].map((c) => ({ method: 'GET', ...c }));
    assert.deepEqual([...matchIteration(roots, calls, 2).values()], [[0], [2]]);
    assert.deepEqual([...matchIteration(roots, calls, 1).values()], [[0], [1]]);
    // a failed login is repeated every iteration: each one shows its own attempt
    const again = [1, 2].map((iter) => ({ ...calls[0], iter, ok: false }));
    assert.deepEqual([...matchIteration(roots, again, 1).values()], [[0]]);
    assert.deepEqual([...matchIteration(roots, again, 2).values()], [[1]]);
});

test('wordBefore: variable name from around the selected text', () => {
    const html = '<input type="hidden" name="_csrf" value="abc">', js = 'var nonce = "xyz";';
    assert.equal(wordBefore(html, html.indexOf('abc')), '_csrf');
    assert.equal(wordBefore(js, js.indexOf('xyz')), 'nonce');
    assert.equal(wordBefore('=1', 1), 'value');
});
