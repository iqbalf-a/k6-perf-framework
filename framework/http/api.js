import http from 'k6/http';
import { prepareRequest, debugRequest, handleResponse } from './request.js';
import { batchState } from './_batchState.js';
import { withNextHeaders } from './headers.js';
import { trxState } from './_trxState.js';

export function api(options) {
    const request = withNextHeaders(options);
    // Called inside a batch() callback: only enqueue, do not execute
    if (batchState.active) {
        batchState.queue.push(request);
        return null;
    }

    const p = prepareRequest(request);
    debugRequest(p);

    const res = http.request(p.method, p.url, p.body, p.params);
    const isSuccess = handleResponse(p, res);

    // Called last, after check, log, and extract are done.
    // Throws an error to stop the transaction (and the iteration).
    if (!isSuccess && trxState.onFail) trxState.onFail();

    return res;
}
