/* Pendamping editor kode: pewarnaan, saran otomatis, dan cari. Fungsi murni.
   Berbeda dari lexer di scriptTree.js, yang di sini harus tahan kode yang belum selesai. */
import { FRAMEWORK } from './functions.js';
import { ensureImport } from './scriptTree.js';

const KEYWORDS = new Set('async await break case catch class const continue default delete do else export extends false finally for from function if import in instanceof let new null of return switch throw true try typeof undefined var void while'.split(' '));
const OBJECTS = new Set(['session', 'data', 'parameter']);
const REGEX = /\/(?:\\.|\[(?:\\.|[^\]\\\n])*\]|[^/\\\n[])+\/[a-z]*/y;
const TOKEN = /(\/\/[^\n]*|\/\*[\s\S]*?(?:\*\/|$))|('(?:\\.|[^'\\\n])*'?|"(?:\\.|[^"\\\n])*"?)|(\d[\w.]*)|([A-Za-z_$\u0080-\uffff][\w$\u0080-\uffff]*)|(\s+)|([\s\S])/y;
const TYPES = ['comment', 'string', 'number', 'id', 'space', 'punct'];

/* → [{ type, start, end }] sampai `end`. Isi template di luar ${…} bertipe string. */
function scan(src, end = src.length) {
  const out = [], depth = [];   // depth: jumlah { terbuka di tiap ${…}
  let i = 0, last = null;
  const push = (type, to) => { const t = { type, start: i, end: to, text: src.slice(i, to) }; out.push(t); if (type !== 'space' && type !== 'comment') last = t; i = to; };
  const template = (from) => {
    let k = from;
    while (k < src.length && src[k] !== '`' && !(src[k] === '$' && src[k + 1] === '{')) k += src[k] === '\\' ? 2 : 1;
    if (src[k] === '$') { push('string', k); push('open', k + 2); depth.push(0); } else push(k < src.length ? 'string' : 'unclosed', Math.min(k + 1, src.length));
  };
  while (i < end) {
    const c = src[i];
    if (c === '`') { template(i + 1); continue; }
    if (c === '}' && depth.length && depth.at(-1) === 0) { depth.pop(); push('close', i + 1); template(i); continue; }
    if (c === '/' && !/[/*]/.test(src[i + 1] || '') && (!last || (last.type === 'punct' && !')]}'.includes(last.text)) || last.type === 'open' || last.text === 'return')) {
      REGEX.lastIndex = i;
      const m = REGEX.exec(src);
      if (m) { push('string', i + m[0].length); continue; }
    }
    TOKEN.lastIndex = i;
    const m = TOKEN.exec(src);
    if (depth.length && (c === '{' || c === '}')) depth[depth.length - 1] += c === '{' ? 1 : -1;
    push(TYPES[m.slice(1).findIndex((g) => g !== undefined)], i + m[0].length);
  }
  return out;
}

const escape = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
/* Kode → satu potongan HTML per baris (teksnya sudah di-escape). */
export function highlight(src) {
  const lines = [''];
  for (const { type, text } of scan(src)) {
    const cls = type === 'id' ? (KEYWORDS.has(text) ? 'keyword' : OBJECTS.has(text) ? 'object' : FRAMEWORK[text] ? 'known' : '') : type === 'open' || type === 'close' ? 'object' : type === 'unclosed' ? 'string' : ['comment', 'string', 'number'].includes(type) ? type : '';
    text.split('\n').forEach((part, i) => {
      if (i) lines.push('');
      if (part) lines[lines.length - 1] += cls ? `<span class="c-${cls}">${escape(part)}</span>` : escape(part);
    });
  }
  return lines;
}

// ── Saran ────────────────────────────────────────────────────────────────────
const KEYS = {
  api: {
    url: ["url: '$0',", 'Diawali / = memakai BASE_URL'], method: ["method: '$0',", 'GET, POST, PUT, PATCH, DELETE'], name: ["name: '$0',", 'Nama di laporan'],
    body: ['body: { $0 },', 'Isi yang dikirim'], headers: ["headers: { '$0': '' },", 'Header khusus request ini'],
    extract: ["extract: [\n    { name: '$0', type: 'jsonpath', path: '$.' },\n],", 'Simpan nilai dari respons'],
    expectedStatus: ['expectedStatus: $0,', 'Status yang dianggap sukses'], expectBody: ["expectBody: '$0',", 'Teks yang harus ada di respons'],
    timeout: ['timeout: $0,', 'Batas tunggu dalam detik'], excludeHeaders: ["excludeHeaders: ['$0'],", 'Header otomatis yang tidak ikut'], debug: ['debug: true,$0', 'Cetak isi request ke log'],
  },
  extract: {
    name: ["name: '$0',", 'Dipakai sebagai session.nama'], type: ["type: '$0',", 'jsonpath, header, regex, boundary'], path: ["path: '$.$0',", 'Untuk jsonpath'],
    header: ["header: '$0',", 'Untuk header'], pattern: ["pattern: '$0',", 'Untuk regex'], left: ["left: '$0',", 'Untuk boundary: teks sebelum nilai'], right: ["right: '$0',", 'Untuk boundary: teks sesudah nilai'],
    all: ['all: true,$0', 'Ambil semua yang cocok'], notFound: ["notFound: '$0',", 'warning, error, ignore'],
  },
  runScript: { name: ["name: '$0',", 'Nama BP'], dataset: ['dataset,$0', 'Data CSV dari loadCSV'], dataRule: ["dataRule: { next: 'unique', update: 'iteration', end: 'abort' },$0", 'Cara memilih baris CSV'], params: ["params: {\n    $0: { type: 'time', format: 'YYYY-MM-DD' },\n},", 'Parameter BP: tanggal, teks, CSV, angka acak, …'], parameter: ['parameter,$0', 'Isi parameter.config.js'], init: ['init: (data, session) => {\n    $0\n},', 'Sekali per VU, sebelum iterasi pertama'], fn: ['fn: (data, session) => {\n    $0\n},', 'Diulang tiap iterasi'] },
};
const WORDS = ['const', 'let', 'if', 'else', 'for', 'while', 'return', 'throw', 'true', 'false', 'null', 'undefined'];
const rows = (table) => Object.entries(table).map(([label, [insert, detail]]) => ({ label, insert, detail }));

/* Saran di posisi kursor → { from, items: [{ label, insert, detail, known }] } atau null.
   names = { session, data, parameter }: nama yang diketahui.  asked = diminta lewat Ctrl+Spasi. */
export function suggest(src, pos, names = {}, asked = false) {
  const before = src.slice(0, pos), word = /[\w$]*$/.exec(before)[0], from = pos - word.length;
  if (/^\d/.test(word)) return null;
  const all = scan(src, from), inside = all.at(-1);
  if (inside && inside.end > from) return null;                              // di dalam teks atau komentar
  if (inside?.type === 'unclosed' || (inside?.type === 'comment' && inside.text.startsWith('//') && !before.slice(inside.end).includes('\n'))) return null;
  const T = all.filter((t) => t.type !== 'space' && t.type !== 'comment');
  const match = (items) => {
    const q = word.toLowerCase();
    const found = items.filter((it) => it.label.toLowerCase().includes(q)).sort((a, b) => b.label.toLowerCase().startsWith(q) - a.label.toLowerCase().startsWith(q));
    return found.length && !(found.length === 1 && found[0].label === word && !asked) ? { from, items: found.slice(0, 50) } : null;
  };
  if (T.at(-1)?.text === '.') {
    const list = names[T.at(-2)?.text];
    return list && T.at(-3)?.text !== '.' ? match(list.map((n) => (typeof n === 'string' ? { label: n, insert: n } : { insert: n.label, ...n }))) : null;
  }
  if (!word && !asked) return null;

  // Kurung yang masih terbuka di posisi ini
  const open = [];
  T.forEach((t, i) => { if (['(', '[', '{'].includes(t.text)) open.push(i); else if ([')', ']', '}'].includes(t.text) && t.type === 'punct') open.pop(); });
  const box = open.at(-1), text = (i) => T[i]?.text;
  if (text(box) === '{' && ['{', ','].includes(T.at(-1).text)) {
    const kind = text(box - 1) === '(' && KEYS[text(box - 2)] ? text(box - 2) : text(open.at(-2)) === '[' && text(open.at(-2) - 1) === ':' && text(open.at(-2) - 2) === 'extract' ? 'extract' : null;
    if (kind) return match(rows(KEYS[kind]));
  }
  if (['const', 'let', 'function', 'import', 'var'].includes(T.at(-1)?.text)) return null;
  const used = [...new Set(src.match(/[A-Za-z_$][\w$]{2,}/g))].filter((w) => w !== word && !FRAMEWORK[w] && !KEYWORDS.has(w) && !OBJECTS.has(w));
  return match([
    ...rows(FRAMEWORK).map((r) => ({ ...r, known: true })), ...['session', 'data', 'parameter'].map((label) => ({ label, insert: label, detail: { session: 'Nilai hasil extract', data: 'Parameter BP dan kolom CSV', parameter: 'Isi parameter.config.js' }[label] })),
    ...WORDS.map((label) => ({ label, insert: label })), ...(word.length > 1 ? used.map((label) => ({ label, insert: label })) : []),
  ]);
}

/* Teks sisipan dengan indentasi baris itu → { text, caret } */
export function expand(insert, indent) {
  const text = insert.replace(/\n/g, `\n${indent}`), at = text.indexOf('$0');
  return at < 0 ? { text, caret: text.length } : { text: text.slice(0, at) + text.slice(at + 2), caret: at };
}

/* Import yang belum ada untuk fungsi framework → { start, end, text }: satu bagian yang berganti. */
export function importEdit(src, name) {
  const next = ensureImport(src, [name]);
  if (next === src) return null;
  let a = 0, b = 0;
  while (src[a] === next[a]) a++;
  while (b < src.length - a && src.at(-1 - b) === next.at(-1 - b)) b++;
  return { start: a, end: src.length - b, text: next.slice(a, next.length - b) };
}

// ── Mengetik ─────────────────────────────────────────────────────────────────
const lineStart = (src, at) => src.lastIndexOf('\n', at - 1) + 1;
/* Baris-baris yang tersentuh pilihan, diubah dengan fn → { start, end, text, from, to }: pilihan sesudahnya. */
function editLines(src, a, b, fn) {
  const start = lineStart(src, a), stop = b > a && src[b - 1] === '\n' ? b - 1 : b, to = src.indexOf('\n', stop), end = to < 0 ? src.length : to;
  const text = fn(src.slice(start, end).split('\n')).join('\n');
  return { start, end, text, from: a === b ? Math.max(start, a + text.length - (end - start)) : start, to: a === b ? Math.max(start, a + text.length - (end - start)) : start + text.length };
}
export const indentLines = (src, a, b) => editLines(src, a, b, (l) => l.map((x) => (x.trim() ? `    ${x}` : x)));
/* Ctrl+/: jadikan komentar, atau kembalikan bila semuanya sudah komentar. */
export const commentLines = (src, a, b) => editLines(src, a, b, (lines) => {
  const full = lines.filter((l) => l.trim());
  if (full.length && full.every((l) => /^\s*\/\//.test(l))) return lines.map((l) => l.replace(/^(\s*)\/\/ ?/, '$1'));
  const pad = Math.min(...full.map((l) => /^\s*/.exec(l)[0].length));
  return lines.map((l) => (l.trim() ? `${l.slice(0, pad)}// ${l.slice(pad)}` : l));
});
/* Enter: baris baru dengan indentasi yang sama, menjorok sesudah kurung buka → { text, caret } */
export function newLine(src, a, b) {
  const line = src.slice(lineStart(src, a), a), indent = /^[ \t]*/.exec(line)[0];
  if (!/[([{]\s*$/.test(line)) return { text: `\n${indent}`, caret: indent.length + 1 };
  const inner = `\n${indent}    `;
  return { text: /^\s*[)\]}]/.test(src.slice(b, b + 1)) ? `${inner}\n${indent}` : inner, caret: inner.length };
}

/* Sisipkan ekspresi menggantikan pilihan a–b → { text, caret }.
   Di isian teks: ${ekspresi}. Di kode: ekspresinya langsung; di dalam tanda kutip, teksnya
   ikut diganti ('' → ekspresi, 'REF-' → `REF-${ekspresi}`). */
export function insertValue(src, a, b, expr, isCode) {
  const done = (start, end, text) => ({ text: src.slice(0, start) + text + src.slice(end), caret: start + text.length });
  if (!isCode) {
    const hole = [...src.matchAll(/\$\{[^}]*\}/g)].find((m) => m.index < b && a < m.index + m[0].length && !(a <= m.index && b >= m.index + m[0].length));
    return hole ? done(hole.index, hole.index + hole[0].length, `\${${expr}}`) : done(a, b, `\${${expr}}`);
  }
  const str = scan(src).find((t) => t.type === 'string' && t.start < a && b < t.end && t.text !== '`');
  if (!str) return done(a, b, expr);
  if (!/^['"]/.test(str.text)) return done(a, b, `\${${expr}}`);
  const before = src.slice(str.start + 1, a), after = src.slice(b, str.end - 1), clean = (t) => t.replace(/\\(['"])/g, '$1').replace(/`/g, '\\`').replace(/\$\{/g, '\\${');
  return done(str.start, str.end, before || after ? `\`${clean(before)}\${${expr}}${clean(after)}\`` : expr);
}

/* Rapikan indentasi: 4 spasi tiap kurung yang masih terbuka, dan satu tingkat untuk sambungan
   baris. Isi `runScript({ name, …` yang dimulai di baris itu sejajar dengannya, seperti template.
   Hanya spasi di awal dan akhir baris yang berubah; isi teks `…` dan komentar tetap. */
export function formatIndent(src) {
  const lines = src.split('\n'), T = scan(src);
  const starts = []; let pos = 0;
  for (const l of lines) { starts.push(pos); pos += l.length + 1; }
  const out = [], open = [];                 // open: { at: indentasi baris pembukanya, step: isinya, cases: di dalam case }
  let k = 0, inHole = 0, last = null;        // last: token kode terakhir
  for (let n = 0; n < lines.length; n++) {
    const start = starts[n], end = start + lines[n].length;
    while (k < T.length && T[k].end <= start) k++;
    const inside = T[k] && T[k].start < start && T[k].type !== 'space';        // baris ini lanjutan teks atau komentar
    const own = []; for (let j = k; j < T.length && T[j].start < end; j++) if (T[j].start >= start && T[j].type !== 'space') own.push(T[j]);
    const tokens = own.filter((t) => t.type !== 'comment'), lead = tokens[0];
    const keep = inside || inHole > 0;
    let indent = /^[ \t]*/.exec(lines[n])[0].length;
    if (!keep && lines[n].trim()) {
      let closing = 0;
      while (closing < tokens.length && tokens[closing].type === 'punct' && ')]}'.includes(tokens[closing].text)) closing++;
      const box = open.at(-1), label = lead?.type === 'id' && /^(case|default)$/.test(lead.text);
      indent = closing ? open[open.length - closing]?.at ?? 0 : box ? box.at + box.step + (box.cases && !label ? 4 : 0) : 0;
      if (label && box) box.cases = true;
      const joined = lead && last && !closing && ((lead.type === 'punct' && '.?:+*&|<>='.includes(lead.text) && !(lead.text === '.' && src[lead.end] === '.')) || (last.type === 'punct' && '=+?&|'.includes(last.text)) || (last.text === '>' && src[last.start - 1] === '='));
      if (joined) indent += 4;
    }
    for (const [i, t] of tokens.entries()) {
      if (t.type === 'open') inHole++; else if (t.type === 'close') inHole--;
      else if (t.type === 'punct' && '([{'.includes(t.text)) open.push({ at: indent, step: t.text === '{' && tokens[i - 2]?.text === 'runScript' && tokens[i + 1] ? 0 : 4, cases: false }); else if (t.type === 'punct' && ')]}'.includes(t.text)) open.pop();
      last = t;
    }
    const tail = own.at(-1), whole = tail && tail.end > end;                   // teks `…` atau komentar masih berlanjut: ekornya jangan dipotong
    out.push(keep ? lines[n] : lines[n].trim() ? `${' '.repeat(indent)}${whole ? lines[n].trimStart() : lines[n].trim()}` : '');
  }
  return open.length || inHole ? src : out.join('\n');                        // kurung belum lengkap: jangan disentuh
}

/* Semua posisi teks yang dicari, tanpa membedakan huruf besar → [awal] */
export function findAll(src, query, max = 2000) {
  const out = [];
  if (!query) return out;
  const text = src.toLowerCase(), q = query.toLowerCase();
  for (let at = text.indexOf(q); at >= 0 && out.length < max; at = text.indexOf(q, at + q.length)) out.push(at);
  return out;
}
export const placeOf = (src, at) => { const start = lineStart(src, at); return { line: src.slice(0, start).split('\n').length - 1, col: at - start }; };
