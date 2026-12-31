# Tambah Channel Baru

Lewat dashboard: di modul **Script** klik **+**, isi nama channel baru dan BP pertamanya, lalu **Simpan**. Foldernya dibuat sendiri; isi alamatnya dengan mengklik nama channel. Cara manualnya di bawah ini.

## 1. Buat Folder Project

```
workspace/scripts/NamaProject/
└── parameter.config.js   ← salin dari workspace/scripts/_template/parameter.config.js
```

## 2. Isi parameter.config.js

```js
export const parameter = {
    BASE_URL : 'https://your-server.com',
    CHANNEL  : 'NamaProject',   // label group di Grafana
};
```

`CHANNEL` bersifat opsional. Jika tidak di-set, tag group otomatis menggunakan `'default'`.

## 3. Buat Scenario File

Susun di modul **Scenario** lalu klik **Simpan**. Secara manual: salin `workspace/scenarios/scenario_template.js` → `workspace/scenarios/scenario_namaproject.js`, lalu daftarkan BP:

```js
import { BPxxx_NamaBP } from '../scripts/NamaProject/BPxxx_NamaBP/BPxxx_NamaBP.js';

const bpList = [
    { name: 'BPxxx', users: 5, fn: BPxxx_NamaBP, thinkTime: 1 },
];
```

## 4. Jalankan

```bat
k6perf run -Mode loadtest -Scenario scenario_namaproject
```

## Menggunakan CHANNEL

`CHANNEL` menjadi tag `group` di semua metric — format `::NamaProject`. Di Grafana, variable **Group** memfilter metric per project.

```js
// parameter.config.js dengan CHANNEL
export const parameter = {
    BASE_URL : 'https://server-a.com',
    CHANNEL  : 'ProjectA',
};

// Tag yang dikirim: group = "::ProjectA"
```
