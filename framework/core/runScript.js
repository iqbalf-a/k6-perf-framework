import { takeData } from '../data/userProvider.js';
import http from 'k6/http';
import { sleep } from 'k6';
import { clearSession, getSession } from './session.js';
import { whenReseated } from './vuContext.js';
import { IterationAbortError } from '../http/transaction.js';
import { runState } from '../http/_trxState.js';
import { clearAutoHeaders, restoreHeaders, snapshotHeaders } from '../http/headers.js';
import { pushLoki } from '../observability/loki.js';
import { toTimeout } from '../utils/timeout.js';
import { inspectActive, emitIteration } from '../http/inspect.js';

// Standard entry point of every BP function, equivalent to "Action" in LoadRunner VuGen.
// Handles: fetching the VU's data, setting session.channel, try/catch of IterationAbortError,
// and clearAutoHeaders in finally, so BP authors only focus on the business flow.
//
// Parameters:
//   dataset   : [optional] result of loadCSV(). No CSV needed? Leave dataset out entirely;
//               the BP's number of VUs is then no longer limited by the number of CSV rows
//   dataRule  : [optional] how CSV rows are selected, equivalent to the Parameter window in VuGen:
//               { next: 'unique' | 'sequential' | 'random', update: 'once' | 'iteration',
//                 end: 'abort' | 'cycle' | 'last' }. See framework/data/dataRule.js.
//               Default: one fixed row per VU
//   params    : [optional] BP parameters, equivalent to the Parameter List in VuGen: time, text,
//               CSV, random number, list, VU number, and more. Read with data.name.
//               e.g. { date: { type: 'time', format: 'YYYY-MM-DD' } }. See
//               framework/data/params.js
//   name      : BP name for error messages (usually the BP function name)
//   parameter : [optional] object from parameter.config.js; parameter.CHANNEL is used
//               as the Grafana group label (tag: ::CHANNEL); default: 'default'
//               parameter.TIMEOUT (seconds) = timeout of each request; default: 60
//               parameter.BASE_URL is used for relative urls: api({ url: '/api/login' })
//   init      : [optional] init(data, session): runs ONCE per VU, before the first iteration
//               (equivalent to vuser_init), usually a login. The resulting session, auto headers,
//               and cookies are restored at the start of every iteration. Repeated when init
//               fails or a 401 response is received (expired token).
//   fn        : business flow per iteration: fn(data, session)
//
// To stop an iteration with a custom message, throw IterationAbortError inside fn:
//   import { IterationAbortError } from '../../../../framework/index.js';
//   throw new IterationAbortError('custom reason');
//   → output: [BPName] iteration aborted, transaction failed: custom reason
export function runScript(options) {
    const { name, parameter, init, fn } = options;
    const taken = takeData(options);
    // This VU's share of rows is used up (end: 'abort'). k6 cannot stop a single VU, so
    // the VU waits without sending requests until the test ends.
    if (!taken) { sleep(1); return; }
    const { data, row, live } = taken;
    const session = getSession();
    session.channel = parameter?.CHANNEL;   // if not set → transaction() uses 'default'

    runState.baseUrl = parameter?.BASE_URL || '';
    runState.timeout = toTimeout(parameter?.TIMEOUT);
    runState.unauthorized = false;
    if (inspectActive && __ITER > 0 && Number(__ENV.ITER_DELAY) > 0) sleep(Number(__ENV.ITER_DELAY));
    if (inspectActive) emitIteration(data, row, live);

    try {
        if (init) startFromInit(name, session, () => init(data, session));
        fn(data, session);
    } catch (e) {
        if (e instanceof IterationAbortError) {
            if (e.logged) return;
            const msg = `[${name}] iteration aborted, transaction failed: ${e.message}`;
            console.error(msg);
            pushLoki('error', msg);
        } else {
            throw e;
        }
    } finally {
        clearAutoHeaders();
        if (runState.unauthorized) delete inits[name];
    }
}

// Init results per BP of this VU: { session, headers, cookies }
const inits = {};
whenReseated(() => { clearSession(); Object.keys(inits).forEach((name) => delete inits[name]); });

function startFromInit(name, session, init) {
    const saved = inits[name];
    Object.keys(session).forEach(k => { if (k !== 'channel') delete session[k]; });
    if (saved) {
        Object.assign(session, saved.session);
        restoreHeaders(saved.headers);
        saved.cookies.forEach(([url, key, value]) => http.cookieJar().set(url, key, value, { path: '/' }));
        return;
    }

    runState.visited = new Set();
    try {
        init();
        inits[name] = { session: { ...session }, headers: snapshotHeaders(), cookies: collectCookies(runState.visited) };
        restoreHeaders(inits[name].headers);   // leftover addHeader values do not carry over to fn, same as the next iteration
    } finally {
        runState.visited = null;
    }
}

// k6 clears cookies on every iteration, so login cookies have to be recorded here.
function collectCookies(urls) {
    const jar = http.cookieJar();
    const found = {};
    urls.forEach(url => {
        const origin = url.match(/^https?:\/\/[^/]+/)[0];
        Object.entries(jar.cookiesForURL(url)).forEach(([key, values]) => { found[`${origin} ${key}`] = [origin, key, values[0]]; });
    });
    return Object.values(found);
}
