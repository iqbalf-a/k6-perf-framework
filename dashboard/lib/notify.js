// Message to Microsoft Teams or Slack when a run finishes, or when a scheduled run did not
// start. Sent through an incoming webhook; its address is a secret: it is never sent back to
// the browser and never logged. A message that cannot be delivered does not affect the run.
import http from 'http';
import https from 'https';
import tls from 'tls';
import { hasSla, judgeSla, SLA_LABEL } from '../shared/sla.js';

const SERVICES = { teams: 'Microsoft Teams', slack: 'Slack' };
const TIMEOUT_MS = 15_000, RETRY_MS = [5_000, 30_000], MAX_LINES = 5;
const fail = (message, status = 400) => Object.assign(new Error(message), { status });

const fmtMs = (v) => (v == null ? '-' : v >= 1000 ? `${+(v / 1000).toFixed(2)} s` : `${Math.round(v)} ms`);
const fmtPct = (v) => (v == null ? '-' : `${+v.toFixed(2)}%`);
const fmtLimit = (key, v) => (key === 'failed' ? fmtPct(v) : fmtMs(v));
const fmtSeconds = (s) => (s >= 3600 ? `${Math.floor(s / 3600)} h ${Math.round((s % 3600) / 60)} min` : s >= 60 ? `${Math.floor(s / 60)} min ${Math.round(s % 60)} s` : `${Math.round(s)} s`);
const plural = (n, word) => `${n.toLocaleString('en-US')} ${word}${n === 1 ? '' : 's'}`;

/* run = { scenario, mode, by, scheduled, code, stopped, message: why it did not run, summary,
   result: name of the saved result } → { title, tone: good|warn|bad|none, problem, facts, lines, path } */
export function describeRun({ scenario, mode, by, scheduled, code, stopped, message, summary: s, result }) {
  const verdict = s && hasSla(s.sla) ? judgeSla(s.sla, s.tx || []) : null;
  const [status, tone] = message ? ['did not start', 'bad']
    : stopped ? ['stopped before the end', 'none']
      : ![0, 99].includes(code) ? [`k6 exited with code ${code}`, 'bad']
        : verdict?.passed === false ? ['SLA failed', 'bad']
          : code === 99 ? ['a limit was crossed', 'bad']
            : verdict?.passed ? ['SLA passed', 'good']
              : verdict ? ['SLA incomplete', 'warn'] : ['finished', 'none'];
  const wrong = verdict && !message ? verdict.rows.filter((r) => !r.ok).sort((a, b) => (a.ok === null) - (b.ok === null)) : [];
  const lines = message ? [message] : wrong.slice(0, MAX_LINES).map((r) => (r.ok === null ? `${r.transaction}: no data`
    : `${r.transaction}: ${SLA_LABEL[r.key]} ${fmtLimit(r.key, r.value)}, limit ${fmtLimit(r.key, r.limit)}`));
  if (wrong.length > MAX_LINES) lines.push(`and ${wrong.length - MAX_LINES} more`);
  return {
    title: `${scenario}: ${status}`, tone, problem: tone === 'bad' || tone === 'warn', lines: [...new Set(lines)],
    facts: [
      ['Mode', mode],
      ...(s ? [['Duration', fmtSeconds(s.seconds)], ['VUs', String(s.vus)], ['Requests', `${s.reqs.toLocaleString('en-US')}, ${fmtPct(s.errorPct)} failed`], ['p95', fmtMs(s.p95)]] : []),
      ...(verdict ? [['SLA', `${verdict.met} of ${plural(verdict.total, 'transaction')} passed`]] : []),
      ...(by || scheduled ? [[scheduled ? 'Scheduled' : 'Run by', by?.name || 'Yes']] : []),
    ],
    path: result ? `analysis/${encodeURIComponent(result)}` : `run/${encodeURIComponent(scenario)}`,
  };
}

const TEAMS_COLOR = { good: 'Good', warn: 'Warning', bad: 'Attention', none: 'Default' };
const SLACK_COLOR = { good: '#1a7f4b', warn: '#b26a00', bad: '#c62f3b', none: '#7a8594' };
const mrkdwn = (text) => String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/* The body each service expects. */
export function payloadOf(service, { title, tone, facts, lines }, link) {
  const open = link?.includes('/analysis/') ? 'Open the result' : 'Open the dashboard';
  if (service === 'slack') {
    return {
      text: `*${mrkdwn(title)}*${link ? `\n<${link}|${open}>` : ''}`,
      attachments: [{
        color: SLACK_COLOR[tone], fallback: title,
        fields: facts.map(([name, value]) => ({ title: name, value: mrkdwn(value), short: true })),
        ...(lines.length && { text: lines.map(mrkdwn).join('\n') }),
      }],
    };
  }
  return {
    type: 'message',
    attachments: [{
      contentType: 'application/vnd.microsoft.card.adaptive', contentUrl: null,
      content: {
        $schema: 'http://adaptivecards.io/schemas/adaptive-card.json', type: 'AdaptiveCard', version: '1.4', msteams: { width: 'Full' },
        body: [
          { type: 'TextBlock', text: title, weight: 'Bolder', size: 'Medium', color: TEAMS_COLOR[tone], wrap: true },
          ...(lines.length ? [{ type: 'TextBlock', text: lines.map((l) => `- ${l}`).join('\r'), wrap: true }] : []),
          ...(facts.length ? [{ type: 'FactSet', facts: facts.map(([name, value]) => ({ title: name, value })) }] : []),
        ],
        ...(link && { actions: [{ type: 'Action.OpenUrl', title: open, url: link }] }),
      },
    }],
  };
}

const webUrl = (text, label) => {
  let url;
  try { url = new URL(String(text).trim()); } catch { throw fail(`${label} is not a valid address. It starts with http:// or https://.`); }
  if (!/^https?:$/.test(url.protocol)) throw fail(`${label} must start with http:// or https://.`);
  return url;
};

/* Input from the form → clean settings. An empty url keeps the one already saved. */
export function cleanNotifications(input, saved = {}) {
  const when = ['off', 'problems', 'all'].includes(input?.when) ? input.when : 'off';
  const service = SERVICES[input?.service] ? input.service : 'teams';
  const typed = String(input?.url || '').trim(), url = typed ? webUrl(typed, 'The webhook URL').href : saved.url || '';
  if (when !== 'off' && !url) throw fail('Enter the webhook URL.');
  const address = String(input?.address || '').trim(), proxy = String(input?.proxy || '').trim();
  if (proxy && webUrl(proxy, 'The proxy').protocol !== 'http:') throw fail('The proxy must start with http://.');
  return { when, service, url, scheduledOnly: input?.scheduledOnly === true, address: address ? webUrl(address, 'The dashboard address').href.replace(/\/+$/, '') : '', proxy };
}

// Company networks often replace certificates with their own, which only the system knows.
let trusted;
const certificates = () => (trusted ??= tls.getCACertificates ? [...new Set([...tls.getCACertificates('default'), ...tls.getCACertificates('system')])] : []);

/* Tunnel to an https host through an http proxy. */
const tunnel = (url, proxy) => new Promise((resolve, reject) => {
  const via = new URL(proxy), to = `${url.hostname}:${url.port || 443}`;
  const auth = via.username && { 'Proxy-Authorization': `Basic ${Buffer.from(`${decodeURIComponent(via.username)}:${decodeURIComponent(via.password)}`).toString('base64')}` };
  http.request({ host: via.hostname, port: via.port || 80, method: 'CONNECT', path: to, headers: { Host: to, ...auth }, timeout: TIMEOUT_MS })
    .on('connect', (res, socket) => { if (res.statusCode === 200) resolve(socket); else { socket.destroy(); reject(new Error(`The proxy refused the connection (HTTP ${res.statusCode}).`)); } })
    .on('timeout', function expired() { this.destroy(new Error('The proxy did not answer in time.')); })
    .on('error', (err) => reject(err.code ? new Error(`Could not reach the proxy (${err.code}).`) : err)).end();
});

const REASON = { ENOTFOUND: 'the address was not found', EAI_AGAIN: 'the address was not found', ECONNREFUSED: 'the connection was refused', ECONNRESET: 'the connection was closed', ETIMEDOUT: 'no answer in time' };

/* POST as JSON. Throws an Error that can be shown; err.final: trying again is pointless. */
export async function post(address, body, { proxy = process.env.HTTPS_PROXY || process.env.https_proxy } = {}) {
  const url = new URL(address), secure = url.protocol === 'https:', data = JSON.stringify(body);
  const socket = secure && proxy ? await tunnel(url, proxy) : null;
  const { status, text } = await new Promise((resolve, reject) => {
    const ca = secure ? certificates() : [];
    const req = (secure ? https : http).request(url, {
      method: 'POST', timeout: TIMEOUT_MS, headers: { Host: url.host, 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(data) },
      ...(ca.length && { ca }), ...(socket && { createConnection: () => tls.connect({ socket, servername: url.hostname, ...(ca.length && { ca }) }) }),
    }, (res) => {
      let answer = '';
      res.setEncoding('utf8');
      res.on('data', (d) => { if (answer.length < 2000) answer += d; });
      res.on('end', () => resolve({ status: res.statusCode, text: answer.replace(/\s+/g, ' ').trim().slice(0, 160) }));
      res.on('error', reject);
    });
    req.on('timeout', () => req.destroy(Object.assign(new Error(), { code: 'ETIMEDOUT' })));
    req.on('error', (err) => reject(new Error(`Could not reach ${url.hostname}: ${REASON[err.code] || err.code || err.message}.`)));
    req.end(data);
  });
  // The older Teams webhooks answer 200 even when they could not deliver the message.
  if (status < 200 || status > 299 || /delivery failed/i.test(text)) {
    throw Object.assign(new Error(`${url.hostname} rejected the message (HTTP ${status})${text && !text.startsWith('<') ? `: ${text}` : '.'}`), { final: status >= 300 && status < 500 && status !== 429 });
  }
}

/* settings: see lib/settings.js. onChange(): the state shown in the dashboard changed. */
export function createNotifier(settings, { send = post, retries = RETRY_MS, onChange = () => {} } = {}) {
  let last = null;   // { at, error } of the last message since the server started
  const read = () => ({ when: 'off', service: 'teams', url: '', scheduledOnly: false, address: '', proxy: '', ...settings.get('notifications') });
  const deliver = (to, message, path) => send(to.url, payloadOf(to.service, message, to.address && `${to.address}/${path}`), to.proxy ? { proxy: to.proxy } : {});

  return {
    /* For the form: everything except the webhook URL, of which only the host is shown. */
    state(suggested) { const { url, address, ...rest } = read(); return { ...rest, address: address || suggested, host: url ? new URL(url).hostname : '', last }; },
    save(input) { settings.set('notifications', cleanNotifications(input, read())); last = null; onChange(); },
    async test(input) {
      const to = cleanNotifications({ ...input, when: 'all' }, read());
      try { await deliver(to, { title: 'Performance Studio: test message', tone: 'good', facts: [], lines: ['Notifications about finished runs arrive here.'] }, 'run'); } catch (err) { throw fail(err.message, 502); }
    },
    /* Never throws. → true when a message was sent. */
    async finished(run) {
      const to = read(), message = describeRun(run);
      if (to.when === 'off' || !to.url || (to.when === 'problems' && !message.problem) || (to.scheduledOnly && !run.scheduled)) return false;
      for (let i = 0; ; i++) {
        try { await deliver(to, message, message.path); last = { at: Date.now(), error: null }; break; }
        catch (err) {
          last = { at: Date.now(), error: err.message };
          if (err.final || i >= retries.length) { console.error(`[k6] notification about ${run.scenario} was not sent: ${err.message}`); break; }
          await new Promise((r) => { setTimeout(r, retries[i]); });
        }
      }
      onChange();
      return !last.error;
    },
  };
}
