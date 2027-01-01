// Table ↔ CSV text for the CSV data screen. It reads the same way as loadCSV() in the
// framework, so what the table shows = what the script reads. Pure functions.
import { splitCSV } from '../../framework/utils/csv.js';

/* Text → { columns, rows, delim, bom }. Rows with missing columns are padded with ''. */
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

/* Text pasted from Excel (tab-separated) or CSV → string[][] */
export function parsePasted(text) {
  const src = text.replace(/\r\n?/g, '\n').replace(/\n+$/, '');
  if (!src) return [];
  if (!src.includes('\t')) return splitCSV(src).rows;
  // Excel quotes cells that contain line breaks or quotes.
  const rows = [[]];
  for (const m of src.matchAll(/(?:"((?:[^"]|"")*)"(?=\t|\n|$)|([^\t\n]*))(\t|\n|$)/g)) {
    rows.at(-1).push(m[1] !== undefined ? m[1].replace(/""/g, '"') : m[2]);
    if (m[3] === '\n') rows.push([]);
    if (m[3] === '') break;
  }
  return rows;
}

/* Why the table cannot be used yet, or null. */
export function tableProblem({ columns, rows }) {
  const names = columns.map((c) => c.trim());
  if (!names.length) return 'Add at least one column.';
  if (names.some((n) => !n)) return 'Some columns have no name.';
  const twice = names.find((n, i) => names.indexOf(n) !== i);
  if (twice) return `Column "${twice}" appears twice.`;
  if (!rows.length) return 'Enter at least one data row.';
  return null;
}
