// Unit test untuk fungsi murni framework (tanpa k6). Jalankan: npm test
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

test('allocateVus: total selalu persis, sesuai tabel di docs/cara-run.md', () => {
    assert.deepEqual(allocateVus([60, 40], 100), [60, 40]);
    assert.deepEqual(allocateVus([120, 80], 100), [60, 40]);
    assert.deepEqual(allocateVus([60, 41], 100), [59, 41]);
    assert.deepEqual(allocateVus([70, 20], 100), [78, 22]);
    assert.deepEqual(allocateVus([0, 25, 25, 25], 100), [0, 34, 33, 33]);
    assert.deepEqual(allocateVus([0, 0], 10), [0, 0]);
});

test('rampSteps: tangga berhenti di total; step <= 0 berarti simultan', () => {
    assert.deepEqual(rampSteps(25, 1, 60), [{ t: 0, vus: 25 }, { t: 1, vus: 50 }, { t: 2, vus: 60 }]);
    assert.deepEqual(rampSteps(0, 1, 60), [{ t: 0, vus: 60 }]);
    assert.deepEqual(rampSteps(-5, 1, 60), [{ t: 0, vus: 60 }]);
});

test('parseCSV: quote, BOM, titik koma, CRLF', () => {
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

test('jsonpath: syntax yang didukung', () => {
    assert.deepEqual(jsonpath(body, '$.data.items[*].id'), [1, 2, 3]);
    assert.deepEqual(jsonpath(body, '$.data.items[?(@.status=="active")].id'), [1, 3]);
    assert.equal(jsonpath(body, '$.data.items[?(@.price<10)].id'), 1);
    assert.equal(jsonpath(body, '$.data.items[-1].id'), 3);
    assert.equal(jsonpath(body, "$.data['user-id']"), 7);
    assert.deepEqual(jsonpath(body, '$..id'), [1, 2, 3]);
    assert.equal(jsonpath(body, '$.nope'), null);
});

test('jsonpath: syntax tak dikenal gagal jelas, bukan mengembalikan semua item', () => {
    assert.throws(() => jsonpath(body, '$.data.items[?(@.id==1 && @.price==5)].id'), /tidak didukung/);
    assert.throws(() => jsonpath(body, '$.data.items[0,1]'), /tidak didukung/);
});

test('redact: kredensial tidak ikut terkirim', () => {
    assert.equal(redactBody('{"username":"a","password":"p\\"x","pin":123456}'), '{"username":"a","password":"***","pin":"***"}');
    assert.equal(redactBody('grant_type=password&username=a&password=b'), 'grant_type=password&username=a&password=***');
    assert.deepEqual(redactKeys({ Authorization: 'Bearer x', Accept: '*/*' }), { Authorization: '***', Accept: '*/*' });
});

test('endOfMonth benar pada tanggal 29-31', (t) => {
    t.mock.timers.enable({ apis: ['Date'], now: new Date(2026, 0, 31, 12) });
    assert.equal(endOfMonth('YYYY-MM-DD'), '2026-01-31');
});

test('watchColumns: hanya kolom yang tidak ada yang dilaporkan', () => {
    const missing = [];
    const data = watchColumns(Object.freeze({ user: 'a', kosong: '' }), (c) => missing.push(c));
    assert.equal(data.user, 'a');
    assert.equal(data.kosong, '');
    assert.equal(JSON.stringify(data), '{"user":"a","kosong":""}');
    assert.deepEqual({ ...data }, { user: 'a', kosong: '' });
    assert.equal('promo' in data, false);
    assert.equal(`${data}`, '[object Object]');
    assert.deepEqual(missing, []);
    assert.equal(data.usr, undefined);
    assert.deepEqual(missing, ['usr']);
});

test('expectBody: teks, regex, function; field yang tidak ada = tidak cocok', () => {
    const res = { body: '{"status":"00","data":{"id":1}}' };
    assert.equal(bodyMatches('"status":"00"', res), true);
    assert.equal(bodyMatches('gagal', res), false);
    const re = /"id":\d+/g; // flag g menyimpan posisi: hasil harus tetap sama saat diulang
    assert.deepEqual([bodyMatches(re, res), bodyMatches(re, res)], [true, true]);
    assert.equal(bodyMatches((j) => j.data.id === 1, res), true);
    assert.equal(bodyMatches((j) => j.tidak.ada === 1, res), false);
    assert.equal(bodyMatches((t) => t.startsWith('<html'), { body: '<html>' }), true);
    assert.equal(bodyMatches('x', { body: null }), false);
    assert.throws(() => bodyMatches(200, res), /expectBody/);
});

test('data acak: rentang dan format', () => {
    const seen = new Set(Array.from({ length: 200 }, () => randomInt(1, 3)));
    assert.deepEqual([...seen].sort(), [1, 2, 3]);
    assert.match(uuid(), /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    assert.match(randomString(12), /^[a-z0-9]{12}$/);
});

test('between: teks di antara dua batas', () => {
    assert.deepEqual(between('a=1;b=2;a=3;', 'a=', ';'), ['1', '3']);
    assert.deepEqual(between('"x","y"', '"', '"'), ['x', 'y']);
    assert.deepEqual(between('kode: 77', 'kode: '), ['77']);
    assert.deepEqual(between('abc', '', ''), ['abc']);
    assert.deepEqual(between('a=1', 'a=', ';'), []);
    assert.deepEqual(between(null, 'a', 'b'), []);
});

test('toTimeout: angka dalam detik, teks durasi k6 apa adanya', () => {
    assert.equal(toTimeout(30), '30s');
    assert.equal(toTimeout('1.5'), '1.5s');
    assert.equal(toTimeout('500ms'), '500ms');
    assert.equal(toTimeout(undefined), undefined);
    assert.equal(toTimeout(''), undefined);
    assert.throws(() => toTimeout('lama'), /tidak valid/);
    assert.throws(() => toTimeout(0), /tidak valid/);
    // k6 menolak { timeout: undefined }: field-nya tidak boleh ada sama sekali
    assert.deepEqual(timeoutParam(undefined, undefined), {});
    assert.deepEqual(timeoutParam(undefined, '20s'), { timeout: '20s' });
    assert.deepEqual(timeoutParam(5, '20s'), { timeout: '5s' });
});

test('trackChanges: hanya yang baru, berubah, atau hilang', () => {
    const last = new Map();
    assert.deepEqual(trackChanges(last, { channel: 'c', a: 1, b: [1] }), { vars: { a: 1, b: [1] }, gone: [] });
    assert.deepEqual(trackChanges(last, { a: 1, b: [1, 2] }), { vars: { b: [1, 2] }, gone: [] });
    assert.deepEqual(trackChanges(last, { a: 1 }), { vars: {}, gone: ['b'] });
    assert.equal(trackChanges(last, { a: 'x'.repeat(9000) }).vars.a.length, 2001);
});

test('addHeader hanya untuk satu request berikutnya, addAutoHeader untuk semua', async () => {
    const { addAutoHeader, addHeader, buildHeaders, clearAutoHeaders, withNextHeaders } = await import('../framework/http/headers.js');
    const send = (request) => buildHeaders('GET', withNextHeaders(request).headers);
    addAutoHeader('X-A', 'auto'); addHeader('x-a', 'sekali'); addHeader('X-B', '1');
    const own = { headers: { 'X-B': 'sendiri' } }, first = send(own);
    assert.deepEqual([first['x-a'], first['X-A'], first['X-B']], ['sekali', undefined, 'sendiri']);
    assert.deepEqual(own, { headers: { 'X-B': 'sendiri' } });        // object milik script tidak diubah
    const second = send({});
    assert.deepEqual([second['X-A'], second['X-B']], ['auto', undefined]);
    addHeader('X-C', '1'); clearAutoHeaders();
    assert.deepEqual([send({})['X-C'], send({})['X-A']], [undefined, undefined]);
});
