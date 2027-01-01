# k6-perf-framework

A k6 framework for **load testing multiple BPs (Business Processes)**: reusable, multi-channel, in the style of VuGen/LoadRunner (transactions, extracts, batches, CSV data per VU).

> by **ian**

---

## Structure

```
k6-perf-framework/
├── bin/k6.exe          # k6 runtime (portable, not committed)
├── k6perf.cmd          # ★ ENTRY POINT (run / list / dashboard), run it from CMD
├── run.bat             # shim for the old name (deprecated) → k6perf
│
├── framework/          # framework core, rarely changed
│   └── index.js        # barrel: single import point for the entire API
│
├── workspace/          # ★ WORK AREA, edit here
│   ├── scenarios/      # test scenario definitions
│   └── scripts/        # BP scripts per channel
│
├── results/            # CSV output (created automatically)
│
└── dashboard/          # web dashboard: scripts, scenarios, runs, analysis, docs
    └── docs/
```

## Quickstart

Run all commands from **CMD** (Command Prompt), in this repo's folder.

```bat
:: 1. Download k6.exe from https://github.com/grafana/k6/releases
::    Put it at bin\k6.exe (not committed to this repo)
bin\k6.exe version

:: 2. Install dependencies
npm install
cd dashboard && npm install && cd ..

:: 3. Run the example scenario (public QuickPizza API)
k6perf run -Scenario scenario_example -Mode testhit
```

## Commands

```bat
k6perf run  -Scenario <name> -Mode <mode> [-Vus N] [-Iterations N] [-Debug] [-Dashboard] [-Csv] [-Prometheus]
k6perf list                 :: list scenarios & channels
k6perf dashboard            :: web dashboard at http://localhost:3000
k6perf help
```

| Parameter | Default | Description |
|-----------|---------|-------------|
| `-Mode` | `testhit` | `testhit` / `loadtest` / `stress` / `spike` |
| `-Scenario` | `scenario_template` | File name in `workspace\scenarios\` (without `.js`) |
| `-Vus` | depends on mode | Number of VUs (`testhit` 1, `spike` 50; replaces `totalVus` in `percent` scenarios) |
| `-Iterations` | `1` | Total iterations (`testhit` mode) |
| `-Debug` | off | `--http-debug=full` |
| `-Dashboard` | off | k6 web dashboard (`localhost:5665`) |
| `-Csv` | off | Export results to `results\<testid>.csv` |
| `-Prometheus` | off | Send metrics through remote write to Prometheus/Grafana (alias `-Prom`) |

> Parameter names are case-insensitive: `-Scenario` is the same as `-scenario`.

### Examples

```bat
:: Quick smoke test: 1 hit on the QuickPizza example (checks that the script works)
k6perf run -Scenario scenario_example -Mode testhit

:: Custom testhit: 3 VUs, 5 iterations
k6perf run -Scenario scenario_example -Mode testhit -Vus 3 -Iterations 5

:: Load test + CSV export (to analyze in the dashboard)
k6perf run -Scenario scenario_myproject -Mode loadtest -Csv

:: Stress test
k6perf run -Scenario scenario_myproject -Mode stress -Csv

:: Spike: many VUs at once
k6perf run -Scenario scenario_myproject -Mode spike -Vus 100

:: Debug: show full HTTP requests/responses
k6perf run -Scenario scenario_example -Mode testhit -Debug

:: Live k6 web dashboard (open http://localhost:5665) + CSV
k6perf run -Scenario scenario_myproject -Mode loadtest -Dashboard -Csv

:: Send metrics to Prometheus/Grafana in real time
k6perf run -Scenario scenario_myproject -Mode loadtest -Prometheus

:: List the available scenarios & channels
k6perf list

:: Start the web dashboard (script, scenario, run, analysis) at http://localhost:3000
k6perf dashboard
```

## Observability: Prometheus + Grafana

Besides CSV + the built-in web dashboard, test metrics can be sent in **real time** to a Grafana stack:

- **Prometheus** receives & stores k6 metrics through *remote write* (RPS, TPS, latency, error rate, etc.).
- **Grafana** visualizes the metrics from Prometheus as panels/charts. Error logs go to **Loki**.

Flow: **k6 → Prometheus (remote write) → Grafana**  ( + **k6 → Loki** for error logs ).

### How to use it

Just add the `-Prometheus` flag (alias `-Prom`), **without editing any file**:

```bat
k6perf run -Scenario scenario_myproject -Mode loadtest -Prometheus
```

The target host & trend stats are set in **`framework/observability/prometheus.env`** (one source for the CLI & dashboard). The default is `http://localhost:9090/api/v1/write`; change the host in that file if Prometheus is not on localhost:

```
# framework/observability/prometheus.env
K6_PROMETHEUS_RW_SERVER_URL=http://<prometheus-host>:9090/api/v1/write
K6_PROMETHEUS_RW_TREND_STATS=p(90),p(95),p(99),min,max,avg
```

> Variables you `set` manually before a run take precedence. The **web dashboard** can do this too: check **Send to Prometheus** in the **Run** module.

### Quick setup

1. **Prometheus**: run it with `--web.enable-remote-write-receiver`. Sample server config: `framework/observability/k6-perf-framework_prometheus.yml`; the remote-write host is set in `framework/observability/prometheus.env`.
2. **Grafana**: import the dashboard `framework/observability/k6-perf-framework_grafana.json`.
3. **Loki** (optional, for error logs): config `framework/observability/k6-perf-framework_loki.yml`; enable it with `set LOKI_URL=http://<host>:3100` before a run.

Full guide: web dashboard → book icon → **Monitoring → Grafana Stack** (`dashboard/docs/observability/grafana.md`).

## Runner Files

| File | Purpose |
|------|---------|
| **`k6perf.cmd`** | ★ Main runner (batch). Every command (`run`, `list`, `dashboard`, `help`) is here. Calls `node` & `k6.exe` directly. |
| **`run.bat`** | The **old** entry point (deprecated). Only forwards to `k6perf run`. |

Type **`k6perf`** (without the extension); CMD uses `k6perf.cmd` automatically. `run.bat` only exists for compatibility and will be removed in the future.

## Dashboard & Documentation

```bat
k6perf dashboard
```

Open **http://localhost:3000**: one application with four modules, `/script` (scripts, CSV data, channels), `/scenario`, `/run`, and `/analysis`, plus the guide at `/docs`. They all write regular files in `workspace/`, so you can still edit those directly. The Markdown source is in [`dashboard/docs/`](dashboard/docs/).

**Dev vs production mode:**
- `k6perf dashboard` uses the build in `dashboard\dist\`, which is included in the repo.
- `k6perf dashboard -Dev` runs straight from source (Vite HMR).
- After changing `dashboard/src`, rebuild with `cd dashboard && npm run build`, then commit `dist`.

> The dashboard can be opened from the local network. To share it with a team, enable sign-in from the user icon at the top right: everyone gets an account and a role, and everyone sees the running test ([guide](dashboard/docs/users.md)). For yourself only, limit it to your own computer with `set HOST=127.0.0.1` before `k6perf dashboard`.

## Tests

```bat
npm test
```

Unit tests for the framework & dashboard logic (`tests/`), without extra dependencies.
