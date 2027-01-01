// Deletes test result CSVs: one that was chosen, or everything beyond the last N runs of each
// scenario and mode (off until someone turns it on). The figures of a result stay in its
// summary, so a CSV without one is read first.
import path from 'path';
import { beyondKeep, validKeep } from '../shared/retention.js';
import { listKept, listResults, readSummary, removeResult } from './runSummary.js';

const WRITING_MS = 30_000;
const fail = (message, status = 400) => Object.assign(new Error(message), { status });

/* summarize(file): reads the CSV and stores its summary; throws when it cannot be read.
   running(): name of the CSV k6 is writing. busy(): is k6 in use? */
export function createResultStorage({ dir, settings, summarize, running, busy, clock = Date.now }) {
  let cleaning = null;
  const stillWritten = (r) => r.name === running() || (!r.summary && clock() - r.mtime < WRITING_MS);   // the second: a run started from the terminal

  /* Makes sure the figures are stored. A file that is not a k6 result has none to lose. */
  async function keepFigures(r) {
    if (r.summary) return;
    if (busy()) throw fail('The figures of this result have to be read from its CSV first, and that would disturb the running test. Try again when it has finished.', 409);
    try { await summarize(r.path); } catch (err) { if (err.status !== 400) throw err; }
  }
  async function cleanup() {
    const { keep } = settings.get('results'), done = { deleted: 0, bytes: 0, failed: 0 };
    for (const r of beyondKeep(listResults(dir).map((x) => ({ ...x, running: stillWritten(x) })), keep)) {
      try { await keepFigures(r); removeResult(dir, r.name); done.deleted++; done.bytes += r.sizeMB * 1048576; }
      catch (err) { done.failed++; console.error(`[k6] ${r.name} was not deleted: ${err.message}`); }   // tried again after the next run
    }
    if (done.deleted) console.log(`[k6] ${done.deleted} result CSVs beyond the last ${keep} runs were deleted`);
    return done;
  }

  return {
    get keep() { return settings.get('results').keep ?? null; },
    /* keep: number of runs, or null = everything. */
    async setKeep(keep) {
      if (keep !== null && !validKeep(keep)) throw fail('Enter a whole number between 1 and 1000.');
      settings.set('results', { keep });
      return this.cleanup();
    },
    /* One at a time: a second call waits for the first, then looks again. */
    cleanup() { return (cleaning = (cleaning || Promise.resolve()).then(cleanup, cleanup)); },
    /* A result with its summary, or null. */
    find(name) {
      const r = listResults(dir).find((x) => x.name === name);
      return r ? { ...r, kept: false } : (listKept(dir).map((x) => ({ ...x, kept: true })).find((x) => x.name === name) || null);
    },
    /* figures: false = its summary goes too, so it also leaves Trends. */
    async remove(r, { figures = true } = {}) {
      if (!r.kept) {
        if (stillWritten(r)) throw fail('This result is still being written.', 409);
        if (figures) await keepFigures(r);
      } else if (figures) return;
      removeResult(dir, r.name, { keep: figures });
    },
    /* Everything stored about one result, also when its CSV is gone. */
    summary: (name) => (path.basename(name) === name ? readSummary(dir, name) : null),
  };
}
