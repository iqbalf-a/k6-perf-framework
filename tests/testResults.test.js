// Unit test hasil uji 1 iterasi → langkah script, extract, dan simpan kode scenario. Jalankan: npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { readConfig, saveScenarioCode } from '../dashboard/lib/scriptFiles.js';
import { generateScenarioSource } from '../dashboard/shared/scenario.js';
import { moduleError } from '../dashboard/src/lib/scriptTemplate.js';
import { parseScript, walk } from '../dashboard/src/lib/scriptTree.js';
import { matchCalls, nameFor, pathOf, tryExtract } from '../dashboard/src/lib/testResults.js';

const temp = (t) => { const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'k6-uji-')); t.after(() => fs.rmSync(dir, { recursive: true })); return dir; };

test('request yang terkirim dipasangkan dengan langkahnya', () => {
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
                api({ url: '/tidak-terkirim' });
            });
        },
    });
}
`);
    assert.equal(error ?? null, null);
    const call = (method, url, tx) => ({ method, url: `https://x.id${url}`, tx });
    // /item/9 ketiga berasal dari perulangan: ikut langkah pertama yang cocok.
    const got = matchCalls(roots, [call('POST', '/login', 'T1'), call('GET', '/item/7', 'T2'), call('GET', '/item/8', 'T2'), call('GET', '/item/9', 'T2'), call('GET', '/login', 'T1')]);
    const paths = [];
    walk(roots, (n) => { if (n.kind === 'api') paths.push(n.path); });
    assert.deepEqual(paths.map((p) => got.get(p)), [[0], [1, 3], [2], undefined]);
});

test('aturan extract dicoba ke respons uji', () => {
    const call = { resHeaders: { 'X-Id': 'h1' }, resBody: { body: '{"data":{"items":[{"x-id":5},{"x-id":6}]},"nol":0}' } };
    assert.equal(tryExtract({ type: 'json', rule: pathOf(['data', 'items', 1, 'x-id']) }, call), 6);
    assert.equal(tryExtract({ type: 'json', rule: '$.nol' }, call), 0);
    assert.equal(tryExtract({ type: 'json', rule: '$.tidak.ada' }, call), undefined);
    assert.equal(tryExtract({ type: 'header', rule: 'x-id' }, call), 'h1');
    assert.equal(tryExtract({ type: 'regex', rule: '"x-id":(\\d)' }, call), '5');
    assert.deepEqual(tryExtract({ type: 'regex', rule: '"x-id":(\\d)', all: true }, call), ['5', '6']);
    assert.equal(tryExtract({ type: 'regex', rule: '(' }, call), undefined);
    assert.equal(tryExtract({ type: 'json', rule: '$.a' }, { resBody: { body: '{"a":1', truncated: true } }), undefined);
    assert.deepEqual([nameFor('x-request-id', []), nameFor('token', ['token', 'token2']), nameFor('2fa', []), nameFor('--', [])], ['xRequestId', 'token3', 'n2fa', 'nilai']);
});

test('sintaks: bentuk export default yang dipakai k6 diterima', () => {
    for (const code of ['export default function () { a(); }', 'export default function main() {}\nexport function setup() {}', 'export default () => {};', 'const f = 1;\nexport default f;', 'export default async function () {}']) assert.equal(moduleError(code), null, code);
    assert.ok(moduleError('export default function () {'));
    assert.ok(moduleError('export default function () {}\n)'));
});

test('kode scenario disimpan apa adanya, bentrok ditolak, isi lama dicadangkan', (t) => {
    const dir = temp(t), file = path.join(dir, 'a.js');
    const code = `// catatan\nconst x = 1;\n${generateScenarioSource({ bps: [{ name: 'A', fn: 'A', importPath: '../scripts/c/A/A.js', users: 1, percent: null, thinkTime: 1 }], loadConfig: { rampStep: 1, rampInterval: 1, holdDuration: 1, totalVus: 1 } })}`;
    saveScenarioCode(dir, { name: 'a', code, previous: null });
    assert.equal(fs.readFileSync(file, 'utf8'), code);
    assert.throws(() => saveScenarioCode(dir, { name: 'a', code: 'export default function () {', previous: code }), /tidak valid/);
    assert.throws(() => saveScenarioCode(dir, { name: 'a', code: 'const a = 1;', previous: code }), /export default/);
    fs.writeFileSync(file, `${code}// dari luar\n`);
    assert.throws(() => saveScenarioCode(dir, { name: 'a', code, previous: code }), (e) => e.status === 409);
    saveScenarioCode(dir, { name: 'a', code, previous: code, overwrite: true });
    assert.ok(fs.readFileSync(`${file}.bak`, 'utf8').endsWith('// dari luar\n'));
});

test('channel: daftar BP berisi jumlah langkah dan data CSV-nya', () => {
    const { bps } = readConfig(path.join(import.meta.dirname, '../workspace/scripts'), { channel: '_exampleChannel' });
    assert.equal(bps.length, 1);
    assert.equal(bps[0].bp, 'PizzaOrder');
    assert.equal(bps[0].transactions, 5);
    assert.equal(bps[0].requests, 6);
});
