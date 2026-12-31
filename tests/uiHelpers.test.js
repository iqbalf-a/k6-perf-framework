// Unit test tampilan respons, ringkasan transaksi, dan pencarian isi script. Jalankan: npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { searchScripts, swapSleep } from '../dashboard/lib/scriptFiles.js';
import { isHtml, isXml, pageOf, prettyXml } from '../dashboard/src/lib/pretty.js';
import { summarize } from '../dashboard/src/lib/testResults.js';

test('XML dirapikan dan posisinya kembali ke teks asli', () => {
    const raw = '<?xml version="1.0"?><a><b id="1">isi</b><c/><d></d><e><f><![CDATA[x < y]]></f></e></a>';
    assert.ok(isXml(raw));
    const { text, toRaw } = prettyXml(raw);
    assert.equal(text, '<?xml version="1.0"?>\n<a>\n  <b id="1">isi</b>\n  <c/>\n  <d></d>\n  <e>\n    <f><![CDATA[x < y]]></f>\n  </e>\n</a>');
    for (const part of ['isi', '<c/>', 'x < y', '</a>']) assert.equal(toRaw(text.indexOf(part)), raw.indexOf(part), part);
    assert.equal(isXml('<!doctype html><html></html>'), false);
    assert.ok(isXml('<soap:Envelope xmlns:soap="x"></soap:Envelope>'));
    assert.equal(isXml('halo'), false);
});

test('halaman HTML memakai alamat aslinya dan tidak menjalankan script', () => {
    assert.ok(isHtml('<p>x</p>', 'text/html; charset=utf-8'));
    const page = pageOf('<html><head><title>x</title></head></html>', 'http://a/b?x=1&y="2"');
    assert.ok(page.startsWith('<html><head><meta http-equiv="Content-Security-Policy" content="default-src \'none\';'));
    assert.ok(page.includes('<base href="http://a/b?x=1&amp;y=&quot;2&quot;">'));
});

test('ringkasan transaksi dari semua iterasi', () => {
    const rows = summarize([
        { name: 'Login', ok: true, duration: 100, init: true },
        { name: 'Cari', ok: true, duration: 10 }, { name: 'Cari', ok: false, duration: 30 },
    ]);
    assert.deepEqual(rows[1], { name: 'Cari', init: undefined, pass: 1, fail: 1, min: 10, max: 30, avg: 20 });
    assert.equal(rows[0].init, true);
});

test('cari di isi semua script', (t) => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'k6-cari-'));
    t.after(() => fs.rmSync(root, { recursive: true }));
    fs.mkdirSync(path.join(root, 'CH', 'A'), { recursive: true });
    fs.writeFileSync(path.join(root, 'CH', 'parameter.config.js'), 'x\r\n  BASE_URL: "https://contoh/API"\r\n');
    fs.writeFileSync(path.join(root, 'CH', 'A', 'A.js'), "api({ url: '/api/login' });\napi({ url: '/api/x' });\n");
    assert.deepEqual(searchScripts(root, { q: '/api' }, 2), {
        total: 3,
        hits: [{ channel: 'CH', bp: null, line: 2, text: 'BASE_URL: "https://contoh/API"' }, { channel: 'CH', bp: 'A', line: 1, text: "api({ url: '/api/login' });" }],
    });
    assert.deepEqual(searchScripts(root, { q: 'a' }), { total: 0, hits: [] });
});

test('sleep dari k6 diganti tanpa menggeser baris', () => {
    assert.equal(swapSleep("import http from 'k6/http';\n"), null);
    assert.equal(swapSleep("import { check } from 'k6';\n"), null);
    assert.equal(swapSleep("import { sleep } from 'k6';\nsleep(1);"), "import { sleep } from '../../../../framework/core/pause.js';\nsleep(1);");
    const out = swapSleep("import {\n  check,\n  sleep as jeda,\n} from 'k6';\nx");
    assert.equal(out.split('\n').length, 5);
    assert.match(out, /^import \{ check \} from 'k6'; import \{ sleep as jeda \} from '..\/..\/..\/..\/framework\/core\/pause\.js';/);
});
