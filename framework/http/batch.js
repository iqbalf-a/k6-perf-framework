import http from 'k6/http';
import { prepareRequest, debugRequest, handleResponse } from './request.js';
import { batchState } from './_batchState.js';
import { trxState } from './_trxState.js';

// batch(fn) — nama transaksi mengikuti transaction() yang sedang berjalan.
// Bentuk lama batch(tx, fn) tetap didukung.
export function batch(...params) {
    const fn = params.pop();
    const transaction = params[0];

    // Aktifkan batch mode — api() calls di dalam fn() akan di-queue, tidak execute.
    // finally: kalau fn() melempar error, batch mode HARUS tetap dimatikan —
    // kalau tidak, semua api() sesudahnya diam-diam tidak pernah terkirim.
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

    // Kirim semua request serentak via http.batch()
    const responses = http.batch(prepared.map(({ method, url, body, params }) => ({ method, url, body, params })));

    // Semua response diproses dulu, baru transaksi digagalkan bila ada yang gagal.
    let failed = 0;
    responses.forEach((res, i) => { if (!handleResponse(prepared[i], res, { batch: true })) failed++; });
    if (failed > 0 && trxState.onFail) trxState.onFail();

    return responses;
}
