// baseHeaders adalah state per-VU. addAutoHeader/deleteAutoHeader memanipulasinya
// selama test berjalan; buildHeaders membaca snapshot-nya tiap request.
// Nama header tidak case-sensitive (sesuai HTTP): 'content-type' menimpa 'Content-Type'.
const _defaults = {
    'Accept':          'application/json, text/plain, */*',
    'Accept-Encoding': 'gzip, deflate, br',
    'Accept-Language': 'en-US,en;q=0.9',
    'User-Agent':      'Mozilla/5.0 (Windows NT 10.0; Win64; x64)',
};

const baseHeaders = { ..._defaults };

function findKey(headers, key) {
    const lower = key.toLowerCase();
    return Object.keys(headers).find(k => k.toLowerCase() === lower);
}

export function removeHeader(headers, key) {
    const found = findKey(headers, key);
    if (found !== undefined) delete headers[found];
}

function setHeader(headers, key, value) {
    if (!(key in headers)) removeHeader(headers, key);
    headers[key] = value;
}

export function addAutoHeader(key, value) {
    setHeader(baseHeaders, key, value);
}

export function deleteAutoHeader(key) {
    removeHeader(baseHeaders, key);
}

// Kembalikan ke state awal: header tambahan dibuang, header default yang sempat
// ditimpa/dihapus dipulihkan. Dipanggil runScript() di akhir tiap iterasi.
export function clearAutoHeaders() {
    for (const key of Object.keys(baseHeaders)) delete baseHeaders[key];
    Object.assign(baseHeaders, _defaults);
}

// Dipakai runScript({ init }): simpan & pulihkan header hasil login.
export const snapshotHeaders = () => ({ ...baseHeaders });
export function restoreHeaders(saved) {
    for (const key of Object.keys(baseHeaders)) delete baseHeaders[key];
    Object.assign(baseHeaders, saved);
}

export function buildHeaders(method = 'GET', customHeaders = {}) {
    const headers = { ...baseHeaders };
    if (method !== 'GET' && method !== 'HEAD' && findKey(headers, 'Content-Type') === undefined) {
        headers['Content-Type'] = 'application/json';
    }
    for (const key of Object.keys(customHeaders)) setHeader(headers, key, customHeaders[key]);
    return headers;
}
