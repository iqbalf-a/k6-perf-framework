// Per-VU batch queue: safe because k6 is single-threaded per VU.
// api() reads this when called: when active, enqueue instead of execute
export const batchState = { active: false, queue: [] };
