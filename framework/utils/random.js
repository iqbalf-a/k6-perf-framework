// Data acak untuk isi request. Tidak untuk keperluan keamanan.

// Bilangan bulat acak, batas atas ikut.
export const randomInt = (min, max) => min + Math.floor(Math.random() * (max - min + 1));

export const randomItem = (list) => list[Math.floor(Math.random() * list.length)];

export const randomString = (length = 8, chars = 'abcdefghijklmnopqrstuvwxyz0123456789') =>
    Array.from({ length }, () => chars[Math.floor(Math.random() * chars.length)]).join('');

// UUID v4, mis. untuk header X-Request-Id.
export const uuid = () => 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const n = Math.floor(Math.random() * 16);
    return (c === 'x' ? n : (n & 3) | 8).toString(16);
});

// Nomor unik untuk seluruh test, juga antar run: 16 digit, dari waktu dan nomor VU.
// Mis. uniqueNumber('REF') → 'REF0314159265350007'
let lastMs = 0;
export function uniqueNumber(prefix = '') {
    lastMs = Math.max(Date.now() - Date.UTC(2026, 0, 1), lastMs + 1);   // dua panggilan di milidetik yang sama tetap berbeda
    return `${prefix}${String(lastMs).padStart(12, '0')}${String(typeof __VU === 'undefined' ? 1 : __VU).padStart(4, '0')}`;
}
