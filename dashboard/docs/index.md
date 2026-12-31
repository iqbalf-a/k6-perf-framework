# k6 Perf Framework

Framework k6 untuk load testing multi-BP (Business Process).

## Fitur Utama

| Fitur | Keterangan |
|-------|------------|
| **Multi-BP & Multi-Channel** | Satu scenario menjalankan beberapa Business Process dengan distribusi VU otomatis |
| **Metrics Siap Pakai** | `trx_duration`, `trx_count_pass/fail`, `api_duration` — terekam otomatis dengan tag lengkap |
| **Performance Studio** | Web dashboard untuk membuat script dan scenario, menjalankan test, dan menganalisa CSV-nya tanpa Prometheus. File 1.8 GB terbaca dalam ~30 detik |
| **Extract & Batch** | Ekstrak nilai dari response ke session, kirim request paralel tanpa boilerplate |

## Pengenalan

- [Getting Started](getting-started) — setup, prerequisites, struktur project
- [Menjalankan Test](cara-run) — parameter `k6perf` dan contoh penggunaan
- [Struktur Folder](struktur-folder) — layout direktori lengkap

## Framework Guide

- [Modul Script](framework/script-generator) — susun, uji, dan simpan script lewat dashboard
- [Tambah BP](framework/tambah-bp) — membuat Business Process baru
- [Tambah Channel](framework/tambah-project) — setup channel baru dari template
- [Import cURL & HAR](framework/import) — buat script dari rekaman browser
- [Referensi Scripting](framework/referensi) — semua opsi `runScript()`, `api()`, dan fungsi bantu
- [Extract & Batch](framework/extract-batch) — ekstrak data response dan request paralel
- [Variable Sources](framework/variable-sources) — sumber data: CSV, session, parameter
- [Auth](framework/auth) — pola autentikasi token
- [Menangani Transaksi Gagal](framework/transaction-fail) — behavior otomatis saat API error

## Observability

- [k6 Dashboard](observability/k6-dashboard) — setup dan isi dashboard
- [Grafana Stack](observability/grafana) — integrasi Prometheus + Loki + Grafana
