// ─────────────────────────────────────────────────────────────────────────────
// TEMPLATE: new BP script. Copy this folder and rename BPxxx_Name
// ─────────────────────────────────────────────────────────────────────────────
import { sleep } from 'k6';
// The whole framework API is available from one barrel. Add what you use:
//   addHeader, addAutoHeader, deleteAutoHeader, clearAutoHeaders, batch, basicAuth,
//   IterationAbortError, think, uuid, randomInt, randomItem, today, daysAgo, ...
import {
    runScript, transaction, api,
} from '../../../../framework/index.js';
import { parameter } from '../parameter.config.js';
// parameter.CHANNEL is optional: uncomment CHANNEL in parameter.config.js and pass parameter to runScript
// if not set, the default Grafana group tag is '::default'
// import { Login, Logout } from '../TransactionGeneral/index.js';

// ── CSV data (OPTIONAL): only when the flow needs different data per VU ───────
// CSV needed: uncomment the 2 lines below + `dataset` in runScript().
// A new row every iteration: add dataRule: { next: 'unique', update: 'iteration' } to runScript().
// Not needed: leave it, and delete BPxxx_data.csv from this BP folder.
// import { loadCSV } from '../../../../framework/index.js';
// const dataset = loadCSV(import.meta.resolve('./BPxxx_data.csv'));

export function BPxxx_Name() {
    runScript({ /* dataset, */ name: 'BPxxx', parameter,
    // ── params (OPTIONAL): values that change, read with data.name. Works without a CSV too.
    // params: {
    //     date   : { type: 'time', format: 'YYYY-MM-DD' },
    //     refNo  : { type: 'time', format: 'uniqHHMMSS' },   // uniq070957
    //     amount : { type: 'number', min: 1, max: 10 },
    // },
    // ── init (OPTIONAL): once per VU before the first iteration, equivalent to vuser_init.
    // Suited to a login: its session, auto headers, and cookies apply to every iteration.
    // Remove it if the login is part of the flow measured in every iteration.
    // init: (data, session) => {
    //     Login('BPxxx_00_Login', data);
    //     addAutoHeader('Authorization', `Bearer ${session.accessToken}`);
    // },
    fn: (data, session) => {
        // data    : CSV row of this VU (data.userName, etc.); only when dataset is used
        // session : extracted values are stored here (session.token, etc.); optional

        // ── Global headers: apply to ALL requests after this line ────────────────
        // (samples using data.xxx in this file need a dataset)
        // addAutoHeader('Authorization', `Basic ${basicAuth(data.userName, data.password)}`);
        // addAutoHeader('X-Company-Id', data.companyId);
        // For the NEXT request only:
        // addHeader('X-Idempotency-Key', uuid());

        // ── Common transactions (uncomment to use) ────────────────────────────────
        // Login('BPxxx_01_Login', data);   // needs a dataset
        // sleep(1);

        // ── Single API (JSON body) ────────────────────────────────────────────────
        // a url starting with '/' → uses parameter.BASE_URL automatically
        // an object body → sent as JSON automatically
        // transaction('BPxxx_01_TransactionName', () => {
        //     api({
        //         name       : '01_01_endpoint-name',
        //         url        : '/path/to/endpoint',
        //         method     : 'POST',
        //         body       : { key: 'value' },
        //         headers    : { 'X-Channel': 'web' },
        //         expectedStatus: [200, 201],   // optional; by default only 200 = success
        //         // optional: the response content must be right too (text, /regex/, or function)
        //         expectBody : (json) => json.status === '00',
        //     });
        // });
        // sleep(1);

        // ── Single API (form-urlencoded) ──────────────────────────────────────────
        // transaction('BPxxx_02_TransactionName', () => {
        //     api({
        //         name       : '02_01_endpoint-name',
        //         url        : '/path/to/endpoint',
        //         method     : 'POST',
        //         body       : `grant_type=password&username=${data.userName}&password=${data.password}`,
        //         headers    : { 'Content-Type': 'application/x-www-form-urlencoded' },
        //     });
        // });
        // sleep(1);

        // ── Extract a single value from the response ──────────────────────────────
        // transaction('BPxxx_03_TransactionName', () => {
        //     api({
        //         name       : '03_01_endpoint-name',
        //         url        : '/path/to/endpoint',
        //         method     : 'POST',
        //         body       : { key: 'value' },
        //         extract    : [
        //             { name: 'accessToken', type: 'jsonpath', path: '$.data.accessToken' },
        //             { name: 'sessionId',   type: 'header',   header: 'X-Session-Id'     },
        //             { name: 'csrfToken',   type: 'regex',    pattern: '"csrf":"(.*?)"'  },
        //             // notFound (optional): what to do when the path is not found, equivalent to NOTFOUND in VuGen:
        //             //   'warning' (default): console.warn, continue
        //             //   'error'            : console.error, continue
        //             //   'ignore'           : silent, for loops/pagination that may legitimately be empty
        //             { name: 'nextToken', type: 'jsonpath', path: '$.data.nextToken', notFound: 'ignore' },
        //         ],
        //     });
        // });
        // addAutoHeader('Authorization', `Bearer ${session.accessToken}`);
        // sleep(1);

        // ── Extract all: equivalent to Select Ordinal: All in VuGen ───────────────
        // transaction('BPxxx_04_ListName', () => {
        //     api({
        //         name       : '04_01_list-endpoint-name',
        //         url        : '/path/to/list',
        //         method     : 'GET',
        //         extract    : [
        //             // single value
        //             { name: 'itemName',  type: 'jsonpath', path: '$.data.name' },
        //
        //             // all ids from an array → all: true for the ordinal format
        //             { name: 'itemId',    type: 'jsonpath', path: '$.data.items[*].id',    all: true },
        //             // → session.itemId_1, session.itemId_2, ..., session.itemId_count
        //
        //             // filter by condition: all ids with status active
        //             { name: 'activeId',  type: 'jsonpath', path: '$.data.items[?(@.status=="active")].id', all: true },
        //
        //             // filter by number: all names with price < 10
        //             { name: 'cheapItem', type: 'jsonpath', path: '$.data.items[?(@.price<10)].name', all: true },
        //
        //             // index: the last item
        //             { name: 'lastItem',  type: 'jsonpath', path: '$.data.items[-1].name' },
        //
        //             // recursive search: find the field 'token' anywhere in the response
        //             { name: 'token',     type: 'jsonpath', path: '$..token' },
        //
        //             // regex, all matches
        //             { name: 'ref',       type: 'regex',    pattern: '"ref":"(.*?)"', all: true },
        //         ],
        //     });
        // });
        // sleep(1);

        // ── Batch: several PARALLEL requests in one transaction ──────────────────
        // api() inside the callback is NOT executed right away: the calls are collected first,
        // then batch() sends them all at once through http.batch() after fn() finishes.
        // transaction('BPxxx_05_BatchName', () => {
        //     batch(() => {
        //         api({ name: '05_01_endpoint-a', url: '/path/a',
        //              extract: [{ name: 'configValue', type: 'jsonpath', path: '$.data.value' }] });
        //         api({ name: '05_02_endpoint-b', url: '/path/b',
        //              method: 'POST', body: { key: 'val' } });
        //     });
        // });
        // sleep(1);

        // Logout('BPxxx_99_Logout');

        sleep(5);
    }});
}
