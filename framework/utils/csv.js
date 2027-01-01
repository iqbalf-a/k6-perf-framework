// CSV parser: pure functions. Supports:
//   - quoted values ("a,b" and "" as an escape), including line breaks inside quotes
//   - UTF-8 BOM ("Save as CSV UTF-8" files from Excel)
//   - ; as the delimiter (Excel with some regional settings) or tab (some VuGen .dat files),
//     detected from the header row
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

// Text → { delim, rows: string[][] } including the header row. Also used by the CSV data
// editor in the dashboard, so what it shows is what k6 reads.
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
        row.push(wasQuoted ? field : field.trim()); // spaces inside quotes are kept
        field = ''; wasQuoted = false;
    };
    const endRow = () => {
        endField();
        if (row.length > 1 || row[0] !== '') rows.push(row); // skip empty lines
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
        else if (wasQuoted) continue; // characters after the closing quote are ignored
        else field += c;
    }
    endRow();
    return rows;
}
