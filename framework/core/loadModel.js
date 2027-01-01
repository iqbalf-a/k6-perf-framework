// ─────────────────────────────────────────────────────────────────────────────
// Load model: PURE functions (no k6 import), so the formulas used by the engine
// during a run and those shown in the dashboard are always identical.
// Used by: framework/core/config.js, dashboard (Load Profile preview), unit tests.
// ─────────────────────────────────────────────────────────────────────────────

// Splits totalVus over the weights (percent) with the largest-remainder method:
// the sum is ALWAYS exactly totalVus. Weights are a ratio and need not total 100%.
export function allocateVus(weights, totalVus) {
    const total = Math.max(0, Math.floor(Number(totalVus) || 0));
    const w     = weights.map(v => Math.max(0, Number(v) || 0));
    const sum   = w.reduce((a, b) => a + b, 0);
    if (sum <= 0) return w.map(() => 0);

    const raw   = w.map(v => v / sum * total);
    const users = raw.map(Math.floor);
    let left    = total - users.reduce((a, b) => a + b, 0);

    // The rounding remainder goes to the largest fraction first. Weight 0 never
    // receives any of it: a BP at 0% must stay at 0 VUs.
    const order = raw
        .map((v, i) => ({ i, frac: v - Math.floor(v) }))
        .filter(o => w[o.i] > 0)
        .sort((a, b) => b.frac - a.frac);
    for (let k = 0; left > 0; k++, left--) users[order[k % order.length].i] += 1;
    return users;
}

// Ramp-up step points: [{ t: minute, vus }], then hold at the peak.
// rampStep <= 0 means all at once (every VU starts together).
export function rampSteps(rampStep, rampInterval, total) {
    if (!(total > 0)) return [];
    if (!(rampStep > 0)) return [{ t: 0, vus: total }];
    const steps = [];
    for (let vus = 0, t = 0; vus < total; t += rampInterval) {
        vus = Math.min(vus + rampStep, total);
        steps.push({ t, vus });
    }
    return steps;
}

// k6 only computes figures per tag when a threshold exists for that tag. These
// always-passing thresholds let the dashboard show each transaction while the test
// runs. names = JSON array of transaction names (env K6PERF_TRX, set by the dashboard).
export const TRX_ALWAYS = { trx_duration: 'p(95)>=0', trx_count: 'count>=0', trx_count_fail: 'count>=0' };
export function trxThresholds(names) {
    if (!names) return {};
    const out = {};
    for (const name of JSON.parse(names)) {
        for (const metric of Object.keys(TRX_ALWAYS)) out[`${metric}{transaction:${name}}`] = [TRX_ALWAYS[metric]];
    }
    return out;
}
