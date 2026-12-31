import { SharedArray } from 'k6/data';
import { parseCSV } from '../utils/csv.js';

const cache = {};

export function loadCSV(filePath) {
    if (!cache[filePath]) {
        cache[filePath] = new SharedArray(filePath, function () {
            const parsed = parseCSV(open(filePath));
            if (!parsed.length) throw new Error(`[CSV] Tidak ada baris data di ${filePath} — isi header + minimal 1 baris, atau hapus loadCSV() bila BP tidak butuh CSV.`);
            return parsed;
        });
    }
    return cache[filePath];
}
