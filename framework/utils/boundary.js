// Nilai di antara dua teks, setara LB/RB di web_reg_save_param. Fungsi murni,
// dipakai extract (k6) dan pratinjau di dashboard.
//   left / right kosong = dari awal / sampai akhir teks
export function between(text, left = '', right = '') {
    const src = String(text ?? '');
    const found = [];
    let from = 0;
    while (from < src.length) {
        const at = src.indexOf(left, from);
        if (at < 0) break;
        const start = at + left.length;
        const end = right ? src.indexOf(right, start) : src.length;
        if (end < 0) break;
        found.push(src.slice(start, end));
        from = Math.max(end + right.length, start + 1);
    }
    return found;
}
