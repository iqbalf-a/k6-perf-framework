// ─────────────────────────────────────────────────────────────────────────────
// Aturan pengambilan baris CSV — fungsi MURNI (tanpa import k6), dipakai engine
// saat run dan dashboard saat menghitung cukup tidaknya baris, jadi hasilnya sama.
//
//   dataRule: { next: 'unique', update: 'iteration', end: 'abort' }
//
// Padanannya di LoadRunner VuGen (jendela Parameter):
//   next   Select next row      : unique | sequential | random
//   update Update value on      : once | iteration
//   end    When out of values   : abort | cycle | last
//
// Satu aturan berlaku untuk seluruh baris, bukan per kolom, supaya username dan
// password selalu berasal dari baris yang sama.
// ─────────────────────────────────────────────────────────────────────────────

export const RULE_VALUES = {
    next:   ['unique', 'sequential', 'random'],
    update: ['once', 'iteration'],
    end:    ['abort', 'cycle', 'last'],
};

// Lengkapi & periksa aturan. Tanpa dataRule: satu baris tetap untuk tiap VU.
export function toRule(rule) {
    if (rule === undefined || rule === null) return { next: 'unique', update: 'once', end: 'abort' };
    if (typeof rule !== 'object') throw new Error("dataRule harus berupa object, mis. { next: 'unique', update: 'iteration' }");
    for (const [key, value] of Object.entries(rule)) {
        if (!RULE_VALUES[key]) throw new Error(`dataRule.${key} tidak dikenal. Pilihannya: ${Object.keys(RULE_VALUES).join(', ')}`);
        if (value !== undefined && !RULE_VALUES[key].includes(value)) throw new Error(`dataRule.${key} = '${value}' tidak dikenal. Pilihannya: ${RULE_VALUES[key].join(', ')}`);
    }
    const next = rule.next ?? 'unique';
    return { next, update: rule.update ?? 'once', end: rule.end ?? (next === 'unique' ? 'abort' : 'cycle') };
}

export const isDefaultRule = (r) => r.next === 'unique' && r.update === 'once' && r.end === 'abort';

// Jatah baris tiap VU. Unique + iteration: file dibagi rata, jadi satu baris tidak
// pernah dipakai dua VU. Sisa pembagian tidak dipakai, sama seperti LoadRunner.
export function rowsPerVu({ next, update }, rows, vus) {
    if (next !== 'unique') return rows;
    return update === 'once' ? 1 : Math.max(1, Math.floor(rows / Math.max(1, vus)));
}

// Baris untuk satu iterasi.
//   vu   : urutan VU di dalam BP-nya, mulai 0     vus  : jumlah VU BP itu
//   turn : iterasi ke berapa, mulai 0             skip : mulai dari baris ini (Uji dari dashboard)
// → index baris, 'short' (baris kurang dari jumlah VU), atau 'done' (jatah VU ini habis)
export function pickRow(rule, { rows, vu = 0, vus = 1, turn = 0, skip = 0, random = Math.random }) {
    const { next, update, end } = rule;
    if (next === 'random') return Math.min(rows - 1, Math.floor(random() * rows));

    const unique = next === 'unique', step = (update === 'iteration' ? turn : 0) + skip;
    if (unique && vu >= rows) {
        if (end === 'abort') return 'short';
        return end === 'last' ? rows - 1 : vu % rows;
    }
    const size = unique && update === 'once' ? rows : rowsPerVu(rule, rows, vus);
    const first = !unique ? 0 : update === 'once' ? vu : vu * size;
    if (step < size) return first + step;
    if (end === 'abort') return 'done';
    return first + (end === 'last' ? size - 1 : step % size);
}
