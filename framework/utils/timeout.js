// Timeout of one request. Number = seconds (30, '30'); k6 duration text ('500ms', '1m') is
// used as is. undefined = k6 default, 60 seconds. Pure function.
export function toTimeout(value) {
    if (value === undefined || value === null || value === '') return undefined;
    const seconds = Number(value);
    if (Number.isFinite(seconds) && seconds > 0) return `${seconds}s`;
    if (/^(\d+(\.\d+)?(ms|s|m|h))+$/.test(String(value))) return String(value);
    throw new Error(`invalid timeout "${value}". Enter a number in seconds, e.g. 30.`);
}

// k6 params fragment for one request: its own, then the channel default. Empty when there
// is none, because k6 rejects { timeout: undefined }.
export function timeoutParam(value, fallback) {
    const timeout = toTimeout(value) ?? fallback;
    return timeout === undefined ? {} : { timeout };
}
