import React from 'react';
import { AREAS, areaOf, DOCS_NAV } from '../lib/nav.js';
import { cx } from '../lib/ui.js';

const svg = (size, children) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{children}</svg>
);
const ICONS = {
  run:    <path d="M7 4.5v15l12-7.5z" />,
  tools:  <path d="M14.7 6.3a4 4 0 0 0 5 5L21 12.6a5.6 5.6 0 0 1-7.3 1.6L7 21a2.1 2.1 0 0 1-3-3l6.8-6.7A5.6 5.6 0 0 1 12.4 4z" />,
  docs:   <><path d="M12 6.5C10 5 7 4.5 3.5 4.8v13.4c3.5-.3 6.5.2 8.5 1.8 2-1.6 5-2.1 8.5-1.8V4.8C17 4.5 14 5 12 6.5z" /><path d="M12 6.5V20" /></>,
  search: <><circle cx="11" cy="11" r="6.5" /><path d="m20 20-4.3-4.3" /></>,
  dark:   <path d="M20.5 13A8.5 8.5 0 1 1 11 3.5 6.7 6.7 0 0 0 20.5 13z" />,
  light:  <><circle cx="12" cy="12" r="4" /><path d="M12 2.5v2M12 19.5v2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M2.5 12h2M19.5 12h2M6.7 17.3l-1.4 1.4M18.7 5.3l-1.4 1.4" /></>,
};
const RAIL = 'relative grid justify-items-center gap-1 w-full rounded-lg py-2 text-[10.5px] font-medium border-0 cursor-pointer no-underline transition-colors max-[900px]:w-[58px]';
const Dot = ({ className }) => <span className={cx('w-1.5 h-1.5 rounded-full bg-accent animate-pulse motion-reduce:animate-none', className)} />;

/* Link biasa (bisa dibuka di tab baru), tapi klik normal tidak memuat ulang halaman. */
function Link({ to, go, children, ...props }) {
  return (
    <a href={`/${to}`} {...props} onClick={(e) => { if (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return; e.preventDefault(); go(to); }}>{children}</a>
  );
}

/* Kerangka aplikasi: rel ikon untuk pindah halaman (Run / Tools / Guide), dan menu
   milik halaman itu saja. running = id route yang sedang menjalankan k6, atau null. */
export function Shell({ route, go, theme, toggleTheme, onSearch, running, children }) {
  const area = areaOf(route);
  const isDocs = area.id === 'docs';
  const railButton = 'bg-transparent text-muted hover:text-head hover:bg-border-soft';
  return (
    <div className={cx('min-h-screen grid content-start max-[900px]:grid-cols-[minmax(0,1fr)]', isDocs ? 'grid-cols-[76px_250px_minmax(0,1fr)]' : 'grid-cols-[76px_minmax(0,1fr)]')}>
      <aside className="z-20 flex flex-col gap-1.5 items-center px-2 py-3 bg-sidebar border-r border-border sticky top-0 h-screen max-[900px]:h-auto max-[900px]:flex-row max-[900px]:border-r-0 max-[900px]:border-b">
        <span className="grid place-items-center w-9 h-9 mb-2 rounded-lg bg-accent-strong text-white font-bold text-[13px] shrink-0 max-[900px]:mb-0 max-[900px]:mr-2" title="k6 Performance Framework">k6</span>
        <nav aria-label="Halaman" className="contents">
          {AREAS.map((a) => (
            <Link key={a.id} to={a.id} go={go} title={a.title} aria-current={a === area ? 'page' : undefined}
              className={cx(RAIL, a === area ? 'bg-accent-soft text-accent' : railButton)}>
              {svg(20, ICONS[a.id])}{a.label}
              {a !== area && running?.startsWith(a.id) && <Dot className="absolute top-1.5 right-3" />}
            </Link>
          ))}
        </nav>
        <span className="flex-1" />
        <button type="button" title="Cari (Ctrl+K)" onClick={onSearch} className={cx(RAIL, railButton)}>{svg(17, ICONS.search)}Cari</button>
        <button type="button" role="switch" aria-checked={theme === 'dark'} aria-label="Mode gelap" title="Ganti mode gelap / terang" onClick={toggleTheme} className={cx(RAIL, railButton)}>
          {svg(17, ICONS[theme === 'dark' ? 'dark' : 'light'])}{theme === 'dark' ? 'Gelap' : 'Terang'}
        </button>
      </aside>

      {isDocs ? (
        <nav aria-label="Dokumentasi" className="bg-sidebar border-r border-border px-3 py-5 sticky top-0 h-screen overflow-y-auto scroll-thin max-[900px]:static max-[900px]:h-auto max-[900px]:max-h-[34vh] max-[900px]:border-r-0 max-[900px]:border-b">
          {DOCS_NAV.map((section) => (
            <div key={section.title} className="grid gap-px mb-4">
              <div className="px-2.5 pb-1 text-[11px] font-semibold text-head">{section.title}</div>
              {section.items.map((it) => {
                const on = route === `docs/${it.path}`;
                return (
                  <Link key={it.path} to={`docs/${it.path}`} go={go} aria-current={on ? 'page' : undefined}
                    className={cx('rounded-lg px-2.5 py-1.5 text-[12.5px] no-underline transition-colors', on ? 'text-head bg-accent-soft font-semibold' : 'text-muted hover:text-head hover:bg-border-soft')}>{it.label}</Link>
                );
              })}
            </div>
          ))}
        </nav>
      ) : null}
      <div className="min-w-0">
        {!isDocs && (
          <nav aria-label={`Menu ${area.label}`} className="flex gap-1 px-6 border-b border-border bg-sidebar overflow-x-auto scroll-thin max-[900px]:px-3">
            {area.items.map((it) => (
              <Link key={it.id} to={it.id} go={go} aria-current={route === it.id ? 'page' : undefined}
                className={cx('flex items-center gap-2 px-3 py-3 text-[12.5px] font-medium whitespace-nowrap no-underline border-b-2 -outline-offset-2 transition-colors',
                  route === it.id ? 'text-head border-accent' : 'text-muted border-transparent hover:text-head')}>
                {it.label}{running === it.id && <><Dot /><span className="sr-only">sedang berjalan</span></>}
              </Link>
            ))}
          </nav>
        )}
        {children}
      </div>
    </div>
  );
}
