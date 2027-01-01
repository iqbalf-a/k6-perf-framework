// Match the response content against `expectBody`. Pure function.
//   string   : the body must contain that text
//   RegExp   : the body must match the pattern
//   function : (json, res) => true/false; json = parsed body, or text when it is not JSON.
//              An error inside it (e.g. a missing field) counts as no match.
export function bodyMatches(expected, res) {
    const body = res.body ?? '';
    if (typeof expected === 'string') return body.includes(expected);
    if (expected instanceof RegExp) return body.search(expected) !== -1;
    if (typeof expected === 'function') {
        let json = body;
        try { json = JSON.parse(body); } catch { /* not JSON */ }
        try { return Boolean(expected(json, res)); } catch { return false; }
    }
    throw new Error('expectBody must be a string, RegExp, or function.');
}
