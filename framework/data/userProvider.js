import exec from 'k6/execution';
import { getVuUserIndex } from '../core/vuContext.js';
import { watchColumns } from '../utils/watchColumns.js';

// `data` untuk BP tanpa CSV. Membaca kolom apa pun menghentikan test dengan pesan
// jelas — tanpa ini request terkirim berisi "undefined" dan hasilnya menyesatkan.
export function noData(bp) {
    return watchColumns({}, (col) => {
        exec.test.abort(`[${bp}] script membaca data.${col}, tapi runScript() dipanggil tanpa dataset. Tambahkan dataset: loadCSV(...), atau hapus pemakaian data.${col}.`);
    });
}

const warned = {};   // per VU: 1 peringatan per BP + kolom, bukan tiap iterasi

export function getData(dataset, bp) {
    if (!dataset || dataset.length === 0) {
        exec.test.abort(`[${bp}] dataset kosong / belum load. Bila BP ini tidak butuh CSV, hapus dataset dari runScript().`);
    }

    const index = getVuUserIndex(dataset.length);
    const data  = dataset[index];

    if (!data) throw new Error(`[${bp}] data tidak ditemukan! VU=${__VU} idx=${index} total=${dataset.length}`);

    // Hanya peringatan: kolom opsional (data.x || '') tetap boleh.
    return watchColumns(data, (col) => {
        const id = `${bp}|${col}`;
        if (warned[id]) return;
        warned[id] = true;
        console.warn(`[${bp}] kolom "${col}" tidak ada di CSV — data.${col} bernilai undefined. Kolom yang ada: ${Object.keys(data).join(', ')}`);
    });
}
