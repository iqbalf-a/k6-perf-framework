// ─────────────────────────────────────────────────────────────────────────────
// framework/index.js: BARREL
// Single import point for the entire framework API. Simply:
//
//   import { runScript, transaction, api, batch, addAutoHeader, loadCSV }
//     from '<relative>/framework/index.js';
//
// No need to import from individual lib/... files.
// Scenarios also import their config from here (MODE, createOptions, dispatchVu).
// ─────────────────────────────────────────────────────────────────────────────

// ── Core / config & runner ────────────────────────────────────────────────────
export { MODE, createOptions, dispatchVu, distributeVus } from './core/config.js';
export { setBpList, getVuUserIndex }       from './core/vuContext.js';
export { runScript }                       from './core/runScript.js';
export { think }                           from './core/think.js';
export { oneOf }                           from './core/oneOf.js';
export { getSession, clearSession }        from './core/session.js';
export { api_duration, trx_duration }      from './core/metrics.js';

// ── HTTP ──────────────────────────────────────────────────────────────────────
export { api }                             from './http/api.js';
export { batch }                           from './http/batch.js';
export { transaction, slaThresholds, IterationAbortError } from './http/transaction.js';
export {
    addHeader, addAutoHeader, deleteAutoHeader, clearAutoHeaders, buildHeaders,
} from './http/headers.js';
export { extractHeader, extractJsonpath, extractRegex, extractBoundary } from './http/extract.js';

// ── Data ──────────────────────────────────────────────────────────────────────
export { loadCSV }  from './data/csvLoader.js';
export { loadFile } from './data/fileLoader.js';
export { getData }  from './data/userProvider.js';

// ── Auth ──────────────────────────────────────────────────────────────────────
export { basicAuth } from './auth/basicAuth.js';

// ── Utils ─────────────────────────────────────────────────────────────────────
export {
    today, todaySTR, yesterday, yesterdaySTR, monthBefore, yearBefore,
    month, year, daysAgo, daysAhead, customDate,
    startOfYear, endOfYear, startOfMonth, endOfMonth,
} from './utils/dateHelper.js';
export { jsonpath } from './utils/jsonpath.js';
export { randomInt, randomItem, randomString, uniqueNumber, uuid } from './utils/random.js';

// ── Observability ─────────────────────────────────────────────────────────────
export { pushLoki } from './observability/loki.js';
