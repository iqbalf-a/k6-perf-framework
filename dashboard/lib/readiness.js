/* Cek sebelum run: apakah file yang dipakai scenario ada, terbaca, dan datanya cukup.
   Hanya membaca file; k6 tidak dijalankan. */
import fs from 'fs';
import path from 'path';
import { parseTable } from '../shared/csv.js';
import { moduleError } from '../src/lib/scriptTemplate.js';
import { csvFiles, dataColumns, transactionNames, usesBaseUrl } from '../src/lib/scriptTree.js';
import { ruleOf } from '../src/lib/dataRule.js';
import { baseUrlOf, read } from './scriptFiles.js';

// Alamat bawaan template ('https://10.x.x.x') sama dengan belum diisi.
const filled = (url) => Boolean(url) && !/\bx\.x\b/i.test(url);

/* bps = hasil parseScenarioSource. → satu baris per BP */
export function checkBps(scriptsDir, bps) {
  return bps.map((bp) => {
    const m = /^\.\.\/scripts\/([^/]+)\/([^/]+)\/([^/]+\.js)$/.exec(bp.importPath || '');
    const out = { name: bp.name, channel: m?.[1] ?? null, bp: m?.[2] ?? null, problem: null, csv: null, missing: [], address: 'none', transactions: [] };
    if (!m || m.slice(1).some((p) => p.startsWith('.'))) return { ...out, problem: 'letak script tidak dikenali' };
    const dir = path.join(scriptsDir, m[1], m[2]);
    const code = read(path.join(dir, m[3]));
    if (code === null) return { ...out, problem: `${m[3]} tidak ditemukan` };
    const syntax = moduleError(code);
    if (syntax) out.problem = `${m[3]} tidak valid: ${syntax}`;
    else if (!new RegExp(`export\\s+function\\s+${bp.fn}\\b`).test(code)) out.problem = `function ${bp.fn} tidak ada di ${m[3]}`;

    out.transactions = transactionNames(code);
    const [file] = csvFiles(code);
    if (file) {
      const text = read(path.join(dir, file));
      const table = text === null ? null : parseTable(text);
      out.csv = { file, found: table !== null, rows: table?.rows.length ?? 0, ...ruleOf(code) };
      if (table) out.missing = dataColumns(code).filter((c) => !table.columns.includes(c));
    }
    if (usesBaseUrl(code)) {
      out.address = filled(baseUrlOf(read(path.join(scriptsDir, m[1], 'parameter.config.js')))) ? 'ok' : 'empty';
    }
    return out;
  });
}

export const hasK6 = (bin) => fs.existsSync(bin);
