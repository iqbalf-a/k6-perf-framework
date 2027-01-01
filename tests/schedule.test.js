// Who runs what and when, and the SLA. Run: npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import { dealVus, mergeThresholds, schedulePoints, seatOf, toSlaThresholds, trxThresholds, vuGroups } from '../framework/core/loadModel.js';
import { createLogFilter } from '../dashboard/lib/liveLog.js';
import { fromAnalysis, fromRun } from '../dashboard/lib/runSummary.js';
import { judgeSla, verdictOf } from '../dashboard/shared/sla.js';

const sum = (list) => list.reduce((a, b) => a + b, 0);

test('every VU gets its own seat and every ramp-up step has the final mix', () => {
    for (const counts of [[10, 10], [60, 30, 10], [1, 99], [3, 0, 7], [5], [7, 7, 7, 7], [1, 1, 1], [33, 21, 46, 2, 13]]) {
        const total = sum(counts), seats = new Set();
        for (let vu = 1; vu <= total; vu++) {
            const s = seatOf(counts, vu);
            assert.ok(s.seat < counts[s.bp]);
            seats.add(`${s.bp}:${s.seat}`);
            const mix = dealVus(counts, vu);
            assert.equal(sum(mix), vu);
            mix.forEach((n, i) => assert.ok(Math.abs(n - (counts[i] * vu) / total) <= 1, `${counts} at ${vu}: ${mix}`));
        }
        assert.equal(seats.size, total);
        assert.equal(seatOf(counts, total + 1), null);
    }
    assert.deepEqual([5, 10, 15, 20].map((n) => dealVus([10, 10], n)), [[3, 2], [5, 5], [8, 7], [10, 10]]);
});

test('schedule: start after, ramp up, hold, ramp down', () => {
    const points = schedulePoints({ startAfter: 2, rampStep: 4, rampInterval: 1, holdDuration: 5, rampDownStep: 5, rampDownInterval: 0.5 }, 10);
    assert.deepEqual(points, [{ t: 2, vus: 4 }, { t: 3, vus: 8 }, { t: 4, vus: 10 }, { t: 9, vus: 5 }, { t: 9.5, vus: 0 }]);
    assert.deepEqual(schedulePoints({ rampStep: 0, holdDuration: 3 }, 7), [{ t: 0, vus: 7 }, { t: 3, vus: 0 }]);
    assert.deepEqual(schedulePoints({ holdDuration: 3 }, 0), []);
    // The groups together follow the schedule exactly, and each seat belongs to one group.
    const groups = vuGroups(points);
    for (const { t, vus } of points) assert.equal(sum(groups.filter((g) => g.start <= t && t < g.start + g.minutes).map((g) => g.count)), vus);
    assert.deepEqual(groups.flatMap((g) => Array.from({ length: g.count }, (_, i) => g.first + i)), [...Array(10).keys()]);
    assert.equal(vuGroups(schedulePoints({ rampStep: 0, holdDuration: 3 }, 7)).length, 1);
});

test('SLA → k6 thresholds', () => {
    const sla = { Login: { p95: 2000, failed: 1 }, Pay: { avg: 500, p99: 4000 } };
    assert.deepEqual(toSlaThresholds(sla), {
        'trx_duration{transaction:Login}': ['p(95)<=2000'], 'trx_failed{transaction:Login}': ['rate<=0.01'], 'trx_duration{transaction:Pay}': ['avg<=500', 'p(99)<=4000'],
    });
    assert.deepEqual(toSlaThresholds(undefined), {});
    assert.throws(() => toSlaThresholds({ Login: { p50: 1 } }), /unknown key "p50"/);
    assert.throws(() => toSlaThresholds({ Login: { p95: 'fast' } }), /must be a number/);
    assert.throws(() => toSlaThresholds({ 'a{b}': { p95: 1 } }), /cannot be used/);
    const merged = mergeThresholds(trxThresholds('["Login"]'), toSlaThresholds(sla));
    assert.deepEqual(merged['trx_duration{transaction:Login}'], ['p(95)>=0', 'p(95)<=2000']);
});

test('SLA verdict: passed, failed, incomplete', () => {
    const sla = { Login: { p95: 2000, failed: 1 }, Pay: { avg: 500 } };
    const login = { name: 'Login', n: 200, fail: 2, avg: 900, p95: 2000 }, pay = { name: 'Pay', n: 10, fail: 0, avg: 501, p95: 700 };
    const failed = judgeSla(sla, [login, pay]);
    assert.deepEqual([failed.passed, failed.met, failed.total], [false, 1, 2]);   // exactly at the limit still passes
    assert.deepEqual(failed.rows.map((r) => [r.key, r.value, r.ok]), [['p95', 2000, true], ['failed', 1, true], ['avg', 501, false]]);
    assert.equal(judgeSla(sla, [login, { ...pay, avg: 499 }]).passed, true);
    assert.equal(judgeSla(sla, [login]).passed, null);
    assert.equal(verdictOf(failed.rows, 'Other'), undefined);
    assert.equal(judgeSla({}, [login]), null);
});

test('the SLA is stored with the result', () => {
    const point = { t: 10, vus: 2, reqs: 20, errors: 0, avg: 5, p95: 9 }, tx = [{ name: 'Login', n: 20, fail: 0, avg: 5, p95: 9 }];
    const run = fromRun({ points: [point], tx, code: 0, stopped: false, sla: { Login: { p95: 5 } } });
    assert.deepEqual([run.sla, run.slaPassed], [{ Login: { p95: 5 } }, false]);
    assert.ok(!('slaPassed' in fromRun({ points: [point], tx, code: 0, stopped: false, sla: {} })));
    const data = { statCards: {}, timeRange: { start: 0, end: 1000 }, txTable: [{ transaction: 'Login', sample: 4, error: 1, avg: 1, p90: 2, p95: 3, p99: 4 }] };
    assert.equal(fromAnalysis(data, { Login: { failed: 10 } }).slaPassed, false);
    assert.equal(fromAnalysis(data).slaPassed, undefined);
});

test('live log: SLA results stay, the long list of VU groups is shortened', () => {
    const show = (text) => { const f = createLogFilter(); return text.split('\n').map((l) => f.push(l, false)).filter((l) => l !== null).join('\n'); };
    const out = show("  █ THRESHOLDS \n\n    trx_count{transaction:A}\n    ✓ 'count>=0' count=3\n\n    trx_duration{transaction:A}\n    ✓ 'p(95)>=0' p(95)=51\n    ✗ 'p(95)<=20' p(95)=51\n\n    trx_duration{transaction:B}\n    ✓ 'p(95)>=0' p(95)=7\n\n\n  █ TOTAL RESULTS \n");
    assert.match(out, /THRESHOLDS[\s\S]*trx_duration\{transaction:A\}\n    ✗ 'p\(95\)<=20'[\s\S]*TOTAL RESULTS/);
    assert.doesNotMatch(out, />=0|trx_count|transaction:B/);
    const groups = show(Array.from({ length: 40 }, (_, i) => `              * A_1_${i + 1}: 1 looping VUs for 1m0s (gracefulStop: 30s)`).join('\n'));
    assert.equal(groups.split('\n').length, 12);
});
