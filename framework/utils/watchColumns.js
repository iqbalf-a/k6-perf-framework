// Bungkus baris data supaya pembacaan kolom yang tidak ada ketahuan, bukan
// diam-diam jadi undefined. Fungsi murni: reaksinya ditentukan onMissing(kolom).
export function watchColumns(row, onMissing) {
    return new Proxy(row, {
        get(target, key) {
            // toJSON & symbol dibaca JSON.stringify / console.log, bukan oleh script
            if (!(key in target) && typeof key !== 'symbol' && key !== 'toJSON') onMissing(key);
            return target[key];
        },
    });
}
