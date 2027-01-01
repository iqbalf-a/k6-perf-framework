import exec from 'k6/execution';
import { getSeat, getVuUserIndex, TEST_ROW } from '../core/vuContext.js';
import { watchColumns } from '../utils/watchColumns.js';
import { isDefaultRule, pickRow, toRule } from './dataRule.js';

// `data` untuk BP tanpa CSV. Membaca kolom apa pun menghentikan test dengan pesan
// jelas — tanpa ini request terkirim berisi "undefined" dan hasilnya menyesatkan.
export function noData(bp) {
    return watchColumns({}, (col) => {
        exec.test.abort(`[${bp}] script membaca data.${col}, tapi runScript() dipanggil tanpa dataset. Tambahkan dataset: loadCSV(...), atau hapus pemakaian data.${col}.`);
    });
}

const warned = {};   // per VU: 1 peringatan per BP + kolom, bukan tiap iterasi

export const getData = (dataset, bp) => takeRow(dataset, bp).data;

// Baris untuk iterasi ini → { data, row } (row mulai 1), atau null bila jatah baris
// VU ini sudah habis. rule = runScript({ dataRule }), lihat dataRule.js.
export function takeRow(dataset, bp, rule) {
    if (!dataset || dataset.length === 0) {
        exec.test.abort(`[${bp}] dataset kosong / belum load. Bila BP ini tidak butuh CSV, hapus dataset dari runScript().`);
    }

    const index = nextIndex(dataset.length, bp, rule);
    if (index === null) return null;
    const data  = dataset[index];

    if (!data) throw new Error(`[${bp}] data tidak ditemukan! VU=${__VU} idx=${index} total=${dataset.length}`);

    // Hanya peringatan: kolom opsional (data.x || '') tetap boleh.
    return { row: index + 1, data: watchColumns(data, (col) => {
        const id = `${bp}|${col}`;
        if (warned[id]) return;
        warned[id] = true;
        console.warn(`[${bp}] kolom "${col}" tidak ada di CSV — data.${col} bernilai undefined. Kolom yang ada: ${Object.keys(data).join(', ')}`);
    }) };
}

const used = {};   // per VU: { rule, turn, kept, done } tiap BP

function nextIndex(rows, bp, given) {
    const mine = used[bp] ??= { rule: readRule(bp, given), turn: 0, kept: null, done: false };
    const { rule } = mine;
    if (isDefaultRule(rule)) return getVuUserIndex(rows);
    if (rule.update === 'once' && mine.kept !== null) return mine.kept;
    if (TEST_ROW > rows) return getVuUserIndex(rows);   // menghentikan uji dengan pesan yang jelas

    const seat = getSeat();
    const index = pickRow(rule, { rows, ...seat, turn: mine.turn++, skip: Math.max(0, TEST_ROW - 1) });
    if (index === 'short') {
        exec.test.abort(`[${bp}] jumlah VU (${seat.vus}) melebihi jumlah data di CSV (${rows}). Tambah data di CSV, kurangi VU, atau ganti dataRule.end ke 'cycle'.`);
    }
    if (index === 'done') {
        if (!mine.done) console.error(`[${bp}] data CSV habis: VU berhenti setelah memakai seluruh jatah barisnya. Tambah data di CSV, atau ganti dataRule.end ke 'cycle'.`);
        mine.done = true;
        return null;
    }
    mine.kept = index;
    return index;
}

function readRule(bp, rule) {
    try { return toRule(rule); } catch (e) { return exec.test.abort(`[${bp}] ${e.message}`); }
}
