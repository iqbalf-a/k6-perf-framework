# Modul Script

Daftar kiri berisi channel dan script di dalamnya, satu baris per script. Klik panah di depan nama script untuk melihat file CSV-nya. Di disk, tiap script punya satu folder sendiri di `workspace/scripts/<channel>/`. Klik **+** untuk script baru. Tiap file terbuka di tab sendiri, dan tanda titik berarti ada perubahan yang belum disimpan.

Script yang sama bisa dikerjakan lewat dua tampilan:

| Tampilan | Isinya |
|----------|--------|
| **Tree** | Susunan BP → transaksi → API seperti JMeter. Pilih satu langkah, ubah isiannya di kanan |
| **Kode** | Kode JavaScript-nya langsung |

Keduanya mengubah file yang sama, jadi bisa berpindah kapan saja. Perubahan dari Tree hanya mengganti bagian yang diubah; komentar dan kode lain tetap.

## Menghapus Script

Arahkan kursor ke script, file CSV, atau channel di daftar kiri, lalu klik ikon tempat sampah di ujung kanannya. Di baris yang sedang dipilih, ikonnya selalu tampil. Scenario dihapus dengan cara yang sama di modul **Scenario**.

- Menghapus script ikut memindahkan seluruh folder BP-nya, termasuk data CSV. Menghapus channel memindahkan semua script di dalamnya.
- Sebelum dihapus, dashboard menyebutkan scenario dan script lain yang masih memakainya.
- Yang baru dihapus bisa langsung dikembalikan dengan **Pulihkan**, atau kapan saja lewat **Baru dihapus** di bawah daftar.

File yang dihapus disimpan di `.studio/trash`. Untuk membuangnya selamanya, hapus isi folder itu lewat File Explorer. File yang dihapus lewat File Explorer tidak masuk ke **Baru dihapus**.

## Langkah di Tree

| Langkah | Kode | Isian |
|------|------|-------|
| **Transaksi** | `transaction()` | Nama, dan tabel method, URL, serta status semua API di dalamnya |
| **API** | `api()` | Method, URL, status, headers, body, extract, isi response yang diharapkan, batas tunggu |
| **Jeda** | `think()` / `sleep()` | Tetap atau acak, dalam detik |
| **Header otomatis** | `addAutoHeader()` | Dikirim di semua API sesudahnya |
| **Header sekali pakai** | `addHeader()` | Dikirim di satu API berikutnya saja. Pilih di **Berlaku untuk**. Lihat [bedanya](./auth#addautoheader-dan-addheader) |
| **Paralel** | `batch()` | API di dalamnya dikirim bersamaan |
| **Kode** | selain di atas | JavaScript bebas |

Garis di kiri menghubungkan request dengan transaksinya. Tombol di samping judul **Transaksi dan request** menutup atau membuka semua transaksi sekaligus. Setelah diuji, transaksi yang isinya bermasalah menampilkan jumlah request yang gagal, juga saat ditutup.

`if`, `for`, dan `while` di script yang ditulis manual tampil sebagai **Blok** beserta isinya. Bentuk lain, termasuk `if … else`, tampil sebagai **Kode**.

## Mengisi Nilai

- Isian ditulis ke kode saat menekan Enter atau pindah isian (Body: Ctrl+Enter). Esc mengembalikan nilai semula.
- Nilai dinamis ditulis `${session.nama}` untuk hasil extract, atau `${data.nama}` untuk [parameter dan kolom CSV](./variable-sources).
- **Body** berisi object atau JSON, tanpa `${ }`: `{ id: session.orderId, qty: 2 }`.
- Klik **{ }** di isian URL, nilai header, atau Body untuk memilih nilainya tanpa menulis kode: tanggal, nomor unik, angka atau teks acak, UUID, hasil extract, kolom CSV, dan parameter. Contoh hasilnya langsung tampil, dan import-nya ditambahkan sendiri. Di Body, letakkan kursor di nilai yang mau diganti dulu.
- Nama BP, data CSV, dan bagian **Sekali per VU** (`init`) diatur di baris teratas.

## Parameter

Tab **Parameter** di atas daftar langkah berisi semua nilai yang dipakai script, dipisah menurut asalnya:

- **Dideklarasikan**: waktu, teks, CSV, angka acak, nomor VU, dan lainnya. Dibaca lewat `data.nama`.
- **Dari respons**: nilai hasil extract, berikut request asalnya. Dibaca lewat `session.nama`.
- **Milik channel**: isi `parameter.config.js`. Dibaca lewat `parameter.nama`.

Klik **Tambah parameter**, pilih jenisnya, lalu isi. Contoh nilainya langsung tampil. Waktu boleh memakai format sendiri, misalnya `uniqHHMMSS` menjadi `uniq070957`.

- Sesudah script diuji, kolom **Nilai saat uji** menunjukkan nilai yang dipakai di iterasi itu.
- **Dipakai** menunjukkan berapa kali nilainya dibaca. Klik barisnya untuk melihat di langkah mana.
- Mengganti nama parameter ikut mengganti semua pemakaiannya di script.
- Dari tombol **{ }**, centang **Simpan sebagai parameter** supaya nilai yang sama bisa dipakai di beberapa request.

Daftar jenis dan aturannya ada di [Parameter BP](./variable-sources#parameter-bp).

## Menonaktifkan Langkah

Tombol **Nonaktifkan** di kanan atas isian (atau Ctrl+/) membuat satu langkah dilewati tanpa menghapusnya. Mengklik tombol yang sama mengaktifkannya lagi, persis seperti semula. Di file, langkah itu menjadi komentar bertanda `//~` dan `//|`, jadi bisa juga diaktifkan dengan menghapus tandanya:

```js
//~ transaction('BP001_03_Cetak', () => {
//|     api({ url: '/api/cetak' });
//| });
```

Langkah sesudahnya yang memakai hasil extract dari langkah nonaktif akan mendapat nilai kosong.

## Uji Script

Tombol **Uji** menyimpan perubahan, lalu menjalankan script itu dengan satu VU. Panah di sebelahnya membuka pengaturan uji:

| Pengaturan | Fungsi |
|------------|--------|
| **Jumlah iterasi** | 1 sampai 20 |
| **Baris data** | Baris CSV yang dipakai. Bila barisnya berganti tiap iterasi, uji mulai dari baris ini |
| **Jeda antar iterasi** | Dalam detik, sebelum iterasi berikutnya dimulai |
| **Lewati jeda** | `think()` dan `sleep()` tidak ditunggu, supaya uji cepat selesai |
| **Lanjut walau gagal** | Request yang gagal tetap dicatat, tetapi langkah sesudahnya tetap dijalankan |

Pengaturan ini hanya berlaku untuk uji, tidak untuk test di scenario. Sesudah uji:

- Status dan lamanya tampil di tiap langkah, dan isi request serta response ada di panel bawah.
- Bila lebih dari satu iterasi, pilih iterasi yang dilihat di kanan atas panel bawah. Bagian **Sekali per VU** hanya dijalankan di iterasi pertama, kecuali gagal.
- Tab **Variabel** menampilkan isi `session` sesudah request yang dipilih, siapa yang mengisinya, dan isi baris CSV-nya.
- Klik sebuah nilai di response JSON atau header untuk menjadikannya **extract**. Untuk response HTML atau teks, pilih nilainya dengan mouse lalu klik **Buat extract dari pilihan**.
- Tiap extract menampilkan nilai yang didapat saat uji, atau pemberitahuan bila tidak ditemukan.
- Response XML dirapikan. Response HTML bisa dilihat sebagai **Halaman**; JavaScript di dalamnya tidak dijalankan.
- Tab **Transaksi** merangkum semua iterasi: jumlah lolos dan gagal, serta waktu tercepat, rata-rata, dan terlama.
- Tab **Masalah** berisi error dan peringatan dari k6.

## Mencari di Semua Script

Tekan **Ctrl+K** lalu ketik URL, nama variabel, atau potongan kode. Baris yang memuatnya di semua script dan `parameter.config.js` ikut tampil, dan membukanya langsung menuju baris itu.

## Menulis Kode

Tampilan **Kode** membuka langkah yang sedang dipilih di Tree, dan sebaliknya.

| Tombol | Fungsi |
|--------|--------|
| Ctrl+Spasi | Tampilkan saran. Juga muncul sendiri saat mengetik, termasuk isi `session.`, `data.`, dan `parameter.` |
| Enter / Tab | Pakai saran. Import dari framework ditambahkan sendiri |
| Ctrl+F / Ctrl+H | Cari / cari dan ganti. F3 dan Shift+F3 berpindah hasil |
| Ctrl+/ | Jadikan komentar, atau kembalikan |
| Shift+Alt+F | Rapikan indentasi, sama dengan tombol **Rapikan**. Hanya spasi di awal dan akhir baris yang berubah |

Klik **Fungsi** di atas kode untuk melihat semua fungsi framework beserta contohnya. **Sisipkan di kursor** menaruhnya di posisi terakhir kursor.

## Semua Transaksi

**Semua transaksi** di kiri bawah menampilkan transaksi dari seluruh script dalam satu tabel. Klik satu baris untuk membuka langkahnya. Transaksi yang namanya dipakai juga di script lain diberi catatan, karena angkanya akan tergabung bila keduanya dijalankan dalam satu scenario.

## Data CSV

Klik panah di depan nama script lalu pilih file CSV atau `.dat`-nya, atau **Buka data CSV** di pengaturan BP. Isi bisa diketik, ditempel dari Excel, atau diambil dari file lain. Kolom yang dipakai script tetapi tidak ada di CSV ditandai, begitu juga jumlah baris yang kurang dari VU di scenario.

Cara tiap VU memilih barisnya diatur di pengaturan BP, di bawah **Pakai data CSV**: **Ambil baris**, **Ganti baris**, dan **Bila baris habis**. Artinya ada di [Aturan baris CSV](./variable-sources#aturan-baris-csv).

## Channel

Klik nama channel untuk mengisi `parameter.config.js`: alamat dasar (`BASE_URL`), label `CHANNEL`, batas tunggu request (`TIMEOUT`), dan nilai lain yang dipakai bersama lewat `parameter.NAMA`. **Tes koneksi** mencoba alamat itu dari komputer yang menjalankan dashboard.

## Keyboard di Tree

| Tombol | Fungsi |
|--------|--------|
| ↑ ↓ ← → | Pindah, buka, dan tutup cabang |
| Alt+↑ / Alt+↓ | Geser langkah, termasuk keluar masuk transaksi |
| Ctrl+/ | Nonaktifkan atau aktifkan langkah |
| Delete | Hapus langkah |
| Ctrl+S | Simpan |

## Menyimpan

**Simpan** menulis ke `workspace/scripts/<channel>/<bp>/<bp>.js`. `parameter.config.js` dan file CSV contoh ikut dibuat bila belum ada, dan tidak pernah ditimpa. Bila file script berubah di luar dashboard, ada konfirmasi dulu dan isi lamanya disimpan sebagai `.js.bak`.

::: info
Script, data CSV, dan parameter hanya bisa dibuka dan disimpan dari komputer yang menjalankan dashboard, lewat `http://localhost`.
:::
