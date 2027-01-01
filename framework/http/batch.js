import http from 'k6/http';
import { prepareRequest, debugRequest, handleResponse } from './request.js';
import { batchState } from './_batchState.js';
import { trxState } from './_trxState.js';

// batch(fn): the transaction name follows the running transaction().
// The old form batch(tx, fn) is still supported.
export function batch(...params) {
    const fn = params.pop();
    const transaction = params[0];

    // Turn on batch mode: api() calls inside fn() are queued, not executed.
    // finally: if fn() throws, batch mode MUST still be turned off, otherwise every
    // later api() silently never gets sent.
    batchState.active = true;
    batchState.queue  = [];
    let requests;
    try {
        fn();
    } finally {
        requests = batchState.queue;
        batchState.active = false;
        batchState.queue  = [];
    }

    if (!requests.length) return [];

    const prepared = requests.map(r => prepareRequest(r, transaction));
    prepared.forEach(debugRequest);

    // Send all requests at once through http.batch()
    const responses = http.batch(prepared.map(({ method, url, body, params }) => ({ method, url, body, params })));

    // Process all responses first, then fail the transaction if any of them failed.
    let failed = 0;
    responses.forEach((res, i) => { if (!handleResponse(prepared[i], res, { batch: true })) failed++; });
    if (failed > 0 && trxState.onFail) trxState.onFail();

    return responses;
}
