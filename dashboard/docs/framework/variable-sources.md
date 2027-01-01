# Sumber Variabel

Ada tiga sumber variabel dalam script BP. Di dashboard, ketiganya tampil di tab **Parameter** milik script itu, terpisah per kelompok:

| Kelompok | Sumber | Cara akses | Lifecycle |
|---|--------|------------|-----------|
| **Dideklarasikan** | [Parameter BP](#parameter-bp) | `data.tanggal`, `data.noRef` | Disiapkan sebelum iterasi dimulai: waktu, teks, angka acak, dan lainnya |
| | Kolom CSV (opsional) | `data.userName`, `data.companyId` | VU 1 selalu baris 1, VU 2 baris 2. Bisa diubah, lihat [Aturan baris CSV](#aturan-baris-csv) |
| **Dari respons** | Session | `session.token`, `session.userId` | Dinamis — hasil extract. Bila extract tidak menemukan nilainya, nilai lama dihapus |
| **Milik channel** | `parameter.config.js` | `parameter.BASE_URL`, `parameter.CHANNEL` | Konstan, sama untuk semua BP dan semua VU sepanjang test |

```js
import { parameter } from '../parameter.config.js';

const dataset = loadCSV(import.meta.resolve('./BPxxx_data.csv'));   // hapus bila tidak butuh CSV

runScript({ dataset, name: 'BPxxx', parameter, fn: (data, session) => {
    // parameter → config    — konstan, dari parameter.config.js
    // data      → CSV data  — 1 baris sesuai VU, disiapkan runScript
    // session   → runtime   — diisi saat extract response

    addAutoHeader('X-Company-Id',  data.companyId)                      // dari CSV
    addAutoHeader('Authorization', `Bearer ${session.token}`)           // dari session
    api({ url: '/path' })                                               // diawali parameter.BASE_URL
}});
```

BP yang tidak butuh data per VU cukup memanggil `runScript({ name, parameter, fn })` tanpa `dataset`. Lihat [Tambah BP](./tambah-bp).

## Parameter BP

Setara Parameter List di VuGen. Di dashboard, buka script, pilih tab **Parameter**, lalu klik **Tambah parameter**. Di kode, tulis di `params`:

```js
runScript({
    name: 'BPxxx', parameter,
    params: {
        tanggal: { type: 'time', format: 'YYYY-MM-DD', offset: -1, unit: 'day' },
        noRef  : { type: 'time', format: 'uniqHHMMSS' },                  // uniq070957
        vu     : { type: 'vuser', digits: 4 },                            // 0001
        nota   : { type: 'text', value: 'INV-{noRef}-{vu}' },             // INV-uniq070957-0001
        jumlah : { type: 'number', min: 1, max: 10 },
    },
    fn: (data, session) => {
        api({ url: `/api/orders?date=${data.tanggal}`, method: 'POST', body: { ref: data.nota, qty: data.jumlah } });
    },
});
```

| `type` | VuGen | Isian |
|--------|-------|-------|
| `time` | Date/Time | `format`, `offset` dan `unit` (`second`, `minute`, `hour`, `day`, `month`, `year`) untuk menggeser waktu |
| `text` | Custom | `value`. `{nama}` di dalamnya diganti isi parameter atau kolom CSV itu |
| `csv` | File | `file` (hasil `loadCSV()`), `column`, `next`, `update`, `end`. Lihat [di bawah](#lebih-dari-satu-file-csv) |
| `number` | Random Number | `min`, `max`, `digits` (ditambah nol di depan) |
| `list` | | `values`, `next`: `random` (bawaan) atau `sequential` |
| `unique` | Unique Number | `prefix`. Tidak pernah berulang, di semua VU dan di run berikutnya |
| `randomText` | | `length`, `chars`: `alnum` (bawaan), `digits`, `letters`, `upper`, atau karakter pilihan sendiri |
| `uuid` | | |
| `vuser` | Vuser ID | `digits` |
| `iteration` | Iteration Number | `digits` |

`update` menentukan kapan nilainya berganti (Update value on di VuGen). `vuser`, `iteration`, dan `text` tidak memakainya.

| `update` | VuGen | Arti |
|----------|-------|------|
| `iteration` (bawaan) | Each iteration | Satu nilai untuk semua request di iterasi itu |
| `once` | Once | Satu nilai terus untuk tiap VU |
| `use` | Each occurrence | Nilai baru setiap kali dibaca |

### Format waktu

Bagian yang dikenali diganti nilainya, teks lain ditulis apa adanya.

| Tulis | Arti | Tulis | Arti |
|-------|------|-------|------|
| `YYYY`, `YY` | Tahun | `HH` | Jam, 00 sampai 23 |
| `MM`, `MMM`, `MMMM` | Bulan: 03, Mar, March | `mm` | Menit |
| `DD` | Tanggal | `ss`, `SSS` | Detik, milidetik |

- `MM` sesudah jam atau sebelum detik dibaca menit, jadi `HHMMSS` sama dengan `HHmmss`.
- Teks yang kebetulan berisi salah satu tulisan di atas ditaruh di dalam `[ ]`: `[ADD]-YYYY` menjadi `ADD-2026`.
- `EPOCH_MS` dan `EPOCH` menghasilkan waktu sejak 1970 dalam milidetik dan detik.
- Format yang sama berlaku untuk `today()`, `daysAgo()`, dan fungsi tanggal lain.

::: warning
Waktu sampai detik tidak unik: dua VU di detik yang sama mendapat nilai yang sama. Gabungkan dengan nomor VU lewat parameter `text` seperti `nota` di atas, atau pakai `unique`.
:::

### Lebih dari satu file CSV

File CSV pertama menjadi `dataset`, dan semua kolomnya langsung terbaca. File berikutnya dipakai per kolom:

```js
const stok = loadCSV(import.meta.resolve('./stok.csv'));
// di params:
kode : { type: 'csv', file: stok, column: 'kode',  next: 'unique', update: 'iteration' },
harga: { type: 'csv', file: stok, column: 'harga', next: 'unique', update: 'iteration' },
```

Parameter dari file yang sama dengan aturan yang sama selalu memakai baris yang sama (Same line as di VuGen). Arti `next`, `update`, dan `end` sama dengan aturan di bawah ini; bawaan `update` di sini `iteration`.

## Aturan baris CSV

Setara jendela Parameter di VuGen. Di dashboard, klik salah satu kolomnya di tab **Parameter**, atau baris teratas script di Tree. Di kode, tulis `dataRule`:

```js
runScript({
    name: 'BPxxx', parameter, dataset,
    dataRule: { next: 'unique', update: 'iteration', end: 'abort' },
    fn: (data, session) => { /* data = baris untuk iterasi ini */ },
});
```

| `dataRule` | VuGen | Pilihan |
|------------|-------|---------|
| `next` | Select next row | `unique` (bawaan), `sequential`, `random` |
| `update` | Update value on | `once` (bawaan), `iteration` |
| `end` | When out of values | `abort`, `cycle`, `last`. Bawaannya `abort` untuk `unique` dan `cycle` untuk `sequential` |

Contoh dengan 6 baris dan 2 VU:

| Aturan | VU 1 | VU 2 | Cocok untuk |
|--------|------|------|-------------|
| `unique` + `once` (tanpa `dataRule`) | 1, 1, 1 | 2, 2, 2 | Satu akun untuk satu VU |
| `unique` + `iteration` | 1, 2, 3 | 4, 5, 6 | Data sekali pakai, mis. nomor tagihan |
| `sequential` + `iteration` | 1, 2, 3 | 1, 2, 3 | Data yang boleh dipakai bersama |
| `random` + `iteration` | acak | acak | Pencarian, pilihan produk |

- `unique` + `iteration` membagi file rata ke semua VU di BP itu, jadi satu baris tidak pernah dipakai dua VU. Siapkan minimal VU × jumlah iterasi tiap VU. Baris sisa pembagian tidak dipakai.
- Saat jatahnya habis: `abort` membuat VU itu berhenti mengirim request dan menulis satu error di log, `cycle` mengulang dari baris pertamanya, `last` memakai baris terakhirnya terus.
- Dengan `unique` + `abort`, test dihentikan bila baris lebih sedikit dari VU.
- Aturannya berlaku untuk satu baris utuh, jadi username dan password selalu berpasangan.
- Nilai di `init` dibaca sekali. Bila login memakai `data` di `init`, login-nya tetap memakai baris pertama VU itu.
- Modul **Run** menghitung cukup tidaknya baris sebelum test dimulai.

File `.dat` dari VuGen bisa langsung dipakai dengan `loadCSV()`, dengan pemisah koma, titik koma, atau tab, asalkan baris pertamanya berisi nama kolom.

::: tip
Cara bedain sekilas: `parameter.xxx` = config statis, `data.xxx` = parameter BP dan CSV, `session.xxx` = hasil extract runtime.
:::
