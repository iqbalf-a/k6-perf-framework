# k6-perf-framework — Project Instructions

## Project Overview
Framework performance/load testing berbasis k6 (Grafana), terinspirasi LoadRunner/VuGen.
Dibuat oleh "ian", semua komentar/docs dalam Bahasa Indonesia.

## Tech Stack
- **Runtime**: k6 (portable binary di `bin/k6.exe`)
- **Backend**: Node.js + Express + DuckDB (CSV parsing)
- **Frontend**: React + Vite + Tailwind CSS + Chart.js
- **Entry Point**: `k6perf.cmd` (batch murni, tanpa PowerShell)

## Commands
```cmd
k6perf run -Scenario <nama> -Mode <mode> -Csv    # Jalankan test
k6perf dashboard -dev                             # Dashboard mode development
k6perf dashboard                                  # Dashboard mode production (perlu build dulu)
k6perf list                                       # List scenario & channel
npm test                                          # Unit test (node --test)
```

## Build & Run
- **Dashboard dev**: `k6perf dashboard -dev` (Vite HMR, langsung dari source)
- **Dashboard prod**: `cd dashboard && npm run build` dulu, baru `k6perf dashboard`
- **Framework**: Zero npm dependency, semua custom (JSONPath, CSV parser)

## Code Conventions
- ES Modules (`import/export`) di seluruh project
- 4-space indent di framework, Tailwind CSS di dashboard
- Naming: `camelCase.js` modul, `PascalCase.js` script BP, `BPxxx_NamaBP` pola nama
- Error handling: `IterationAbortError`, `TransactionAbortError` (mirip `lr_abort` LoadRunner)

## Structure
- `framework/` — Core framework (jarang diubah)
- `workspace/scenarios/` — Definisi skenario
- `workspace/scripts/` — BP scripts per channel
- `dashboard/` — Web UI (React SPA + Express)
  - `server.js`, `routes/runner.js`, `lib/` — backend
  - `lib/users.js`, `lib/presence.js`, `routes/users.js` — akun, sesi login, peran, dan siapa yang online; `reset-password.js` untuk admin yang lupa password
  - `lib/trash.js` — hapus & pulihkan script, CSV, channel, dan scenario; file dipindah ke `.studio/trash`, layarnya di `src/components/Trash.jsx`
  - `lib/machine.js` — keadaan komputer dashboard, tampil di `src/components/ServerStatus.jsx`
  - `shared/scenario.js`, `shared/csv.js` — baca/tulis file scenario & data CSV (dipakai server & UI)
  - `src/modules`, `src/components`, `src/lib` — frontend; warna lewat token di `src/index.css` (terang & gelap memakai susunan yang sama)
  - `src/lib/nav.js` — empat modul `/script`, `/scenario`, `/run`, `/analisa`, dan panduan `/docs`
  - `src/lib/session.js` — pengguna yang sedang login & perannya; hak ditegakkan server di `routes/users.js`
  - `src/lib/runs.js` — status run & uji script yang sedang berjalan, dipakai semua modul
  - `src/lib/useFileDoc.js` — buka, ubah, urungkan, dan simpan satu file `workspace/`
  - `src/lib/compare.js` — aturan penilaian saat membandingkan dua hasil
  - `src/lib/dataRule.js` — membaca & menulis `dataRule` di script, dan menghitung cukup tidaknya baris; aturannya di `framework/data/dataRule.js` (dipakai engine & dashboard)
  - `src/lib/params.js` — parameter BP (`runScript({ params })`): daftar di tab Parameter, baca & tulis kodenya, dan file CSV yang dipakai script. Jenis parameter ada di `framework/data/params.js` (dipakai engine & dashboard); jenis baru: tambahkan juga ke `TYPES` di sini dan isiannya di `src/components/ParamFields.jsx`
  - `src/lib/report.js` — laporan HTML satu file dari modul Analisa (grafik SVG, tanpa file luar)
  - `src/lib/scriptTree.js` — kode script ↔ tree di modul Script; langkah nonaktif = komentar bertanda `//~` / `//|`
  - `src/lib/testResults.js` — hasil uji ↔ langkah script, per iterasi, dan nilai variabelnya
  - `src/lib/jump.js` — buka file tepat di satu baris; `src/lib/pretty.js` — XML dirapikan & HTML sebagai halaman
  - `src/components/Splitter.jsx` — tepi panel yang bisa digeser; ukurannya di localStorage. `Shortcuts.jsx` — daftar shortcut, perbarui bila menambah shortcut
  - `src/components/CodeEditor.jsx`, `src/lib/codeText.js` — editor kode buatan sendiri (warna, saran, cari & ganti). Field baru di framework: tambahkan juga ke `KEYS` di `codeText.js`
  - `src/lib/functions.js` — daftar fungsi framework (saran editor, panel Fungsi, dan pilihan nilai otomatis `{ }`). Fungsi baru di `framework/index.js`: tambahkan di sini
  - UI selalu menulis file biasa di `workspace/`; file yang diedit manual tidak boleh ditimpa tanpa bertanya
  - `dist/` — di-commit; build ulang setiap mengubah `src/`
- `tests/` — Unit test logika murni
- `results/` — Output CSV hasil test
- `.studio/trash/` — File yang dihapus dari dashboard, masih bisa dipulihkan
- `.studio/users.json` — Akun & sesi dashboard (tidak di-commit); selama belum ada, dashboard terbuka tanpa login

## Key API Endpoints
Selain `/api/me`, `/api/login`, dan `/api/setup`, semua butuh login bila login aktif. Peran `pemantau` hanya boleh yang ada di daftar `VIEWER` (`routes/users.js`): endpoint baru otomatis tertutup untuknya.
- `GET /api/me`, `POST /api/login|logout|password` — Akun sendiri
- `POST /api/setup` — Buat admin pertama (hanya dari komputer yang menjalankan dashboard)
- `GET|POST /api/users`, `POST|DELETE /api/users/:id`, `POST /api/users/:id/reset` — Atur pengguna (admin)
- `GET /api/server` — CPU, memori, disk, dan lama menyala komputer dashboard (admin; tanpa login hanya dari komputer itu)
- `GET /api/scenarios` — List scenario files
- `GET /api/scenarios/detail` — List scenario + BP breakdown
- `POST /api/scenarios/:name` — Simpan scenario dari form
- `GET|POST /api/scenarios/:name/source` — Buka & simpan kode scenario apa adanya
- `GET /api/scenarios/:name/check` — Cek kesiapan: k6, script, data CSV, `BASE_URL`
- `GET /api/scripts` — List channel, BP, dan file CSV
- `GET /api/scripts/source`, `POST /api/scripts` — Buka & simpan file script (tanpa login, semua `/api/scripts/*` untuk isi file hanya dari komputer yang menjalankan dashboard)
- `GET|POST /api/scripts/config`, `GET|POST /api/scripts/data` — `parameter.config.js` & data CSV
- `GET /api/scripts/search?q=` — Baris yang memuat teks itu di semua script & `parameter.config.js`
- `GET /api/scripts/transactions` — Semua transaksi dari seluruh script (`listTransactions`)
- `GET|POST /api/trash`, `GET /api/trash/check`, `POST /api/trash/:id/restore` — Yang baru dihapus, hapus, cek pemakaian, dan pulihkan (akses sama dengan isi script)
- `POST /api/scripts/ping` — Tes koneksi ke `BASE_URL`
- `GET /api/bp-catalog` — BP + function yang bisa dipakai di scenario
- `GET /api/results` — List CSV hasil test + ringkasannya
- `POST /api/run` — Jalankan scenario. `queue: true` = masuk antrean bila k6 sedang dipakai (`lib/queue.js`, hanya di memori)
- `DELETE /api/run/queue/:id` — Batalkan dari antrean (pemiliknya atau admin)
- `GET /api/run/live?kind=run|inspect` — Ikuti run via SSE (log, statistik); boleh menyambung kapan saja
- `GET /api/run/status` — Run terakhir, pemiliknya, antrean, siapa yang online, dan `rev` (naik tiap ada file yang disimpan). Ditanya tiap tab tiap 4 detik
- `POST /api/run/stop` — Stop proses k6 (pemilik run atau admin)
- `POST /api/inspect` — Uji satu script dengan 1 VU (`iterations` 1–20, `row` baris CSV, `delay` antar iterasi, `noThink`, `keepGoing`), request/response-nya lewat `/api/run/live?kind=inspect`
- `POST /api/upload`, `POST /api/parse-path` — Muat CSV hasil test
- `POST /api/analyze` — Hitung ulang hasil untuk rentang waktu tertentu

## User Preferences
- Bahasa Indonesia untuk komunikasi
- Dashboard selalu pakai mode `-dev` (tidak perlu build)
- Admin access terbatas, tidak bisa install .exe atau buka PowerShell
