# Add a BP

This page describes the manual way. The dashboard is faster: build the script in the [Scripts module](./script-generator), or record it in the browser with [Import cURL & HAR](./import).

## 1. Create the BP folder

Copy the template into the project folder:

```
workspace/scripts/ProjectName/BPxxx_Name/
├── BPxxx_Name.js      ← copy from workspace/scripts/_template/BPxxx_Name/
└── BPxxx_data.csv     ← optional, delete it if the BP needs no CSV data
```

## 2. Write the BP script

```js
import { sleep } from 'k6';
import {
    runScript, transaction, api,
} from '../../../../framework/index.js';
import { parameter } from '../parameter.config.js';

export function BPxxx_Name() {
    runScript({ name: 'BPxxx', parameter, fn: (data, session) => {
        transaction('BPxxx_01_TransactionName', () => {
            api({
                name       : '01_01_endpoint-name',
                url        : '/path/to/endpoint',
                method     : 'POST',
                body       : { key: 'value' },
            });
        });
        sleep(1);
    }});
}
```

### Need different data per VU?

Add `loadCSV` and `dataset`, then read the columns through `data`:

```js
import { runScript, loadCSV, transaction, api } from '../../../../framework/index.js';

const dataset = loadCSV(import.meta.resolve('./BPxxx_data.csv'));

export function BPxxx_Name() {
    runScript({ dataset, name: 'BPxxx', parameter, fn: (data, session) => {
        // data.userName, data.password, ... = columns in the CSV header
    }});
}
```

| Situation | Behavior |
|-----------|----------|
| `dataset` is not set | The BP runs without a CSV. The number of VUs is not limited by the number of rows |
| `dataset` is not set, but the script reads `data.xxx` | The test stops with a message that names the column |
| The script reads a column that is not in the CSV (e.g. a typo) | A warning in the log, once per VU for each column; the test continues and the value is `undefined` |
| The CSV file is empty / has only a header | The test does not start |
| Fewer CSV rows than VUs (`loadtest`/`stress`) | The test stops |
| You need a date, reference number, or random value | Add [`params`](./variable-sources#bp-parameters), no CSV needed |
| You need a new row every iteration, or single-use data | Add a [`dataRule`](./variable-sources#csv-row-rules) |

For columns that really are optional, check with `'promoCode' in data` first so the warning does not appear.

Every `api()` and `runScript()` option is listed in the [Scripting Reference](./reference).

## 3. Register it in a scenario

```js
// workspace/scenarios/scenario_myproject.js
import { BPxxx_Name } from '../scripts/ProjectName/BPxxx_Name/BPxxx_Name.js';

const bpList = [
    { name: 'BPxxx', users: 5, fn: BPxxx_Name, thinkTime: 1 },
];
```

That's all. No other files need to change.

## VU distribution

```
bpList = [{ BP001, users: 5 }, { BP002, users: 3 }]

VU 1–5  → BP001  (user index 0–4 → CSV rows 1–5)
VU 6–8  → BP002  (user index 0–2 → CSV rows 1–3)
```

::: tip
This applies to BPs that use a CSV. Each VU gets the same CSV row in every iteration, unless its [rule](./variable-sources#csv-row-rules) is changed.
:::
