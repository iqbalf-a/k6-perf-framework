// Parser CSV — fungsi murni. Mendukung:
//   - nilai ber-quote ("a,b" dan "" sebagai escape), termasuk baris baru di dalam quote
//   - BOM UTF-8 (file hasil "Save as CSV UTF-8" dari Excel)
//   - delimiter ; (Excel dengan regional Indonesia) atau tab (sebagian file .dat VuGen)
//     — dideteksi dari baris header
export function parseCSV(text) {
    const { rows } = splitCSV(text);
    if (rows.length < 2) return [];

    const headers = rows[0];
    return rows.slice(1).map(values => {
        const obj = {};
        headers.forEach((h, i) => { obj[h] = values[i] ?? ''; });
        return obj;
    });
}

// Teks → { delim, rows: string[][] } termasuk baris header. Dipakai juga oleh editor
// data CSV di dashboard, supaya yang tampil di sana sama dengan yang dibaca k6.
export function splitCSV(text) {
    const src = text.replace(/^\uFEFF/, '');
    const headerLine = src.trimStart().split(/\r?\n/, 1)[0];
    const delim = [',', ';', '\t'].find((d) => headerLine.includes(d)) || ',';
    return { delim, rows: splitRows(src, delim) };
}

function splitRows(src, delim) {
    const rows = [];
    let row = [], field = '', quoted = false, wasQuoted = false;

    const endField = () => {
        row.push(wasQuoted ? field : field.trim()); // spasi di dalam quote dipertahankan
        field = ''; wasQuoted = false;
    };
    const endRow = () => {
        endField();
        if (row.length > 1 || row[0] !== '') rows.push(row); // lewati baris kosong
        row = [];
    };

    for (let i = 0; i < src.length; i++) {
        const c = src[i];
        if (quoted) {
            if (c !== '"') field += c;
            else if (src[i + 1] === '"') { field += '"'; i++; }
            else quoted = false;
        } else if (c === '"' && field.trim() === '') { quoted = true; wasQuoted = true; field = ''; }
        else if (c === delim) endField();
        else if (c === '\n') endRow();
        else if (c === '\r') continue;
        else if (wasQuoted) continue; // karakter setelah quote penutup diabaikan
        else field += c;
    }
    endRow();
    return rows;
}
