import React from 'react';
import { DOCS_NAV, NAV } from '../lib/nav.js';
import { cx } from '../lib/ui.js';

const icon = { width: 15, height: 15, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true };
const MoonIcon = () => <svg {...icon}><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" /></svg>;
const SunIcon = () => <svg {...icon}><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" /></svg>;
const SearchIcon = () => <svg {...icon} width="13" height="13"><circle cx="11" cy="11" r="7" /><path d="m21 21-4.3-4.3" /></svg>;

const GROUP = 'px-2.5 pt-4 pb-1 text-[10px] font-semibold uppercase tracking-[.12em] text-faint';

/* running: id route yang sedang menjalankan k6 (mis. 'run'), atau null. */
export function Sidebar({ route, go, theme, toggleTheme, onSearch, running }) {
  const item = (id, label) => (
    <button key={id} type="button" aria-current={route === id ? 'page' : undefined} onClick={() => go(id)}
      className={cx('flex items-center gap-2 text-left rounded-lg px-2.5 py-1.5 text-[12.5px] border-0 cursor-pointer transition-colors',
        route === id ? 'text-head bg-accent-soft font-semibold' : 'bg-transparent text-muted hover:text-head hover:bg-border-soft')}>
      {label}
      {running === id && (
        <span className="ml-auto flex items-center gap-1.5 text-[10px] font-medium text-accent">
          <span className="w-1.5 h-1.5 rounded-full bg-accent animate-pulse motion-reduce:animate-none" /> berjalan
        </span>
      )}
    </button>
  );
  return (
    <aside className="border-r border-border bg-sidebar px-4 py-5 flex flex-col gap-4 sticky top-0 h-screen overflow-y-auto scroll-thin max-[900px]:static max-[900px]:h-auto max-[900px]:max-h-[46vh] max-[900px]:border-r-0 max-[900px]:border-b">
      <div className="flex items-center gap-2.5">
        <span className="grid place-items-center w-9 h-9 rounded-xl bg-accent-strong text-white font-bold text-[14px] shrink-0">k6</span>
        <div className="leading-tight">
          <strong className="block text-[13px] font-bold tracking-[-.1px] text-head">k6 Framework</strong>
          <small className="block mt-0.5 text-[11px] text-muted">Performance testing</small>
        </div>
      </div>

      <button type="button" onClick={onSearch}
        className="flex items-center gap-2 w-full border border-border rounded-lg bg-input text-muted text-[12px] py-1.5 px-2.5 cursor-pointer hover:border-accent hover:text-head transition-colors">
        <SearchIcon /> Cari…
        <kbd className="ml-auto text-[10px] font-mono border border-border rounded px-1 py-px">Ctrl K</kbd>
      </button>

      <nav aria-label="Navigasi utama" className="grid gap-px">
        {NAV.map((group) => (
          <div key={group.title} className="grid gap-px">
            <div className={GROUP}>{group.title}</div>
            {group.items.map((it) => item(it.id, it.label))}
          </div>
        ))}
        <div className={GROUP}>Documentation</div>
        {DOCS_NAV.map((section) => (
          <div key={section.title} className="grid gap-px">
            <div className="px-2.5 pt-2.5 pb-0.5 text-[11px] font-semibold text-head">{section.title}</div>
            {section.items.map((it) => item(`docs/${it.path}`, it.label))}
          </div>
        ))}
      </nav>

      <div className="mt-auto pt-3 border-t border-border">
        <button type="button" role="switch" aria-checked={theme === 'dark'} onClick={toggleTheme}
          className="w-full flex items-center justify-between rounded-lg px-2.5 py-1.5 text-[12px] bg-transparent border-0 text-muted cursor-pointer hover:bg-border-soft hover:text-head transition-colors">
          <span className="flex items-center gap-2.5">{theme === 'dark' ? <MoonIcon /> : <SunIcon />} Mode gelap</span>
          <span className={cx('switch', theme === 'dark' && 'on')}><i /></span>
        </button>
      </div>
    </aside>
  );
}
