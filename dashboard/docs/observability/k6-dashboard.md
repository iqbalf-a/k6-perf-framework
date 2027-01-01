# k6 dashboard

Performance Studio: one web application to write scripts, build scenarios, run tests, and analyze the results. It needs no Prometheus or Grafana, only Node.js.

Results are read from CSV files in `results/` with **DuckDB** (embedded). A 1.8 GB file / 5 million rows is parsed in ~20–30 seconds. The UI works entirely **offline**, without any CDN requests.

## Setup

```bat
k6perf dashboard
```

(The first time it runs `npm install` automatically. Manually: `cd dashboard; npm install; node server.js`.)

The server runs at `http://localhost:3000`. It can be opened from the local network through the computer's IP.

## Modules

| Module | Content |
|--------|---------|
| **Scripts** | BP scripts as a tree or code, [script tests](../framework/script-generator), CSV data, and channel parameters |
| **Scenarios** | BP list, VU distribution, and load shape, as a form or code |
| **Run** | Choose a mode, check readiness, run, and monitor |
| **Analysis** | Open CSV results, filter their time range, and [compare them with other results](../running-tests) |

The dashboard writes regular `.js` and `.csv` files in `workspace/`, so you can still edit the same files directly in an editor. If a file changed outside the dashboard, you are asked before it is overwritten and the old content is kept as `.bak`.

Press **Ctrl+K** to search scripts, script content, scenarios, test results, or the guide. Switch between light and dark mode with the icon at the top right.

Drag the edge of the list on the left, the script field panel, or the bottom panel to resize it. The size is remembered in that browser; double-click to restore it. The bottom panel can also be maximized, or hidden with the arrow at its right end. The shortcut list is at the bottom right, or press **?**.

## While a test is running

- **The test runs on the server**: refreshing or closing the tab does not stop it. Open the Run module again from any computer to rejoin.
- **Who is running it**: with sign-in enabled, their name is shown in the top bar, the Run module, and the result list. The server runs one test at a time; others join the [queue](../running-tests).
- **Stop** is available in every module. k6 is stopped normally, so the summary is still printed and the CSV stays complete.
- Identical errors are grouped in **Top errors**; the log only prints the first 10 lines of each to keep the browser responsive.

## Analysis

Every CSV in `results/` is listed on the left. Results can be [deleted](../running-tests#deleting-results) there, one by one or all but the last runs. For other files, click **+**:

| Method | Suited to | Description |
|--------|-----------|-------------|
| **Choose or drop a file** | Small to medium files | The file is copied to a temporary folder, then read |
| **Open by path** | Large files | Enter the full path, e.g. `D:\results\testid.csv`. The file is read directly without copying |

| Section | Content |
|---------|---------|
| Summary | Key figures, response time and throughput charts, and the transaction and API tables (min, average, max, percentiles, passed, failed) |
| SLA | Every limit of the scenario with its actual value and result. Only for a scenario with an [SLA](../running-tests#sla) |
| Charts | Response time, TPS, and RPS of each transaction/API, failed requests, and VUs |
| TPS and RPS | Minimum, average, and maximum of each transaction/API |
| Checks | Passed and failed for each check |

- **Full duration**: limit the analysis to a time range counted from the start of the test (`90`, `1:30`, or `0:01:30`). All figures, including percentiles, are recomputed from the raw data. Useful to leave out the ramp-up. The interval between chart points is set here too.
- **Report**: download a single HTML file with the figures, charts, and tables on screen, including the time range and baseline. It opens without the dashboard, can be sent, or printed to PDF from a browser.
- **Export CSV** is available in every table.

::: tip
The server only keeps the last 3 results in memory. If a message says that the result data was released from memory, load the CSV again.
:::

Charts per transaction/API start with 7 lines so their colors stay distinguishable; you can show the rest, and the complete data is always in the table.

## Security

By default the server can be opened from the local network. As long as sign-in is not enabled, anyone on that network can run tests, change scenarios, and read CSV files by path. Your options:

- **Shared by a team**: enable sign-in and give everyone a role, see [Users and Roles](../users).
- **For yourself only**: limit it to your own computer:

```bat
set HOST=127.0.0.1
k6perf dashboard
```

Change the port with `set PORT=3001`.
