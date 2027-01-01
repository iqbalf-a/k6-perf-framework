import React from 'react';
import { getJson } from '../lib/api.js';
import { renderMarkdown, resolveDocLink } from '../lib/markdown.js';
import { DOCS_NAV } from '../lib/nav.js';
import { system } from '../lib/runs.js';
import { cx } from '../lib/ui.js';
import { Notice, SideGroup, SideItem, Workspace } from '../components/common.jsx';

const PATHS = DOCS_NAV.flatMap((s) => s.items.map((it) => it.path));
const scrollTo = (id) => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth' });

export function DocsModule({ active, path, go }) {
  const [page, setPage] = React.useState(null); // { path, html, toc } | { path, error }
  const [activeId, setActiveId] = React.useState('');
  const hashRef = React.useRef('');
  const box = React.useRef(null);
  const doc = path.join('/');

  React.useEffect(() => { if (active) system.set({ path: 'Guide' }); }, [active]);
  React.useEffect(() => {
    let alive = true; // quick page switches: an old response must not overwrite a newer one
    box.current.scrollTop = 0;
    getJson(`/api/docs/${doc}`)
      .then((d) => alive && setPage({ path: doc, ...renderMarkdown(d.content) }))
      .catch((e) => alive && setPage({ path: doc, error: e.message }));
    return () => { alive = false; };
  }, [doc]);

  const ready = page?.path === doc ? page : null;
  const toc = ready?.toc || [];
  const update = () => {
    const top = box.current.getBoundingClientRect().top + 80;
    const heads = toc.map((t) => document.getElementById(t.id)).filter(Boolean);
    setActiveId(heads.filter((h) => h.getBoundingClientRect().top <= top).pop()?.id || heads[0]?.id || '');
  };
  React.useEffect(() => {
    if (!ready?.toc) return;
    if (hashRef.current) { scrollTo(hashRef.current); hashRef.current = ''; }
    update();
  }, [ready]); // eslint-disable-line react-hooks/exhaustive-deps

  // Links between docs pages are .md file paths, so they are handled here.
  const onClick = (e) => {
    const href = e.target.closest('a')?.getAttribute('href');
    if (!href || /^(https?:|mailto:)/.test(href)) return;
    e.preventDefault();
    if (href.startsWith('#')) return scrollTo(decodeURIComponent(href.slice(1)));
    const link = resolveDocLink(doc, href, PATHS);
    if (link) { hashRef.current = link.hash; go(`docs/${link.path}`); }
  };

  return (
    <Workspace label="Guide contents" side={(
      <div className="overflow-auto scroll-thin pb-3">
        {DOCS_NAV.map((s) => (
          <React.Fragment key={s.title}>
            <SideGroup title={s.title} />
            {s.items.map((it) => <SideItem key={it.path} to={`docs/${it.path}`} go={go} icon="file" label={it.label} on={it.path === doc} />)}
          </React.Fragment>
        ))}
      </div>
    )}>
      <div ref={box} onScroll={update} className="flex gap-12 items-start h-full overflow-auto scroll-thin bg-surface py-9 px-10">
        {!ready && <p className="m-0 text-muted">Loading…</p>}
        {ready?.error && <Notice>{ready.error}</Notice>}
        {ready?.html && <article className="prose-doc flex-1 min-w-0 max-w-[760px] pb-16" onClick={onClick} dangerouslySetInnerHTML={{ __html: ready.html }} />}
        {toc.length > 0 && (
          <nav aria-label="Table of contents" className="docs-toc w-[200px] shrink-0 sticky top-0 max-h-full overflow-y-auto scroll-thin">
            <h2 className="m-0 mb-2.5 pl-3 text-[12.5px] font-semibold text-head">On this page</h2>
            <ul className="list-none grid gap-px m-0 p-0">
              {toc.map((t) => (
                <li key={t.id} className={cx(t.level === 3 && 'lvl3')}>
                  <a href={`#${t.id}`} className={cx(t.id === activeId && 'act')} onClick={(e) => { e.preventDefault(); scrollTo(t.id); }}>{t.text}</a>
                </li>
              ))}
            </ul>
          </nav>
        )}
      </div>
    </Workspace>
  );
}
