# Getting started

## Prerequisites

| Requirement | Description |
|-------------|-------------|
| **k6 binary** | Download from [github.com/grafana/k6/releases](https://github.com/grafana/k6/releases). Put `k6.exe` in the `bin\` folder. |
| **Node.js** | For IDE autocomplete (`@types/k6`) and to run the k6 Dashboard. |
| **CMD** | The Windows Command Prompt. All commands are run from here. |

Expected folder structure (self-contained):

```
k6-perf-framework/
├── bin\k6.exe          ← the runtime goes here
├── k6perf.cmd          ← entry point (CMD)
├── framework\
├── workspace\
└── dashboard\
```

## Installation

```bat
:: 1. Clone the repo
git clone https://github.com/iqbalf-a/k6-perf-framework.git
cd k6-perf-framework

:: 2. Put k6.exe in bin\, then verify it
bin\k6.exe version

:: 3. Install type definitions (IDE autocomplete)
npm install
```

## First run

```bat
:: Run the example scenario (public QuickPizza API, 1 VU, 1 iteration)
k6perf run -Scenario scenario_example -Mode testhit
```

Expected output:

```
========================================
 k6 Test Runner
========================================
 Scenario  : scenario_example
 Mode      : testhit
 VUs       : (from scenario/mode)
 Iterations: (default)
 Test ID   : scenario_example_testhit_...
 Debug     : 0   CSV: 0   Dashboard: 0   Prometheus: 0
========================================
```

If you get the error `k6 not found`, make sure `k6.exe` is in the `bin\` folder.

List the available scenarios & channels:

```bat
k6perf list
```

## Next steps

- [Running Tests](./running-tests): modes, parameters, and sample commands
- [Scripts Module](./framework/script-generator): build and test scripts in the dashboard
- [Add a BP](./framework/add-bp): create your first Business Process script
- [k6 Dashboard](./observability/k6-dashboard): run and analyze tests without Grafana
- [Grafana Stack](./observability/grafana): send metrics to Prometheus + Grafana (the `-Prometheus` flag)
