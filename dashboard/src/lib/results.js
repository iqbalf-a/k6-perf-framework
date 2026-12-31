import { postJson } from './api.js';

export const openPath = (filePath) => postJson('/api/parse-path', { filePath }).then((r) => ({ ...r, source: filePath }));

/* Hitung ulang `result` untuk rentang offset (ms) dari awal test. */
export async function analyzeRange(result, { start, end }) {
  const origin = result.timeRange.start;
  const range = { from: origin + (start ?? 0), ...(end != null && { to: origin + end }) };
  try { return await postJson('/api/analyze', { id: result.id, ...range }); }
  catch (err) {
    // Server sudah melepas datanya dari memori (lama tidak dipakai) → baca ulang.
    if (err.status !== 410 || !result.source) throw err;
    return postJson('/api/analyze', { id: (await openPath(result.source)).id, ...range });
  }
}
export const lengthOf = (r) => r.timeRange.end - r.timeRange.start;
