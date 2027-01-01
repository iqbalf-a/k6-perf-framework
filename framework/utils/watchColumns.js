// Wraps a data row so that reading a missing column is noticed instead of silently
// becoming undefined. Pure function: onMissing(column) decides what happens.
export function watchColumns(row, onMissing) {
    return new Proxy(row, {
        get(target, key) {
            // toJSON & symbols are read by JSON.stringify / console.log, not by the script
            if (!(key in target) && typeof key !== 'symbol' && key !== 'toJSON') onMissing(key);
            return target[key];
        },
    });
}
