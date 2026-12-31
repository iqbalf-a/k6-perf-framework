import { group } from 'k6';
import { Counter, Trend } from 'k6/metrics';
import { trx_duration } from '../core/metrics.js';
import { getSession } from '../core/session.js';
import { trxState } from './_trxState.js';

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
    trxState.onFail = () => { throw new TransactionAbortError(name); };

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

    if (!error) {
        trx_count_pass.add(1, tags);
        trx_duration_pass.add(duration, tags);
        return;
    }

    trx_count_fail.add(1, tags);
    trx_duration_fail.add(duration, tags);
    throw (error instanceof TransactionAbortError) ? Object.assign(new IterationAbortError(name), { logged: true }) : error;
}
