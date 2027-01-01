/* Checks before a run: do the files used by the scenario exist, can they be read, and is there
   enough data. Only reads files; k6 is not started. */
import fs from 'fs';
import path from 'path';
import { parseTable } from '../shared/csv.js';
import { moduleError } from '../src/lib/scriptTemplate.js';
import { fileSources, transactionNames, usesBaseUrl } from '../src/lib/scriptTree.js';
import { csvUses } from '../src/lib/params.js';
import { baseUrlOf, read } from './scriptFiles.js';

// The template's default address ('https://10.x.x.x') counts as not set.
const filled = (url) => Boolean(url) && !/\bx\.x\b/i.test(url);

/* bps = result of parseScenarioSource. → one row per BP */
export function checkBps(scriptsDir, bps) {
  return bps.map((bp) => {
    const m = /^\.\.\/scripts\/([^/]+)\/([^/]+)\/([^/]+\.js)$/.exec(bp.importPath || '');
    const out = { name: bp.name, channel: m?.[1] ?? null, bp: m?.[2] ?? null, problem: null, csvs: [], address: 'none', transactions: [] };
    if (!m || m.slice(1).some((p) => p.startsWith('.'))) return { ...out, problem: 'unrecognized script location' };
    const dir = path.join(scriptsDir, m[1], m[2]);
    const code = read(path.join(dir, m[3]));
    if (code === null) return { ...out, problem: `${m[3]} not found` };
    const syntax = moduleError(code);
    if (syntax) out.problem = `${m[3]} is invalid: ${syntax}`;
    else if (!new RegExp(`export\\s+function\\s+${bp.fn}\\b`).test(code)) out.problem = `function ${bp.fn} does not exist in ${m[3]}`;

    const lost = fileSources(code).find(({ file }) => !fs.existsSync(path.join(dir, file)));
    if (!out.problem && lost) out.problem = `file ${lost.file} not found`;

    out.transactions = transactionNames(code);
    out.csvs = csvUses(code).map(({ columns, ...use }) => {
      const text = read(path.join(dir, use.file));
      const table = text === null ? null : parseTable(text);
      return { ...use, found: table !== null, rows: table?.rows.length ?? 0, missing: table ? columns.filter((c) => !table.columns.includes(c)) : [] };
    });
    if (usesBaseUrl(code)) {
      out.address = filled(baseUrlOf(read(path.join(scriptsDir, m[1], 'parameter.config.js')))) ? 'ok' : 'empty';
    }
    return out;
  });
}

export const hasK6 = (bin) => fs.existsSync(bin);
