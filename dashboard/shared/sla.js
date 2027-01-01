// ─────────────────────────────────────────────────────────────────────────────
// Judges test results against the SLA of a scenario. Used by the server when a test finishes
// and by the UI (Run and Analysis modules), so the verdict is always the same.
// The limits themselves are defined in framework/core/loadModel.js (SLA_KEYS).
// ─────────────────────────────────────────────────────────────────────────────
import { SLA_KEYS } from '../../framework/core/loadModel.js';

export const SLA_LABEL = { avg: 'Average', p90: 'p90', p95: 'p95', p99: 'p99', failed: 'Failed' };
export const hasSla = (sla) => Object.keys(sla || {}).length > 0;

/* tx = [{ name, n, fail, avg, p90, p95, p99 }]
   → null without an SLA, otherwise
     { passed: true | false | null (nothing failed, but some limits have no data),
       met, total: transactions, rows: [{ transaction, key, limit, value, ok: true | false | null }] } */
export function judgeSla(sla, tx) {
  if (!hasSla(sla)) return null;
  const byName = new Map(tx.map((t) => [t.name, t]));
  const rows = Object.entries(sla).flatMap(([transaction, limits]) => {
    const t = byName.get(transaction);
    return SLA_KEYS.filter((key) => limits[key] != null).map((key) => {
      const value = !t?.n ? null : key === 'failed' ? (t.fail / t.n) * 100 : t[key] ?? null;
      return { transaction, key, limit: limits[key], value, ok: value === null ? null : value <= limits[key] };
    });
  });
  const verdicts = Object.keys(sla).map((name) => verdictOf(rows, name));
  return { passed: verdicts.includes(false) ? false : verdicts.includes(null) ? null : true, met: verdicts.filter((v) => v === true).length, total: verdicts.length, rows };
}

/* One transaction: false when any limit is crossed, undefined when it has no limits. */
export function verdictOf(rows, transaction) {
  const own = rows.filter((r) => r.transaction === transaction).map((r) => r.ok);
  return own.length === 0 ? undefined : own.includes(false) ? false : own.includes(null) ? null : true;
}
