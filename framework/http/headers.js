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

// Header untuk satu request berikutnya saja (web_add_header), lalu terhapus sendiri.
let nextHeaders = {};

export function addHeader(key, value) {
    setHeader(nextHeaders, key, value);
}

// Dipanggil api(): header dari addHeader dipakai request ini. `headers` di api() tetap menang.
export function withNextHeaders(request) {
    if (!Object.keys(nextHeaders).length) return request;
    const headers = nextHeaders;
    nextHeaders = {};
    for (const key of Object.keys(request.headers || {})) setHeader(headers, key, request.headers[key]);
    return { ...request, headers };
}

// Header untuk semua request sesudahnya (web_add_auto_header).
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
    nextHeaders = {};
}

// Dipakai runScript({ init }): simpan & pulihkan header hasil login.
export const snapshotHeaders = () => ({ ...baseHeaders });
export function restoreHeaders(saved) {
    for (const key of Object.keys(baseHeaders)) delete baseHeaders[key];
    Object.assign(baseHeaders, saved);
    nextHeaders = {};
}

export function buildHeaders(method = 'GET', customHeaders = {}) {
    const headers = { ...baseHeaders };
    if (method !== 'GET' && method !== 'HEAD' && findKey(headers, 'Content-Type') === undefined) {
        headers['Content-Type'] = 'application/json';
    }
    for (const key of Object.keys(customHeaders)) setHeader(headers, key, customHeaders[key]);
    return headers;
}
