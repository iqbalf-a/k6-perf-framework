import { group } from 'k6';
import { Counter, Trend } from 'k6/metrics';
import { trx_duration } from '../core/metrics.js';
import { getSession } from '../core/session.js';
import { runState, trxState } from './_trxState.js';
import { emitTransaction, inspectActive } from './inspect.js';

// Uji dari dashboard: API gagal tetap dicatat, tapi langkah sesudahnya tetap dijalankan.
const KEEP_GOING = inspectActive && __ENV.KEEP_GOING === '1';

const trx_count      = new Counter('trx_count');
const trx_count_pass = new Counter('trx_count_pass');
const trx_count_fail = new Counter('trx_count_fail');
const trx_duration_pass = new Trend('trx_duration_pass');
const trx_duration_fail = new Trend('trx_duration_fail');

class TransactionAbortError extends Error {}
// `logged`: penyebabnya sudah dicetak sebagai [API ERROR] — runScript tidak mengulangnya.
export class IterationAbortError extends Error {}

// Satu transaksi = 1 sampel trx_count + trx_duration, SELALU tercatat:
//   pass — fn selesai tanpa error
//   fail — ada API gagal, atau fn melempar error apa pun (termasuk
//          IterationAbortError manual dan error script)
export function transaction(name, fn) {
    const channel = getSession().channel || 'default';
    const prev    = { ...trxState };
    const start   = Date.now();

    trxState.name   = name;
    let failed = false;
    trxState.onFail = () => {
        if (!KEEP_GOING) throw new TransactionAbortError(name);
        failed = true;
    };

    let error = null;
    try {
        group(channel, fn);
    } catch (e) {
        error = e;
    } finally {
        Object.assign(trxState, prev);
    }

    const duration = Date.now() - start;
    const tags = { transaction: name, group: `::${channel}` };

    trx_duration.add(duration, tags);
    trx_count.add(1, tags);
    if (inspectActive) emitTransaction({ name, ok: !error && !failed, duration, init: Boolean(runState.visited) });

    if (!error && !failed) {
        trx_count_pass.add(1, tags);
        trx_duration_pass.add(duration, tags);
        return;
    }

    trx_count_fail.add(1, tags);
    trx_duration_fail.add(duration, tags);
    if (!error) return;
    throw (error instanceof TransactionAbortError) ? Object.assign(new IterationAbortError(name), { logged: true }) : error;
}
