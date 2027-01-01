// Test queue in the dashboard: order, gap, cancellation, and estimated start times.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createQueue } from '../dashboard/lib/queue.js';
import { waitTimes } from '../dashboard/src/lib/queue.js';

function setup(t, start = () => {}) {
    t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
    const s = { busy: true, started: [] };
    s.queue = createQueue({ gap: 10_000, busy: () => s.busy, start: (job) => { start(job); s.busy = true; s.started.push(job.scenario); } });
    s.finish = (kind = 'run') => { s.busy = false; s.queue.finished(kind); };
    return s;
}

test('queue: in order, with a gap between two tests', (t) => {
    const s = setup(t);
    s.queue.add({ scenario: 'a' }); s.queue.add({ scenario: 'b' });
    assert.equal(s.queue.nextIn(), null);
    s.finish();
    assert.equal(s.queue.nextIn(), 10_000);
    t.mock.timers.tick(9_999); assert.deepEqual(s.started, []);
    t.mock.timers.tick(1); assert.deepEqual(s.started, ['a']);
    s.finish(); t.mock.timers.tick(10_000);
    assert.deepEqual(s.started, ['a', 'b']);
    assert.equal(s.queue.pending, false);
    s.finish(); t.mock.timers.tick(60_000);
    assert.equal(s.started.length, 2);
});

test('queue: a script test during the gap delays, never drops', (t) => {
    const s = setup(t);
    s.queue.add({ scenario: 'a' });
    s.finish(); t.mock.timers.tick(5_000);
    s.busy = true; t.mock.timers.tick(20_000);
    assert.deepEqual(s.started, []);
    s.finish('inspect'); t.mock.timers.tick(0);
    assert.deepEqual(s.started, ['a']);
});

test('queue: tests that fail to start are skipped and their reason stays visible', (t) => {
    const s = setup(t, (job) => { if (job.scenario === 'missing') throw new Error('not found'); });
    s.queue.add({ scenario: 'missing' }); s.queue.add({ scenario: 'b' });
    s.finish(); t.mock.timers.tick(10_000);
    assert.deepEqual(s.started, ['b']);
    assert.deepEqual(s.queue.list().map((j) => [j.scenario, j.error]), [['missing', 'not found']]);
    assert.equal(s.queue.pending, false, 'a failed one does not hold up a new test');
});

test('queue: cancelled during the gap, and the size limit', (t) => {
    const s = setup(t);
    const id = s.queue.add({ scenario: 'a' });
    s.finish(); s.queue.remove((j) => j.id === id); t.mock.timers.tick(20_000);
    assert.deepEqual(s.started, []);
    assert.equal(s.queue.nextIn(), null);
    for (let i = 0; i < 20; i++) s.queue.add({ scenario: `x${i}` });
    assert.throws(() => s.queue.add({ scenario: 'again' }), { status: 409 });
});

test('queue: start estimates stop after a test of unknown duration', () => {
    const q = [{ id: 'a', minutes: 5 }, { id: 'x', error: 'failed', minutes: 9 }, { id: 'b', minutes: null }, { id: 'c', minutes: 1 }];
    const w = waitTimes(q, 2);
    assert.equal(w.a, 2); assert.ok(Math.abs(w.b - 7.1667) < 0.001); assert.equal(w.c, null); assert.ok(!('x' in w));
    assert.equal(waitTimes(q, null).a, null);
});
