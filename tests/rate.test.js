// Target rate: iterations per second of all VUs of a BP together. Run: npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import { firstTurn, pacingOf, toRate } from '../framework/core/loadModel.js';
import { fromRun } from '../dashboard/lib/runSummary.js';
import { generateScenarioSource, loadPlan, normalizeScenario, parseScenarioSource, plannedIterations, targetReached } from '../dashboard/shared/scenario.js';
import { formFromDetail, setByRate, toScenario } from '../dashboard/src/lib/scenarioForm.js';

const near = (a, b, by = 0.01) => assert.ok(Math.abs(a - b) <= by, `${a} is not near ${b}`);
const bp = (name, value, more) => ({ name, fn: name, importPath: `../scripts/X/${name}/${name}.js`, value, thinkTime: 0, pacing: 0, ...more });
const LOAD = { rampStep: 4, rampInterval: 0.5, holdDuration: 10, rampDownStep: 20, rampDownInterval: 0.5 };
const scenario = (bps) => normalizeScenario({ mode: 'users', bps, loadConfig: LOAD });
const detail = (bps) => { const { loadConfig, ...d } = parseScenarioSource(generateScenarioSource(scenario(bps))); return { ...d, loadConfig }; };

test('target rate: units, and a typo is reported', () => {
    assert.deepEqual(['5/s', '300/m', '18000/h', 5, '2.5 / s'].map(toRate), [5, 5, 5, 5, 2.5]);
    for (const bad of ['5/x', 'fast', '-1/s']) assert.throws(() => toRate(bad), undefined, bad);
    assert.equal(pacingOf({ rate: '120/m', pacing: 99 }, 20), 10);
    assert.equal(pacingOf({ pacing: 30 }, 20), 30);
});

test('target rate: the VUs start spread over one turn, not together', () => {
    const turns = Array.from({ length: 50 }, (_, seat) => ((firstTurn(10_000, seat, 0) % 10_000) + 10_000) % 10_000).sort((a, b) => a - b);
    const gaps = turns.map((t, i) => (turns[i + 1] ?? turns[0] + 10_000) - t);
    assert.ok(Math.max(...gaps) <= 600, `largest gap ${Math.max(...gaps)} ms`);   // perfect = 200 ms
});

test('target rate: kept in the scenario file and shown in the form', () => {
    const source = generateScenarioSource(scenario([bp('A', 10, { rate: '300/m' }), bp('B', 4, { pacing: 20 })])), read = parseScenarioSource(source);
    assert.match(source, /rate: '300\/m'/);
    assert.equal(read.generated, true);
    assert.deepEqual(read.bps.map((b) => b.rate), ['300/m', '']);
    const form = formFromDetail({ name: 'x', ...read });
    assert.deepEqual([form.byRate, form.bps[0].rate, form.bps[0].rateUnit], [true, '300', 'm']);
    assert.equal(toScenario(form).bps[0].rate, '300/m');

    const pacing = setByRate(form, false, [10, 4]), back = setByRate(pacing, true, [10, 4]);
    assert.deepEqual(pacing.bps.map((b) => [b.pacing, b.rate]), [[2, ''], ['', '']]);   // 10 VUs, 5 per second: every 2 s
    assert.deepEqual(back.bps.map((b) => [b.rate, b.rateUnit, b.pacing]), [[300, 'm', ''], ['', 'm', '']]);
});

test('target rate: planned iterations follow the ramp-up, and the result keeps how much was reached', () => {
    const plan = loadPlan(detail([bp('A', 10, { rate: '5/s' }), bp('B', 10)]), 'loadtest', {});
    assert.equal(plan.rate, 5);
    assert.equal(plan.bps[0].pacing, 2);
    assert.equal(plan.bps[1].rate, 0);
    near(plannedIterations(plan, 5) - plannedIterations(plan, 4), 300);   // at the peak: 5 per second
    assert.ok(plannedIterations(plan, 1) < 300 / 2, `${plannedIterations(plan, 1)}`);
    assert.equal(targetReached({ ...plan, rate: 0 }, { t: 60 }), null);
    const planned = Math.round(plannedIterations(plan, 5)), point = { t: 300, started: Math.round(planned / 2), reqs: 1, errors: 0 };
    const { target } = fromRun({ points: [point], tx: [], code: 0, plan });
    assert.deepEqual([target.planned, target.done, target.enough], [planned, point.started, true]);
    near(target.percent, 50, 0.1);
    assert.equal(targetReached(plan, { t: 1, started: 0 }).enough, false);
});
