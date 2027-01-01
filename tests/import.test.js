// Unit tests for cURL/HAR import in the Script module. Run: npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import { jsonpath } from '../framework/utils/jsonpath.js';
import { stablePath } from '../framework/utils/stablePath.js';
import { parseCurl } from '../dashboard/src/lib/importCurl.js';
import { buildSteps, findLinks, parseImport, stablePath as uiStablePath } from '../dashboard/src/lib/importSteps.js';
import { buildScript, parseExtract, quote } from '../dashboard/src/lib/scriptTemplate.js';

const BODY = `{"user":"o'brien","pw":"a\\"b\\\\c & 100% ^x","note":"line1\\nbaris2"}`;

// Copy of the DevTools rules for "Copy as cURL (cmd)".
const winQuote = (s) => `^"${s.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/[^a-zA-Z0-9\s_\-:=+~'/.',?;()*`]/g, '^$&')
    .replace(/%(?=[a-zA-Z0-9_])/g, '%^').replace(/\r?\n|\r/g, '^\n\n')}^"`;

test('cURL: bash, cmd, and $\'…\' produce the same request', () => {
    const url = 'https://x.test/api/login?a=1&b=%20z';
    const ansi = BODY.replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace('&', '\\u0026');
    const variants = {
        bash: `curl '${url}' \\\n  -H 'content-type: application/json' \\\n  --data-raw '${BODY.replace(/'/g, `'\\''`)}' --compressed`,
        ansi: `curl '${url}' \\\r\n -H 'content-type: application/json' --data-raw $'${ansi}'`,
        cmd : `curl ${winQuote(url)} ^\r\n  -H ${winQuote('content-type: application/json')} ^\r\n  --data-raw ${winQuote(BODY)}`,
        manual: `curl.exe -sXPOST -H"content-type: application/json" "${url}" -d "${BODY.replace(/[\\"]/g, '\\$&')}"`,
    };
    for (const [name, text] of Object.entries(variants)) {
        const [r, ...rest] = parseCurl(text);
        assert.equal(rest.length, 0, name);
        assert.deepEqual([r.method, r.url, r.body, r.headers], ['POST', url, BODY, [{ name: 'content-type', value: 'application/json' }]], name);
    }
});

test('cURL: several commands, common options, and invalid input', () => {
    const many = parseCurl("curl 'http://a.test/1' ;\ncurl 'http://a.test/2' -I &\ncurl a.test/3 -G -d q=1 -d r=2 -o /dev/null -u ian:x");
    assert.deepEqual(many.map((r) => [r.method, r.url]), [['GET', 'http://a.test/1'], ['HEAD', 'http://a.test/2'], ['GET', 'http://a.test/3?q=1&r=2']]);
    assert.deepEqual(many[2].headers, [{ name: 'Authorization', value: 'Basic aWFuOng=' }]);
    assert.equal(parseCurl('curl x.test -d a=1')[0].headers[0].value, 'application/x-www-form-urlencoded');
    assert.equal(parseCurl(`curl x.test -d '{"a":1}'`)[0].headers[0].value, 'application/json');
    assert.match(parseImport("curl x.test -b 'sid=1'").notes[0], /Cookie/);
    assert.equal(parseCurl('curl x.test -d @data.json')[0].notes.length, 1);
    assert.throws(() => parseCurl("curl 'http://a.test"), /not closed/);
    assert.throws(() => parseCurl('Invoke-WebRequest -Uri "http://a.test"'), /No cURL command/);
    assert.throws(() => parseImport('{"not":"har"}'), /not a valid HAR/);
});

// ── HAR ──────────────────────────────────────────────────────────────────────
const TOKEN = 'eyJhbGciOi.abc123.xyz';
const T0 = Date.parse('2026-01-01T10:00:00Z');
const entry = (at, method, url, { type = 'xhr', status = 200, req, headers = {}, res, mime = 'application/json', resHeaders = {}, redirect = '' } = {}) => ({
    _resourceType: type, startedDateTime: new Date(T0 + at).toISOString(), time: 100,
    request: {
        method, url, headers: Object.entries({ ':authority': 'x', 'User-Agent': 'UA', Cookie: 'sid=1', ...headers }).map(([name, value]) => ({ name, value })),
        ...(req && { postData: { mimeType: headers['Content-Type'] || 'application/json', text: typeof req === 'string' ? req : JSON.stringify(req) } }),
    },
    response: { status, redirectURL: redirect, headers: Object.entries(resHeaders).map(([name, value]) => ({ name, value })), content: { mimeType: mime, text: typeof res === 'string' ? res : JSON.stringify(res) } },
});
const auth = { Authorization: `Bearer ${TOKEN}`, 'X-Channel': 'web' };
const har = (entries) => JSON.stringify({ log: { entries } });
const FLOW = har([
    entry(0, 'GET', 'https://app.bank.co.id/', { type: 'document', mime: 'text/html', res: '<html>' }),
    entry(10, 'GET', 'https://app.bank.co.id/a.js', { type: 'script' }),
    entry(20, 'OPTIONS', 'https://api.bank.co.id/v1/login', { type: 'preflight' }),
    entry(3000, 'POST', 'https://api.bank.co.id/v1/login', { headers: { 'Content-Type': 'application/json', 'X-Channel': 'web' }, req: { user: 'budi12345678', password: 'secret1' }, res: { data: { token: TOKEN, user: 'budi12345678' }, code: 200 }, resHeaders: { 'X-Session-Id': 'S-99887766' } }),
    entry(3300, 'GET', 'https://api.bank.co.id/v1/accounts?limit=200', { headers: auth, res: { accounts: [{ id: 100234, no: '7001', balance: 50000 }, { id: 100235, no: '7002', balance: 1 }] } }),
    entry(3350, 'POST', 'https://analytics.test/collect', { req: { x: 1 }, res: {} }),
    entry(9400, 'POST', 'https://api.bank.co.id/v1/accounts/100235/transfer', { status: 201, headers: { ...auth, 'X-Session': 'S-99887766' }, req: { accountId: '100235', amount: 50000, user: 'budi12345678', memo: "it's" }, res: { ok: true } }),
]);

test('HAR: assets, preflight, and other sites are filtered out', () => {
    const { requests, skipped, notes } = parseImport(FLOW);
    assert.equal(skipped, 2);
    assert.deepEqual(requests.map((r) => [new URL(r.url).pathname, r.selected]), [
        ['/', false], ['/v1/login', true], ['/v1/accounts', true], ['/collect', false], ['/v1/accounts/100235/transfer', true],
    ]);
    assert.deepEqual(notes, []);
    const sanitized = har([entry(0, 'POST', 'https://a.test/login', { headers: { Cookie: undefined }, res: { accessToken: TOKEN } })]).replace(/,?\{"name":"Cookie"\}/, '');
    assert.match(parseImport(sanitized).notes[0], /sanitized/);
});

const chosenFlow = () => parseImport(FLOW).requests.filter((r) => r.selected);

test('HAR: tokens, ids, and headers are linked; user input & coincidental values are not', () => {
    const requests = chosenFlow();
    const links = findLinks(requests);
    assert.deepEqual(links.map((l) => [l.name, l.path || l.header, l.uses]), [
        ['authToken', '$.data.token', 2],
        ['sessionId', 'X-Session-Id', 1],
        ['accountsId', '$.accounts[1].id', 1],
    ]); // not: user (sent earlier), code 200 = limit 200, balance 50000 = amount 50000
    for (const l of links.filter((x) => x.path)) assert.equal(jsonpath(JSON.parse(requests[l.at].response), l.path), l.value); // path readable by the framework
    assert.equal(findLinks(requests, ['authToken'])[0].name, 'authToken2');
});

test('HAR: a complete imported script', () => {
    const requests = chosenFlow();
    const { steps, base, secrets } = buildSteps(requests, findLinks(requests), { bpName: 'BP1' });
    assert.equal(base, 'https://api.bank.co.id');
    assert.deepEqual(secrets, ['password']);
    assert.deepEqual(steps.map((s) => [s.transaction, s.apis.length, s.think]), [['BP1_01_Login', 2, '6'], ['BP1_02_Transfer', 1, '1']]);
    const src = buildScript({ bpName: 'BP1', steps });
    for (const part of [
        "addAutoHeader('X-Channel', 'web');",
        "url: '/v1/accounts?limit=200',",
        'headers: { Authorization: `Bearer ${session.authToken}` },',
        "{ name: 'authToken', type: 'jsonpath', path: '$.data.token' },",
        "{ name: 'sessionId', type: 'header', header: 'X-Session-Id' },",
        "name: '002_01_/v1/accounts/{id}/transfer',",
        'url: `/v1/accounts/${session.accountsId}/transfer`,',
        'accountId: String(session.accountsId),',
        'amount: 50000,', "memo: 'it\\'s',", 'expectedStatus: 201,', 'sleep(6);',
    ]) assert.ok(src.includes(part), `${part}\n${src}`);
    assert.doesNotMatch(src, /Cookie|User-Agent|eyJhbG/);
    new Function(src.replace(/^import .*?;$/gms, '').replace(/^export /gm, '')); // valid syntax
});

test('HAR: a header shared from some step on is written once; other origins are written in full', () => {
    const list = parseImport(har([
        entry(0, 'POST', 'https://a.test/login', { req: { u: 1 }, res: { token: TOKEN } }),
        entry(5000, 'GET', 'https://a.test/me', { headers: auth, res: {} }),
        entry(9000, 'GET', 'https://b.a.test/x', { headers: auth, res: {} }),
    ])).requests;
    const { steps } = buildSteps(list, findLinks(list), { bpName: 'B' });
    assert.deepEqual(steps.map((s) => s.autoHeaders), ['', 'Authorization: Bearer ${session.authToken}\nX-Channel: web', '']);
    assert.ok(steps.every((s) => s.apis.every((a) => a.headers === '')));
    assert.equal(steps[2].apis[0].path, 'https://b.a.test/x');
    assert.match(buildScript({ bpName: 'B', steps }), /addAutoHeader\('Authorization', `Bearer \$\{session\.authToken\}`\);\n +addAutoHeader/);
});

test('HAR: redirects are merged, 304 counts as 200, special bodies stay intact', () => {
    const form = { 'Content-Type': 'application/x-www-form-urlencoded' };
    const list = parseImport(har([
        entry(0, 'POST', 'https://a.test/login', { headers: form, req: 'user=a%20b&pin=1234', status: 302, redirect: '/home', res: '' }),
        entry(50, 'GET', 'https://a.test/home', { res: { ticketId: 'TCK-20261' } }),
        entry(100, 'GET', 'https://a.test/list?t=TCK-20261', { status: 304, res: '' }),
        entry(150, 'POST', 'https://a.test/multi', { headers: form, req: 'a=1&a=2', res: {} }),
        entry(200, 'PUT', 'https://a.test/big', { req: '{"id":12345678901234567890}', res: {} }),
    ])).requests;
    assert.deepEqual(list.map((r) => [new URL(r.url).pathname, r.status]), [['/login', 200], ['/list', 304], ['/multi', 200], ['/big', 200]]);
    const { steps: [{ apis }] } = buildSteps(list, findLinks(list), { bpName: 'B' });
    assert.deepEqual(apis.map((a) => [a.path, a.body, a.expectedStatus]), [
        ['/login', "{ user: 'a b', pin: '1234' }", '200'],
        ['/list?t=${session.ticketId}', '', '200'],
        ['/multi', "'a=1&a=2'", '200'],
        ['/big', `'{"id":12345678901234567890}'`, '200'],
    ]);
});

test('extract fields & quotes', () => {
    const { items, bad } = parseExtract('a = $.x\nb = header X-Id\nc = /id="(\\d+)"/\nwrong');
    assert.deepEqual(items.map((i) => i.type), ['jsonpath', 'header', 'regex']);
    assert.deepEqual(bad, ['wrong']);
    for (const s of ["it's", 'a\\', 'a\\"b', 'x\ny', "\\'", '"']) assert.equal(new Function(`return ${quote(s)}`)(), s);
});

test('stable path: ids become {id}, the same in the framework and the generator', () => {
    const cases = {
        '/orders/100234/items': '/orders/{id}/items', '/api/pizza/1': '/api/pizza/1', '/api/v2/list': '/api/v2/list',
        '/t/TRX20260101123': '/t/{id}', '/u/0f8fad5b-d9cb-469f-a165-70867728950e': '/u/{id}', '/getCustomerAccountList2': '/getCustomerAccountList2',
    };
    for (const [path, want] of Object.entries(cases)) { assert.equal(stablePath(path), want); assert.equal(uiStablePath(path), want); }
});

test('import: a recorded upload keeps its text fields and names the files to add', () => {
    const { requests } = parseImport("curl 'https://x.test/documents' -F 'type=ID' -F 'photo=@/home/me/card.jpg' -F 'customer=1042'");
    const { steps, notes } = buildSteps(requests, findLinks(requests), { bpName: 'BP1' });
    const [a] = steps[0].apis;
    assert.match(a.body, /type: 'ID'/);
    assert.match(a.body, /customer: '1042'/);
    assert.doesNotMatch(a.body + a.headers, /boundary|photo/i);
    assert.ok(notes.some((n) => /\/documents uploads card\.jpg in field photo\. .*Form with files/.test(n)), notes.join());
});
