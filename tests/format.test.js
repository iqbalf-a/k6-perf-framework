import test from 'node:test';
import assert from 'node:assert/strict';
import { fmtAxis, fmtOffset } from '../dashboard/src/lib/format.js';

test('chart time axis: hours only when the test lasts at least an hour', () => {
    const MIN = 60_000;
    assert.equal(fmtAxis(0, 12_000), '0:00');
    assert.equal(fmtAxis(11_000, 12_000), '0:11');
    assert.equal(fmtAxis(5.5 * MIN, 30 * MIN), '5:30');
    assert.equal(fmtAxis(25 * MIN, 30 * MIN), '25:00');
    assert.equal(fmtAxis(5 * MIN, 90 * MIN), '0:05:00');
    assert.equal(fmtAxis(65 * MIN, 90 * MIN), fmtOffset(65 * MIN));
});
