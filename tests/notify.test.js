// Messages to Teams and Slack about finished runs. Run: npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { cleanNotifications, createNotifier, describeRun, payloadOf, post } from '../dashboard/lib/notify.js';

const SECRET = 'https://hooks.slack.com/services/T0/B0/secret';
const summary = (p95, more) => ({ seconds: 605, vus: 50, reqs: 12000, errors: 6, errorPct: 0.05, p95: 420, sla: { Pay: { p95: 1500 } }, tx: [{ name: 'Pay', n: 9, fail: 0, p95 }], ...more });
const run = (more) => ({ scenario: 'shop', mode: 'loadtest', by: { name: 'Ana' }, code: 0, stopped: false, summary: summary(900), result: 'shop_loadtest_1', ...more });
const memory = (value) => { const data = { notifications: value }; return { get: (k) => data[k] || {}, set: (k, v) => { data[k] = v; } }; };

test('notifications: what each outcome is called, and whether it is a problem', () => {
    const say = (more) => { const d = describeRun(run(more)); return [d.title, d.problem, d.path]; };
    assert.deepEqual(say(), ['shop: SLA passed', false, 'analysis/shop_loadtest_1']);
    assert.deepEqual(say({ code: 99, summary: summary(1860) }).slice(0, 2), ['shop: SLA failed', true]);
    assert.deepEqual(say({ summary: summary(0, { tx: [] }) }).slice(0, 2), ['shop: SLA incomplete', true]);
    assert.deepEqual(say({ summary: summary(900, { sla: undefined }) }).slice(0, 2), ['shop: finished', false]);
    assert.deepEqual(say({ code: 99, summary: summary(900, { sla: undefined }) }).slice(0, 2), ['shop: a limit was crossed', true]);
    assert.deepEqual(say({ code: 107, summary: null, result: null }), ['shop: k6 exited with code 107', true, 'run/shop']);
    assert.deepEqual(say({ stopped: true, summary: summary(1860) }).slice(0, 2), ['shop: stopped before the end', false]);
    assert.deepEqual(say({ message: 'Missed', summary: undefined, result: undefined }), ['shop: did not start', true, 'run/shop']);
    const d = describeRun(run({ code: 99, summary: summary(1860), scheduled: true }));
    assert.deepEqual(d.lines, ['Pay: p95 1.86 s, limit 1.5 s']);
    assert.deepEqual(d.facts, [['Mode', 'loadtest'], ['Duration', '10 min 5 s'], ['VUs', '50'], ['Requests', '12,000, 0.05% failed'], ['p95', '420 ms'], ['SLA', '0 of 1 transaction passed'], ['Scheduled', 'Ana']]);
});

test('notifications: body for Teams and Slack', () => {
    const d = describeRun(run({ scenario: '<a&b>', summary: summary(1860) })), link = 'http://10.0.0.5:3000/analysis/x';
    const card = payloadOf('teams', d, link).attachments[0].content;
    assert.deepEqual([card.type, card.body[0].color, card.actions[0].url, card.body[2].type], ['AdaptiveCard', 'Attention', link, 'FactSet']);
    assert.equal(payloadOf('teams', d, '').attachments[0].content.actions, undefined);
    const slack = payloadOf('slack', d, link);
    assert.equal(slack.text, `*&lt;a&amp;b&gt;: SLA failed*\n<${link}|Open the result>`);
    assert.deepEqual([slack.attachments[0].text, slack.attachments[0].fields[0].value], ['Pay: p95 1.86 s, limit 1.5 s', 'loadtest']);
});

test('notifications: input from the form', () => {
    const c = cleanNotifications({ when: 'all', service: 'slack', url: ` ${SECRET} `, address: 'http://10.0.0.5:3000/', proxy: '' });
    assert.deepEqual(c, { when: 'all', service: 'slack', url: SECRET, scheduledOnly: false, address: 'http://10.0.0.5:3000', proxy: '' });
    assert.equal(cleanNotifications({ when: 'problems', url: '' }, c).url, SECRET);
    assert.equal(cleanNotifications({ when: 'off' }).url, '');
    for (const bad of [{ url: '' }, { url: 'hooks' }, { url: 'file:///etc/passwd' }, { url: SECRET, address: 'x' }, { url: SECRET, proxy: 'https://p' }]) assert.throws(() => cleanNotifications({ when: 'all', ...bad }), { status: 400 });
});

test('notifications: sent only when asked, retried, and the webhook stays on the server', async () => {
    const make = (when, more, send) => { const sent = []; return { sent, n: createNotifier(memory({ when, service: 'slack', url: SECRET, address: 'http://d', ...more }), { retries: [1, 1], send: send || (async (url, body) => { sent.push([url, body.text]); }) }) }; };
    const all = make('all'), problems = make('problems'), nightly = make('all', { scheduledOnly: true }), off = make('off');
    for (const { n } of [all, problems, nightly, off]) { await n.finished(run()); await n.finished(run({ scheduled: true, message: 'Missed' })); }
    assert.deepEqual([all, problems, nightly, off].map((x) => x.sent.length), [2, 1, 1, 0]);
    assert.match(all.sent[0][1], /<http:\/\/d\/analysis\/shop_loadtest_1\|Open the result>/);
    const state = all.n.state('http://suggested');
    assert.ok(!JSON.stringify(state).includes('secret'));
    assert.deepEqual([state.host, state.address, state.last.error], ['hooks.slack.com', 'http://d', null]);

    let tries = 0;
    const later = make('all', {}, async () => { if (++tries < 3) throw new Error('down'); });
    assert.deepEqual([await later.n.finished(run()), tries], [true, 3]);
    tries = 0;
    const gone = make('all', {}, async () => { tries++; throw Object.assign(new Error('no_service'), { final: true }); });
    assert.deepEqual([await gone.n.finished(run()), tries, gone.n.state('').last.error], [false, 1, 'no_service']);
    await assert.rejects(gone.n.test({ service: 'slack', url: '' }), { message: 'no_service', status: 502 });
});

test('notifications: HTTP answers and a proxy', async (t) => {
    const got = [];
    const hook = http.createServer((req, res) => {
        let body = ''; req.on('data', (d) => { body += d; }); req.on('end', () => {
            got.push([req.url, JSON.parse(body)]);
            const [status, text] = { '/ok': [202, ''], '/gone': [404, 'no_service'], '/old': [200, 'Webhook message delivery failed with error: 429'], '/busy': [503, '<html>'] }[req.url];
            res.writeHead(status).end(text);
        });
    });
    const proxy = http.createServer(), asked = [];
    proxy.on('connect', (req, socket) => { asked.push([req.url, req.headers['proxy-authorization']]); socket.end('HTTP/1.1 407 Proxy Authentication Required\r\n\r\n'); });
    for (const s of [hook, proxy]) { await new Promise((r) => { s.listen(0, '127.0.0.1', r); }); t.after(() => s.close()); }
    const at = `http://127.0.0.1:${hook.address().port}`;
    await post(`${at}/ok`, { text: 'é' });
    assert.deepEqual(got, [['/ok', { text: 'é' }]]);
    await assert.rejects(post(`${at}/gone`, {}), { message: '127.0.0.1 rejected the message (HTTP 404): no_service', final: true });
    await assert.rejects(post(`${at}/old`, {}), /delivery failed/);
    await assert.rejects(post(`${at}/busy`, {}), { message: '127.0.0.1 rejected the message (HTTP 503).', final: false });
    await assert.rejects(post('http://127.0.0.1:1/x', {}), /Could not reach 127\.0\.0\.1: the connection was refused/);
    await assert.rejects(post(SECRET, {}, { proxy: `http://me:p%40ss@127.0.0.1:${proxy.address().port}` }), /proxy refused the connection \(HTTP 407\)/);
    assert.deepEqual(asked, [['hooks.slack.com:443', `Basic ${Buffer.from('me:p@ss').toString('base64')}`]]);
});
