# k6 Dashboard

Dashboard visualizer hasil k6 berbasis CSV. Tidak butuh Prometheus atau Grafana — cukup Node.js dan file CSV dari `results/`.

Parser menggunakan **DuckDB** (embedded). File 1.8 GB / 5 juta baris selesai diparse ~20–30 detik. UI sepenuhnya **offline** — tidak ada request ke CDN.

## Setup

```bat
k6perf dashboard
```

(Pertama kali akan otomatis `npm install`. Manual: `cd dashboard; npm install; node server.js`.)

Server berjalan di `http://localhost:3000`. Bisa diakses dari jaringan lokal via IP mesin.

## Cara Pakai

**1. Generate file CSV:**

```bat
k6perf run -Mode loadtest -Scenario scenario_myproject -Csv
```

File tersimpan di `results/<testid>.csv`.

**2. Buka `http://localhost:3000`.**

**3. Load data — dua cara:**

| Cara | Cocok untuk | Keterangan |
|------|-------------|------------|
| **Drop/Upload** | File kecil-sedang | File dicopy ke temp dir, lalu diparse |
| **Load via Path** | File besar | Masukkan path absolut — file tidak dicopy, langsung dibaca dari disk |

Path contoh: `D:\k6-portable\k6-perf-framework\results\testid.csv`

## Fitur

- **Filter waktu** — isi awal/akhir sebagai offset dari mulai test (`90`, `1:30`, atau `0:01:30`). Semua angka, termasuk percentile, dihitung ulang dari data mentah di rentang itu. Berguna untuk membuang fase ramp-up.
- **Granularitas grafik** — otomatis mengikuti durasi test, bisa diubah.
- **Export CSV** — tiap tabel bisa diekspor.
- **Dark / Light theme** — pilihan disimpan di browser.
- **Run Test** — jalankan scenario sambil memantau VU, RPS, TPS, error, dan progres. Error yang sama dikelompokkan di "Error terbanyak"; di log hanya 10 baris pertamanya yang dicetak supaya browser tetap ringan.
- **Test berjalan di server** — refresh atau menutup tab tidak menghentikan test. Buka lagi halaman Run Test dari komputer mana pun untuk menyambung.
- **Stop** — tombol **Stop** menghentikan k6 secara normal, jadi ringkasan tetap keluar dan CSV tetap utuh.

::: tip
Server hanya menyimpan 3 hasil terakhir di memori. Bila muncul pesan "Data hasil sudah dilepas dari memori", muat ulang CSV-nya.
:::

## Panel

| Bagian | Isi |
|--------|-----|
| Performance Overview | Kartu ringkasan (request, error, puncak RPS/TPS, durasi) serta grafik VU dan error |
| TPS · RPS · Response Time | Grafik total dan per transaksi/API, plus tabel ringkasan TPS dan RPS |
| Checks | Pass/fail dan success rate per check |
| Run Result | Tabel Transactions dan APIs: min/avg/max/percentile, sukses, error |

Grafik per transaksi/API awalnya menampilkan 7 garis supaya warnanya tetap bisa dibedakan; sisanya bisa dibuka, dan data lengkap selalu ada di tabel.

## Keamanan

Dashboard **tidak punya login**. Secara default server bisa dibuka dari jaringan lokal, artinya siapa pun di jaringan itu bisa menjalankan test, mengubah scenario, dan membaca CSV lewat path. Untuk membatasi ke mesin sendiri:

```bat
set HOST=127.0.0.1
k6perf dashboard
```

Port bisa diganti dengan `set PORT=3001`.
