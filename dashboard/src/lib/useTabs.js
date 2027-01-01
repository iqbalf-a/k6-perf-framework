import React from 'react';
import { getJson } from './api.js';
import { system } from './runs.js';
import { useStore } from './store.js';
import { uid } from './ui.js';

/* Tab file di satu modul. Alamat = /<module>/<path>; membuka alamat = membuka tabnya.
   Tab: { id, path, dirty?, … }. fallback: path yang dibuka bila alamatnya kosong. */
export function useTabs({ module, path, active, go, fallback, labelOf = (t) => t.path }) {
  const [tabs, setTabs] = React.useState([]);
  const current = tabs.find((t) => t.path === path);
  const next = tabs.at(-1)?.path || fallback;
  React.useEffect(() => {
    if (path) setTabs((ts) => (ts.some((t) => t.path === path) ? ts : [...ts, { id: uid(), path }]));
    else if (active && next) go(`${module}/${next}`, true);
  }, [path, active, next]); // eslint-disable-line react-hooks/exhaustive-deps

  const patch = (id, change) => setTabs((ts) => ts.map((t) => (t.id === id ? { ...t, ...change } : t)));
  const open = (tab) => { setTabs((ts) => [...ts.filter((t) => t.path !== tab.path), { id: uid(), ...tab }]); go(`${module}/${tab.path}`); };
  const rename = (tab, to) => { patch(tab.id, { path: to }); go(`${module}/${to}`, true); };
  const close = (id) => {
    const i = tabs.findIndex((t) => t.id === id), t = tabs[i];
    if (t.dirty && !window.confirm(`${labelOf(t)} belum disimpan. Tutup dan buang perubahannya?`)) return;
    const rest = tabs.filter((x) => x.id !== id);
    setTabs(rest);
    if (t === current) go(rest.length ? `${module}/${rest[Math.min(i, rest.length - 1)].path}` : module, true);
  };
  // File yang sudah dihapus: tabnya ditutup tanpa bertanya.
  const drop = (gone) => {
    const rest = tabs.filter((t) => !gone(t));
    setTabs(rest);
    if (current && gone(current)) go(rest.length ? `${module}/${rest.at(-1).path}` : module, true);
  };
  // describe(tab) → { icon, live?, title? }
  const bar = (describe) => ({
    active: current?.id, onClose: close, onSelect: (id) => go(`${module}/${tabs.find((t) => t.id === id).path}`),
    items: tabs.map((t) => ({ id: t.id, label: labelOf(t), dirty: t.dirty, ...describe(t) })),
  });
  return { tabs, current, patch, open, rename, drop, bar };
}

/* Ambil ulang tiap modul dilihat atau jendela difokuskan: file bisa berubah di luar. */
export function useList(url, pick, active) {
  const [list, setList] = React.useState(null);
  const [error, setError] = React.useState('');
  const rev = useStore(system, (s) => s.rev);   // orang lain menyimpan sesuatu
  const reload = React.useCallback(() => getJson(url).then((d) => { setList(pick(d)); setError(''); }).catch((e) => setError(e.message)), [url]); // eslint-disable-line react-hooks/exhaustive-deps
  React.useEffect(() => {
    if (!active) return undefined;
    reload();
    window.addEventListener('focus', reload);
    return () => window.removeEventListener('focus', reload);
  }, [active, reload, rev]);
  return { list, error, reload };
}
const pickScenarios = (d) => d.scenarios, pickResults = (d) => d.results;
export const useScenarios = (active) => useList('/api/scenarios/detail', pickScenarios, active);
export const useResults = (active) => useList('/api/results', pickResults, active);
