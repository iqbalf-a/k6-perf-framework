/* Imported requests (cURL / HAR) → steps in the Script module. Pure functions.
   The most important part: values that come from an earlier response (token, id) are replaced with
   session.xxx + extract, equivalent to correlation in VuGen. */
import { parseCurl } from './importCurl.js';
import { parseHar } from './importHar.js';
import { hasBody, parseExtract, quote } from './scriptTemplate.js';

const NEW_STEP_GAP = 1000;  // gap between requests ≥ this = the user clicked something new
const MAX_THINK    = 30;

// Created automatically by the browser / k6 / framework, so not needed in the script.
const BROWSER_HEADERS = new Set([
  'host', 'connection', 'proxy-connection', 'keep-alive', 'content-length', 'transfer-encoding', 'te', 'accept-encoding', 'accept-language', 'user-agent',
  'cookie', 'referer', 'origin', 'priority', 'cache-control', 'pragma', 'dnt', 'upgrade-insecure-requests', 'if-none-match', 'if-modified-since', 'purpose',
]);
const SECRET_HEADER = /auth|token|csrf|xsrf|api-?key|secret|session/i;
const SECRET_FIELD  = /pass(word|wd)?$|pwd|^pin$|otp|secret/i;
const ID_LIKE       = /(id|no|num|number|ref|token|key|uuid|guid|nonce|state|session|ticket|hash|signature)$/i;

export const pathOf = (url) => { const u = new URL(url); return u.pathname + u.search; };
export const originOf = (url) => new URL(url).origin;

// A segment that holds an id (not an endpoint name): same rule as framework/utils/stablePath.js
const isIdSegment = (s) => {
  const digits = s.replace(/\D/g, '').length;
  return (digits >= 5 && digits / s.length >= 0.3) || /^[0-9a-f]{16,}$/i.test(s) || /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(s);
};
export const stablePath = (path) => path.split('/').map((s) => (isIdSegment(s) ? '{id}' : s)).join('/');

const siteOf = (host) => {
  if (/^[\d.]+$|:|^[^.]+$/.test(host)) return host;
  const p = host.split('.');
  return p.slice(p.length > 2 && p.at(-2).length <= 3 ? -3 : -2).join('.'); // bank.co.id
};
const mostCommon = (list) => {
  const n = new Map();
  list.forEach((x) => n.set(x, (n.get(x) || 0) + 1));
  return [...n].sort((a, b) => b[1] - a[1])[0]?.[0];
};

/* Text (cURL / HAR content) → { requests, skipped, notes }. `selected` = suggested selection. */
export function parseImport(text) {
  const har = /^[\uFEFF\s]*\{/.test(text);
  const { requests, skipped } = har ? parseHar(text) : { requests: parseCurl(text), skipped: 0 };
  if (!requests.length) throw new Error(`No API requests in this file${skipped ? ` (${skipped} static/preflight requests skipped)` : ''}.`);
  requests.forEach((r) => { try { new URL(r.url); } catch { throw new Error(`Invalid URL: ${r.url}`); } });

  const apis = requests.filter((r) => !r.page || r.method !== 'GET');
  const pool = apis.length ? apis : requests;
  // The recorded site = site of the first page; without a page, the one called most often.
  const site = siteOf(new URL(requests.find((r) => r.page)?.url || mostCommon(pool.map((r) => originOf(r.url)))).hostname);
  const list = requests.map((r, id) => ({
    ...r, id,
    selected: !har || (pool.includes(r) && siteOf(new URL(r.url).hostname) === site && !(r.status >= 400) && r.status !== 0),
  }));

  const notes = requests.flatMap((r) => r.notes);
  const sent = (name) => requests.some((r) => r.headers.some((h) => h.name.toLowerCase() === name));
  if (!har && sent('cookie')) notes.push('Cookies from cURL are not copied. If this API needs a cookie-based login, add its login request in an earlier step; k6 stores the cookies automatically.');
  if (har && !sent('authorization') && !sent('cookie') && requests.some((r) => /"\w*token"\s*:/i.test(r.response))) {
    notes.push('This HAR has no Authorization or Cookie headers, probably because it was exported as "sanitized". In DevTools open Settings → Preferences → Network, enable "Allow to generate HAR with sensitive data", then export again using "with sensitive data". Or add the Authorization header yourself after importing.');
  }
  return { requests: list, skipped, notes };
}

// ── Request content ──────────────────────────────────────────────────────────
const headerOf = (r, name) => r.headers.find((h) => h.name.toLowerCase() === name)?.value || '';

function keptHeaders(r) {
  return r.headers.filter(({ name, value }) => {
    const n = name.toLowerCase();
    if (BROWSER_HEADERS.has(n) || n.startsWith('sec-')) return false;
    if (n === 'accept') return !/\*\/\*|json/i.test(value);
    if (n === 'content-type' && uploadOf(r)) return false;   // k6 sets it, with its own boundary
    if (n === 'content-type') return Boolean(r.body) && hasBody(r.method) && !/^application\/json\b/i.test(value);
    return true;
  });
}

/* A recorded form with files → { fields: { name: text }, files: [[field, file name]] }, otherwise null. */
function uploadOf(r) {
  const boundary = /^multipart\/form-data\b.*?boundary="?([^";]+)/i.exec(headerOf(r, 'content-type'))?.[1];
  if (!boundary || !r.body || !/filename="/.test(r.body)) return null;
  const fields = {}, files = [];
  for (const part of r.body.split(`--${boundary}`).slice(1, -1)) {
    const [, head, text] = /^\r?\n([\s\S]*?)\r?\n\r?\n([\s\S]*?)\r?\n?$/.exec(part) || [], name = /\bname="([^"]*)"/.exec(head || '')?.[1];
    if (!name) continue;
    const file = /filename="([^"]*)"/.exec(head)?.[1];
    if (file === undefined) fields[name] = text; else files.push([name, file]);
  }
  return files.length ? { fields, files } : null;
}

// → { kind: 'json'|'form'|'files'|'raw'|'none', value }
function parseBody(r) {
  if (!r.body || !hasBody(r.method)) return { kind: 'none' };
  const type = headerOf(r, 'content-type'), upload = uploadOf(r);
  if (upload) return { kind: 'files', value: upload.fields, files: upload.files };
  if (/json/i.test(type)) {
    try {
      const value = JSON.parse(r.body);
      // Numbers ≥ 16 digits change when they pass through a JavaScript number → send the original text.
      const big = /\d{16,}/.test(r.body.replace(/"(?:[^"\\]|\\.)*"/g, ''));
      if (value !== null && typeof value === 'object' && !big) return { kind: 'json', value };
    } catch { /* not JSON: send as is */ }
  } else if (/x-www-form-urlencoded/i.test(type)) {
    const pairs = [...new URLSearchParams(r.body)];
    if (r.body.includes('=') && new Set(pairs.map(([k]) => k)).size === pairs.length) return { kind: 'form', value: Object.fromEntries(pairs) };
  }
  return { kind: 'raw', value: r.body };
}

function* leaves(value, path = '$', key = '') {
  if (Array.isArray(value)) for (let i = 0; i < value.length; i++) yield* leaves(value[i], `${path}[${i}]`, key);
  else if (value && typeof value === 'object') {
    for (const [k, v] of Object.entries(value)) {
      if (/^[A-Za-z_$][\w$-]*$/.test(k)) yield* leaves(v, `${path}.${k}`, k);
      else if (k && !/['"\]\[]/.test(k)) yield* leaves(v, `${path}['${k}']`, k);
    }
  } else if (typeof value === 'string' || typeof value === 'number') yield { key, path, value };
}

const decode = (s) => { try { return decodeURIComponent(s.replace(/\+/g, ' ')); } catch { return s; } };
const splitQuery = (search) => search.slice(1).split('&').map((p) => { const at = p.indexOf('='); return at < 0 ? [p, null] : [p.slice(0, at), p.slice(at + 1)]; });
const afterScheme = (v) => /^[A-Za-z]+ (\S+)$/.exec(v)?.[1]; // "Bearer xyz" → xyz

// All values sent by a request, with their field names (null = path segment).
function* sentValues(r, body) {
  const u = new URL(r.url);
  for (const s of u.pathname.split('/')) if (s) yield { key: null, value: decode(s) };
  if (u.search) for (const [k, v] of splitQuery(u.search)) if (v) yield { key: decode(k), value: decode(v) };
  for (const h of keptHeaders(r)) { yield { key: h.name, value: h.value }; if (afterScheme(h.value)) yield { key: h.name, value: afterScheme(h.value) }; }
  if (['json', 'form', 'files'].includes(body.kind)) yield* leaves(body.value);
}

/* Distinctive enough to have come from a response, rather than being equal by chance?
   Short values are only accepted when both fields are ids (orderId → /orders/123). */
function isDynamic(sourceKey, text, useKey) {
  if (/\s/.test(text) || /^\d{4}-\d\d-\d\d/.test(text) || /^https?:/.test(text)) return false;
  const id = ID_LIKE.test(sourceKey);
  if (text.length >= 16) return true;
  if (!/\d/.test(text)) return false;
  if (text.length >= 8) return id || useKey === null || ID_LIKE.test(useKey);
  return text.length >= 3 && id && (useKey === null || ID_LIKE.test(useKey));
}

function sessionName(source, taken) {
  let base = source.header ? source.header.replace(/^x-/i, '') : source.key;
  if (/^(id|no|key|value|number|ref)$/i.test(base)) { // "id" alone is too generic: use its parent's name
    const parent = /([A-Za-z_]\w*)(?:\[\d+\])*\.[^.]*$/.exec(source.path || '')?.[1];
    if (parent) base = `${parent}-${base}`;
  }
  base = base.replace(/[^A-Za-z0-9]+(\w)?/g, (_, c) => (c || '').toUpperCase()).replace(/^\d+/, '');
  base = base.charAt(0).toLowerCase() + base.slice(1);
  // `token` is filled automatically from other *token* extracts, `channel` is used by the framework.
  if (!base || base === 'token') base = base ? 'authToken' : 'value';
  if (base === 'channel') base = 'channelId';
  let name = base;
  for (let i = 2; taken.has(name); i++) name = `${base}${i}`;
  taken.add(name);
  return name;
}

/* Dynamic values: appear in a response, then sent by a later request.
   → [{ key, name, value, from (request id), path|header, uses: number of requests }] */
export function findLinks(requests, takenNames = []) {
  const taken = new Set(takenNames);
  const uses = new Map(); // text → [{ at, key }]
  requests.forEach((r, at) => {
    for (const { key, value } of sentValues(r, parseBody(r))) {
      const text = String(value);
      if (text.length < 3) continue;
      if (!uses.has(text)) uses.set(text, []);
      uses.get(text).push({ at, key });
    }
  });

  const links = new Map();
  requests.forEach((r, at) => {
    const consider = (source, value) => {
      const text = String(value);
      const used = uses.get(text);
      // Already sent before/with this response = user input echoed by the server.
      if (!used || links.has(text) || used[0].at <= at) return;
      const later = new Set(used.filter((u) => isDynamic(source.key, text, u.key)).map((u) => u.at));
      if (later.size) links.set(text, { id: `${r.id}|${source.path || source.header}`, name: sessionName(source, taken), value, from: r.id, at, uses: later.size, ...source });
    };
    let json;
    try { json = JSON.parse(r.response || ''); } catch { json = null; }
    if (json && typeof json === 'object') for (const l of leaves(json)) consider({ key: l.key, path: l.path }, l.value);
    for (const h of r.responseHeaders || []) if (!/^(set-cookie|date|etag|last-modified|expires|location)$/i.test(h.name)) consider({ key: h.name, header: h.name }, h.value);
  });
  return [...links.values()];
}

// ── Writing to the form ──────────────────────────────────────────────────────
const objectKey = (k) => (/^[A-Za-z_$][\w$]*$/.test(k) ? k : quote(k));

// Value → JavaScript source. swap(key, value) returns a session expression, or undefined.
function toSource(value, swap, key = '', pad = '') {
  if (value === null || typeof value !== 'object') return swap(key, value) ?? (typeof value === 'string' ? quote(value) : String(value));
  const list = Array.isArray(value);
  const inner = `${pad}    `;
  const items = list
    ? value.map((v) => toSource(v, swap, key, inner))
    : Object.entries(value).map(([k, v]) => `${objectKey(k)}: ${toSource(v, swap, k, inner)}`);
  const [open, close] = list ? '[]' : '{}';
  if (!items.length) return open + close;
  const line = list ? `[${items.join(', ')}]` : `{ ${items.join(', ')} }`;
  return line.length <= 70 && !line.includes('\n') ? line : `${open}\n${items.map((i) => `${inner}${i},`).join('\n')}\n${pad}${close}`;
}

const pad = (n, w) => String(n).padStart(w, '0');
const label = (path) => {
  const seg = path.split('/').filter((s) => s && !isIdSegment(s) && !/^(api|v\d+)$/i.test(s)).at(-1) || 'Home';
  return seg.replace(/\.\w+$/, '').split(/[^A-Za-z0-9]+/).filter(Boolean).map((w) => w[0].toUpperCase() + w.slice(1)).join('') || 'Home';
};

/* Selected requests + approved links → { steps, base, secrets, notes }.
   base   : URL prefix written as relative (becomes parameter.BASE_URL); others are written in full
   offset : number of steps already in the form                                          */
export function buildSteps(requests, links, { bpName, base, offset = 0 }) {
  const byValue = new Map(links.map((l) => [String(l.value), l]));
  const root = (base || mostCommon(requests.map((r) => originOf(r.url))) || '').replace(/\/$/, '');
  const secrets = new Set(), notes = new Set();

  const find = (at, key, text) => {
    const l = byValue.get(text);
    return l && l.at < at && isDynamic(l.key, text, key) ? l : undefined;
  };

  const groups = [];
  requests.forEach((r, at) => {
    const lastEnd = groups.at(-1)?.end;
    const gap = r.start && lastEnd ? r.start - lastEnd : Infinity;
    if (gap >= NEW_STEP_GAP) {
      if (groups.length && Number.isFinite(gap)) groups.at(-1).think = Math.min(MAX_THINK, Math.round(gap / 1000));
      groups.push({ think: 1, end: 0, items: [] });
    }
    const g = groups.at(-1);
    g.items.push({ r, at });
    g.end = Math.max(g.end, r.end || 0);
  });

  const writeHeader = (at, { name, value }) => {
    const whole = find(at, name, value);
    if (whole) return `\${session.${whole.name}}`;
    const rest = afterScheme(value);
    const part = rest && find(at, name, rest);
    if (part) return `${value.slice(0, -rest.length)}\${session.${part.name}}`;
    if (SECRET_HEADER.test(name)) secrets.add(name);
    return value;
  };

  const writePath = (at, r) => {
    const u = new URL(r.url);
    const put = (key, raw) => {
      const text = decode(raw), l = find(at, key, text);
      if (!l) return raw.replace(/\$\{/g, '%24{').replace(/\\/g, '%5C');
      return encodeURIComponent(text) === text ? `\${session.${l.name}}` : `\${encodeURIComponent(session.${l.name})}`;
    };
    const path = u.pathname.split('/').map((s) => (s ? put(null, s) : s)).join('/');
    const query = u.search ? `?${splitQuery(u.search).map(([k, v]) => (v === null ? k : `${k}=${put(decode(k), v)}`)).join('&')}` : '';
    const full = u.origin + path + query;
    return root && full.startsWith(`${root}/`) ? full.slice(root.length) : full;
  };

  const writeBody = (at, r) => {
    const body = parseBody(r);
    if (body.kind === 'none') {
      if (r.body) notes.add(`The body of ${r.method} ${new URL(r.url).pathname} was not copied.`);
      return '';
    }
    if (body.kind === 'raw') {
      return quote(body.value);
    }
    if (body.kind === 'files') notes.add(`${new URL(r.url).pathname} uploads ${body.files.map(([field, file]) => `${file || 'a file'} in field ${field}`).join(', ')}. File content is not recorded: add it in the Body tab of that request, under Form with files.`);
    return toSource(body.value, (key, value) => {
      if (value === null || typeof value === 'boolean') return undefined;
      const l = find(at, key, String(value));
      if (!l) { if (SECRET_FIELD.test(key) && value !== '') secrets.add(key); return undefined; }
      if (typeof l.value === typeof value) return `session.${l.name}`;
      return `${typeof value === 'string' ? 'String' : 'Number'}(session.${l.name})`;
    });
  };

  const steps = groups.map((g, i) => {
    const no = offset + i + 1;
    return {
      transaction: `${bpName}_${pad(no, 2)}_${label(new URL((g.items.find(({ r }) => r.method !== 'GET') || g.items[0]).r.url).pathname)}`,
      think: String(g.think), autoHeaders: '',
      apis: g.items.map(({ r, at }, j) => {
        const path = writePath(at, r);
        return {
          name: `${pad(no, 3)}_${pad(j + 1, 2)}_${stablePath(new URL(r.url).pathname)}`,
          method: r.method, path, body: writeBody(at, r),
          headerList: keptHeaders(r).map((h) => [h.name, writeHeader(at, h)]),
          // 304 only exists because of the browser cache; k6 will receive 200.
          expectedStatus: String(r.status >= 200 && r.status < 300 ? r.status : 200),
          extract: links.filter((l) => l.from === r.id).map((l) => `${l.name} = ${l.header ? `header ${l.header}` : l.path}`).join('\n'),
        };
      }),
    };
  });

  hoistHeaders(steps);
  steps.forEach((s) => s.apis.forEach((a) => {
    const { headerList } = a;
    delete a.headerList;
    a.headers = headerList.length
      ? `{ ${headerList.map(([k, v]) => `${objectKey(k)}: ${v.includes('${') ? `\`${v.replace(/[\\`]/g, '\\$&')}\`` : quote(v)}`).join(', ')} }` : '';
  }));
  return { steps, base: root, secrets: [...secrets], notes: [...notes] };
}

/* Headers that are the same in all requests from a certain step on are written once in that step
   (addAutoHeader), instead of being repeated in every api(). */
function hoistHeaders(steps) {
  const all = steps.flatMap((s, step) => s.apis.map((api) => ({ step, api })));
  const names = new Set(all.flatMap(({ api }) => api.headerList.map(([k]) => k.toLowerCase())));
  names.delete('content-type');
  for (const name of names) {
    const valueIn = (api) => api.headerList.find(([k]) => k.toLowerCase() === name)?.[1];
    const value = valueIn(all.at(-1).api);
    if (value === undefined) continue;
    let from = steps.length;
    while (from > 0 && steps[from - 1].apis.every((a) => valueIn(a) === value)) from--;
    const covered = all.filter((x) => x.step >= from);
    if (covered.length < 2) continue;
    const original = covered[0].api.headerList.find(([k]) => k.toLowerCase() === name)[0];
    steps[from].autoHeaders += `${steps[from].autoHeaders ? '\n' : ''}${original}: ${value}`;
    covered.forEach(({ api }) => { api.headerList = api.headerList.filter(([k]) => k.toLowerCase() !== name); });
  }
}

export const extractNames = (steps) => steps.flatMap((s) => s.apis.flatMap((a) => parseExtract(a.extract).items.map((e) => e.name)));
