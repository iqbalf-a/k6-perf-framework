// baseHeaders is per-VU state. addAutoHeader/deleteAutoHeader change it while the test
// runs; buildHeaders reads a snapshot for every request.
// Header names are case-insensitive (per HTTP): 'content-type' overrides 'Content-Type'.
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

// Header for the next request only (web_add_header), then removed automatically.
let nextHeaders = {};

export function addHeader(key, value) {
    setHeader(nextHeaders, key, value);
}

// Called by api(): headers from addHeader are used by this request. `headers` in api() still win.
export function withNextHeaders(request) {
    if (!Object.keys(nextHeaders).length) return request;
    const headers = nextHeaders;
    nextHeaders = {};
    for (const key of Object.keys(request.headers || {})) setHeader(headers, key, request.headers[key]);
    return { ...request, headers };
}

// Header for all following requests (web_add_auto_header).
export function addAutoHeader(key, value) {
    setHeader(baseHeaders, key, value);
}

export function deleteAutoHeader(key) {
    removeHeader(baseHeaders, key);
}

// Back to the initial state: added headers are dropped, default headers that were
// overridden/deleted are restored. Called by runScript() at the end of every iteration.
export function clearAutoHeaders() {
    for (const key of Object.keys(baseHeaders)) delete baseHeaders[key];
    Object.assign(baseHeaders, _defaults);
    nextHeaders = {};
}

// Used by runScript({ init }): store & restore headers set by the login.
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
