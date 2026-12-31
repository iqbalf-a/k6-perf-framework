# Menangani Transaksi Gagal

## Behavior Otomatis

Bila ada API yang merespons selain status yang diharapkan (default **200**), framework secara otomatis:

1. **Stop** — API-API berikutnya dalam transaksi yang sama tidak dieksekusi.
2. **Catat fail** — `trx_count_fail` dan `trx_duration_fail` direkam dengan tag transaksi.
3. **Exit iterasi** — `IterationAbortError` dilempar; iterasi VU langsung selesai.
4. **Log error** — pesan dicetak ke console (dan dikirim ke Loki bila `LOKI_URL` di-set).
5. **Reset header** — `clearAutoHeaders()` dipanggil di `finally`.

Di dalam `batch()`, semua response diproses dulu; bila ada satu saja yang gagal, transaksinya dicatat fail dan iterasi berhenti.

Pola ini setara dengan `lr_exit(LR_EXIT_ITERATION_AND_CONTINUE, ...)` di LoadRunner.

```js
export function BPxxx_NamaBP() {
    runScript({ dataset, name: 'BPxxx', parameter, fn: (data, session) => {

        transaction('BPxxx_01_Login', () => {
            api({ ... });
        });
        sleep(1);

        // Baris ini hanya dieksekusi jika Login sukses
        // Jika Login gagal → iterasi sudah selesai di atas
        transaction('BPxxx_02_GetData', () => {
            api({ ... });
        });

    }});
}
```

## Status Sukses Selain 200

Untuk API yang memang membalas status lain (mis. `201 Created`), isi `expectedStatus` — angka atau array:

```js
api({ name: '01_02_/api/orders', url: '/api/orders', method: 'POST', body, expectedStatus: 201 });
api({ name: '01_03_/api/cart',   url: '/api/cart',   expectedStatus: [200, 204] });
```

Tag `expected_response` dan metric `http_req_failed` bawaan k6 mengikuti aturan yang sama, jadi angka error di k6 Dashboard dan Grafana selaras dengan check.

## Status 200 tapi Isinya Error

Pakai `expectBody` supaya response seperti `{"status":"99"}` dicatat gagal:

```js
api({ name: '01_04_/api/transfer', url: '/api/transfer', method: 'POST', body, expectBody: (json) => json.status === '00' });
```

Lihat [Referensi Scripting](./referensi) untuk bentuk lainnya.

## Stop Manual dengan IterationAbortError

Hentikan iterasi secara eksplisit dengan melempar `IterationAbortError` — berguna untuk validasi kondisi bisnis sebelum flow dimulai.

```js
import { IterationAbortError } from '../../../../framework/index.js';

export function BPxxx_NamaBP() {
    runScript({ dataset, name: 'BPxxx', parameter, fn: (data, session) => {

        if (!data.companyId) {
            throw new IterationAbortError('companyId kosong — skip iterasi');
        }

        transaction('BPxxx_01_Login', () => { api({ ... }); });

    }});
}
```

Output di console:

```
[BPxxx_NamaBP] iterasi dibatalkan — transaksi gagal: companyId kosong — skip iterasi
```

`clearAutoHeaders()` tetap dipanggil otomatis di `finally`, iterasi berikutnya mulai dari header bersih.
