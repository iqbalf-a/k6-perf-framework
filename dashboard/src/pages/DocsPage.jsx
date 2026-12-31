import React from 'react';
import { getJson } from '../lib/api.js';
import { renderMarkdown, resolveDocLink } from '../lib/markdown.js';
import { DOCS_NAV } from '../lib/nav.js';
import { cx } from '../lib/ui.js';
import { Notice } from '../components/common.jsx';

const PATHS = DOCS_NAV.flatMap((s) => s.items.map((it) => it.path));
const scrollTo = (id) => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth' });

export function DocsPage({ docPath, go }) {
  const [page, setPage] = React.useState(null); // { path, html, toc } | { path, error }
  const [activeId, setActiveId] = React.useState('');
  const hashRef = React.useRef('');

  React.useEffect(() => {
    let alive = true; // pindah halaman cepat: respons lama tidak boleh menimpa yang baru
    window.scrollTo(0, 0);
    getJson(`/api/docs/${docPath}`)
      .then((d) => alive && setPage({ path: docPath, ...renderMarkdown(d.content) }))
      .catch((e) => alive && setPage({ path: docPath, error: e.message }));
    return () => { alive = false; };
  }, [docPath]);

  const ready = page?.path === docPath ? page : null;
  const toc = ready?.toc || [];

  React.useEffect(() => {
    if (!ready?.toc) return undefined;
    if (hashRef.current) { scrollTo(hashRef.current); hashRef.current = ''; }
    const heads = ready.toc.map((t) => document.getElementById(t.id)).filter(Boolean);
    const update = () => setActiveId(heads.filter((h) => h.getBoundingClientRect().top <= 130).pop()?.id || heads[0]?.id || '');
    update();
    window.addEventListener('scroll', update, { passive: true });
    return () => window.removeEventListener('scroll', update);
  }, [ready]);

  // Route aplikasi memakai hash, jadi link di dalam docs ditangani sendiri.
  const onClick = (e) => {
    const href = e.target.closest('a')?.getAttribute('href');
    if (!href || /^(https?:|mailto:)/.test(href)) return;
    e.preventDefault();
    if (href.startsWith('#')) return scrollTo(decodeURIComponent(href.slice(1)));
    const link = resolveDocLink(docPath, href, PATHS);
    if (link) { hashRef.current = link.hash; go(`docs/${link.path}`); }
  };

  return (
    <main className="min-w-0 flex gap-12 items-start px-12 py-12 pb-[100px] max-[720px]:px-5 max-[720px]:py-6">
      {!ready && <p className="text-muted">Memuat…</p>}
      {ready?.error && <Notice>{ready.error}</Notice>}
      {ready?.html && <article className="prose-doc flex-1 min-w-0 max-w-[760px]" onClick={onClick} dangerouslySetInnerHTML={{ __html: ready.html }} />}
      {toc.length > 0 && (
        <nav aria-label="Daftar isi" className="docs-toc w-[200px] shrink-0 sticky top-12 max-h-[calc(100vh-96px)] overflow-y-auto scroll-thin max-[1180px]:hidden">
          <h2 className="text-[12px] font-semibold text-head mb-2.5 pl-3">Di halaman ini</h2>
          <ul className="list-none grid gap-px m-0 p-0">
            {toc.map((t) => (
              <li key={t.id} className={cx(t.level === 3 && 'lvl3')}>
                <a href={`#${t.id}`} className={cx(t.id === activeId && 'act')} onClick={(e) => { e.preventDefault(); scrollTo(t.id); }}>{t.text}</a>
              </li>
            ))}
          </ul>
        </nav>
      )}
    </main>
  );
}
