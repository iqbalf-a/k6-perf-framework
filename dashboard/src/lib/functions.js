/* Framework functions used in scripts: editor suggestions, function list, and dynamic values.
   A new function in framework/index.js only needs to be added here. */
import * as dates from '../../../framework/utils/dateHelper.js';
import * as random from '../../../framework/utils/random.js';
import { ensureImport } from './scriptTree.js';

// name: [insertion, description, example]. $0 = cursor position after inserting
export const GROUPS = [
  ['Test flow', {
    transaction:   ["transaction('$0', () => {\n    \n});", 'A group of requests measured together', "transaction('BP001_01_Login', () => {\n    api({ url: '/api/login', method: 'POST' });\n});"],
    api:           ["api({\n    url: '$0',\n    method: 'GET',\n});", 'Send one request', "api({\n    url: `/api/orders/${session.orderId}`,\n    method: 'PUT',\n    body: { qty: 2 },\n    expectedStatus: [200, 204],\n});"],
    batch:         ['batch(() => {\n    $0\n});', 'Send several requests at the same time', "batch(() => {\n    api({ url: '/api/menu' });\n    api({ url: '/api/promo' });\n});"],
    think:         ['think($0);', 'Think time, in seconds', 'think(2);      // always 2 seconds\nthink(1, 3);   // random, 1 to 3 seconds'],
    oneOf:         ["oneOf([\n    { percent: 50, run: () => {\n        $0\n    } },\n    { percent: 50, run: () => {\n    } },\n]);", 'Run one of several options at random', "oneOf([\n    { percent: 70, run: () => { api({ url: '/api/pay/card' }); } },\n    { percent: 20, run: () => { api({ url: '/api/pay/transfer' }); } },\n]);   // the remaining 10% runs nothing"],
    addAutoHeader: ["addAutoHeader('$0', );", 'Header for all following requests', "addAutoHeader('Authorization', `Bearer ${session.token}`);"],
    addHeader:     ["addHeader('$0', );", 'Header for the next request only', "addHeader('X-Idempotency-Key', uuid());\napi({ url: '/api/transfer', method: 'POST' });   // this request only"],
    deleteAutoHeader: ["deleteAutoHeader('$0');", 'Stop one auto header', "deleteAutoHeader('Authorization');"],
    clearAutoHeaders: ['clearAutoHeaders();', 'Stop all auto headers', 'clearAutoHeaders();'],
    IterationAbortError: ["IterationAbortError('$0')", 'Stop the iteration: throw new IterationAbortError(reason)', "if (!session.orderId) throw new IterationAbortError('empty order');"],
    runScript:     ["runScript({ name: '$0', parameter, fn: (data, session) => {\n    \n} });", 'Run one BP', "runScript({\n    name: 'BP001', parameter, dataset,\n    fn: (data, session) => { … },\n});"],
    loadFile:      ["loadFile(import.meta.resolve('./$0'))", 'A file to send in a request', "const photo = loadFile(import.meta.resolve('./photo.jpg'));   // at the top of the script\napi({ url: '/upload', method: 'POST', body: { note: 'x', photo } });"],
    loadCSV:       ["loadCSV(import.meta.resolve('./$0'))", 'Load CSV data', "const dataset = loadCSV(import.meta.resolve('./BP001_data.csv'));"],
  }],
  ['Dates', {
    today:         ["today('$0')", 'Current date or time', "today('YYYY-MM-DD')           // 2026-03-31\ntoday('YYYY-MM-DD HH:mm:ss')"],
    daysAgo:       ['daysAgo($0)', 'Date n days ago', "daysAgo(7, 'DD/MM/YYYY')"],
    daysAhead:     ['daysAhead($0)', 'Date n days from now', "daysAhead(1, 'YYYY-MM-DD')"],
    yesterday:     ["yesterday('$0')", 'Yesterday\'s date', "yesterday('YYYY-MM-DD')"],
    startOfMonth:  ["startOfMonth('$0')", 'First day of this month', "startOfMonth('YYYY-MM-DD')"],
    endOfMonth:    ["endOfMonth('$0')", 'Last day of this month', "endOfMonth('YYYY-MM-DD')"],
    startOfYear:   ["startOfYear('$0')", 'January 1 of this year', "startOfYear('YYYY-MM-DD')"],
    endOfYear:     ["endOfYear('$0')", 'December 31 of this year', "endOfYear('YYYY-MM-DD')"],
    customDate:    ['customDate($0)', 'Write another date in a chosen format', "customDate(session.expiredAt, 'DD MMM YYYY')"],
  }],
  ['Random and unique values', {
    uniqueNumber:  ["uniqueNumber('$0')", 'A number that never repeats, 16 digits', "uniqueNumber()        // 0314159265350007\nuniqueNumber('REF')   // starts with REF"],
    uuid:          ['uuid()', 'Random UUID', "headers: { 'X-Request-Id': uuid() },"],
    randomInt:     ['randomInt($0)', 'Random number: from, to', 'randomInt(1, 10)   // 10 included'],
    randomItem:    ['randomItem($0)', 'One random item from a list', "randomItem(['BCA', 'BNI', 'BRI'])"],
    randomString:  ['randomString($0)', 'Random text of length n', "randomString(8)                // lowercase letters and digits\nrandomString(6, '0123456789')  // digits only"],
  }],
  ['Other', {
    basicAuth:     ['basicAuth($0)', 'Basic header value from username, password', "addAutoHeader('Authorization', `Basic ${basicAuth(data.user, data.pass)}`);"],
    jsonpath:      ['jsonpath($0)', 'Get a value from an object with JSONPath', "const res = api({ url: '/api/orders' });\nconst first = jsonpath(res.json(), '$.data[0].id');"],
    getSession:    ['getSession()', 'This VU\'s session object, for use outside runScript', 'const session = getSession();'],
  }],
];
export const FRAMEWORK = Object.assign({}, ...GROUPS.map(([, table]) => table));

// ── Dynamic values: chosen through fields, without writing code ──────────────
export const DATE_FORMATS = ['YYYY-MM-DD', 'YYYY/MM/DD', 'DD/MM/YYYY', 'DD-MM-YYYY', 'YYYYMMDD', 'DD MMM YYYY', 'YYYY-MM-DD HH:mm:ss', 'YYYY-MM-DDTHH:mm:ss', 'YYYY-MM-DDTHH:mm:ss+07:00', 'YYYYMMDDHHmmss', 'HH:mm:ss', 'HHmmss'];
const q = (s) => `'${String(s).replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;
const int = (v, min) => { const n = Math.floor(Number(v)); if (!String(v).trim() || !Number.isFinite(n) || n < min) throw new Error(`Enter a whole number, at least ${min}.`); return n; };

/* fields: [name, label, initial value, options?]. make(fields) → { code, sample, param }; param = its form
   as a BP parameter (see params.js), used when the value is saved under a name. */
export const VALUES = [
  { id: 'date', label: 'Date and time', hint: 'Computed when the request is sent.', fields: [['format', 'Format', 'YYYY-MM-DD', DATE_FORMATS], ['shift', 'Shift days (−7 = last week)', '0']],
    make: ({ format, shift }) => { const n = int(shift, -36500), [fn, args] = n ? [n > 0 ? 'daysAhead' : 'daysAgo', [Math.abs(n), format]] : ['today', [format]]; return { code: `${fn}(${args.map((a) => (typeof a === 'number' ? a : q(a))).join(', ')})`, sample: dates[fn](...args), param: { type: 'time', format, ...(n && { offset: n, unit: 'day' }) } }; } },
  { id: 'epoch', label: 'Time in milliseconds', hint: 'Numeric timestamp, counted since 1970.', fields: [], make: () => ({ code: 'Date.now()', sample: Date.now(), param: { type: 'time', format: 'EPOCH_MS' } }) },
  { id: 'unique', label: 'Unique number', hint: 'Never repeats, across all VUs and later runs. For reference or order numbers.', fields: [['prefix', 'Prefix (optional)', '']],
    make: ({ prefix }) => ({ code: `uniqueNumber(${prefix ? q(prefix) : ''})`, sample: random.uniqueNumber(prefix), param: { type: 'unique', prefix } }) },
  { id: 'int', label: 'Random number', hint: 'Can repeat.', fields: [['min', 'From', '1'], ['max', 'To', '100']],
    make: ({ min, max }) => { const a = int(min, -1e15), b = int(max, a); return { code: `randomInt(${a}, ${b})`, sample: random.randomInt(a, b), param: { type: 'number', min: a, max: b } }; } },
  { id: 'item', label: 'Random choice', hint: 'One item is picked at random each time.', fields: [['list', 'List, separated by commas', 'BCA, BNI, BRI']],
    make: ({ list }) => { const items = list.split(',').map((s) => s.trim()).filter(Boolean); if (!items.length) throw new Error('Enter at least one option.'); return { code: `randomItem([${items.map(q).join(', ')}])`, sample: random.randomItem(items), param: { type: 'list', values: items } }; } },
  { id: 'text', label: 'Random text', hint: 'Can repeat.', fields: [['size', 'Length', '8'], ['chars', 'Content', 'Letters and digits', ['Letters and digits', 'Digits only', 'Uppercase letters']]],
    make: ({ size, chars }) => { const n = int(size, 1), set = { 'Digits only': '0123456789', 'Uppercase letters': 'ABCDEFGHIJKLMNOPQRSTUVWXYZ' }[chars]; return { code: `randomString(${n}${set ? `, ${q(set)}` : ''})`, sample: random.randomString(Math.min(n, 60), set), param: { type: 'randomText', length: n, chars: { 'Digits only': 'digits', 'Uppercase letters': 'upper' }[chars] } }; } },
  { id: 'uuid', label: 'UUID', hint: 'For a request id or idempotency key.', fields: [], make: () => ({ code: 'uuid()', sample: random.uuid(), param: { type: 'uuid' } }) },
  { id: 'vu', label: 'VU number', hint: 'Starts at 1.', fields: [], make: () => ({ code: '__VU', sample: 1, param: { type: 'vuser' } }) },
  { id: 'iter', label: 'Iteration number', hint: 'Starts at 1, counted separately by each VU.', fields: [], make: () => ({ code: '__ITER + 1', sample: 1, param: { type: 'iteration' } }) },
];

const AUTO = [...Object.keys(GROUPS[1][1]), ...Object.keys(GROUPS[2][1]), 'basicAuth'];
/* Value functions newly used in `after` but not imported yet → code with their imports. */
export function importUsed(before, after) {
  const names = AUTO.filter((n) => {
    const used = (src) => (src.match(new RegExp(`(?<![\\w$.])${n}\\(`, 'g')) || []).length;
    return used(after) > used(before) && !new RegExp(`\\b(?:function|const|let|var)\\s+${n}\\b|^import\\s*\\{[^}]*\\b${n}\\b`, 'm').test(after);
  });
  return names.length ? ensureImport(after, names) : after;
}
