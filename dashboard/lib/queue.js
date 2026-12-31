// Antrean test. Server hanya menjalankan satu k6 pada satu waktu; yang lain menunggu di
// sini dan dimulai berurutan. Hanya di memori: setelah server dimulai ulang tidak ada
// beban yang tiba-tiba berjalan sendiri.
import { randomUUID } from 'crypto';

export const GAP_MS = 10_000;   // jeda antar test: sasaran sempat tenang, dan masih sempat dibatalkan
const MAX = 20;

/* start(job): jalankan sekarang, atau lempar Error bila tidak bisa. busy(): k6 sedang dipakai? */
export function createQueue({ start, busy, gap = GAP_MS }) {
  let jobs = [], timer = null, nextAt = null;
  const waiting = () => jobs.filter((j) => !j.error);

  function arm(delay) {
    clearTimeout(timer);
    timer = null; nextAt = null;
    if (!waiting().length) return;
    nextAt = Date.now() + delay;
    timer = setTimeout(advance, delay);
  }
  function advance() {
    timer = null;
    if (busy()) return;   // uji 1 iterasi menyela di masa jeda: dilanjutkan oleh finished()
    nextAt = null;
    for (const job of waiting()) {
      try { start(job); } catch (err) { job.error = err.message; continue; }   // tetap terlihat, yang berikutnya jalan
      jobs = jobs.filter((j) => j !== job);
      return;
    }
  }

  return {
    get pending() { return waiting().length > 0; },
    list: () => jobs.map(({ id, scenario, mode, by, vus, minutes, error }) => ({ id, scenario, mode, by, vus, minutes, error })),
    nextIn: () => (nextAt && !busy() ? Math.max(0, nextAt - Date.now()) : null),
    add(job) {
      if (jobs.length >= MAX) throw Object.assign(new Error(`Antrean penuh (${MAX} test).`), { status: 409 });
      const entry = { ...job, id: randomUUID() };
      jobs.push(entry);
      return entry.id;
    },
    find: (id) => jobs.find((j) => j.id === id),
    remove(match) { jobs = jobs.filter((j) => !match(j)); if (!waiting().length) arm(0); },
    /* k6 baru selesai. Setelah test ada jeda; setelah uji 1 iterasi tidak perlu. */
    finished(kind) { arm(kind === 'run' ? gap : Math.max(0, (nextAt || 0) - Date.now())); },
  };
}
