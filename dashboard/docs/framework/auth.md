# Auth

## Choose what you need

| Method | Helper | Example |
|--------|--------|---------|
| Basic Auth | `basicAuth()` from `framework/index.js` | `addAutoHeader('Authorization', \`Basic ${basicAuth(user, pass)}\`)` |
| Bearer / Token | `addAutoHeader` | `addAutoHeader('Authorization', \`Bearer ${session.token}\`)` |
| API Key | `addAutoHeader` | `addAutoHeader('X-Api-Key', key)` |
| Form / JSON body | — | Send it through `body` in `api()` |

## addAutoHeader and addHeader

| Function | VuGen | Applies to |
|----------|-------|------------|
| `addAutoHeader(name, value)` | `web_add_auto_header` | **All** following requests, until the iteration ends |
| `addHeader(name, value)` | `web_add_header` | Only the **next** request, then it is removed automatically |
| `headers: { … }` in `api()` | | That request only |
| `deleteAutoHeader(name)` | `web_revert_auto_header` | Stops one auto header |
| `clearAutoHeaders()` | `web_cleanup_auto_headers` | Stops all auto headers |

```js
addAutoHeader('Authorization', `Bearer ${session.token}`);
addHeader('X-Idempotency-Key', uuid());

api({ url: '/api/transfer', method: 'POST' });   // Authorization + X-Idempotency-Key
api({ url: '/api/balance' });                    // Authorization only
```

When names are equal, `headers` in `api()` wins, then `addHeader`, then `addAutoHeader`. Inside `batch()`, `addHeader` applies to the `api()` right after it.

The Tree shows them differently, as **Auto header** and **One-time header**, each with its reach. The **Headers** tab of a request shows which headers from earlier steps are sent along with it.

`runScript` calls `clearAutoHeaders()` at the end of every iteration, so the next one always starts with clean headers.

## Signing in once per VU

Put the login in `init` so it does not repeat in every iteration; see the [Scripting Reference](./reference).

## Example: login → use the token

```js
transaction('BP001_01_Login', () => {
    api({
        name       : '01_01_/api/login',
        url        : '/api/login',
        method     : 'POST',
        body       : { username: data.username, password: data.password },
        extract    : [
            { name: 'token', type: 'jsonpath', path: '$.data.token' },
        ],
    });
});

// The token from Login is available as session.token
addAutoHeader('Authorization', `Bearer ${session.token}`)

transaction('BP001_02_GetProfile', () => {
    api({
        name       : '02_01_/api/profile',
        url        : '/api/profile',
    });
});
```
