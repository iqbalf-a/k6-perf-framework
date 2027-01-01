import http from "k6/http";

// Loki is OPT-IN: only active when k6 runs with
//   -e LOKI_URL=http://<host>:3100
// Without that env, pushLoki() is a no-op: no outgoing requests, no DNS errors in the
// log, and http metrics are not polluted by observability requests.
const LOKI_URL = (__ENV.LOKI_URL || '').replace(/\/$/, '');

// Check this BEFORE composing expensive messages (JSON.stringify of a response body).
export const lokiActive = LOKI_URL !== '';

export function pushLoki(level, message) {
    if (!lokiActive) return;

    const payload = JSON.stringify({
        streams: [{
            stream: { job: "k6", level: level },
            values: [[`${Date.now()}000000`, message]],
        }],
    });

    http.post(
        `${LOKI_URL}/loki/api/v1/push`,
        payload,
        {
            headers: { 'Content-Type': 'application/json' },
            // Special tag that keeps observability requests separable from the
            // business API metrics in the test results.
            tags: { api: 'loki_push', transaction: '_observability' },
        }
    );
}
