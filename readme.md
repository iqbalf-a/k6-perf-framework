# k6-perf-framework

Framework k6 untuk **load testing multi-BP (Business Process)** — reusable, multi-channel, gaya VuGen/LoadRunner (transaction, extract, batch, data CSV per-VU).

> oleh **ian**

---

## Struktur

```
k6-perf-framework/
├── bin/k6.exe          # runtime k6 (portable, tidak di-commit)
├── k6perf.cmd          # ★ ENTRY POINT (run / list / dashboard) — jalankan dari CMD
├── run.bat             # shim nama lama (deprecated) → k6perf
│
├── framework/          # inti framework — jarang diubah
│   └── index.js        # barrel: satu titik import semua API
│
├── workspace/          # ★ AREA KERJA — edit di sini
│   ├── scenarios/      # definisi skenario test
│   └── scripts/        # script BP per channel
│
├── results/            # output CSV (dibuat otomatis)
│
└── dashboard/          # web dashboard: analisa hasil, docs, generator
    └── docs/
```

## Quickstart

Jalankan semua perintah dari **CMD** (Command Prompt), di folder repo ini.

```bat
:: 1. Download k6.exe dari https://github.com/grafana/k6/releases
::    Letakkan di bin\k6.exe (tidak di-commit di repo ini)
bin\k6.exe version

:: 2. Install dependencies
npm install
cd dashboard && npm install && cd ..

:: 3. Jalankan contoh scenario (QuickPizza API publik)
k6perf run -Scenario scenario_example -Mode testhit
```

## Command

```bat
k6perf run  -Scenario <nama> -Mode <mode> [-Vus N] [-Iterations N] [-Debug] [-Dashboard] [-Csv] [-Prometheus]
k6perf list                 :: daftar scenario & channel
k6perf dashboard            :: web dashboard di http://localhost:3000
k6perf help
```

| Parameter | Default | Keterangan |
|-----------|---------|------------|
| `-Mode` | `testhit` | `testhit` / `loadtest` / `stress` / `spike` |
| `-Scenario` | `scenario_template` | Nama file di `workspace\scenarios\` (tanpa `.js`) |
| `-Vus` | sesuai mode | Jumlah VU (`testhit` 1, `spike` 50; pada scenario `percent` menggantikan `totalVus`) |
| `-Iterations` | `1` | Total iterasi (mode `testhit`) |
| `-Debug` | off | `--http-debug=full` |
| `-Dashboard` | off | k6 web dashboard (`localhost:5665`) |
| `-Csv` | off | Export hasil ke `results\<testid>.csv` |
| `-Prometheus` | off | Kirim metric via remote write ke Prometheus/Grafana (alias `-Prom`) |

> Nama parameter tidak case-sensitive — `-Scenario` sama dengan `-scenario`.

### Contoh

```bat
:: Smoke test cepat — 1 hit ke contoh QuickPizza (validasi script jalan)
k6perf run -Scenario scenario_example -Mode testhit

:: testhit custom — 3 VU, 5 iterasi
k6perf run -Scenario scenario_example -Mode testhit -Vus 3 -Iterations 5

:: Load test + export CSV (untuk dianalisa di dashboard)
k6perf run -Scenario scenario_myproject -Mode loadtest -Csv

:: Stress test
k6perf run -Scenario scenario_myproject -Mode stress -Csv

:: Spike — langsung banyak VU sekaligus
k6perf run -Scenario scenario_myproject -Mode spike -Vus 100

:: Debug — tampilkan HTTP request/response penuh
k6perf run -Scenario scenario_example -Mode testhit -Debug

:: k6 web dashboard live (buka http://localhost:5665) + CSV
k6perf run -Scenario scenario_myproject -Mode loadtest -Dashboard -Csv

:: Kirim metric real-time ke Prometheus/Grafana
k6perf run -Scenario scenario_myproject -Mode loadtest -Prometheus

:: Lihat scenario & channel yang tersedia
k6perf list

:: Jalankan web dashboard (script, scenario, run, analisa) di http://localhost:3000
k6perf dashboard
```

## Observability — Prometheus + Grafana

Selain CSV + web dashboard bawaan, metric test bisa dikirim **real-time** ke stack Grafana:

- **Prometheus** — menerima & menyimpan metric k6 lewat *remote write* (RPS, TPS, latency, error rate, dst).
- **Grafana** — memvisualkan metric dari Prometheus jadi panel/grafik. Error log ditampung **Loki**.

Alur: **k6 → Prometheus (remote write) → Grafana**  ( + **k6 → Loki** untuk log error ).

### Cara pakai

Cukup tambah flag `-Prometheus` (alias `-Prom`) — **tidak perlu mengedit file apa pun**:

```bat
k6perf run -Scenario scenario_myproject -Mode loadtest -Prometheus
```

Host tujuan & trend stats diatur di **`framework/observability/prometheus.env`** (satu sumber untuk CLI & dashboard). Default `http://localhost:9090/api/v1/write` — cukup ubah host di file itu bila Prometheus bukan di localhost:

```
# framework/observability/prometheus.env
K6_PROMETHEUS_RW_SERVER_URL=http://<prometheus-host>:9090/api/v1/write
K6_PROMETHEUS_RW_TREND_STATS=p(90),p(95),p(99),min,max,avg
```

> Env yang di-`set` manual sebelum run tetap diprioritaskan. Dari **web dashboard** juga bisa: di modul **Run**, centang **Kirim ke Prometheus**.

### Setup singkat

1. **Prometheus** — jalankan dengan `--web.enable-remote-write-receiver`. Config server contoh: `framework/observability/k6-perf-framework_prometheus.yml`; host remote-write diatur di `framework/observability/prometheus.env`.
2. **Grafana** — import dashboard `framework/observability/k6-perf-framework_grafana.json`.
3. **Loki** (opsional, untuk error log) — config `framework/observability/k6-perf-framework_loki.yml`; aktifkan dengan `set LOKI_URL=http://<host>:3100` sebelum run.

Panduan lengkap: web dashboard → ikon buku → **Pemantauan → Grafana Stack** (`dashboard/docs/observability/grafana.md`).

## File Runner

| File | Untuk apa |
|------|-----------|
| **`k6perf.cmd`** | ★ Runner utama (batch). Semua perintah (`run`, `list`, `dashboard`, `help`) ada di sini. Memanggil `node` & `k6.exe` langsung. |
| **`run.bat`** | Nama entry point **lama** (deprecated). Hanya meneruskan ke `k6perf run`. |

Ketik **`k6perf`** (tanpa ekstensi) — CMD otomatis memakai `k6perf.cmd`. Untuk pemakaian baru cukup `k6perf`; `run.bat` hanya untuk kompatibilitas dan akan dihapus di masa depan.

## Dashboard & Dokumentasi

```bat
k6perf dashboard
```

Buka **http://localhost:3000** — satu aplikasi dengan empat modul: `/script` (script, data CSV, channel), `/scenario`, `/run`, dan `/analisa`, plus panduan di `/docs`. Semuanya menulis file biasa di `workspace/`, jadi tetap bisa diedit langsung. Baca Markdown-nya langsung di [`dashboard/docs/`](dashboard/docs/).

**Mode dev vs produksi:**
- `k6perf dashboard` memakai hasil build di `dashboard\dist\` yang sudah ikut di repo.
- `k6perf dashboard -Dev` menjalankan langsung dari source (Vite HMR).
- Setelah mengubah `dashboard/src`, build ulang: `cd dashboard && npm run build`, lalu commit `dist`.

> Dashboard bisa dibuka dari jaringan lokal. Untuk dipakai bersama tim, aktifkan login dari ikon pengguna di kanan atas: tiap orang punya akun dan peran, dan semua melihat test yang sedang berjalan ([panduan](dashboard/docs/pengguna.md)). Untuk dipakai sendiri, batasi ke mesin sendiri dengan `set HOST=127.0.0.1` sebelum `k6perf dashboard`.

## Test

```bat
npm test
```

Unit test logika framework & dashboard (`tests/`), tanpa dependency tambahan.
