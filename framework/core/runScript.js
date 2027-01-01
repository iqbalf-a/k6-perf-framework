import { takeData } from '../data/userProvider.js';
import http from 'k6/http';
import { sleep } from 'k6';
import { getSession } from './session.js';
import { IterationAbortError } from '../http/transaction.js';
import { runState } from '../http/_trxState.js';
import { clearAutoHeaders, restoreHeaders, snapshotHeaders } from '../http/headers.js';
import { pushLoki } from '../observability/loki.js';
import { toTimeout } from '../utils/timeout.js';
import { inspectActive, emitIteration } from '../http/inspect.js';

// Entry point standar untuk setiap fungsi BP — setara "Action" di LoadRunner VuGen.
// Menangani: ambil data VU, set session.channel, try/catch IterationAbortError,
// dan clearAutoHeaders di finally — sehingga BP author hanya fokus ke flow bisnis.
//
// Parameter:
//   dataset   — [opsional] hasil loadCSV(). Tidak butuh CSV? Jangan tulis dataset sama
//               sekali; jumlah VU BP itu juga tidak lagi dibatasi jumlah baris CSV
//   dataRule  — [opsional] cara memilih baris CSV, setara jendela Parameter di VuGen:
//               { next: 'unique' | 'sequential' | 'random', update: 'once' | 'iteration',
//                 end: 'abort' | 'cycle' | 'last' }. Lihat framework/data/dataRule.js.
//               Default: satu baris tetap untuk tiap VU
//   params    — [opsional] parameter BP, setara Parameter List di VuGen: waktu, teks, CSV,
//               angka acak, daftar, nomor VU, dan lainnya. Dibaca lewat data.nama.
//               mis. { tanggal: { type: 'time', format: 'YYYY-MM-DD' } }. Lihat
//               framework/data/params.js
//   name      — nama BP untuk pesan error (biasanya nama fungsi BP)
//   parameter — [opsional] object dari parameter.config.js; parameter.CHANNEL dipakai
//               sebagai label group Grafana (tag: ::CHANNEL); default: 'default'
//               parameter.TIMEOUT (detik) = batas tunggu tiap request; default: 60
//               parameter.BASE_URL dipakai untuk url relatif: api({ url: '/api/login' })
//   init      — [opsional] init(data, session): dijalankan SEKALI per VU, sebelum iterasi
//               pertama (setara vuser_init), biasanya login. Session, auto-header, dan
//               cookie hasilnya dipulihkan di awal tiap iterasi. Diulang bila init gagal
//               atau ada response 401 (token kedaluwarsa).
//   fn        — flow bisnis per iterasi: fn(data, session)
//
// Untuk stop iterasi dengan pesan custom, lempar IterationAbortError dari dalam fn:
//   import { IterationAbortError } from '../../../../framework/index.js';
//   throw new IterationAbortError('alasan custom');
//   → output: [NamaBP] iterasi dibatalkan — transaksi gagal: alasan custom
export function runScript(options) {
    const { name, parameter, init, fn } = options;
    const taken = takeData(options);
    // Jatah baris VU ini habis (end: 'abort'). k6 tidak bisa menghentikan satu VU, jadi
    // VU ini menunggu tanpa mengirim request sampai test selesai.
    if (!taken) { sleep(1); return; }
    const { data, row, live } = taken;
    const session = getSession();
    session.channel = parameter?.CHANNEL;   // jika tidak di-set → transaction() pakai 'default'

    runState.baseUrl = parameter?.BASE_URL || '';
    runState.timeout = toTimeout(parameter?.TIMEOUT);
    runState.unauthorized = false;
    if (inspectActive && __ITER > 0 && Number(__ENV.ITER_DELAY) > 0) sleep(Number(__ENV.ITER_DELAY));
    if (inspectActive) emitIteration(data, row, live);

    try {
        if (init) startFromInit(name, session, () => init(data, session));
        fn(data, session);
    } catch (e) {
        if (e instanceof IterationAbortError) {
            if (e.logged) return;
            const msg = `[${name}] iterasi dibatalkan — transaksi gagal: ${e.message}`;
            console.error(msg);
            pushLoki('error', msg);
        } else {
            throw e;
        }
    } finally {
        clearAutoHeaders();
        if (runState.unauthorized) delete inits[name];
    }
}

// Hasil init per BP milik VU ini: { session, headers, cookies }
const inits = {};

function startFromInit(name, session, init) {
    const saved = inits[name];
    Object.keys(session).forEach(k => { if (k !== 'channel') delete session[k]; });
    if (saved) {
        Object.assign(session, saved.session);
        restoreHeaders(saved.headers);
        saved.cookies.forEach(([url, key, value]) => http.cookieJar().set(url, key, value, { path: '/' }));
        return;
    }

    runState.visited = new Set();
    try {
        init();
        inits[name] = { session: { ...session }, headers: snapshotHeaders(), cookies: collectCookies(runState.visited) };
        restoreHeaders(inits[name].headers);   // addHeader yang tersisa tidak ikut ke fn, sama seperti iterasi berikutnya
    } finally {
        runState.visited = null;
    }
}

// k6 mengosongkan cookie di tiap iterasi, jadi cookie login harus dicatat sendiri.
function collectCookies(urls) {
    const jar = http.cookieJar();
    const found = {};
    urls.forEach(url => {
        const origin = url.match(/^https?:\/\/[^/]+/)[0];
        Object.entries(jar.cookiesForURL(url)).forEach(([key, values]) => { found[`${origin} ${key}`] = [origin, key, values[0]]; });
    });
    return Object.values(found);
}
