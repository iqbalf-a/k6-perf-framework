# Auth

## Pilih Sesuai Kebutuhan

| Metode | Helper | Contoh |
|--------|--------|--------|
| Basic Auth | `basicAuth()` dari `framework/index.js` | `addAutoHeader('Authorization', \`Basic ${basicAuth(user, pass)}\`)` |
| Bearer / Token | `addAutoHeader` | `addAutoHeader('Authorization', \`Bearer ${session.token}\`)` |
| API Key | `addAutoHeader` | `addAutoHeader('X-Api-Key', key)` |
| Form / JSON body | — | Kirim via `body` di `api()` |

## addAutoHeader dan addHeader

| Fungsi | VuGen | Berlaku untuk |
|--------|-------|---------------|
| `addAutoHeader(nama, nilai)` | `web_add_auto_header` | **Semua** request sesudahnya, sampai iterasi selesai |
| `addHeader(nama, nilai)` | `web_add_header` | **Satu** request berikutnya saja, lalu terhapus sendiri |
| `headers: { … }` di `api()` | | Request itu saja |
| `deleteAutoHeader(nama)` | `web_revert_auto_header` | Menghentikan satu header otomatis |
| `clearAutoHeaders()` | `web_cleanup_auto_headers` | Menghentikan semua header otomatis |

```js
addAutoHeader('Authorization', `Bearer ${session.token}`);
addHeader('X-Idempotency-Key', uuid());

api({ url: '/api/transfer', method: 'POST' });   // Authorization + X-Idempotency-Key
api({ url: '/api/saldo' });                      // Authorization saja
```

Bila namanya sama, yang dipakai adalah `headers` di `api()`, lalu `addHeader`, lalu `addAutoHeader`. Di dalam `batch()`, `addHeader` berlaku untuk `api()` tepat sesudahnya.

Di Tree, keduanya tampil berbeda: **Header otomatis** dan **Header sekali pakai**, lengkap dengan jangkauannya. Tab **Headers** di tiap request menunjukkan header mana saja yang ikut terkirim dari langkah di atasnya.

`clearAutoHeaders()` dipanggil otomatis oleh `runScript` di akhir setiap iterasi — iterasi berikutnya selalu mulai dari header bersih.

## Login Sekali per VU

Taruh login di `init` supaya tidak terulang tiap iterasi — lihat [Referensi Scripting](./referensi).

## Contoh: Login → Pakai Token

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

// Token dari Login tersedia di session.token
addAutoHeader('Authorization', `Bearer ${session.token}`)

transaction('BP001_02_GetProfile', () => {
    api({
        name       : '02_01_/api/profile',
        url        : '/api/profile',
    });
});
```
