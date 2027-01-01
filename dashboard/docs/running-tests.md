# Running tests

## From the dashboard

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

### Scheduled runs

Click **Schedule** to start a test by itself at a set time: once, every day, on weekdays, or on the days you choose. It runs with the mode and options on screen when you schedule it.

- The dashboard must be running at that time and the computer must be awake. A run that was missed by more than 5 minutes does not start late. It is marked in the list with the reason.
- Times are those of the computer running the dashboard.
- When another test is running, the scheduled one joins the queue.
- The **Scheduled** list on the left of the Run module shows the next run of each entry. Pause, resume, or delete it there. With sign-in enabled, only the owner or an admin can do this.
- The scenario and scripts are read when the test starts.
- Entries are kept in `.studio/schedules.json`, so they survive a restart. There can be up to 50.

### Notifications

An admin can have a message sent to **Microsoft Teams** or **Slack** when a run finishes: click **Notifications** at the bottom of the list in the Run module. The message contains the scenario, the SLA verdict with the limits that were crossed, the main figures, who ran it, and a link to the result.

1. Choose what to report. **Problems only** covers a failed or incomplete SLA, k6 stopping with an error, and a run that did not start at its time. Without an [SLA](#sla), slow or failed requests are not seen as a problem. **Scheduled runs only** leaves out runs someone started by hand.
2. Create a webhook for the channel and paste its URL:
   - **Teams**: in the channel menu, open **Workflows** and choose the template that posts to a channel when a webhook request is received.
   - **Slack**: create an app at `api.slack.com/apps`, turn on **Incoming Webhooks**, and add one to the channel.
3. Check the **Dashboard address**. Links in the message start with it, so it must be one that other people can open, not `localhost`.
4. Click **Send test message**, then **Save**.

- The dashboard computer must be able to reach the service. If your company uses a proxy, enter it in the form, or set `HTTPS_PROXY` before starting the dashboard.
- Anyone who has the webhook URL can post to the channel. It is stored in `.studio/settings.json` on the dashboard computer, which is not committed, and it is never shown again in the dashboard.
- A message that fails is tried again twice within a minute. If it still fails, **Not sent** appears next to **Notifications**, with the reason in the dialog. The run itself is not affected.
- Runs from the terminal are not reported.

## From the terminal

Run all commands from **CMD** (Command Prompt) in the repo folder.

### Sample commands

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
| `loadtest` | ramping-vus | Follows the schedule in `loadConfig`. With a schedule per BP, constant-vus for each group of VUs |
| `stress` | ramping-vus | Same as `loadtest` (uses the same `loadConfig`); raise `users`/`totalVus` for a load above normal |
| `spike` | constant-vus | N VUs at once, held for 1 minute; every VU runs every BP in order |

## Scenario type

Choose the **Scenario type** at the top of a scenario.

| | Per BP | Group |
|---|---|---|
| VUs | Each BP has its own | One number for all BPs |
| Ramp-up | Each BP has its own | One, spread over the BPs |
| Chart | One line per BP | One shape |
| A VU | Always runs the same BP | Takes the next BP after every iteration |
| VUs needed | At least 1 per BP | Any number: 2 VUs can run 3 BPs |
| Pace | Pacing or target rate | Pacing |
| Closest in LoadRunner | Schedule by Group | Schedule by Scenario, but there a VU belongs to one Vuser group |

With 2 VUs and 3 BPs, a group runs like this:

| | Iteration 1 | Iteration 2 | Iteration 3 |
|---|---|---|---|
| VU 1 | BP001 | BP003 | BP002 |
| VU 2 | BP002 | BP001 | BP003 |

**Turns** sets how often a BP runs. With 1 for every BP, all BPs run equally often. With 3, 1, and 1, the first BP gets 3 of every 5 iterations. In the file, a group uses `weight` instead of `users`, and `totalVus` is the number of VUs (`-Vus` replaces it for one run):

```js
const bpList = [
    { name: 'BP001', weight: 1, fn: BP001, thinkTime: 1 },
    { name: 'BP002', weight: 1, fn: BP002, thinkTime: 1 },
    { name: 'BP003', weight: 1, fn: BP003, thinkTime: 1 },
];

const loadConfig = { rampStep: 1, rampInterval: 1, holdDuration: 10, totalVus: 2 };
```

- The turns are equal in number of iterations, not in time: a slow BP keeps more VUs busy.
- Every VU can run every BP, so each CSV needs at least as many rows as there are VUs in the group, unless its [row rule](./framework/variable-sources#csv-row-rules) says otherwise.
- A login in `init` runs once per VU for each BP.
- `users`, `percent`, `rate`, and `schedule` cannot be combined with `weight`.

## Schedule

`loadConfig` sets the load over time for `loadtest` and `stress`. In the Scenarios module, it is the **Load over time** tab: **Ramp up**, **Hold**, and **Ramp down**, in the same order as the chart.

| Field | Form | Description |
|-------|------|-------------|
| `rampStep`, `rampInterval` | Ramp up | Start this many VUs, every so many minutes. `rampStep: 0` = all at once |
| `holdDuration` | Hold | Minutes at the peak, counted from the last ramp-up step |
| `rampDownStep`, `rampDownInterval` | Ramp down | Stop this many VUs, every so many minutes. Left out or `0` = all at once |

A VU always finishes its iteration before it stops, for up to 30 seconds.

Files with one schedule for all BPs and VUs per BP still work, and the form shows one ramp-up for them. **Set per BP** gives each BP its own. During that one ramp-up, VUs are spread over the BPs according to their share. With 60% and 40%, the first 10 VUs are about 6 and 4.

::: warning
In earlier versions, the BPs at the top of the list received their VUs first, so the mix was only right at the peak. Older results can differ from new ones during the ramp-up. To compare them, use **Full duration** in the Analysis module to measure only the time at the peak.
:::

### A schedule per BP

In a scenario of type **Per BP**, each BP starts, ramps up, and stops on its own, for example a batch job that starts 10 minutes into the test. Click the times in the **Schedule** column to edit that BP. In the file:

```js
const bpList = [
    { name: 'BP001', users: 60, fn: BP001 },
    { name: 'BP002', users: 10, fn: BP002,
      schedule: { startAfter: 10, rampStep: 0, holdDuration: 5 } },
];
```

`startAfter` is in minutes from the start of the test. The other fields are the same as in `loadConfig`, and fields left out are taken from `loadConfig`. One scenario can have up to 500 steps in total; start or stop more VUs per step when you need fewer.

## Think time and pacing

`thinkTime` (seconds) in `bpList` = the pause after a BP finishes, before the next iteration. It applies in **every mode**.

::: warning
`thinkTime` used to be ignored in `loadtest` and `stress`. Since this was fixed, scenarios that set `thinkTime` have a lower throughput than in older results. To compare with an old baseline, set `thinkTime: 0`.
:::

`pacing` (seconds) in `bpList` = the time from the start of one iteration to the start of the next, as in LoadRunner. It applies in `loadtest` and `stress`.

```js
{ name: 'BP001', users: 50, fn: BP001, thinkTime: 1, pacing: 30 },   // 50 VUs, each 1 iteration per 30 s = 6,000 per hour
```

Without pacing, a slower server also receives fewer requests, so two tests are hard to compare. With pacing, the load stays the same as long as an iteration takes less time than the pacing. When it takes longer, the next iteration starts right away and a warning appears once per VU. The think time is part of the pacing, not added to it.

### Target rate

Choose **Target rate** next to **Set pace by** in a scenario to set how many iterations a BP should run, for all its VUs together, instead of working out the pacing yourself. In the file:

```js
{ name: 'BP001', users: 50, fn: BP001, rate: '300/m' },   // 300 iterations per minute, shared by 50 VUs
```

The unit is `/s`, `/m`, or `/h`. It applies in `loadtest` and `stress`, and replaces `pacing`.

- The number of VUs stays as you set it, as in LoadRunner. Each VU starts an iteration every *VUs ÷ rate*: with 50 VUs and 300 per minute, every 10 seconds. The VUs take turns, so the requests do not arrive in bursts.
- During the ramp-up the rate grows with the number of VUs, and reaches the target at the peak.
- The **Result** column shows the transactions per second at that rate: the iterations multiplied by the transactions in the script. **±** means the number depends on the data, for example because of an **If**.
- An iteration that takes longer than its turn lowers the rate. The log then shows a warning, and the answer is more VUs.
- While the test runs, **Target rate** shows the iterations started as a percentage of the plan. Below 95%, the load was lighter than planned. The percentage is also stored with the result.

## SLA

Limits per transaction decide whether a test passed. Set them in the **SLA** tab of a scenario; **All transactions** fills every row. In the file:

```js
import { slaThresholds } from '../../framework/index.js';

const sla = {
    'BP001_01_Login': { p95: 2000, failed: 1 },
    'BP001_02_Search': { avg: 800, p99: 4000 },
};
export const options = createOptions(bpList, MODE, loadConfig, slaThresholds(sla));
```

`avg`, `p90`, `p95`, and `p99` are in milliseconds, `failed` is a percentage. A value equal to the limit still passes. The SLA is not used in `testhit`.

| Result | Meaning |
|--------|---------|
| Passed | Every transaction stayed within its limits |
| Failed | At least one limit was crossed |
| Incomplete | No limit was crossed, but a transaction with limits never ran |

- While a test runs, the **SLA** column shows which limits are crossed. Crossing a limit does not stop the test.
- In the Analysis module, the **SLA** tab lists every limit and its actual value. It follows the time range, so you can leave out the ramp-up. It is also included in the report.
- The limits are stored with the result: changing the scenario later does not change old results.
- From the terminal, a test that crossed a limit ends with exit code `99`, which a CI pipeline can use. k6 treats a transaction that never ran as passed.

## VU load distribution (per BP)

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

## Comparing two results

To see the effect of a change, e.g. before and after tuning, open the new result in the **Analysis** module, then choose the old one under **Compare with**. The old result becomes the baseline: a dashed line in the charts and a reference figure in the cards and tables.

- Every transaction and API is rated slower, faster, similar, or errors up. You can choose the metric (average, p90, p95, p99) and the change threshold.
- Use **Full duration** to leave out the ramp-up, e.g. **Start** `5:00`. The range is counted from the start of each test.
- Compare tests with the same number of VUs. The dashboard warns you when they differ.
- Transactions with fewer than 30 samples are not rated, because their percentiles are too coarse.

## Trends

**Trends** at the bottom of the list in the **Analysis** module shows the results of one scenario and mode, run after run, so a slow decline becomes visible. **Trend** in an open result goes to the trend of its scenario.

- The charts show the response time, the percentage that failed, and the transactions per second of each run. Choose one transaction under **Show**, or click its row; its SLA limit is then drawn as a dashed line. Click a point to open that result.
- In the **Transactions** table, the latest run is compared with the *usual* value: the middle value of the earlier runs shown. One odd run therefore does not change the rating. Changes below 10% or 10 ms count as similar.
- **Same load only** leaves out runs that were stopped, and runs whose VUs differ by more than 10% or whose duration differs by more than 20% from the latest run. Their response times cannot be compared.
- Runs started from the terminal appear after their CSV has been read once. Click **Read them now** above the charts.

## Deleting results

Result CSVs can grow to several gigabytes, especially with scheduled runs.

- **One result**: point at it in the list of the **Analysis** module and click the trash icon. With sign-in enabled, testers can delete their own results and admins can delete any.
- **Older results automatically**: an admin clicks **Storage** at the bottom of the same list and chooses **Keep the last runs**, for example 30 of each scenario and mode. The dialog shows how many CSVs will be deleted right away. From then on, older ones are deleted after every run started from the dashboard. This is off by default.

Deleted CSVs do not go to Recently deleted and cannot be restored. Their figures do stay: the run remains in **Trends**, and opening it shows its totals, its transactions, and its SLA. The charts over time and the API tables need the CSV. Untick **Keep its figures in Trends** to delete those as well, for example for a run that went wrong.

To keep one CSV forever, for example a baseline, copy it out of the `results` folder, or rename it so it no longer starts with `<scenario>_<mode>_`. Automatic deletion only looks at files with the name of a run.

## Prometheus remote write (Grafana)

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
