# Extract & batch

## Extract: get values from a response

Add `extract` to `api()` to store values in `session`:

```js
api({
    name       : '01_01_/api/login',
    url        : '/api/login',
    method     : 'POST',
    extract    : [
        { name: 'accessToken', type: 'jsonpath', path: '$.data.accessToken' },
        { name: 'sessionId',   type: 'header',   header: 'X-Session-Id'     },
        { name: 'csrf',        type: 'regex',     pattern: '"csrf":"(.*?)"'  },
    ],
});
// session.accessToken, session.sessionId, and session.csrf are available from here on
```

### Types

| `type` | Required fields | Description |
|--------|-----------------|-------------|
| `jsonpath` | `path` | JSONPath: `$.data.token` |
| `header` | `header` | Response header name |
| `regex` | `pattern` | Regex: first capture group |
| `boundary` | `left`, `right` | Text between two boundaries, like LB and RB in `web_reg_save_param` |

### Boundary

For HTML or text responses. Boundaries are matched exactly, including spaces and upper/lower case:

```js
// <input type="hidden" name="_csrf" value="a1b2c3">
{ name: 'csrf', type: 'boundary', left: 'name="_csrf" value="', right: '"' }
```

Without `all: true`, the first match is used.

### JSONPath syntax

```js
extract: [
    { name: 'token',      type: 'jsonpath', path: '$.data.token'                              },
    { name: 'userId',     type: 'jsonpath', path: '$.data.user.id'                            },
    { name: 'lastItem',   type: 'jsonpath', path: '$.data.items[-1].name'                     },

    // all: true → ordinal (session.itemId_1, _2, ..., _count + session.itemId = array)
    { name: 'itemId',     type: 'jsonpath', path: '$.data.items[*].id',          all: true    },
    { name: 'activeId',   type: 'jsonpath', path: '$.data.items[?(@.status=="active")].id', all: true },
]
```

| Syntax | Example | Description |
|--------|---------|-------------|
| `$.field` | `$.data.token` | Field from the root |
| `$.a.b.c` | `$.data.user.id` | Nested path |
| `[*]` | `$.data.items[*].id` | Every array item |
| `[n]` / `[-n]` | `[-1]` | Item n / counted from the end |
| `[start:end]` | `[0:3]` | Slice |
| `[?(@.f==v)]` | `[?(@.status=="active")]` | Filter by condition |
| `$..field` | `$..token` | Recursive search |

### notFound

| Value | Behavior | When to use it |
|-------|----------|----------------|
| `'warning'` | `console.warn`, then continue **(default)** | Most cases |
| `'error'` | `console.error`, then continue | Required fields |
| `'ignore'` | Silent | Pagination / fields that may be empty |

```js
extract: [
    { name: 'token',     type: 'jsonpath', path: '$.data.token'                           },
    { name: 'reqId',     type: 'jsonpath', path: '$.requestId',  notFound: 'error'        },
    { name: 'nextPage',  type: 'jsonpath', path: '$.nextToken',  notFound: 'ignore'       },
]
```

---

## Batch: parallel requests

`batch()` collects every `api()` inside its callback, then sends them all at once through k6's `http.batch()`.

```js
import { batch } from '../../../../framework/index.js';

transaction('BPxxx_03_LoadAssets', () => {
    batch(() => {
        api({ name: '03_01_/api/config',
              url:  '/api/config' });

        api({ name:    '03_02_/api/profile',
              url:     '/api/profile',
              extract: [{ name: 'profileId', type: 'jsonpath', path: '$.data.id' }] });

        api({ name:   '03_03_/api/menu',
              url:    '/api/menu',
              method: 'POST',
              body:   { type: 'main' } });
    });
});
```

- `api()` inside `batch()` supports all the same fields: `name`, `url`, `method`, `body`, `headers`, `extract`, `expectedStatus`, `timeout`, `excludeHeaders`, `debug`.
- The transaction name follows the surrounding `transaction()`. The old form `batch(tx, fn)` still works.
- `check`, `extract`, and `api_duration` are processed per item after all responses are back.
- When a request fails, its transaction fails too; see [Handling Failed Transactions](./transaction-fail).

::: warning
Only use `batch()` when requests really have to be sent at the same time (loading assets in parallel). For a sequential flow, use several regular `api()` calls in one `transaction()`.
:::
