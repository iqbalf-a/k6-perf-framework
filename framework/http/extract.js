import { getSession } from '../core/session.js';
import { jsonpath }   from '../utils/jsonpath.js';
import { between }    from '../utils/boundary.js';

const NON_AUTH_TOKEN = /csrf|xsrf|refresh|next|page|cursor|continuation/;

function saveToSession(name, value) {
    if (value === null || value === undefined) return;
    const session = getSession();
    session[name] = value;
    // Convenience alias: accessToken, authToken, etc. are also available as session.token.
    // Non-auth tokens (csrf, refresh, pagination) must not overwrite it.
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

// An old value (from an earlier request or iteration) must not be reused: a loop
// `while (session.nextToken)` would never stop, or a later request would use an id
// that belongs to other data.
function forget(name) {
    const session = getSession();
    if (name in session && session.token === session[name]) delete session.token;
    delete session[name];
    if (`${name}_count` in session) saveAllToSession(name, []);
}

// notFound: 'warning' (default): console.warn, continue (equivalent to NOTFOUND=WARNING in VuGen)
//           'error'            : console.error, continue
//           'ignore'           : silent, for loops/pagination that may legitimately be empty
function handleNotFound(name, path, notFound) {
    forget(name);
    if (notFound === 'ignore') return;
    const msg = `[extract] NOTFOUND "${path}" → session.${name} was not set`;
    if (notFound === 'error') console.error(msg);
    else                      console.warn(msg);
}

export function extractHeader(res, header, name, notFound = 'warning') {
    // Header names are case-insensitive; k6 normalizes them to 'X-Session-Id'.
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

// all: false (default) → session[name] = value (single or array as is)
// all: true            → session[name_1..n] + session[name_count]  (ordinal, equivalent to Select Ordinal: All in VuGen)
export function extractJsonpath(res, path, name, all = false, notFound = 'warning') {
    let body;
    try {
        body = JSON.parse(res.body);
    } catch (e) {
        forget(name);
        console.error(`[extract] Could not parse JSON for path "${path}": ${e.message}`);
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

// all: false → first capture group, first match only
// all: true  → all matches (ordinal: name_1..n, name_count)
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

// Value between the `left` and `right` texts (equivalent to LB/RB in web_reg_save_param).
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

// Runs every extract of one response. The JSON body is parsed ONCE even with many
// jsonpath extracts: a large response × many extracts is noticeable on the load generator CPU.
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
                        console.error(`[extract] The response is not valid JSON, so session.${e.name} was not set (path "${e.path}"): ${parseError.message}`);
                    }
                } else {
                    extractFromJson(body, e.path, e.name, e.all, e.notFound);
                }
                break;
            case 'header': extractHeader(res, e.header, e.name, e.notFound); break;
            case 'regex':  extractRegex(res, e.pattern, e.name, e.all, e.notFound); break;
            case 'boundary': extractBoundary(res, e.left, e.right, e.name, e.all, e.notFound); break;
            default: console.warn(`[extract] unknown type "${e.type}" for "${e.name}": use jsonpath, header, regex, or boundary.`);
        }
    });
}
