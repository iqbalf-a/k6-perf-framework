/* Menampilkan isi respons supaya enak dibaca. Fungsi murni. */
export const isXml = (text) => /^\s*<(\?xml|[\w-]+:?[\w-]*[\s/>])/i.test(text) && !isHtml(text);
export const isHtml = (text, type = '') => /\bhtml\b/i.test(type) || /^\s*(<!doctype html|<html)/i.test(text);

const TOKEN = /<!--[\s\S]*?-->|<!\[CDATA\[[\s\S]*?\]\]>|<[^>]*>|[^<]+/g;
/* XML satu baris → berindentasi. toRaw(posisi) mengembalikan posisi itu di teks aslinya,
   supaya teks yang dipilih di tampilan rapi tetap bisa dijadikan extract. */
export function prettyXml(raw) {
  const parts = [];   // { at: posisi di hasil, from: posisi di asli, size }
  let text = '', depth = 0;
  const T = [...raw.matchAll(TOKEN)].filter((m) => m[0].trim()).map((m) => ({ s: m.index, v: m[0] }));
  const add = ({ s, v }, trim) => { const lead = trim ? v.length - v.trimStart().length : 0, body = trim ? v.trim() : v; parts.push({ at: text.length, from: s + lead, size: body.length }); text += body; };
  const line = () => { if (text) text += `\n${'  '.repeat(Math.max(0, depth))}`; };
  const opens = (v) => /^<[^/!?]/.test(v) && !v.endsWith('/>');
  for (let i = 0; i < T.length; i++) {
    const t = T[i];
    if (t.v.startsWith('</')) { depth--; line(); add(t); continue; }
    line(); add(t, !t.v.startsWith('<'));
    if (!opens(t.v)) continue;
    const value = T[i + 1], isText = value && (!value.v.startsWith('<') || value.v.startsWith('<![CDATA['));
    if (value?.v.startsWith('</')) { add(value); i++; }                                             // <a></a>
    else if (isText && T[i + 2]?.v.startsWith('</')) { add(value); add(T[i + 2]); i += 2; }          // <a>isi</a>
    else depth++;
  }
  return {
    text,
    toRaw(pos) { const p = parts.findLast((x) => x.at <= pos); return p ? p.from + Math.min(pos - p.at, p.size) : 0; },
  };
}

/* Halaman HTML untuk iframe: gambar & CSS dari alamat aslinya, tanpa script dan form. */
export function pageOf(html, url) {
  const attr = url.replace(/&/g, '&amp;').replace(/"/g, '&quot;');
  const head = `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src * 'unsafe-inline'; img-src * data:; font-src * data:"><base href="${attr}">`;
  const at = /<head[^>]*>/i.exec(html) || /<html[^>]*>/i.exec(html) || /<!doctype[^>]*>/i.exec(html);
  return at ? html.slice(0, at.index + at[0].length) + head + html.slice(at.index + at[0].length) : head + html;
}
