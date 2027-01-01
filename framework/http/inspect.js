// ─────────────────────────────────────────────────────────────────────────────
// Inspect mode, used by the Test button in the dashboard.
// When k6 runs with -e INSPECT=1, api()/batch() write one line of JSON per request
// through console.log with the prefix @@REQRES, one @@ITER line at the start of each
// iteration, and one @@TRX line for each finished transaction. The dashboard parses
// these lines from the log stream to show request/response details per API.
// In a normal run (without INSPECT) this module does nothing.
// ─────────────────────────────────────────────────────────────────────────────

import { getSession } from '../core/session.js';
import { trackChanges } from '../utils/changes.js';

export const inspectActive = __ENV.INSPECT === '1';

const MAX_BODY = 64 * 1024; // cut large bodies to keep log lines reasonable

export function clipBody(raw) {
    if (raw == null) return null;
    const str = typeof raw === 'string' ? raw : String(raw);
    return str.length > MAX_BODY
        ? { body: str.slice(0, MAX_BODY), truncated: true, size: str.length }
        : { body: str, truncated: false, size: str.length };
}

// Start of an iteration: data content (CSV row & parameters) and its row number (null = no CSV).
// live = parameters whose value changes on every read, so there is no single value for this iteration.
export function emitIteration(data, row, live = []) {
    const values = {};
    for (const key of Object.keys(data)) if (!live.includes(key)) values[key] = data[key];
    write('@@ITER ', { iter: __ITER + 1, row, data: values, ...(live.length && { live }) });
}

// A finished transaction: { name, ok, duration, init }
export function emitTransaction(entry) {
    write('@@TRX ', { iter: __ITER + 1, ...entry });
}

const last = new Map();   // session content when the last line was written

// vars / gone = session changes since the previous request, including this request's extracts.
export function emitInspect(entry) {
    write('@@REQRES ', { iter: __ITER + 1, ...entry, ...trackChanges(last, getSession()) });
}

function write(prefix, entry) {
    if (!inspectActive) return;
    try {
        console.log(prefix + JSON.stringify(entry));
    } catch {
        // the entry cannot be serialized: do not disturb the test
    }
}
