/* Isi file script BP dari form Script Generator. Fungsi murni. */
export const hasBody = (method) => ['POST', 'PUT', 'PATCH', 'DELETE'].includes(method);

// Nama BP dipakai sebagai nama function & folder → harus identifier JS valid.
export const toIdent = (s, fallback = 'BP001_NamaBP') => {
  const id = String(s || '').trim().replace(/[^a-zA-Z0-9_]+/g, '_');
  if (!id || /^_+$/.test(id)) return fallback;
  return /^\d/.test(id) ? `BP${id}` : id;
};
const quote = (s) => `'${String(s).replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;

function renderApi(item, baseUrl) {
  // Base URL: ekspresi (parameter.BASE_URL) disisipkan sebagai ${…}; URL literal apa adanya.
  const base = (baseUrl || '').trim() || 'parameter.BASE_URL';
  const prefix = /^https?:\/\//.test(base) ? base.replace(/\/$/, '') : `\${${base}}`;
  const path = (item.path || '/api/example').replace(/`/g, '\\`');
  const lines = [
    `name: ${quote(item.name || 'api_step')},`,
    `url: \`${prefix}${path}\`,`,
    `method: '${item.method || 'GET'}',`,
  ];
  if (hasBody(item.method) && item.body.trim()) lines.push(`body: ${item.body.trim()},`);
  if (item.headers.trim()) lines.push(`headers: ${item.headers.trim()},`);
  lines.push('transaction: tx,');
  return `                api({\n${lines.map((l) => `                    ${l}`).join('\n')}\n                });`;
}

export function buildScript({ channel, bpName, baseUrl, steps }) {
  const bp = toIdent(bpName);
  const body = steps.map((step) => `            tx = ${quote(step.transaction || bp)};
            transaction(tx, () => {
${step.apis.map((a) => renderApi(a, baseUrl)).join('\n\n') || '                // klik Add API untuk menambahkan request'}
            });
            sleep(1);`).join('\n\n') || '            // klik Add Step untuk menambahkan transaksi';

  return `// File: workspace/scripts/${channel || 'NamaProject'}/${bp}/${bp}.js
// Data: ${bp}_data.csv di folder yang sama (header + minimal 1 baris data)
import { sleep } from 'k6';
import {
    runScript, loadCSV, transaction, api,
} from '../../../../framework/index.js';
import { parameter } from '../parameter.config.js';

const dataset = loadCSV(import.meta.resolve('./${bp}_data.csv'));

export function ${bp}() {
    runScript({
        dataset, name: '${bp}', parameter, fn: (data, session) => {
            let tx = '';

${body}
        }
    });
}
`;
}
