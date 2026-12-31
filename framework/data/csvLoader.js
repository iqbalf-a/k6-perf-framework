import { SharedArray } from 'k6/data';
import { parseCSV } from '../utils/csv.js';

const cache = {};

export function loadCSV(filePath) {
    if (!cache[filePath]) {
        cache[filePath] = new SharedArray(filePath, function () {
            const parsed = parseCSV(open(filePath));
            if (!parsed.length) console.warn(`[CSV] File kosong atau invalid: ${filePath}`);
            return parsed;
        });
    }
    return cache[filePath];
}
