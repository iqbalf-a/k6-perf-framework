import { postJson } from './api.js';

export const openPath = (filePath) => postJson('/api/parse-path', { filePath }).then((r) => ({ ...r, source: filePath }));

/* Recompute `result` for an offset range (ms) from the test start. */
export async function analyzeRange(result, { start, end }) {
  const origin = result.timeRange.start;
  const range = { from: origin + (start ?? 0), ...(end != null && { to: origin + end }) };
  try { return await postJson('/api/analyze', { id: result.id, ...range }); }
  catch (err) {
    // The server has released the data from memory (unused for a while) → read it again.
    if (err.status !== 410 || !result.source) throw err;
    return postJson('/api/analyze', { id: (await openPath(result.source)).id, ...range });
  }
}
export const lengthOf = (r) => r.timeRange.end - r.timeRange.start;
