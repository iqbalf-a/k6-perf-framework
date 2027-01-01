# Scripting Reference

A summary of everything available in BP scripts. All of it is imported from `framework/index.js`.

## Script Structure

```js
import { runScript, transaction, api, addAutoHeader, think } from '../../../../framework/index.js';
import { parameter } from '../parameter.config.js';

export function BP001_Transfer() {
    runScript({ name: 'BP001', parameter,
        init: (data, session) => {                    // once per VU
            transaction('BP001_00_Login', () => {
                api({ url: '/api/login', method: 'POST', body: { user: 'a', pass: 'b' },
                      extract: [{ name: 'token', type: 'jsonpath', path: '$.data.token' }] });
            });
            addAutoHeader('Authorization', `Bearer ${session.token}`);
        },
        fn: (data, session) => {                      // every iteration
            transaction('BP001_01_Transfer', () => {
                api({ url: '/api/transfer', method: 'POST', body: { amount: 10000 },
                      expectBody: (json) => json.status === '00' });
            });
            think(1, 3);
        },
    });
}
```

## runScript

| Option | Required | Description |
|--------|----------|-------------|
| `name` | yes | BP name, shown in error messages |
| `fn(data, session)` | yes | Business flow, run in every iteration |
| `init(data, session)` | | Runs once per VU before the first iteration, equivalent to `vuser_init` |
| `parameter` | | Object from `parameter.config.js`. `BASE_URL`, `CHANNEL`, and `TIMEOUT` (timeout of each request, in seconds) are read from it |
| `dataset` | | Result of `loadCSV()`. Leave it out when the BP needs no CSV |
| `params` | | BP parameters: time, text, CSV, random number, VU number, and more, read with `data.name`. See [BP parameters](./variable-sources#bp-parameters) |
| `dataRule` | | How CSV rows are selected. See [CSV row rules](./variable-sources#csv-row-rules). Without it each VU keeps using one row |

### Signing In Once with init

Without `init`, a login inside `fn` is repeated in every iteration. Use `init` when the login is not part of the load you want to measure.

- The session, auto headers, and cookies from `init` are restored at the start of every iteration. Values that `fn` adds to the session do not carry over to the next iteration.
- When `init` fails, the iteration stops and `init` is tried again in the next one.
- When a 401 response is received (expired token), `init` runs again in the next iteration.
- Cookies are restored for the servers visited during `init`. Cookies shared between subdomains have to be sent manually.

Without `init`, the session is kept between iterations.

## api

| Field | Default | Description |
|-------|---------|-------------|
| `url` | | Starts with `/` → `parameter.BASE_URL` is added automatically. Full URLs work too |
| `name` | path of `url` | Name in reports. Ids in the path (UUIDs or at least 5 digits) are written as `{id}` automatically |
| `method` | `GET` | |
| `body` | | Object → sent as JSON. With the header `Content-Type: application/x-www-form-urlencoded`, an object is sent as a form. With a file in it, a form with files: see [Sending files](#sending-files). Strings are sent as is |
| `headers` | | Additions for this request only |
| `excludeHeaders` | | Array of auto header names not sent with this request |
| `expectedStatus` | `200` | Number or array |
| `timeout` | | Timeout in seconds, e.g. `10`. After that the request is stopped and recorded as failed. Default: `parameter.TIMEOUT`, or 60 |
| `expectBody` | | Expected response content, see below |
| `extract` | | See [Extract & Batch](./extract-batch) |
| `transaction` | the running transaction | Not needed when `api()` is inside `transaction()` |
| `debug` | `false` | Print this request and response to the log |

### expectBody

Many APIs answer `200 OK` even when the transaction is rejected. With `expectBody`, such a response is recorded as failed.

```js
api({ url: '/api/transfer', expectBody: '"status":"00"' });                  // contains the text
api({ url: '/api/transfer', expectBody: /"status":\s*"0[01]"/ });            // matches the pattern
api({ url: '/api/transfer', expectBody: (json) => json.data.balance > 0 });  // your own rule
```

Failures appear in the **Transactions** and **Checks** tables ("response content matches"). The **APIs** table and the `http_req_failed` metric only judge the HTTP status.

### Sending Files

Load the file with `loadFile()` at the top of the script, outside the exported function. k6 cannot open files while the test runs.

```js
const photo = loadFile(import.meta.resolve('./photo.jpg'));          // next to the BP script

api({ url: '/documents', method: 'POST', body: { type: 'ID', photo } });   // form with files (multipart/form-data)
api({ url: '/storage/abc', method: 'PUT', body: photo });                  // only the content of the file
```

- The `Content-Type` is set for you: with its boundary for a form, or from the file extension for a single file. For a single file you can replace it with `headers`.
- Objects and arrays inside a form with files are sent as JSON text. One field holds one file.
- `loadFile(path, { name: 'id-card.jpg', type: 'image/jpeg' })` changes the file name and type that are sent.
- Every VU keeps its own copy of the file in memory: 100 VUs with a 5 MB file need about 500 MB. Use small files for tests with many VUs.
- In logs and in the **Response** panel, a file is shown as its name, type, and size, never its content.

## Other Functions

| Function | Description |
|----------|-------------|
| `transaction(name, fn)` | One transaction; a failed API inside it stops the iteration |
| `batch(fn)` | Send every `api()` inside it in parallel |
| `think(2)` / `think(1, 3)` | Fixed / random think time (seconds) |
| `oneOf([{ percent: 70, run: () => { … } }, …])` | Run one of the options at random. `name` is optional. Below 100% in total, nothing runs in the rest |
| `addAutoHeader(k, v)` | Header on all following requests. Stopped with `deleteAutoHeader(k)` or `clearAutoHeaders()` |
| `addHeader(k, v)` | Header on the next request only. See [the difference](./auth#addautoheader-and-addheader) |
| `loadFile(path)` | A file to send in a request, see [Sending files](#sending-files) |
| `basicAuth(user, pass)` | Base64 value for Basic Auth |
| `uuid()` | UUID v4, e.g. for `X-Request-Id` |
| `uniqueNumber('REF')` | 16-digit number that never repeats across VUs and runs. The prefix is optional |
| `randomInt(1, 10)` | Random integer, 10 included |
| `randomItem(['a', 'b'])` | One random array item |
| `randomString(8)` | Random lowercase letters and digits |
| `today()`, `yesterday()`, `daysAgo(n)`, `daysAhead(n)`, … | Dates in a [free format](./variable-sources#time-format), see `framework/utils/dateHelper.js` |
| `throw new IterationAbortError('reason')` | Stop this iteration |
