# Script Generator

Buka **Tools → Script Generator**. Script yang sama bisa dikerjakan lewat dua tampilan:

| Tampilan | Isinya |
|----------|--------|
| **Tree** | Susunan BP → transaksi → API seperti JMeter. Pilih satu item, ubah isiannya di kanan |
| **Script** | Kode JavaScript-nya langsung |

Keduanya mengubah file yang sama, jadi bisa berpindah kapan saja. Perubahan dari Tree hanya mengganti bagian yang diubah; komentar dan kode lain tetap.

## Item di Tree

| Item | Kode | Isian |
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
- Nama BP, data CSV, dan bagian **Sekali per VU** (`init`) diatur di item teratas.

## Keyboard di Tree

| Tombol | Fungsi |
|--------|--------|
| ↑ ↓ ← → | Pindah, buka, dan tutup cabang |
| Alt+↑ / Alt+↓ | Geser item, termasuk keluar masuk transaksi |
| Delete | Hapus item |
| Ctrl+S | Simpan |

## Menyimpan

**Simpan** menulis ke `workspace/scripts/<channel>/<bp>/<bp>.js`. `parameter.config.js` dan file CSV contoh ikut dibuat bila belum ada, dan tidak pernah ditimpa. Bila file script berubah di luar dashboard, ada konfirmasi dulu dan isi lamanya disimpan sebagai `.js.bak`.

::: info
Membuka dan menyimpan script hanya bisa dari komputer yang menjalankan dashboard. Dari komputer lain, gunakan **Salin**.
:::
