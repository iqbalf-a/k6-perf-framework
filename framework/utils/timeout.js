// Batas tunggu satu request. Angka = detik (30, '30'); teks durasi k6 ('500ms', '1m')
// dipakai apa adanya. undefined = bawaan k6, 60 detik. Fungsi murni.
export function toTimeout(value) {
    if (value === undefined || value === null || value === '') return undefined;
    const seconds = Number(value);
    if (Number.isFinite(seconds) && seconds > 0) return `${seconds}s`;
    if (/^(\d+(\.\d+)?(ms|s|m|h))+$/.test(String(value))) return String(value);
    throw new Error(`timeout "${value}" tidak valid. Isi angka dalam detik, mis. 30.`);
}

// Potongan params k6 untuk satu request: miliknya sendiri, lalu bawaan channel. Kosong
// bila tidak ada, karena k6 menolak { timeout: undefined }.
export function timeoutParam(value, fallback) {
    const timeout = toTimeout(value) ?? fallback;
    return timeout === undefined ? {} : { timeout };
}
