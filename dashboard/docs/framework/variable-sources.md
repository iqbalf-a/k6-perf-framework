# Variable sources

A BP script has three sources of variables. In the dashboard, all of them are listed in the script's **Parameters** tab, one group each:

| Group | Source | Access | Lifecycle |
|---|--------|--------|-----------|
| **Declared** | [BP parameters](#bp-parameters) | `data.date`, `data.refNo` | Prepared before the iteration starts: time, text, random numbers, and more |
| | CSV columns (optional) | `data.userName`, `data.companyId` | VU 1 always uses row 1, VU 2 row 2. Can be changed, see [CSV row rules](#csv-row-rules) |
| **From responses** | Session | `session.token`, `session.userId` | Dynamic: extracted values. When an extract finds nothing, the old value is removed |
| **From channel** | `parameter.config.js` | `parameter.BASE_URL`, `parameter.CHANNEL` | Constant, the same for all BPs and all VUs throughout the test |

```js
import { parameter } from '../parameter.config.js';

const dataset = loadCSV(import.meta.resolve('./BPxxx_data.csv'));   // remove if no CSV is needed

runScript({ dataset, name: 'BPxxx', parameter, fn: (data, session) => {
    // parameter → config    : constant, from parameter.config.js
    // data      → CSV data  : 1 row for this VU, prepared by runScript
    // session   → runtime   : filled when a response is extracted

    addAutoHeader('X-Company-Id',  data.companyId)                      // from the CSV
    addAutoHeader('Authorization', `Bearer ${session.token}`)           // from the session
    api({ url: '/path' })                                               // prefixed with parameter.BASE_URL
}});
```

A BP that needs no data per VU simply calls `runScript({ name, parameter, fn })` without `dataset`. See [Add a BP](./add-bp).

## BP parameters

Equivalent to the Parameter List in VuGen. In the dashboard, open the script, choose the **Parameters** tab, and click **Add parameter**. In code, write them in `params`:

```js
runScript({
    name: 'BPxxx', parameter,
    params: {
        date   : { type: 'time', format: 'YYYY-MM-DD', offset: -1, unit: 'day' },
        refNo  : { type: 'time', format: 'uniqHHMMSS' },                  // uniq070957
        vu     : { type: 'vuser', digits: 4 },                            // 0001
        invoice: { type: 'text', value: 'INV-{refNo}-{vu}' },             // INV-uniq070957-0001
        amount : { type: 'number', min: 1, max: 10 },
    },
    fn: (data, session) => {
        api({ url: `/api/orders?date=${data.date}`, method: 'POST', body: { ref: data.invoice, qty: data.amount } });
    },
});
```

| `type` | VuGen | Fields |
|--------|-------|--------|
| `time` | Date/Time | `format`, plus `offset` and `unit` (`second`, `minute`, `hour`, `day`, `month`, `year`) to shift the time |
| `text` | Custom | `value`. `{name}` inside it is replaced with the content of that parameter or CSV column |
| `csv` | File | `file` (result of `loadCSV()`), `column`, `next`, `update`, `end`. See [below](#more-than-one-csv-file) |
| `number` | Random Number | `min`, `max`, `digits` (padded with leading zeros) |
| `list` | | `values`, `next`: `random` (default) or `sequential` |
| `unique` | Unique Number | `prefix`. Never repeats, across all VUs and later runs |
| `randomText` | | `length`, `chars`: `alnum` (default), `digits`, `letters`, `upper`, or your own characters |
| `uuid` | | |
| `vuser` | Vuser ID | `digits` |
| `iteration` | Iteration Number | `digits` |

`update` decides when the value changes (Update value on in VuGen). `vuser`, `iteration`, and `text` do not use it.

| `update` | VuGen | Meaning |
|----------|-------|---------|
| `iteration` (default) | Each iteration | One value for every request in that iteration |
| `once` | Once | One value per VU throughout |
| `use` | Each occurrence | A new value every time it is read |

### Time format

Recognized parts are replaced with their values; other text is written as is.

| Write | Meaning | Write | Meaning |
|-------|---------|-------|---------|
| `YYYY`, `YY` | Year | `HH` | Hour, 00 to 23 |
| `MM`, `MMM`, `MMMM` | Month: 03, Mar, March | `mm` | Minute |
| `DD` | Day | `ss`, `SSS` | Second, millisecond |

- `MM` after an hour or before seconds is read as minutes, so `HHMMSS` equals `HHmmss`.
- Text that happens to contain one of these goes inside `[ ]`: `[ADD]-YYYY` becomes `ADD-2026`.
- `EPOCH_MS` and `EPOCH` give the time since 1970 in milliseconds and seconds.
- The same format applies to `today()`, `daysAgo()`, and the other date functions.

::: warning
Time down to the second is not unique: two VUs in the same second get the same value. Combine it with the VU number in a `text` parameter, like `invoice` above, or use `unique`.
:::

### More than one CSV file

The first CSV file becomes the `dataset`, and all of its columns are readable right away. Further files are used per column:

```js
const stock = loadCSV(import.meta.resolve('./stock.csv'));
// in params:
code : { type: 'csv', file: stock, column: 'code',  next: 'unique', update: 'iteration' },
price: { type: 'csv', file: stock, column: 'price', next: 'unique', update: 'iteration' },
```

Parameters from the same file with the same rule always use the same row (Same line as in VuGen). `next`, `update`, and `end` mean the same as in the rules below; here the default `update` is `iteration`.

## CSV row rules

Equivalent to the Parameter window in VuGen. In the dashboard, click one of the columns in the **Parameters** tab, or the top row of the script in the Tree. In code, write a `dataRule`:

```js
runScript({
    name: 'BPxxx', parameter, dataset,
    dataRule: { next: 'unique', update: 'iteration', end: 'abort' },
    fn: (data, session) => { /* data = the row for this iteration */ },
});
```

| `dataRule` | VuGen | Options |
|------------|-------|---------|
| `next` | Select next row | `unique` (default), `sequential`, `random` |
| `update` | Update value on | `once` (default), `iteration` |
| `end` | When out of values | `abort`, `cycle`, `last`. Defaults to `abort` for `unique` and `cycle` for `sequential` |

Example with 6 rows and 2 VUs:

| Rule | VU 1 | VU 2 | Suited to |
|------|------|------|-----------|
| `unique` + `once` (without `dataRule`) | 1, 1, 1 | 2, 2, 2 | One account per VU |
| `unique` + `iteration` | 1, 2, 3 | 4, 5, 6 | Single-use data, e.g. invoice numbers |
| `sequential` + `iteration` | 1, 2, 3 | 1, 2, 3 | Data that may be shared |
| `random` + `iteration` | random | random | Searches, product choices |

- `unique` + `iteration` divides the file evenly among all VUs of the BP, so no row is ever used by two VUs. Prepare at least VUs × iterations per VU. Rows left over from the division are not used.
- When a VU's share runs out: `abort` makes that VU stop sending requests and write one error to the log, `cycle` starts again from its first row, `last` keeps using its last row.
- With `unique` + `abort`, the test stops when there are fewer rows than VUs.
- The rule applies to a whole row, so usernames and passwords always belong together.
- Values in `init` are read once. If the login uses `data` in `init`, it keeps using that VU's first row.
- The **Run** module checks whether there are enough rows before the test starts.

`.dat` files from VuGen can be used directly with `loadCSV()`, separated by commas, semicolons, or tabs, as long as the first row contains the column names.

::: tip
At a glance: `parameter.xxx` = static config, `data.xxx` = BP parameters and CSV, `session.xxx` = values extracted at run time.
:::
