/* Menghubungkan hasil uji 1 iterasi dengan langkah di script. Fungsi murni. */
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
export function tryExtract({ type, rule, all }, call) {
  try {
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
