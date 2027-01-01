# Sumber Variabel

Ada tiga sumber variabel dalam script BP, masing-masing punya lifecycle berbeda:

| # | Sumber | Cara akses | Lifecycle |
|---|--------|------------|-----------|
| 1 | **Parameter** | `parameter.BASE_URL`, `parameter.CHANNEL` | Konstan — sama untuk semua VU sepanjang test |
| 2 | **CSV data** (opsional) | `data.userName`, `data.companyId` | Statis per-VU — VU 1 selalu baris 1, VU 2 baris 2. Bisa diubah, lihat [di bawah](#aturan-baris-csv) |
| 3 | **Session** | `session.token`, `session.userId` | Dinamis — hasil extract. Bila extract tidak menemukan nilainya, nilai lama dihapus |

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

## Aturan baris CSV

Setara jendela Parameter di VuGen. Di dashboard, klik baris teratas script lalu atur di bawah **Pakai data CSV**. Di kode, tulis `dataRule`:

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
Cara bedain sekilas: `parameter.xxx` = config statis, `data.xxx` = CSV, `session.xxx` = hasil extract runtime.
:::
