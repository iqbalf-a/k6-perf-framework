# Handling failed transactions

## Automatic behavior

When an API responds with a status other than the expected one (**200** by default), the framework automatically:

1. **Stops**: the remaining APIs in the same transaction are not executed.
2. **Records a failure**: `trx_count_fail` and `trx_duration_fail` are recorded with the transaction tag.
3. **Exits the iteration**: `IterationAbortError` is thrown and the VU's iteration ends immediately.
4. **Logs the error**: a message is printed to the console (and sent to Loki when `LOKI_URL` is set).
5. **Resets headers**: `clearAutoHeaders()` is called in `finally`.

Inside `batch()`, all responses are processed first; if any of them failed, the transaction is recorded as failed and the iteration stops.

This is equivalent to `lr_exit(LR_EXIT_ITERATION_AND_CONTINUE, ...)` in LoadRunner.

```js
export function BPxxx_Name() {
    runScript({ dataset, name: 'BPxxx', parameter, fn: (data, session) => {

        transaction('BPxxx_01_Login', () => {
            api({ ... });
        });
        sleep(1);

        // This line only runs when Login succeeds
        // If Login fails → the iteration has already ended above
        transaction('BPxxx_02_GetData', () => {
            api({ ... });
        });

    }});
}
```

## Success status other than 200

For APIs that are meant to answer with another status (e.g. `201 Created`), set `expectedStatus` to a number or an array:

```js
api({ name: '01_02_/api/orders', url: '/api/orders', method: 'POST', body, expectedStatus: 201 });
api({ name: '01_03_/api/cart',   url: '/api/cart',   expectedStatus: [200, 204] });
```

k6's built-in `expected_response` tag and `http_req_failed` metric follow the same rule, so the error figures in the k6 Dashboard and Grafana agree with the checks.

## Status 200 with an error inside

Use `expectBody` so a response like `{"status":"99"}` is recorded as failed:

```js
api({ name: '01_04_/api/transfer', url: '/api/transfer', method: 'POST', body, expectBody: (json) => json.status === '00' });
```

See the [Scripting Reference](./reference) for other forms.

## Stopping manually with IterationAbortError

Stop an iteration explicitly by throwing `IterationAbortError`, useful to validate business conditions before the flow starts.

```js
import { IterationAbortError } from '../../../../framework/index.js';

export function BPxxx_Name() {
    runScript({ dataset, name: 'BPxxx', parameter, fn: (data, session) => {

        if (!data.companyId) {
            throw new IterationAbortError('companyId is empty, skipping this iteration');
        }

        transaction('BPxxx_01_Login', () => { api({ ... }); });

    }});
}
```

Console output:

```
[BPxxx_Name] iteration aborted, transaction failed: companyId is empty, skipping this iteration
```

`clearAutoHeaders()` is still called automatically in `finally`, so the next iteration starts with clean headers.
