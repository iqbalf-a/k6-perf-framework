/* Script BP ↔ tree. Kode adalah satu-satunya sumber: parseScript() membaca
   strukturnya beserta posisi tiap bagian, dan setiap perubahan dari tree hanya
   mengganti potongan teks itu. Komentar & kode yang tidak dikenali tidak tersentuh.
   Fungsi murni.

   Node: { kind, path, start, end, … }  kind:
     bp           runScript({ name, dataset, init, fn })       children: init?, fn
     init | fn    isi fungsinya
     transaction  transaction(nama, () => { … })
     batch        batch(() => { … })
     block        if / for / while (…) { … }
     api          api({ … })          delay  sleep(…) / think(…)
     header       addAutoHeader, addHeader, … (HEADER_FNS)   code   selain itu
     off          langkah nonaktif: ditulis sebagai komentar bertanda, jadi tidak ikut
                  dijalankan. inner = { node, src } langkah aslinya (null bila tak terbaca)

   Bentuk langkah nonaktif:   //~ api({          ← baris pertama
                              //|     url: '/x',
                              //| });
   Baris yang indentasinya lebih kecil (isi template literal) ditulis //|| di kolom 0. */
import { moduleError, parses, quote } from './scriptTemplate.js';

export const CONTAINERS = new Set(['init', 'fn', 'transaction', 'batch', 'block']);

// ── Lexer ────────────────────────────────────────────────────────────────────
const BEFORE_REGEX = new Set(['return', 'typeof', 'case', 'in', 'of', 'delete', 'void', 'throw', 'new', 'else', 'do']);
const PAIR = { ')': '(', ']': '[', '}': '{' };

// nested: berhenti di '}' yang menutup ${…}. → { tokens, end }
function lex(src, at = 0, nested = false) {
  const tokens = [];
  let i = at, depth = 0, prev = null;
  const push = (t, e) => { const tok = { t, s: i, e, v: src.slice(i, e) }; tokens.push(tok); if (t !== 'comment') prev = tok; i = e; };
  while (i < src.length) {
    const c = src[i], two = src.slice(i, i + 2);
    if (/\s/.test(c)) { i++; continue; }
    if (two === '//') { const e = src.indexOf('\n', i); push('comment', e < 0 ? src.length : e - (src[e - 1] === '\r' ? 1 : 0)); continue; }
    if (two === '/*') { const e = src.indexOf('*/', i + 2); if (e < 0) throw new Error('Komentar /* tidak ditutup.'); push('comment', e + 2); continue; }
    if (c === "'" || c === '"') {
      let e = i + 1;
      while (e < src.length && src[e] !== c && src[e] !== '\n') e += src[e] === '\\' ? 2 : 1;
      if (src[e] !== c) throw new Error('Ada teks yang tanda kutipnya tidak ditutup.');
      push('str', e + 1); continue;
    }
    if (c === '`') { push('tpl', endOfTemplate(src, i)); continue; }
    if (c === '/' && (!prev || (prev.t === 'p' && !(prev.v in PAIR)) || (prev.t === 'id' && BEFORE_REGEX.has(prev.v)))) {
      let e = i + 1, cls = false;
      for (; e < src.length && src[e] !== '\n' && (cls || src[e] !== '/'); e++) {
        if (src[e] === '\\') e++; else if (src[e] === '[') cls = true; else if (src[e] === ']') cls = false;
      }
      e++;
      while (/[a-z]/i.test(src[e] || '')) e++;
      push('re', e); continue;
    }
    if (/[\w$\u0080-\uffff]/.test(c)) {
      let e = i + 1;
      while (e < src.length && (/[\w$\u0080-\uffff]/.test(src[e]) || (/\d/.test(c) && src[e] === '.'))) e++;
      push(/\d/.test(c) ? 'num' : 'id', e); continue;
    }
    if (nested && c === '}' && depth === 0) return { tokens, end: i };
    if ('([{'.includes(c)) depth++; else if (c in PAIR) depth--;
    push('p', i + 1);
  }
  if (nested) throw new Error('Kurung ${ belum ditutup dengan }.');
  return { tokens, end: i };
}

function endOfTemplate(src, at) {
  for (let i = at + 1; i < src.length; i++) {
    if (src[i] === '\\') i++;
    else if (src[i] === '`') return i + 1;
    else if (src[i] === '$' && src[i + 1] === '{') i = lex(src, i + 2, true).end;
  }
  throw new Error('Ada template ` yang tidak ditutup.');
}

function tokenize(src) {
  const { tokens } = lex(src);
  const stack = [];
  tokens.forEach((tok, i) => {
    if (tok.t !== 'p') return;
    if ('([{'.includes(tok.v)) stack.push(i);
    else if (tok.v in PAIR) {
      const open = stack.pop();
      if (open === undefined || tokens[open].v !== PAIR[tok.v]) throw new Error(`Kurung ${tok.v} di baris ${lineOf(src, tok.s)} tidak punya pasangan.`);
      tokens[open].m = i; tok.m = open;
    }
  });
  if (stack.length) { const tok = tokens[stack.at(-1)]; throw new Error(`Kurung ${tok.v} di baris ${lineOf(src, tok.s)} tidak ditutup.`); }
  return tokens;
}
const lineOf = (src, at) => src.slice(0, at).split('\n').length;

// ── Parser ───────────────────────────────────────────────────────────────────
const CONTROL  = new Set(['if', 'for', 'while', 'do', 'switch', 'try', 'function', 'class']);
const CONTINUE = new Set(['else', 'catch', 'finally']);

/* Kode → { roots, error }. error = alasan tree tidak bisa ditampilkan. */
export function parseScript(src) {
  try {
    const p = parser(src, tokenize(src));
    const roots = p.roots();
    return roots.length ? { roots, error: null } : { roots, error: 'Tidak ada runScript({ … fn: (data, session) => { … } }) di script ini.' };
  } catch (e) { return { roots: [], error: e.message }; }
}

function parser(src, T) {
  const next = (i) => { do i++; while (T[i]?.t === 'comment'); return i; };
  const is = (i, v) => T[i]?.v === v && T[i].t !== 'str';
  const range = (a, b) => ({ start: T[a].s, end: T[b].e, source: src.slice(T[a].s, T[b].e) });
  const newline = (a, b) => src.slice(T[a].e, T[b].s).includes('\n');

  // Isi (…), […], atau {…} yang dipisah koma.
  function list(open) {
    const close = T[open].m, items = [];
    let first = null, last = null;
    const end = (comma) => { if (first !== null) items.push({ a: first, b: last, ...range(first, last), comma: comma === null ? null : T[comma].e }); first = null; };
    for (let i = next(open); i < close; i = next(i)) {
      if (is(i, ',')) { end(i); continue; }
      first ??= i;
      if (T[i].m > i) i = T[i].m;
      last = i;
    }
    end(null);
    return { open: T[open].s, close: T[close].s, items, commented: T.slice(open, close).some((t) => t.t === 'comment') };
  }

  function object(open) {
    const obj = list(open);
    for (const it of obj.items) {
      const colon = next(it.a);
      if ((T[it.a].t === 'id' || T[it.a].t === 'str') && is(colon, ':')) {
        const v = next(colon);
        Object.assign(it, { key: T[it.a].t === 'str' ? literal(T[it.a].v) : T[it.a].v, keyRange: range(it.a, it.a), value: { ...range(v, it.b), a: v, b: it.b } });
      } else if (it.a === it.b && T[it.a].t === 'id') Object.assign(it, { key: T[it.a].v, shorthand: true, value: { ...range(it.a, it.a), a: it.a, b: it.a } });
      // selain itu (…spread, method, [computed]): key kosong, dibiarkan
    }
    return obj;
  }
  // Langkah nonaktif selalu mulai di barisnya sendiri.
  const isOff = (i) => T[i].v.startsWith('//~') && ownLine(src, T[i].s);
  const isObject = (r) => is(r.a, '{') && T[r.a].m === r.b;
  const isArray  = (r) => is(r.a, '[') && T[r.a].m === r.b;

  // (…) => { … } atau function (…) { … } → token '{'
  function functionBody({ a, b }) {
    let i = is(a, 'async') ? next(a) : a;
    if (!is(b, '}')) return null;
    if (is(i, 'function')) { i = next(i); if (T[i].t === 'id') i = next(i); return is(i, '(') && next(T[i].m) === T[b].m ? T[b].m : null; }
    i = is(i, '(') ? next(T[i].m) : T[i].t === 'id' ? next(i) : -1;
    return is(i, '=') && is(i + 1, '>') && next(i + 1) === T[b].m ? T[b].m : null;
  }

  function endOfStatement(a, close) {
    const control = CONTROL.has(T[a].v) && T[a].t === 'id';
    const head = control && is(next(a), '(') ? T[next(a)].m : -1;
    for (let i = a; i < close; i = next(i)) {
      if (is(i, ';')) return i;
      const block = is(i, '{');
      if (T[i].m > i) i = T[i].m;
      const n = next(i);
      if (n >= close) return i;
      if (T[n].t === 'id' && CONTINUE.has(T[n].v)) continue;
      if (block && (control || T[i].m === a)) { if (is(a, 'do') && is(n, 'while')) continue; return i; }
      // Tanpa titik koma: baris baru yang tidak mungkin sambungan = pernyataan baru.
      const ends = T[i].t !== 'p' || T[i].v in PAIR;
      if (newline(i, n) && ends && T[n].t !== 'p' && T[n].t !== 'tpl' && i !== head && !['in', 'instanceof'].includes(T[n].v) && !(T[i].t === 'id' && BEFORE_REGEX.has(T[i].v))) return i;
    }
    return close - 1;
  }

  function classify(a, z) {
    const b = is(z, ';') ? prevCode(z) : z;
    if (b < a) return { kind: 'code' };
    if ((T[a].v === 'if' || T[a].v === 'for' || T[a].v === 'while') && is(next(a), '(')) {
      const open = next(a), brace = next(T[open].m);
      if (is(brace, '{') && T[brace].m === b && T[open].m > next(open)) return { kind: 'block', keyword: T[a].v, condition: range(next(open), prevCode(T[open].m)), brace };
      return { kind: 'code' };
    }
    if (T[a].t === 'id' && is(next(a), '=') && next(next(a)) === b && ['str', 'tpl'].includes(T[b].t)) return { kind: 'code', assign: { id: T[a].v, value: range(b, b) } };
    let f = a;
    if (['const', 'let', 'var'].includes(T[f].v)) f = next(f);
    if (T[f]?.t === 'id' && is(next(f), '=') && !is(next(f) + 1, '=') && !is(next(f) + 1, '>')) f = next(next(f));
    else if (f !== a) return { kind: 'code' };
    const open = next(f);
    if (T[f]?.t !== 'id' || !is(open, '(') || T[open].m !== b) return { kind: 'code' };
    const args = list(open).items, name = T[f].v;
    if (name === 'api' && args.length === 1 && isObject(args[0])) return { kind: 'api', object: apiObject(args[0].a) };
    if (f !== a) return { kind: 'code' };
    if (name === 'transaction' && args.length === 2) { const brace = functionBody(args[1]); if (brace !== null) return { kind: 'transaction', name: args[0], brace }; }
    if (name === 'batch' && (args.length === 1 || args.length === 2)) { const brace = functionBody(args.at(-1)); if (brace !== null) return { kind: 'batch', brace }; }
    if ((name === 'sleep' && args.length === 1) || (name === 'think' && (args.length === 1 || args.length === 2))) return { kind: 'delay', fn: name, args, call: range(f, b) };
    if (HEADER_FNS[name] === args.length) return { kind: 'header', fn: name, args, call: range(f, b) };
    return { kind: 'code' };
  }
  const prevCode = (i) => { do i--; while (T[i]?.t === 'comment'); return i; };

  function apiObject(open) {
    const obj = object(open);
    for (const it of obj.items) {
      if (it.key === 'headers' && isObject(it.value)) it.object = object(it.value.a);
      if (it.key === 'extract' && isArray(it.value)) {
        it.array = list(it.value.a);
        it.array.items.forEach((e) => { if (isObject(e)) e.object = object(e.a); });
      }
    }
    return obj;
  }

  function body(brace, path) {
    const close = T[brace].m, children = [];
    let i = brace + 1, prevEnd = T[brace].e, lastComment = T[brace].e;
    while (i < close) {
      let from = null;
      for (; i < close && T[i].t === 'comment' && !isOff(i); i++) {
        if (from === null && children.length && !src.slice(prevEnd, T[i].s).includes('\n')) prevEnd = children.at(-1).end = T[i].e; // komentar di baris yang sama
        else from ??= T[i].s;
        lastComment = T[i].e;
      }
      if (i >= close) break;
      if (T[i].t === 'comment') {
        let z = i;
        while (T[z + 1]?.t === 'comment' && T[z + 1].v.startsWith('//|')) z++;
        const node = { kind: 'off', path: `${path}.${children.length}`, prevEnd, from: from ?? T[i].s, start: T[i].s, end: T[z].e };
        const text = turnedOn(src, node), wrapped = `runScript({ fn: () => {\n${text}\n} });`;
        node.inner = { node: parseScript(wrapped).roots[0]?.children[0].children[0] ?? null, src: wrapped, text };
        children.push(node);
        lastComment = prevEnd = node.end;
        i = z + 1;
        continue;
      }
      const z = endOfStatement(i, close);
      if (!is(i, ';')) {
        const node = { ...classify(i, z), prevEnd, from: from ?? T[i].s, start: T[i].s, end: T[z].e };
        // tx = 'nama'; transaction(tx, …) → satu item: namanya bisa diubah & keduanya bergeser bersama.
        const assign = children.at(-1)?.assign;
        if (node.kind === 'transaction' && assign && assign.id === node.name.source) {
          const { prevEnd: before, from: start, start: first } = children.pop();
          Object.assign(node, { name: assign.value, prevEnd: before, from: start, first });
        }
        node.path = `${path}.${children.length}`;
        if (node.brace !== undefined) Object.assign(node, body(node.brace, node.path));
        children.push(node);
        lastComment = prevEnd = node.end;
      }
      i = z + 1;
    }
    return { children, open: T[brace].s, close: T[close].s, contentEnd: Math.max(lastComment, prevEnd) };
  }

  function roots() {
    const found = [];
    for (let i = 0; i < T.length; i++) {
      if (T[i].t !== 'id' || T[i].v !== 'runScript' || !is(next(i), '(')) continue;
      const arg = list(next(i)).items[0];
      if (!arg || !isObject(arg)) continue;
      const obj = object(arg.a), path = String(found.length);
      const children = ['init', 'fn'].flatMap((kind) => {
        const it = obj.items.find((x) => x.key === kind && !x.shorthand);
        const brace = it ? functionBody(it.value) : null;
        return brace === null ? [] : [{ kind, path: `${path}.${kind}`, start: it.start, end: it.end, ...body(brace, `${path}.${kind}`) }];
      });
      if (children.some((c) => c.kind === 'fn')) found.push({ kind: 'bp', path, start: T[i].s, end: T[T[next(i)].m].e, object: obj, children });
    }
    return found;
  }
  return { roots, object };
}

export function findNode(doc, path) {
  const [root, section, ...rest] = String(path).split('.');
  let node = doc.roots[root];
  if (node && section) node = node.children.find((c) => c.kind === section);
  for (const i of rest) node = node?.children?.[i];
  return node;
}
export const parentPath = (path) => path.split('.').slice(0, -1).join('.');
/* Fungsi header → jumlah isiannya. */
export const HEADER_FNS = { addAutoHeader: 2, addHeader: 2, deleteAutoHeader: 1, clearAutoHeaders: 0 };

/* Header yang ikut terkirim di tiap request, dibaca urut dari atas ke bawah:
   { byApi: Map path request → [{ name, value, path, once, replaced }], uses: Map path langkah header → jumlah request }.
   Isi if/for dianggap dijalankan. replaced = request itu menulis sendiri header yang sama, atau membuangnya. */
export function headerFlow(roots) {
  const byApi = new Map(), uses = new Map();
  for (const root of roots) {
    const auto = new Map(); let next = new Map();
    walk(root.children || [], (n) => {
      if (n.kind === 'fn') next = new Map();   // addHeader di "sekali per VU" tidak terbawa ke iterasi
      if (n.kind === 'header') {
        const name = n.args[0] && readText(n.args[0].source), key = name?.toLowerCase();
        const entry = { name, value: n.args[1] && readText(n.args[1].source), path: n.path, once: n.fn === 'addHeader' };
        if (n.fn === 'clearAutoHeaders') { auto.clear(); next.clear(); }
        else if (n.fn === 'deleteAutoHeader') auto.delete(key);
        else { (entry.once ? next : auto).set(key, entry); uses.set(n.path, 0); }
      }
      if (n.kind !== 'api') return;
      const items = n.object.items, own = new Set((items.find((it) => it.key === 'headers')?.object?.items || []).map((it) => it.key?.toLowerCase()));
      const without = (items.find((it) => it.key === 'excludeHeaders')?.value.source.match(/(['"`])(.*?)\1/g) || []).map((s) => s.slice(1, -1).toLowerCase());
      const list = [...new Map([...auto, ...next])].map(([key, h]) => ({ ...h, replaced: own.has(key) || without.includes(key) }));
      list.forEach((h) => { if (!h.replaced) uses.set(h.path, uses.get(h.path) + 1); });
      byApi.set(n.path, list); next = new Map();
    });
  }
  return { byApi, uses };
}

export function walk(nodes, visit) { for (const n of nodes) { visit(n); if (n.children) walk(n.children, visit); } }

// ── Nilai ↔ isian ────────────────────────────────────────────────────────────
export const literal = (source) => new Function(`return ${source}`)(); // hanya untuk token string
const single = (source) => { const { tokens } = lex(source); return tokens.length === 1 ? tokens[0].t : null; };

/* Isian teks: 'abc' → abc, `a/${x}` → a/${x}, ekspresi lain → ${ekspresi} */
export function readText(source) {
  const t = single(source);
  if (t === 'str') { const v = literal(source); if (!/\$\{|[\n\r]/.test(v)) return v; }
  if (t === 'tpl' && !source.includes('\\')) return source.slice(1, -1);
  return `\${${source}}`;
}
export function writeText(text) {
  if (!text.includes('${')) return quote(text);
  let out = '';
  for (let i = 0; i < text.length; i++) {
    if (text[i] === '$' && text[i + 1] === '{') {
      const { end } = lex(text, i + 2, true);
      const inner = text.slice(i + 2, end).trim();
      checkExpression(inner);
      if (i === 0 && end === text.length - 1) return inner; // seluruhnya satu ekspresi
      out += text.slice(i, end + 1);
      i = end;
    } else out += text[i] === '\\' || text[i] === '`' ? `\\${text[i]}` : text[i];
  }
  return `\`${out}\``;
}

function checkExpression(text) {
  if (!text) throw new Error('Tidak boleh kosong.');
  const T = tokenize(text);
  if (T.at(-1)?.t === 'comment' && T.at(-1).v.startsWith('//')) throw new Error('Hapus komentar // di baris terakhir.');
  for (let i = 0; i < T.length; i++) { if (T[i].v === ',' && T[i].t === 'p') throw new Error('Hanya boleh satu nilai. Gunakan [ ] atau { } bila lebih dari satu.'); if (T[i].m > i) i = T[i].m; }
  const problem = parses(`return (${text}\n);`);
  if (problem) throw new Error(`Bukan JavaScript yang valid: ${problem}`);
}
/* Isian kode: indentasi mengikuti posisi di file, tapi di isian mulai dari kolom 0. */
export const readExpression = (src, range) => reindent(range.source, -indentAt(src, range.start).length);
export function writeExpression(src, at, text) {
  const t = text.trim();
  checkExpression(t);
  return reindent(t, indentAt(src, at).length);
}

export const statusText = (source) => (/^\[?[\d\s,]*\]?$/.test(source) ? (source.match(/\d+/g) || []).join(', ') : source);
export function writeStatus(text) {
  const codes = text.split(/[\s,]+/).filter(Boolean);
  if (!codes.length || codes.some((c) => !/^\d{3}$/.test(c))) throw new Error('Isi kode status 3 digit, mis. 200 atau 200, 201.');
  return codes.length > 1 ? `[${codes.join(', ')}]` : codes[0];
}

// expectBody: teks ditampilkan apa adanya, /pola/ dan function sebagai kode.
const isQuoted = (s) => { try { return ['str', 'tpl'].includes(single(s)); } catch { return false; } };
const isRule = (s) => /^\/.+\/[a-z]*$/.test(s) || s.includes('=>') || isQuoted(s);
export function readExpect(source) {
  if (single(source) !== 'str') return source;
  const v = literal(source);
  return isRule(v) || /[\n\r]/.test(v) ? source : v;
}
export function writeExpect(text) {
  if (!isRule(text)) return quote(text);
  checkExpression(text);
  return text;
}

/* Semua tempat script membaca data.nama / data['nama'] (base: data, session, atau parameter),
   termasuk di dalam `…${}`; komentar tidak dihitung. → [{ name, start, end, quoted }] posisi namanya. */
export function references(src, base) {
  const found = [];
  const scan = (from, nested) => {
    const { tokens, end } = lex(src, from, nested);
    const T = tokens.filter((t) => t.t !== 'comment');
    T.forEach((tok, i) => {
      if (tok.t === 'tpl') for (let k = tok.s + 1; k < tok.e - 1; k++) { if (src[k] === '\\') k++; else if (src[k] === '$' && src[k + 1] === '{') k = scan(k + 2, true); }
      if (tok.t !== 'id' || tok.v !== base || T[i - 1]?.v === '.') return;
      const name = T[i + 2];
      if (T[i + 1]?.v === '.' && name?.t === 'id') found.push({ name: name.v, start: name.s, end: name.e, quoted: false });
      else if (T[i + 1]?.v === '[' && name?.t === 'str') found.push({ name: literal(name.v), start: name.s, end: name.e, quoted: true });
    });
    return end;
  };
  try { scan(0, false); } catch { /* kode belum lengkap */ }
  return found;
}
/* Nama yang dibaca script lewat data.nama. Yang bukan parameter BP adalah kolom CSV, lihat params.js. */
export const dataNames = (src) => [...new Set(references(src, 'data').map((r) => r.name))];

const codeTokens = (src) => lex(src).tokens.filter((t) => t.t !== 'comment');

/* File CSV yang dimuat script: const stok = loadCSV(import.meta.resolve('./stok.csv')) → [{ id: 'stok', file: 'stok.csv' }] */
export function csvSources(src) {
  let T;
  try { T = codeTokens(src); } catch { return []; }
  return T.flatMap((tok, i) => {
    if (tok.v !== 'loadCSV' || T[i + 1]?.v !== '(') return [];
    const file = T.slice(i + 2, i + 10).find((t) => t.t === 'str');
    return file ? [{ id: T[i - 1]?.v === '=' && T[i - 2]?.t === 'id' ? T[i - 2].v : null, file: literal(file.v).replace(/^\.\//, '') }] : [];
  });
}
export const csvFiles = (src) => [...new Set(csvSources(src).map((s) => s.file))];

/* Ada api({ url: '/…' }) yang memakai BASE_URL channel? */
export function usesBaseUrl(src) {
  try { return codeTokens(src).some((t, i, T) => t.v === 'url' && T[i + 1]?.v === ':' && /^['"`]\//.test(T[i + 2]?.v || '')); } catch { return false; }
}

/* Nama transaksi yang tertulis tetap di script, termasuk yang dikirim ke helper
   TransactionGeneral: Login('BP_01_Login', data). Nama yang dirakit saat jalan dilewati. */
export function transactionNames(src) {
  const names = [];
  walk(parseScript(src).roots, (n) => { if (n.kind === 'transaction') names.push(n.name.source); });
  try {
    const helpers = [...src.matchAll(/^import\s*\{([^}]*)\}\s*from\s*['"][^'"]*TransactionGeneral[^'"]*['"]/gm)]
      .flatMap((m) => m[1].split(',').map((s) => s.trim().split(/\s+as\s+/).at(-1)));
    const T = codeTokens(src);
    T.forEach((tok, i) => { if (tok.t === 'id' && helpers.includes(tok.v) && T[i + 1]?.v === '(' && T[i + 2]?.t === 'str') names.push(T[i + 2].v); });
  } catch { /* kode belum lengkap */ }
  return [...new Set(names.filter((s) => single(s) === 'str' || (single(s) === 'tpl' && !s.includes('${'))).map(readText))];
}

/* Isi parameter.config.js → { object, error }; object.items dipakai setProp & removeItem. */
export function parseConfig(src) {
  try {
    const T = tokenize(src);
    const p = parser(src, T);
    const at = T.findIndex((t, i) => t.v === 'parameter' && t.t === 'id' && T[i + 1]?.v === '=' && T[i + 2]?.v === '{');
    if (at < 0) return { object: null, error: 'Tidak ada export const parameter = { … } di file ini.' };
    return { object: p.object(at + 2), error: null };
  } catch (e) { return { object: null, error: e.message }; }
}

/* Object { … } yang dimulai tepat di posisi `start` → bentuk yang sama dengan node.object, atau null. */
export function objectAt(src, start) {
  const T = tokenize(src), at = T.findIndex((t) => t.s === start && t.v === '{');
  return at < 0 ? null : parser(src, T).object(at);
}
/* Nilai tetap: teks, angka, true/false, atau daftar isinya. Selain itu (variabel, rumus) → undefined. */
export function readLiteral(source) {
  const { tokens } = lex(source);
  const plain = tokens.every((t) => t.t === 'str' || t.t === 'num' || (t.t === 'tpl' && !t.v.includes('${')) || (t.t === 'id' ? ['true', 'false'].includes(t.v) : t.t === 'p' && '[],-'.includes(t.v)));
  return plain && tokens.length ? literal(source) : undefined;
}

// ── Mengubah kode ────────────────────────────────────────────────────────────
export const replace = (src, { start, end }, text) => src.slice(0, start) + text + src.slice(end);

export const indentAt = (src, at) => /^[ \t]*/.exec(src.slice(src.lastIndexOf('\n', at - 1) + 1))[0];
const ownLine  = (src, at) => /^[ \t]*$/.test(src.slice(src.lastIndexOf('\n', at - 1) + 1, at));

// Geser indentasi baris ke-2 dst. Baris di dalam template literal adalah isi, jangan diubah.
function reindent(text, by) {
  if (!by || !text.includes('\n')) return text;
  let inside;
  try { inside = lex(text).tokens.filter((t) => t.t === 'tpl'); } catch { return text; }
  return text.replace(/\n([ \t]*)(?=\S)/g, (all, ws, at) => {
    if (inside.some((t) => t.s < at && at < t.e) || text.startsWith('//||', at + 1)) return all;
    return `\n${by > 0 ? ' '.repeat(by) + ws : ws.slice(Math.min(-by, ws.length))}`;
  });
}

export const keySource = (k) => (/^[A-Za-z_$][\w$]*$/.test(k) ? k : quote(k));

// Tambah item di akhir { … } atau [ … ].
export function appendItem(src, list, text) {
  const last = list.items.at(-1);
  if (!last) return replace(src, { start: list.open + 1, end: list.close }, src[list.open] === '{' ? ` ${text} ` : text);
  const at = last.comma ?? last.end;
  const multi = ownLine(src, last.start);
  const indent = multi ? indentAt(src, last.start) : '';
  // Item satu baris yang sudah panjang tetap satu baris; yang bertingkat dapat baris sendiri.
  const added = multi ? `\n${indent}${reindent(text, indent.length)},` : ` ${text}`;
  return src.slice(0, at) + (last.comma ? '' : ',') + added + src.slice(at);
}
export function removeItem(src, list, index) {
  const it = list.items[index], prev = list.items[index - 1];
  const start = prev ? (prev.comma ?? prev.end) : list.open + 1;
  const end = it.comma ?? it.end;
  if (it.comma || !prev) return src.slice(0, start) + src.slice(end);
  return src.slice(0, prev.end) + src.slice(end); // item terakhir tanpa koma: koma sebelumnya ikut dibuang
}

/* Isi / ganti / hapus (source = null) satu properti object. */
export function setProp(src, object, key, source) {
  const i = object.items.findIndex((it) => it.key === key);
  if (source === null) return i < 0 ? src : removeItem(src, object, i);
  if (i < 0) return appendItem(src, object, `${keySource(key)}: ${source}`);
  const it = object.items[i];
  return it.shorthand ? replace(src, it, `${key}: ${source}`) : replace(src, it.value, source);
}
export function renameProp(src, item, name) {
  if (!name.trim()) throw new Error('Nama tidak boleh kosong.');
  return replace(src, item.keyRange, keySource(name.trim()));
}

export const EXTRACT_FIELD = { jsonpath: 'path', header: 'header', regex: 'pattern', boundary: 'left' };
/* Satu baris extract → { name, type, rule, right, all, notFound }, atau null bila bukan bentuk
   sederhana. boundary: rule = teks sebelum nilainya, right = teks sesudahnya. */
export function readExtract(element) {
  const out = { name: '', type: '', rule: '', all: false, notFound: '' };
  if (!element.object || element.object.commented) return null;
  for (const it of element.object.items) {
    const t = it.value && !it.shorthand ? single(it.value.source) : null;
    if (it.key === 'all' && /^(true|false)$/.test(it.value.source)) out.all = it.value.source === 'true';
    else if (it.key === 'pattern' && t === 're') out.rule = it.value.source;
    else if (t === 'str' && ['name', 'type', 'notFound', 'right'].includes(it.key)) out[it.key] = literal(it.value.source);
    else if (t === 'str' && Object.values(EXTRACT_FIELD).includes(it.key)) out.rule = literal(it.value.source);
    else return null;
  }
  if (out.type === 'boundary') out.right ??= '';
  return EXTRACT_FIELD[out.type] ? out : null;
}
export function writeExtract({ name, type, rule, right, all, notFound }) {
  if (!/^[A-Za-z_$][\w$]*$/.test(name)) throw new Error('Nama hanya boleh huruf, angka, dan _ (dipakai sebagai session.nama).');
  if (!rule || (type === 'boundary' && !right)) throw new Error('Tidak boleh kosong.');
  const regex = type === 'regex' && /^\/.+\/[a-z]*$/.test(rule);
  if (regex && parses(`return ${rule};`)) throw new Error('Regex tidak valid.');
  return `{ name: ${quote(name)}, type: '${type}', ${EXTRACT_FIELD[type]}: ${regex ? rule : quote(rule)}${type === 'boundary' ? `, right: ${quote(right)}` : ''}${all ? ', all: true' : ''}${notFound ? `, notFound: ${quote(notFound)}` : ''} }`;
}
export const addExtract = (src, object, row) => {
  const it = object.items.find((x) => x.key === 'extract');
  if (it?.array) return appendItem(src, it.array, writeExtract(row));
  const multi = !it && object.items.length > 0 && ownLine(src, object.items.at(-1).start);
  return setProp(src, object, 'extract', multi ? `[\n    ${writeExtract(row)},\n]` : `[${writeExtract(row)}]`);
};
export const addHeaderRow = (src, object, name, value) => {
  const it = object.items.find((x) => x.key === 'headers');
  return it?.object ? appendItem(src, it.object, `${keySource(name)}: ${quote(value)}`) : setProp(src, object, 'headers', `{ ${keySource(name)}: ${quote(value)} }`);
};

function childIndent(src, box) {
  const first = box.children[0];
  if (first && ownLine(src, first.start)) return indentAt(src, first.start);
  return `${indentAt(src, ownLine(src, box.close) ? box.close : box.start)}    `;
}

/* Sisipkan pernyataan (indentasi 0) sebagai anak ke-`index` dari box. */
export function insertNode(src, box, index, text) {
  const indent = childIndent(src, box);
  const code = reindent(text, indent.length);
  const gap = box.kind === 'fn' || box.kind === 'init' ? '\n\n' : '\n';
  const at = box.children[index];
  if (at && index === 0) return src.slice(0, at.from) + code + gap + indent + src.slice(at.from);
  if (index > 0) { const pos = box.children[index - 1].end; return `${src.slice(0, pos)}${gap}${indent}${code}${src.slice(pos)}`; }
  const tail = src.slice(box.contentEnd, box.close);
  return `${src.slice(0, box.contentEnd)}\n${indent}${code}${tail.includes('\n') ? tail : `\n${indent.slice(4)}`}${src.slice(box.close)}`;
}

/* Nonaktifkan langkah (jadi komentar bertanda) atau aktifkan lagi, persis seperti semula. */
export function turnOff(src, node) {
  const start = node.first ?? node.start, indent = indentAt(src, start);
  const text = src.slice(start, node.end).split('\n').map((line, i) => {
    if (i === 0) return `//~ ${line}`;
    return line.startsWith(indent) && line.trim() ? `${indent}//| ${line.slice(indent.length)}` : `//||${line}`;
  }).join('\n');
  // Sisa baris (bila ada) harus pindah, supaya tidak ikut menjadi komentar.
  const rest = /^[ \t]*(?=\S)/.exec(src.slice(node.end)), lead = ownLine(src, start) ? '' : '\n';
  return `${src.slice(0, start)}${lead}${text}${rest ? '\n' : ''}${src.slice(node.end)}`;
}
const turnedOn = (src, node) => src.slice(node.start, node.end).split('\n')
  .map((line, i) => (i === 0 ? line.replace(/^\/\/~ ?/, '') : line.startsWith('//||') ? line.slice(4) : line.replace(/^([ \t]*)\/\/\| ?/, '$1'))).join('\n');
export const turnOn = (src, node) => replace(src, node, turnedOn(src, node));

export const removeNode = (src, node) => src.slice(0, node.prevEnd) + src.slice(node.end);
export const nodeText = (src, node) => reindent(src.slice(node.from, node.end), -indentAt(src, node.start).length);

/* Geser node satu langkah (dir -1 / +1), termasuk masuk & keluar transaksi.
   → { code, path } atau null bila sudah mentok. */
export function moveNode(src, doc, path, dir) {
  const node = findNode(doc, path), parent = findNode(doc, parentPath(path));
  const i = Number(path.split('.').at(-1));
  const other = parent.children[i + dir];
  const canEnter = (n) => n && CONTAINERS.has(n.kind) && node.kind !== 'transaction';
  const relocate = (boxPath, index) => {
    const text = nodeText(src, node);
    const code = removeNode(src, node);
    const box = findNode(parseScript(code), boxPath);
    return { code: insertNode(code, box, index, text), path: `${boxPath}.${index}` };
  };
  if (canEnter(other)) return relocate(dir < 0 ? other.path : `${parent.path}.${i}`, dir < 0 ? other.children.length : 0);
  if (other) {
    const [a, b] = dir < 0 ? [other, node] : [node, other];
    const cut = (n) => src.slice(n.from, n.end);
    return { code: src.slice(0, a.from) + cut(b) + src.slice(a.end, b.from) + cut(a) + src.slice(b.end), path: `${parent.path}.${i + dir}` };
  }
  if (parent.kind === 'fn' || parent.kind === 'init') return null;
  const outer = parentPath(parent.path), at = Number(parent.path.split('.').at(-1));
  return relocate(outer, dir < 0 ? at : at + 1);
}

/* Pastikan nama diimpor dari framework/index.js (sleep: dari k6). */
export function ensureImport(src, names) {
  if (names.includes('sleep')) {
    const rest = ensureImport(src, names.filter((n) => n !== 'sleep'));
    return /import\s*\{[^}]*\bsleep\b[^}]*\}\s*from\s*['"]k6['"]/.test(rest) ? rest : `import { sleep } from 'k6';\n${rest}`;
  }
  if (!names.length) return src;
  const m = /^import\s*\{([^}]*)\}\s*from\s*(['"])[^'"]*framework\/index\.js\2/m.exec(src);
  if (!m) return `import { ${names.join(', ')} } from '../../../../framework/index.js';\n${src}`;
  const have = new Set(m[1].replace(/\/\/.*|\/\*[\s\S]*?\*\//g, '').split(',').map((s) => s.trim()).filter(Boolean));
  const missing = names.filter((n) => !have.has(n));
  if (!missing.length) return src;
  const at = m.index + m[0].indexOf('{') + 1;
  const list = m[1].replace(/,?\s*$/, (tail) => `, ${missing.join(', ')}${tail.includes('\n') ? ',\n' : ' '}`);
  return src.slice(0, at) + (have.size ? list : ` ${missing.join(', ')} `) + src.slice(at + m[1].length);
}

/* Nyalakan / matikan data CSV untuk satu runScript. */
export function setCsv(src, root, on, file) {
  if (!on) {
    const rule = root.object.items.findIndex((it) => it.key === 'dataRule');
    let code = rule < 0 ? src : removeItem(src, root.object, rule);
    code = setProp(code, rule < 0 ? root.object : parseScript(code).roots.find((r) => r.path === root.path).object, 'dataset', null);
    return dropCsvSource(code, 'dataset');
  }
  const open = root.object.open + 1;
  let code = `${src.slice(0, open)}${/^\s*\n/.test(src.slice(open)) ? `\n${indentAt(src, root.object.items[0].start)}dataset,` : ' dataset,'}${src.slice(open)}`;
  return addCsvSource(code, 'dataset', file);
}
/* Baris `const id = loadCSV(…)` sesudah import, bila belum ada. */
export function addCsvSource(src, id, file) {
  let code = src;
  if (!new RegExp(`^const ${id.replace(/\$/g, '\\$')}\\s*=`, 'm').test(code)) {
    // Di bawah loadCSV terakhir, atau sesudah import.
    const other = [...code.matchAll(/^const [\w$]+\s*=\s*loadCSV\(.*$/gm)].at(-1);
    const after = other || [...code.matchAll(/^import\b[\s\S]*?(['"])[^'"\n]*\1;?[ \t]*\r?$/gm)].at(-1);
    const at = after ? after.index + after[0].length : 0;
    code = `${code.slice(0, at)}${other ? '\n' : '\n\n'}const ${id} = loadCSV(import.meta.resolve(${quote(`./${file}`)}));${code.slice(at)}`;
  }
  return ensureImport(code, ['loadCSV']);
}
/* Buang `const id = loadCSV(…)` yang tidak dipakai lagi. */
export function dropCsvSource(src, id) {
  const name = id.replace(/\$/g, '\\$');
  const rest = src.replace(new RegExp(`^const ${name}\\s*=.*$`, 'm'), '').replace(/\/\/.*$/gm, '');
  if (new RegExp(`(?<![\\w$.])${name}(?![\\w$])`).test(rest)) return src;
  return src.replace(new RegExp(`\\n?^const ${name}\\s*=.*\\r?\\n`, 'm'), '');
}

/* Tambah init kosong sebelum fn. */
export function addInit(src, root) {
  const fn = root.object.items.find((it) => it.key === 'fn');
  const base = ownLine(src, fn.start) ? indentAt(src, fn.start) : `${indentAt(src, fn.start)}`;
  return `${src.slice(0, fn.start)}init: (data, session) => {\n${base}},\n${base}${src.slice(fn.start)}`;
}

/* Ganti nama BP: function, name di runScript, awalan transaksi (BP_01…), file CSV, dan komentar path. */
export function renameBp(src, from, to) {
  if (from === to) return src;
  return src.replaceAll(new RegExp(`(?<![\\w$])${from.replace(/\$/g, '\\$')}(?=\\(\\)|_data\\.csv|_\\d\\d|['"]|\\.js|/)`, 'g'), to);
}

/* Tambahkan isi script hasil import ke akhir runScript pertama. */
export function appendScript(src, generated) {
  let code = src;
  const used = new Set();
  const [root] = parseScript(generated).roots;
  const nodes = root.children.find((c) => c.kind === 'fn').children;
  walk(nodes, (n) => used.add({ transaction: 'transaction', api: 'api', header: n.fn, delay: 'sleep' }[n.kind]));
  for (const n of nodes) {
    const box = findNode(parseScript(code), '0.fn');
    code = insertNode(code, box, box.children.length, nodeText(generated, n));
  }
  return ensureImport(code, [...used].filter(Boolean));
}

/* Pastikan hasil perubahan dari tree tetap script yang valid. */
export function checkEdit(before, after) {
  const problem = parseScript(after).error || (!moduleError(before) && moduleError(after));
  if (problem) throw new Error(`Perubahan ini membuat script tidak valid: ${problem}`);
  return after;
}
