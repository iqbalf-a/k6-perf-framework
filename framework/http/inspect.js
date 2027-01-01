// ─────────────────────────────────────────────────────────────────────────────
// Inspect mode — dipakai tombol Uji di dashboard.
// Saat k6 dijalankan dengan -e INSPECT=1, api()/batch() menulis satu baris JSON
// per request via console.log dengan prefix @@REQRES, satu baris @@ITER di awal
// tiap iterasi, dan satu baris @@TRX tiap transaksi selesai. Dashboard mem-parse
// baris ini dari stream log untuk menampilkan detail request/response per API.
// Di run normal (tanpa INSPECT) modul ini tidak melakukan apa-apa.
// ─────────────────────────────────────────────────────────────────────────────

import { getSession } from '../core/session.js';
import { trackChanges } from '../utils/changes.js';

export const inspectActive = __ENV.INSPECT === '1';

const MAX_BODY = 64 * 1024; // potong body besar agar baris log tetap wajar

export function clipBody(raw) {
    if (raw == null) return null;
    const str = typeof raw === 'string' ? raw : String(raw);
    return str.length > MAX_BODY
        ? { body: str.slice(0, MAX_BODY), truncated: true, size: str.length }
        : { body: str, truncated: false, size: str.length };
}

// Awal satu iterasi: isi data (baris CSV & parameter) dan nomor barisnya (null = tanpa CSV).
// live = parameter yang nilainya berganti setiap dibaca, jadi tidak ada satu nilai untuk iterasi ini.
export function emitIteration(data, row, live = []) {
    const values = {};
    for (const key of Object.keys(data)) if (!live.includes(key)) values[key] = data[key];
    write('@@ITER ', { iter: __ITER + 1, row, data: values, ...(live.length && { live }) });
}

// Satu transaksi selesai: { name, ok, duration, init }
export function emitTransaction(entry) {
    write('@@TRX ', { iter: __ITER + 1, ...entry });
}

const last = new Map();   // isi session saat baris terakhir ditulis

// vars / gone = perubahan session sejak request sebelumnya, termasuk hasil extract request ini.
export function emitInspect(entry) {
    write('@@REQRES ', { iter: __ITER + 1, ...entry, ...trackChanges(last, getSession()) });
}

function write(prefix, entry) {
    if (!inspectActive) return;
    try {
        console.log(prefix + JSON.stringify(entry));
    } catch {
        // entry tidak bisa di-serialize — jangan ganggu jalannya test
    }
}
