# Extract & Batch

## Extract — Ambil Nilai dari Response

Tambahkan `extract` di dalam `api()` untuk menyimpan nilai ke `session`:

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
// session.accessToken, session.sessionId, session.csrf tersedia setelah ini
```

### Type

| `type` | Field wajib | Keterangan |
|--------|-------------|------------|
| `jsonpath` | `path` | JSONPath: `$.data.token` |
| `header` | `header` | Nama response header |
| `regex` | `pattern` | Regex — capture group pertama |
| `boundary` | `left`, `right` | Teks di antara dua batas, seperti LB dan RB di `web_reg_save_param` |

### Boundary

Untuk response HTML atau teks. Batas dicocokkan apa adanya, termasuk spasi dan huruf besar:

```js
// <input type="hidden" name="_csrf" value="a1b2c3">
{ name: 'csrf', type: 'boundary', left: 'name="_csrf" value="', right: '"' }
```

Tanpa `all: true`, yang diambil adalah yang pertama ditemukan.

### JSONPath Syntax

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

| Syntax | Contoh | Keterangan |
|--------|--------|------------|
| `$.field` | `$.data.token` | Field dari root |
| `$.a.b.c` | `$.data.user.id` | Path bersarang |
| `[*]` | `$.data.items[*].id` | Semua item array |
| `[n]` / `[-n]` | `[-1]` | Index ke-n / dari belakang |
| `[start:end]` | `[0:3]` | Slice |
| `[?(@.f==v)]` | `[?(@.status=="active")]` | Filter kondisi |
| `$..field` | `$..token` | Recursive search |

### notFound

| Nilai | Perilaku | Kapan dipakai |
|-------|----------|---------------|
| `'warning'` | `console.warn` lalu lanjut **(default)** | Kebanyakan kasus |
| `'error'` | `console.error` lalu lanjut | Field wajib |
| `'ignore'` | Silent | Pagination / field boleh kosong |

```js
extract: [
    { name: 'token',     type: 'jsonpath', path: '$.data.token'                           },
    { name: 'reqId',     type: 'jsonpath', path: '$.requestId',  notFound: 'error'        },
    { name: 'nextPage',  type: 'jsonpath', path: '$.nextToken',  notFound: 'ignore'       },
]
```

---

## Batch — Request Paralel

`batch()` mengumpulkan semua `api()` di dalam callback, lalu mengirimnya serentak via `http.batch()` k6.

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

- `api()` di dalam `batch()` mendukung semua field yang sama: `name`, `url`, `method`, `body`, `headers`, `extract`, `expectedStatus`, `timeout`, `excludeHeaders`, `debug`.
- Nama transaksi mengikuti `transaction()` yang membungkusnya. Bentuk lama `batch(tx, fn)` tetap bisa dipakai.
- `check`, `extract`, dan `api_duration` diproses per item setelah semua response kembali.
- Bila ada request yang gagal, transaksinya ikut gagal — lihat [Menangani Transaksi Gagal](./transaction-fail).

::: warning
Gunakan `batch()` hanya jika request memang perlu dikirim serentak (load aset paralel). Untuk sequential flow, gunakan beberapa `api()` biasa dalam satu `transaction()`.
:::
