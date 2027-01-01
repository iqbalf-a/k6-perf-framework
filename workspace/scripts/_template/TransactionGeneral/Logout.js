// ─────────────────────────────────────────────────────────────────────────────
// TEMPLATE: Logout transaction
// Copy and adapt it to the logout mechanism of the target application.
// Example call: Logout('BP001_99_Logout')
// ─────────────────────────────────────────────────────────────────────────────
import { transaction, api } from '../../../../framework/index.js';

export function Logout(tx) {
    const prefix = tx.match(/^BP(\d+_\d+)/)?.[1] ?? tx;
    transaction(tx, () => {
        api({
            name       : `${prefix}_01_/auth/logout`,
            url        : '/auth/logout',
            method     : 'POST',
            body       : {},
        });
    });
}
