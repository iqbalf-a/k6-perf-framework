// Redacts sensitive data before it leaves the machine (Loki). Pure functions.
const SENSITIVE = /pass(word|wd)?|\bpin\b|otp|secret|token|authorization|cookie|api[-_]?key|credential/i;
const MASK = '***';

export function redactKeys(obj) {
    const out = {};
    for (const k of Object.keys(obj || {})) out[k] = SENSITIVE.test(k) ? MASK : obj[k];
    return out;
}

// JSON or form-urlencoded string body: values of sensitive keys are replaced with ***.
export function redactBody(body, maxLength = Infinity) {
    if (body == null) return null;
    const str = String(body)
        .replace(/"([^"\\]+)"(\s*:\s*)("(?:[^"\\]|\\.)*"|-?\d[\d.]*)/g,
            (m, key, sep) => (SENSITIVE.test(key) ? `"${key}"${sep}"${MASK}"` : m))
        .replace(/(^|[&?])([^=&\s"{}]+)=([^&\s"{}]*)/g,
            (m, pre, key) => (SENSITIVE.test(key) ? `${pre}${key}=${MASK}` : m));
    return str.length > maxLength ? `${str.slice(0, maxLength)}… (truncated)` : str;
}
