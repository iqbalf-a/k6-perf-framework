/* Menghubungkan hasil uji script dengan langkah di script. Fungsi murni. */
import { between } from '../../../framework/utils/boundary.js';
import { jsonpath } from '../../../framework/utils/jsonpath.js';
import { readText, walk } from './scriptTree.js';

const prop = (node, key) => node.object.items.find((it) => it.key === key)?.value?.source;
const isPlain = (text) => !text.includes('${');
// `/api/${x}/detail` → pola untuk mencocokkan alamat yang benar-benar dikirim
const pattern = (text) => text.split(/\$\{[^}]*\}/).map((s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('.*');

/* roots = parseScript(kode).roots, calls = request yang terkirim, menurut urutan.
   → Map: path node api → [indeks di calls]. Request dari helper di file lain tidak ikut. */
export function matchCalls(roots, calls) {
  const apis = [];
  const collect = (nodes, tx) => nodes.forEach((n) => {
    if (n.kind === 'api') apis.push({ node: n, tx });
    else if (n.children) collect(n.children, n.kind === 'transaction' ? readText(n.name.source) : tx);
  });
  collect(roots, null);
  const out = new Map(), used = new Set();
  const wanted = apis.map(({ node, tx }) => {
    const method = readText(prop(node, 'method') ?? "'GET'").toUpperCase(), url = readText(prop(node, 'url') ?? "''");
    const path = new RegExp(`${url.startsWith('/') ? '' : '^'}${pattern(url)}$`);
    return { node, fits: (c) => (!isPlain(method) || c.method === method) && path.test(c.url) && (tx === null || !isPlain(tx) || c.tx === tx) };
  });
  // Tiap langkah dapat satu request dulu sesuai urutan; sisanya (perulangan) menyusul.
  for (const { node, fits } of wanted) {
    const i = calls.findIndex((c, at) => !used.has(at) && fits(c));
    if (i >= 0) { used.add(i); out.set(node.path, [i]); }
  }
  calls.forEach((c, i) => {
    if (used.has(i)) return;
    const owner = wanted.find((w) => w.fits(c));
    if (owner) out.set(owner.node.path, [...(out.get(owner.node.path) || []), i].sort((a, b) => a - b));
  });
  return out;
}

export const parseBody = (clip) => { if (!clip?.body || clip.truncated) return undefined; try { return JSON.parse(clip.body); } catch { return undefined; } };

/* Nilai yang didapat satu aturan extract dari respons itu. undefined = tidak ketemu. */
export function tryExtract({ type, rule, right, all }, call) {
  try {
    if (type === 'boundary') { const found = between(call.resBody?.body, rule, right); return all && found.length ? found : found[0]; }
    if (type === 'header') return Object.entries(call.resHeaders || {}).find(([k]) => k.toLowerCase() === rule.toLowerCase())?.[1];
    if (type === 'regex') {
      const literal = /^\/(.+)\/([a-z]*)$/.exec(rule);
      const re = literal ? new RegExp(literal[1], literal[2].replace('g', '')) : new RegExp(rule);
      if (!all) return call.resBody?.body?.match(re)?.[1];
      const found = [...(call.resBody?.body || '').matchAll(new RegExp(re.source, 'g'))].map((m) => m[1]);
      return found.length ? found : undefined;
    }
    const body = parseBody(call.resBody);
    return body === undefined ? undefined : jsonpath(body, rule) ?? undefined;
  } catch { return undefined; }
}

/* ['data', 'items', 0, 'x-id'] → $.data.items[0]['x-id'] */
export const pathOf = (keys) => keys.reduce((s, k) => s + (typeof k === 'number' ? `[${k}]` : /^[\w$]+$/.test(k) ? `.${k}` : `['${k}']`), '$');

/* Nama variabel dari kunci JSON / header, belum dipakai di script. */
export function nameFor(key, taken) {
  const words = String(key).split(/[^A-Za-z0-9]+/).filter(Boolean);
  let base = words.map((w, i) => (i ? w[0].toUpperCase() + w.slice(1) : w[0].toLowerCase() + w.slice(1))).join('') || 'nilai';
  if (/^\d/.test(base)) base = `n${base}`;
  let name = base;
  for (let i = 2; taken.includes(name); i++) name = `${base}${i}`;
  return name;
}
export const extractNames = (roots, readExtract) => {
  const names = [];
  walk(roots, (n) => { if (n.kind === 'api') n.object.items.find((it) => it.key === 'extract')?.array?.items.forEach((e) => names.push(readExtract(e)?.name)); });
  return names.filter(Boolean);
};

/* Teks yang dipilih di respons → aturan boundary yang pertama kali cocok tepat di situ,
   dengan batas sependek mungkin. null = tidak bisa dibuat. */
export function boundaryAt(text, start, end) {
  const value = text.slice(start, end);
  if (!value.trim() || /\n/.test(value) || start === 0 || end >= text.length) return null;
  const line = text.lastIndexOf('\n', start - 1) + 1, rest = text.indexOf('\n', end);
  const before = text.slice(line, start), after = text.slice(end, rest < 0 ? text.length : rest);
  for (let size = 1; size <= 80; size++) {
    const rule = before.slice(-size);
    // Batas yang terpotong di tengah kata mudah cocok di tempat lain: lanjut sampai awal kata.
    if (!rule || (/^\w/.test(rule) && /\w$/.test(before.slice(0, -size))) || text.indexOf(rule) !== start - rule.length) continue;
    for (let n = 1; n <= Math.min(12, after.length); n++) {
      if (between(text, rule, after.slice(0, n))[0] === value) return { type: 'boundary', rule, right: after.slice(0, n) };
    }
  }
  return null;
}

/* Pasangan langkah → request untuk satu iterasi. Bagian "Sekali per VU" biasanya hanya
   jalan di iterasi pertama (diulang bila gagal): yang terakhir sampai iterasi itu ikut
   ditampilkan. Indeksnya milik `calls`. */
export function matchIteration(roots, calls, iter) {
  const init = Math.max(0, ...calls.filter((c) => c.init && c.iter <= iter).map((c) => c.iter));
  const at = calls.flatMap((c, i) => (c.iter === (c.init ? init : iter) ? [i] : []));
  return new Map([...matchCalls(roots, at.map((i) => calls[i]))].map(([path, list]) => [path, list.map((i) => at[i])]));
}

/* Nama variabel untuk teks yang dipilih: name / id di tag yang sama, atau kata sebelum nilainya. */
export function wordBefore(text, start) {
  const before = text.slice(Math.max(0, start - 160), start), tag = before.slice(before.lastIndexOf('<') + 1);
  const words = (tag.match(/[A-Za-z][\w-]*/g) || []).filter((w) => !['value', 'content', 'input', 'type', 'hidden', 'name', 'id'].includes(w.toLowerCase()));
  return /(?:name|id|property)\s*=\s*["']([\w-]+)/i.exec(tag)?.[1] ?? words.at(-1) ?? 'nilai';
}

/* Isi session sesudah request ke-`at`:
   → [{ name, value, from: indeks request yang mengisinya, extracted, changed }] menurut nama */
export function variablesAt(calls, at) {
  const now = new Map();
  for (let i = 0; i <= at && i < calls.length; i++) {
    const saved = calls[i].saved || [];
    // session.token = alias otomatis dari accessToken, authToken, dst.
    const isSaved = (name) => saved.some((s) => name === s || (name.startsWith(`${s}_`) && /_(\d+|count)$/.test(name)) || (name === 'token' && /token/i.test(s)));
    for (const name of calls[i].gone || []) now.delete(name);
    // Diambil ulang dengan nilai yang sama: tidak tercatat berubah, tapi berasal dari request ini.
    // (Extract yang gagal menghapus nilainya, jadi yang masih ada pasti berhasil.)
    for (const [name, v] of now) if (saved.includes(name) || (v.extracted && isSaved(name))) now.set(name, { ...v, from: i, extracted: true, changed: i === at });
    for (const [name, value] of Object.entries(calls[i].vars || {})) {
      now.set(name, { name, value, from: i, extracted: isSaved(name), changed: i === at });
    }
  }
  return [...now.values()].sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
}

/* Ringkasan tiap transaksi dari semua iterasi, menurut urutan pertama kali dijalankan.
   Waktu = seluruh isi transaksi, sama dengan yang dicatat saat load test. */
export function summarize(trx) {
  const rows = new Map();
  for (const { name, ok, duration, init } of trx) {
    const r = rows.get(name) || { name, init, pass: 0, fail: 0, min: Infinity, max: 0, total: 0 };
    rows.set(name, { ...r, [ok ? 'pass' : 'fail']: r[ok ? 'pass' : 'fail'] + 1, min: Math.min(r.min, duration), max: Math.max(r.max, duration), total: r.total + duration });
  }
  return [...rows.values()].map(({ total, ...r }) => ({ ...r, avg: total / (r.pass + r.fail) }));
}
