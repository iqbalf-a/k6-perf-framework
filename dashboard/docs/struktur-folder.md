# Struktur Folder

```
k6-perf-framework/
│
├── bin/
│   └── k6.exe                    # runtime k6 (portable, tidak di-commit)
│
├── k6perf.cmd                    # ★ Entry point (CMD): run / list / dashboard
├── run.bat                       # Shim nama lama (deprecated) → k6perf
│
├── framework/                    # Inti framework — jangan ubah kecuali perlu
│   ├── index.js                  # ★ BARREL — satu titik import semua API
│   ├── core/
│   │   ├── config.js             # createOptions(), dispatchVu(), distributeVus()
│   │   ├── loadModel.js          # Hitungan alokasi VU & ramp (dipakai juga dashboard)
│   │   ├── runScript.js          # Entry point BP
│   │   ├── session.js            # Per-VU key-value store
│   │   ├── vuContext.js          # Mapping VU → user index
│   │   ├── metrics.js            # Custom metrics: api_duration, trx_duration
│   │   └── think.js              # Jeda berpikir user
│   │
│   ├── http/
│   │   ├── api.js                # Satu request
│   │   ├── request.js            # Proses request/response, dipakai api() & batch()
│   │   ├── batch.js              # Paralel request — batch(() => { api(); api(); })
│   │   ├── _batchState.js        # Queue per-VU untuk batch (internal)
│   │   ├── _trxState.js          # Transaksi yang sedang berjalan (internal)
│   │   ├── inspect.js            # Data untuk tombol Uji di dashboard
│   │   ├── headers.js            # Auto-header per VU
│   │   ├── extract.js            # Ekstrak nilai dari response (jsonpath/header/regex/boundary)
│   │   └── transaction.js        # Grouping + TPS metrics (pass/fail) + IterationAbortError
│   │
│   ├── auth/basicAuth.js         # basicAuth(username, password) → base64
│   ├── data/
│   │   ├── csvLoader.js          # Load CSV → SharedArray (cached)
│   │   ├── dataRule.js           # Aturan pengambilan baris: unique, sequential, random
│   │   └── userProvider.js       # Baris untuk VU & iterasi yang sedang berjalan
│   ├── utils/
│   │   ├── csv.js                # Parser CSV
│   │   ├── dateHelper.js         # today(), daysAgo(), year, dll
│   │   ├── redact.js             # Samarkan password/token di log
│   │   ├── random.js             # uuid(), randomInt(), randomItem(), randomString()
│   │   ├── expectBody.js         # Cocokkan isi response
│   │   ├── boundary.js           # Teks di antara dua batas (LB/RB)
│   │   ├── timeout.js            # Batas tunggu request
│   │   ├── changes.js            # Perubahan session antar request, untuk tombol Uji
│   │   ├── stablePath.js         # /orders/100234 → /orders/{id} untuk tag & nama check
│   │   ├── watchColumns.js       # Deteksi kolom CSV yang tidak ada
│   │   └── jsonpath.js           # helper jsonpath
│   └── observability/
│       ├── loki.js                  # pushLoki() — kirim log error ke Loki
│       ├── prometheus.env           # config remote write (host & trend stats)
│       ├── k6-perf-framework_grafana.json
│       ├── k6-perf-framework_loki.yml
│       └── k6-perf-framework_prometheus.yml
│
├── workspace/                    # ★ Edit di sini
│   ├── scenarios/
│   │   ├── scenario_template.js
│   │   └── scenario_example.js
│   └── scripts/
│       ├── _template/
│       │   ├── parameter.config.js
│       │   ├── TransactionGeneral/
│       │   │   ├── index.js
│       │   │   ├── Login.js
│       │   │   └── Logout.js
│       │   └── BPxxx_NamaBP/
│       │       ├── BPxxx_NamaBP.js
│       │       └── BPxxx_data.csv    # opsional
│       └── _exampleChannel/
│           ├── parameter.config.js
│           └── PizzaOrder/
│               ├── PizzaOrder.js
│               └── PizzaOrder_data.csv
│
├── results/                      # Output CSV test (dibuat otomatis)
├── .studio/                      # Akun dashboard bila login diaktifkan, dan file yang baru dihapus (trash/)
│
├── tests/                        # Unit test — jalankan: npm test
│
└── dashboard/                    # Web dashboard: analisa CSV, docs, generator
    ├── server.js                 # Express: upload, analisa, docs
    ├── routes/runner.js          # Endpoint scenario, run, stop, inspect
    ├── lib/                      # Analisa CSV (DuckDB), proses k6, log & statistik live
    ├── shared/scenario.js        # Baca/tulis file scenario (server & UI)
    ├── docs/                     # Source dokumentasi (Markdown)
    ├── src/                      # React app: pages/, components/, lib/
    └── dist/                     # Hasil build (di-commit)
```

::: tip
Folder `framework/` adalah inti — cukup import lewat `framework/index.js`.
Semua kustomisasi dilakukan di `workspace/`. Folder `dashboard/` adalah tooling
standalone (Node.js) yang tidak dieksekusi oleh k6.
:::

## Import dari framework

Semua API tersedia dari satu barrel:

```js
import {
    runScript, transaction, api, batch, addAutoHeader, loadCSV,
} from '../../../../framework/index.js';   // dari file BP
```

Untuk scenario:

```js
import { MODE, createOptions, dispatchVu, setBpList } from '../../framework/index.js';
```
