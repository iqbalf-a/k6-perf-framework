/* Isi file script BP dari form Script Generator. Fungsi murni. */
export const hasBody = (method) => ['POST', 'PUT', 'PATCH', 'DELETE'].includes(method);

// Nama BP dipakai sebagai nama function & folder → harus identifier JS valid.
export const toIdent = (s, fallback = 'BP001_NamaBP') => {
  const id = String(s || '').trim().replace(/[^a-zA-Z0-9_]+/g, '_');
  if (!id || /^_+$/.test(id)) return fallback;
  return /^\d/.test(id) ? `BP${id}` : id;
};
export const quote = (s) => `'${JSON.stringify(String(s)).slice(1, -1).replace(/\\"/g, '"').replace(/'/g, "\\'")}'`;
const template = (s) => `\`${s.replace(/\\/g, '\\\\').replace(/`/g, '\\`')}\``;
const textOrTemplate = (s) => (s.includes('${') ? template(s) : quote(s));

/* Isian Extract, satu per baris:
     authToken = $.data.token
     sessionId = header X-Session-Id
     csrf      = /name="_csrf" value="([^"]+)"/        → { items, bad: baris tak terbaca } */
export function parseExtract(text) {
  const items = [], bad = [];
  for (const line of String(text || '').split('\n').map((l) => l.trim()).filter(Boolean)) {
    const [, name, rule] = /^([A-Za-z_$][\w$]*)\s*=\s*(.+)$/.exec(line) || [];
    const header = /^header\s+(\S+)$/i.exec(rule || '');
    if (rule?.startsWith('$')) items.push({ name, type: 'jsonpath', path: rule });
    else if (header) items.push({ name, type: 'header', header: header[1] });
    else if (/^\/.+\/$/.test(rule || '')) items.push({ name, type: 'regex', pattern: rule.slice(1, -1) });
    else bad.push(line);
  }
  return { items, bad };
}

/* Isian header per step, satu per baris: "Authorization: Bearer ${session.authToken}" */
export function parseHeaderLines(text) {
  const items = [], bad = [];
  for (const line of String(text || '').split('\n').map((l) => l.trim()).filter(Boolean)) {
    const at = line.indexOf(':');
    if (at > 0 && line.slice(at + 1).trim()) items.push([line.slice(0, at).trim(), line.slice(at + 1).trim()]);
    else bad.push(line);
  }
  return { items, bad };
}

// parameter.BASE_URL → url relatif (framework yang menambahkan BASE_URL);
// https://… → URL utuh; ekspresi lain (parameter.BASE_URL_SUB) → disisipkan.
function renderUrl(baseUrl, path) {
  const base = (baseUrl || '').trim() || 'parameter.BASE_URL';
  const rel = path || '/api/example';
  if (/^https?:\/\//.test(rel)) return textOrTemplate(rel); // server lain
  if (base === 'parameter.BASE_URL' && rel.startsWith('/')) return textOrTemplate(rel);
  const prefix = /^https?:\/\//.test(base) ? base.replace(/\/$/, '') : `\${${base}}`;
  return template(prefix + rel);
}

// Rapikan indentasi body multi-baris; template literal dibiarkan karena spasinya bagian dari isi.
const indentBody = (s) => (s.includes('`') ? s : s.replace(/\n/g, `\n${' '.repeat(20)}`));

function renderApi(item, baseUrl) {
  const lines = [
    `name: ${quote(item.name || 'api_step')},`,
    `url: ${renderUrl(baseUrl, item.path)},`,
    `method: '${item.method || 'GET'}',`,
  ];
  if (hasBody(item.method) && item.body.trim()) lines.push(`body: ${indentBody(item.body.trim())},`);
  if (item.headers.trim()) lines.push(`headers: ${item.headers.trim()},`);
  const status = (item.expectedStatus || '').match(/\d{3}/g) || [];
  if (status.length && status.join() !== '200') lines.push(`expectedStatus: ${status.length > 1 ? `[${status.join(', ')}]` : status[0]},`);
  const extract = parseExtract(item.extract).items;
  if (extract.length) {
    lines.push('extract: [', ...extract.map((e) => `    { ${Object.entries(e).map(([k, v]) => `${k}: ${quote(v)}`).join(', ')} },`), '],');
  }
  return `                api({\n${lines.map((l) => `                    ${l}`).join('\n')}\n                });`;
}

// Ada isian yang membaca kolom CSV (data.xxx)? Path adalah template literal, jadi
// hanya bagian ${…} yang dihitung: '/files/data.json' bukan pemakaian CSV.
const EXPR = /\$\{[^}]*\}/g;
const readsData = (parts) => /(?<![\w.$])data(\.|\[)/.test((parts || []).join('\n'));
export const usesCsvData = (steps) => steps.some((s) => readsData((s.autoHeaders || '').match(EXPR)) || s.apis.some((a) => {
  return readsData([...(a.path.match(EXPR) || []), a.headers, hasBody(a.method) ? a.body : '']);
}));

const thinkOf = (step) => { const n = parseFloat(step.think); return n >= 0 ? n : 1; };

export function buildScript({ channel, bpName, baseUrl, useCsv = false, steps }) {
  const bp = toIdent(bpName);
  const withHeaders = steps.map((s) => ({ ...s, auto: parseHeaderLines(s.autoHeaders).items }));
  const autoHeader = withHeaders.some((s) => s.auto.length) ? ', addAutoHeader' : '';
  const body = withHeaders.map((step) => `${step.auto.map(([k, v]) => `            addAutoHeader(${quote(k)}, ${textOrTemplate(v)});\n`).join('')}            transaction(${quote(step.transaction || bp)}, () => {
${step.apis.map((a) => renderApi(a, baseUrl)).join('\n\n') || '                // klik Add API untuk menambahkan request'}
            });
            sleep(${thinkOf(step)});`).join('\n\n') || '            // klik Add Step untuk menambahkan transaksi';

  return `// File: workspace/scripts/${channel || 'NamaProject'}/${bp}/${bp}.js
${useCsv ? `// Data: ${bp}_data.csv di folder yang sama (header + minimal 1 baris data)\n` : ''}import { sleep } from 'k6';
import {
    runScript, ${useCsv ? 'loadCSV, ' : ''}transaction, api${autoHeader},
} from '../../../../framework/index.js';
import { parameter } from '../parameter.config.js';
${useCsv ? `\nconst dataset = loadCSV(import.meta.resolve('./${bp}_data.csv'));\n` : ''}
export function ${bp}() {
    runScript({
        ${useCsv ? 'dataset, ' : ''}name: '${bp}', parameter, fn: (data, session) => {
${body}
        }
    });
}
`;
}

// Kolom CSV yang dibaca isian (data.nama / data['nama']), untuk contoh file CSV.
export function csvColumns(code) {
  const names = [...code.matchAll(/(?<![\w.$])data(?:\.([A-Za-z_$][\w$]*)|\[(['"])(.+?)\2\])/g)].map((m) => m[1] || m[3]);
  return [...new Set(names)];
}

const parses = (source) => {
  try { new Function(`"use strict";${source}`); return null; } // hanya di-parse, tidak dijalankan
  catch (e) { return e.message; }
};

/* Pesan bila script tidak bisa di-parse, sebisa mungkin menunjuk isian penyebabnya. */
export function syntaxError(code, steps) {
  const whole = parses(code.slice(code.indexOf('export function') + 'export '.length));
  if (!whole) return null;
  for (const [i, step] of steps.entries()) {
    const fields = [['Header', step.autoHeaders?.includes('${') && template(step.autoHeaders)]];
    step.apis.forEach((a, j) => fields.push(
      [`Path API ${j + 1}`, a.path.includes('${') && template(a.path)],
      [`Headers API ${j + 1}`, a.headers],
      [`Body API ${j + 1}`, hasBody(a.method) && a.body],
    ));
    for (const [label, source] of fields) {
      const problem = source && source.trim() && parses(`return [${source}\n];`);
      if (problem) return `Step ${i + 1}, ${label}: bukan JavaScript yang valid (${problem}).`;
    }
  }
  return `Script tidak valid: ${whole}. Periksa komentar atau kurung di isian Body dan Headers.`;
}
