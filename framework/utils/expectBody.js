// Cocokkan isi response dengan `expectBody`. Fungsi murni.
//   string   : body harus memuat teks itu
//   RegExp   : body harus cocok dengan pola
//   function : (json, res) => true/false; json = body yang di-parse, atau teks bila bukan JSON.
//              Error di dalamnya (mis. field tidak ada) dianggap tidak cocok.
export function bodyMatches(expected, res) {
    const body = res.body ?? '';
    if (typeof expected === 'string') return body.includes(expected);
    if (expected instanceof RegExp) return body.search(expected) !== -1;
    if (typeof expected === 'function') {
        let json = body;
        try { json = JSON.parse(body); } catch { /* bukan JSON */ }
        try { return Boolean(expected(json, res)); } catch { return false; }
    }
    throw new Error('expectBody harus berupa string, RegExp, atau function.');
}
