// Unit tests for the response view, transaction summary, and script content search. Run: npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { listTransactions, searchScripts, swapSleep } from '../dashboard/lib/scriptFiles.js';
import { insertValue } from '../dashboard/src/lib/codeText.js';
import { FRAMEWORK, importUsed, VALUES } from '../dashboard/src/lib/functions.js';
import { isHtml, isXml, pageOf, prettyXml } from '../dashboard/src/lib/pretty.js';
import { parseScript } from '../dashboard/src/lib/scriptTree.js';
import { uniqueNumber } from '../framework/utils/random.js';
import { niceScale, reportHtml } from '../dashboard/src/lib/report.js';
import { summarize } from '../dashboard/src/lib/testResults.js';

test('XML is formatted and positions map back to the original text', () => {
    const raw = '<?xml version="1.0"?><a><b id="1">content</b><c/><d></d><e><f><![CDATA[x < y]]></f></e></a>';
    assert.ok(isXml(raw));
    const { text, toRaw } = prettyXml(raw);
    assert.equal(text, '<?xml version="1.0"?>\n<a>\n  <b id="1">content</b>\n  <c/>\n  <d></d>\n  <e>\n    <f><![CDATA[x < y]]></f>\n  </e>\n</a>');
    for (const part of ['content', '<c/>', 'x < y', '</a>']) assert.equal(toRaw(text.indexOf(part)), raw.indexOf(part), part);
    assert.equal(isXml('<!doctype html><html></html>'), false);
    assert.ok(isXml('<soap:Envelope xmlns:soap="x"></soap:Envelope>'));
    assert.equal(isXml('hello'), false);
});

test('an HTML page uses its original address and does not run scripts', () => {
    assert.ok(isHtml('<p>x</p>', 'text/html; charset=utf-8'));
    const page = pageOf('<html><head><title>x</title></head></html>', 'http://a/b?x=1&y="2"');
    assert.ok(page.startsWith('<html><head><meta http-equiv="Content-Security-Policy" content="default-src \'none\';'));
    assert.ok(page.includes('<base href="http://a/b?x=1&amp;y=&quot;2&quot;">'));
});

test('transaction summary over all iterations', () => {
    const rows = summarize([
        { name: 'Login', ok: true, duration: 100, init: true },
        { name: 'Search', ok: true, duration: 10 }, { name: 'Search', ok: false, duration: 30 },
    ]);
    assert.deepEqual(rows[1], { name: 'Search', init: undefined, pass: 1, fail: 1, min: 10, max: 30, avg: 20 });
    assert.equal(rows[0].init, true);
});

test('search the content of all scripts', (t) => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'k6-search-'));
    t.after(() => fs.rmSync(root, { recursive: true }));
    fs.mkdirSync(path.join(root, 'CH', 'A'), { recursive: true });
    fs.writeFileSync(path.join(root, 'CH', 'parameter.config.js'), 'x\r\n  BASE_URL: "https://sample/API"\r\n');
    fs.writeFileSync(path.join(root, 'CH', 'A', 'A.js'), "api({ url: '/api/login' });\napi({ url: '/api/x' });\n");
    assert.deepEqual(searchScripts(root, { q: '/api' }, 2), {
        total: 3,
        hits: [{ channel: 'CH', bp: null, line: 2, text: 'BASE_URL: "https://sample/API"' }, { channel: 'CH', bp: 'A', line: 1, text: "api({ url: '/api/login' });" }],
    });
    assert.deepEqual(searchScripts(root, { q: 'a' }), { total: 0, hits: [] });
});

test('sleep from k6 is replaced without shifting lines', () => {
    assert.equal(swapSleep("import http from 'k6/http';\n"), null);
    assert.equal(swapSleep("import { check } from 'k6';\n"), null);
    assert.equal(swapSleep("import { sleep } from 'k6';\nsleep(1);"), "import { sleep } from '../../../../framework/core/pause.js';\nsleep(1);");
    const out = swapSleep("import {\n  check,\n  sleep as pause,\n} from 'k6';\nx");
    assert.equal(out.split('\n').length, 5);
    assert.match(out, /^import \{ check \} from 'k6'; import \{ sleep as pause \} from '..\/..\/..\/..\/framework\/core\/pause\.js';/);
});

test('values are inserted into text fields and the body', () => {
    const at = (src, isCode) => { const a = src.indexOf('|'), b = src.lastIndexOf('|'), clean = src.replace(/\|/g, ''); return insertValue(clean, a, b === a ? a : b - 1, 'uuid()', isCode).text; };
    assert.equal(at('/api/|', false), '/api/${uuid()}');
    assert.equal(at('/api/${session|.id}/x', false), '/api/${uuid()}/x');
    assert.equal(at('/api/|123|', false), '/api/${uuid()}');
    assert.equal(at('{ ref: | }', true), '{ ref: uuid() }');
    assert.equal(at("{ ref: '|' }", true), '{ ref: uuid() }');
    assert.equal(at('{ "ref": "|old|" }', true), '{ "ref": uuid() }');
    assert.equal(at("{ ref: 'REF-|' }", true), '{ ref: `REF-${uuid()}` }');
    assert.equal(at('{ ref: `REF-|` }', true), '{ ref: `REF-${uuid()}` }');
});

test('dynamic values produce valid code and a sample', () => {
    const real = Object.keys(FRAMEWORK);
    for (const v of VALUES) {
        const { code, sample } = v.make(Object.fromEntries(v.fields.map(([k, , first]) => [k, first])));
        assert.ok(String(sample).length > 0, v.id);
        new Function(`return () => ${code}`);
        const fn = /^(\w+)\(/.exec(code)?.[1];
        if (fn) assert.ok(real.includes(fn), fn);
    }
    assert.throws(() => VALUES.find((v) => v.id === 'int').make({ min: '9', max: '1' }), /at least 9/);
    assert.equal(VALUES.find((v) => v.id === 'date').make({ format: 'YYYY-MM-DD', shift: '-7' }).code, "daysAgo(7, 'YYYY-MM-DD')");
});

test('every listed function exists in the framework', () => {
    const barrel = fs.readFileSync(new URL('../framework/index.js', import.meta.url), 'utf8');
    for (const name of Object.keys(FRAMEWORK)) assert.match(barrel, new RegExp(`\\b${name}\\b`), name);
});

test('newly used functions are imported as well', () => {
    const src = "import { api } from '../../../../framework/index.js';\napi({ url: '/a' });\n";
    assert.match(importUsed(src, src.replace("'/a'", '`/a/${uuid()}`')), /import \{ api, uuid \}/);
    const own = `const uuid = () => 1;\n${src}`;
    assert.equal(importUsed(own, `${own}uuid();`), `${own}uuid();`);
});

test('unique numbers do not repeat', () => {
    const all = Array.from({ length: 5000 }, () => uniqueNumber('R'));
    assert.equal(new Set(all).size, all.length);
    assert.match(all[0], /^R\d{16}$/);
});

test('all transactions from every script', (t) => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'k6-trx-'));
    t.after(() => fs.rmSync(root, { recursive: true }));
    const write = (bp, code) => { fs.mkdirSync(path.join(root, 'CH', bp), { recursive: true }); fs.writeFileSync(path.join(root, 'CH', bp, `${bp}.js`), code); };
    write('A', "export function A() {\n  runScript({ name: 'A',\n    init: () => {\n      transaction('Login', () => { api({ url: '/l' }); });\n    },\n    fn: () => {\n      transaction('Search', () => { api({ url: '/a' }); api({ url: '/b' }); });\n    } });\n}\n");
    write('B', 'export const x = 1;\n');
    assert.ok(!parseScript(fs.readFileSync(path.join(root, 'CH', 'A', 'A.js'), 'utf8')).error);
    assert.deepEqual(listTransactions(root), {
        transactions: [
            { name: 'Login', channel: 'CH', bp: 'A', line: 4, requests: 1, once: true },
            { name: 'Search', channel: 'CH', bp: 'A', line: 7, requests: 2, once: false },
        ],
        skipped: ['CH/B'],
    });
});

test('the HTML report stands alone and its values are safe', () => {
    const html = reportHtml({
        title: 'test </title><script>x', lines: ['a & b'], kpis: [{ label: 'p95', value: '10 ms', sub: '' }],
        charts: [{ title: 'RT', times: [1000, 2000, 3000], origin: 1000, series: [{ label: '</script>', data: [1, null, 3], color: 'var(--s1)' }, { label: 'b', data: [null, 5, null], color: 'red' }] }],
        tables: [{ title: 'T', columns: [{ key: 'n', label: 'Name' }, { key: 'v', label: 'Value', format: (v) => `${v}!`, className: () => 'text-bad' }], rows: [{ n: '<b>', v: 2 }] }, { title: 'Empty', columns: [], rows: [] }],
    });
    assert.equal(html.match(/<script/g).length, 2);                    // chart data + value viewer
    assert.ok(!/(src|href)=/.test(html), 'loads nothing from outside');
    assert.match(html, /<td class="l">&lt;b&gt;<\/td><td class=" bad">2!<\/td>/);
    assert.ok(!html.includes('Empty'));
    assert.match(html, /<path d="M58 [\d.]+L628 [\d.]+"/);
    assert.match(html, /<circle cx="343"/);
    assert.deepEqual([niceScale(0), niceScale(7), niceScale(1240)], [{ top: 1, step: 1 }, { top: 8, step: 2 }, { top: 1500, step: 500 }]);
});
