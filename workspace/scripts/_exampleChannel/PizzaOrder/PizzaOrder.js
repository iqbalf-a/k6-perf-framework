// ─────────────────────────────────────────────────────────────────────────────
// EXAMPLE: QuickPizza API — https://quickpizza.grafana.com
// Public API from the official k6 documentation (Grafana), safe to run as is.
//
// Flow:
//   1. Login                → POST /api/users/token/login
//   2. Recommend Pizza      → POST /api/pizza           (requires auth)
//   3. Get Pizza Details    → GET  /api/pizza/1 + /api/pizza/2  (parallel batch)
//   4. Submit Rating        → POST /api/ratings         (requires auth)
//   5. List Ratings         → GET  /api/ratings         (requires auth) + extract all
//
// Features shown:
//   extract single  : type: 'jsonpath', 'regex', 'header'
//   extract all     : type: 'jsonpath' + all: true  (equivalent to Select Ordinal: All in VuGen)
//   batch           : several parallel requests in one transaction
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
            // ── BP001_01: Login → extract the token from the JSON body ────────────────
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

            // Inject the Authorization header for all following requests
            addAutoHeader('Authorization', `Token ${session.token}`);

            // ── BP001_02: Recommend Pizza → extract jsonpath + regex + header ─────────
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
                        // nested path
                        { name: 'pizzaName', type: 'jsonpath', path: '$.pizza.name' },
                        { name: 'pizzaCalories', type: 'jsonpath', path: '$.calories' },
                        // type 'regex': get a value from the raw body with a regex
                        { name: 'pizzaTool', type: 'regex', pattern: '"tool":"(.*?)"' },
                        // type 'header': get a value from a response header
                        { name: 'contentType', type: 'header', header: 'Content-Type' },
                    ],
                });
            });
            sleep(1);

            // ── BP001_03: Get Pizza Details → parallel batch ──────────────────────────
            // GET /api/pizza/1  &  GET /api/pizza/2, sent at the same time through http.batch()
            // api() inside the callback is NOT executed right away: the calls are collected first,
            // then batch() sends them all in parallel after fn() finishes.
            transaction('BP001_03_GetPizzaDetails', () => {
                batch(() => {
                    api({ name: '001_03_01_/api/pizza/1', url: '/api/pizza/1',
                         extract: [{ name: 'pizza1Name', type: 'jsonpath', path: '$.name' }] });
                    api({ name: '001_03_02_/api/pizza/2', url: '/api/pizza/2' });
                });
            });
            sleep(1);

            // ── BP001_04: Submit Rating ────────────────────────────────────────────────
            // POST /api/ratings  →  { "id": 12345, "stars": 5, "pizza_id": 1 }
            transaction('BP001_04_SubmitRating', () => {
                api({
                    name: '001_04_01_/api/ratings',
                    url: '/api/ratings',
                    method: 'POST',
                    body: { stars: 5, pizza_id: 1 },
                    expectedStatus: [200, 201],   // framework default: only 200 counts as success
                    extract: [
                        { name: 'ratingId', type: 'jsonpath', path: '$.id' },
                    ],
                });
            });
            sleep(1);

            // ── BP001_05: List Ratings → extract all ──────────────────────────────────
            // GET /api/ratings  →  { "ratings": [ { "id": 1, "stars": 5, "pizza_id": 1 }, ... ] }
            transaction('BP001_05_ListRatings', () => {
                api({
                    name: '001_05_01_/api/ratings',
                    url: '/api/ratings',
                    method: 'GET',
                    extract: [
                        // all: true → equivalent to Select Ordinal: All in VuGen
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
