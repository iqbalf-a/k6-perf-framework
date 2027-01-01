// ─────────────────────────────────────────────────────────────────────────────
// TEMPLATE: parameter configuration of a new project
// Copy this file to the new project folder (workspace/scripts/ProjectName/parameter.config.js)
// and adjust the values as needed.
// ─────────────────────────────────────────────────────────────────────────────

export const parameter = {
    // ── Server ─────────────────────────────────────────────────────────────────
    BASE_URL     : 'https://10.x.x.x',
    BASE_URL_SUB : 'https://10.x.x.x:443',

    // ── Grafana channel/group (optional) ───────────────────────────────────────
    // Used as the group label in Grafana (group tag: ::ProjectName).
    // Uncomment and set the value, then pass parameter to runScript.
    // CHANNEL : 'ProjectName',

    // ── Business parameters (samples, adjust as needed) ────────────────────────
    SRC_ACCOUNT : '',
    COMPANY_ID  : '',
    // BRANCH_CODE : '',
    // CURRENCY    : 'IDR',
};
