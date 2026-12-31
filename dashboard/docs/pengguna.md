# Pengguna dan Peran

Satu dashboard bisa dipakai bersama satu tim. Tiap orang masuk dengan akunnya sendiri, semua melihat test yang sedang berjalan, dan admin mengatur siapa boleh apa.

Selama belum ada pengguna, login tidak aktif dan dashboard terbuka seperti dipakai sendiri.

## Mengaktifkan login

1. Di komputer yang menjalankan dashboard, buka `http://localhost:3000/pengguna` (ikon pengguna di kanan atas).
2. Isi nama, username, dan password untuk admin pertama.
3. Klik **Aktifkan login**. Sejak itu semua orang harus masuk.

Admin pertama hanya bisa dibuat dari komputer itu, supaya orang lain di jaringan tidak bisa mendahului.

## Menambah orang

Klik foto inisialmu di kanan atas, lalu **Atur pengguna** dan **Tambah pengguna**. Dashboard membuatkan password sementara yang hanya tampil sekali. Berikan ke orangnya bersama alamat dashboard, mis. `http://10.0.0.5:3000`. Saat pertama masuk, ia diminta membuat password sendiri.

## Peran

| | Admin | Penguji | Pemantau |
|---|---|---|---|
| Melihat test yang berjalan dan hasilnya | Ya | Ya | Ya |
| Membuat script, data CSV, dan scenario | Ya | Ya | Tidak |
| Menjalankan test dan uji script | Ya | Ya | Tidak |
| Menghentikan test, membatalkan antrean | Milik siapa pun | Miliknya sendiri | Tidak |
| Mengatur pengguna | Ya | Tidak | Tidak |

Log dari test yang dijalankan dengan **Debug request** tidak ditampilkan ke Pemantau, karena bisa berisi password dan token.

::: tip
Script dijalankan k6 di komputer dashboard dan bisa membaca file di sana. Beri peran Penguji hanya ke orang yang kamu percaya.
:::

## Bekerja bersamaan

- **Test yang berjalan** tampil di baris atas semua orang, lengkap dengan nama yang menjalankan. Klik untuk mengikuti angkanya.
- **Satu test pada satu waktu.** Dua test bersamaan di satu komputer akan saling mengganggu angkanya. Bila ada yang sedang berjalan, testmu masuk [antrean](./cara-run) dan mulai sendiri saat gilirannya.
- **Orang yang online** dan layar yang sedang dibuka terlihat di menu akun.
- **Membuka file yang sama.** Baris bawah menampilkan siapa yang juga membukanya. Perubahan yang sudah disimpan orang lain langsung muncul; bila kamu sendiri sedang mengedit, ada konfirmasi sebelum versi orang itu ditimpa.
- **Hasil test** mencatat siapa yang menjalankannya.

## Mengubah akun

Di halaman Pengguna, admin bisa mengganti nama dan peran, mematikan **Boleh masuk**, membuatkan password sementara baru, atau menghapus akun. Semuanya langsung berlaku, termasuk untuk orang yang sedang membuka dashboard. Selalu tersisa minimal satu admin yang aktif.

Password sendiri diganti lewat menu akun. Perangkat lain dengan akun yang sama akan diminta masuk lagi. Login bertahan 7 hari.

## Keadaan komputer

Halaman Pengguna juga menampilkan CPU, memori, sisa disk, dan lama dashboard menyala. k6 berjalan di komputer yang sama, jadi bila CPU atau memorinya hampir habis, response time bisa tercatat lebih lambat dari sebenarnya. Hanya admin yang melihatnya; sebelum login aktif, hanya dari komputer dashboard.

## Lupa password

Minta admin melakukan **Reset password**. Bila satu-satunya admin yang lupa, jalankan di komputer dashboard:

```bat
node dashboard\reset-password.js namauser
```

## Yang perlu diketahui

- Akun disimpan di `.studio/users.json` dan tidak ikut di-commit. Password disimpan sebagai hash. Menghapus file itu mematikan login dan menghapus semua akun.
- Setelah 5 kali salah password, username itu harus menunggu 1 menit di komputer yang sama.
- Dashboard memakai HTTP biasa, jadi password lewat jaringan tanpa enkripsi. Pakai hanya di jaringan yang dipercaya, dan jangan pakai password yang sama dengan akun lain.
- Test yang dijalankan lewat `k6perf run` di terminal tidak terlihat di sini sampai CSV-nya muncul di Analisa.
