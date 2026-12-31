# Modul Script

Semua file di `workspace/scripts` tampil di kiri: channel, script BP, dan data CSV-nya. Klik **+** untuk script baru. Tiap file terbuka di tab sendiri, dan tanda titik berarti ada perubahan yang belum disimpan.

Script yang sama bisa dikerjakan lewat dua tampilan:

| Tampilan | Isinya |
|----------|--------|
| **Tree** | Susunan BP → transaksi → API seperti JMeter. Pilih satu langkah, ubah isiannya di kanan |
| **Kode** | Kode JavaScript-nya langsung |

Keduanya mengubah file yang sama, jadi bisa berpindah kapan saja. Perubahan dari Tree hanya mengganti bagian yang diubah; komentar dan kode lain tetap.

## Langkah di Tree

| Langkah | Kode | Isian |
|------|------|-------|
| **Transaksi** | `transaction()` | Nama, dan tabel method, URL, serta status semua API di dalamnya |
| **API** | `api()` | Method, URL, status, headers, body, extract, isi response yang diharapkan |
| **Jeda** | `think()` / `sleep()` | Tetap atau acak, dalam detik |
| **Header** | `addAutoHeader()` | Dikirim di semua API sesudahnya |
| **Paralel** | `batch()` | API di dalamnya dikirim bersamaan |
| **Kode** | selain di atas | JavaScript bebas |

`if`, `for`, dan `while` di script yang ditulis manual tampil sebagai **Blok** beserta isinya. Bentuk lain, termasuk `if … else`, tampil sebagai **Kode**.

## Mengisi Nilai

- Isian ditulis ke kode saat menekan Enter atau pindah isian (Body: Ctrl+Enter). Esc mengembalikan nilai semula.
- Nilai dinamis ditulis `${session.nama}` untuk hasil extract, atau `${data.kolom}` untuk [data CSV](./variable-sources).
- **Body** berisi object atau JSON, tanpa `${ }`: `{ id: session.orderId, qty: 2 }`.
- Nama BP, data CSV, dan bagian **Sekali per VU** (`init`) diatur di baris teratas.

## Uji 1 Iterasi

**Uji 1 iterasi** menyimpan perubahan, lalu menjalankan script itu sekali dengan satu VU. Sesudahnya:

- Status dan lamanya tampil di tiap langkah, dan isi request serta response ada di panel bawah.
- Klik sebuah nilai di response JSON atau header untuk menjadikannya **extract**. Path dan nama variabelnya terisi sendiri.
- Tiap extract menampilkan nilai yang didapat saat uji, atau pemberitahuan bila tidak ditemukan.
- Tab **Masalah** berisi error dan peringatan dari k6.

## Data CSV

Klik file CSV di kiri, atau **Buka data CSV** di pengaturan BP. Isi bisa diketik, ditempel dari Excel, atau diambil dari file lain. Kolom yang dipakai script tetapi tidak ada di CSV ditandai, begitu juga jumlah baris yang kurang dari VU di scenario.

## Channel

Klik nama channel untuk mengisi `parameter.config.js`: alamat dasar (`BASE_URL`), label `CHANNEL`, dan nilai lain yang dipakai bersama lewat `parameter.NAMA`. **Tes koneksi** mencoba alamat itu dari komputer yang menjalankan dashboard.

## Keyboard di Tree

| Tombol | Fungsi |
|--------|--------|
| ↑ ↓ ← → | Pindah, buka, dan tutup cabang |
| Alt+↑ / Alt+↓ | Geser langkah, termasuk keluar masuk transaksi |
| Delete | Hapus langkah |
| Ctrl+S | Simpan |

## Menyimpan

**Simpan** menulis ke `workspace/scripts/<channel>/<bp>/<bp>.js`. `parameter.config.js` dan file CSV contoh ikut dibuat bila belum ada, dan tidak pernah ditimpa. Bila file script berubah di luar dashboard, ada konfirmasi dulu dan isi lamanya disimpan sebagai `.js.bak`.

::: info
Script, data CSV, dan parameter hanya bisa dibuka dan disimpan dari komputer yang menjalankan dashboard, lewat `http://localhost`.
:::
