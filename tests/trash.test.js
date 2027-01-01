// Unit tests for deleting & restoring workspace files. Run: npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createTrash } from '../dashboard/lib/trash.js';

const setup = (t) => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'k6-trash-'));
    t.after(() => fs.rmSync(root, { recursive: true }));
    const at = (p) => path.join(root, 'workspace', p);
    const write = (p, text) => { fs.mkdirSync(path.dirname(at(p)), { recursive: true }); fs.writeFileSync(at(p), text); };
    write('scripts/A/parameter.config.js', 'x');
    write('scripts/A/BP1/BP1.js', "const d = loadCSV(import.meta.resolve('./BP1_data.csv'));");
    write('scripts/A/BP1/BP1_data.csv', 'u\n1\n');
    write('scripts/A/BP10/BP10.js', "import { x } from '../BP1/BP1.js';");
    write('scripts/B/BP2/BP2.js', "const d = loadCSV(import.meta.resolve('../../A/BP1/BP1_data.csv'));");
    write('scripts/_template/T/T.js', '');
    write('scenarios/s1.js', "import { BP1 } from '../scripts/A/BP1/BP1.js';");
    write('scenarios/s2.js', "import { BP10 } from '../scripts/A/BP10/BP10.js';");
    return { trash: createTrash(root), has: (p) => fs.existsSync(at(p)), write, text: (p) => fs.readFileSync(at(p), 'utf8') };
};
const bp1 = { kind: 'bp', channel: 'A', bp: 'BP1' };

test('delete: usage is reported, files are moved, then restored intact', (t) => {
    const { trash, has, text } = setup(t);
    assert.deepEqual(trash.inspect(bp1), { path: 'workspace/scripts/A/BP1', files: 2, scenarios: ['s1'], scripts: ['A/BP10', 'B/BP2'] });
    assert.deepEqual(trash.inspect({ kind: 'channel', channel: 'A' }), { path: 'workspace/scripts/A', files: 4, scenarios: ['s1', 's2'], scripts: ['B/BP2'] });
    assert.deepEqual(trash.inspect({ ...bp1, kind: 'data', file: 'BP1_data.csv' }).scripts, ['A/BP1', 'B/BP2']);

    const gone = trash.remove(bp1, { id: '1', name: 'Ian' });
    assert.deepEqual([has('scripts/A/BP1'), has('scripts/A/BP10/BP10.js')], [false, true]);
    assert.deepEqual(trash.list().map((e) => [e.id, e.bp, e.by.name]), [[gone.id, 'BP1', 'Ian']]);
    trash.restore(gone.id);
    assert.equal(text('scripts/A/BP1/BP1_data.csv'), 'u\n1\n');
    assert.deepEqual(trash.list(), []);
    assert.throws(() => trash.restore(gone.id), { status: 404 });
});

test('restore does not overwrite a new file, and recreates its folder', (t) => {
    const { trash, has, write, text } = setup(t);
    const s = trash.remove({ kind: 'scenario', name: 's1' });
    write('scenarios/s1.js', 'new');
    assert.throws(() => trash.restore(s.id), { status: 409 });
    assert.equal(text('scenarios/s1.js'), 'new');
    assert.equal(trash.list().length, 1);

    const b = trash.remove(bp1), c = trash.remove({ kind: 'channel', channel: 'A' });
    assert.equal(has('scripts/A'), false);
    trash.restore(b.id);
    assert.equal(has('scripts/A/BP1/BP1.js'), true);
    assert.throws(() => trash.restore(c.id), { status: 409 });
});

test('delete: only valid workspace files', (t) => {
    const { trash } = setup(t);
    for (const bad of [{}, { kind: 'bp', channel: '..', bp: 'BP1' }, { kind: 'bp', channel: 'A' }, { kind: 'channel', channel: '_template' }, { kind: 'bp', channel: '_template', bp: 'T' },
        { kind: 'scenario', name: '../x' }, { kind: 'scenario', name: '..' }, { kind: 'data', channel: 'A', bp: 'BP1', file: 'BP1.js' }, { kind: 'data', channel: 'A', bp: 'BP1', file: '../a.csv' }, { kind: 'x', channel: 'A', bp: 'BP1' }]) {
        assert.throws(() => trash.remove(bad), { status: 400 }, JSON.stringify(bad));
    }
    assert.throws(() => trash.remove({ kind: 'bp', channel: 'A', bp: 'Other' }), { status: 404 });
    for (const id of ['../..', '..', '1-zz', '']) assert.throws(() => trash.restore(id), { status: 404 });
});
