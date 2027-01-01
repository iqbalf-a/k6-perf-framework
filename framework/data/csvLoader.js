import { SharedArray } from 'k6/data';
import { parseCSV } from '../utils/csv.js';

const cache = {};

export function loadCSV(filePath) {
    if (!cache[filePath]) {
        cache[filePath] = new SharedArray(filePath, function () {
            const parsed = parseCSV(open(filePath));
            if (!parsed.length) throw new Error(`[CSV] No data rows in ${filePath}. Add a header and at least 1 row, or remove loadCSV() if the BP does not need a CSV.`);
            return parsed;
        });
    }
    return cache[filePath];
}
