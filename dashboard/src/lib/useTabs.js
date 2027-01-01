import React from 'react';
import { getJson } from './api.js';
import { system } from './runs.js';
import { useStore } from './store.js';
import { uid } from './ui.js';

/* File tabs in one module. Address = /<module>/<path>; opening an address = opening its tab.
   Tab: { id, path, dirty?, … }. fallback: path to open when the address is empty. */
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
    if (t.dirty && !window.confirm(`${labelOf(t)} has unsaved changes. Close it and discard them?`)) return;
    const rest = tabs.filter((x) => x.id !== id);
    setTabs(rest);
    if (t === current) go(rest.length ? `${module}/${rest[Math.min(i, rest.length - 1)].path}` : module, true);
  };
  // Deleted files: their tabs are closed without asking.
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

/* Reload whenever the module is viewed or the window is focused: files can change outside. */
export function useList(url, pick, active) {
  const [data, setData] = React.useState(null);
  const [error, setError] = React.useState('');
  const rev = useStore(system, (s) => s.rev);   // someone else saved something
  const reload = React.useCallback(() => getJson(url).then((d) => { setData(d); setError(''); }).catch((e) => setError(e.message)), [url]); // eslint-disable-line react-hooks/exhaustive-deps
  React.useEffect(() => {
    if (!active) return undefined;
    reload();
    window.addEventListener('focus', reload);
    return () => window.removeEventListener('focus', reload);
  }, [active, reload, rev]);
  const list = React.useMemo(() => data && pick(data), [data]); // eslint-disable-line react-hooks/exhaustive-deps
  return { list, data, error, reload };
}
const pickScenarios = (d) => d.scenarios, pickResults = (d) => d.results;
export const useScenarios = (active) => useList('/api/scenarios/detail', pickScenarios, active);
export const useResults = (active) => useList('/api/results', pickResults, active);
