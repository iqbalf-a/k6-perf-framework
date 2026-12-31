/* Isi file script BP dari form Script Generator. Fungsi murni. */
export const hasBody = (method) => ['POST', 'PUT', 'PATCH', 'DELETE'].includes(method);

// Nama BP dipakai sebagai nama function & folder → harus identifier JS valid.
export const toIdent = (s, fallback = 'BP001_NamaBP') => {
  const id = String(s || '').trim().replace(/[^a-zA-Z0-9_]+/g, '_');
  if (!id || /^_+$/.test(id)) return fallback;
  return /^\d/.test(id) ? `BP${id}` : id;
};
const quote = (s) => `'${String(s).replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;

// parameter.BASE_URL → url relatif (framework yang menambahkan BASE_URL);
// https://… → URL utuh; ekspresi lain (parameter.BASE_URL_SUB) → disisipkan.
function renderUrl(baseUrl, path) {
  const base = (baseUrl || '').trim() || 'parameter.BASE_URL';
  const rel = path || '/api/example';
  if (base === 'parameter.BASE_URL' && rel.startsWith('/')) return rel.includes('${') ? `\`${rel.replace(/`/g, '\\`')}\`` : quote(rel);
  const prefix = /^https?:\/\//.test(base) ? base.replace(/\/$/, '') : `\${${base}}`;
  return `\`${prefix}${rel.replace(/`/g, '\\`')}\``;
}

function renderApi(item, baseUrl) {
  const lines = [
    `name: ${quote(item.name || 'api_step')},`,
    `url: ${renderUrl(baseUrl, item.path)},`,
    `method: '${item.method || 'GET'}',`,
  ];
  if (hasBody(item.method) && item.body.trim()) lines.push(`body: ${item.body.trim()},`);
  if (item.headers.trim()) lines.push(`headers: ${item.headers.trim()},`);
  return `                api({\n${lines.map((l) => `                    ${l}`).join('\n')}\n                });`;
}

// Ada isian yang membaca kolom CSV (data.xxx)? Path adalah template literal, jadi
// hanya bagian ${…} yang dihitung: '/files/data.json' bukan pemakaian CSV.
export const usesCsvData = (steps) => steps.some((s) => s.apis.some((a) => {
  const inPath = (a.path.match(/\$\{[^}]*\}/g) || []).join(' ');
  return /(?<![\w.$])data(\.|\[)/.test([inPath, a.headers, hasBody(a.method) ? a.body : ''].join('\n'));
}));

export function buildScript({ channel, bpName, baseUrl, useCsv = false, steps }) {
  const bp = toIdent(bpName);
  const body = steps.map((step) => `            transaction(${quote(step.transaction || bp)}, () => {
${step.apis.map((a) => renderApi(a, baseUrl)).join('\n\n') || '                // klik Add API untuk menambahkan request'}
            });
            sleep(1);`).join('\n\n') || '            // klik Add Step untuk menambahkan transaksi';

  return `// File: workspace/scripts/${channel || 'NamaProject'}/${bp}/${bp}.js
${useCsv ? `// Data: ${bp}_data.csv di folder yang sama (header + minimal 1 baris data)\n` : ''}import { sleep } from 'k6';
import {
    runScript, ${useCsv ? 'loadCSV, ' : ''}transaction, api,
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
