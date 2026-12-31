import React from 'react';
import { getJson } from '../lib/api.js';
import { stripMd } from '../lib/markdown.js';
import { AREAS, DOCS_NAV } from '../lib/nav.js';
import { cx } from '../lib/ui.js';
import { Modal } from './common.jsx';

const PAGES = AREAS.flatMap((a) => (a.items || [{ id: a.id, label: a.label }]).map((it) => ({ group: 'Halaman', label: it.label, hint: a.label, to: it.id })));

// Docs tidak berubah selama dashboard terbuka → cukup diambil sekali.
let docsPromise = null;
const loadDocs = () => (docsPromise ??= Promise.all(DOCS_NAV.flatMap((s) => s.items).map((d) =>
  getJson(`/api/docs/${d.path}`)
    .then((j) => ({ group: 'Docs', label: d.label, text: stripMd(j.content), hint: 'Dokumentasi', to: `docs/${d.path}` }))
    .catch(() => null))).then((docs) => docs.filter(Boolean)));

function search(items, query) {
  const tokens = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return PAGES.map((it) => ({ it })); // tanpa query: navigasi cepat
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

/* Global search (Ctrl+K): halaman, scenario, script/BP, dan isi docs.
   Di-mount hanya saat dibuka, jadi scenario/script baru selalu ikut terindeks. */
export function SearchPalette({ onClose, go, onScenario, onScript }) {
  const [query, setQuery] = React.useState('');
  const [items, setItems] = React.useState(PAGES);
  const [loading, setLoading] = React.useState(true);
  const [active, setActive] = React.useState(0);
  const listRef = React.useRef(null);

  React.useEffect(() => {
    let alive = true;
    Promise.all([
      getJson('/api/scenarios').then((d) => d.scenarios.map((name) => ({ group: 'Scenario', label: name, hint: 'buka di Run Test', scenario: name }))).catch(() => []),
      getJson('/api/bp-catalog').then((d) => d.catalog.map((c) => ({ group: 'Script', label: `${c.channel}/${c.bp} · ${c.fn}`, hint: 'buka di Script Generator', script: c.importPath.endsWith(`/${c.bp}/${c.bp}.js`) && { channel: c.channel, bp: c.bp }, to: 'tools/scripts' }))).catch(() => []),
      loadDocs(),
    ]).then((groups) => { if (alive) { setItems([...PAGES, ...groups.flat()]); setLoading(false); } });
    return () => { alive = false; };
  }, []);

  const results = React.useMemo(() => search(items, query), [items, query]);
  React.useEffect(() => { setActive(0); }, [query]);
  React.useEffect(() => { listRef.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' }); }, [active]);

  const open = ({ it }) => {
    onClose();
    if (it.scenario) onScenario(it.scenario); else if (it.script) onScript(it.script); else go(it.to);
  };
  const onKeyDown = (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setActive((a) => Math.min(a + 1, results.length - 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => Math.max(a - 1, 0)); }
    else if (e.key === 'Enter' && results[active]) open(results[active]);
  };

  return (
    <Modal onClose={onClose} label="Cari" className="w-[min(92vw,620px)] mt-[12vh] mb-auto overflow-hidden">
      <input autoFocus role="combobox" aria-expanded="true" aria-controls="search-results" aria-activedescendant={`search-${active}`}
        className="w-full bg-transparent border-0 border-b border-border text-text text-[14px] py-3 px-4 focus:outline-none placeholder:text-faint"
        placeholder="Cari halaman, scenario, script, atau docs…"
        value={query} onChange={(e) => setQuery(e.target.value)} onKeyDown={onKeyDown} />
      <div ref={listRef} id="search-results" role="listbox" aria-label="Hasil pencarian" className="max-h-[50vh] overflow-auto scroll-thin py-1.5">
        {results.length === 0 && (
          <div className="py-3 px-4 text-[12px] text-muted">{loading ? 'Memuat index…' : `Tidak ada hasil untuk “${query}”.`}</div>
        )}
        {results.map((r, i) => (
          <div key={`${r.it.group}-${r.it.label}`} id={`search-${i}`} role="option" aria-selected={i === active}
            className={cx('flex flex-col gap-0.5 py-2 px-4 cursor-pointer', i === active && 'bg-accent-soft')}
            onMouseMove={() => setActive(i)} onClick={() => open(r)}>
            <div className="flex items-center gap-2">
              <span className="text-[10px] font-medium text-muted bg-border py-px px-1.5 rounded shrink-0 w-[66px] text-center">{r.it.group}</span>
              <span className="text-[13px] text-text truncate">{r.it.label}</span>
              <span className="text-[11px] text-faint ml-auto shrink-0">{r.it.hint}</span>
            </div>
            {r.snippet && <div className="text-[11.5px] text-muted pl-[74px] truncate">{r.snippet}</div>}
          </div>
        ))}
      </div>
      <div className="flex gap-3 py-2 px-4 border-t border-border text-[11px] text-faint">
        <span>↑↓ navigasi</span><span>Enter buka</span><span>Esc tutup</span>
      </div>
    </Modal>
  );
}
