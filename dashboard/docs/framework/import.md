# Import cURL & HAR

[Modul Script](./script-generator) bisa membuat script dari request yang direkam browser, jadi tidak perlu mengetik URL, header, dan body satu per satu. Buka script-nya, klik **Import HAR atau cURL**. Bila script sudah berisi, hasil import ditambahkan di akhir. Untuk script baru dari rekaman, buka channel-nya lalu klik **BP dari HAR**.

| Sumber | Cocok untuk | Token & id disambungkan otomatis |
|--------|-------------|----------------------------------|
| **HAR** | Satu alur penuh: login sampai selesai | Ya |
| **cURL** | Menambah satu atau beberapa API | Tidak, karena cURL tidak memuat response |

Rekaman diproses di browser dan tidak dikirim ke server dashboard.

## Merekam HAR

1. Buka DevTools (F12) → tab **Network**, centang **Preserve log**, lalu kosongkan daftarnya.
2. Jalankan alur bisnisnya dari login. Beri jeda sebentar sebelum tiap klik: jeda minimal 1 detik memisahkan transaksi.
3. Ekspor lewat tombol unduh di toolbar Network.

::: warning
Chrome secara default mengekspor HAR "sanitized", tanpa header `Authorization` dan `Cookie`. Aktifkan **Settings → Preferences → Network → Allow to generate HAR with sensitive data**, lalu pilih ekspor **with sensitive data**. File itu berisi token dan password: jangan di-commit atau dibagikan.
:::

## Menyalin cURL

Klik kanan request di tab Network → **Copy → Copy as cURL (cmd)** atau **(bash)**. Keduanya bisa ditempel, juga beberapa perintah sekaligus. Format PowerShell tidak didukung.

## Yang Dikerjakan Otomatis

- Gambar, CSS, JS, dan preflight dibuang. Situs lain (mis. analytics) dan request yang gagal tidak dicentang.
- Request dikelompokkan jadi transaksi berdasarkan jeda, dan jedanya jadi think time (maksimal 30 detik).
- **Nilai dinamis** dari response JSON atau header, seperti token dan id, menjadi `extract` + `session.xxx`, setara correlation di VuGen. Periksa daftarnya sebelum import; hapus centang bila hanya kebetulan sama.
- Status selain 200 (mis. 201) masuk ke `expectedStatus`. Redirect digabung karena k6 mengikutinya sendiri.
- Header buatan browser (`User-Agent`, `Cookie`, `Origin`, `sec-*`, …) dibuang. Cookie ditangani k6 selama login ikut direkam.

## Setelah Import

1. Klik **Simpan**. Untuk channel baru, `parameter.config.js` dibuat otomatis dengan `BASE_URL` dari rekaman.
2. Ganti nilai rahasia yang disebut di peringatan, mis. password, dengan [data CSV](./variable-sources).
3. Tambahkan `expectBody` pada API yang membalas 200 walau gagal, lihat [Referensi Scripting](./referensi).
4. Klik **Uji** sebelum load test.

## Yang Perlu Dikerjakan Manual

- Nilai dari HTML (mis. input tersembunyi): uji scriptnya, lalu pilih nilainya di response untuk membuat extract.
- Nilai dari cookie (mis. `XSRF-TOKEN`).
- Nilai yang dihitung di browser: signature, enkripsi, timestamp.
- Isi file yang diunggah: ganti dengan `http.file()`.
- Server yang memeriksa header `Origin` atau `Referer`: tambahkan lagi header-nya.
