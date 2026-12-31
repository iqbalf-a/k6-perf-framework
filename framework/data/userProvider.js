import exec from 'k6/execution';
import { getVuUserIndex } from '../core/vuContext.js';

// `data` untuk BP tanpa CSV. Membaca kolom apa pun menghentikan test dengan pesan
// jelas — tanpa ini request terkirim berisi "undefined" dan hasilnya menyesatkan.
export function noData(bp) {
    return new Proxy({}, {
        get(target, key) {
            // toJSON & symbol dibaca JSON.stringify / console.log, bukan oleh script
            if (typeof key === 'symbol' || key === 'toJSON' || key in target) return target[key];
            exec.test.abort(`[${bp}] script membaca data.${key}, tapi runScript() dipanggil tanpa dataset. Tambahkan dataset: loadCSV(...), atau hapus pemakaian data.${key}.`);
        },
    });
}

export function getData(dataset, bp) {
    if (!dataset || dataset.length === 0) {
        exec.test.abort(`[${bp}] dataset kosong / belum load. Bila BP ini tidak butuh CSV, hapus dataset dari runScript().`);
    }

    const index = getVuUserIndex(dataset.length);
    const data  = dataset[index];

    if (!data) throw new Error(`[${bp}] data tidak ditemukan! VU=${__VU} idx=${index} total=${dataset.length}`);

    return data;
}
