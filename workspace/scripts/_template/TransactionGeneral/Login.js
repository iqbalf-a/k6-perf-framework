// ─────────────────────────────────────────────────────────────────────────────
// TEMPLATE: Login transaction
// Copy and adapt it to the auth mechanism of the target application.
// Example call: Login('BP001_01_Login', data), with data from a CSV, so the BP needs a dataset
// → api name: '001_01_01_/auth/login'
// ─────────────────────────────────────────────────────────────────────────────
import { transaction, api } from '../../../../framework/index.js';

export function Login(tx, data) {
    const prefix = tx.match(/^BP(\d+_\d+)/)?.[1] ?? tx;
    transaction(tx, () => {
        api({
            name       : `${prefix}_01_/auth/login`,
            url        : '/auth/login',
            method     : 'POST',
            body       : { username: data.userName, password: data.password },
            extract    : [
                { name: 'accessToken', type: 'jsonpath', path: '$.data.accessToken' },
            ],
        });
    });
}
