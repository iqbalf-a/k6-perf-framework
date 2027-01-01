// Unit tests for the live log filter & live dashboard statistics. Run: npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import { createLogFilter } from '../dashboard/lib/liveLog.js';
import { addPoint, toPoint } from '../dashboard/lib/liveStats.js';

const apiError = (iter, api = 'login') => `time="2026-01-01T10:20:30Z" level=error msg="[API ERROR] ${api} | GET http://x → status 500 | transaction T | VU 1 iter ${iter}" source=console`;

test('live log: the same error is printed 10 times, the rest is only counted', () => {
    const f = createLogFilter(() => 0);
    const shown = Array.from({ length: 500 }, (_, i) => f.push(apiError(i), true)).filter((x) => x !== null);
    assert.equal(shown.length, 10);
    assert.match(shown[0], /^10:20:30 ERROR \[API ERROR\] login/);
    assert.match(shown[9], /only counted/);
    f.push(apiError(0, 'pay'), true);
    assert.deepEqual(f.top().map((g) => [g.count, g.message]), [
        [500, '[API ERROR] login | GET http://x → status 500 | transaction T'],
        [1, '[API ERROR] pay | GET http://x → status 500 | transaction T'],
    ]);
});

test('live log: progress becomes a number, the end summary is complete, escapes are decoded', () => {
    const f = createLogFilter(() => 0);
    assert.equal(f.push('running (0m02.0s), 2/2 VUs, 371 complete and 0 interrupted iterations', false), null);
    assert.equal(f.push('combined   [  42% ] 2 VUs  0m02.0s/5m0s', false), null);
    assert.equal(f.progress, 42);
    assert.equal(f.push('    http_reqs......: 10 5/s', false), '    http_reqs......: 10 5/s');
    assert.equal(f.push('time="2026-01-01T10:20:30Z" level=info msg="a\\r\\n\\"b\\" c:\\\\d" source=console', true), '10:20:30 INFO  a\n"b" c:\\d');
});

test('live log: floods are limited per second and the number of skipped lines is reported', () => {
    let t = 0;
    const f = createLogFilter(() => t);
    const line = 'x'.repeat(1000);
    let shown = 0;
    for (let i = 0; i < 1000; i++) if (f.push(line, true) !== null) shown++;
    assert.equal(shown, 300);
    assert.equal(f.takeSkipped(), 700);
    assert.equal(f.takeSkipped(), 0);
    t = 1000;
    assert.equal(f.push(line, true), line); // quota refilled
});

test('live statistics: rates come from the difference between points', () => {
    const m = (id, sample) => ({ id, attributes: { sample } });
    const a = toPoint([m('http_reqs', { count: 100 }), m('http_req_failed', { rate: 0.1 }), m('trx_count', { count: 50 }), m('vus', { value: 2 })], 1, undefined);
    assert.deepEqual([a.rps, a.tps, a.eps, a.vus], [100, 50, 10, 2]);
    const b = toPoint([m('http_reqs', { count: 300 }), m('http_req_failed', { rate: 0.1 }), m('trx_count', { count: 150 })], 3, a);
    assert.deepEqual([b.rps, b.tps, b.eps], [100, 50, 10]);
    assert.deepEqual([toPoint(null, 1).rps, toPoint(null, 1).p95], [0, null]); // k6 has no samples yet

    let points = [];
    for (let i = 0; i < 5000; i++) points = addPoint(points, { t: i });
    assert.ok(points.length <= 600);
    assert.equal(points.at(-1).t, 4999);
});
