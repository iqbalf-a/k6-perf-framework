// Results of one scenario, run after run. Run: npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { trendOf } from '../dashboard/lib/runSummary.js';
import { median, pickRuns, trendGroups, trendLines, trendRows } from '../dashboard/src/lib/trend.js';

const run = (p95, more = {}) => ({ name: `r${p95}`, at: p95, summary: { vus: 50, seconds: 600, reqs: 1000, errorPct: 1, p95: p95 * 2, tx: [{ name: 'Login', n: 300, fail: 3, p95, avg: p95 / 2 }], ...more } });

test('trend: scenario and mode pairs, the most recent first', () => {
    const r = (scenario, mode, mtime, running) => ({ scenario, mode, mtime, running });
    assert.deepEqual(trendGroups([r('a', 'loadtest', 1), r('b', 'stress', 5), r('a', 'loadtest', 9), r(null, null, 10), r('c', 'spike', 11, true)]).map((g) => [g.id, g.count]), [['a/loadtest', 2], ['b/stress', 1]]);
    assert.deepEqual([[3, 1, 2], [4, 1], [null, 7], []].map(median), [2, 2.5, 7, null]);
});

test('trend: only runs with the load of the latest complete run are compared', () => {
    const all = [run(100), run(101, { vus: 10 }), run(102, { seconds: 60 }), run(103, { vus: 52 }), { name: 'x', summary: null }, run(104), run(105, { stopped: true, seconds: 20 })];
    const same = pickRuns(all, { max: 20, sameOnly: true });
    assert.deepEqual([same.runs.map((r) => r.name), same.other, same.unread.length], [['r100', 'r103', 'r104'], 3, 1]);
    assert.deepEqual(pickRuns(all, { max: 2, sameOnly: false }).runs.map((r) => r.name), ['r104', 'r105']);
    assert.deepEqual(pickRuns([], { max: 5, sameOnly: true }), { runs: [], unread: [], other: 0 });
});

test('trend: the latest run is rated against the middle of the earlier ones', () => {
    const rate = (...list) => { const { a, b, status } = trendRows(list.map((v) => run(v)), 'p95')[0]; return [a, b, status]; };
    assert.deepEqual(rate(200, 900, 210, 205, 300), [207.5, 300, 'slower']);   // one odd run does not count
    assert.deepEqual(rate(200, 210, 205), [205, 205, 'same']);
    assert.deepEqual(rate(400, 410, 200)[2], 'faster');
    assert.deepEqual(trendRows([], 'p95'), []);
    const rows = trendRows([run(200), run(200, { tx: [{ name: 'Pay', n: 50, fail: 0, p95: 5, avg: 5 }] })], 'p95');
    assert.deepEqual(rows.map((r) => [r.transaction, r.status, r.points]), [['Login', 'onlyA', [200, null]], ['Pay', 'onlyB', [null, 5]]]);
});

test('trend: points of the charts, with the SLA limit of each run', () => {
    const list = [run(200), run(220, { sla: { Login: { p95: 250 } } })];
    assert.deepEqual(trendLines(list, { metric: 'p95', transaction: 'Login' }), { time: [200, 220], failed: [1, 1], rate: [0.5, 0.5], limit: [null, 250] });
    assert.deepEqual(trendLines(list, { metric: 'p95', transaction: '' }).time, [400, 440]);
});

test('trend: results of the scenario on disk, oldest first', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'trend-'));
    const add = (name, at, summary) => { fs.writeFileSync(path.join(dir, `${name}.csv`), 'x'); fs.utimesSync(path.join(dir, `${name}.csv`), at, at); if (summary) fs.writeFileSync(path.join(dir, `${name}.json`), JSON.stringify(summary)); };
    add('shop_loadtest_2027-01-02-10-00-00', 200, { reqs: 5 }); add('shop_loadtest_2027-01-01-10-00-00', 100); add('shop_stress_2027-01-01-10-00-00', 300, { reqs: 1 });
    assert.deepEqual(trendOf(dir, { scenario: 'shop', mode: 'loadtest' }).map((r) => [r.at, r.summary]), [[100000, null], [200000, { reqs: 5 }]]);
});
