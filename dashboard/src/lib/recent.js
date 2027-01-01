/* Scripts last opened in this browser, newest first: ['channel/bp', …]. */
const KEY = 'recent-scripts', MAX = 6;
export function recentScripts() { try { const v = JSON.parse(localStorage.getItem(KEY)); return Array.isArray(v) ? v.filter((p) => typeof p === 'string') : []; } catch { return []; } }
export function rememberScript(path) { try { localStorage.setItem(KEY, JSON.stringify([path, ...recentScripts().filter((p) => p !== path)].slice(0, MAX))); } catch { /* browser storage is disabled */ } }
