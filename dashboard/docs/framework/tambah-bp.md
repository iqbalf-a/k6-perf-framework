# Tambah BP Baru

Halaman ini menjelaskan cara manual. Lewat dashboard lebih cepat: susun di [modul Script](./script-generator), atau rekam dari browser dengan [Import cURL & HAR](./import).

## 1. Buat Folder BP

Salin template ke folder project:

```
workspace/scripts/NamaProject/BPxxx_NamaBP/
├── BPxxx_NamaBP.js    ← salin dari workspace/scripts/_template/BPxxx_NamaBP/
└── BPxxx_data.csv     ← opsional, hapus bila BP tidak butuh data CSV
```

## 2. Isi Script BP

```js
import { sleep } from 'k6';
import {
    runScript, transaction, api,
} from '../../../../framework/index.js';
import { parameter } from '../parameter.config.js';

export function BPxxx_NamaBP() {
    runScript({ name: 'BPxxx', parameter, fn: (data, session) => {
        transaction('BPxxx_01_NamaTransaksi', () => {
            api({
                name       : '01_01_nama-endpoint',
                url        : '/path/to/endpoint',
                method     : 'POST',
                body       : { key: 'value' },
            });
        });
        sleep(1);
    }});
}
```

### Butuh data berbeda per VU?

Tambahkan `loadCSV` dan `dataset`, lalu baca kolomnya lewat `data`:

```js
import { runScript, loadCSV, transaction, api } from '../../../../framework/index.js';

const dataset = loadCSV(import.meta.resolve('./BPxxx_data.csv'));

export function BPxxx_NamaBP() {
    runScript({ dataset, name: 'BPxxx', parameter, fn: (data, session) => {
        // data.userName, data.password, ... = kolom di header CSV
    }});
}
```

| Kondisi | Perilaku |
|---------|----------|
| `dataset` tidak ditulis | BP jalan tanpa CSV. Jumlah VU tidak dibatasi jumlah baris |
| `dataset` tidak ditulis, tapi script membaca `data.xxx` | Test dihentikan dengan pesan yang menyebut kolomnya |
| Script membaca kolom yang tidak ada di CSV (mis. salah ketik) | Peringatan di log, sekali per VU untuk tiap kolom; test tetap jalan dan nilainya `undefined` |
| File CSV kosong / hanya header | Test tidak dimulai |
| Baris CSV kurang dari VU (`loadtest`/`stress`) | Test dihentikan |
| Butuh tanggal, nomor referensi, atau nilai acak | Tambahkan [`params`](./variable-sources#parameter-bp), tanpa CSV |
| Butuh baris baru tiap iterasi, atau data sekali pakai | Tambahkan [`dataRule`](./variable-sources#aturan-baris-csv) |

Untuk kolom yang memang opsional, cek dulu dengan `'kodePromo' in data` supaya peringatannya tidak muncul.

Semua opsi `api()` dan `runScript()` ada di [Referensi Scripting](./referensi).

## 3. Daftarkan di Scenario

```js
// workspace/scenarios/scenario_myproject.js
import { BPxxx_NamaBP } from '../scripts/NamaProject/BPxxx_NamaBP/BPxxx_NamaBP.js';

const bpList = [
    { name: 'BPxxx', users: 5, fn: BPxxx_NamaBP, thinkTime: 1 },
];
```

Selesai. Tidak perlu ubah file lain.

## Distribusi VU

```
bpList = [{ BP001, users: 5 }, { BP002, users: 3 }]

VU 1–5  → BP001  (user index 0–4 → baris CSV 1–5)
VU 6–8  → BP002  (user index 0–2 → baris CSV 1–3)
```

::: tip
Berlaku untuk BP yang memakai CSV. Setiap VU mendapat baris CSV yang sama di setiap iterasi, kecuali [aturannya](./variable-sources#aturan-baris-csv) diubah.
:::
