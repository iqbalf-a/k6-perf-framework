// Deleting test results while keeping their figures. Run: npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createResultStorage } from '../dashboard/lib/resultStorage.js';
import { listKept, listResults, previousRun, readSummary, trendOf, writeSummary } from '../dashboard/lib/runSummary.js';
import { createSettings } from '../dashboard/lib/settings.js';
import { beyondKeep } from '../dashboard/shared/retention.js';

function setup() {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'results-')), dir = path.join(root, 'results'), s = { dir, running: null, busy: false, read: [] };
    fs.mkdirSync(dir);
    s.add = (name, day, summary = { reqs: day, tx: [{ name: 'Login', n: 5, p95: day }] }) => {
        fs.writeFileSync(path.join(dir, `${name}.csv`), 'x');
        fs.utimesSync(path.join(dir, `${name}.csv`), day * 86400, day * 86400);
        if (summary) writeSummary(dir, `${name}.csv`, summary);
    };
    s.settings = () => createSettings(path.join(root, '.studio', 'settings.json'));
    s.storage = createResultStorage({
        dir, settings: s.settings(), running: () => s.running, busy: () => s.busy,
        summarize: async (file) => { s.read.push(path.basename(file)); if (/broken/.test(file)) throw new Error('out of memory'); if (/other/.test(file)) throw Object.assign(new Error('not k6'), { status: 400 }); writeSummary(dir, path.basename(file), { reqs: 1, tx: [] }); },
    });
    s.names = () => listResults(dir).map((r) => r.name.replace('.csv', ''));
    return s;
}
const name = (scenario, mode, day) => `${scenario}_${mode}_2027-01-${String(day).padStart(2, '0')}-10-00-00`;

test('results: only runs beyond the last N of each scenario and mode', () => {
    const r = (id, scenario, mode, mtime, running) => ({ name: id, scenario, mode, mtime, running });
    const list = [r('a1', 'a', 'loadtest', 1), r('a3', 'a', 'loadtest', 3), r('a2', 'a', 'loadtest', 2), r('b1', 'a', 'stress', 1), r('own', null, null, 0), r('a0', 'a', 'loadtest', 0, true)];
    assert.deepEqual(beyondKeep(list, 2).map((x) => x.name), ['a1']);
    assert.deepEqual(beyondKeep(list, 1).map((x) => x.name), ['a2', 'a1']);
    for (const none of [null, undefined, 0, -1, 1.5, '2', NaN, 1001]) assert.deepEqual(beyondKeep(list, none), []);
});

test('results: a deleted CSV leaves its figures in the trend, at its own time', async () => {
    const s = setup(), a = name('shop', 'loadtest', 1), b = name('shop', 'loadtest', 2);
    s.add(a, 1); s.add(b, 2);
    await s.storage.remove(s.storage.find(`${b}.csv`));
    assert.deepEqual(s.names(), [a]);
    assert.deepEqual(trendOf(s.dir, { scenario: 'shop', mode: 'loadtest' }).map((r) => [r.name, r.at, Boolean(r.path), r.summary.reqs]), [[`${a}.csv`, 86400e3, true, 1], [`${b}.csv`, 2 * 86400e3, false, 2]]);
    assert.equal(previousRun(s.dir, 'shop', 'loadtest').tx.Login.p95, 2);
    const kept = s.storage.find(`${b}.csv`);
    assert.equal(kept.kept, true);
    await s.storage.remove(kept, { figures: false });
    assert.deepEqual([listKept(s.dir), s.storage.find(`${b}.csv`)], [[], null]);
    await s.storage.remove(s.storage.find(`${a}.csv`), { figures: false });
    assert.deepEqual(fs.readdirSync(s.dir), []);
});

test('results: a CSV deleted outside the dashboard also keeps its figures', () => {
    const s = setup(), a = name('shop', 'loadtest', 1);
    s.add(a, 1); fs.rmSync(path.join(s.dir, `${a}.csv`));
    fs.writeFileSync(path.join(s.dir, 'notes.json'), '{"reqs":1}');       // not a run
    assert.deepEqual(listKept(s.dir).map((r) => [r.name, r.scenario]), [[`${a}.csv`, 'shop']]);
});

test('results: figures are read before the CSV goes, but never during a test', async () => {
    const s = setup(), a = name('shop', 'loadtest', 1), other = name('other', 'loadtest', 1), broken = name('broken', 'loadtest', 1);
    for (const n of [a, other, broken]) s.add(n, 1, null);
    const remove = (n, options) => s.storage.remove(s.storage.find(`${n}.csv`), options);
    s.busy = true;
    await assert.rejects(remove(a), /disturb the running test/);
    await remove(other, { figures: false });
    s.busy = false;
    await remove(a);
    assert.equal(readSummary(s.dir, `${a}.csv`).reqs, 1);
    await assert.rejects(remove(broken), /out of memory/);
    assert.deepEqual(s.names(), [broken]);
});

test('results: a file that is being written is not deleted', async () => {
    const s = setup(), a = name('shop', 'loadtest', 1), now = name('shop', 'loadtest', 3);
    s.add(a, 1); s.running = `${a}.csv`;
    await assert.rejects(s.storage.remove(s.storage.find(`${a}.csv`)), /still being written/);
    fs.writeFileSync(path.join(s.dir, `${now}.csv`), 'x');      // from the terminal: fresh and without a summary
    await assert.rejects(s.storage.remove(s.storage.find(`${now}.csv`), { figures: false }), /still being written/);
});

test('results: keeping the last runs is off until it is set, and survives a restart', async () => {
    const s = setup();
    for (const day of [1, 2, 3, 4]) s.add(name('shop', 'loadtest', day), day);
    s.add(name('shop', 'stress', 1), 1); s.add('my-own-file', 0, null); s.add(name('broken', 'loadtest', 1), 1, null); s.add(name('broken', 'loadtest', 2), 2);
    assert.deepEqual(await s.storage.cleanup(), { deleted: 0, bytes: 0, failed: 0 });
    for (const bad of [0, 2.5, '3', 5000]) await assert.rejects(s.storage.setKeep(bad), /between 1 and 1000/);
    const done = await s.storage.setKeep(2);
    assert.deepEqual([done.deleted, done.failed], [2, 0]);
    assert.equal(s.settings().get('results').keep, 2);
    s.add(name('shop', 'loadtest', 5), 5);
    await Promise.all([s.storage.cleanup(), s.storage.cleanup()]);
    assert.deepEqual(s.names().filter((n) => n.startsWith('shop_loadtest')), [name('shop', 'loadtest', 5), name('shop', 'loadtest', 4)]);
    assert.equal(trendOf(s.dir, { scenario: 'shop', mode: 'loadtest' }).length, 5);
    assert.equal((await s.storage.setKeep(1)).failed, 1);       // its figures could not be read: the CSV stays
    assert.ok(s.names().includes(name('broken', 'loadtest', 1)) && s.names().includes('my-own-file'));
    assert.deepEqual(await s.storage.setKeep(null), { deleted: 0, bytes: 0, failed: 0 });
    assert.equal(s.storage.keep, null);
});
