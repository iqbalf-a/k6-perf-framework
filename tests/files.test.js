// Files sent in requests: request bodies, script code, and the files on disk. Run: npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { checkBps } from '../dashboard/lib/readiness.js';
import { describeUpload, listScripts, saveScript, saveUpload } from '../dashboard/lib/scriptFiles.js';
import { createTrash } from '../dashboard/lib/trash.js';
import { moduleError } from '../dashboard/src/lib/scriptTemplate.js';
import { fileSources, parseScript, setProp, usedFiles, useFile } from '../dashboard/src/lib/scriptTree.js';
import { bodyText, encodeBody } from '../framework/http/body.js';
import { contentTypeOf } from '../framework/data/fileTypes.js';
import { filePathOf } from '../framework/utils/filePath.js';

const photo = { data: new ArrayBuffer(2048), filename: 'photo.jpg', content_type: 'image/jpeg' };
const json = { 'content-type': 'application/json' };

test('request body: JSON, form, form with files, and one file', () => {
    assert.deepEqual(encodeBody({ a: 1 }, json), { body: '{"a":1}' });
    assert.deepEqual(encodeBody({ a: 1 }, { 'Content-Type': 'application/x-www-form-urlencoded' }), { body: { a: 1 } });
    assert.deepEqual(encodeBody('text', json), { body: 'text' });
    assert.deepEqual(encodeBody({ photo, n: 3, no: null, list: [1, 2], deep: { a: 1 } }, json), { body: { photo, n: '3', no: '', list: '[1,2]', deep: '{"a":1}' }, contentType: null });
    assert.deepEqual(encodeBody(photo, json), { body: photo.data, contentType: 'image/jpeg' });
    assert.throws(() => encodeBody({ photos: [photo, photo] }, json), /its own field name/);
});

test('request body in logs: file content is never written out', () => {
    assert.equal(bodyText({ photo, note: 'x' }), '{"photo":"[file photo.jpg, image/jpeg, 2.0 KB]","note":"x"}');
    assert.deepEqual([bodyText(photo.data), bodyText('a=1'), bodyText(null), bodyText({ a: 1 })], ['[binary, 2.0 KB]', 'a=1', null, '{"a":1}']);
    assert.deepEqual(['A.JPG', 'x.pdf', 'noext', 'a.b.xlsx', 'x.zzz'].map(contentTypeOf), ['image/jpeg', 'application/pdf', 'application/octet-stream', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'application/octet-stream']);
});

const SCRIPT = `import { runScript, api } from '../../../../framework/index.js';
import { parameter } from '../parameter.config.js';

export function BP1() {
    runScript({ name: 'BP1', parameter, fn: (data, session) => {
        api({ url: '/upload', method: 'POST', body: { note: 'x' } });
    } });
}
`;
const body = (src) => parseScript(src).roots[0].children.find((c) => c.kind === 'fn').children[0].object.items.find((it) => it.key === 'body');
const addField = (src, key, file) => useFile(src, file, (id) => setProp(src, body(src).object, key, id));

test('script code: files are loaded once at the top, and dropped when no longer used', () => {
    let code = addField(SCRIPT, 'photo', 'my photo 1.jpg');
    assert.match(code, /import \{ runScript, api, loadFile \}[\s\S]*config\.js';\n\nconst myPhoto1 = loadFile\(import\.meta\.resolve\('\.\/my photo 1\.jpg'\)\);\n\nexport/);
    assert.match(code, /body: \{ note: 'x', photo: myPhoto1 \}/);
    code = addField(code, 'copy', 'my photo 1.jpg');                     // same file: same name
    assert.deepEqual(fileSources(code), [{ id: 'myPhoto1', file: 'my photo 1.jpg' }]);
    code = addField(code, 'photo', 'data.pdf');                          // data is taken
    code = addField(code, 'copy', '2027.png');
    assert.deepEqual(fileSources(code), [{ id: 'data2', file: 'data.pdf' }, { id: 'file2027', file: '2027.png' }]);
    assert.equal(useFile(SCRIPT, 'new.txt', (id) => setProp(SCRIPT, body(SCRIPT).object, 'n', id)).includes('const newFile = loadFile('), true);
    assert.deepEqual(usedFiles(`const d = loadCSV(import.meta.resolve('./d.csv'));\n${code}`), ['d.csv', 'data.pdf', '2027.png']);
    assert.equal(moduleError(code), null);
});

test('files on disk: names, replacing, listing, copying with the script, and deleting', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'files-')), dir = path.join(root, 'workspace', 'scripts'), at = { channel: 'Shop', bp: 'BP1' };
    for (const bad of ['../x.jpg', 'a/b.jpg', 'x.js', 'x.mjs', '.env', 'con.txt', 'a%20b.jpg', 'x.bak', '', 'x.jpg ', undefined]) assert.throws(() => saveUpload(dir, { ...at, file: bad }, Buffer.from('x')), /cannot be used/, String(bad));
    saveUpload(dir, { ...at, file: 'photo.jpg' }, Buffer.from([1, 2, 3]));
    saveUpload(dir, { ...at, file: 'photo.jpg' }, Buffer.from([1, 2, 3]));       // same content
    assert.throws(() => saveUpload(dir, { ...at, file: 'photo.jpg' }, Buffer.from([9])), (e) => e.status === 409);
    saveUpload(dir, { ...at, file: 'photo.jpg', overwrite: true }, Buffer.from([9]));
    assert.deepEqual([...fs.readFileSync(path.join(dir, 'Shop/BP1/photo.jpg.bak'))], [1, 2, 3]);
    const code = addField(SCRIPT, 'photo', 'photo.jpg');
    saveScript(dir, { ...at, code });
    assert.deepEqual(listScripts(dir)[0].bps, [{ bp: 'BP1', script: true, data: [], files: ['photo.jpg'] }]);
    const info = describeUpload(dir, { ...at, file: 'photo.jpg' });
    assert.deepEqual([info.size, info.type, info.used], [1, 'image/jpeg', true]);
    const copy = saveScript(dir, { channel: 'Shop', bp: 'BP2', code, filesFrom: [at] });
    assert.ok(copy.created.includes('workspace/scripts/Shop/BP2/photo.jpg'));
    const trash = createTrash(root), target = { kind: 'data', ...at, file: 'photo.jpg' };
    assert.deepEqual(trash.inspect(target).scripts, ['Shop/BP1']);
    const { id } = trash.remove(target);
    assert.equal(checkBps(dir, [{ name: 'BP1', fn: 'BP1', importPath: '../scripts/Shop/BP1/BP1.js' }])[0].problem, 'file photo.jpg not found');
    trash.restore(id);
    assert.equal(checkBps(dir, [{ name: 'BP1', fn: 'BP1', importPath: '../scripts/Shop/BP1/BP1.js' }])[0].problem, null);
    assert.throws(() => trash.remove({ ...target, file: 'BP1.js' }), /Invalid file/);
});

test('file paths with spaces are opened by their name on disk', () => {
    assert.deepEqual(['file:///a/my%20file.csv', './my%20file.csv', 'file:///a/100%.csv'].map(filePathOf), ['file:///a/my file.csv', './my%20file.csv', 'file:///a/100%.csv']);
});
