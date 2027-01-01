# Custom Metrics

## Recorded Metrics

| Metric | Type | Description |
|--------|------|-------------|
| `api_duration` | Trend | Response time per API call |
| `trx_duration` | Trend | Response time per transaction (all) |
| `trx_duration_pass` | Trend | Response time of passed transactions |
| `trx_duration_fail` | Trend | Response time of failed transactions |
| `trx_count` | Counter | Number of transactions executed |
| `trx_count_pass` | Counter | Number of passed transactions |
| `trx_count_fail` | Counter | Number of failed transactions |

All metrics are recorded automatically by `transaction()` and `api()`; BP scripts need no extra code.

## Tags

| Tag | Example | Description |
|-----|---------|-------------|
| `transaction` | `BP001_01_Login` | Transaction name |
| `group` | `::GrafanaPizza` | Channel (k6 `::X` format) |
| `api` | `001_01_01_/api/token` | API name (`api_duration` only) |

The `::X` format of the `group` tag follows the k6 convention: a Grafana variable `Group` with the regex `::(.*?)` can filter built-in and custom metrics at the same time.

## Grafana Examples

TPS (transactions per second, passed only):

```promql
sum by (transaction) (
  rate(trx_count_pass_total{testid="$testid"}[$__rate_interval])
)
```

Average response time per transaction:

```promql
avg by (transaction) (
  rate(trx_duration_pass_sum{testid="$testid"}[$__rate_interval])
  /
  rate(trx_duration_pass_count{testid="$testid"}[$__rate_interval])
)
```
