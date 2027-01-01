// ─────────────────────────────────────────────────────────────────────────────
// Parameter BP — setara Parameter List di LoadRunner VuGen. Fungsi MURNI (tanpa
// import k6), dipakai engine saat run dan dashboard untuk contoh nilainya.
//
//   runScript({
//       name, parameter,
//       params: {
//           tanggal: { type: 'time', format: 'YYYY-MM-DD', offset: -1, unit: 'day' },
//           noRef  : { type: 'time', format: 'uniqHHMMSS' },
//           kanal  : { type: 'text', value: 'WEB' },
//           jumlah : { type: 'number', min: 1, max: 10 },
//           bank   : { type: 'list', values: ['BCA', 'BNI'] },
//           kode   : { type: 'csv', file: stok, column: 'kode', update: 'iteration' },
//       },
//       fn: (data, session) => { … data.tanggal … },
//   });
//
// Dibaca lewat data.nama, sama dengan kolom CSV. Nilai dari respons tetap di session.
//
// update (Update value on di VuGen):
//   iteration  nilai baru tiap iterasi (default)
//   once       satu nilai terus untuk tiap VU
//   use        nilai baru setiap kali dibaca (Each occurrence)
// ─────────────────────────────────────────────────────────────────────────────
import { formatDate, DATE_UNITS, isDateFormat, moveDate } from '../utils/dateHelper.js';
import { randomInt, randomItem, randomString, uniqueNumber, uuid } from '../utils/random.js';
import { RULE_VALUES, toRule } from './dataRule.js';

export const UPDATES = ['iteration', 'once', 'use'];
export const CHARS = { alnum: 'abcdefghijklmnopqrstuvwxyz0123456789', digits: '0123456789', letters: 'abcdefghijklmnopqrstuvwxyz', upper: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ' };

const need = (ok, message) => { if (!ok) throw new Error(message); };
const whole = (v, min, label) => need(Number.isInteger(v) && v >= min, `${label} harus angka bulat, minimal ${min}.`);
const oneOf = (v, list, label) => need(list.includes(v), `${label} '${v}' tidak dikenal. Pilihannya: ${list.join(', ')}.`);
const padded = (n, digits) => (digits ? String(n).padStart(digits, '0') : n);
const digits = (d) => d.digits === undefined || whole(d.digits, 1, 'digits');

// keys: isian selain type & update · fixed: nilainya tidak punya pilihan update
// make(def, ctx): ctx = { vu, iteration, now, turn }; turn = pengambilan ke berapa di VU ini, mulai 0
export const PARAM_TYPES = {
    time: {
        keys: ['format', 'offset', 'unit'],
        check: (d) => {
            need(typeof d.format === 'string' && d.format, 'format harus diisi, mis. YYYY-MM-DD.');
            need(isDateFormat(d.format), `format '${d.format}' tidak berisi tanggal atau jam. Contoh: YYYY-MM-DD atau HHmmss.`);
            if (d.offset !== undefined) whole(d.offset, -1e9, 'offset');
            if (d.unit !== undefined) oneOf(d.unit, DATE_UNITS, 'unit');
        },
        make: (d, { now }) => formatDate(d.offset ? moveDate(now, d.offset, d.unit || 'day') : now, d.format),
    },
    // {nama} di dalam teks diganti isi parameter itu.
    text: { keys: ['value'], fixed: true, check: (d) => need(['string', 'number', 'boolean'].includes(typeof d.value), 'value harus diisi.') },
    csv: {
        keys: ['file', 'column', 'next', 'end'],
        check: (d) => {
            need(d.file, "file harus diisi dengan hasil loadCSV(), mis. const stok = loadCSV(import.meta.resolve('./stok.csv'));");
            need(typeof d.column === 'string' && d.column, 'column harus diisi dengan nama kolom di file CSV.');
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
        check: (d) => { whole(d.length, 1, 'length'); if (d.chars !== undefined) need(typeof d.chars === 'string' && d.chars, 'chars tidak boleh kosong.'); },
        make: (d) => randomString(d.length, CHARS[d.chars] || d.chars || CHARS.alnum),
    },
    list: {
        keys: ['values', 'next'],
        check: (d) => { need(Array.isArray(d.values) && d.values.length, 'values harus berisi minimal satu pilihan.'); if (d.next !== undefined) oneOf(d.next, ['random', 'sequential'], 'next'); },
        make: (d, { turn }) => (d.next === 'sequential' ? d.values[turn % d.values.length] : randomItem(d.values)),
    },
    unique:    { keys: ['prefix'], check: () => {}, make: (d) => uniqueNumber(d.prefix || '') },
    uuid:      { keys: [], check: () => {}, make: () => uuid() },
    vuser:     { keys: ['digits'], fixed: true, check: digits, make: (d, { vu }) => padded(vu, d.digits) },
    iteration: { keys: ['digits'], fixed: true, check: digits, make: (d, { iteration }) => padded(iteration, d.digits) },
};

// Aturan baris untuk parameter csv, bentuknya sama dengan dataRule.
export const ruleOfParam = (d) => ({ next: d.next, update: d.update ?? 'iteration', end: d.end });

// Salah tulis → Error dengan alasannya.
export function checkParam(def) {
    need(def && typeof def === 'object' && !Array.isArray(def), "harus berupa object, mis. { type: 'text', value: 'WEB' }.");
    oneOf(def.type, Object.keys(PARAM_TYPES), 'type');
    const type = PARAM_TYPES[def.type], known = ['type', ...type.keys, ...(type.fixed ? [] : ['update'])];
    const odd = Object.keys(def).find((k) => !known.includes(k));
    need(!odd, `'${odd}' tidak dikenal untuk type '${def.type}'. Isinya: ${known.join(', ')}.`);
    if (def.update !== undefined) oneOf(def.update, def.type === 'csv' ? RULE_VALUES.update : UPDATES, 'update');
    type.check(def);
}

// Nama parameter lain yang dipakai sebuah teks: 'INV{tanggal}' → ['tanggal']
export const namesIn = (text) => [...String(text).matchAll(/\{([A-Za-z_$][\w$]*)\}/g)].map((m) => m[1]);
export const fillText = (text, has, read) => (typeof text === 'string' ? text.replace(/\{([A-Za-z_$][\w$]*)\}/g, (all, name) => (has(name) ? read(name) : all)) : text);

// Teks yang akhirnya memakai dirinya sendiri, langsung atau lewat parameter lain → Error.
export function checkLoops(params) {
    const visit = (name, path) => {
        if (path.includes(name)) throw new Error(`parameter ${path[0]}: isinya memakai dirinya sendiri (${[...path, name].join(' → ')}).`);
        if (params[name]?.type === 'text') namesIn(params[name].value).forEach((n) => visit(n, [...path, name]));
    };
    Object.keys(params).forEach((name) => visit(name, []));
}

// Pasang parameter pada `target` (baris CSV, atau object kosong) sebagai properti biasa.
//   memory : penyimpanan milik VU ini untuk BP ini, dipakai lagi di iterasi berikutnya
//   drawCsv(def) → baris CSV untuk parameter itu
// → [nama parameter yang nilainya berganti setiap dibaca]
export function attachParams(target, params, { vu, iteration, now = () => new Date(), memory, drawCsv }) {
    const start = now();   // satu waktu untuk semua parameter di iterasi ini
    const live = new Set(), columns = new Set(Object.keys(target));
    const define = (name, get) => Object.defineProperty(target, name, { enumerable: true, configurable: true, get });

    for (const [name, def] of Object.entries(params)) {
        try { checkParam(def); } catch (e) { throw new Error(`parameter ${name}: ${e.message}`); }
        if (columns.has(name)) throw new Error(`parameter ${name}: nama ini sudah dipakai kolom CSV. Ganti salah satunya.`);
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
