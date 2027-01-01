// If, loop, and random steps: code <-> fields <-> tree. Run: npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import { choose } from '../framework/core/oneOf.js';
import { buildScript, moduleError } from '../dashboard/src/lib/scriptTemplate.js';
import {
    addChoice, checkEdit, choiceShares, copyChoice, ensureImport, findNode, insertNode, inTransaction, logicText, moveNode, nameChoice, parseScript, readCondition, readLoop,
    removeStep, transactionNames, transactionsPerIteration, turnOff, turnOn, walk, wrapNode, writeCondition, writeLoop,
} from '../dashboard/src/lib/scriptTree.js';

const BASE = buildScript({ channel: 'Shop', bpName: 'BP1', steps: ['A', 'B'].map((name) => ({ transaction: name, think: '', autoHeaders: '', apis: [{ name: '', method: 'GET', path: `/${name}`, headers: '', body: '', expectedStatus: '', extract: '' }] })) }).replace(/\n *(?:think|sleep)\(.*\);/g, '');
const at = (src, path) => findNode(parseScript(src), path);
const shape = (src) => { const out = []; walk(parseScript(src).roots[0].children, (n) => out.push(`${n.path.replace(/^0\.fn\.?/, '')}:${n.kind}`)); return out.slice(1).join(' '); };
const valid = (src) => { const problem = moduleError(src); assert.equal(problem, null, `${problem}\n${src}`); return src; };
const wrap = (src, path, kind) => valid(checkEdit(src, ensureImport(wrapNode(src, parseScript(src), path, kind).code, kind === 'random' ? ['oneOf'] : [])));

test('logic: a step can be wrapped, and comes out unchanged', () => {
    assert.equal(shape(BASE), '0:transaction 0.0:api 1:transaction 1.0:api');
    assert.equal(shape(wrap(BASE, '0.fn.0', 'if')), '0:block 0.0:transaction 0.0.0:api 1:transaction 1.0:api');
    assert.equal(shape(wrap(BASE, '0.fn.1', 'loop')), '0:transaction 0.0:api 1:block 1.0:transaction 1.0.0:api');
    const random = wrap(BASE, '0.fn.1', 'random');
    assert.equal(shape(random), '0:transaction 0.0:api 1:random 1.0:choice 1.0.0:transaction 1.0.0.0:api 1.1:choice');
    assert.match(random, /import \{[^}]*oneOf[^}]*\}/);
    assert.match(random, /\n( +)oneOf\(\[\n\1 {4}\{ percent: 50, run: \(\) => \{\n\1 {8}transaction\('B'/);
    assert.deepEqual(transactionNames(random), ['A', 'B']);
    for (const src of [random, wrap(BASE, '0.fn.0', 'if')]) for (const path of ['0.fn.0', '0.fn.1']) {
        const off = turnOff(src, at(src, path));
        assert.equal(at(off, path).kind, 'off');
        assert.ok(at(off, path).inner.node);
        assert.equal(turnOn(off, at(off, path)), src);
    }
    // Loops inside loops count with another name.
    const twice = wrap(wrap(BASE, '0.fn.0', 'loop'), '0.fn.0.0', 'loop');
    assert.match(twice, /let i = 1[\s\S]*let j = 1/);
});

test('random: options are added, copied, deleted, and steps move through them', () => {
    let s = wrap(BASE, '0.fn.0', 'random');
    const random = () => at(s, '0.fn.0'), change = (next) => { s = valid(checkEdit(s, next)); };
    assert.deepEqual(choiceShares(random()), [50, 50]);
    change(addChoice(s, random()));
    assert.deepEqual(choiceShares(random()), [50, 50, 0]);
    change(copyChoice(s, random(), 0));
    assert.equal(random().children.length, 4);
    assert.equal(random().children[3].children[0].kind, 'transaction');
    assert.deepEqual(choiceShares(random()).map(Math.round), [33, 33, 0, 33]);   // above 100: a ratio
    change(removeStep(s, parseScript(s), '0.fn.0.3'));
    change(removeStep(s, parseScript(s), '0.fn.0.2'));
    assert.equal(s, wrap(BASE, '0.fn.0', 'random').replace(/\} \},(\n\s*\]\);)/, '} },$1'));
    change(insertNode(s, at(s, '0.fn.0.1'), 0, "api({\n    url: '/x',\n});"));

    // B moves up: into the last option, to the first, out at the top; and all the way back.
    const places = [];
    for (let path = '0.fn.1', dir = -1, turns = 0; turns < 2;) {
        const moved = moveNode(s, parseScript(s), path, dir);
        if (!moved) { dir = 1; turns++; continue; }
        change(moved.code); path = moved.path; places.push(path.slice(5));
        assert.equal(at(s, path).kind, 'transaction');
    }
    assert.deepEqual(places, ['0.1.1', '0.1.0', '0.0.1', '0.0.0', '0', '0.0.0', '0.0.1', '0.1.0', '0.1.1', '1']);
    assert.equal(moveNode(s, parseScript(s), '0.fn.0.0', -1), null);   // an option stays within its random step
    const swapped = moveNode(s, parseScript(s), '0.fn.0.0', 1);
    assert.equal(swapped.path, '0.fn.0.1');
    valid(swapped.code);
});

test('logic: a transaction never ends up inside another transaction', () => {
    const s = wrap(BASE, '0.fn.1', 'loop'), doc = parseScript(s);
    assert.equal(moveNode(s, doc, '0.fn.1', -1).path, '0.fn.0');   // swapped with A instead of going in
    assert.ok(inTransaction(doc, '0.fn.0.0') && inTransaction(doc, '0.fn.0') && !inTransaction(doc, '0.fn.1'));
});

test('if: condition ↔ fields', () => {
    for (const [source, left, op, right] of [
        ["session.status == 'PAID'", '${session.status}', '==', 'PAID'], ['session.total >= 10', '${session.total}', '>=', '10'], ['session.ok != true', '${session.ok}', '!=', 'true'],
        ['session.token', '${session.token}', 'filled', ''], ['!session.token', '${session.token}', 'empty', ''], ["String(session.name).includes('a (b)')", '${session.name}', 'has', 'a (b)'], ['session.a == data.b', '${session.a}', '==', '${data.b}'],
    ]) {
        assert.deepEqual(readCondition(source), { left, op, right }, source);
        if (!source.includes('(b)')) assert.equal(writeCondition({ left, op, right }), source);
    }
    assert.equal(writeCondition({ left: 'session.a', op: '==', right: '007' }), "session.a == '007'");
    assert.equal(writeCondition({ left: '${session.a}', op: '==', right: '${session.b}-x' }), 'session.a == `${session.b}-x`');
    assert.equal(readCondition("session.a === 'x'").op, '==');
    for (const source of ['a && b', 'a == 1 || b', 'a ? b : c', 'a == !b', '(a) => a', '!a.b()', 'a == 1 /* x */']) assert.equal(readCondition(source), null, source);
    assert.throws(() => writeCondition({ left: ' ', op: '==', right: '1' }), /empty/);
});

test('loop: times, random times, and a condition to go on', () => {
    for (const loop of [{ times: '3', to: '', until: '' }, { times: '2', to: '5', until: '' }, { times: 'session.items_count', to: '', until: '' }, { times: '10', to: '', until: "session.status != 'DONE'" }, { times: '1', to: '4', until: '!session.done' }]) {
        const source = writeLoop({ name: 'i', ...loop });
        assert.deepEqual(readLoop(source), { name: 'i', ...loop }, source);
        assert.equal(moduleError(`for (${source}) {}`), null);
    }
    assert.equal(readLoop('let i = 0; i < 3; i++').times, '3');
    for (const source of ['let i = 0; i <= 3; i++', 'let i = 1; i <= 3; i += 2', 'const x of list', 'let i = 9; i > 0; i--']) assert.equal(readLoop(source), null, source);
    for (const bad of ['0', '1.5', '-1', '']) assert.throws(() => writeLoop({ name: 'i', times: bad, to: '', until: '' }), undefined, bad);
    assert.throws(() => writeLoop({ name: 'i', times: '5', to: '2', until: '' }), /at least 5/);
});

test('transactions per iteration: loops and options count with their average', () => {
    const per = (src) => transactionsPerIteration(src);
    assert.deepEqual(per(BASE), { count: 2, exact: true });
    assert.deepEqual(per(wrap(BASE, '0.fn.0', 'loop')), { count: 4, exact: true });
    assert.deepEqual(per(wrap(BASE, '0.fn.0', 'random')), { count: 1.5, exact: true });
    assert.deepEqual(per(wrap(BASE, '0.fn.0', 'if')), { count: 2, exact: false });
    const login = "import { Login } from '../TransactionGeneral.js';\n";
    assert.deepEqual(per(login + BASE.replace("transaction('B'", "Login('X', data);\n transaction('B'")), { count: 3, exact: true });
});

test('oneOf: shares, nothing for the rest, and clear errors', () => {
    const run = () => {}, pick = (list, points) => points.map((p) => list.indexOf(choose(list, p)));
    assert.deepEqual(pick([{ percent: 70, run }, { percent: 20, run }], [0, 0.69, 0.7, 0.89, 0.91]), [0, 0, 1, 1, -1]);
    assert.deepEqual(pick([{ percent: 150, run }, { percent: 0, run }, { percent: 50, run }], [0, 0.74, 0.76, 0.999]), [0, 0, 2, 2]);
    assert.throws(() => choose([{ run }], 0), /percent/);
    assert.throws(() => choose([{ percent: 1 }], 0), /run/);
    assert.ok(logicText('if').startsWith('if (session.'));
});

test('random: the name of an option is written before its steps', () => {
    const s = wrap(BASE, '0.fn.0', 'random'), named = nameChoice(s, at(s, '0.fn.0.1'), "Pay 'later'");
    assert.match(valid(named), /\{ percent: 50, name: 'Pay \\'later\\'', run: \(\) => \{/);
    assert.equal(nameChoice(named, at(named, '0.fn.0.1'), ''), s);
});
