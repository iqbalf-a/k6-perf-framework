/* Fungsi framework yang dipakai di script: saran editor, daftar fungsi, dan nilai otomatis.
   Fungsi baru di framework/index.js cukup ditambahkan di sini. */
import * as dates from '../../../framework/utils/dateHelper.js';
import * as random from '../../../framework/utils/random.js';
import { ensureImport } from './scriptTree.js';

// nama: [sisipan, penjelasan, contoh]. $0 = letak kursor sesudah disisipkan
export const GROUPS = [
  ['Alur test', {
    transaction:   ["transaction('$0', () => {\n    \n});", 'Kelompok request yang diukur bersama', "transaction('BP001_01_Login', () => {\n    api({ url: '/api/login', method: 'POST' });\n});"],
    api:           ["api({\n    url: '$0',\n    method: 'GET',\n});", 'Kirim satu request', "api({\n    url: `/api/orders/${session.orderId}`,\n    method: 'PUT',\n    body: { qty: 2 },\n    expectedStatus: [200, 204],\n});"],
    batch:         ['batch(() => {\n    $0\n});', 'Kirim beberapa request bersamaan', "batch(() => {\n    api({ url: '/api/menu' });\n    api({ url: '/api/promo' });\n});"],
    think:         ['think($0);', 'Jeda, dalam detik', 'think(2);      // tetap 2 detik\nthink(1, 3);   // acak 1 sampai 3 detik'],
    addAutoHeader: ["addAutoHeader('$0', );", 'Header di semua request sesudahnya', "addAutoHeader('Authorization', `Bearer ${session.token}`);"],
    addHeader:     ["addHeader('$0', );", 'Header di satu request berikutnya saja', "addHeader('X-Idempotency-Key', uuid());\napi({ url: '/api/transfer', method: 'POST' });   // hanya request ini"],
    deleteAutoHeader: ["deleteAutoHeader('$0');", 'Hentikan satu header otomatis', "deleteAutoHeader('Authorization');"],
    clearAutoHeaders: ['clearAutoHeaders();', 'Hentikan semua header otomatis', 'clearAutoHeaders();'],
    IterationAbortError: ["IterationAbortError('$0')", 'Hentikan iterasi: throw new IterationAbortError(alasan)', "if (!session.orderId) throw new IterationAbortError('order kosong');"],
    runScript:     ["runScript({ name: '$0', parameter, fn: (data, session) => {\n    \n} });", 'Jalankan satu BP', "runScript({\n    name: 'BP001', parameter, dataset,\n    fn: (data, session) => { … },\n});"],
    loadCSV:       ["loadCSV(import.meta.resolve('./$0'))", 'Muat data CSV', "const dataset = loadCSV(import.meta.resolve('./BP001_data.csv'));"],
  }],
  ['Tanggal', {
    today:         ["today('$0')", 'Tanggal atau jam sekarang', "today('YYYY-MM-DD')           // 2026-03-31\ntoday('YYYY-MM-DD HH:mm:ss')"],
    daysAgo:       ['daysAgo($0)', 'Tanggal n hari lalu', "daysAgo(7, 'DD/MM/YYYY')"],
    daysAhead:     ['daysAhead($0)', 'Tanggal n hari lagi', "daysAhead(1, 'YYYY-MM-DD')"],
    yesterday:     ["yesterday('$0')", 'Tanggal kemarin', "yesterday('YYYY-MM-DD')"],
    startOfMonth:  ["startOfMonth('$0')", 'Tanggal 1 bulan ini', "startOfMonth('YYYY-MM-DD')"],
    endOfMonth:    ["endOfMonth('$0')", 'Tanggal terakhir bulan ini', "endOfMonth('YYYY-MM-DD')"],
    startOfYear:   ["startOfYear('$0')", '1 Januari tahun ini', "startOfYear('YYYY-MM-DD')"],
    endOfYear:     ["endOfYear('$0')", '31 Desember tahun ini', "endOfYear('YYYY-MM-DD')"],
    customDate:    ['customDate($0)', 'Tulis tanggal lain dengan format pilihan', "customDate(session.expiredAt, 'DD MMM YYYY')"],
  }],
  ['Nilai acak dan unik', {
    uniqueNumber:  ["uniqueNumber('$0')", 'Nomor yang tidak pernah berulang, 16 digit', "uniqueNumber()        // 0314159265350007\nuniqueNumber('REF')   // diawali REF"],
    uuid:          ['uuid()', 'UUID acak', "headers: { 'X-Request-Id': uuid() },"],
    randomInt:     ['randomInt($0)', 'Angka acak: dari, sampai', 'randomInt(1, 10)   // 10 ikut'],
    randomItem:    ['randomItem($0)', 'Satu isi acak dari daftar', "randomItem(['BCA', 'BNI', 'BRI'])"],
    randomString:  ['randomString($0)', 'Teks acak sepanjang n', "randomString(8)                // huruf kecil dan angka\nrandomString(6, '0123456789')  // angka saja"],
  }],
  ['Lainnya', {
    basicAuth:     ['basicAuth($0)', 'Nilai header Basic dari username, password', "addAutoHeader('Authorization', `Basic ${basicAuth(data.user, data.pass)}`);"],
    jsonpath:      ['jsonpath($0)', 'Ambil nilai dari object dengan JSONPath', "const res = api({ url: '/api/orders' });\nconst first = jsonpath(res.json(), '$.data[0].id');"],
    getSession:    ['getSession()', 'Object session VU ini, untuk dipakai di luar runScript', 'const session = getSession();'],
  }],
];
export const FRAMEWORK = Object.assign({}, ...GROUPS.map(([, table]) => table));

// ── Nilai otomatis: dipilih lewat isian, tanpa menulis kode ──────────────────
export const DATE_FORMATS = ['YYYY-MM-DD', 'YYYY/MM/DD', 'DD/MM/YYYY', 'DD-MM-YYYY', 'YYYYMMDD', 'DD MMM YYYY', 'YYYY-MM-DD HH:mm:ss', 'YYYY-MM-DDTHH:mm:ss', 'YYYY-MM-DDTHH:mm:ss+07:00', 'YYYYMMDDHHmmss', 'HH:mm:ss', 'HHmmss'];
const q = (s) => `'${String(s).replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;
const int = (v, min) => { const n = Math.floor(Number(v)); if (!String(v).trim() || !Number.isFinite(n) || n < min) throw new Error(`Isi angka bulat, minimal ${min}.`); return n; };

/* fields: [nama, label, nilai awal, pilihan?]. make(isian) → { code, sample, param }; param = bentuknya
   sebagai parameter BP (lihat params.js), dipakai bila nilainya disimpan dengan nama. */
export const VALUES = [
  { id: 'date', label: 'Tanggal dan jam', hint: 'Dihitung saat request dikirim.', fields: [['format', 'Format', 'YYYY-MM-DD', DATE_FORMATS], ['shift', 'Geser hari (−7 = minggu lalu)', '0']],
    make: ({ format, shift }) => { const n = int(shift, -36500), [fn, args] = n ? [n > 0 ? 'daysAhead' : 'daysAgo', [Math.abs(n), format]] : ['today', [format]]; return { code: `${fn}(${args.map((a) => (typeof a === 'number' ? a : q(a))).join(', ')})`, sample: dates[fn](...args), param: { type: 'time', format, ...(n && { offset: n, unit: 'day' }) } }; } },
  { id: 'epoch', label: 'Waktu dalam milidetik', hint: 'Timestamp angka, dihitung sejak 1970.', fields: [], make: () => ({ code: 'Date.now()', sample: Date.now(), param: { type: 'time', format: 'EPOCH_MS' } }) },
  { id: 'unique', label: 'Nomor unik', hint: 'Tidak pernah berulang, di semua VU dan di run berikutnya. Untuk nomor referensi atau order.', fields: [['prefix', 'Awalan (opsional)', '']],
    make: ({ prefix }) => ({ code: `uniqueNumber(${prefix ? q(prefix) : ''})`, sample: random.uniqueNumber(prefix), param: { type: 'unique', prefix } }) },
  { id: 'int', label: 'Angka acak', hint: 'Bisa berulang.', fields: [['min', 'Dari', '1'], ['max', 'Sampai', '100']],
    make: ({ min, max }) => { const a = int(min, -1e15), b = int(max, a); return { code: `randomInt(${a}, ${b})`, sample: random.randomInt(a, b), param: { type: 'number', min: a, max: b } }; } },
  { id: 'item', label: 'Pilihan acak', hint: 'Satu isi diambil acak setiap kali.', fields: [['list', 'Daftar, dipisah koma', 'BCA, BNI, BRI']],
    make: ({ list }) => { const items = list.split(',').map((s) => s.trim()).filter(Boolean); if (!items.length) throw new Error('Isi minimal satu pilihan.'); return { code: `randomItem([${items.map(q).join(', ')}])`, sample: random.randomItem(items), param: { type: 'list', values: items } }; } },
  { id: 'text', label: 'Teks acak', hint: 'Bisa berulang.', fields: [['size', 'Panjang', '8'], ['chars', 'Isi', 'Huruf dan angka', ['Huruf dan angka', 'Angka saja', 'Huruf besar']]],
    make: ({ size, chars }) => { const n = int(size, 1), set = { 'Angka saja': '0123456789', 'Huruf besar': 'ABCDEFGHIJKLMNOPQRSTUVWXYZ' }[chars]; return { code: `randomString(${n}${set ? `, ${q(set)}` : ''})`, sample: random.randomString(Math.min(n, 60), set), param: { type: 'randomText', length: n, chars: { 'Angka saja': 'digits', 'Huruf besar': 'upper' }[chars] } }; } },
  { id: 'uuid', label: 'UUID', hint: 'Untuk id request atau idempotency key.', fields: [], make: () => ({ code: 'uuid()', sample: random.uuid(), param: { type: 'uuid' } }) },
  { id: 'vu', label: 'Nomor VU', hint: 'Mulai dari 1.', fields: [], make: () => ({ code: '__VU', sample: 1, param: { type: 'vuser' } }) },
  { id: 'iter', label: 'Nomor iterasi', hint: 'Mulai dari 1, dihitung sendiri oleh tiap VU.', fields: [], make: () => ({ code: '__ITER + 1', sample: 1, param: { type: 'iteration' } }) },
];

const AUTO = [...Object.keys(GROUPS[1][1]), ...Object.keys(GROUPS[2][1]), 'basicAuth'];
/* Fungsi nilai yang baru dipakai di `after` tapi belum diimpor → kode dengan import-nya. */
export function importUsed(before, after) {
  const names = AUTO.filter((n) => {
    const used = (src) => (src.match(new RegExp(`(?<![\\w$.])${n}\\(`, 'g')) || []).length;
    return used(after) > used(before) && !new RegExp(`\\b(?:function|const|let|var)\\s+${n}\\b|^import\\s*\\{[^}]*\\b${n}\\b`, 'm').test(after);
  });
  return names.length ? ensureImport(after, names) : after;
}
