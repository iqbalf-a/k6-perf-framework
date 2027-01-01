// ─────────────────────────────────────────────────────────────────────────────
// BP parameters, equivalent to the Parameter List in LoadRunner VuGen. PURE functions
// (no k6 import), used by the engine during a run and by the dashboard for sample values.
//
//   runScript({
//       name, parameter,
//       params: {
//           date   : { type: 'time', format: 'YYYY-MM-DD', offset: -1, unit: 'day' },
//           refNo  : { type: 'time', format: 'uniqHHMMSS' },
//           source : { type: 'text', value: 'WEB' },
//           amount : { type: 'number', min: 1, max: 10 },
//           bank   : { type: 'list', values: ['BCA', 'BNI'] },
//           code   : { type: 'csv', file: stock, column: 'code', update: 'iteration' },
//       },
//       fn: (data, session) => { … data.date … },
//   });
//
// Read with data.name, same as CSV columns. Values from responses stay in session.
//
// update (Update value on in VuGen):
//   iteration  a new value every iteration (default)
//   once       one value per VU throughout
//   use        a new value every time it is read (Each occurrence)
// ─────────────────────────────────────────────────────────────────────────────
import { formatDate, DATE_UNITS, isDateFormat, moveDate } from '../utils/dateHelper.js';
import { randomInt, randomItem, randomString, uniqueNumber, uuid } from '../utils/random.js';
import { RULE_VALUES, toRule } from './dataRule.js';

export const UPDATES = ['iteration', 'once', 'use'];
export const CHARS = { alnum: 'abcdefghijklmnopqrstuvwxyz0123456789', digits: '0123456789', letters: 'abcdefghijklmnopqrstuvwxyz', upper: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ' };

const need = (ok, message) => { if (!ok) throw new Error(message); };
const whole = (v, min, label) => need(Number.isInteger(v) && v >= min, `${label} must be a whole number, at least ${min}.`);
const oneOf = (v, list, label) => need(list.includes(v), `unknown ${label} '${v}'. Options: ${list.join(', ')}.`);
const padded = (n, digits) => (digits ? String(n).padStart(digits, '0') : n);
const digits = (d) => d.digits === undefined || whole(d.digits, 1, 'digits');

// keys: fields other than type & update · fixed: the value has no update option
// make(def, ctx): ctx = { vu, iteration, now, turn }; turn = draw number within this VU, starting at 0
export const PARAM_TYPES = {
    time: {
        keys: ['format', 'offset', 'unit'],
        check: (d) => {
            need(typeof d.format === 'string' && d.format, 'format is required, e.g. YYYY-MM-DD.');
            need(isDateFormat(d.format), `format '${d.format}' contains no date or time. Example: YYYY-MM-DD or HHmmss.`);
            if (d.offset !== undefined) whole(d.offset, -1e9, 'offset');
            if (d.unit !== undefined) oneOf(d.unit, DATE_UNITS, 'unit');
        },
        make: (d, { now }) => formatDate(d.offset ? moveDate(now, d.offset, d.unit || 'day') : now, d.format),
    },
    // {name} inside text is replaced with the content of that parameter.
    text: { keys: ['value'], fixed: true, check: (d) => need(['string', 'number', 'boolean'].includes(typeof d.value), 'value is required.') },
    csv: {
        keys: ['file', 'column', 'next', 'end'],
        check: (d) => {
            need(d.file, "file must be the result of loadCSV(), e.g. const stock = loadCSV(import.meta.resolve('./stock.csv'));");
            need(typeof d.column === 'string' && d.column, 'column must be the name of a column in the CSV file.');
            toRule(ruleOfParam(d));
        },
    },
    number: {
        keys: ['min', 'max', 'digits'],
        check: (d) => { whole(d.min, -1e15, 'min'); whole(d.max, d.min, 'max'); digits(d); },
        make: (d) => padded(randomInt(d.min, d.max), d.digits),
    },
    randomText: {
        keys: ['length', 'chars'],
        check: (d) => { whole(d.length, 1, 'length'); if (d.chars !== undefined) need(typeof d.chars === 'string' && d.chars, 'chars cannot be empty.'); },
        make: (d) => randomString(d.length, CHARS[d.chars] || d.chars || CHARS.alnum),
    },
    list: {
        keys: ['values', 'next'],
        check: (d) => { need(Array.isArray(d.values) && d.values.length, 'values must contain at least one option.'); if (d.next !== undefined) oneOf(d.next, ['random', 'sequential'], 'next'); },
        make: (d, { turn }) => (d.next === 'sequential' ? d.values[turn % d.values.length] : randomItem(d.values)),
    },
    unique:    { keys: ['prefix'], check: () => {}, make: (d) => uniqueNumber(d.prefix || '') },
    uuid:      { keys: [], check: () => {}, make: () => uuid() },
    vuser:     { keys: ['digits'], fixed: true, check: digits, make: (d, { vu }) => padded(vu, d.digits) },
    iteration: { keys: ['digits'], fixed: true, check: digits, make: (d, { iteration }) => padded(iteration, d.digits) },
};

// Row rule of a csv parameter, same shape as dataRule.
export const ruleOfParam = (d) => ({ next: d.next, update: d.update ?? 'iteration', end: d.end });

// Invalid definition → Error with the reason.
export function checkParam(def) {
    need(def && typeof def === 'object' && !Array.isArray(def), "must be an object, e.g. { type: 'text', value: 'WEB' }.");
    oneOf(def.type, Object.keys(PARAM_TYPES), 'type');
    const type = PARAM_TYPES[def.type], known = ['type', ...type.keys, ...(type.fixed ? [] : ['update'])];
    const odd = Object.keys(def).find((k) => !known.includes(k));
    need(!odd, `unknown '${odd}' for type '${def.type}'. Fields: ${known.join(', ')}.`);
    if (def.update !== undefined) oneOf(def.update, def.type === 'csv' ? RULE_VALUES.update : UPDATES, 'update');
    type.check(def);
}

// Names of other parameters used by a text: 'INV{date}' → ['date']
export const namesIn = (text) => [...String(text).matchAll(/\{([A-Za-z_$][\w$]*)\}/g)].map((m) => m[1]);
export const fillText = (text, has, read) => (typeof text === 'string' ? text.replace(/\{([A-Za-z_$][\w$]*)\}/g, (all, name) => (has(name) ? read(name) : all)) : text);

// Text that ends up using itself, directly or through another parameter → Error.
export function checkLoops(params) {
    const visit = (name, path) => {
        if (path.includes(name)) throw new Error(`parameter ${path[0]}: its content refers to itself (${[...path, name].join(' → ')}).`);
        if (params[name]?.type === 'text') namesIn(params[name].value).forEach((n) => visit(n, [...path, name]));
    };
    Object.keys(params).forEach((name) => visit(name, []));
}

// Install parameters on `target` (a CSV row, or an empty object) as regular properties.
//   memory : this VU's storage for this BP, reused in the next iteration
//   drawCsv(def) → CSV row for that parameter
// → [names of parameters whose value changes on every read]
export function attachParams(target, params, { vu, iteration, now = () => new Date(), memory, drawCsv }) {
    const start = now();   // one point in time for all parameters in this iteration
    const live = new Set(), columns = new Set(Object.keys(target));
    const define = (name, get) => Object.defineProperty(target, name, { enumerable: true, configurable: true, get });

    for (const [name, def] of Object.entries(params)) {
        try { checkParam(def); } catch (e) { throw new Error(`parameter ${name}: ${e.message}`); }
        if (columns.has(name)) throw new Error(`parameter ${name}: this name is already used by a CSV column. Rename one of them.`);
    }
    checkLoops(params);
    const isLive = (name) => params[name]?.update === 'use' || (params[name]?.type === 'text' && namesIn(params[name].value).some(isLive));

    for (const [name, def] of Object.entries(params)) {
        if (isLive(name)) live.add(name);
        if (def.type === 'text') {
            define(name, () => fillText(def.value, (n) => n in target, (n) => target[n]));
            continue;
        }
        if (def.type === 'csv') {
            const value = drawCsv(def, name)[def.column];
            define(name, () => value);
            continue;
        }
        const mine = memory[name] ??= { turn: 0 };
        const make = (at) => PARAM_TYPES[def.type].make(def, { vu, iteration, now: at, turn: mine.turn++ });
        if (def.update === 'use') { define(name, () => make(now())); continue; }
        const value = def.update === 'once' ? (mine.kept ??= make(start)) : make(start);
        define(name, () => value);
    }
    return [...live];
}
