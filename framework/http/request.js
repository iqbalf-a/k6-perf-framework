// ─────────────────────────────────────────────────────────────────────────────
// Single path for processing requests, used by both api() AND batch(), so they always
// support the same fields and judge success/failure the same way.
//   prepareRequest() : normalizes the user's fields → arguments for http.request()/http.batch()
//   handleResponse() : metrics, check, extract, error log, inspect
// ─────────────────────────────────────────────────────────────────────────────
import http from 'k6/http';
import exec from 'k6/execution';
import { check } from 'k6';
import { buildHeaders, removeHeader } from './headers.js';
import { api_duration } from '../core/metrics.js';
import { getSession } from '../core/session.js';
import { lokiActive, pushLoki } from '../observability/loki.js';
import { bodyMatches } from '../utils/expectBody.js';
import { redactBody, redactKeys } from '../utils/redact.js';
import { stablePath } from '../utils/stablePath.js';
import { timeoutParam } from '../utils/timeout.js';
import { runExtract } from './extract.js';
import { inspectActive, emitInspect, clipBody } from './inspect.js';
import { runState, trxState } from './_trxState.js';

const DEBUG_ALL     = __ENV.DEBUG === 'true';
const MAX_LOKI_BODY = 16 * 1024;

// Status codes treated as success: only 200 (OPTIONS: 200/204), unless the request sets
// `expectedStatus`. The same set is passed to k6 as responseCallback so the
// expected_response / http_req_failed tags in the dashboard & Grafana agree with the
// framework's check. 3xx is also accepted in the callback because k6 judges every
// redirect hop; the final status is still judged by the check.
const callbacks = {};
function responseCallbackFor(expected) {
    const key = expected.join(',');
    if (!callbacks[key]) callbacks[key] = http.expectedStatuses(...expected, { min: 300, max: 399 });
    return callbacks[key];
}

// '/api/login' → parameter.BASE_URL + '/api/login'
function fullUrl(url) {
    if (!String(url).startsWith('/')) return url;
    if (!runState.baseUrl) exec.test.abort(`url "${url}" is relative, but parameter.BASE_URL is missing. Set BASE_URL in parameter.config.js and pass \`parameter\` to runScript().`);
    return runState.baseUrl.replace(/\/$/, '') + url;
}

const isPlainObject = (v) => v !== null && typeof v === 'object' && !(v instanceof ArrayBuffer) && !ArrayBuffer.isView(v);
// Body contains http.file() → k6 sends it as multipart and sets Content-Type itself.
const hasFile = (body) => isPlainObject(body) && Object.values(body).some(v => isPlainObject(v) && 'filename' in v && 'content_type' in v);

// Object + JSON Content-Type → JSON. Without this k6 sends it as a form (a=1&b=2) while
// the header claims JSON. For forms, k6 does the encoding.
function encodeBody(body, headers) {
    if (!isPlainObject(body) || hasFile(body)) return body;
    const type = Object.keys(headers).find(h => h.toLowerCase() === 'content-type');
    return type && /json/i.test(headers[type]) ? JSON.stringify(body) : body;
}

export function prepareRequest(request, defaultTransaction) {
    const {
        body = null,
        headers = {},
        excludeHeaders = [],   // web_remove_header: drop an auto-injected header for this request
        extract = [],
        debug = false,
        expectBody,
        timeout,               // seconds; overrides parameter.TIMEOUT
    } = request;
    const url = fullUrl(request.url);

    const method = String(request.method || 'GET').toUpperCase();
    const transaction = request.transaction || defaultTransaction || trxState.name || '';
    const expected = request.expectedStatus != null
        ? [].concat(request.expectedStatus)
        : (method === 'OPTIONS' ? [200, 204] : [200]);

    const finalHeaders = buildHeaders(method, headers);
    if (hasFile(body)) removeHeader(finalHeaders, 'Content-Type');
    excludeHeaders.forEach(h => removeHeader(finalHeaders, h));
    if (method === 'OPTIONS') {
        removeHeader(finalHeaders, 'Authorization');
        removeHeader(finalHeaders, 'Content-Type');
    }

    // Query strings and ids in the path are dropped from tags & check names: their values are
    // usually unique per request (id, timestamp) and would blow up the number of time series.
    const cleanUrl = url.split('?')[0];
    const origin = /^https?:\/\/[^/]+/.exec(cleanUrl)?.[0] ?? '';
    const path = stablePath(cleanUrl.slice(origin.length));
    const name = request.name || path;
    const tags = { api: name, transaction };
    if (origin + path !== url) tags.name = origin + path;

    return {
        name, url, cleanUrl, path, method, transaction, expected, expectBody, extract,
        debug  : debug || DEBUG_ALL,
        body   : method === 'OPTIONS' ? null : encodeBody(body, finalHeaders),
        headers: finalHeaders,
        params : { headers: finalHeaders, tags, responseCallback: responseCallbackFor(expected), ...timeoutParam(timeout, runState.timeout) },
    };
}

export function debugRequest(p) {
    if (!p.debug) return;
    console.log(box(`[DEBUG REQUEST] ${p.name}`, [
        `URL     : ${p.url}`,
        `Method  : ${p.method}`,
        `Headers : ${JSON.stringify(p.headers, null, 2)}`,
        `Body    : ${p.body || '(none)'}`,
    ]));
}

// Returns true when the status (and content, if expectBody is set) is as expected.
export function handleResponse(p, res, { batch = false } = {}) {
    const statusOk  = p.expected.includes(res.status);
    const bodyOk    = !statusOk || p.expectBody === undefined || bodyMatches(p.expectBody, res);
    const isSuccess = statusOk && bodyOk;
    if (res.status === 401 && !statusOk) runState.unauthorized = true;
    if (runState.visited) runState.visited.add(p.cleanUrl);
    const duration  = res.timings.duration;

    if (p.debug) {
        console.log(box(`[DEBUG RESPONSE] ${p.name}`, [
            `Status           : ${res.status}`,
            `Duration         : ${duration}ms`,
            `Response Headers : ${JSON.stringify(res.headers, null, 2)}`,
            `Response Body    : ${res.body}`,
        ]));
    }

    api_duration.add(duration, { api: p.name, transaction: p.transaction });

    const label = p.name === p.path ? p.path : `${p.name}_${p.path}`;
    check(res, { [`${label} | status ${res.status}`]: () => statusOk });
    if (statusOk && p.expectBody !== undefined) check(res, { [`${label} | response content matches`]: () => bodyOk });

    if (p.extract.length > 0 && p.method !== 'OPTIONS') {
        runExtract(res, p.extract);
        if (p.debug) {
            const session = getSession();
            p.extract.forEach(e => console.log(box(`[DEBUG EXTRACT] ${p.name}`, [
                `Extract name  : ${e.name}`,
                `Extract type  : ${e.type}`,
                `Extract path  : ${e.path || e.pattern || e.header || (e.left !== undefined ? `${e.left} … ${e.right}` : '-')}`,
                `Extract value : ${JSON.stringify(session[e.name])}`,
            ])));
        }
    }

    if (inspectActive) {
        emitInspect({
            tx: p.transaction, api: p.name, method: p.method, url: p.url, ...(batch && { batch }),
            reqHeaders: p.headers, reqBody: clipBody(p.body),
            status: res.status, ok: isSuccess, bodyOk, duration: Math.round(duration),
            resHeaders: res.headers, resBody: clipBody(res.body), ...(res.error && { error: res.error }),
            init: Boolean(runState.visited), saved: p.extract.map(e => e.name),
        });
    }

    if (!isSuccess) {
        const reason = !bodyOk ? `${res.status}, content does not match expectBody` : res.status === 0 && res.error ? `0 (${res.error})` : res.status;
        console.error(`[API ERROR] ${p.name} | ${p.method} ${p.cleanUrl} → status ${reason} | transaction ${p.transaction || '-'} | VU ${__VU} iter ${__ITER}`);
    }

    // JSON.stringify of a large body is expensive: skip it when Loki is off.
    if (lokiActive && (!isSuccess || DEBUG_ALL)) {
        pushLoki(isSuccess ? 'debug' : 'error', JSON.stringify({
            type: isSuccess ? 'API_DEBUG' : (batch ? 'BATCH_ERROR' : 'API_ERROR'),
            api: p.name, url: p.url, method: p.method,
            status: res.status, duration, transaction: p.transaction,
            vu: __VU, iter: __ITER,
            request : { headers: redactKeys(p.headers), body: redactBody(p.body, MAX_LOKI_BODY) },
            response: { headers: redactKeys(res.headers), body: redactBody(res.body, MAX_LOKI_BODY), error: res.error },
        }));
    }

    return isSuccess;
}

function box(title, lines) {
    const bar = '═'.repeat(46);
    return `\n╔${bar}\n║ ${title}\n╠${bar}\n${lines.map(l => `║ ${l}`).join('\n')}\n╚${bar}`;
}
