# Running Tests

## From the Dashboard

Open the **Run** module, choose a scenario, then:

1. Choose a mode. The load shape is drawn right away.
2. Check **Ready to run**. Scripts, CSV columns and row counts, the target address, and k6 are checked before the test starts. Click **Fix** or **Test** to go straight to the file.
3. Click **Run**. The test runs on the server: you can close the page, and the status is always shown at the top right.
4. While it runs, **Analyze data so far** opens the CSV written up to that point. When it finishes, click **Analyze results**.

The equivalent CMD command is shown at the bottom of the screen. It is explained below.

### Queue

The server runs one test at a time. When a test is already running, the button becomes **Add to queue**. A queued test starts by itself 10 seconds after the previous one finishes or is stopped, with the mode and options you chose when you queued it.

- The **Queue** list on the left of the Run module shows the order, the owner, and the estimated start time. An estimate is only available when the duration of every test ahead of it is known (testhit is not).
- Click **x** to cancel. With sign-in enabled, only the owner or an admin can do this.
- The scenario and scripts are read when the test starts, so changes saved while it waits are used.
- A test that cannot start, for example because its scenario was deleted, is skipped. The reason stays in the list.
- The queue holds up to 20 tests and is cleared when the dashboard restarts.

## From the Terminal

Run all commands from **CMD** (Command Prompt) in the repo folder.

### Sample Commands

```bat
:: default testhit (1 VU, 1 iteration)
k6perf run -Scenario scenario_example

:: custom testhit
k6perf run -Scenario scenario_example -Vus 3 -Iterations 5

:: loadtest
k6perf run -Mode loadtest -Scenario scenario_myproject

:: stress
k6perf run -Mode stress -Scenario scenario_myproject

:: with the k6 web dashboard (open http://localhost:5665)
k6perf run -Mode loadtest -Scenario scenario_myproject -Dashboard

:: export results to CSV (to analyze in the k6 Dashboard)
k6perf run -Mode loadtest -Scenario scenario_myproject -Csv

:: dashboard + CSV
k6perf run -Mode loadtest -Scenario scenario_myproject -Dashboard -Csv

:: send metrics to Prometheus/Grafana in real time
k6perf run -Mode loadtest -Scenario scenario_myproject -Prometheus
```

> Type `k6perf` (without the extension); CMD uses `k6perf.cmd` automatically. Parameter names are case-insensitive (`-Scenario` = `-scenario`).

## Parameters

| Parameter | Default | Description |
|-----------|---------|-------------|
| `-Mode` | `testhit` | `testhit` / `loadtest` / `stress` / `spike` |
| `-Scenario` | `scenario_template` | File name in `workspace\scenarios\` (without `.js`) |
| `-Vus` | depends on mode | `testhit`: default 1. `spike`: default 50. `loadtest`/`stress` with `percent`: replaces `totalVus` in the scenario. No effect on scenarios with absolute `users` |
| `-Iterations` | `1` | Total iterations, shared by all VUs (`testhit` mode only). When smaller than `-Vus`, it is raised to 1 iteration per VU |
| `-Debug` | off | Enables `--http-debug=full` |
| `-Dashboard` | off | Enables the k6 web dashboard at `localhost:5665` |
| `-Csv` | off | Exports results to `results\<testid>.csv` |
| `-Prometheus` | off | Sends metrics through remote write to Prometheus/Grafana (alias `-Prom`) |

## Modes

| Mode | Executor | Behavior |
|------|----------|----------|
| `testhit` | shared-iterations | Each iteration runs every BP in order |
| `loadtest` | ramping-vus | Ramps up in steps per `loadConfig`, then holds at the peak |
| `stress` | ramping-vus | Same as `loadtest` (uses the same `loadConfig`); raise `users`/`totalVus` for a load above normal |
| `spike` | constant-vus | N VUs at once, held for 1 minute; every VU runs every BP in order |

`rampStep: 0` in `loadConfig` = no ramp-up, all VUs start together.

## Think Time

`thinkTime` (seconds) in `bpList` = the pause after a BP finishes, before the next iteration. It applies in **every mode**.

::: warning
`thinkTime` used to be ignored in `loadtest` and `stress`. Since this was fixed, scenarios that set `thinkTime` have a lower throughput than in older results. To compare with an old baseline, set `thinkTime: 0`.
:::

## VU Load Distribution (per BP)

In `loadtest` & `stress` mode, each BP gets a share of the VUs. There are 2 ways to set it in the scenario file:

**(A) Absolute**: set `users` = a fixed number of VUs per BP:

```js
const bpList = [
    { name: 'BP001', users: 60, fn: BP001 },
    { name: 'BP002', users: 40, fn: BP002 },
];
// total VUs = 100 (added up automatically)
```

**(B) Percentage (JMeter style)**: set `percent`, and **the total number of VUs comes from the scenario** (`loadConfig.totalVus`; `-Vus` on the command line replaces it for one run). `distributeVus()` divides it among the BPs:

```js
import { distributeVus } from '../../framework/index.js';

const bpList = [
    { name: 'BP001', percent: 60, fn: BP001 },
    { name: 'BP002', percent: 40, fn: BP002 },
];

const loadConfig = {
    totalVus    : 100,   // ← total VUs
    rampStep    : 10,
    rampInterval: 1,
    holdDuration: 10,
};
distributeVus(bpList, parseInt(__ENV.VUS) || loadConfig.totalVus);  // call BEFORE createOptions()
```

Run it as usual: `k6perf run -Mode loadtest -Scenario scenario_x` → BP001 = 60 VUs, BP002 = 40 VUs (total from `loadConfig.totalVus`).

| Topic | Description |
|-------|-------------|
| Total VUs | `loadConfig.totalVus` in the scenario, or `-Vus` when set. |
| Total percentage | **Does not have to be 100%.** Percentages are a ratio, divided proportionally: the total number of VUs **always = `totalVus`**. A warning appears when it is not 100%. |
| Rounding | The *largest-remainder* method: the number of VUs is **exactly** `totalVus` (none lost or added). |
| CSV rows | A BP that uses a CSV needs at least as many rows as VUs, otherwise the test is aborted with a clear message. BPs without a CSV have no limit. If rows change every iteration, see [CSV row rules](./framework/variable-sources#csv-row-rules). |

So a total that does not add up is still safe. All of these use `totalVus: 100`:

| `percent` input | Total | Resulting VUs |
|-----------------|-------|---------------|
| `60` + `40`   | 100% | 60 + 40 |
| `120` + `80`  | 200% | 60 + 40 |
| `60` + `41`   | 101% | 59 + 41 |
| `70` + `20`   | 90%  | 78 + 22 |

Every run prints a summary, e.g. `[distributeVus] total 100 VUs → BP001=60, BP002=40`.

**Decimal percentages** (e.g. `percent: 0.5`) are supported: they are applied to `totalVus` and rounded to whole VUs (k6 cannot run half a VU). So `0.5%` only becomes 1 VU when the total is large enough: `0.5% × 1000 = 5 VUs`, but `0.5% × 100 = 0.5` → rounds to 1 or 0. If it rounds to 0 a warning appears; raise `totalVus`.

## Comparing Two Results

To see the effect of a change, e.g. before and after tuning, open the new result in the **Analysis** module, then choose the old one under **Compare with**. The old result becomes the baseline: a dashed line in the charts and a reference figure in the cards and tables.

- Every transaction and API is rated slower, faster, similar, or errors up. You can choose the metric (average, p90, p95, p99) and the change threshold.
- Use **Full duration** to leave out the ramp-up, e.g. **Start** `5:00`. The range is counted from the start of each test.
- Compare tests with the same number of VUs. The dashboard warns you when they differ.
- Transactions with fewer than 30 samples are not rated, because their percentiles are too coarse.

## Prometheus Remote Write (Grafana)

Just add the `-Prometheus` flag (alias `-Prom`) to a run; there is no need to edit `k6perf.cmd`:

```bat
k6perf run -Scenario scenario_myproject -Mode loadtest -Prometheus
```

The configuration (target host & trend stats) is in **`framework/observability/prometheus.env`**, read by both the CLI and the dashboard. The default is `http://localhost:9090/api/v1/write`; change the host in that file if Prometheus is not on localhost:

```
# framework/observability/prometheus.env
K6_PROMETHEUS_RW_SERVER_URL=http://<prometheus-host>:9090/api/v1/write
K6_PROMETHEUS_RW_TREND_STATS=p(90),p(95),p(99),min,max,avg
```

> Variables you `set` manually before a run take precedence over this file.
> Prometheus must run with `--web.enable-remote-write-receiver`. Sample server config: `framework/observability/k6-perf-framework_prometheus.yml`.
