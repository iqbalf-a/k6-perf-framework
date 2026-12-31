// Sensor data sensitif sebelum dikirim ke luar mesin (Loki). Fungsi murni.
const SENSITIVE = /pass(word|wd)?|\bpin\b|otp|secret|token|authorization|cookie|api[-_]?key|credential/i;
const MASK = '***';

export function redactKeys(obj) {
    const out = {};
    for (const k of Object.keys(obj || {})) out[k] = SENSITIVE.test(k) ? MASK : obj[k];
    return out;
}

// Body berupa string JSON atau form-urlencoded: nilai dari key sensitif diganti ***.
export function redactBody(body, maxLength = Infinity) {
    if (body == null) return null;
    const str = String(body)
        .replace(/"([^"\\]+)"(\s*:\s*)("(?:[^"\\]|\\.)*"|-?\d[\d.]*)/g,
            (m, key, sep) => (SENSITIVE.test(key) ? `"${key}"${sep}"${MASK}"` : m))
        .replace(/(^|[&?])([^=&\s"{}]+)=([^&\s"{}]*)/g,
            (m, pre, key) => (SENSITIVE.test(key) ? `${pre}${key}=${MASK}` : m));
    return str.length > maxLength ? `${str.slice(0, maxLength)}… (terpotong)` : str;
}
