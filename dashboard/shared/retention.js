// Which result CSVs are deleted when only the last `keep` runs of each scenario and mode are
// kept. Used by the server and by the preview in the UI, so both name the same files.
export const KEEP_MAX = 1000;
export const validKeep = (n) => Number.isInteger(n) && n >= 1 && n <= KEEP_MAX;

/* results: rows of /api/results in any order. Files whose name is not that of a run
   (<scenario>_<mode>_<time>.csv) are never included. */
export function beyondKeep(results, keep) {
  if (!validKeep(keep)) return [];
  const seen = new Map();
  return [...results].sort((a, b) => b.mtime - a.mtime).filter((r) => {
    if (!r.scenario || r.running) return false;
    const id = `${r.scenario}/${r.mode}`, n = (seen.get(id) || 0) + 1;
    seen.set(id, n);
    return n > keep;
  });
}
