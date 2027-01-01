import React from 'react';
import { getJson } from '../lib/api.js';
import { jumpTo } from '../lib/jump.js';
import { stripMd } from '../lib/markdown.js';
import { DOCS_NAV, modulesFor } from '../lib/nav.js';
import { isViewer, session } from '../lib/session.js';
import { cx } from '../lib/ui.js';
import { Modal } from './common.jsx';

const pages = ({ role }) => [...modulesFor(role), { id: 'docs/getting-started', label: 'Guide' }, ...(role === 'admin' ? [{ id: 'users', label: 'Users' }] : [])].map((m) => ({ group: 'Modules', label: m.label, hint: '', to: m.id }));

// Docs do not change while the dashboard is open → fetching them once is enough.
let docsPromise = null;
const loadDocs = () => (docsPromise ??= Promise.all(DOCS_NAV.flatMap((s) => s.items).map((d) =>
  getJson(`/api/docs/${d.path}`)
    .then((j) => ({ group: 'Guide', label: d.label, text: stripMd(j.content), hint: '', to: `docs/${d.path}` }))
    .catch(() => null))).then((docs) => docs.filter(Boolean)));

function search(items, query, PAGES) {
  const tokens = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return PAGES.map((it) => ({ it })); // without a query: quick navigation
  const out = [];
  for (const it of items) {
    const label = it.label.toLowerCase(), text = (it.text || '').toLowerCase();
    const inLabel = tokens.every((t) => label.includes(t));
    if (!inLabel && !tokens.every((t) => label.includes(t) || text.includes(t))) continue;
    let snippet = null;
    if (!inLabel) {
      const idx = text.indexOf(tokens.find((t) => text.includes(t)));
      const start = Math.max(0, idx - 40);
      snippet = `${start > 0 ? '…' : ''}${it.text.slice(start, idx + 70)}…`;
    }
    out.push({ it, snippet, score: inLabel ? 0 : 1 });
  }
  return out.sort((a, b) => a.score - b.score).slice(0, 24);
}

/* Search (Ctrl+K): modules, scenarios, scripts, script content, test results, and the guide.
   Mounted only when opened, so new scenarios/scripts are always indexed. */
export function SearchPalette({ onClose, go }) {
  const [query, setQuery] = React.useState('');
  const [PAGES] = React.useState(() => pages(session.get().user));
  const [items, setItems] = React.useState(PAGES);
  const [loading, setLoading] = React.useState(true);
  const [active, setActive] = React.useState(0);
  const [inside, setInside] = React.useState({ total: 0, items: [] });   // script lines containing that text
  const listRef = React.useRef(null);

  React.useEffect(() => {
    let alive = true;
    Promise.all([
      getJson('/api/scenarios').then((d) => d.scenarios.map((name) => ({ group: 'Scenarios', label: name, hint: 'run', to: `run/${name}` }))).catch(() => []),
      isViewer(session.get().user) ? [] : getJson('/api/scripts').then((d) => d.channels.flatMap((c) => [
        { group: 'Channel', label: c.channel, hint: 'BP and parameters', to: `script/${c.channel}` },
        ...c.bps.filter((b) => b.script).map((b) => ({ group: 'Scripts', label: b.bp, hint: c.channel, to: `script/${c.channel}/${b.bp}` })),
      ])).catch(() => []),
      getJson('/api/results').then((d) => d.results.map((r) => ({ group: 'Results', label: r.name.replace(/\.csv$/i, ''), hint: 'analysis', to: `analysis/${r.name.replace(/\.csv$/i, '')}` }))).catch(() => []),
      loadDocs(),
    ]).then((groups) => { if (alive) { setItems([...PAGES, ...groups.flat()]); setLoading(false); } });
    return () => { alive = false; };
  }, []);

  React.useEffect(() => {
    const q = query.trim();
    if (q.length < 2 || isViewer(session.get().user)) { setInside({ total: 0, items: [] }); return undefined; }
    let alive = true;
    const t = setTimeout(() => getJson(`/api/scripts/search?${new URLSearchParams({ q })}`).then((d) => {
      if (!alive) return;
      setInside({ total: d.total, items: d.hits.map((h) => ({ it: { group: 'Content', label: h.text, code: true, hint: `${h.channel}/${h.bp ? `${h.bp}.js` : 'parameter.config.js'}:${h.line}`, to: `script/${h.channel}${h.bp ? `/${h.bp}` : ''}`, line: h.line } })) });
    }).catch(() => { if (alive) setInside({ total: 0, items: [] }); }), 180);
    return () => { alive = false; clearTimeout(t); };
  }, [query]);

  const named = React.useMemo(() => search(items, query, PAGES), [items, query]); // eslint-disable-line react-hooks/exhaustive-deps
  const results = React.useMemo(() => [...named.filter((r) => !r.score), ...inside.items, ...named.filter((r) => r.score)], [named, inside]);
  React.useEffect(() => { setActive(0); }, [query]);
  React.useEffect(() => { listRef.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' }); }, [active]);

  const open = ({ it }) => { onClose(); if (it.line) jumpTo(it.to.slice('script/'.length), it.line); go(it.to); };
  const onKeyDown = (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setActive((a) => Math.min(a + 1, results.length - 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => Math.max(a - 1, 0)); }
    else if (e.key === 'Enter' && results[active]) open(results[active]);
  };

  return (
    <Modal onClose={onClose} label="Find" className="w-[min(92vw,720px)] mt-[12vh] mb-auto overflow-hidden">
      <input autoFocus role="combobox" aria-expanded="true" aria-controls="search-results" aria-activedescendant={`search-${active}`}
        className="w-full bg-transparent border-0 border-b border-border text-head text-[15px] py-3 px-4 focus:outline-none placeholder:text-muted"
        placeholder="Search names, script content, test results, or the guide"
        value={query} onChange={(e) => setQuery(e.target.value)} onKeyDown={onKeyDown} />
      <div ref={listRef} id="search-results" role="listbox" aria-label="Search results" className="max-h-[50vh] overflow-auto scroll-thin py-1.5">
        {results.length === 0 && (
          <div className="py-3 px-4 text-muted">{loading ? 'Loading index…' : `No results for “${query}”.`}</div>
        )}
        {results.map((r, i) => (
          <div key={`${r.it.to}:${r.it.line || ''}`} id={`search-${i}`} role="option" aria-selected={i === active}
            className={cx('flex flex-col gap-0.5 py-1.5 px-4 cursor-pointer', i === active && 'bg-accent-soft')}
            onMouseMove={() => setActive(i)} onClick={() => open(r)}>
            <div className="flex items-center gap-2">
              <span className="text-[12.5px] text-muted shrink-0 w-[66px]">{results[i - 1]?.it.group === r.it.group ? <span className="sr-only">{r.it.group}</span> : r.it.group}</span>
              <span className={cx('text-head truncate', r.it.code && 'font-mono text-[12.5px]')}>{r.it.label}</span>
              <span className="text-[12.5px] text-muted ml-auto shrink-0">{r.it.hint}</span>
            </div>
            {r.snippet && <div className="text-[12.5px] text-muted pl-[74px] truncate">{r.snippet}</div>}
          </div>
        ))}
      </div>
      <div className="flex gap-3 py-2 px-4 border-t border-border text-[12.5px] text-muted">
        <span>↑↓ select</span><span>Enter open</span><span>Esc close</span>{inside.total > inside.items.length && <span className="ml-auto">{inside.items.length} of {inside.total} script lines shown. Type more to narrow the search.</span>}
      </div>
    </Modal>
  );
}
