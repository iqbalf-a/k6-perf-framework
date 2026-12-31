// Antrean test di dashboard: urutan, jeda, pembatalan, dan perkiraan waktu mulai.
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

test('antrean: berurutan, dengan jeda di antara dua test', (t) => {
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

test('antrean: uji 1 iterasi di masa jeda menunda, bukan menghilangkan', (t) => {
    const s = setup(t);
    s.queue.add({ scenario: 'a' });
    s.finish(); t.mock.timers.tick(5_000);
    s.busy = true; t.mock.timers.tick(20_000);
    assert.deepEqual(s.started, []);
    s.finish('inspect'); t.mock.timers.tick(0);
    assert.deepEqual(s.started, ['a']);
});

test('antrean: yang gagal dimulai dilewati dan alasannya tetap terlihat', (t) => {
    const s = setup(t, (job) => { if (job.scenario === 'hilang') throw new Error('tidak ditemukan'); });
    s.queue.add({ scenario: 'hilang' }); s.queue.add({ scenario: 'b' });
    s.finish(); t.mock.timers.tick(10_000);
    assert.deepEqual(s.started, ['b']);
    assert.deepEqual(s.queue.list().map((j) => [j.scenario, j.error]), [['hilang', 'tidak ditemukan']]);
    assert.equal(s.queue.pending, false, 'yang gagal tidak menahan test baru');
});

test('antrean: dibatalkan di masa jeda, dan batas jumlahnya', (t) => {
    const s = setup(t);
    const id = s.queue.add({ scenario: 'a' });
    s.finish(); s.queue.remove((j) => j.id === id); t.mock.timers.tick(20_000);
    assert.deepEqual(s.started, []);
    assert.equal(s.queue.nextIn(), null);
    for (let i = 0; i < 20; i++) s.queue.add({ scenario: `x${i}` });
    assert.throws(() => s.queue.add({ scenario: 'lagi' }), { status: 409 });
});

test('antrean: perkiraan mulai berhenti setelah test yang lamanya tidak pasti', () => {
    const q = [{ id: 'a', minutes: 5 }, { id: 'x', error: 'gagal', minutes: 9 }, { id: 'b', minutes: null }, { id: 'c', minutes: 1 }];
    const w = waitTimes(q, 2);
    assert.equal(w.a, 2); assert.ok(Math.abs(w.b - 7.1667) < 0.001); assert.equal(w.c, null); assert.ok(!('x' in w));
    assert.equal(waitTimes(q, null).a, null);
});
