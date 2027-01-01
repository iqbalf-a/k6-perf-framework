import exec from 'k6/execution';
import { sleep } from 'k6';
import { Counter } from 'k6/metrics';
import { allocateVus, firstTurn, isGroup, LOAD_DEFAULTS, MAX_GROUPS, mergeThresholds, pacingOf, schedulePoints, toRate, trxThresholds, vuGroups } from './loadModel.js';
import { seatNumber, setGroups, settle, takeSeat, whenReseated } from './vuContext.js';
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
// loadtest/stress: every VU runs only 1 BP, according to its seat (see vuContext.js). With `weight`
//                  instead of `users`, the VUs are one group and take the next BP every iteration.
//   thinkTime (seconds) = pause after a BP finishes, applies in ALL modes.
//   pacing    (seconds) = from the start of one iteration to the start of the next, loadtest/stress
//                         only. Equivalent to Pacing in LoadRunner: a faster response no longer
//                         means more iterations, so the load stays the same between tests.
//   rate      ('300/m')   = target for all VUs of the BP together, loadtest/stress only, instead of
//                         pacing. The VUs take turns, so the iterations are spread evenly.
export function dispatchVu(bpList, mode) {
    if (mode === 'testhit' || mode === 'spike') {
        bpList.forEach(runBp);
        return;
    }
    const start = Date.now(), bp = takeSeat(bpList);
    if (!bp) return;
    const byRate = toRate(bp.rate) > 0;
    if (byRate) {
        if (!waitForTurn(bp)) return;
        rate_started.add(1);
    }
    try {
        runBp(bp);
    } finally {
        rest(Math.max(settle(), byRate ? 0 : pacingLeft(bp, start)));
    }
}

const rate_started = new Counter('rate_started');   // iterations of BPs with a target rate
const ends = {};   // k6 scenario name -> its duration in ms

// Sleeps, but not past the end of the schedule: otherwise VUs that only wait for their next
// iteration keep the test open for another 30 seconds. → false when the end came first.
function rest(wait) {
    const left = ends[exec.scenario.name] === undefined ? Infinity : exec.scenario.startTime + ends[exec.scenario.name] + 100 - Date.now();
    const time = Math.min(wait, left);
    if (time > 0) sleep(time / 1000);
    return wait < left;
}

let turn = null;   // when this VU starts its next iteration, in ms
whenReseated(() => { turn = null; });

function waitForTurn(bp) {
    const every = pacingOf(bp, bp.users) * 1000, now = Date.now();
    if (turn === null) turn = firstTurn(every, seatNumber(), now);
    else turn += every;
    // A late VU starts right away and catches up, but never more than one turn: after a slow
    // period the server must not receive everything it missed at once.
    if (turn < now - every) {
        turn = now - every;
        warnOnce(`[${bp.name}] the target rate of ${bp.rate} is not reached: with ${bp.users} VUs, an iteration may take ${(every / 1000).toFixed(1)} s and it takes longer. Add VUs.`);
    }
    return rest(turn - now);
}

function runBp(bp) {
    bp.fn();
    if (bp.thinkTime > 0) sleep(bp.thinkTime);
}

let warned = false;
function warnOnce(text) {
    if (!warned) console.warn(text);
    warned = true;
}

function pacingLeft({ name, pacing }, start) {
    if (!(pacing > 0)) return 0;
    const left = pacing * 1000 - (Date.now() - start);
    if (left < 0) warnOnce(`[${name}] an iteration took longer than the ${pacing} s pacing, so the next one starts right away and the load is lower than planned.`);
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
    if (isGroup(bpList)) return groupSchedule(bpList, load);

    // A percent-based scenario that has not called distributeVus() itself.
    if (bpList.some(bp => bp.percent != null && bp.users == null)) {
        distributeVus(bpList, parseInt(__ENV.VUS) || load.totalVus);
    }

    bpList.forEach((bp) => toRate(bp.rate));   // reports a typo before the test starts

    const totalUsers = bpList.reduce((sum, bp) => sum + (Number(bp.users) || 0), 0);
    if (totalUsers <= 0) {
        throw new Error('Total VUs = 0: set `users` for each BP, or `percent` + `loadConfig.totalVus`, in the scenario file.');
    }
    return bpList.some(bp => bp.schedule) ? ownSchedules(bpList, load) : sharedSchedule(load, totalUsers);
}

// One group of VUs for all BPs: { name, weight, fn }. totalVus is the size of the group.
function groupSchedule(bpList, load) {
    const mixed = bpList.find(bp => ['users', 'percent', 'rate', 'schedule'].some(key => bp[key] != null));
    if (mixed) throw new Error(`[${mixed.name}] a BP with \`weight\` shares its VUs with the other BPs, so it cannot have users, percent, rate, or schedule.`);
    if (!bpList.some(bp => bp.weight > 0)) throw new Error('Every BP has weight 0: set at least one to 1 or more.');
    const total = parseInt(__ENV.VUS) || Math.floor(Number(load.totalVus) || 0);
    if (total <= 0) throw new Error('Total VUs = 0: set `loadConfig.totalVus` in the scenario file.');
    return sharedSchedule(load, total);
}

// All BPs follow one schedule: start rampStep VUs at once → hold for rampInterval minutes →
// repeat → hold for holdDuration minutes → stop the same way, when rampDownStep is set.
function sharedSchedule(load, totalUsers) {
    const points = schedulePoints(load, totalUsers), stages = [];
    ends.combined = points[points.length - 1].t * 60000;
    if (!(load.rampStep > 0) && !(load.rampDownStep > 0)) {
        return { combined: { executor: 'constant-vus', vus: totalUsers, duration: ms(load.holdDuration) } };
    }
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
            const minutes = Math.max(g.minutes, 1 / 60);   // k6 requires at least 1 second
            scenarios[name] = { executor: 'constant-vus', vus: g.count, startTime: ms(g.start), gracefulStop: '30s', duration: ms(minutes) };
            ends[name] = minutes * 60000;
            groups[name] = { bp: index, first: g.first, count: g.count };
        });
    });
    const count = Object.keys(groups).length;
    if (count > MAX_GROUPS) throw new Error(`The schedules of the BPs need ${count} steps, more than ${MAX_GROUPS}. Start or stop more VUs per step.`);
    setGroups(groups);
    return scenarios;
}
