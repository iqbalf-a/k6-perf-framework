import { sleep } from './pause.js';

// Jeda berpikir user (detik). think(2) = tetap 2 dtk; think(1, 3) = acak 1–3 dtk,
// supaya semua VU tidak menembak request di detik yang sama.
export function think(min, max = min) {
    sleep(min + Math.random() * (max - min));
}
