// ─────────────────────────────────────────────────────────────────────────────
// Model beban — fungsi MURNI (tanpa import k6), supaya rumus yang dipakai engine
// saat run dan yang ditampilkan dashboard selalu sama persis.
// Dipakai: framework/core/config.js, dashboard (preview Load Profile), unit test.
// ─────────────────────────────────────────────────────────────────────────────

// Bagi totalVus ke tiap bobot (percent) dengan metode largest-remainder:
// jumlah hasil SELALU persis = totalVus. Bobot adalah rasio, tidak wajib 100%.
export function allocateVus(weights, totalVus) {
    const total = Math.max(0, Math.floor(Number(totalVus) || 0));
    const w     = weights.map(v => Math.max(0, Number(v) || 0));
    const sum   = w.reduce((a, b) => a + b, 0);
    if (sum <= 0) return w.map(() => 0);

    const raw   = w.map(v => v / sum * total);
    const users = raw.map(Math.floor);
    let sisa    = total - users.reduce((a, b) => a + b, 0);

    // Sisa pembulatan diberikan ke fraksi terbesar lebih dulu. Bobot 0 tidak
    // pernah kebagian sisa — BP 0% harus tetap 0 VU.
    const order = raw
        .map((v, i) => ({ i, frac: v - Math.floor(v) }))
        .filter(o => w[o.i] > 0)
        .sort((a, b) => b.frac - a.frac);
    for (let k = 0; sisa > 0; k++, sisa--) users[order[k % order.length].i] += 1;
    return users;
}

// Titik-titik tangga ramp-up: [{ t: menit, vus }], lalu hold di puncak.
// rampStep <= 0 berarti simultan (semua VU mulai bersamaan).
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
