// Unit test pendamping editor kode: warna, saran, dan mengetik. Jalankan: npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { commentLines, expand, findAll, formatIndent, highlight, importEdit, indentLines, newLine, placeOf, suggest } from '../dashboard/src/lib/codeText.js';
import { parseScript } from '../dashboard/src/lib/scriptTree.js';

const plain = (html) => html.replace(/<[^>]+>/g, '').replace(/&lt;/g, '<').replace(/&amp;/g, '&');
const root = new URL('../', import.meta.url);

test('highlight: teksnya tidak pernah berubah, termasuk kode yang belum selesai', () => {
    const files = ['workspace/scripts/_template/BPxxx_NamaBP/BPxxx_NamaBP.js', 'workspace/scripts/_exampleChannel/PizzaOrder/PizzaOrder.js', 'framework/http/request.js'].map((f) => fs.readFileSync(new URL(f, root), 'utf8').replace(/\r\n/g, '\n'));
    for (const src of [...files, '', "api({ url: 'belum", '`a ${b', '`a ${ {x:1} } <b>&amp; `', '/* belum', 'a / b / c', '\\', 'x = /[/]/g;\ny']) {
        assert.equal(highlight(src).map(plain).join('\n'), src);
        for (let cut = 0; cut < Math.min(src.length, 400); cut += 7) assert.equal(highlight(src.slice(0, cut)).map(plain).join('\n'), src.slice(0, cut));
    }
});

test('highlight: warna sesuai jenisnya', () => {
    assert.equal(highlight('const a = 1; // x')[0], '<span class="c-keyword">const</span> a = <span class="c-number">1</span>; <span class="c-comment">// x</span>');
    assert.match(highlight('`/a/${session.id}`')[0], /c-string">`\/a\/<\/span><span class="c-object">\$\{<\/span><span class="c-object">session/);
    assert.match(highlight('x = "<b>"')[0], /&lt;b>/);
    assert.ok(!highlight('a / b / c')[0].includes('c-string'));
});

const labels = (src, names, asked) => suggest(src, src.length, names, asked)?.items.map((i) => i.label) ?? null;

test('suggest: sesudah session., data., parameter.', () => {
    const names = { session: ['token', 'orderId'], data: ['username'], parameter: ['BASE_URL'] };
    assert.deepEqual(labels('session.', names), ['token', 'orderId']);
    assert.deepEqual(labels('x = `/api/${session.or', names), ['orderId']);
    assert.deepEqual(labels('data.', names), ['username']);
    assert.equal(labels('a.session.', names), null);
    assert.equal(labels('lain.', names), null);
});

test('suggest: isian api, extract, dan fungsi framework', () => {
    assert.deepEqual(labels('api({\n    tim', {}), ['timeout']);
    assert.ok(labels("api({ url: '/a', ", {}, true).includes('extract'));
    assert.deepEqual(labels("api({ extract: [{ name: 'a', ri", {}), ['right']);
    assert.equal(labels('trans', {})[0], 'transaction');
    assert.equal(labels("'trans", {}), null);
    assert.equal(labels('// trans', {}), null);
    assert.equal(labels('const tra', {}), null);
    assert.equal(labels('', {}), null);
    assert.ok(labels('// catatan\ntrans', {}).includes('transaction'));
});

test('expand & importEdit: sisipan beserta import-nya', () => {
    assert.deepEqual(expand("a('$0', {\n});", '  '), { text: "a('', {\n  });", caret: 3 });
    const src = "import { api } from '../../../../framework/index.js';\nx();\n";
    const edit = importEdit(src, 'think');
    assert.match(src.slice(0, edit.start) + edit.text + src.slice(edit.end), /^import \{ api, think \} from/);
    assert.equal(importEdit(src, 'api'), null);
});

test('mengetik: Enter, Tab banyak baris, komentar bolak-balik', () => {
    const enter = (src, at) => { const { text, caret } = newLine(src, at, at); return [src.slice(0, at) + text + src.slice(at), at + caret]; };
    assert.deepEqual(enter('  a;', 4), ['  a;\n  ', 7]);
    assert.deepEqual(enter('f({})', 3), ['f({\n    \n})', 8]);
    const use = (src, r) => src.slice(0, r.start) + r.text + src.slice(r.end);
    assert.equal(use('a\nb\nc', indentLines('a\nb\nc', 0, 3)), '    a\n    b\nc');
    const src = '    a\n\n      b\nc', on = use(src, commentLines(src, 0, 14));
    assert.equal(on, '    // a\n\n    //   b\nc');
    assert.equal(use(on, commentLines(on, 0, on.length - 2)), src);
});

test('findAll & placeOf', () => {
    assert.deepEqual(findAll('Aa aA', 'aa'), [0, 3]);
    assert.deepEqual(findAll('abc', ''), []);
    assert.deepEqual(placeOf('ab\ncd', 4), { line: 1, col: 1 });
});

test('indentasi dirapikan tanpa mengubah isi', () => {
    const messy = "export function A() {\n  runScript({ name: 'A', fn: (data, session) => {\ntransaction('T', () => {\n        api({ url: `/a\n  tetap ${x}`,\n   body: {\n a: 1 } });   \n      });\n// komentar\n const a =\n1;\n   list\n.map((x) => x)\n .filter(Boolean);\n  } });\n}\n";
    assert.equal(formatIndent(messy), "export function A() {\n    runScript({ name: 'A', fn: (data, session) => {\n        transaction('T', () => {\n            api({ url: `/a\n  tetap ${x}`,\n                body: {\n                    a: 1 } });\n        });\n        // komentar\n        const a =\n            1;\n        list\n            .map((x) => x)\n            .filter(Boolean);\n    } });\n}\n");
    assert.equal(formatIndent('f({\n  a'), 'f({\n  a');                  // belum selesai diketik
    assert.equal(formatIndent('switch (a) {\ncase 1:\nb();\nbreak;\ndefault:\nc();\n}'), 'switch (a) {\n    case 1:\n        b();\n        break;\n    default:\n        c();\n}');
    assert.equal(formatIndent("runScript({ name: 'A',\n  fn: () => {\n  a();\n}});"), "runScript({ name: 'A',\nfn: () => {\n    a();\n}});");
    for (const file of ['_template/BPxxx_NamaBP/BPxxx_NamaBP.js', '_exampleChannel/PizzaOrder/PizzaOrder.js']) {
        const src = fs.readFileSync(new URL(`../workspace/scripts/${file}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
        const out = formatIndent(src), squash = (s) => s.replace(/[ \t]+/g, '');
        assert.equal(squash(out), squash(src), file);
        assert.equal(formatIndent(out), out, file);
        assert.equal(parseScript(out).error, parseScript(src).error, file);
    }
});
