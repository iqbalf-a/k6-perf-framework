import { sleep } from './pause.js';

// User think time (seconds). think(2) = always 2 s; think(1, 3) = random 1–3 s,
// so the VUs do not all send requests in the same second.
export function think(min, max = min) {
    sleep(min + Math.random() * (max - min));
}
