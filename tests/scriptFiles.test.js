// Unit tests for saving scripts from the Script module. Run: npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { isLocalRequest, readScript, saveScript } from '../dashboard/lib/scriptFiles.js';

const code = (n) => `// ${n}\nexport function BP1() {}\n`;

test('saving a script: companion files are created once, edited files are never overwritten silently', (t) => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'k6-scripts-'));
    t.after(() => fs.rmSync(root, { recursive: true }));
    const at = (...p) => path.join(root, 'CH', ...p);
    const save = (o) => saveScript(root, { channel: 'CH', bp: 'BP1', code: code(1), ...o });

    const first = save({ baseUrl: "https://a.test", csvColumns: ['user', 'a,b'] });
    assert.deepEqual([first.path, first.created, first.backup, first.baseUrl], [
        'workspace/scripts/CH/BP1/BP1.js', ['workspace/scripts/CH/parameter.config.js', 'workspace/scripts/CH/BP1/BP1_data.csv'], null, 'https://a.test',
    ]);
    assert.equal(fs.readFileSync(at('BP1', 'BP1_data.csv'), 'utf8'), 'user,"a,b"\nvalue_user,"value_a,b"\n');

    // Saved again from the same form: without asking; config & CSV are left alone.
    fs.writeFileSync(at('parameter.config.js'), "export const parameter = {\n    // BASE_URL: 'old',\n    BASE_URL : \"https://b.test\",\n};");
    const second = save({ code: code(2), previous: code(1), baseUrl: 'https://a.test', csvColumns: [] });
    assert.deepEqual([second.created, second.backup, second.baseUrl], [[], null, 'https://b.test']);

    // Edited by hand (including CRLF from Windows editors): must ask, then back up.
    fs.writeFileSync(at('BP1', 'BP1.js'), code(2).replace(/\n/g, '\r\n'));
    assert.equal(save({ code: code(2) }).backup, null); // only line endings differ
    fs.writeFileSync(at('BP1', 'BP1.js'), 'manual edit');
    assert.throws(() => save({ code: code(3), previous: code(2) }), { status: 409 });
    assert.equal(fs.readFileSync(at('BP1', 'BP1.js'), 'utf8'), 'manual edit');
    assert.equal(save({ code: code(3), previous: code(2), overwrite: true }).backup, 'workspace/scripts/CH/BP1/BP1.js.bak');
    assert.equal(fs.readFileSync(at('BP1', 'BP1.js.bak'), 'utf8'), 'manual edit');

    for (const bad of ['../x', '', 'a/b', 'a b', '_template', 'NUL', '..', undefined]) assert.throws(() => save({ channel: bad }), { status: 400 }, String(bad));
    assert.throws(() => save({ bp: 'BP2', code: 'not script' }), { status: 400 });

    // CRLF files (Windows): read as LF, saved back as CRLF.
    fs.writeFileSync(at('BP1', 'BP1.js'), code(4).replace(/\n/g, '\r\n'));
    assert.equal(readScript(root, { channel: 'CH', bp: 'BP1' }).code, code(4));
    save({ code: code(5), previous: code(4) });
    assert.equal(fs.readFileSync(at('BP1', 'BP1.js'), 'utf8'), code(5).replace(/\n/g, '\r\n'));
    assert.throws(() => readScript(root, { channel: 'CH', bp: 'NO_SUCH' }), { status: 404 });
    assert.throws(() => readScript(root, { channel: '..', bp: 'BP1' }), { status: 400 });
    assert.deepEqual(fs.readdirSync(root), ['CH']);
});

test('saving a script: only from this computer', () => {
    const req = (remote, host, headers = {}, local = '10.0.0.5') => ({ socket: { remoteAddress: remote, localAddress: local }, headers: { host, ...headers } });
    for (const ok of [req('::1', 'localhost:3000'), req('::ffff:127.0.0.1', '127.0.0.1:3000'), req('::ffff:10.0.0.5', '10.0.0.5:3000'), req('::1', '[::1]:3000')]) assert.equal(isLocalRequest(ok), true);
    assert.equal(isLocalRequest(req('10.0.0.9', '10.0.0.5:3000')), false);          // another computer
    assert.equal(isLocalRequest(req('127.0.0.1', 'evil.test:3000')), false);         // DNS rebinding
    assert.equal(isLocalRequest(req('127.0.0.1', 'localhost', { 'x-forwarded-for': '10.0.0.9' })), false); // through a proxy
});
