import React from 'react';
import { getJson } from '../lib/api.js';
import { stripMd } from '../lib/markdown.js';
import { DOCS_NAV, modulesFor } from '../lib/nav.js';
import { isViewer, session } from '../lib/session.js';
import { cx } from '../lib/ui.js';
import { Modal } from './common.jsx';

const pages = ({ role }) => [...modulesFor(role), { id: 'docs/getting-started', label: 'Panduan' }, ...(role === 'admin' ? [{ id: 'pengguna', label: 'Pengguna' }] : [])].map((m) => ({ group: 'Modul', label: m.label, hint: 'buka modul', to: m.id }));

// Docs tidak berubah selama dashboard terbuka → cukup diambil sekali.
let docsPromise = null;
const loadDocs = () => (docsPromise ??= Promise.all(DOCS_NAV.flatMap((s) => s.items).map((d) =>
  getJson(`/api/docs/${d.path}`)
    .then((j) => ({ group: 'Panduan', label: d.label, text: stripMd(j.content), hint: '', to: `docs/${d.path}` }))
    .catch(() => null))).then((docs) => docs.filter(Boolean)));

function search(items, query, PAGES) {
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

/* Pencarian (Ctrl+K): modul, scenario, script, hasil test, dan isi panduan.
   Di-mount hanya saat dibuka, jadi scenario/script baru selalu ikut terindeks. */
export function SearchPalette({ onClose, go }) {
  const [query, setQuery] = React.useState('');
  const [PAGES] = React.useState(() => pages(session.get().user));
  const [items, setItems] = React.useState(PAGES);
  const [loading, setLoading] = React.useState(true);
  const [active, setActive] = React.useState(0);
  const listRef = React.useRef(null);

  React.useEffect(() => {
    let alive = true;
    Promise.all([
      getJson('/api/scenarios').then((d) => d.scenarios.map((name) => ({ group: 'Scenario', label: name, hint: 'jalankan', to: `run/${name}` }))).catch(() => []),
      isViewer(session.get().user) ? [] : getJson('/api/scripts').then((d) => d.channels.flatMap((c) => [
        { group: 'Channel', label: c.channel, hint: 'BP dan parameter', to: `script/${c.channel}` },
        ...c.bps.filter((b) => b.script).map((b) => ({ group: 'Script', label: b.bp, hint: c.channel, to: `script/${c.channel}/${b.bp}` })),
      ])).catch(() => []),
      getJson('/api/results').then((d) => d.results.map((r) => ({ group: 'Hasil', label: r.name.replace(/\.csv$/i, ''), hint: 'analisa', to: `analisa/${r.name.replace(/\.csv$/i, '')}` }))).catch(() => []),
      loadDocs(),
    ]).then((groups) => { if (alive) { setItems([...PAGES, ...groups.flat()]); setLoading(false); } });
    return () => { alive = false; };
  }, []);

  const results = React.useMemo(() => search(items, query, PAGES), [items, query]); // eslint-disable-line react-hooks/exhaustive-deps
  React.useEffect(() => { setActive(0); }, [query]);
  React.useEffect(() => { listRef.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' }); }, [active]);

  const open = ({ it }) => { onClose(); go(it.to); };
  const onKeyDown = (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setActive((a) => Math.min(a + 1, results.length - 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => Math.max(a - 1, 0)); }
    else if (e.key === 'Enter' && results[active]) open(results[active]);
  };

  return (
    <Modal onClose={onClose} label="Cari" className="w-[min(92vw,620px)] mt-[12vh] mb-auto overflow-hidden">
      <input autoFocus role="combobox" aria-expanded="true" aria-controls="search-results" aria-activedescendant={`search-${active}`}
        className="w-full bg-transparent border-0 border-b border-border text-head text-[15px] py-3 px-4 focus:outline-none placeholder:text-muted"
        placeholder="Cari script, scenario, hasil test, atau panduan"
        value={query} onChange={(e) => setQuery(e.target.value)} onKeyDown={onKeyDown} />
      <div ref={listRef} id="search-results" role="listbox" aria-label="Hasil pencarian" className="max-h-[50vh] overflow-auto scroll-thin py-1.5">
        {results.length === 0 && (
          <div className="py-3 px-4 text-muted">{loading ? 'Memuat index…' : `Tidak ada hasil untuk “${query}”.`}</div>
        )}
        {results.map((r, i) => (
          <div key={r.it.to} id={`search-${i}`} role="option" aria-selected={i === active}
            className={cx('flex flex-col gap-0.5 py-2 px-4 cursor-pointer', i === active && 'bg-accent-soft')}
            onMouseMove={() => setActive(i)} onClick={() => open(r)}>
            <div className="flex items-center gap-2">
              <span className="text-[12.5px] text-muted shrink-0 w-[66px]">{r.it.group}</span>
              <span className="text-head truncate">{r.it.label}</span>
              <span className="text-[12.5px] text-muted ml-auto shrink-0">{r.it.hint}</span>
            </div>
            {r.snippet && <div className="text-[12.5px] text-muted pl-[74px] truncate">{r.snippet}</div>}
          </div>
        ))}
      </div>
      <div className="flex gap-3 py-2 px-4 border-t border-border text-[12.5px] text-muted">
        <span>↑↓ pilih</span><span>Enter buka</span><span>Esc tutup</span>
      </div>
    </Modal>
  );
}
