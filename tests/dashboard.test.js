// Unit tests for the dashboard's pure logic (no npm install). Run: npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import { generateScenarioSource, loadPlan, normalizeScenario, parseScenarioSource, planMix } from '../dashboard/shared/scenario.js';
import { autoGranularity, buildChartView } from '../dashboard/src/lib/chartData.js';
import { parseOffset } from '../dashboard/src/lib/format.js';
import { addBp, emptyForm, formFromDetail, setOwn, switchMode, toScenario, validateScenario } from '../dashboard/src/lib/scenarioForm.js';
import { alignViews, caveats, compareRows, summaryRows, toneOf } from '../dashboard/src/lib/compare.js';
import { buildScript, toIdent } from '../dashboard/src/lib/scriptTemplate.js';

const bp = (ch, over = {}) => ({ name: ch, fn: 'Main', importPath: `../scripts/${ch}/BP/BP.js`, value: 1, thinkTime: 0.5, ...over });
const loadConfig = { rampStep: 2, rampInterval: 0.5, holdDuration: 3, totalVus: 10 };

test('scenario: save then read back = the same data', () => {
    const src = generateScenarioSource(normalizeScenario({ mode: 'percent', bps: [bp('A', { value: 33.5 }), bp('B', { value: 66.5 })], loadConfig }));
    const back = parseScenarioSource(src);
    assert.deepEqual(back.bps.map((b) => [b.name, b.fn, b.importPath, b.percent, b.thinkTime]), [
        ['A', 'Main', '../scripts/A/BP/BP.js', 33.5, 0.5], ['B', 'Main', '../scripts/B/BP/BP.js', 66.5, 0.5]]);
    assert.deepEqual(back.loadConfig, loadConfig);
    assert.equal(back.generated, true);
    // same-named functions from two files must not produce duplicate imports
    assert.match(src, /import \{ Main as Main_2 \} from '\.\.\/scripts\/B\/BP\/BP\.js'/);
});

test('scenario: pacing, own schedules, ramp-down, and SLA survive saving', () => {
    const schedule = { startAfter: 2, rampStep: 0, rampInterval: 1, holdDuration: 4, rampDownStep: 1, rampDownInterval: 0.5 };
    const sla = { 'A 01 (Login)': { p95: 2000, failed: 1 }, B_02: { avg: 750.5 } };
    const src = generateScenarioSource(normalizeScenario({
        mode: 'users', loadConfig: { ...loadConfig, rampDownStep: 3, rampDownInterval: 1 }, sla: { ...sla, 'bad {name}': { p95: 1 }, empty: { p95: '' } },
        bps: [bp('A', { value: 3, pacing: 30, schedule }), bp('B', { value: 2 })],
    }));
    const back = parseScenarioSource(src);
    assert.deepEqual([back.generated, back.unparsed], [true, 0]);
    assert.deepEqual(back.bps.map((b) => [b.name, b.users, b.pacing, b.schedule]), [['A', 3, 30, schedule], ['B', 2, 0, null]]);
    assert.deepEqual(back.sla, sla);
    assert.equal(back.loadConfig.rampDownStep, 3);
    assert.match(src, /slaThresholds\(sla\)/);
    // A form opened and saved without changes keeps the same file, apart from BPs that now spell out their schedule.
    const again = parseScenarioSource(generateScenarioSource(toScenario(formFromDetail(back))));
    assert.deepEqual([again.bps[0].schedule, again.sla, again.loadConfig], [schedule, sla, back.loadConfig]);
    // Values that cannot be read are never overwritten without asking.
    for (const [a, b] of [['holdDuration: 4', 'holdDuration: HOLD'], ['p95: 2000', 'p95: LIMIT'], ['pacing: 30', 'pacing: PACE'], ['rampDownStep: 3', 'rampDownStep: STEP']]) {
        assert.ok(src.includes(a));
        assert.equal(parseScenarioSource(src.replace(a, b)).generated, false, b);
    }
    assert.ok(!/slaThresholds|schedule|pacing|rampDown/.test(generateScenarioSource(normalizeScenario({ mode: 'users', loadConfig, bps: [bp('A')] }))));
});

test('load plan: BPs with their own schedule', () => {
    const own = { rampStep: 1, rampInterval: 1, holdDuration: 3 };
    const plan = loadPlan({ loadConfig, bps: [{ name: 'A', users: 2, schedule: own }, { name: 'B', users: 4, schedule: { ...own, startAfter: 5, rampStep: 0, rampDownStep: 2, rampDownInterval: 1 } }] }, 'loadtest');
    assert.deepEqual([plan.vus, plan.minutes, plan.own], [4, 9, true]);
    assert.deepEqual(plan.bps.map((b) => [b.start, b.minutes]), [[0, 4], [5, 4]]);
    assert.deepEqual(plan.steps.map((s) => [s.t, s.vus]), [[0, 1], [1, 2], [4, 0], [5, 4], [8, 2]]);
    assert.deepEqual(planMix(plan).map((b) => b.vus), [[1, 2, 0, 0, 0], [0, 0, 0, 4, 2]]);
    const shared = loadPlan({ loadConfig: { rampStep: 5, rampInterval: 1, holdDuration: 2, rampDownStep: 5, rampDownInterval: 1 }, bps: [{ name: 'A', users: 10 }, { name: 'B', users: 10 }] }, 'loadtest');
    assert.deepEqual([shared.rampMinutes, shared.holdMinutes, shared.minutes], [3, 2, 8]);
    assert.deepEqual(planMix(shared).map((b) => b.vus), [[3, 5, 8, 10, 8, 5, 3], [2, 5, 7, 10, 7, 5, 2]]);
});

test('scenario form: a schedule per BP keeps the load about the same', () => {
    let form = { ...emptyForm(), mode: 'users' };
    for (const ch of ['A', 'B']) form = addBp(form, { bp: ch, fn: 'Main', importPath: `../scripts/${ch}/${ch}/${ch}.js` });
    form = { ...form, loadConfig: { ...form.loadConfig, rampStep: 4, holdDuration: 6 }, bps: form.bps.map((b, i) => ({ ...b, value: [6, 2][i] })) };
    const own = setOwn(form, true), scenario = toScenario(own);
    assert.deepEqual(scenario.bps.map((b) => [b.schedule.startAfter, b.schedule.rampStep, b.schedule.holdDuration]), [[0, 3, 6], [0, 1, 6]]);
    assert.equal(validateScenario(scenario), null);
    assert.match(validateScenario(toScenario({ ...own, bps: own.bps.map((b) => ({ ...b, value: 900, schedule: { ...b.schedule, rampStep: 1 } })) })), /more than 500/);
    assert.ok(toScenario(setOwn(own, false)).bps.every((b) => b.schedule === null));
});

test('scenario: a hand-edited file is not considered safe to overwrite', () => {
    const src = generateScenarioSource(normalizeScenario({ mode: 'users', bps: [bp('A')], loadConfig }));
    assert.equal(parseScenarioSource(src).generated, true);
    assert.equal(parseScenarioSource(`${src}\n// important note`).generated, false);
    assert.equal(parseScenarioSource(src.replace(/\n/g, '\r\n')).generated, true); // Windows checkout
});

test('scenario: files generated by earlier versions are still recognized', () => {
    const src = generateScenarioSource(normalizeScenario({ mode: 'percent', bps: [bp('A')], loadConfig }));
    for (const origin of ['modul Scenario', 'Run Test -> Setting Scenario']) {
        const old = src.replace(/Scenario generated .*/, `Scenario di-generate via dashboard (${origin}).`)
            .replace(/Can be edited .*/, 'Boleh diedit manual, tapi simpan ulang dari dashboard akan menimpa file ini.')
            .replace(/Converts percent .*/, 'Ubah percent -> users absolut. Total dari -Vus (jika di-set) atau totalVus di atas.');
        assert.ok(old !== src && !/Can be|Converts/.test(old));
        assert.equal(parseScenarioSource(old).generated, true);
        assert.equal(parseScenarioSource(`${old}\n// mine`).generated, false);
    }
});

test('scenario: fields in any order, comments ignored, unreadable entries counted', () => {
    const r = parseScenarioSource(`
import { A } from '../scripts/X/A/A.js';
const bpList = [
    { fn: A, users: 3, name: 'A' },
    // { name: 'OFF', users: 9, fn: A },
    { name: 'DYN', users: Number(__ENV.N), fn: A },
];
`);
    assert.deepEqual(r.bps.map((b) => [b.name, b.users]), [['A', 3]]);
    assert.equal(r.unparsed, 1);
});

test('scenario form: switching Absolute <-> Percentage keeps the load split', () => {
    const form = { mode: 'users', loadConfig: { ...loadConfig, rampType: 'stepped', downType: 'simultaneous', totalVus: '' }, bps: [bp('A', { value: 3 }), bp('B', { value: 7 })] };
    const pct = switchMode(form, 'percent');
    assert.deepEqual(pct.bps.map((b) => b.value), [30, 70]);
    assert.equal(pct.loadConfig.totalVus, 10);
    assert.deepEqual(switchMode(pct, 'users').bps.map((b) => b.value), [3, 7]);
    assert.equal(toScenario({ ...form, loadConfig: { ...form.loadConfig, rampType: 'simultaneous' } }).loadConfig.rampStep, 0);
    assert.match(validateScenario(toScenario({ ...pct, loadConfig: { ...loadConfig, totalVus: '' } })), /Total VUs/);
});

test('chart: rates and averages per granularity, last point incomplete', () => {
    const buckets = [0, 1000, 2000, 3000, 4000]; // seconds 0–4, granularity 2 s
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

test('time filter: offset format', () => {
    assert.equal(parseOffset('90'), 90000);
    assert.equal(parseOffset('1:30'), 90000);
    assert.equal(parseOffset('0:01:30'), 90000);
    assert.equal(parseOffset(' '), null);
    for (const bad of ['abc', '1:', '-5', '1:2:3:4']) assert.ok(Number.isNaN(parseOffset(bad)), bad);
});

test('script generator: valid function name & URL written correctly', () => {
    assert.equal(toIdent('BP 01-Login'), 'BP_01_Login');
    assert.equal(toIdent('01Login'), 'BP01Login');
    const api = { name: "it's", method: 'GET', path: '/x', headers: '', body: '' };
    const src = buildScript({ channel: 'C', bpName: 'BP1', steps: [{ transaction: 'T', apis: [api] }] });
    assert.match(src, /url: '\/x'/);
    assert.match(buildScript({ bpName: 'B', steps: [{ transaction: 'T', apis: [{ ...api, path: '/x/${data.id}' }] }] }), /url: `\/x\/\$\{data\.id\}`/);
    assert.match(src, /name: 'it\\'s'/);
});

test('compare: rating per transaction', () => {
    const row = (transaction, p90, over) => ({ transaction, p90, sample: 100, error: 0, ...over });
    const verdict = (a, b, limit = 10) => compareRows(a ? [row('T', ...a)] : [], b ? [row('T', ...b)] : [], ['transaction'], 'p90', limit)[0].status;
    assert.equal(verdict([1000], [1100]), 'slower');
    assert.equal(verdict([1000], [1099]), 'same');
    assert.equal(verdict([1000], [1100], 20), 'same');
    assert.equal(verdict([1000], [500]), 'faster');
    assert.equal(verdict([10], [15]), 'same');                                   // 50% but only 5 ms
    assert.equal(verdict([1000], [100, { error: 5 }]), 'error');                 // fast because it failed
    assert.equal(verdict([1000, { sample: 29 }], [9000]), 'few');
    assert.equal(verdict([1000], null), 'onlyA');
    assert.equal(verdict(null, [1000]), 'onlyB');
    const [r] = compareRows([row('T', 0)], [row('T', 50)], ['transaction'], 'p90', 10);
    assert.deepEqual([r.pct, r.diff], [null, 50]);                               // no division by zero
    // same-named APIs in different transactions are not mixed up
    assert.equal(compareRows([{ transaction: 'A', api: 'x' }], [{ transaction: 'B', api: 'x' }], ['transaction', 'api'], 'p90', 10).length, 2);
});

test('compare: summary, warnings, and shared time axis', () => {
    const res = (vusMax, sec, over) => ({ statCards: { vusMax, totalReqs: 10, avgDuration: 100, p90Duration: 100, p95Duration: 100, p99Duration: 100, errorPct: 0, checksSuccessRate: null, ...over },
        buckets: [0, (sec - 1) * 1000], timeRange: { start: 0, end: (sec - 1) * 1000 }, series: { tps: [10, 10], rps: [20, 20] } });
    const rows = summaryRows(res(5, 10), res(5, 20, { p90Duration: 150, errorPct: 2 }));
    const at = (label) => rows.find((r) => r.label === label);
    assert.deepEqual([at('Average TPS').a, at('Average TPS').b], [2, 1]);
    assert.deepEqual(['Average TPS', 'Response time p90', 'Response time p95', 'Failed requests', 'Duration', 'Checks passed'].map((l) => toneOf(at(l), 10)), ['bad', 'bad', null, 'bad', null, null]);
    assert.equal(caveats(res(5, 10), res(5, 10)).length, 0);
    assert.equal(caveats(res(5, 10), res(50, 20)).length, 2);

    // Different test starts; points missing in one of the tests = null.
    const { times, pick } = alignViews({ times: [1000, 3000], v: [1, 3] }, 1000, { times: [9000, 11000, 15000], v: [7, 8, 9] }, 9000, 2);
    assert.deepEqual(times, [0, 2000, 4000, 6000]);
    assert.deepEqual(pick((x) => x.v), [[1, 3, null, null], [7, 8, null, 9]]);
});
