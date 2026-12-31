// ─────────────────────────────────────────────────────────────────────────────
// EXAMPLE: QuickPizza API — https://quickpizza.grafana.com
// API publik dari dokumentasi resmi k6 (Grafana), aman dijalankan langsung.
//
// Flow:
//   1. Login               → POST /api/users/token/login
//   2. Recommend Pizza      → POST /api/pizza           (butuh auth)
//   3. Get Pizza Details    → GET  /api/pizza/1 + /api/pizza/2  (batch paralel)
//   4. Submit Rating        → POST /api/ratings         (butuh auth)
//   5. List Ratings         → GET  /api/ratings         (butuh auth) + extract all
//
// Fitur yang didemonstrasikan:
//   extract single  — type: 'jsonpath', 'regex', 'header'
//   extract all     — type: 'jsonpath' + all: true  (setara Select Ordinal: All VuGen)
//   batch           — beberapa request paralel dalam satu transaksi
// ─────────────────────────────────────────────────────────────────────────────
import { sleep } from 'k6';
import {
    runScript, loadCSV, transaction, api, batch, addAutoHeader,
} from '../../../../framework/index.js';
import { parameter } from '../parameter.config.js';

const dataset = loadCSV(import.meta.resolve('./PizzaOrder_data.csv'));

export function PizzaOrder() {
    runScript({
        dataset, name: 'PizzaOrder', parameter, fn: (data, session) => {
            // ── BP001_01 — Login → extract token dari JSON body ───────────────────────
            // POST /api/users/token/login  →  { "token": "abcd1234" }
            transaction('BP001_01_Login', () => {
                api({
                    name: '001_01_01_/api/users/token/login',
                    url: '/api/users/token/login',
                    method: 'POST',
                    body: { username: data.username, password: data.password },
                    headers: { 'Content-Type': 'application/json' },
                    extract: [
                        { name: 'token', type: 'jsonpath', path: '$.token' },
                    ],
                });
            });
            sleep(1);

            // Inject Authorization header untuk semua request berikutnya
            addAutoHeader('Authorization', `Token ${session.token}`);

            // ── BP001_02 — Recommend Pizza → extract jsonpath + regex + header ────────
            // POST /api/pizza  →  { "pizza": { "id": 170941, "name": "...", "tool": "..." }, "calories": 425 }
            transaction('BP001_02_RecommendPizza', () => {
                api({
                    name: '001_02_01_/api/pizza',
                    url: '/api/pizza',
                    method: 'POST',
                    body: {
                        maxCaloriesPerSlice: 800,
                        mustBeVegetarian: false,
                        maxNumberOfToppings: 4,
                    },
                    extract: [
                        // path bersarang
                        { name: 'pizzaName', type: 'jsonpath', path: '$.pizza.name' },
                        { name: 'pizzaCalories', type: 'jsonpath', path: '$.calories' },
                        // type 'regex' — ambil nilai dari raw body dengan regex
                        { name: 'pizzaTool', type: 'regex', pattern: '"tool":"(.*?)"' },
                        // type 'header' — ambil nilai dari response header
                        { name: 'contentType', type: 'header', header: 'Content-Type' },
                    ],
                });
            });
            sleep(1);

            // ── BP001_03 — Get Pizza Details → batch paralel ──────────────────────────
            // GET /api/pizza/1  &  GET /api/pizza/2  — dikirim serentak via http.batch()
            // api() di dalam callback TIDAK dieksekusi langsung — dikumpulkan dulu,
            // lalu batch() kirim semuanya paralel setelah fn() selesai.
            transaction('BP001_03_GetPizzaDetails', () => {
                batch(() => {
                    api({ name: '001_03_01_/api/pizza/1', url: '/api/pizza/1',
                         extract: [{ name: 'pizza1Name', type: 'jsonpath', path: '$.name' }] });
                    api({ name: '001_03_02_/api/pizza/2', url: '/api/pizza/2' });
                });
            });
            sleep(1);

            // ── BP001_04 — Submit Rating ───────────────────────────────────────────────
            // POST /api/ratings  →  { "id": 12345, "stars": 5, "pizza_id": 1 }
            transaction('BP001_04_SubmitRating', () => {
                api({
                    name: '001_04_01_/api/ratings',
                    url: '/api/ratings',
                    method: 'POST',
                    body: { stars: 5, pizza_id: 1 },
                    expectedStatus: [200, 201],   // default framework: hanya 200 yang dianggap sukses
                    extract: [
                        { name: 'ratingId', type: 'jsonpath', path: '$.id' },
                    ],
                });
            });
            sleep(1);

            // ── BP001_05 — List Ratings → extract all ─────────────────────────────────
            // GET /api/ratings  →  { "ratings": [ { "id": 1, "stars": 5, "pizza_id": 1 }, ... ] }
            transaction('BP001_05_ListRatings', () => {
                api({
                    name: '001_05_01_/api/ratings',
                    url: '/api/ratings',
                    method: 'GET',
                    extract: [
                        // all: true → setara Select Ordinal: All di VuGen
                        { name: 'ratingId', type: 'jsonpath', path: '$.ratings[*].id', all: true },
                        { name: 'ratingStars', type: 'jsonpath', path: '$.ratings[*].stars', all: true },
                        // → session.ratingId_1, session.ratingId_2, session.ratingId_count
                        // → session.ratingId = [full array]
                    ],
                });
            });

            sleep(3);
        }
    });
}
