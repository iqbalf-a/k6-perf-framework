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

// Deals VU numbers out to the BPs so that every ramp-up step already has the final mix
// (equivalent to starting all LoadRunner groups together). Seat s of a BP with c VUs sits at
// (s + 0.5) / c of the way; VU 1 gets the earliest seat. Integers only, so it is always exact.
function rankOf(counts, bp, seat) {
    const c = counts[bp], at = 2 * seat + 1;
    return counts.reduce((n, other, i) => {
        if (i === bp) return n + seat;
        const num = at * other - c, den = 2 * c;   // seats of the other BP before this one
        if (num < 0) return n;
        return n + Math.min(other, Math.ceil(num / den) + (num % den === 0 && i < bp ? 1 : 0));
    }, 0);
}
// Number of seats of that BP among the first `total` VUs.
function dealtTo(counts, bp, total) {
    let lo = 0, hi = counts[bp];
    while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (rankOf(counts, bp, mid) < total) lo = mid + 1; else hi = mid;
    }
    return lo;
}
// The mix while `total` VUs are active. counts = VUs per BP at the peak.
export const dealVus = (counts, total) => counts.map((_, bp) => dealtTo(counts, bp, total));
// VU number (starting at 1) -> { bp: index, seat: order within that BP, starting at 0 }, or null.
export function seatOf(counts, vu) {
    for (let bp = 0; bp < counts.length; bp++) {
        const seat = dealtTo(counts, bp, vu) - 1;
        if (seat >= 0 && rankOf(counts, bp, seat) === vu - 1) return { bp, seat };
    }
    return null;
}

// A scenario of type group: its BPs have a `weight` instead of their own VUs. All VUs are one group,
// and after every iteration a VU takes the next BP, so each BP runs even with fewer VUs than BPs.
export const isGroup = (bpList) => bpList.some((b) => b.weight != null);
// BP of the nth iteration of the whole test (starting at 0). In every round each BP gets as many
// turns as its weight, spread over the round; equal weights simply alternate.
export function turnOf(weights, iteration) {
    const counts = weights.map((w) => Math.max(0, Math.floor(Number(w) || 0))), round = counts.reduce((a, b) => a + b, 0);
    return round > 0 ? seatOf(counts, (iteration % round) + 1).bp : null;
}

// Defaults per mode; loadConfig replaces them.
export const LOAD_DEFAULTS = {
    loadtest: { rampStep: 10, rampInterval: 1, holdDuration: 60 },
    stress  : { rampStep: 5,  rampInterval: 1, holdDuration: 10 },
};
// Most groups of VUs (see vuGroups) in one scenario; more would only slow k6 down.
export const MAX_GROUPS = 500;

// Load over time, in minutes. Equivalent to the Schedule actions in LoadRunner Controller:
//   startAfter                      wait before the first VU starts
//   rampStep, rampInterval          start this many VUs at every interval; 0 = all at once
//   holdDuration                    keep running once every VU has started
//   rampDownStep, rampDownInterval  stop this many VUs at every interval; 0 = all at once
// -> [{ t, vus }], the last point is always 0 VUs = the end.
export function schedulePoints({ startAfter = 0, rampStep = 0, rampInterval = 1, holdDuration = 0, rampDownStep = 0, rampDownInterval = 1 }, total) {
    if (!(total > 0)) return [];
    const points = rampSteps(rampStep, rampInterval, total).map((p) => ({ t: startAfter + p.t, vus: p.vus }));
    const down = rampDownStep > 0 ? rampDownStep : total;
    let t = points[points.length - 1].t + holdDuration;
    for (let vus = total - down; ; vus -= down, t += rampDownInterval) {
        points.push({ t, vus: Math.max(0, vus) });
        if (vus <= 0) return points;
    }
}

// Schedule of one BP -> groups of VUs that start and stop together (the last to start stops
// first): [{ start, minutes, first: seat of its first VU, count }]. Each group is one k6 scenario.
export function vuGroups(points) {
    const peak = points.findIndex((p, i) => i === points.length - 1 || points[i + 1].vus < p.vus);
    const up = points.slice(0, peak + 1), down = points.slice(peak + 1);
    const edges = [...new Set([0, ...points.map((p) => p.vus)])].sort((a, b) => a - b);
    return edges.slice(1).map((edge, i) => {
        const first = edges[i], start = up.find((p) => p.vus >= edge).t;
        return { start, minutes: down.find((p) => p.vus <= first).t - start, first, count: edge - first };
    });
}

// Target rate of a BP, in iterations of all its VUs together: '5/s', '300/m', '18000/h', or a
// number per second. -> iterations per second, 0 = no target.
const RATE = /^(\d+(?:\.\d+)?)\s*\/\s*([smh])$/, SECONDS = { s: 1, m: 60, h: 3600 };
export function toRate(rate) {
    if (rate == null || rate === '') return 0;
    const m = RATE.exec(rate), perSecond = m ? m[1] / SECONDS[m[2]] : Number(rate);
    if (!(perSecond >= 0) || perSecond === Infinity) throw new Error(`Invalid rate "${rate}". Use a number per second, or '5/s', '300/m', '18000/h'.`);
    return perSecond;
}
// Seconds from the start of one iteration to the next for each of the `vus` VUs of a BP, 0 = no pacing.
// A target rate is a pacing that follows from the number of VUs.
export function pacingOf({ rate, pacing }, vus) {
    const perSecond = toRate(rate);
    return perSecond > 0 ? vus / perSecond : Math.max(0, Number(pacing) || 0);
}
// Time (ms) at which a VU starts its first iteration at a target rate. The VUs of a BP take turns:
// steps of the golden ratio spread any number of seats evenly over `every` ms, so the rate is
// smooth at each step of the ramp-up as well, without the VUs knowing about each other.
const GOLDEN = 0.6180339887498949;
export function firstTurn(every, seat, now) {
    const phase = (seat * GOLDEN) % 1;
    return Math.ceil(now / every - phase) * every + phase * every;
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

// Limits per transaction (equivalent to SLA in LoadRunner) -> k6 thresholds.
//   { 'BP001_01_Login': { avg, p90, p95, p99: milliseconds, failed: percent } }, every key optional
export const SLA_KEYS = ['avg', 'p90', 'p95', 'p99', 'failed'];
const K6_STAT = { avg: 'avg', p90: 'p(90)', p95: 'p(95)', p99: 'p(99)' };
export function toSlaThresholds(sla) {
    const out = {};
    for (const [name, limits] of Object.entries(sla || {})) {
        if (/[{},"\\]/.test(name)) throw new Error(`SLA: the transaction name "${name}" cannot be used in k6 thresholds because it contains { } , " or \\.`);
        for (const [key, limit] of Object.entries(limits)) {
            if (!SLA_KEYS.includes(key)) throw new Error(`SLA of ${name}: unknown key "${key}". Options: ${SLA_KEYS.join(', ')}`);
            if (!(limit >= 0)) throw new Error(`SLA of ${name}: ${key} must be a number.`);
            const [metric, rule] = key === 'failed' ? ['trx_failed', `rate<=${limit / 100}`] : ['trx_duration', `${K6_STAT[key]}<=${limit}`];
            (out[`${metric}{transaction:${name}}`] ??= []).push(rule);
        }
    }
    return out;
}

// Several sets of thresholds for the same metric: all of them apply.
export function mergeThresholds(...sets) {
    const out = {};
    for (const set of sets) for (const [metric, rules] of Object.entries(set || {})) out[metric] = [...(out[metric] || []), ...[].concat(rules)];
    return out;
}
