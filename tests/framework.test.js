// Unit tests for the framework's pure functions (without k6). Run: npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import { allocateVus, rampSteps } from '../framework/core/loadModel.js';
import { parseCSV } from '../framework/utils/csv.js';
import { jsonpath } from '../framework/utils/jsonpath.js';
import { redactBody, redactKeys } from '../framework/utils/redact.js';
import { watchColumns } from '../framework/utils/watchColumns.js';
import { bodyMatches } from '../framework/utils/expectBody.js';
import { between } from '../framework/utils/boundary.js';
import { trackChanges } from '../framework/utils/changes.js';
import { timeoutParam, toTimeout } from '../framework/utils/timeout.js';
import { randomInt, randomString, uuid } from '../framework/utils/random.js';
import { endOfMonth } from '../framework/utils/dateHelper.js';

test('allocateVus: the total is always exact, matching the table in docs/running-tests.md', () => {
    assert.deepEqual(allocateVus([60, 40], 100), [60, 40]);
    assert.deepEqual(allocateVus([120, 80], 100), [60, 40]);
    assert.deepEqual(allocateVus([60, 41], 100), [59, 41]);
    assert.deepEqual(allocateVus([70, 20], 100), [78, 22]);
    assert.deepEqual(allocateVus([0, 25, 25, 25], 100), [0, 34, 33, 33]);
    assert.deepEqual(allocateVus([0, 0], 10), [0, 0]);
});

test('rampSteps: steps stop at the total; step <= 0 means all at once', () => {
    assert.deepEqual(rampSteps(25, 1, 60), [{ t: 0, vus: 25 }, { t: 1, vus: 50 }, { t: 2, vus: 60 }]);
    assert.deepEqual(rampSteps(0, 1, 60), [{ t: 0, vus: 60 }]);
    assert.deepEqual(rampSteps(-5, 1, 60), [{ t: 0, vus: 60 }]);
});

test('parseCSV: quotes, BOM, semicolon, CRLF', () => {
    assert.deepEqual(parseCSV('\uFEFFuser,pass\r\na,"x,y""z"\r\n\r\nb, q \r\n'), [
        { user: 'a', pass: 'x,y"z' }, { user: 'b', pass: 'q' },
    ]);
    assert.deepEqual(parseCSV('user;pass\na;b'), [{ user: 'a', pass: 'b' }]);
    assert.deepEqual(parseCSV('user,pass\na'), [{ user: 'a', pass: '' }]);
    assert.deepEqual(parseCSV('user,pass\n'), []);
});

const body = { data: { 'user-id': 7, items: [
    { id: 1, status: 'active', price: 5 }, { id: 2, status: 'off', price: null }, { id: 3, status: 'active', price: 20 },
] } };

test('jsonpath: supported syntax', () => {
    assert.deepEqual(jsonpath(body, '$.data.items[*].id'), [1, 2, 3]);
    assert.deepEqual(jsonpath(body, '$.data.items[?(@.status=="active")].id'), [1, 3]);
    assert.equal(jsonpath(body, '$.data.items[?(@.price<10)].id'), 1);
    assert.equal(jsonpath(body, '$.data.items[-1].id'), 3);
    assert.equal(jsonpath(body, "$.data['user-id']"), 7);
    assert.deepEqual(jsonpath(body, '$..id'), [1, 2, 3]);
    assert.equal(jsonpath(body, '$.nope'), null);
});

test('jsonpath: unknown syntax fails clearly instead of returning every item', () => {
    assert.throws(() => jsonpath(body, '$.data.items[?(@.id==1 && @.price==5)].id'), /unsupported/);
    assert.throws(() => jsonpath(body, '$.data.items[0,1]'), /unsupported/);
});

test('redact: credentials are not sent along', () => {
    assert.equal(redactBody('{"username":"a","password":"p\\"x","pin":123456}'), '{"username":"a","password":"***","pin":"***"}');
    assert.equal(redactBody('grant_type=password&username=a&password=b'), 'grant_type=password&username=a&password=***');
    assert.deepEqual(redactKeys({ Authorization: 'Bearer x', Accept: '*/*' }), { Authorization: '***', Accept: '*/*' });
});

test('endOfMonth is right on days 29-31', (t) => {
    t.mock.timers.enable({ apis: ['Date'], now: new Date(2026, 0, 31, 12) });
    assert.equal(endOfMonth('YYYY-MM-DD'), '2026-01-31');
});

test('watchColumns: only missing columns are reported', () => {
    const missing = [];
    const data = watchColumns(Object.freeze({ user: 'a', empty: '' }), (c) => missing.push(c));
    assert.equal(data.user, 'a');
    assert.equal(data.empty, '');
    assert.equal(JSON.stringify(data), '{"user":"a","empty":""}');
    assert.deepEqual({ ...data }, { user: 'a', empty: '' });
    assert.equal('promo' in data, false);
    assert.equal(`${data}`, '[object Object]');
    assert.deepEqual(missing, []);
    assert.equal(data.usr, undefined);
    assert.deepEqual(missing, ['usr']);
});

test('expectBody: text, regex, function; a missing field = no match', () => {
    const res = { body: '{"status":"00","data":{"id":1}}' };
    assert.equal(bodyMatches('"status":"00"', res), true);
    assert.equal(bodyMatches('failed', res), false);
    const re = /"id":\d+/g; // the g flag keeps its position: the result must be the same when repeated
    assert.deepEqual([bodyMatches(re, res), bodyMatches(re, res)], [true, true]);
    assert.equal(bodyMatches((j) => j.data.id === 1, res), true);
    assert.equal(bodyMatches((j) => j.no.such === 1, res), false);
    assert.equal(bodyMatches((t) => t.startsWith('<html'), { body: '<html>' }), true);
    assert.equal(bodyMatches('x', { body: null }), false);
    assert.throws(() => bodyMatches(200, res), /expectBody/);
});

test('random data: range and format', () => {
    const seen = new Set(Array.from({ length: 200 }, () => randomInt(1, 3)));
    assert.deepEqual([...seen].sort(), [1, 2, 3]);
    assert.match(uuid(), /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    assert.match(randomString(12), /^[a-z0-9]{12}$/);
});

test('between: text between two boundaries', () => {
    assert.deepEqual(between('a=1;b=2;a=3;', 'a=', ';'), ['1', '3']);
    assert.deepEqual(between('"x","y"', '"', '"'), ['x', 'y']);
    assert.deepEqual(between('code: 77', 'code: '), ['77']);
    assert.deepEqual(between('abc', '', ''), ['abc']);
    assert.deepEqual(between('a=1', 'a=', ';'), []);
    assert.deepEqual(between(null, 'a', 'b'), []);
});

test('toTimeout: numbers in seconds, k6 duration text as is', () => {
    assert.equal(toTimeout(30), '30s');
    assert.equal(toTimeout('1.5'), '1.5s');
    assert.equal(toTimeout('500ms'), '500ms');
    assert.equal(toTimeout(undefined), undefined);
    assert.equal(toTimeout(''), undefined);
    assert.throws(() => toTimeout('old'), /invalid timeout/);
    assert.throws(() => toTimeout(0), /invalid timeout/);
    // k6 rejects { timeout: undefined }: the field must not exist at all
    assert.deepEqual(timeoutParam(undefined, undefined), {});
    assert.deepEqual(timeoutParam(undefined, '20s'), { timeout: '20s' });
    assert.deepEqual(timeoutParam(5, '20s'), { timeout: '5s' });
});

test('trackChanges: only what is new, changed, or removed', () => {
    const last = new Map();
    assert.deepEqual(trackChanges(last, { channel: 'c', a: 1, b: [1] }), { vars: { a: 1, b: [1] }, gone: [] });
    assert.deepEqual(trackChanges(last, { a: 1, b: [1, 2] }), { vars: { b: [1, 2] }, gone: [] });
    assert.deepEqual(trackChanges(last, { a: 1 }), { vars: {}, gone: ['b'] });
    assert.equal(trackChanges(last, { a: 'x'.repeat(9000) }).vars.a.length, 2001);
});

test('addHeader only for the next request, addAutoHeader for all of them', async () => {
    const { addAutoHeader, addHeader, buildHeaders, clearAutoHeaders, withNextHeaders } = await import('../framework/http/headers.js');
    const send = (request) => buildHeaders('GET', withNextHeaders(request).headers);
    addAutoHeader('X-A', 'auto'); addHeader('x-a', 'once'); addHeader('X-B', '1');
    const own = { headers: { 'X-B': 'own' } }, first = send(own);
    assert.deepEqual([first['x-a'], first['X-A'], first['X-B']], ['once', undefined, 'own']);
    assert.deepEqual(own, { headers: { 'X-B': 'own' } });        // the script's own object is not modified
    const second = send({});
    assert.deepEqual([second['X-A'], second['X-B']], ['auto', undefined]);
    addHeader('X-C', '1'); clearAutoHeaders();
    assert.deepEqual([send({})['X-C'], send({})['X-A']], [undefined, undefined]);
});
