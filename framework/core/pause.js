import { sleep as k6Sleep } from 'k6';

// Uji dari dashboard boleh melewati semua jeda supaya cepat selesai. Script yang memakai
// sleep() dari 'k6' dialihkan ke sini oleh dashboard, hanya selama uji itu.
const SKIP = __ENV.INSPECT === '1' && __ENV.NO_THINK === '1';

export function sleep(seconds) {
    if (!SKIP) k6Sleep(seconds);
}
