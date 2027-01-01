# Folder Structure

```
k6-perf-framework/
│
├── bin/
│   └── k6.exe                    # k6 runtime (portable, not committed)
│
├── k6perf.cmd                    # ★ Entry point (CMD): run / list / dashboard
├── run.bat                       # Shim for the old name (deprecated) → k6perf
│
├── framework/                    # Framework core: only change it when needed
│   ├── index.js                  # ★ BARREL: single import point for the entire API
│   ├── core/
│   │   ├── config.js             # createOptions(), dispatchVu(), distributeVus()
│   │   ├── loadModel.js          # VU allocation & ramp calculations (also used by the dashboard)
│   │   ├── runScript.js          # BP entry point
│   │   ├── session.js            # Per-VU key-value store
│   │   ├── vuContext.js          # Maps VU → user index
│   │   ├── metrics.js            # Custom metrics: api_duration, trx_duration
│   │   ├── oneOf.js              # Runs one of several options at random
│   │   └── think.js              # User think time
│   │
│   ├── http/
│   │   ├── api.js                # A single request
│   │   ├── request.js            # Request/response processing, used by api() & batch()
│   │   ├── body.js               # JSON, form, and form with files
│   │   ├── batch.js              # Parallel requests: batch(() => { api(); api(); })
│   │   ├── _batchState.js        # Per-VU queue for batch (internal)
│   │   ├── _trxState.js          # The running transaction (internal)
│   │   ├── inspect.js            # Data for the Test button in the dashboard
│   │   ├── headers.js            # Auto headers per VU
│   │   ├── extract.js            # Extracts response values (jsonpath/header/regex/boundary)
│   │   └── transaction.js        # Grouping + TPS metrics (pass/fail) + IterationAbortError
│   │
│   ├── auth/basicAuth.js         # basicAuth(username, password) → base64
│   ├── data/
│   │   ├── csvLoader.js          # Load CSV → SharedArray (cached)
│   │   ├── fileLoader.js         # loadFile(): files sent in requests
│   │   ├── dataRule.js           # Row rules: unique, sequential, random
│   │   └── userProvider.js       # Row for the current VU & iteration
│   ├── utils/
│   │   ├── csv.js                # CSV parser
│   │   ├── dateHelper.js         # today(), daysAgo(), year, etc.
│   │   ├── redact.js             # Redacts passwords/tokens in logs
│   │   ├── random.js             # uuid(), randomInt(), randomItem(), randomString()
│   │   ├── expectBody.js         # Matches response content
│   │   ├── boundary.js           # Text between two boundaries (LB/RB)
│   │   ├── timeout.js            # Request timeout
│   │   ├── changes.js            # Session changes between requests, for the Test button
│   │   ├── stablePath.js         # /orders/100234 → /orders/{id} for tags & check names
│   │   ├── watchColumns.js       # Detects missing CSV columns
│   │   └── jsonpath.js           # jsonpath helper
│   └── observability/
│       ├── loki.js                  # pushLoki(): sends error logs to Loki
│       ├── prometheus.env           # remote write config (host & trend stats)
│       ├── k6-perf-framework_grafana.json
│       ├── k6-perf-framework_loki.yml
│       └── k6-perf-framework_prometheus.yml
│
├── workspace/                    # ★ Edit here
│   ├── scenarios/
│   │   ├── scenario_template.js
│   │   └── scenario_example.js
│   └── scripts/
│       ├── _template/
│       │   ├── parameter.config.js
│       │   ├── TransactionGeneral/
│       │   │   ├── index.js
│       │   │   ├── Login.js
│       │   │   └── Logout.js
│       │   └── BPxxx_Name/
│       │       ├── BPxxx_Name.js
│       │       ├── BPxxx_data.csv    # optional
│       │       └── photo.jpg         # optional, a file sent in a request
│       └── _exampleChannel/
│           ├── parameter.config.js
│           └── PizzaOrder/
│               ├── PizzaOrder.js
│               └── PizzaOrder_data.csv
│
├── results/                      # Test CSV output (created automatically)
├── .studio/                      # Dashboard accounts, settings, and schedules, and recently deleted files (trash/)
│
├── tests/                        # Unit tests, run: npm test
│
└── dashboard/                    # Web dashboard: scripts, scenarios, runs, analysis, docs
    ├── server.js                 # Express: upload, analysis, docs
    ├── routes/runner.js          # Scenario, run, stop, and inspect endpoints
    ├── lib/                      # CSV analysis (DuckDB), k6 process, live log & statistics
    ├── shared/scenario.js        # Reads/writes scenario files (server & UI)
    ├── docs/                     # Documentation source (Markdown)
    ├── src/                      # React app: modules/, components/, lib/
    └── dist/                     # Build output (committed)
```

::: tip
The `framework/` folder is the core: just import from `framework/index.js`.
All customization happens in `workspace/`. The `dashboard/` folder is standalone
tooling (Node.js) that k6 never executes.
:::

## Importing from the Framework

The entire API is available from one barrel:

```js
import {
    runScript, transaction, api, batch, addAutoHeader, loadCSV,
} from '../../../../framework/index.js';   // from a BP file
```

For scenarios:

```js
import { MODE, createOptions, dispatchVu, setBpList } from '../../framework/index.js';
```
