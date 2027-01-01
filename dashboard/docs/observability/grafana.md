# Grafana stack

Stack: **k6 → Prometheus (remote write) → Grafana** + **k6 → Loki** for error logs.

## Setup

### 1. Prometheus

Run it with the `--web.enable-remote-write-receiver` flag. Use the config from `framework/observability/k6-perf-framework_prometheus.yml`.

### 2. Loki

Run it with the config from `framework/observability/k6-perf-framework_loki.yml`. Log shipping is **off by default**; enable it by setting `LOKI_URL` before a run:

```bat
set LOKI_URL=http://<loki-host>:3100
k6perf run -Mode loadtest -Scenario scenario_myproject -Prometheus
```

Passwords, tokens, and auth headers are redacted before they are sent. Logs are sent inside the failed transaction, so the time it takes counts toward that transaction's `trx_duration`.

### 3. Grafana

Import the dashboard from `framework/observability/k6-perf-framework_grafana.json`:

```
Menu → Dashboards → Import → Upload JSON file
```

### 4. Enable remote write

Just use the `-Prometheus` flag (alias `-Prom`); there is no need to edit `k6perf.cmd`:

```bat
k6perf run -Mode loadtest -Scenario scenario_myproject -Prometheus
```

The target host & trend stats are set in **`framework/observability/prometheus.env`** (one source for the CLI & dashboard). The default is `http://localhost:9090/api/v1/write`; change the host in that file if Prometheus is not on localhost:

```
# framework/observability/prometheus.env
K6_PROMETHEUS_RW_SERVER_URL=http://<prometheus-host>:9090/api/v1/write
K6_PROMETHEUS_RW_TREND_STATS=p(90),p(95),p(99),min,max,avg
```

Variables you `set` manually before a run still win over this file.

## Grafana panels

| Panel | Metric source | Description |
|-------|---------------|-------------|
| Performance Overview | `http_reqs`, `vus` | VUs, RPS, error rate |
| TPS overall | `trx_count_total` | Total TPS of all transactions |
| TPS (pass only) | `trx_count_pass_total` | TPS per transaction, passed only |
| RPS | `http_reqs_total` | Requests per second per API |
| Execution detail (Transaction) | `trx_duration_pass`, `trx_count` | Min/Avg/p90/Max/Error |
| Execution detail (API) | `http_req_duration` | Min/Avg/p90/Max/Error |
| Error log | Loki | API error log, filtered per transaction |

## Grafana vs k6 dashboard

| | Grafana Stack | k6 Dashboard |
|-|--------------|--------------|
| Setup | Prometheus + Loki + Grafana | Node.js only |
| Real time | ✓ during the test | ✓ key figures, charts, and transactions |
| Large files | ✓ streaming | ✓ ~20–30 seconds (1.8 GB) |
| Without a server | ✗ | ✓ |
| Error log | ✓ via Loki | ✓ grouped, during the test |
