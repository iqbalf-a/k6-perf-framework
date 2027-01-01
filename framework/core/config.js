import { sleep } from 'k6';
import { allocateVus, LOAD_DEFAULTS, MAX_GROUPS, mergeThresholds, schedulePoints, trxThresholds, vuGroups } from './loadModel.js';
import { setGroups, settle, takeSeat } from './vuContext.js';
export { setBpList } from './vuContext.js';

export const MODE = __ENV.MODE || 'testhit';

const SUMMARY_STATS = ['avg', 'min', 'med', 'max', 'p(90)', 'p(95)', 'p(99)'];

// loadConfig = { rampStep (users), rampInterval (minutes), holdDuration (minutes),
//                rampDownStep (users, 0 = all at once), rampDownInterval (minutes), totalVus (percent mode) }
// totalUsers is computed from bpList. thresholds = k6 thresholds, usually slaThresholds(sla).
export function createOptions(bpList, mode, loadConfig = {}, thresholds = {}) {
    const allThresholds = mergeThresholds(trxThresholds(__ENV.K6PERF_TRX), thresholds);
    const hasThresholds = Object.keys(allThresholds).length > 0;
    const base = {
        insecureSkipTLSVerify: true,
        summaryTrendStats    : SUMMARY_STATS,
        ...(hasThresholds && { thresholds: allThresholds }),
    };

    switch (mode) {
        case 'loadtest':
        case 'stress':
            return { ...base, scenarios: buildScenarios(bpList, { ...LOAD_DEFAULTS[mode], ...loadConfig }) };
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

// testhit/spike  : every VU runs all BPs in order
// loadtest/stress: every VU runs only 1 BP, according to its seat (see vuContext.js)
//   thinkTime (seconds) = pause after a BP finishes, applies in ALL modes.
//   pacing    (seconds) = from the start of one iteration to the start of the next, loadtest/stress
//                         only. Equivalent to Pacing in LoadRunner: a faster response no longer
//                         means more iterations, so the load stays the same between tests.
export function dispatchVu(bpList, mode) {
    if (mode === 'testhit' || mode === 'spike') {
        bpList.forEach(runBp);
        return;
    }
    const start = Date.now(), bp = takeSeat(bpList);
    if (!bp) return;
    try {
        runBp(bp);
    } finally {
        const wait = Math.max(settle(), pacingLeft(bp, start));
        if (wait > 0) sleep(wait / 1000);
    }
}

function runBp(bp) {
    bp.fn();
    if (bp.thinkTime > 0) sleep(bp.thinkTime);
}

let warned = false;
function pacingLeft({ name, pacing }, start) {
    if (!(pacing > 0)) return 0;
    const left = pacing * 1000 - (Date.now() - start);
    if (left < 0 && !warned) {
        warned = true;
        console.warn(`[${name}] an iteration took longer than the ${pacing} s pacing, so the next one starts right away and the load is lower than planned.`);
    }
    return left;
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

const ms = (minutes) => `${Math.round(minutes * 60000)}ms`;

function buildScenarios(bpList, load) {
    // A percent-based scenario that has not called distributeVus() itself.
    if (bpList.some(bp => bp.percent != null && bp.users == null)) {
        distributeVus(bpList, parseInt(__ENV.VUS) || load.totalVus);
    }

    const totalUsers = bpList.reduce((sum, bp) => sum + (Number(bp.users) || 0), 0);
    if (totalUsers <= 0) {
        throw new Error('Total VUs = 0: set `users` for each BP, or `percent` + `loadConfig.totalVus`, in the scenario file.');
    }
    return bpList.some(bp => bp.schedule) ? ownSchedules(bpList, load) : sharedSchedule(load, totalUsers);
}

// All BPs follow one schedule: start rampStep VUs at once → hold for rampInterval minutes →
// repeat → hold for holdDuration minutes → stop the same way, when rampDownStep is set.
function sharedSchedule(load, totalUsers) {
    if (!(load.rampStep > 0) && !(load.rampDownStep > 0)) {
        return { combined: { executor: 'constant-vus', vus: totalUsers, duration: ms(load.holdDuration) } };
    }
    const points = schedulePoints(load, totalUsers), stages = [];
    points.forEach(({ t, vus }, i) => {
        stages.push({ duration: '0s', target: vus });
        if (i < points.length - 1) stages.push({ duration: ms(points[i + 1].t - t), target: vus });
    });
    if (!(load.rampDownStep > 0)) stages.pop();   // the end of the test stops every VU
    return { combined: { executor: 'ramping-vus', stages, startVUs: 0, gracefulRampDown: '30s' } };
}

// bp.schedule = { startAfter (minutes), ...the same fields as loadConfig }. Fields left out
// come from loadConfig.
function ownSchedules(bpList, load) {
    const scenarios = {}, groups = {};
    bpList.forEach((bp, index) => {
        vuGroups(schedulePoints({ ...load, ...bp.schedule }, Number(bp.users) || 0)).forEach((g, i) => {
            const name = `${String(bp.name).replace(/[^\w-]/g, '_')}_${index + 1}_${i + 1}`;
            scenarios[name] = {
                executor: 'constant-vus', vus: g.count, startTime: ms(g.start), gracefulStop: '30s',
                duration: ms(Math.max(g.minutes, 1 / 60)),   // k6 requires at least 1 second
            };
            groups[name] = { bp: index, first: g.first, count: g.count };
        });
    });
    const count = Object.keys(groups).length;
    if (count > MAX_GROUPS) throw new Error(`The schedules of the BPs need ${count} steps, more than ${MAX_GROUPS}. Start or stop more VUs per step.`);
    setGroups(groups);
    return scenarios;
}
