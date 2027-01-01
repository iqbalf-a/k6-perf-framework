import { sleep } from 'k6';
import { allocateVus, rampSteps, trxThresholds } from './loadModel.js';
export { setBpList } from './vuContext.js';

export const MODE = __ENV.MODE || 'testhit';

const SUMMARY_STATS = ['avg', 'min', 'med', 'max', 'p(90)', 'p(95)', 'p(99)'];

// loadConfig = { rampStep (users), rampInterval (minutes), holdDuration (minutes), totalVus (percent mode) }
// totalUsers is computed from bpList
export function createOptions(bpList, mode, loadConfig = {}, thresholds = {}) {
    const allThresholds = { ...trxThresholds(__ENV.K6PERF_TRX), ...thresholds };
    const hasThresholds = Object.keys(allThresholds).length > 0;
    const base = {
        insecureSkipTLSVerify: true,
        summaryTrendStats    : SUMMARY_STATS,
        ...(hasThresholds && { thresholds: allThresholds }),
    };

    switch (mode) {
        case 'loadtest': {
            const { rampStep = 10, rampInterval = 1, holdDuration = 60 } = loadConfig;
            return { ...base, scenarios: generateStages(rampStep, rampInterval, holdDuration, bpList, loadConfig) };
        }
        case 'stress': {
            const { rampStep = 5, rampInterval = 1, holdDuration = 10 } = loadConfig;
            return { ...base, scenarios: generateStages(rampStep, rampInterval, holdDuration, bpList, loadConfig) };
        }
        case 'spike':
            return { ...base, vus: parseInt(__ENV.VUS) || 50, duration: __ENV.DURATION || '1m' };
        case 'testhit': {
            const vus = parseInt(__ENV.VUS) || 1;
            // k6 rejects a run when iterations < vus (iterations are shared among all VUs),
            // so at least 1 iteration per VU.
            return { ...base, vus, iterations: Math.max(parseInt(__ENV.ITERATIONS) || 1, vus) };
        }
        default:
            throw new Error(`Unknown mode "${mode}": use testhit, loadtest, stress, or spike.`);
    }
}

// testhit/spike : every VU runs all BPs in order
// loadtest/stress: every VU runs only 1 BP according to its __VU range
// thinkTime (seconds) = pause after a BP finishes, applies in ALL modes.
export function dispatchVu(bpList, mode) {
    if (mode === 'testhit' || mode === 'spike') {
        bpList.forEach(runBp);
        return;
    }
    let offset = 0;
    for (const bp of bpList) {
        if (__VU <= offset + bp.users) { runBp(bp); return; }
        offset += bp.users;
    }
}

function runBp(bp) {
    bp.fn();
    if (bp.thinkTime > 0) sleep(bp.thinkTime);
}

// ── PERCENTAGE-based VU distribution (JMeter style) ───────────────────────────
// Converts a `percent`-based bpList into absolute `users` whose total = totalVus.
//
//   const bpList = [
//     { name: 'BP001', percent: 60, fn: BP001 },
//     { name: 'BP002', percent: 40, fn: BP002 },
//   ];
//   distributeVus(bpList, parseInt(__ENV.VUS) || 100);
//   // → BP001.users = 60, BP002.users = 40  (with -Vus 100)
//
// Call it BEFORE createOptions(). If bpList already uses absolute `users`
// (without `percent`), this function changes nothing.
//
// The percentages do NOT have to add up to 100: they are treated as a ratio, and the
// number of VUs ALWAYS = totalVus. Examples for 100 VUs:
//   [60, 40]  (100%) → 60, 40      [60, 41]  (101%) → 59, 41
//   [120, 80] (200%) → 60, 40      [70, 20]  (90%)  → 78, 22
export function distributeVus(bpList, totalVus) {
    totalVus = Math.max(0, Math.floor(Number(totalVus) || 0));
    if (!bpList.some(bp => bp.percent != null)) return bpList; // already absolute

    // Limit logging to avoid noise (the init context runs once per VU in k6).
    const once = (typeof __VU === 'undefined') || __VU < 1;

    const totalPct = bpList.reduce((s, bp) => s + (Number(bp.percent) || 0), 0);
    if (once && totalPct <= 0) {
        console.warn('[distributeVus] total percent = 0: every BP gets 0 VUs.');
    } else if (once && Math.abs(totalPct - 100) > 0.01) {
        console.warn(`[distributeVus] total percent = ${totalPct}% (not 100%): split proportionally, the total stays ${totalVus} VUs.`);
    }

    const users = allocateVus(bpList.map(bp => bp.percent), totalVus);
    bpList.forEach((bp, i) => {
        bp.users = users[i];
        if (once && Number(bp.percent) > 0 && bp.users === 0) {
            console.warn(`[distributeVus] ${bp.name || 'BP'} gets 0 VUs (percent ${bp.percent}% of ${totalVus} total is too small).`);
        }
    });

    // Result summary, so the number of VUs per BP is always visible.
    if (once) {
        const summary = bpList.map(bp => `${bp.name || 'BP'}=${bp.users}`).join(', ');
        console.log(`[distributeVus] total ${totalVus} VUs → ${summary}`);
    }
    return bpList;
}

// Step pattern: spawn rampStep VUs at once → hold for rampInterval minutes → repeat
// → once totalUsers is reached, hold for holdDuration minutes
function generateStages(rampStep, rampIntervalMin, holdDurationMin, bpList, loadConfig) {
    // A percent-based scenario that has not called distributeVus() itself.
    if (bpList.some(bp => bp.percent != null && bp.users == null)) {
        distributeVus(bpList, parseInt(__ENV.VUS) || loadConfig.totalVus);
    }

    const totalUsers = bpList.reduce((sum, bp) => sum + (Number(bp.users) || 0), 0);
    if (totalUsers <= 0) {
        throw new Error('Total VUs = 0: set `users` for each BP, or `percent` + `loadConfig.totalVus`, in the scenario file.');
    }

    if (!(rampStep > 0)) {
        return { combined: { executor: 'constant-vus', vus: totalUsers, duration: `${holdDurationMin}m` } };
    }

    const stages = [{ duration: '0s', target: 0 }];
    rampSteps(rampStep, rampIntervalMin, totalUsers).forEach(({ vus }) => {
        stages.push({ duration: '0s', target: vus });
        if (vus < totalUsers) stages.push({ duration: `${rampIntervalMin}m`, target: vus });
    });
    stages.push({ duration: `${holdDurationMin}m`, target: totalUsers });

    return { combined: { executor: 'ramping-vus', stages, startVUs: 0, gracefulRampDown: '30s' } };
}
