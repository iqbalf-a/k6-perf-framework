import exec from 'k6/execution';
import { isGroup, seatOf, turnOf } from './loadModel.js';

// Per-VU bpList registry (module level, set by the scenario file in the init phase)
let _bpList = null;

// testhit/spike: every VU runs ALL BPs, so VUs are not divided over the BPs.
const SEQUENTIAL = ['testhit', 'spike'].includes(__ENV.MODE || 'testhit');

// A test from the dashboard may choose the data row (1 = first row).
export const TEST_ROW = __ENV.INSPECT === '1' ? parseInt(__ENV.DATA_ROW) || 0 : 0;

export function setBpList(list) {
    _bpList = list;
}

// BPs with their own schedule: k6 scenario name -> { bp: index in bpList, first, count }.
let _groups = null;
export function setGroups(groups) {
    _groups = groups;
}

let seat = null;         // { bp: index in bpList, seat: order within that BP } of this VU
let group = '';          // the k6 scenario this seat belongs to
const onReseat = [];

// k6 reuses a VU once its group has stopped. Whatever belonged to the previous seat (data row,
// login, session) must not carry over, so each module registers how to clear its own.
export const whenReseated = (clear) => { onReseat.push(clear); };

// Called at the start of every iteration. → the BP this VU runs, or null. In a scenario of type
// group, that is a different BP every time.
// list = bpList of dispatchVu(), for scenarios that do not call setBpList().
//
// k6 does not tell a VU its position within a scenario, and VU numbers are not in starting
// order. A shared ramp does not need it: the VU number itself decides the BP. In a group, all
// VUs start together, so the number of their first iteration is their position. That only
// holds while no VU starts its second iteration early, see settle().
export function takeSeat(list = _bpList) {
    if (isGroup(list)) {
        const bp = turnOf(list.map((b) => b.weight), exec.scenario.iterationInTest);
        seat = bp === null ? null : { bp, seat: __VU - 1 };
        return seat && list[bp];
    }
    if (!_groups) {
        seat ??= seatOf(list.map((b) => Number(b.users) || 0), __VU);
        return seat && list[seat.bp];
    }
    const { name, iterationInTest } = exec.scenario;
    if (exec.vu.iterationInScenario === 0) {
        if (seat) onReseat.forEach((clear) => clear());
        const g = _groups[name];
        seat = { bp: g.bp, seat: g.first + iterationInTest % g.count };
        group = name;
    }
    exec.vu.metrics.tags.scenario = list[seat.bp].name;   // not one tag per group
    return list[seat.bp];
}

// Milliseconds the first iteration of this VU still has to last, so the other VUs of its group
// have all taken their seat. Measured: 2,000 VUs need about 60 ms.
export function settle() {
    if (!_groups || exec.vu.iterationInScenario > 0) return 0;
    const { count } = _groups[group];
    return count > 1 ? exec.scenario.startTime + 250 + count - Date.now() : 0;
}

// Iteration number of this VU, starting at 0. Starts over when k6 reuses the VU.
export const iterationOfVu = () => exec.vu.iterationInScenario;

// Order of this VU within its BP, starting at 0. Only after takeSeat().
export const seatNumber = () => seat.seat;

// Position of this VU within the BP it runs: { vu: order starting at 0, vus: VUs of that BP }.
// In a group every VU runs every BP, so that is its position among all VUs.
export function getSeat() {
    if (_bpList !== null && !SEQUENTIAL && !isGroup(_bpList)) {
        if (!seat && !_groups) takeSeat();   // a scenario with its own dispatcher
        if (seat) {
            // BPs listed twice in bpList still share one file.
            const bp = _bpList[seat.bp], same = _bpList.filter((b) => b.fn === bp.fn);
            const before = same.slice(0, same.indexOf(bp)).reduce((n, b) => n + (Number(b.users) || 0), 0);
            return { vu: before + seat.seat, vus: same.reduce((n, b) => n + (Number(b.users) || 0), 0) };
        }
    }
    return { vu: __VU - 1, vus: Math.max(1, exec.instance.vusInitialized) };
}

// CSV data row for this VU when runScript() does not use dataRule.
//   testhit/spike  : in VU order, wrapping when VUs > number of rows
//   loadtest/stress: 1 unique row per VU within its BP; aborts when there is not enough data
export function getVuUserIndex(dataLength) {
    if (TEST_ROW > dataLength) exec.test.abort(`Data row ${TEST_ROW} does not exist: the CSV file only has ${dataLength} rows.`);
    if (TEST_ROW) return TEST_ROW - 1;
    if (_bpList === null || SEQUENTIAL) return (__VU - 1) % dataLength;

    const { vu, vus } = getSeat();
    if (vu >= dataLength) {
        exec.test.abort(`[${seat ? _bpList[seat.bp].name : 'BP'}] the number of VUs (${vus}) exceeds the number of CSV rows (${dataLength}). Add rows to the CSV or lower ${isGroup(_bpList) ? 'totalVus in loadConfig' : 'users in bpList'}.`);
    }
    return vu;
}
