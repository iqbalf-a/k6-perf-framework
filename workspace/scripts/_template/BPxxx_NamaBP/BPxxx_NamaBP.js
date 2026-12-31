// ─────────────────────────────────────────────────────────────────────────────
// TEMPLATE: Script BP baru — salin folder ini, rename BPxxx_NamaBP
// ─────────────────────────────────────────────────────────────────────────────
import { sleep } from 'k6';
// Semua API framework tersedia dari satu barrel. Tambahkan yang dipakai:
//   addAutoHeader, deleteAutoHeader, clearAutoHeaders, batch, basicAuth,
//   IterationAbortError, year, today, daysAgo, getSession, pushLoki, ...
import {
    runScript, transaction, api,
} from '../../../../framework/index.js';
import { parameter } from '../parameter.config.js';
// parameter.CHANNEL opsional — uncomment CHANNEL di parameter.config.js dan pass parameter ke runScript
// jika tidak di-set, tag group Grafana default: '::default'
// import { Login, Logout } from '../TransactionGeneral/index.js';

// ── Data CSV (OPSIONAL) — hanya bila flow butuh data berbeda per VU ───────────
// Butuh CSV : uncomment 2 baris di bawah + `dataset` di runScript().
// Tidak     : biarkan, dan hapus BPxxx_data.csv dari folder BP ini.
// import { loadCSV } from '../../../../framework/index.js';
// const dataset = loadCSV(import.meta.resolve('./BPxxx_data.csv'));

export function BPxxx_NamaBP() {
    runScript({ /* dataset, */ name: 'BPxxx', parameter, fn: (data, session) => {
        // data    — baris CSV sesuai VU (data.userName, dll); hanya bila dataset dipakai
        // session — nilai hasil extract tersimpan di sini (session.token, dll); opsional
        let tx = '';

        // ── Header global — berlaku untuk SEMUA request setelah baris ini ────────
        // (contoh dengan data.xxx di file ini butuh dataset)
        // addAutoHeader('Authorization', `Basic ${basicAuth(data.userName, data.password)}`);
        // addAutoHeader('X-Company-Id', data.companyId);

        // ── Transaksi umum (uncomment jika dipakai) ───────────────────────────────
        // tx = 'BPxxx_01_Login';
        // Login(tx, data);   // butuh dataset
        // sleep(1);

        // ── Single API (JSON body) ────────────────────────────────────────────────
        // tx = 'BPxxx_01_NamaTransaksi';
        // transaction(tx, () => {
        //     api({
        //         name       : '01_01_nama-endpoint',
        //         url        : `${parameter.BASE_URL}/path/to/endpoint`,
        //         method     : 'POST',
        //         body       : JSON.stringify({ key: 'value' }),
        //         transaction: tx,
        //         headers    : { 'X-Channel': 'web' },
        //         expectedStatus: [200, 201],   // opsional; default hanya 200 = sukses
        //     });
        // });
        // sleep(1);

        // ── Single API (form-urlencoded) ──────────────────────────────────────────
        // tx = 'BPxxx_02_NamaTransaksi';
        // transaction(tx, () => {
        //     api({
        //         name       : '02_01_nama-endpoint',
        //         url        : `${parameter.BASE_URL}/path/to/endpoint`,
        //         method     : 'POST',
        //         body       : `grant_type=password&username=${data.userName}&password=${data.password}`,
        //         transaction: tx,
        //         headers    : { 'Content-Type': 'application/x-www-form-urlencoded' },
        //     });
        // });
        // sleep(1);

        // ── Extract single dari response ──────────────────────────────────────────
        // tx = 'BPxxx_03_NamaTransaksi';
        // transaction(tx, () => {
        //     api({
        //         name       : '03_01_nama-endpoint',
        //         url        : `${parameter.BASE_URL}/path/to/endpoint`,
        //         method     : 'POST',
        //         body       : JSON.stringify({ key: 'value' }),
        //         transaction: tx,
        //         extract    : [
        //             { name: 'accessToken', type: 'jsonpath', path: '$.data.accessToken' },
        //             { name: 'sessionId',   type: 'header',   header: 'X-Session-Id'     },
        //             { name: 'csrfToken',   type: 'regex',    pattern: '"csrf":"(.*?)"'  },
        //             // notFound (opsional) — perilaku jika path tidak ketemu, setara NOTFOUND VuGen:
        //             //   'warning' (default) — console.warn, lanjut
        //             //   'error'             — console.error, lanjut
        //             //   'ignore'            — silent, untuk loop/pagination yang memang boleh kosong
        //             { name: 'nextToken', type: 'jsonpath', path: '$.data.nextToken', notFound: 'ignore' },
        //         ],
        //     });
        // });
        // addAutoHeader('Authorization', `Bearer ${session.accessToken}`);
        // sleep(1);

        // ── Extract all — setara Select Ordinal: All di VuGen ─────────────────────
        // tx = 'BPxxx_04_NamaList';
        // transaction(tx, () => {
        //     api({
        //         name       : '04_01_nama-list-endpoint',
        //         url        : `${parameter.BASE_URL}/path/to/list`,
        //         method     : 'GET',
        //         transaction: tx,
        //         extract    : [
        //             // single value
        //             { name: 'itemName',  type: 'jsonpath', path: '$.data.name' },
        //
        //             // semua id dari array → all: true untuk format ordinal
        //             { name: 'itemId',    type: 'jsonpath', path: '$.data.items[*].id',    all: true },
        //             // → session.itemId_1, session.itemId_2, ..., session.itemId_count
        //
        //             // filter kondisi — semua id dengan status active
        //             { name: 'activeId',  type: 'jsonpath', path: '$.data.items[?(@.status=="active")].id', all: true },
        //
        //             // filter angka — semua name dengan price < 10
        //             { name: 'cheapItem', type: 'jsonpath', path: '$.data.items[?(@.price<10)].name', all: true },
        //
        //             // index — item terakhir
        //             { name: 'lastItem',  type: 'jsonpath', path: '$.data.items[-1].name' },
        //
        //             // recursive search — cari field 'token' di mana pun dalam response
        //             { name: 'token',     type: 'jsonpath', path: '$..token' },
        //
        //             // regex semua match
        //             { name: 'ref',       type: 'regex',    pattern: '"ref":"(.*?)"', all: true },
        //         ],
        //     });
        // });
        // sleep(1);

        // ── Batch — beberapa request PARALEL dalam satu transaksi ────────────────
        // api() di dalam callback TIDAK langsung execute — dikumpulkan dulu,
        // lalu batch() kirim semuanya serentak via http.batch() setelah fn() selesai.
        // tx = 'BPxxx_05_NamaBatch';
        // transaction(tx, () => {
        //     batch(tx, () => {
        //         api({ name: '05_01_endpoint-a', url: `${parameter.BASE_URL}/path/a`,
        //              extract: [{ name: 'configValue', type: 'jsonpath', path: '$.data.value' }] });
        //         api({ name: '05_02_endpoint-b', url: `${parameter.BASE_URL}/path/b`,
        //              method: 'POST', body: JSON.stringify({ key: 'val' }) });
        //     });
        // });
        // sleep(1);

        // tx = 'BPxxx_99_Logout';
        // Logout(tx);

        sleep(5);
    }});
}
