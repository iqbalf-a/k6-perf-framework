# Referensi Scripting

Ringkasan semua yang bisa dipakai di script BP. Semuanya di-import dari `framework/index.js`.

## Bentuk Script

```js
import { runScript, transaction, api, addAutoHeader, think } from '../../../../framework/index.js';
import { parameter } from '../parameter.config.js';

export function BP001_Transfer() {
    runScript({ name: 'BP001', parameter,
        init: (data, session) => {                    // sekali per VU
            transaction('BP001_00_Login', () => {
                api({ url: '/api/login', method: 'POST', body: { user: 'a', pass: 'b' },
                      extract: [{ name: 'token', type: 'jsonpath', path: '$.data.token' }] });
            });
            addAutoHeader('Authorization', `Bearer ${session.token}`);
        },
        fn: (data, session) => {                      // tiap iterasi
            transaction('BP001_01_Transfer', () => {
                api({ url: '/api/transfer', method: 'POST', body: { amount: 10000 },
                      expectBody: (json) => json.status === '00' });
            });
            think(1, 3);
        },
    });
}
```

## runScript

| Opsi | Wajib | Keterangan |
|------|-------|------------|
| `name` | ya | Nama BP, muncul di pesan error |
| `fn(data, session)` | ya | Flow bisnis, dijalankan tiap iterasi |
| `init(data, session)` | | Dijalankan sekali per VU sebelum iterasi pertama, setara `vuser_init` |
| `parameter` | | Object dari `parameter.config.js`. `BASE_URL`, `CHANNEL`, dan `TIMEOUT` (batas tunggu tiap request, dalam detik) dibaca dari sini |
| `dataset` | | Hasil `loadCSV()`. Jangan ditulis bila BP tidak butuh CSV |
| `params` | | Parameter BP: waktu, teks, CSV, angka acak, nomor VU, dan lainnya, dibaca lewat `data.nama`. Lihat [Parameter BP](./variable-sources#parameter-bp) |
| `dataRule` | | Cara memilih baris CSV. Lihat [Aturan baris CSV](./variable-sources#aturan-baris-csv). Tanpa ini tiap VU memakai satu baris terus |

### Login sekali dengan init

Tanpa `init`, login di dalam `fn` terulang di setiap iterasi. Pakai `init` bila login bukan bagian dari beban yang ingin diukur.

- Session, auto-header, dan cookie hasil `init` dipulihkan di awal tiap iterasi. Nilai yang ditambahkan `fn` ke session tidak terbawa ke iterasi berikutnya.
- Bila `init` gagal, iterasi berhenti dan `init` dicoba lagi di iterasi berikutnya.
- Bila ada response 401 (token kedaluwarsa), `init` dijalankan ulang di iterasi berikutnya.
- Cookie dipulihkan untuk server yang diakses selama `init`. Cookie yang dipakai bersama antar-subdomain perlu dikirim manual.

Tanpa `init`, isi session tetap ada antar iterasi seperti sebelumnya.

## api

| Field | Default | Keterangan |
|-------|---------|------------|
| `url` | | Diawali `/` → otomatis ditambah `parameter.BASE_URL`. URL lengkap juga bisa |
| `name` | path dari `url` | Nama di laporan. Id di path (UUID atau minimal 5 digit) otomatis ditulis `{id}` |
| `method` | `GET` | |
| `body` | | Object → dikirim sebagai JSON. Dengan header `Content-Type: application/x-www-form-urlencoded`, object dikirim sebagai form. String dikirim apa adanya |
| `headers` | | Tambahan untuk request ini saja |
| `excludeHeaders` | | Array nama auto-header yang tidak dikirim di request ini |
| `expectedStatus` | `200` | Angka atau array |
| `timeout` | | Batas tunggu dalam detik, mis. `10`. Lewat dari itu request dihentikan dan dicatat gagal. Default: `parameter.TIMEOUT`, atau 60 |
| `expectBody` | | Isi response yang diharapkan, lihat di bawah |
| `extract` | | Lihat [Extract & Batch](./extract-batch) |
| `transaction` | transaksi yang berjalan | Tidak perlu diisi bila `api()` ada di dalam `transaction()` |
| `debug` | `false` | Cetak request dan response ini ke log |

### expectBody

Banyak API membalas `200 OK` walau transaksinya ditolak. Dengan `expectBody`, response seperti itu dicatat gagal.

```js
api({ url: '/api/transfer', expectBody: '"status":"00"' });                // memuat teks
api({ url: '/api/transfer', expectBody: /"status":\s*"0[01]"/ });          // cocok dengan pola
api({ url: '/api/transfer', expectBody: (json) => json.data.saldo > 0 });  // aturan sendiri
```

Kegagalannya terlihat di tabel **Transactions** dan **Checks** ("isi response sesuai"). Tabel **APIs** dan metric `http_req_failed` hanya menilai status HTTP.

## Fungsi Lain

| Fungsi | Keterangan |
|--------|------------|
| `transaction(nama, fn)` | Satu transaksi; API gagal di dalamnya menghentikan iterasi |
| `batch(fn)` | Kirim semua `api()` di dalamnya secara paralel |
| `think(2)` / `think(1, 3)` | Jeda tetap / acak (detik) |
| `addAutoHeader(k, v)` | Header di semua request sesudahnya. Dihentikan dengan `deleteAutoHeader(k)` atau `clearAutoHeaders()` |
| `addHeader(k, v)` | Header di satu request berikutnya saja. Lihat [bedanya](./auth#addautoheader-dan-addheader) |
| `basicAuth(user, pass)` | Nilai base64 untuk Basic Auth |
| `uuid()` | UUID v4, mis. untuk `X-Request-Id` |
| `uniqueNumber('REF')` | Nomor 16 digit yang tidak berulang di semua VU dan antar run. Awalan boleh kosong |
| `randomInt(1, 10)` | Bilangan bulat acak, 10 ikut |
| `randomItem(['a', 'b'])` | Satu isi array secara acak |
| `randomString(8)` | Huruf kecil dan angka acak |
| `today()`, `yesterday()`, `daysAgo(n)`, `daysAhead(n)`, … | Tanggal dengan [format bebas](./variable-sources#format-waktu), lihat `framework/utils/dateHelper.js` |
| `throw new IterationAbortError('alasan')` | Hentikan iterasi ini |
