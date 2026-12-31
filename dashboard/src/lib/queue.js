const GAP_MINUTES = 10 / 60;   // sama dengan GAP_MS di lib/queue.js

/* Perkiraan berapa menit lagi tiap test di antrean mulai. left: sisa test yang berjalan
   (menit), null = tidak diketahui. Test tanpa lama yang pasti (testhit) membuat yang di
   belakangnya tidak bisa diperkirakan. → { [id]: menit | null } */
export function waitTimes(queue, left) {
  let at = left;
  const out = {};
  for (const job of queue) {
    if (job.error) continue;
    out[job.id] = at;
    at = at === null || !job.minutes ? null : at + job.minutes + GAP_MINUTES;
  }
  return out;
}
