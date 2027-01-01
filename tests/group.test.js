// Scenario of type group: one set of VUs takes turns over all BPs. Run: npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import { isGroup, turnOf } from '../framework/core/loadModel.js';
import { generateScenarioSource, loadPlan, normalizeScenario, parseScenarioSource } from '../dashboard/shared/scenario.js';
import { addBp, emptyForm, formFromDetail, setGroup, toScenario, validateScenario } from '../dashboard/src/lib/scenarioForm.js';

const bp = (name, value, more) => ({ name, fn: name, importPath: `../scripts/X/${name}/${name}.js`, value, thinkTime: 0, pacing: 0, ...more });
const loadConfig = { rampStep: 1, rampInterval: 1, holdDuration: 5, totalVus: 2 };
const source = (bps, more) => generateScenarioSource(normalizeScenario({ mode: 'group', bps, loadConfig, ...more }));
const count = (weights, n) => weights.map((_, i) => Array.from({ length: n }, (_, k) => turnOf(weights, k)).filter((b) => b === i).length);

test('group: BPs take turns, evenly or by weight, and weight 0 never runs', () => {
    assert.deepEqual([0, 1, 2, 3, 4, 5].map((n) => turnOf([1, 1, 1], n)), [0, 1, 2, 0, 1, 2]);
    assert.deepEqual(count([3, 1, 1], 50), [30, 10, 10]);
    assert.deepEqual([...new Set([0, 1, 2, 3, 4].map((n) => turnOf([3, 1, 1], n)).slice(0, 4))].length, 3);   // spread over the round
    assert.deepEqual(count([1, 0, 1], 10), [5, 0, 5]);
    assert.equal(turnOf([0, 0], 3), null);
    assert.deepEqual([isGroup([{ users: 1 }]), isGroup([{ weight: 1 }])], [false, true]);
});

test('group: the file keeps weight, and drops what a group cannot have', () => {
    const src = source([bp('A', 2, { rate: '5/s', schedule: { rampStep: 1 } }), bp('B', 1, { pacing: 20 })]), read = parseScenarioSource(src);
    assert.match(src, /weight: 2/);
    assert.doesNotMatch(src, /users:|percent:|rate:|schedule:|distributeVus/);
    assert.deepEqual([read.generated, read.unparsed, read.loadConfig.totalVus], [true, 0, 2]);
    const form = formFromDetail({ name: 'x', ...read });
    assert.deepEqual([form.mode, form.own, form.byRate, form.bps.map((b) => b.value)], ['group', false, false, [2, 1]]);
    assert.equal(generateScenarioSource(toScenario(form)), src);
});

test('group: one load shape, and every BP may need a data row for every VU', () => {
    const plan = loadPlan(parseScenarioSource(source([bp('A', 2, { pacing: 10 }), bp('B', 1, { pacing: 20 }), bp('C', 0)])), 'loadtest');
    assert.deepEqual([plan.group, plan.own, plan.vus, plan.minutes], [true, false, 2, 6]);
    assert.deepEqual(plan.bps.map((b) => b.vus), [2, 2, 0]);
    assert.deepEqual(plan.bps.map((b) => b.pacing), [20, 40, 0]);   // a round takes 10 + 10 + 20 s
    assert.equal(loadPlan(parseScenarioSource(source([bp('A', 1)])), 'loadtest', { vus: 7 }).vus, 7);
});

test('group: switching the type in the form, and back', () => {
    let form = emptyForm();
    for (const name of ['A', 'B', 'C']) form = addBp(form, { bp: name, fn: name, importPath: `../scripts/X/${name}/${name}.js` });
    assert.ok(form.own && form.bps.every((b) => b.schedule));
    const group = setGroup(form, true, [6, 3, 1]);
    assert.deepEqual([group.mode, group.own, group.loadConfig.totalVus, group.bps.map((b) => b.value)], ['group', false, 10, [1, 1, 1]]);
    assert.ok(group.bps.every((b) => !b.schedule));
    assert.equal(validateScenario(toScenario(group)), null);
    assert.match(validateScenario(toScenario({ ...group, loadConfig: { ...group.loadConfig, totalVus: 0 } })), /Total VUs/);
    const back = setGroup(group, false, []);
    assert.deepEqual([back.mode, back.own, back.bps.map((b) => b.value)], ['users', true, [4, 3, 3]]);
    assert.ok(back.bps.every((b) => b.schedule));
    assert.equal(setGroup(emptyForm(), true, []).loadConfig.totalVus, 1);
});
