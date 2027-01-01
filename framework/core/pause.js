import { sleep as k6Sleep } from 'k6';

// A test from the dashboard may skip all think time to finish quickly. Scripts that use
// sleep() from 'k6' are redirected here by the dashboard, only during that test.
const SKIP = __ENV.INSPECT === '1' && __ENV.NO_THINK === '1';

export function sleep(seconds) {
    if (!SKIP) k6Sleep(seconds);
}
