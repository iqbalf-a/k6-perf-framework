import exec from 'k6/execution';

// Per-VU bpList registry (module level, set by the scenario file in the init phase)
let _bpList = null;

// testhit/spike: every VU runs ALL BPs, so per-BP VU ranges do not apply.
const SEQUENTIAL = ['testhit', 'spike'].includes(__ENV.MODE || 'testhit');

// A test from the dashboard may choose the data row (1 = first row).
export const TEST_ROW = __ENV.INSPECT === '1' ? parseInt(__ENV.DATA_ROW) || 0 : 0;

export function setBpList(list) {
    _bpList = list;
}

// Position of this VU within the BP it runs: { vu: order starting at 0, vus: VUs of that BP }.
export function getSeat() {
    if (_bpList !== null && !SEQUENTIAL) {
        let offset = 0;
        for (const bp of _bpList) {
            if (__VU <= offset + bp.users) {
                // BPs listed twice in bpList still share one file.
                const same = _bpList.filter((b) => b.fn === bp.fn);
                const before = same.slice(0, same.indexOf(bp)).reduce((n, b) => n + b.users, 0);
                return { vu: before + __VU - offset - 1, vus: same.reduce((n, b) => n + b.users, 0) };
            }
            offset += bp.users;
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

    let offset = 0;
    for (const bp of _bpList) {
        if (__VU <= offset + bp.users) {
            const raw = __VU - offset - 1;
            if (raw >= dataLength) {
                exec.test.abort(`[${bp.name}] the number of VUs in bpList (${bp.users}) exceeds the number of CSV rows (${dataLength}). Add rows to the CSV or lower users in bpList.`);
            }
            return raw;
        }
        offset += bp.users;
    }

    // Fallback when the VU is out of range (should not happen)
    return (__VU - 1) % dataLength;
}
