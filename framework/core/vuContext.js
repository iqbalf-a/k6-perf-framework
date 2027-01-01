import exec from 'k6/execution';

// Registry bpList per-VU (module-level, di-set oleh scenario file di init phase)
let _bpList = null;

// testhit/spike: tiap VU menjalankan SEMUA BP, jadi range VU per-BP tidak berlaku.
const SEQUENTIAL = ['testhit', 'spike'].includes(__ENV.MODE || 'testhit');

// Uji dari dashboard boleh memilih baris data (1 = baris pertama).
export const TEST_ROW = __ENV.INSPECT === '1' ? parseInt(__ENV.DATA_ROW) || 0 : 0;

export function setBpList(list) {
    _bpList = list;
}

// Posisi VU ini di dalam BP yang dijalankannya: { vu: urutan mulai 0, vus: jumlah VU BP itu }.
export function getSeat() {
    if (_bpList !== null && !SEQUENTIAL) {
        let offset = 0;
        for (const bp of _bpList) {
            if (__VU <= offset + bp.users) {
                // BP yang ditulis dua kali di bpList tetap berbagi satu file.
                const same = _bpList.filter((b) => b.fn === bp.fn);
                const before = same.slice(0, same.indexOf(bp)).reduce((n, b) => n + b.users, 0);
                return { vu: before + __VU - offset - 1, vus: same.reduce((n, b) => n + b.users, 0) };
            }
            offset += bp.users;
        }
    }
    return { vu: __VU - 1, vus: Math.max(1, exec.instance.vusInitialized) };
}

// Baris data CSV untuk VU ini bila runScript() tidak memakai dataRule.
//   testhit/spike  : urut per VU, berputar bila VU > jumlah baris
//   loadtest/stress: 1 baris unik per VU di dalam BP-nya; abort bila data kurang
export function getVuUserIndex(dataLength) {
    if (TEST_ROW > dataLength) exec.test.abort(`Baris data ${TEST_ROW} tidak ada: file CSV hanya berisi ${dataLength} baris.`);
    if (TEST_ROW) return TEST_ROW - 1;
    if (_bpList === null || SEQUENTIAL) return (__VU - 1) % dataLength;

    let offset = 0;
    for (const bp of _bpList) {
        if (__VU <= offset + bp.users) {
            const raw = __VU - offset - 1;
            if (raw >= dataLength) {
                exec.test.abort(`[${bp.name}] jumlah VU di bpList (${bp.users}) melebihi jumlah data di CSV (${dataLength}). Tambah data di CSV atau kurangi users di bpList.`);
            }
            return raw;
        }
        offset += bp.users;
    }

    // Fallback jika VU di luar range (tidak seharusnya terjadi)
    return (__VU - 1) % dataLength;
}
