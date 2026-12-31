// Tabel ↔ teks CSV untuk layar Data CSV. Cara bacanya sama dengan loadCSV() di
// framework, supaya yang terlihat di tabel = yang dibaca script. Fungsi murni.
import { splitCSV } from '../../framework/utils/csv.js';

/* Teks → { columns, rows, delim, bom }. Baris yang kurang kolom dilengkapi ''. */
export function parseTable(text) {
  const { delim, rows } = splitCSV(text);
  const [columns = [], ...body] = rows;
  const width = Math.max(columns.length, ...body.map((r) => r.length), 0);
  const pad = (r) => (r.length < width ? [...r, ...new Array(width - r.length).fill('')] : r);
  return { columns: pad(columns), rows: body.map(pad), delim, bom: text.startsWith('\uFEFF') };
}

const cell = (value, delim) => (value.includes(delim) || /["\r\n]|^\s|\s$/.test(value) ? `"${value.replace(/"/g, '""')}"` : value);
export function tableText({ columns, rows, delim = ',', bom = false }) {
  const line = (r) => r.map((v) => cell(v, delim)).join(delim);
  return `${bom ? '\uFEFF' : ''}${[columns, ...rows].map(line).join('\n')}\n`;
}

/* Teks yang ditempel dari Excel (dipisah tab) atau CSV → string[][] */
export function parsePasted(text) {
  const src = text.replace(/\r\n?/g, '\n').replace(/\n+$/, '');
  if (!src) return [];
  if (!src.includes('\t')) return splitCSV(src).rows;
  // Excel mengutip sel yang berisi baris baru atau tanda kutip.
  const rows = [[]];
  for (const m of src.matchAll(/(?:"((?:[^"]|"")*)"(?=\t|\n|$)|([^\t\n]*))(\t|\n|$)/g)) {
    rows.at(-1).push(m[1] !== undefined ? m[1].replace(/""/g, '"') : m[2]);
    if (m[3] === '\n') rows.push([]);
    if (m[3] === '') break;
  }
  return rows;
}

/* Alasan tabel belum bisa dipakai, atau null. */
export function tableProblem({ columns, rows }) {
  const names = columns.map((c) => c.trim());
  if (!names.length) return 'Tambahkan minimal satu kolom.';
  if (names.some((n) => !n)) return 'Ada kolom yang belum bernama.';
  const twice = names.find((n, i) => names.indexOf(n) !== i);
  if (twice) return `Kolom "${twice}" ada dua kali.`;
  if (!rows.length) return 'Isi minimal satu baris data.';
  return null;
}
