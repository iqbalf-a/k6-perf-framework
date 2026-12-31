// Siapa yang sedang membuka dashboard, dan di layar mana. Tiap tab melapor lewat
// GET /api/run/status; tab di latar belakang melapor sekitar semenit sekali.
const GONE_MS = 100_000;

export function createPresence(now = Date.now) {
  const tabs = new Map();   // id tab → { user, at, seen }
  return {
    seen(tab, user, at) {
      if (!tab || !user) return;
      if (tabs.size > 1000) tabs.clear();
      tabs.set(String(tab).slice(0, 60), { user, at: at ? String(at).slice(0, 200) : null, seen: now() });
    },
    leave(userId) { for (const [tab, t] of tabs) if (t.user.id === userId) tabs.delete(tab); },
    /* → [{ id, name, role, at: [layar yang sedang dilihat] }] */
    list() {
      const out = new Map();
      for (const [tab, { user, at, seen }] of tabs) {
        if (now() - seen > GONE_MS) { tabs.delete(tab); continue; }
        const entry = out.get(user.id) || out.set(user.id, { id: user.id, name: user.name, role: user.role, at: [] }).get(user.id);
        if (at && !entry.at.includes(at)) entry.at.push(at);
      }
      return [...out.values()].sort((a, b) => a.name.localeCompare(b.name));
    },
  };
}
