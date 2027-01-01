// Small summary of each test result, stored next to its CSV (results/<name>.json).
// With it, the result list and "vs the last run" do not have to read the CSV.
import fs from 'fs';
import path from 'path';
import { targetReached } from '../shared/scenario.js';
import { hasSla, judgeSla } from '../shared/sla.js';

const NAME = /^(.+)_(testhit|loadtest|stress|spike)_[\d-]+\.csv$/i;
const fileOf = (dir, csv) => path.join(dir, `${csv.replace(/\.csv$/i, '')}.json`);
const pct = (part, total) => (total ? Math.round((part / total) * 10000) / 100 : 0);

export function describeCsv(csv) {
  const m = NAME.exec(csv);
  return { scenario: m?.[1] ?? null, mode: m?.[2] ?? null };
}

/* The limits are kept with the result: changing the scenario later does not change old verdicts. */
const withSla = (sla, tx) => (hasSla(sla) ? { sla, slaPassed: judgeSla(sla, tx).passed } : {});

/* Result of a run that just finished (see onFinal in k6Process.js). */
export function fromRun({ points, tx, code, stopped, by, sla, plan }) {
  const last = points.at(-1), target = targetReached(plan, last);
  return {
    seconds: Math.round(last.t), vus: points.reduce((m, p) => Math.max(m, p.vus || 0), 0),
    reqs: last.reqs, errors: last.errors, errorPct: pct(last.errors, last.reqs), avg: last.avg, p95: last.p95,
    code, stopped, ...(by && { by }), ...(target && { target }), ...withSla(sla, tx), tx: tx.filter((t) => t.name && t.n > 0),
  };
}

/* CSV analysis result (a run from CMD, or an old CSV without a summary). */
export function fromAnalysis({ statCards: sc, timeRange, txTable }, sla) {
  const tx = txTable.map((t) => ({ name: t.transaction, n: t.sample, fail: t.error, avg: t.avg, p90: t.p90, p95: t.p95, p99: t.p99 }));
  return {
    seconds: Math.round((timeRange.end - timeRange.start) / 1000) + 1, vus: sc.vusMax,
    reqs: sc.totalReqs, errors: sc.errorReqs, errorPct: sc.errorPct, avg: sc.avgDuration, p95: sc.p95Duration,
    ...withSla(sla, tx), tx,
  };
}

export const slaMode = (mode) => mode !== 'testhit';   // same as slaThresholds() in the framework

export const writeSummary = (dir, csv, summary) => fs.writeFileSync(fileOf(dir, csv), JSON.stringify(summary));
export function readSummary(dir, csv) {
  try { return JSON.parse(fs.readFileSync(fileOf(dir, csv), 'utf8')); } catch { return null; }
}

/* CSVs in results/, newest first. */
export function listResults(dir) {
  let files;
  try { files = fs.readdirSync(dir).filter((f) => f.toLowerCase().endsWith('.csv')); } catch { return []; }
  return files.map((name) => {
    const full = path.join(dir, name), st = fs.statSync(full);
    const { tx, ...summary } = readSummary(dir, name) || {}; // eslint-disable-line no-unused-vars
    return { name, path: full, sizeMB: +(st.size / 1048576).toFixed(2), mtime: st.mtimeMs, ...describeCsv(name), summary: 'reqs' in summary ? summary : null };
  }).sort((a, b) => b.mtime - a.mtime);
}

/* The last `max` results of one scenario & mode, oldest first. summary null = its CSV has not been read yet. */
export function trendOf(dir, { scenario, mode }, max = 100) {
  return listResults(dir).filter((r) => r.scenario === scenario && r.mode === mode).slice(0, max).reverse()
    .map((r) => { const summary = readSummary(dir, r.name); return { name: r.name, path: r.path, at: r.mtime, summary: summary && 'reqs' in summary ? summary : null }; });
}

/* Figures per transaction from the last run with the same scenario & mode, or null. */
export function previousRun(dir, scenario, mode) {
  for (const r of listResults(dir)) {
    if (r.scenario !== scenario || r.mode !== mode) continue;
    const tx = readSummary(dir, r.name)?.tx;
    if (tx?.length) return { name: r.name, at: r.mtime, tx: Object.fromEntries(tx.map((t) => [t.name, { p95: t.p95, avg: t.avg, n: t.n }])) };
  }
  return null;
}
