import exec from 'k6/execution';
import { getSeat, getVuUserIndex, TEST_ROW } from '../core/vuContext.js';
import { watchColumns } from '../utils/watchColumns.js';
import { isDefaultRule, pickRow, toRule } from './dataRule.js';
import { attachParams, ruleOfParam } from './params.js';

const warned = {};   // per VU: 1 peringatan per BP + kolom, bukan tiap iterasi
const memory = {};   // per VU: nilai parameter yang tetap dipakai di iterasi berikutnya, tiap BP

export const getData = (dataset, bp) => takeData({ dataset, name: bp }).data;

// `data` untuk iterasi ini: baris CSV ditambah isi `params`, lihat params.js.
// → { data, row, live }, atau null bila jatah baris VU ini sudah habis.
//   row : nomor baris CSV utama mulai 1, null = tanpa dataset
//   live: nama parameter yang nilainya berganti setiap dibaca
export function takeData(options) {
    const { name: bp, params = {} } = options;
    // Cek key-nya, bukan nilainya: `dataset` yang ditulis tapi undefined adalah
    // kesalahan script, bukan BP tanpa CSV.
    const main = 'dataset' in options ? drawRow(options.dataset, bp, options.dataRule) : null;
    if (main && main.index === null) return null;

    const data = { ...main?.data }, drawn = {};
    let done = false, live;
    // Parameter dari file yang sama dengan aturan yang sama selalu memakai baris yang sama.
    const drawCsv = (def, name) => {
        const rule = ruleOfParam(def), key = `${fileId(def.file)}|${JSON.stringify(toRule(rule))}`;
        const { data: row, index } = drawn[key] ??= drawRow(def.file, bp, rule, key);
        if (index === null) { done = true; return {}; }
        if (!(def.column in row)) exec.test.abort(`[${bp}] parameter ${name}: kolom "${def.column}" tidak ada di CSV. Kolom yang ada: ${Object.keys(row).join(', ')}`);
        return row;
    };
    try {
        live = attachParams(data, params, { vu: __VU, iteration: __ITER + 1, memory: memory[bp] ??= {}, drawCsv });
    } catch (e) { exec.test.abort(`[${bp}] ${e.message}`); }
    if (done) return null;

    return { row: main && main.index + 1, live, data: watchColumns(data, main ? missingColumn(bp, data) : missingParam(bp)) };
}

// Hanya peringatan: kolom opsional (data.x || '') tetap boleh.
const missingColumn = (bp, data) => (col) => {
    const id = `${bp}|${col}`;
    if (warned[id]) return;
    warned[id] = true;
    console.warn(`[${bp}] kolom "${col}" tidak ada di CSV — data.${col} bernilai undefined. Kolom yang ada: ${Object.keys(data).join(', ')}`);
};
// BP tanpa CSV: membaca nama yang tidak ada menghentikan test dengan pesan jelas —
// tanpa ini request terkirim berisi "undefined" dan hasilnya menyesatkan.
const missingParam = (bp) => (col) => {
    exec.test.abort(`[${bp}] script membaca data.${col}, tapi tidak ada parameter bernama ${col} dan runScript() dipanggil tanpa dataset. Tambahkan ${col} di params, pakai dataset: loadCSV(...), atau hapus pemakaian data.${col}.`);
};

const files = new Map();
const fileId = (file) => { if (!files.has(file)) files.set(file, files.size + 1); return files.get(file); };

// Satu baris file → { data, index }; index null = jatah VU ini habis.
// key = kosong untuk dataset utama BP.
function drawRow(dataset, bp, rule, key = '') {
    if (!dataset || dataset.length === 0) {
        exec.test.abort(`[${bp}] dataset kosong / belum load. Bila BP ini tidak butuh CSV, hapus dataset dari runScript().`);
    }
    const index = nextIndex(dataset.length, bp, rule, key);
    if (index === null) return { data: null, index };
    const data = dataset[index];
    if (!data) throw new Error(`[${bp}] data tidak ditemukan! VU=${__VU} idx=${index} total=${dataset.length}`);
    return { data, index };
}

const used = {};   // per VU: { rule, turn, kept, done } tiap BP + file

function nextIndex(rows, bp, given, key) {
    const mine = used[`${bp}|${key}`] ??= { rule: readRule(bp, given), turn: 0, kept: null, done: false };
    const { rule } = mine;
    if (isDefaultRule(rule) && (!key || !TEST_ROW)) return getVuUserIndex(rows);
    if (rule.update === 'once' && mine.kept !== null) return mine.kept;
    if (!key && TEST_ROW > rows) return getVuUserIndex(rows);   // menghentikan uji dengan pesan yang jelas

    const seat = getSeat();
    // Uji dari dashboard mulai di baris pilihan; file tambahan boleh lebih pendek dari itu.
    const index = pickRow(rule, { rows, ...seat, turn: mine.turn++, skip: Math.max(0, TEST_ROW - 1) % (key ? rows : Infinity) });
    if (index === 'short') {
        exec.test.abort(`[${bp}] jumlah VU (${seat.vus}) melebihi jumlah data di CSV (${rows}). Tambah data di CSV, kurangi VU, atau ganti aturan "bila baris habis" (end) ke 'cycle'.`);
    }
    if (index === 'done') {
        if (!mine.done) console.error(`[${bp}] data CSV habis: VU berhenti setelah memakai seluruh jatah barisnya. Tambah data di CSV, atau ganti aturan "bila baris habis" (end) ke 'cycle'.`);
        mine.done = true;
        return null;
    }
    mine.kept = index;
    return index;
}

function readRule(bp, rule) {
    try { return toRule(rule); } catch (e) { return exec.test.abort(`[${bp}] ${e.message}`); }
}
