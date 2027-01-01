// Runs that start by themselves at a set time. Run: npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { cleanRule, createScheduledRuns, nextTime, wallClock } from '../dashboard/lib/scheduledRuns.js';
import { offsetOf, repeatText, whenText } from '../dashboard/src/lib/scheduledRuns.js';

const at = (text) => new Date(`${text}:00`).getTime();
const MIN = 60_000;

test('scheduled runs: the next time of a rule', () => {
    const next = (rule, after) => { const v = nextTime(cleanRule(rule), at(after)); return v && wallClock(v); };
    assert.equal(next({ date: '2027-01-31', time: '22:30' }, '2027-01-01T10:00'), '2027-01-31T22:30');
    assert.equal(next({ date: '2027-01-31', time: '22:30' }, '2027-01-31T22:30'), null);
    const week = [1, 2, 3, 4, 5];   // 2027-01-01 is a Friday
    assert.equal(next({ days: week, time: '22:00' }, '2027-01-01T10:00'), '2027-01-01T22:00');
    assert.equal(next({ days: week, time: '22:00' }, '2027-01-01T22:00'), '2027-01-04T22:00');
    assert.equal(next({ days: [5], time: '09:00' }, '2027-01-01T09:00'), '2027-01-08T09:00');
    assert.equal(next({ days: [0, 1, 2, 3, 4, 5, 6], time: '00:00' }, '2027-12-31T23:59'), '2028-01-01T00:00');
});

test('scheduled runs: wrong input is refused', () => {
    for (const rule of [{ date: '2027-01-31', time: '25:00' }, { date: '2027-02-30', time: '10:00' }, { date: '', time: '10:00' }, { days: [], time: '10:00' }, { days: [9], time: '10:00' }, { days: [1] }, {}]) assert.throws(() => cleanRule(rule), { status: 400 }, JSON.stringify(rule));
});

function setup(now) {
    const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'scheduled-')), '.studio', 'schedules.json');
    const s = { now: at(now), started: [], fail: null };
    s.open = () => { s.runs = createScheduledRuns(file, { clock: () => s.now, start: (job) => { if (s.fail) throw new Error(s.fail); s.started.push(job.scenario); } }); return s.runs; };
    s.to = (text) => { s.now = at(text); s.runs.check(); };
    s.open();
    return s;
}
const job = (scenario, by = null) => ({ scenario, mode: 'loadtest', by });

test('scheduled runs: once and weekly, also after a restart', () => {
    const s = setup('2027-01-01T10:00');
    s.runs.add(job('weekly'), { days: [1, 5], time: '22:00' });
    s.runs.add(job('once'), { date: '2027-01-01', time: '22:00' });
    s.to('2027-01-01T21:59'); assert.deepEqual(s.started, []);
    s.open();
    s.to('2027-01-01T22:00'); s.now += MIN; s.runs.check();
    assert.deepEqual(s.started, ['weekly', 'once']);
    assert.deepEqual(s.runs.list().map((r) => [r.scenario, r.next, r.error]), [['weekly', '2027-01-04T22:00', null]]);
    assert.throws(() => s.runs.add(job('late'), { date: '2027-01-01', time: '22:00' }), /already passed/);
});

test('scheduled runs: missed or failed runs stay visible and do not start late', () => {
    const s = setup('2027-01-01T10:00');
    s.runs.add(job('once'), { date: '2027-01-01', time: '22:00' });
    s.runs.add(job('daily'), { days: [0, 1, 2, 3, 4, 5, 6], time: '22:00' });
    s.to('2027-01-03T08:00');
    assert.deepEqual(s.started, []);
    assert.deepEqual(s.runs.list().map((r) => [r.scenario, r.next, r.errorAt]), [['once', null, '2027-01-01T22:00'], ['daily', '2027-01-03T22:00', '2027-01-01T22:00']]);
    s.fail = 'k6 not found'; s.to('2027-01-03T22:00');
    assert.equal(s.runs.list()[1].error, 'k6 not found');
    s.fail = null; s.to('2027-01-04T22:01');   // works again: the message goes away
    assert.deepEqual([s.started, s.runs.list()[1].error], [['daily'], null]);
});

test('scheduled runs: pause, resume, and delete', () => {
    const s = setup('2027-01-01T10:00');
    const daily = s.runs.add(job('daily', { id: 'u1' }), { days: [0, 1, 2, 3, 4, 5, 6], time: '22:00' }), once = s.runs.add(job('once', { id: 'u2' }), { date: '2027-01-02', time: '09:00' });
    s.runs.pause(daily, true); s.runs.pause(once, true);
    s.to('2027-01-02T23:00');
    assert.deepEqual(s.started, []);
    s.runs.pause(daily, false);
    assert.equal(s.runs.list().find((r) => r.id === daily).next, '2027-01-03T22:00');
    assert.throws(() => s.runs.pause(once, false), /already passed/);
    s.runs.remove((x) => x.job.by?.id === 'u1');
    assert.deepEqual(s.open().list().map((r) => r.scenario), ['once']);
});

test('scheduled runs: text in the list', () => {
    const now = new Date(at('2027-01-01T10:00'));
    assert.deepEqual(['2027-01-01T22:00', '2027-01-02T02:00', '2026-12-31T22:00', '2027-01-04T02:00'].map((v) => whenText(v, now)), ['Today 22:00', 'Tomorrow 02:00', 'Yesterday 22:00', 'Mon, 4 Jan 02:00'].map((t) => t.replace('Mon, 4 Jan', new Date(at('2027-01-04T02:00')).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' }))));
    assert.deepEqual([[1, 2, 3, 4, 5], [0, 1, 2, 3, 4, 5, 6], [0, 3], undefined].map((days) => repeatText({ days })), ['Weekdays', 'Every day', 'Wed, Sun', '']);
    assert.equal(offsetOf(wallClock(Date.now())), 0);
});
