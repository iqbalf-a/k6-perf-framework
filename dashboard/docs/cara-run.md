# Menjalankan Test

## Lewat Dashboard

Buka modul **Run**, pilih scenario, lalu:

1. Pilih mode. Bentuk bebannya langsung digambar.
2. Lihat **Siap dijalankan**. Script, kolom dan jumlah data CSV, alamat tujuan, dan k6 dicek sebelum mulai. Klik **Perbaiki** atau **Uji** untuk langsung menuju file-nya.
3. Klik **Jalankan**. Test berjalan di server: halaman boleh ditutup, dan statusnya selalu tampil di kanan atas.
4. Selama berjalan, **Analisa data sejauh ini** membuka CSV yang sudah tertulis. Setelah selesai, klik **Analisa hasil**.

Perintah CMD yang setara tampil di bagian bawah layar. Isinya dijelaskan di bawah ini.

### Antrean

Server menjalankan satu test pada satu waktu. Bila ada test yang sedang berjalan, tombolnya berubah menjadi **Antrekan**. Test yang diantrekan mulai sendiri 10 detik setelah test sebelumnya selesai atau dihentikan, dengan mode dan pilihan yang kamu tentukan saat mengantre.

- Daftar **Antrean** di kiri modul Run menampilkan urutan, pemilik, dan perkiraan jam mulainya. Perkiraan hanya ada bila lama semua test di depannya diketahui (testhit tidak).
- Klik **x** untuk membatalkan. Bila login aktif, hanya pemiliknya atau admin yang bisa.
- Isi scenario dan script dibaca saat test mulai, jadi perubahan yang disimpan selama menunggu ikut terpakai.
- Test yang tidak bisa dimulai, misalnya karena scenario-nya sudah dihapus, dilewati. Alasannya tetap tampil di daftar.
- Antrean paling banyak 20 test, dan hilang bila dashboard dimulai ulang.

## Lewat Terminal

Semua perintah dijalankan dari **CMD** (Command Prompt) di folder repo.

### Contoh Command

```bat
:: testhit default (1 VU, 1 iterasi)
k6perf run -Scenario scenario_example

:: testhit custom
k6perf run -Scenario scenario_example -Vus 3 -Iterations 5

:: loadtest
k6perf run -Mode loadtest -Scenario scenario_myproject

:: stress
k6perf run -Mode stress -Scenario scenario_myproject

:: dengan k6 web dashboard (buka http://localhost:5665)
k6perf run -Mode loadtest -Scenario scenario_myproject -Dashboard

:: export hasil ke CSV (untuk dianalisa di k6 Dashboard)
k6perf run -Mode loadtest -Scenario scenario_myproject -Csv

:: kombinasi dashboard + CSV
k6perf run -Mode loadtest -Scenario scenario_myproject -Dashboard -Csv

:: kirim metric real-time ke Prometheus/Grafana
k6perf run -Mode loadtest -Scenario scenario_myproject -Prometheus
```

> Ketik `k6perf` (tanpa ekstensi) — CMD otomatis memakai `k6perf.cmd`. Nama parameter tidak case-sensitive (`-Scenario` = `-scenario`).

## Parameter

| Parameter | Default | Keterangan |
|-----------|---------|------------|
| `-Mode` | `testhit` | `testhit` / `loadtest` / `stress` / `spike` |
| `-Scenario` | `scenario_template` | Nama file di `workspace\scenarios\` (tanpa `.js`) |
| `-Vus` | sesuai mode | `testhit`: default 1. `spike`: default 50. `loadtest`/`stress` dengan `percent`: menggantikan `totalVus` di scenario. Tidak berpengaruh pada scenario `users` absolut |
| `-Iterations` | `1` | Total iterasi, dibagi ke semua VU (hanya mode `testhit`). Bila lebih kecil dari `-Vus`, dinaikkan jadi 1 iterasi per VU |
| `-Debug` | off | Aktifkan `--http-debug=full` |
| `-Dashboard` | off | Aktifkan k6 web dashboard di `localhost:5665` |
| `-Csv` | off | Export hasil ke `results\<testid>.csv` |
| `-Prometheus` | off | Kirim metric via remote write ke Prometheus/Grafana (alias `-Prom`) |

## Mode

| Mode | Executor | Behavior |
|------|----------|----------|
| `testhit` | shared-iterations | Tiap iterasi menjalankan semua BP berurutan |
| `loadtest` | ramping-vus | Ramp-up bertahap per `loadConfig`, hold di puncak |
| `stress` | ramping-vus | Sama seperti `loadtest` (memakai `loadConfig` yang sama) — naikkan `users`/`totalVus` untuk beban di atas normal |
| `spike` | constant-vus | Langsung N VU sekaligus, hold 1 menit; tiap VU menjalankan semua BP berurutan |

`rampStep: 0` di `loadConfig` = tanpa ramp-up, semua VU mulai bersamaan.

## Think Time

`thinkTime` (detik) di `bpList` = jeda setelah BP selesai, sebelum iterasi berikutnya. Berlaku di **semua mode**.

::: warning
Sebelumnya `thinkTime` diabaikan pada `loadtest` dan `stress`. Setelah pembaruan, throughput scenario yang mengisi `thinkTime` akan lebih rendah daripada hasil lama. Untuk membandingkan dengan baseline lama, set `thinkTime: 0`.
:::

## Distribusi Beban VU (per BP)

Pada mode `loadtest` & `stress`, tiap BP mendapat sebagian VU. Ada 2 cara di file scenario:

**(A) Absolut** — set `users` = jumlah VU tetap per BP:

```js
const bpList = [
    { name: 'BP001', users: 60, fn: BP001 },
    { name: 'BP002', users: 40, fn: BP002 },
];
// total VU = 100 (dijumlah otomatis)
```

**(B) Persentase (gaya JMeter)** — set `percent`, dan **total VU ditentukan di scenario** (`loadConfig.totalVus`; `-Vus` di command line menggantikannya untuk satu run). `distributeVus()` membaginya ke tiap BP:

```js
import { distributeVus } from '../../framework/index.js';

const bpList = [
    { name: 'BP001', percent: 60, fn: BP001 },
    { name: 'BP002', percent: 40, fn: BP002 },
];

const loadConfig = {
    totalVus    : 100,   // ← total VU
    rampStep    : 10,
    rampInterval: 1,
    holdDuration: 10,
};
distributeVus(bpList, parseInt(__ENV.VUS) || loadConfig.totalVus);  // panggil SEBELUM createOptions()
```

Jalankan biasa: `k6perf run -Mode loadtest -Scenario scenario_x` → BP001 = 60 VU, BP002 = 40 VU (total dari `loadConfig.totalVus`).

| Hal | Keterangan |
|-----|------------|
| Total VU | `loadConfig.totalVus` di scenario, atau `-Vus` bila diisi. |
| Total persen | **Tidak wajib 100%.** Persen = rasio & dibagi proporsional — total VU **selalu = `totalVus`**. Kalau ≠ 100%, muncul warning. |
| Pembulatan | Metode *largest-remainder* — jumlah VU **persis** sama dengan `totalVus` (tidak ada VU hilang/berlebih). |
| Jumlah data CSV | BP yang memakai CSV butuh baris ≥ jumlah VU-nya, jika tidak test di-abort dengan pesan jelas. BP tanpa CSV tidak dibatasi. Bila barisnya berganti tiap iterasi, lihat [Aturan baris CSV](./framework/variable-sources#aturan-baris-csv). |

Jadi kalau totalnya meleset (lupa hitung), tetap aman — semua dengan `totalVus: 100`:

| Input `percent` | Total | Hasil VU |
|-----------------|-------|----------|
| `60` + `40`   | 100% | 60 + 40 |
| `120` + `80`  | 200% | 60 + 40 |
| `60` + `41`   | 101% | 59 + 41 |
| `70` + `20`   | 90%  | 78 + 22 |

Setiap run mencetak ringkasan, mis. `[distributeVus] total 100 VU → BP001=60, BP002=40`.

**Persen desimal** (mis. `percent: 0.5`) didukung — diterapkan ke `totalVus` lalu dibulatkan ke VU utuh (k6 tidak bisa 0,5 VU). Jadi `0.5%` baru jadi 1 VU kalau total cukup besar: `0.5% × 1000 = 5 VU`, tapi `0.5% × 100 = 0.5` → membulat ke 1/0. Kalau membulat jadi 0, ada warning — naikkan `totalVus`.

## Membandingkan Dua Hasil

Untuk melihat dampak perubahan, mis. sebelum dan sesudah tuning, buka hasil yang baru di modul **Analisa**, lalu pilih hasil lama di **Bandingkan dengan**. Hasil lama menjadi acuan: garis putus-putus di grafik dan angka pembanding di kartu serta tabel.

- Tiap transaksi dan API dinilai lebih lambat, lebih cepat, setara, atau error naik. Ukuran (rata-rata, p90, p95, p99) dan batas perubahannya bisa dipilih.
- Pakai **Seluruh durasi** untuk membuang ramp-up, mis. **Mulai** `5:00`. Rentangnya dihitung dari awal masing-masing test.
- Bandingkan test dengan jumlah VU yang sama. Bila berbeda, dashboard memberi peringatan.
- Transaksi dengan kurang dari 30 sampel tidak dinilai karena percentile-nya terlalu kasar.

## Prometheus Remote Write (Grafana)

Cukup tambahkan flag `-Prometheus` (alias `-Prom`) saat run — tidak perlu mengedit `k6perf.cmd`:

```bat
k6perf run -Scenario scenario_myproject -Mode loadtest -Prometheus
```

Config (host tujuan & trend stats) ada di **`framework/observability/prometheus.env`** — dibaca oleh CLI maupun dashboard. Default `http://localhost:9090/api/v1/write`; ganti host di file itu bila Prometheus bukan di localhost:

```
# framework/observability/prometheus.env
K6_PROMETHEUS_RW_SERVER_URL=http://<prometheus-host>:9090/api/v1/write
K6_PROMETHEUS_RW_TREND_STATS=p(90),p(95),p(99),min,max,avg
```

> Env yang di-`set` manual sebelum run tetap diprioritaskan di atas file ini.
> Prometheus harus dijalankan dengan `--web.enable-remote-write-receiver`. Config server contoh: `framework/observability/k6-perf-framework_prometheus.yml`.
