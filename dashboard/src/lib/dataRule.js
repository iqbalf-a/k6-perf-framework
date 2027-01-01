/* Aturan baris CSV di tampilan: membaca & menulis runScript({ dataRule }), dan menghitung
   cukup tidaknya baris. Aturannya sendiri ada di framework/data/dataRule.js. */
import { isDefaultRule, rowsPerVu, toRule } from '../../../framework/data/dataRule.js';
import { fmtN } from './format.js';
import { parseScript, setProp } from './scriptTree.js';

/* Aturan satu runScript. custom = ditulis sebagai kode, tidak bisa diubah lewat isian. */
export function readRule(object) {
  const it = object.items.find((i) => i.key === 'dataRule');
  if (!it) return { rule: toRule(), custom: false };
  try {
    const inner = it.value.source.trim().replace(/^\{|\}$/g, '').split(',').map((p) => p.trim()).filter(Boolean);
    const given = Object.fromEntries(inner.map((p) => { const m = /^(\w+)\s*:\s*((['"`])\w+\3)$/.exec(p); if (!m) throw new Error(); return [m[1], m[2].slice(1, -1)]; }));
    return { rule: toRule(given), custom: false };
  } catch { return { rule: toRule(), custom: true }; }
}
/* Aturan runScript pertama di sebuah file. */
export function ruleOf(code) {
  const root = parseScript(code).roots.find((r) => r.object?.items.some((i) => i.key === 'dataset'));
  return root ? readRule(root.object) : { rule: toRule(), custom: false };
}
/* end hanya ditulis bila memang berlaku; aturan bawaan = tanpa dataRule. */
export const writeRule = (src, object, rule) => {
  const full = toRule(rule);
  const text = `{ next: '${full.next}', update: '${full.update}'${runsOut(full) ? `, end: '${full.end}'` : ''} }`;
  return setProp(src, object, 'dataRule', isDefaultRule(full) ? null : text);
};

/* Bisakah barisnya habis? */
export const runsOut = ({ next, update }) => next === 'unique' || (next === 'sequential' && update === 'iteration');

const END = { abort: 'VU itu berhenti', cycle: 'kembali ke baris pertamanya', last: 'terus memakai baris terakhirnya' };
export function describeRule(rule) {
  const { next, update, end } = rule, each = update === 'iteration';
  if (next === 'random') return each ? 'Tiap iterasi memakai baris acak. Dua VU bisa memakai baris yang sama.' : 'Tiap VU memilih satu baris acak dan memakainya terus. Dua VU bisa memakai baris yang sama.';
  if (next === 'sequential') return each ? `Semua VU mulai dari baris 1 dan maju satu baris tiap iterasi. Setelah baris terakhir, ${END[end]}.` : 'Semua VU memakai baris 1 terus.';
  if (each) return `Baris dibagi rata ke semua VU. Tiap VU maju satu baris tiap iterasi, tanpa ada baris yang dipakai dua VU. Setelah jatahnya habis, ${END[end]}.`;
  return `Tiap VU memakai satu baris terus: VU 1 baris 1, VU 2 baris 2. ${{ abort: 'Test dihentikan bila barisnya kurang.', cycle: 'Bila barisnya kurang, dipakai bergantian.', last: 'Bila barisnya kurang, VU sisanya memakai baris terakhir.' }[end]}`;
}

const TIGHT = 10;   // detik per iterasi; di atas ini besar kemungkinan datanya habis sebelum test selesai
const long = (sec) => (sec >= 90 ? `${Number((sec / 60).toFixed(1))} menit` : `${Number(sec.toFixed(1))} detik`);

/* Cukupkah barisnya? minutes = lama test (null = tidak diketahui), iterations = jumlah iterasi testhit.
   wraps = mode testhit/spike, yang memakai barisnya bergantian bila aturannya bawaan.
   → { ok: true | false (test gagal) | null (perlu dilihat), need: jumlah baris minimal, label, text, note } */
export function coverage(rule, { rows, vus, minutes = null, iterations = null, wraps = false }) {
  const n = `${fmtN(rows)} baris`, each = rule.update === 'iteration';
  if (rows === 0) return { ok: false, need: 1, label: 'belum ada baris', text: 'File ini belum berisi data.' };
  if (rule.next !== 'unique' && !(rule.next === 'sequential' && each && rule.end === 'abort')) {
    return { ok: true, need: 1, label: 'cukup untuk berapa pun VU', text: `${n}, ${rule.next === 'random' ? 'dipilih acak' : each ? 'dipakai berurutan oleh semua VU' : 'semua VU memakai baris 1'}` };
  }
  const shared = isDefaultRule(rule) && wraps;
  if (rule.next === 'unique' && rows < vus && !shared) {
    return rule.end === 'abort'
      ? { ok: false, need: vus, label: `kurang ${fmtN(vus - rows)} untuk ${fmtN(vus)} VU`, text: `berisi ${n}, butuh ${fmtN(vus)}` }
      : { ok: null, need: vus, label: `kurang ${fmtN(vus - rows)} untuk ${fmtN(vus)} VU`, text: `${n} dipakai bersama oleh ${fmtN(vus)} VU` };
  }
  if (!each) return { ok: true, need: shared ? 1 : vus, label: vus ? `cukup untuk ${fmtN(vus)} VU` : '', text: shared || !vus ? n : `${n} untuk ${fmtN(vus)} VU` };

  const each1 = rowsPerVu(rule, rows, vus), share = `${fmtN(each1)} baris per VU`;
  if (rule.end !== 'abort') return { ok: true, need: vus, label: share, text: `${share}, lalu ${rule.end === 'cycle' ? 'berulang' : 'tetap di baris terakhir'}` };
  const least = minutes ? (minutes * 60) / each1 : 0;
  const few = iterations !== null ? each1 < Math.ceil(iterations / Math.max(1, vus)) : least > TIGHT;
  return { ok: few ? null : true, need: vus, label: share, text: `${share}${!least && few ? `, kurang untuk ${fmtN(iterations)} iterasi` : ''}`, note: least ? `Cukup bila satu iterasi minimal ${long(least)}.` : '' };
}
