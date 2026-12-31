# k6 Dashboard

Performance Studio: satu aplikasi web untuk membuat script, menyusun scenario, menjalankan test, dan menganalisa hasilnya. Tidak butuh Prometheus atau Grafana, cukup Node.js.

Hasil dibaca dari file CSV di `results/` dengan **DuckDB** (embedded). File 1.8 GB / 5 juta baris selesai diparse ~20–30 detik. UI sepenuhnya **offline** — tidak ada request ke CDN.

## Setup

```bat
k6perf dashboard
```

(Pertama kali akan otomatis `npm install`. Manual: `cd dashboard; npm install; node server.js`.)

Server berjalan di `http://localhost:3000`. Bisa diakses dari jaringan lokal via IP mesin.

## Modul

| Modul | Isi |
|-------|-----|
| **Script** | Script BP sebagai tree atau kode, [uji script](../framework/script-generator), data CSV, dan parameter channel |
| **Scenario** | Daftar BP, pembagian VU, dan bentuk beban, sebagai form atau kode |
| **Run** | Pilih mode, cek kesiapan, jalankan, dan pantau |
| **Analisa** | Buka hasil CSV, saring waktunya, dan [bandingkan dengan hasil lain](../cara-run) |

Yang ditulis dashboard adalah file `.js` dan `.csv` biasa di `workspace/`, jadi file yang sama tetap bisa diedit langsung di editor. Bila file berubah di luar dashboard, ada konfirmasi sebelum ditimpa dan isi lamanya disimpan sebagai `.bak`.

Tekan **Ctrl+K** untuk mencari script, isi script, scenario, hasil test, atau isi panduan. Mode terang dan gelap diganti lewat ikon di kanan atas.

Tepi daftar di kiri, panel isian script, dan panel bawah bisa ditarik untuk mengubah ukurannya. Ukurannya diingat di browser itu; klik dua kali untuk kembali ke semula. Daftar shortcut ada di kanan bawah, atau tekan **?**.

## Saat Test Berjalan

- **Test berjalan di server** — refresh atau menutup tab tidak menghentikan test. Buka lagi modul Run dari komputer mana pun untuk menyambung.
- **Siapa yang menjalankan** — bila login aktif, namanya tampil di baris atas, di modul Run, dan di daftar hasil. Server menjalankan satu test pada satu waktu; yang lain masuk [antrean](../cara-run).
- **Stop** — tersedia di semua modul. k6 dihentikan secara normal, jadi ringkasan tetap keluar dan CSV tetap utuh.
- Error yang sama dikelompokkan di **Error terbanyak**; di log hanya 10 baris pertamanya yang dicetak supaya browser tetap ringan.

## Analisa

Semua CSV di `results/` tampil di kiri. Untuk file lain, klik **+**:

| Cara | Cocok untuk | Keterangan |
|------|-------------|------------|
| **Pilih atau seret file** | File kecil-sedang | File disalin ke folder sementara, lalu dibaca |
| **Letak file** | File besar | Isi path lengkapnya, mis. `D:\hasil\testid.csv`. File dibaca langsung tanpa disalin |

| Bagian | Isi |
|--------|-----|
| Ringkasan | Kartu angka utama, grafik response time dan throughput, serta tabel transaksi dan API (min, rata-rata, maks, percentile, sukses, gagal) |
| Grafik | Response time, TPS, dan RPS tiap transaksi/API, request gagal, dan VU |
| TPS dan RPS | Minimum, rata-rata, dan maksimum tiap transaksi/API |
| Checks | Lolos dan gagal tiap check |

- **Seluruh durasi** — batasi ke rentang waktu tertentu, dihitung dari awal test (`90`, `1:30`, atau `0:01:30`). Semua angka, termasuk percentile, dihitung ulang dari data mentah. Berguna untuk membuang ramp-up. Jarak antar titik grafik juga diatur di sini.
- **Laporan** — unduh satu file HTML berisi angka, grafik, dan tabel yang sedang dilihat, termasuk rentang waktu dan hasil acuannya. Bisa dibuka tanpa dashboard, dikirim, atau dicetak ke PDF dari browser.
- **Export CSV** — tersedia di tiap tabel.

::: tip
Server hanya menyimpan 3 hasil terakhir di memori. Bila muncul pesan "Data hasil sudah dilepas dari memori", muat ulang CSV-nya.
:::

Grafik per transaksi/API awalnya menampilkan 7 garis supaya warnanya tetap bisa dibedakan; sisanya bisa dibuka, dan data lengkap selalu ada di tabel.

## Keamanan

Secara default server bisa dibuka dari jaringan lokal. Selama login belum diaktifkan, siapa pun di jaringan itu bisa menjalankan test, mengubah scenario, dan membaca CSV lewat path. Pilihannya:

- **Dipakai bersama tim** — aktifkan login dan beri tiap orang peran, lihat [Pengguna dan Peran](../pengguna).
- **Dipakai sendiri** — batasi ke mesin sendiri:

```bat
set HOST=127.0.0.1
k6perf dashboard
```

Port bisa diganti dengan `set PORT=3001`.
