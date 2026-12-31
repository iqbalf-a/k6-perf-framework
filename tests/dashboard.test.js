// Unit test logika murni dashboard (tanpa npm install). Jalankan: npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import { generateScenarioSource, normalizeScenario, parseScenarioSource } from '../dashboard/shared/scenario.js';
import { autoGranularity, buildChartView } from '../dashboard/src/lib/chartData.js';
import { parseOffset } from '../dashboard/src/lib/format.js';
import { switchMode, toScenario, validateScenario } from '../dashboard/src/lib/scenarioForm.js';
import { buildScript, toIdent, usesCsvData } from '../dashboard/src/lib/scriptTemplate.js';

const bp = (ch, over = {}) => ({ name: ch, fn: 'Main', importPath: `../scripts/${ch}/BP/BP.js`, value: 1, thinkTime: 0.5, ...over });
const loadConfig = { rampStep: 2, rampInterval: 0.5, holdDuration: 3, totalVus: 10 };

test('scenario: simpan lalu baca kembali = data yang sama', () => {
    const src = generateScenarioSource(normalizeScenario({ mode: 'percent', bps: [bp('A', { value: 33.5 }), bp('B', { value: 66.5 })], loadConfig }));
    const back = parseScenarioSource(src);
    assert.deepEqual(back.bps.map((b) => [b.name, b.fn, b.importPath, b.percent, b.thinkTime]), [
        ['A', 'Main', '../scripts/A/BP/BP.js', 33.5, 0.5], ['B', 'Main', '../scripts/B/BP/BP.js', 66.5, 0.5]]);
    assert.deepEqual(back.loadConfig, loadConfig);
    assert.equal(back.generated, true);
    // fungsi bernama sama dari dua file tidak boleh menghasilkan import ganda
    assert.match(src, /import \{ Main as Main_2 \} from '\.\.\/scripts\/B\/BP\/BP\.js'/);
});

test('scenario: file yang diedit manual tidak dianggap aman ditimpa', () => {
    const src = generateScenarioSource(normalizeScenario({ mode: 'users', bps: [bp('A')], loadConfig }));
    assert.equal(parseScenarioSource(src).generated, true);
    assert.equal(parseScenarioSource(`${src}\n// catatan penting`).generated, false);
    assert.equal(parseScenarioSource(src.replace(/\n/g, '\r\n')).generated, true); // checkout Windows
});

test('scenario: urutan field bebas, komentar diabaikan, entri tak terbaca dihitung', () => {
    const r = parseScenarioSource(`
import { A } from '../scripts/X/A/A.js';
const bpList = [
    { fn: A, users: 3, name: 'A' },
    // { name: 'MATI', users: 9, fn: A },
    { name: 'DIN', users: Number(__ENV.N), fn: A },
];
`);
    assert.deepEqual(r.bps.map((b) => [b.name, b.users]), [['A', 3]]);
    assert.equal(r.unparsed, 1);
});

test('form scenario: ganti Absolut <-> Persentase mempertahankan pembagian beban', () => {
    const form = { mode: 'users', rampType: 'bertahap', loadConfig: { ...loadConfig, totalVus: '' }, bps: [bp('A', { value: 3 }), bp('B', { value: 7 })] };
    const pct = switchMode(form, 'percent');
    assert.deepEqual(pct.bps.map((b) => b.value), [30, 70]);
    assert.equal(pct.loadConfig.totalVus, 10);
    assert.deepEqual(switchMode(pct, 'users').bps.map((b) => b.value), [3, 7]);
    assert.equal(toScenario({ ...form, rampType: 'simultan' }).loadConfig.rampStep, 0);
    assert.match(validateScenario(toScenario({ ...pct, loadConfig: { ...loadConfig, totalVus: '' } })), /Total VUs/);
});

test('chart: rate dan rata-rata per granularitas, titik akhir tidak penuh', () => {
    const buckets = [0, 1000, 2000, 3000, 4000]; // detik 0–4, granularitas 2 dtk
    const v = buildChartView({
        buckets, timeRange: { start: 0, end: 4000 },
        series: {
            vus: [1, 1, 2, 2, null], tps: [2, 4, 6, 6, 5], rps: [0, 0, 0, 0, 0], errors: [0, 0, 0, 0, 0],
            checks: { sum: [100, 0, 0, 0, 0], n: [1, 1, 0, 0, 0] }, tpsByTx: {}, rpsByApi: {},
            trxRt: { sum: [1000, 3000, 0, 0, 0], n: [1, 1, 0, 0, 0] }, apiRt: { sum: [0, 0, 0, 0, 0], n: [0, 0, 0, 0, 0] }, trxRtByTx: {}, apiRtByApi: {},
        },
    }, 2);
    assert.deepEqual(v.times, [0, 2000, 4000]);
    assert.deepEqual(v.tps, [3, 6, 5]);
    assert.deepEqual(v.vus, [1, 2, null]);
    assert.deepEqual(v.checks, [50, null, null]);
    assert.deepEqual(v.trxRt, [2, null, null]);
    assert.equal(autoGranularity(3600 * 1000), 15);
});

test('time filter: format offset', () => {
    assert.equal(parseOffset('90'), 90000);
    assert.equal(parseOffset('1:30'), 90000);
    assert.equal(parseOffset('0:01:30'), 90000);
    assert.equal(parseOffset(' '), null);
    for (const bad of ['abc', '1:', '-5', '1:2:3:4']) assert.ok(Number.isNaN(parseOffset(bad)), bad);
});

test('script generator: nama function valid & base URL tersisip benar', () => {
    assert.equal(toIdent('BP 01-Login'), 'BP_01_Login');
    assert.equal(toIdent('01Login'), 'BP01Login');
    const api = { name: "it's", method: 'GET', path: '/x', headers: '', body: '' };
    const src = buildScript({ channel: 'C', bpName: 'BP1', baseUrl: 'parameter.BASE_URL', steps: [{ transaction: 'T', apis: [api] }] });
    assert.match(src, /url: '\/x'/);
    assert.match(buildScript({ bpName: 'B', baseUrl: 'parameter.BASE_URL_SUB', steps: [{ transaction: 'T', apis: [api] }] }), /url: `\$\{parameter\.BASE_URL_SUB\}\/x`/);
    assert.match(buildScript({ bpName: 'B', baseUrl: '', steps: [{ transaction: 'T', apis: [{ ...api, path: '/x/${data.id}' }] }] }), /url: `\/x\/\$\{data\.id\}`/);
    assert.match(src, /name: 'it\\'s'/);
    assert.match(buildScript({ bpName: 'B', baseUrl: 'https://a.test/', steps: [{ transaction: 'T', apis: [api] }] }), /url: `https:\/\/a\.test\/x`/);
});

test('script generator: CSV hanya ditulis bila dipilih', () => {
    const steps = (over) => [{ transaction: 'T', apis: [{ name: 'a', method: 'POST', path: '/x', headers: '', body: '', ...over }] }];
    assert.doesNotMatch(buildScript({ bpName: 'BP1', steps: steps() }), /csv|dataset/i);
    const csv = buildScript({ bpName: 'BP1', useCsv: true, steps: steps() });
    assert.match(csv, /runScript, loadCSV, transaction/);
    assert.match(csv, /const dataset = loadCSV\(import\.meta\.resolve\('\.\/BP1_data\.csv'\)\);/);
    assert.match(csv, /dataset, name: 'BP1'/);

    assert.equal(usesCsvData(steps({ body: 'JSON.stringify({ id: data.id })' })), true);
    assert.equal(usesCsvData(steps({ headers: "{ 'X-U': data['user'] }" })), true);
    assert.equal(usesCsvData(steps({ path: '/u/${data.id}' })), true);
    assert.equal(usesCsvData(steps({ path: '/files/data.json' })), false);
    assert.equal(usesCsvData(steps({ body: 'JSON.stringify({ id: session.data.id })' })), false);
    assert.equal(usesCsvData(steps({ method: 'GET', body: 'data.id' })), false); // body GET tidak ditulis
});
