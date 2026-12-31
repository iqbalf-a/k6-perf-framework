import { sleep } from 'k6';
import { allocateVus, rampSteps, trxThresholds } from './loadModel.js';
export { setBpList } from './vuContext.js';

export const MODE = __ENV.MODE || 'testhit';

const SUMMARY_STATS = ['avg', 'min', 'med', 'max', 'p(90)', 'p(95)', 'p(99)'];

// loadConfig = { rampStep (user), rampInterval (menit), holdDuration (menit), totalVus (mode percent) }
// totalUsers dihitung otomatis dari bpList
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
            // k6 menolak run bila iterations < vus (iterasi dibagi ke semua VU),
            // jadi minimal 1 iterasi per VU.
            return { ...base, vus, iterations: Math.max(parseInt(__ENV.ITERATIONS) || 1, vus) };
        }
        default:
            throw new Error(`Mode "${mode}" tidak dikenal — pilih testhit, loadtest, stress, atau spike.`);
    }
}

// testhit/spike : semua BP dijalankan berurutan oleh tiap VU
// loadtest/stress: tiap VU hanya menjalankan 1 BP sesuai range __VU
// thinkTime (detik) = jeda setelah BP selesai, berlaku di SEMUA mode.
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

// ── Distribusi VU berbasis PERSENTASE (gaya JMeter) ───────────────────────────
// Ubah bpList berbasis `percent` menjadi `users` absolut yang totalnya = totalVus.
//
//   const bpList = [
//     { name: 'BP001', percent: 60, fn: BP001 },
//     { name: 'BP002', percent: 40, fn: BP002 },
//   ];
//   distributeVus(bpList, parseInt(__ENV.VUS) || 100);
//   // → BP001.users = 60, BP002.users = 40  (saat -Vus 100)
//
// Panggil SEBELUM createOptions(). Kalau bpList sudah pakai `users` absolut
// (tanpa `percent`), fungsi ini tidak mengubah apa-apa.
//
// Total persen TIDAK harus 100 — diperlakukan sebagai rasio, jumlah VU SELALU
// = totalVus. Contoh dari 100 VU:
//   [60, 40]  (100%) → 60, 40      [60, 41]  (101%) → 59, 41
//   [120, 80] (200%) → 60, 40      [70, 20]  (90%)  → 78, 22
export function distributeVus(bpList, totalVus) {
    totalVus = Math.max(0, Math.floor(Number(totalVus) || 0));
    if (!bpList.some(bp => bp.percent != null)) return bpList; // sudah absolut

    // Batasi log agar tidak spam (init context jalan sekali per-VU di k6).
    const once = (typeof __VU === 'undefined') || __VU < 1;

    const totalPct = bpList.reduce((s, bp) => s + (Number(bp.percent) || 0), 0);
    if (once && totalPct <= 0) {
        console.warn('[distributeVus] total percent = 0 — semua BP mendapat 0 VU.');
    } else if (once && Math.abs(totalPct - 100) > 0.01) {
        console.warn(`[distributeVus] total percent = ${totalPct}% (bukan 100%) — dibagi proporsional, total tetap ${totalVus} VU.`);
    }

    const users = allocateVus(bpList.map(bp => bp.percent), totalVus);
    bpList.forEach((bp, i) => {
        bp.users = users[i];
        if (once && Number(bp.percent) > 0 && bp.users === 0) {
            console.warn(`[distributeVus] ${bp.name || 'BP'} mendapat 0 VU (percent ${bp.percent}% dari total ${totalVus} terlalu kecil).`);
        }
    });

    // Ringkasan hasil supaya selalu terlihat berapa VU tiap BP.
    if (once) {
        const summary = bpList.map(bp => `${bp.name || 'BP'}=${bp.users}`).join(', ');
        console.log(`[distributeVus] total ${totalVus} VU → ${summary}`);
    }
    return bpList;
}

// Pola step: spawn rampStep VU serentak → hold rampInterval menit → ulangi
// → setelah totalUsers tercapai, hold holdDuration menit
function generateStages(rampStep, rampIntervalMin, holdDurationMin, bpList, loadConfig) {
    // Scenario berbasis percent yang belum memanggil distributeVus() sendiri.
    if (bpList.some(bp => bp.percent != null && bp.users == null)) {
        distributeVus(bpList, parseInt(__ENV.VUS) || loadConfig.totalVus);
    }

    const totalUsers = bpList.reduce((sum, bp) => sum + (Number(bp.users) || 0), 0);
    if (totalUsers <= 0) {
        throw new Error('Total VU = 0 — isi `users` tiap BP, atau `percent` + `loadConfig.totalVus`, di file scenario.');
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
