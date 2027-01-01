// Random data for request content. Not for security purposes.

// Random integer, upper bound included.
export const randomInt = (min, max) => min + Math.floor(Math.random() * (max - min + 1));

export const randomItem = (list) => list[Math.floor(Math.random() * list.length)];

export const randomString = (length = 8, chars = 'abcdefghijklmnopqrstuvwxyz0123456789') =>
    Array.from({ length }, () => chars[Math.floor(Math.random() * chars.length)]).join('');

// UUID v4, e.g. for an X-Request-Id header.
export const uuid = () => 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const n = Math.floor(Math.random() * 16);
    return (c === 'x' ? n : (n & 3) | 8).toString(16);
});

// Unique number across the entire test and between runs: 16 digits, from the time and VU number.
// E.g. uniqueNumber('REF') → 'REF0314159265350007'
let lastMs = 0;
export function uniqueNumber(prefix = '') {
    lastMs = Math.max(Date.now() - Date.UTC(2026, 0, 1), lastMs + 1);   // two calls in the same millisecond still differ
    return `${prefix}${String(lastMs).padStart(12, '0')}${String(typeof __VU === 'undefined' ? 1 : __VU).padStart(4, '0')}`;
}
