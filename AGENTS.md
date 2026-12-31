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
  - `shared/scenario.js` — baca/tulis file scenario (dipakai server & UI)
  - `src/pages`, `src/components`, `src/lib` — frontend; warna lewat token di `src/index.css`
  - `src/lib/nav.js` — tiga halaman: `/run`, `/tools`, `/docs`
  - `src/lib/compare.js` — aturan penilaian halaman Bandingkan
  - `src/lib/scriptTree.js` — kode script ↔ tree di Script Generator
  - `dist/` — di-commit; build ulang setiap mengubah `src/`
- `tests/` — Unit test logika murni
- `results/` — Output CSV hasil test

## Key API Endpoints
- `GET /api/scenarios` — List scenario files
- `GET /api/scenarios/detail` — List scenario + BP breakdown
- `POST /api/scenarios/:name` — Simpan scenario
- `GET /api/scripts` — List channel & BP
- `GET /api/scripts/source`, `POST /api/scripts` — Buka & simpan file script (hanya dari komputer yang menjalankan dashboard)
- `GET /api/bp-catalog` — BP + function yang bisa dipakai di scenario
- `GET /api/results` — List CSV hasil test
- `POST /api/run` — Jalankan scenario
- `GET /api/run/live?kind=run|inspect` — Ikuti run via SSE (log, statistik); boleh menyambung kapan saja
- `GET /api/run/status` — Run terakhir & apakah masih berjalan
- `POST /api/run/stop` — Stop proses k6
- `POST /api/inspect` — Jalankan 1 iterasi, request/response-nya lewat `/api/run/live?kind=inspect`
- `POST /api/upload`, `POST /api/parse-path` — Muat CSV hasil test
- `POST /api/analyze` — Hitung ulang hasil untuk rentang waktu tertentu

## User Preferences
- Bahasa Indonesia untuk komunikasi
- Dashboard selalu pakai mode `-dev` (tidak perlu build)
- Admin access terbatas, tidak bisa install .exe atau buka PowerShell
