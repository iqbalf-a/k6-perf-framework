// Value between two texts, equivalent to LB/RB in web_reg_save_param. Pure function, used by
// extract (k6) and by the preview in the dashboard.
//   left / right empty = from the start / to the end of the text
export function between(text, left = '', right = '') {
    const src = String(text ?? '');
    const found = [];
    let from = 0;
    while (from < src.length) {
        const at = src.indexOf(left, from);
        if (at < 0) break;
        const start = at + left.length;
        const end = right ? src.indexOf(right, start) : src.length;
        if (end < 0) break;
        found.push(src.slice(start, end));
        from = Math.max(end + right.length, start + 1);
    }
    return found;
}
