// Unit tests for the CSV data screen, Channel, readiness checks, and run summaries. Run: npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { trxThresholds } from '../framework/core/loadModel.js';
import { parseCSV } from '../framework/utils/csv.js';
import { createLogFilter } from '../dashboard/lib/liveLog.js';
import { toTransactions } from '../dashboard/lib/liveStats.js';
import { checkBps } from '../dashboard/lib/readiness.js';
import { describeCsv, fromRun, listResults, previousRun, writeSummary } from '../dashboard/lib/runSummary.js';
import { listScripts, readConfig, readData, saveConfig, saveData } from '../dashboard/lib/scriptFiles.js';
import { parsePasted, parseTable, tableProblem, tableText } from '../dashboard/shared/csv.js';
import { loadPlan } from '../dashboard/shared/scenario.js';
import { csvFiles, parseConfig, removeItem, setProp, transactionNames } from '../dashboard/src/lib/scriptTree.js';

const temp = (t) => { const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'k6-ws-')); t.after(() => fs.rmSync(dir, { recursive: true })); return dir; };

test('CSV data: a saved table is read by k6 with the same content', () => {
    const table = { columns: ['user', 'note'], rows: [['budi', 'a,b "x"'], ['ani', ' space '], ['', 'line\ndua']], delim: ',' };
    const text = tableText(table);
    assert.deepEqual(parseCSV(text), [{ user: 'budi', note: 'a,b "x"' }, { user: 'ani', note: ' space ' }, { user: '', note: 'line\ndua' }]);
    assert.deepEqual(parseTable(text), { ...table, bom: false });

    // The ; separator and BOM from Excel are kept.
    const excel = '\uFEFFuser;pass\nbudi;1,5\n';
    assert.equal(tableText(parseTable(excel)), excel);
    assert.deepEqual(parseTable('a,b\n1\n').rows, [['1', '']]);          // row with missing columns
});

test('CSV data: pasting from Excel & column checks', () => {
    assert.deepEqual(parsePasted('a\tb\r\n1\t"two\nbaris ""x"""\r\n'), [['a', 'b'], ['1', 'two\nbaris "x"']]);
    assert.deepEqual(parsePasted('a\t\tc'), [['a', '', 'c']]);
    assert.deepEqual(parsePasted('a,b\n1,2'), [['a', 'b'], ['1', '2']]);
    assert.match(tableProblem({ columns: ['a', 'a'], rows: [['1', '2']] }), /twice/);
    assert.match(tableProblem({ columns: ['a', ''], rows: [['1', '2']] }), /name/);
    assert.match(tableProblem({ columns: ['a'], rows: [] }), /at least one data row/);
    assert.equal(tableProblem({ columns: ['a'], rows: [['1']] }), null);
});

test('parameter.config.js: fields only change the value, comments stay', () => {
    const src = "export const parameter = {\n    // server\n    BASE_URL : 'https://a.test',\n    CHANNEL  : 'X',\n    TIMEOUT : 5,\n};\n";
    const { object } = parseConfig(src);
    assert.deepEqual(object.items.map((it) => it.key), ['BASE_URL', 'CHANNEL', 'TIMEOUT']);
    const next = setProp(src, object, 'BASE_URL', "'https://b.test'");
    assert.match(next, /\/\/ server\n    BASE_URL : 'https:\/\/b\.test',/);
    assert.doesNotMatch(removeItem(src, object, 2), /TIMEOUT/);
    assert.match(setProp(src, object, 'COMPANY', "'1'"), /TIMEOUT : 5,\n    COMPANY: '1',\n\};/);
    assert.match(parseConfig('export default {}').error, /parameter/);
});

test('CSV files & transaction names are read from the code, comments are not', () => {
    const src = `import { Login } from '../TransactionGeneral/index.js';
// const old = loadCSV(import.meta.resolve('./old.csv'));
const dataset = loadCSV(import.meta.resolve('./A_data.csv'));
export function A() { runScript({ dataset, name: 'A', fn: (data) => {
    Login('A_00_Login', data);
    transaction('A_01', () => {});
    transaction(\`A_\${data.x}\`, () => {});
    // transaction('OFF', () => {});
} }); }`;
    assert.deepEqual(csvFiles(src), ['A_data.csv']);
    assert.deepEqual(transactionNames(src), ['A_01', 'A_00_Login']);
});

test('readiness check: script, data, and address of each BP', (t) => {
    const root = temp(t);
    const put = (file, text) => { fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true }); fs.writeFileSync(path.join(root, file), text); };
    const code = "const dataset = loadCSV(import.meta.resolve('./A_data.csv'));\nexport function A() { runScript({ dataset, name: 'A', fn: (data) => { transaction('T', () => { api({ url: '/x', body: { u: data.user, p: data.pin } }); }); } }); }";
    put('CH/A/A.js', code); put('CH/A/A_data.csv', 'user\na\nb\n'); put('CH/parameter.config.js', "export const parameter = {\n    BASE_URL : 'https://10.x.x.x',\n};");
    const bp = (fn, file) => ({ name: fn, fn, importPath: `../scripts/CH/${file}` });
    const [a, gone, wrong] = checkBps(root, [bp('A', 'A/A.js'), bp('B', 'B/B.js'), bp('Z', 'A/A.js')]);
    assert.deepEqual([a.problem, a.csvs, a.address, a.transactions], [null, [{ file: 'A_data.csv', main: true, found: true, rows: 2, rule: { next: 'unique', update: 'once', end: 'abort' }, custom: false, missing: ['pin'] }], 'empty', ['T']]);
    assert.match(gone.problem, /not found/);
    assert.match(wrong.problem, /function Z does not exist/);
    assert.match(checkBps(root, [{ name: 'X', fn: 'X', importPath: '../scripts/../../x/a.js' }])[0].problem, /unrecognized/);
    assert.deepEqual(listScripts(root), [{ channel: 'CH', config: true, bps: [{ bp: 'A', script: true, data: ['A_data.csv'], files: [] }] }]);

    // Data & parameters: same saving rules as scripts.
    const data = readData(root, { channel: 'CH', bp: 'A' });
    assert.deepEqual([data.text, data.used], ['user\na\nb\n', true]);
    assert.equal(saveData(root, { channel: 'CH', bp: 'A', text: 'user\nc\n', previous: data.text }).backup, null);
    assert.throws(() => saveData(root, { channel: 'CH', bp: 'A', text: 'user\nd\n', previous: data.text }), { status: 409 });
    assert.throws(() => readData(root, { channel: 'CH', bp: 'A', file: '../../x.csv' }), { status: 400 });
    assert.equal(readConfig(root, { channel: 'NEW' }).exists, false);
    assert.throws(() => saveConfig(root, { channel: 'NEW', code: 'x' }), { status: 400 });
    assert.equal(saveConfig(root, { channel: 'NEW', code: readConfig(root, { channel: 'NEW' }).code }).path, 'workspace/scripts/NEW/parameter.config.js');
});

test('the load plan matches what the engine runs', () => {
    const detail = { bps: [{ name: 'A', percent: 60 }, { name: 'B', percent: 40 }], loadConfig: { rampStep: 5, rampInterval: 2, holdDuration: 10, totalVus: 20 } };
    const plan = loadPlan(detail, 'loadtest');
    assert.deepEqual([plan.vus, plan.rampMinutes, plan.minutes, plan.bps.map((b) => b.vus)], [20, 6, 16, [12, 8]]);
    assert.deepEqual(plan.steps.at(-1), { t: 6, vus: 20 });
    assert.deepEqual(loadPlan({ ...detail, loadConfig: { ...detail.loadConfig, rampStep: 0 } }, 'loadtest').steps, [{ t: 0, vus: 20 }]);
    assert.deepEqual([loadPlan(detail, 'testhit', { iterations: 3 }).minutes, loadPlan(detail, 'spike', { vus: 7 }).vus], [null, 7]);
    assert.deepEqual([loadPlan({ bps: [], loadConfig: null }, 'loadtest').vus, loadPlan({ bps: [], loadConfig: null }, 'loadtest').minutes], [0, 0]);
});

test('live figures per transaction, the rest merged', () => {
    const keys = Object.keys(trxThresholds(JSON.stringify(['T1', 'T2'])));
    assert.equal(keys.length, 6);
    assert.deepEqual(trxThresholds(undefined), {});
    const none = { avg: null, p90: null, p95: null, p99: null }, m = (id, sample) => ({ id, attributes: { sample } });
    const rows = toTransactions([
        m('trx_count', { count: 10 }), m('trx_count_fail', { count: 3 }),
        m('trx_count{transaction:T1}', { count: 6 }), m('trx_count_fail{transaction:T1}', { count: 1 }), m('trx_duration{transaction:T1}', { avg: 5, 'p(90)': 8, 'p(95)': 9 }),
        m('trx_count{transaction:T2}', { count: 0 }), m('trx_duration{transaction:T2}', { avg: 0, 'p(95)': 0 }),
    ], ['T1', 'T2']);
    assert.deepEqual(rows, [{ name: 'T1', n: 6, fail: 1, avg: 5, p90: 8, p95: 9, p99: null }, { name: 'T2', n: 0, fail: 0, ...none }, { name: null, n: 4, fail: 2, ...none }]);
});

test('live log: helper thresholds are hidden, the user\'s own thresholds stay', () => {
    const show = (text) => { const f = createLogFilter(); return text.split('\n').map((l) => f.push(l, false)).filter((l) => l !== null).join('\n'); };
    const helper = "    trx_count{transaction:A B}\n    ✓ 'count>=0' count=3\n";
    assert.doesNotMatch(show(`\n  █ THRESHOLDS \n\n${helper}\n\n  █ TOTAL RESULTS \n`), /THRESHOLDS|trx_count/);
    const mixed = show(`  █ THRESHOLDS \n\n${helper}\n    http_req_duration\n    ✗ 'p(95)<200' p(95)=300\n\n  █ TOTAL RESULTS \n`);
    assert.match(mixed, /THRESHOLDS[\s\S]*http_req_duration\n    ✗ 'p\(95\)<200'[\s\S]*TOTAL/);
    assert.doesNotMatch(mixed, /trx_count/);
});

test('run summaries: result list & previous run', (t) => {
    const dir = temp(t);
    const csv = (name, at) => { fs.writeFileSync(path.join(dir, name), 'x'); fs.utimesSync(path.join(dir, name), at, at); };
    csv('s_a_loadtest_2026-01-01-10-00-00.csv', 1000); csv('s_a_loadtest_2026-01-02-10-00-00.csv', 2000); csv('other.csv', 3000);
    const final = fromRun({ points: [{ t: 60.2, vus: 5, reqs: 200, errors: 3, avg: 1, p95: 2 }], tx: [{ name: 'T', n: 9, fail: 0, avg: 1, p95: 2 }, { name: null, n: 1 }], code: 0, stopped: false });
    assert.deepEqual([final.errorPct, final.vus, final.tx.length], [1.5, 5, 1]);
    writeSummary(dir, 's_a_loadtest_2026-01-01-10-00-00.csv', final);
    assert.deepEqual(listResults(dir).map((r) => [r.name, r.scenario, r.summary?.errorPct ?? null]), [['other.csv', null, null], ['s_a_loadtest_2026-01-02-10-00-00.csv', 's_a', null], ['s_a_loadtest_2026-01-01-10-00-00.csv', 's_a', 1.5]]);
    assert.equal(previousRun(dir, 's_a', 'loadtest').tx.T.p95, 2);
    assert.equal(previousRun(dir, 's_a', 'stress'), null);
    assert.deepEqual(describeCsv('a_loadtest_b_testhit_2026-01-01-10-00-00.csv'), { scenario: 'a_loadtest_b', mode: 'testhit' });
});
