import http from 'k6/http';
import { prepareRequest, debugRequest, handleResponse } from './request.js';
import { batchState } from './_batchState.js';
import { withNextHeaders } from './headers.js';
import { trxState } from './_trxState.js';

export function api(options) {
    const request = withNextHeaders(options);
    // Jika dipanggil di dalam batch() callback — enqueue saja, jangan execute
    if (batchState.active) {
        batchState.queue.push(request);
        return null;
    }

    const p = prepareRequest(request);
    debugRequest(p);

    const res = http.request(p.method, p.url, p.body, p.params);
    const isSuccess = handleResponse(p, res);

    // Dipanggil terakhir — setelah check, log, dan extract selesai.
    // Melempar error untuk menghentikan transaksi (dan iterasi).
    if (!isSuccess && trxState.onFail) trxState.onFail();

    return res;
}
