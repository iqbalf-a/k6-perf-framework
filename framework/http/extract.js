import { getSession } from '../core/session.js';
import { jsonpath }   from '../utils/jsonpath.js';
import { between }    from '../utils/boundary.js';

const NON_AUTH_TOKEN = /csrf|xsrf|refresh|next|page|cursor|continuation/;

function saveToSession(name, value) {
    if (value === null || value === undefined) return;
    const session = getSession();
    session[name] = value;
    // Alias praktis: accessToken, authToken, dll juga tersedia sebagai session.token.
    // Token non-auth (csrf, refresh, pagination) tidak boleh menimpanya.
    const lower = name.toLowerCase();
    if (lower.includes('token') && !NON_AUTH_TOKEN.test(lower)) {
        session.token = value;
    }
}

function saveAllToSession(name, values) {
    const session = getSession();
    for (let i = values.length + 1; `${name}_${i}` in session; i++) delete session[`${name}_${i}`];
    session[`${name}_count`] = values.length;
    values.forEach((v, i) => { session[`${name}_${i + 1}`] = v; });
}

// Nilai lama (dari request atau iterasi sebelumnya) tidak boleh terpakai lagi:
// loop `while (session.nextToken)` tidak akan berhenti, atau request berikutnya
// memakai id milik data lain.
function forget(name) {
    const session = getSession();
    if (name in session && session.token === session[name]) delete session.token;
    delete session[name];
    if (`${name}_count` in session) saveAllToSession(name, []);
}

// notFound: 'warning' (default) — console.warn, lanjut (setara NOTFOUND=WARNING di VuGen)
//           'error'             — console.error, lanjut
//           'ignore'            — silent, cocok untuk loop/pagination yang memang boleh kosong
function handleNotFound(name, path, notFound) {
    forget(name);
    if (notFound === 'ignore') return;
    const msg = `[extract] NOTFOUND "${path}" → session.${name} tidak diset`;
    if (notFound === 'error') console.error(msg);
    else                      console.warn(msg);
}

export function extractHeader(res, header, name, notFound = 'warning') {
    // Nama header tidak case-sensitive; k6 menormalkannya jadi 'X-Session-Id'.
    const lower = String(header).toLowerCase();
    const key   = Object.keys(res.headers || {}).find(k => k.toLowerCase() === lower);
    const value = key === undefined ? undefined : res.headers[key];
    if (value === null || value === undefined) {
        handleNotFound(name, header, notFound);
        return null;
    }
    saveToSession(name, value);
    return value;
}

// all: false (default) → session[name] = nilai (single atau array apa adanya)
// all: true            → session[name_1..n] + session[name_count]  (ordinal, setara Select Ordinal: All VuGen)
export function extractJsonpath(res, path, name, all = false, notFound = 'warning') {
    let body;
    try {
        body = JSON.parse(res.body);
    } catch (e) {
        forget(name);
        console.error(`[extract] Gagal parse JSON untuk path "${path}": ${e.message}`);
        return null;
    }
    return extractFromJson(body, path, name, all, notFound);
}

function extractFromJson(body, path, name, all = false, notFound = 'warning') {
    const result = jsonpath(body, path);

    if (result === null || result === undefined) {
        handleNotFound(name, path, notFound);
        return null;
    }

    if (all) {
        const values = Array.isArray(result) ? result : [result];
        saveAllToSession(name, values);
        saveToSession(name, values);
        return values;
    }
    saveToSession(name, result);
    return result;
}

// all: false → capture group pertama, match pertama saja
// all: true  → semua match (ordinal: name_1..n, name_count)
export function extractRegex(res, pattern, name, all = false, notFound = 'warning') {
    if (!all) {
        const value = res.body?.match(pattern)?.[1];
        if (value === null || value === undefined) {
            handleNotFound(name, pattern, notFound);
            return null;
        }
        saveToSession(name, value);
        return value;
    }
    const regex   = new RegExp(pattern, 'g');
    const matches = [...(res.body?.matchAll(regex) ?? [])].map(m => m[1]);
    if (matches.length === 0) {
        handleNotFound(name, pattern, notFound);
        return null;
    }
    saveAllToSession(name, matches);
    saveToSession(name, matches);
    return matches;
}

// Nilai di antara teks `left` dan `right` (setara LB/RB di web_reg_save_param).
export function extractBoundary(res, left, right, name, all = false, notFound = 'warning') {
    const matches = left || right ? between(res.body, left, right) : [];
    if (matches.length === 0) {
        handleNotFound(name, `${left ?? ''} … ${right ?? ''}`, notFound);
        return null;
    }
    if (all) saveAllToSession(name, matches);
    const value = all ? matches : matches[0];
    saveToSession(name, value);
    return value;
}

// Jalankan semua extract milik satu response. Body JSON di-parse SEKALI walau ada
// banyak extract jsonpath — response besar × banyak extract terasa di CPU load generator.
export function runExtract(res, extracts) {
    let body, parsed = false, parseError = null;
    extracts.forEach(e => {
        switch (e.type) {
            case 'jsonpath':
                if (!parsed) {
                    parsed = true;
                    try { body = JSON.parse(res.body); }
                    catch (err) { parseError = err; }
                }
                if (parseError) {
                    forget(e.name);
                    if (e.notFound !== 'ignore') {
                        console.error(`[extract] Response bukan JSON valid — session.${e.name} tidak diset (path "${e.path}"): ${parseError.message}`);
                    }
                } else {
                    extractFromJson(body, e.path, e.name, e.all, e.notFound);
                }
                break;
            case 'header': extractHeader(res, e.header, e.name, e.notFound); break;
            case 'regex':  extractRegex(res, e.pattern, e.name, e.all, e.notFound); break;
            case 'boundary': extractBoundary(res, e.left, e.right, e.name, e.all, e.notFound); break;
            default: console.warn(`[extract] type "${e.type}" tidak dikenal untuk "${e.name}" — pakai jsonpath, header, regex, atau boundary.`);
        }
    });
}
