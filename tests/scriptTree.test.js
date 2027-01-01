// Unit tests for the Script Editor: code <-> tree. Run: npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
    addExtract, addHeaderRow, appendScript, checkEdit, dataNames, readExpect, writeExpect, addInit, ensureImport, findNode, headerFlow, insertNode, moveNode, nodeText, parseScript, readExpression, readExtract, readText,
    removeItem, removeNode, renameBp, replace, setCsv, setProp, statusText, turnOff, turnOn, walk, writeExpression, writeExtract, writeStatus, writeText,
} from '../dashboard/src/lib/scriptTree.js';
import { buildScript, moduleError } from '../dashboard/src/lib/scriptTemplate.js';

const SRC = `import { sleep } from 'k6';
import {
    runScript, transaction, api,
} from '../../../../framework/index.js';
import { parameter } from '../parameter.config.js';

const RE = /[/"'\`{]/g; // trap lexer

export function BP1() {
    runScript({
        name: 'BP1', parameter, fn: (data, session) => {
            let tx = '';
            // ── Login ──
            tx = 'BP1_01_Login'
            transaction(tx, () => {
                const res = api({
                    name: 'login', // name
                    url: \`\${parameter.BASE_URL}/login?x={\`,
                    method: 'POST',
                    body: JSON.stringify({
                        user: data.user,
                    }),
                    extract: [
                        { name: 'token', type: 'jsonpath', path: '$.a' },
                    ]
                });
                if (!res) throw new Error('x');
            }); // done
            sleep(1);

            for (let i = 0; i < 3; i++) {
                transaction(\`BP1_02_\${i}\`, () => { api({ url: '/x' }); });
            }
            if (session.a) { api({ url: '/a' }) } else { api({ url: '/b' }) }
            addAutoHeader('A', session.token);
            think(1, 3);
        }
    });
}
`;
const shape = (src) => { const out = []; const doc = parseScript(src); assert.equal(doc.error, null, doc.error); walk(doc.roots, (n) => out.push(`${n.path}:${n.kind}`)); return out; };
const valid = (src) => assert.equal(moduleError(src), null, src);
const at = (src, path) => findNode(parseScript(src), path);

test('tree: the structure is read, including hand-written scripts', () => {
    assert.deepEqual(shape(SRC), [
        '0:bp', '0.fn:fn', '0.fn.0:code', '0.fn.1:transaction', '0.fn.1.0:api', '0.fn.1.1:code', '0.fn.2:delay',
        '0.fn.3:block', '0.fn.3.0:transaction', '0.fn.3.0.0:api', '0.fn.4:code', '0.fn.5:header', '0.fn.6:delay',
    ]);
    for (const f of ['_exampleChannel/PizzaOrder/PizzaOrder.js', '_template/BPxxx_Name/BPxxx_Name.js']) {
        const src = fs.readFileSync(new URL(`../workspace/scripts/${f}`, import.meta.url), 'utf8');
        assert.ok(shape(src).length > 2, f);
        assert.ok(shape(src.replace(/\n/g, '\r\n')).length > 2, `${f} CRLF`);
    }
    assert.match(parseScript('export function A() { runScript({ fn: () => { api({ } }); }').error, /Bracket/);
    assert.match(parseScript('const a = 1;').error, /runScript/);
});

test('tree: changing a field only replaces that part', () => {
    // Transaction names stored in a variable can be read and edited too.
    const trx = at(SRC, '0.fn.1');
    assert.equal(replace(SRC, trx.name, writeText('New')), SRC.replace("'BP1_01_Login'", "'New'"));
    const obj = (src) => at(src, '0.fn.1.0').object;
    const prop = (src, key) => obj(src).items.find((i) => i.key === key);
    assert.equal(readText(prop(SRC, 'url').value.source), '${parameter.BASE_URL}/login?x={');
    assert.equal(replace(SRC, prop(SRC, 'name').value, writeText("it's")), SRC.replace("name: 'login'", "name: 'it\\'s'"));

    const body = prop(SRC, 'body').value;
    assert.equal(readExpression(SRC, body), 'JSON.stringify({\n    user: data.user,\n})');
    assert.equal(replace(SRC, body, writeExpression(SRC, body.start, readExpression(SRC, body))), SRC); // round trip = same

    let s = setProp(SRC, obj(SRC), 'expectedStatus', '201');
    assert.ok(s.includes("                    ],\n                    expectedStatus: 201,\n                });"), s);
    s = setProp(s, obj(s), 'body', null);
    assert.ok(!s.includes('JSON.stringify')); assert.ok(s.includes('// name')); valid(s);
    s = addHeaderRow(s, obj(s), 'X-A', '1');
    s = addHeaderRow(s, obj(s), 'Accept', 'b');
    assert.ok(s.includes("headers: { 'X-A': '1', Accept: 'b' },"), s);
    s = addExtract(s, obj(s), { name: 'id', type: 'regex', rule: '/a(b)/i', all: true });
    assert.ok(s.includes("\n                        { name: 'id', type: 'regex', pattern: /a(b)/i, all: true },\n                    ],"), s);
    const rows = prop(s, 'extract').array;
    assert.deepEqual(readExtract(rows.items[1]), { name: 'id', type: 'regex', rule: '/a(b)/i', all: true, notFound: '' });
    s = removeItem(s, rows, 0);
    assert.equal(prop(s, 'extract').array.items.length, 1);
    s = setProp(s, obj(s), 'extract', null);
    s = addExtract(s, obj(s), { name: 'id', type: 'header', rule: 'X-Id' });
    assert.ok(s.includes("extract: [\n                        { name: 'id', type: 'header', header: 'X-Id' },\n                    ],"), s);
    valid(s);
});

test('tree: text, expressions, and status round trip; invalid fields are rejected', () => {
    for (const source of ["'a'", '`a${b}c`', 'tx', "f('x')", "'a\\nb'", '`a\\`${b}`', "`${a ? `x` : 'y'}-z`"]) assert.equal(writeText(readText(source)), source);
    assert.equal(writeText('a`\\${x}'), '`a\\`\\\\${x}`');
    for (const bad of ['${a', '${a b}', '${}', '${a, b}']) assert.throws(() => writeText(bad), Error, bad);
    for (const bad of ['', '{ a: ', '{ a: 1 }, b', '{ a: 1 } // x', ') + (']) assert.throws(() => writeExpression('', 0, bad), Error, bad);
    assert.equal(writeExpression('', 0, '{"a": [1, 2]}'), '{"a": [1, 2]}'); // plain JSON works too
    assert.deepEqual([statusText('[200, 201]'), statusText('200'), writeStatus('200, 201'), writeStatus('204')], ['200, 201', '200', '[200, 201]', '204']);
    assert.throws(() => writeStatus('2x'));
    assert.throws(() => writeExtract({ name: 'a-b', type: 'jsonpath', rule: '$.a' }), /Names/);
});

test('tree: add, delete, and move nodes', () => {
    const box = (src, p) => at(src, p);
    let s = insertNode(SRC, box(SRC, '0.fn.1'), 1, "api({\n    url: '/new',\n});");
    assert.ok(s.includes("\n                api({\n                    url: '/new',\n                });\n                if (!res)"), s);
    assert.equal(removeNode(s, at(s, '0.fn.1.1')), SRC); // delete = exactly as before
    assert.ok(!removeNode(SRC, at(SRC, '0.fn.1')).includes('── Login ──')); // the title comment goes along
    s = insertNode(SRC, box(SRC, '0.fn.3.0'), 1, 'think(1);'); valid(s);
    assert.equal(shape(s).includes('0.fn.3.0.1:delay'), true);

    const empty = "export function A() {\n    runScript({ name: 'A', fn: (data, session) => {\n        // note\n    } });\n}\n";
    s = insertNode(empty, box(empty, '0.fn'), 0, "transaction('T', () => {\n});");
    assert.ok(s.includes("        // note\n        transaction('T', () => {\n        });\n    } });"), s);
    s = insertNode(s, box(s, '0.fn.0'), 0, "api({ url: '/' });");
    assert.ok(s.includes("transaction('T', () => {\n            api({ url: '/' });\n        });"), s);

    // Move through every position and back: no node is lost.
    const texts = (src) => { const d = parseScript(src), out = []; walk(d.roots, (n) => { if (!n.children) out.push(nodeText(src, n)); }); return out.sort(); };
    let cur = { code: SRC, path: '0.fn.2' }, steps = 0;
    for (const dir of [-1, 1]) for (let m; (m = moveNode(cur.code, parseScript(cur.code), cur.path, dir)); cur = m) {
        assert.equal(findNode(parseScript(m.code), m.path).kind, 'delay'); assert.deepEqual(texts(m.code), texts(SRC)); valid(m.code);
        assert.ok(++steps < 60);
    }
    assert.ok(steps > 12);
});

test('tree: import, CSV, init, rename', () => {
    assert.match(ensureImport(SRC, ['api', 'think', 'batch']), /runScript, transaction, api, think, batch,\n\} from/);
    assert.equal(ensureImport("import { api } from '../framework/index.js';", ['think']), "import { api, think } from '../framework/index.js';");
    const root = (s) => parseScript(s).roots[0];
    const on = setCsv(SRC, root(SRC), true, 'BP1_data.csv');
    assert.match(on, /parameter\.config\.js';\n\nconst dataset = loadCSV\(import\.meta\.resolve\('\.\/BP1_data\.csv'\)\);\n/);
    assert.match(on, /runScript\(\{\n        dataset,\n        name: 'BP1'/);
    const off = setCsv(on, root(on), false);
    assert.doesNotMatch(off, /dataset/); valid(off);
    const init = addInit(SRC, root(SRC));
    assert.equal(shape(init)[1], '0.init:init'); valid(init);
    valid(insertNode(init, at(init, '0.init'), 0, 'think(1);'));
    const renamed = renameBp(on, 'BP1', 'BP2');
    assert.match(renamed, /function BP2\(\)[\s\S]*name: 'BP2'/); assert.match(renamed, /BP2_data\.csv/); assert.match(renamed, /'BP2_01_Login'/); valid(renamed);
});

test('tree: imported steps are appended, data columns, validity check', () => {
    const api = { name: 'a', method: 'POST', path: '/x/${data.id}', headers: '', body: "{ no: data['phone no'], s: session.data.x }", expectedStatus: '', extract: '' };
    const generated = buildScript({ channel: 'C', bpName: 'B', steps: [{ transaction: 'T9', think: '2', autoHeaders: 'X: 1', apis: [api, api] }] });
    valid(generated);
    const src = "import { runScript } from '../../../../framework/index.js';\nexport function B() {\n    runScript({ name: 'B', fn: (data, session) => {\n    } });\n}\n";
    const out = appendScript(appendScript(src, generated), generated);
    valid(out);
    assert.deepEqual(shape(out).slice(2, 8), ['0.fn.0:header', '0.fn.1:transaction', '0.fn.1.0:api', '0.fn.1.1:api', '0.fn.2:delay', '0.fn.3:header']);
    assert.match(out, /^import \{ sleep \} from 'k6';\nimport \{ runScript, addAutoHeader, transaction, api \}/);
    assert.deepEqual(dataNames(`${out}\n// data.comment\nconst u = '/files/data.json';`), ['id', 'phone no']);
    assert.throws(() => checkEdit(src, `${src}\nconst a = ;`), /invalid/);
    for (const [text, source] of [['"status":"00"', '\'"status":"00"\''], ['/a/i', '/a/i'], ['(j) => j.ok', '(j) => j.ok']]) assert.deepEqual([writeExpect(text), readExpect(source)], [source, text]);
});

// ── Disabled steps ───────────────────────────────────────────────────────────
const OFF_SRC = `export function BP() {
    runScript({ name: 'BP', fn: (data, session) => {
        // login first
        transaction('T1', () => {
            api({
                url: '/a',
                body: \`<x>
content
  </x>\`,
            }); // note

            think(1);
        });
        tx = 'T2';
        transaction(tx, () => { api({ url: '/b' }); });
        think(2);
    } });
}
`;

test('disabled steps: an exact round trip, including template content', () => {
    for (const eol of ['\n', '\r\n']) {
        const src = OFF_SRC.replace(/\n/g, eol);
        const tree = parseScript(src);
        for (const path of ['0.fn.0', '0.fn.0.0', '0.fn.0.1', '0.fn.1', '0.fn.2']) {
            const off = turnOff(src, findNode(tree, path));
            const node = findNode(parseScript(off), path);
            assert.equal(node.kind, 'off', path);
            assert.equal(parseScript(off).error, null);
            assert.equal(moduleError(off), null);
            assert.equal(turnOn(off, node), src, path);
        }
    }
});

test('disabled steps: the number of siblings is unchanged, the content is readable, and they can be moved', () => {
    const tree = parseScript(OFF_SRC);
    const off = turnOff(OFF_SRC, findNode(tree, '0.fn.0'));
    const after = parseScript(off);
    assert.deepEqual(after.roots[0].children[0].children.map((n) => n.kind), ['off', 'transaction', 'delay']);
    const { inner } = findNode(after, '0.fn.0');
    assert.equal(readText(inner.node.name.source), 'T1');
    // two consecutive disabled steps do not merge
    const both = turnOff(off, findNode(after, '0.fn.1'));
    assert.deepEqual(parseScript(both).roots[0].children[0].children.map((n) => n.kind), ['off', 'off', 'delay']);
    // moved and then enabled again: template content is unchanged
    const moved = moveNode(off, after, '0.fn.0', 1);
    const node = findNode(parseScript(moved.code), moved.path);
    assert.equal(node.kind, 'off');
    assert.match(turnOn(moved.code, node), /<x>\ncontent\n {2}<\/x>/);
});

test('disabled steps: other code on the same line is not lost', () => {
    const src = "runScript({ name: 'A', fn: () => { think(1); think(2); } });\n";
    const off = turnOff(src, findNode(parseScript(src), '0.fn.0'));
    assert.deepEqual(parseScript(off).roots[0].children[0].children.map((n) => n.kind), ['off', 'delay']);
    assert.equal(moduleError(off), null);
    const last = turnOff(src, findNode(parseScript(src), '0.fn.1'));
    assert.deepEqual(parseScript(last).roots[0].children[0].children.map((n) => n.kind), ['delay', 'off']);
    assert.equal(moduleError(last), null);
});

test('boundary extract: read and write', () => {
    const row = { name: 'csrf', type: 'boundary', rule: 'name="csrf" value="', right: '"', all: false, notFound: '' };
    const src = `runScript({ fn: () => { api({ url: '/a', extract: [${writeExtract(row)}] }); } });`;
    const api = findNode(parseScript(src), '0.fn.0');
    assert.deepEqual(readExtract(api.object.items[1].array.items[0]), row);
    assert.throws(() => writeExtract({ ...row, right: '' }), /empty/);
});

test('tree: auto, one-time, and stopped headers', () => {
    const src = `import { runScript } from '../../../../framework/index.js';
export function B() {
    runScript({
        name: 'B',
        init: () => { api({ url: '/login' }); addAutoHeader('Authorization', \`Bearer \${session.t}\`); addHeader('X-Left', '1'); },
        fn: () => {
            addHeader('X-Id', 'abc');
            batch(() => { api({ url: '/a' }); api({ url: '/b', headers: { authorization: 'x' } }); });
            deleteAutoHeader('AUTHORIZATION');
            api({ url: '/c' });
            addAutoHeader('X-All', '1');
            clearAutoHeaders();
            api({ url: '/d' });
        },
    });
}
`;
    valid(src);
    const { byApi, uses } = headerFlow(parseScript(src).roots), sent = (p) => byApi.get(p).filter((h) => !h.replaced).map((h) => h.name);
    assert.deepEqual(sent('0.init.0'), []);
    assert.deepEqual(sent('0.fn.1.0'), ['Authorization', 'X-Id']);   // X-Left from init does not carry over
    assert.deepEqual(sent('0.fn.1.1'), []);                          // set by the request itself
    assert.deepEqual([sent('0.fn.3'), sent('0.fn.6')], [[], []]);
    assert.deepEqual([...uses], [['0.init.1', 1], ['0.init.2', 0], ['0.fn.0', 1], ['0.fn.4', 0]]);
    assert.deepEqual(at(src, '0.fn.0').fn, 'addHeader');
});
