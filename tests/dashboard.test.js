// Unit test logika murni dashboard (tanpa npm install). Jalankan: npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import { generateScenarioSource, normalizeScenario, parseScenarioSource } from '../dashboard/shared/scenario.js';
import { autoGranularity, buildChartView } from '../dashboard/src/lib/chartData.js';
import { parseOffset } from '../dashboard/src/lib/format.js';
import { switchMode, toScenario, validateScenario } from '../dashboard/src/lib/scenarioForm.js';
import { alignViews, caveats, compareRows, summaryRows, toneOf } from '../dashboard/src/lib/compare.js';
import { buildScript, toIdent } from '../dashboard/src/lib/scriptTemplate.js';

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
    assert.deepEqual(v.trxRt, [2000, null, null]);
    assert.equal(autoGranularity(3600 * 1000), 15);
});

test('time filter: format offset', () => {
    assert.equal(parseOffset('90'), 90000);
    assert.equal(parseOffset('1:30'), 90000);
    assert.equal(parseOffset('0:01:30'), 90000);
    assert.equal(parseOffset(' '), null);
    for (const bad of ['abc', '1:', '-5', '1:2:3:4']) assert.ok(Number.isNaN(parseOffset(bad)), bad);
});

test('script generator: nama function valid & URL tertulis benar', () => {
    assert.equal(toIdent('BP 01-Login'), 'BP_01_Login');
    assert.equal(toIdent('01Login'), 'BP01Login');
    const api = { name: "it's", method: 'GET', path: '/x', headers: '', body: '' };
    const src = buildScript({ channel: 'C', bpName: 'BP1', steps: [{ transaction: 'T', apis: [api] }] });
    assert.match(src, /url: '\/x'/);
    assert.match(buildScript({ bpName: 'B', steps: [{ transaction: 'T', apis: [{ ...api, path: '/x/${data.id}' }] }] }), /url: `\/x\/\$\{data\.id\}`/);
    assert.match(src, /name: 'it\\'s'/);
});

test('bandingkan: penilaian per transaksi', () => {
    const row = (transaction, p90, over) => ({ transaction, p90, sample: 100, error: 0, ...over });
    const verdict = (a, b, limit = 10) => compareRows(a ? [row('T', ...a)] : [], b ? [row('T', ...b)] : [], ['transaction'], 'p90', limit)[0].status;
    assert.equal(verdict([1000], [1100]), 'slower');
    assert.equal(verdict([1000], [1099]), 'same');
    assert.equal(verdict([1000], [1100], 20), 'same');
    assert.equal(verdict([1000], [500]), 'faster');
    assert.equal(verdict([10], [15]), 'same');                                   // 50% tapi hanya 5 ms
    assert.equal(verdict([1000], [100, { error: 5 }]), 'error');                 // cepat karena gagal
    assert.equal(verdict([1000, { sample: 29 }], [9000]), 'few');
    assert.equal(verdict([1000], null), 'onlyA');
    assert.equal(verdict(null, [1000]), 'onlyB');
    const [r] = compareRows([row('T', 0)], [row('T', 50)], ['transaction'], 'p90', 10);
    assert.deepEqual([r.pct, r.diff], [null, 50]);                               // tanpa pembagian nol
    // API bernama sama di transaksi berbeda tidak tercampur
    assert.equal(compareRows([{ transaction: 'A', api: 'x' }], [{ transaction: 'B', api: 'x' }], ['transaction', 'api'], 'p90', 10).length, 2);
});

test('bandingkan: ringkasan, peringatan, dan sumbu waktu bersama', () => {
    const res = (vusMax, sec, over) => ({ statCards: { vusMax, totalReqs: 10, avgDuration: 100, p90Duration: 100, p95Duration: 100, p99Duration: 100, errorPct: 0, checksSuccessRate: null, ...over },
        buckets: [0, (sec - 1) * 1000], timeRange: { start: 0, end: (sec - 1) * 1000 }, series: { tps: [10, 10], rps: [20, 20] } });
    const rows = summaryRows(res(5, 10), res(5, 20, { p90Duration: 150, errorPct: 2 }));
    const at = (label) => rows.find((r) => r.label === label);
    assert.deepEqual([at('Rata-rata TPS').a, at('Rata-rata TPS').b], [2, 1]);
    assert.deepEqual(['Rata-rata TPS', 'Response time p90', 'Response time p95', 'Request gagal', 'Durasi', 'Check lolos'].map((l) => toneOf(at(l), 10)), ['bad', 'bad', null, 'bad', null, null]);
    assert.equal(caveats(res(5, 10), res(5, 10)).length, 0);
    assert.equal(caveats(res(5, 10), res(50, 20)).length, 2);

    // Awal test berbeda; titik yang kosong di salah satu test = null.
    const { times, pick } = alignViews({ times: [1000, 3000], v: [1, 3] }, 1000, { times: [9000, 11000, 15000], v: [7, 8, 9] }, 9000, 2);
    assert.deepEqual(times, [0, 2000, 4000, 6000]);
    assert.deepEqual(pick((x) => x.v), [[1, 3, null, null], [7, 8, null, 9]]);
});
