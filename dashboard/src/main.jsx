import React from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';

import { SearchPalette } from './components/SearchPalette.jsx';
import { Shell } from './components/Shell.jsx';
import { Shortcuts } from './components/Shortcuts.jsx';
import { DOCS_NAV, getRoute, MODULES, urlOf } from './lib/nav.js';
import { syncRuns } from './lib/runs.js';
import { loadMe, session, useMe } from './lib/session.js';
import { useStore } from './lib/store.js';
import { ThemeContext, useTheme } from './lib/theme.js';
import { AnalisaModule } from './modules/AnalisaModule.jsx';
import { DocsModule } from './modules/DocsModule.jsx';
import { Gate } from './modules/Gate.jsx';
import { RunModule } from './modules/RunModule.jsx';
import { ScenarioModule } from './modules/ScenarioModule.jsx';
import { ScriptModule } from './modules/ScriptModule.jsx';
import { UsersModule } from './modules/UsersModule.jsx';

const VIEWS = { script: ScriptModule, scenario: ScenarioModule, run: RunModule, analisa: AnalisaModule, docs: DocsModule, pengguna: UsersModule };
const SYNC_MS = 4000, SYNC_HIDDEN_MS = 30_000;
const moduleOf = (route) => route.split('/')[0];
function titleOf(route) {
  const [id, ...rest] = route.split('/');
  if (id === 'docs') return DOCS_NAV.flatMap((s) => s.items).find((it) => it.path === rest.join('/'))?.label || 'Panduan';
  if (id === 'pengguna') return 'Pengguna';
  return rest.at(-1) || MODULES.find((m) => m.id === id).label;
}

function App() {
  const { role } = useMe();
  const [address, setRoute] = React.useState(() => getRoute(role));
  const route = role === 'pemantau' && /^s/.test(address) ? 'run' : address;   // peran bisa berubah saat aplikasi terbuka
  const [searchOpen, setSearchOpen] = React.useState(false);
  const [keysOpen, setKeysOpen] = React.useState(false);
  const [theme, toggleTheme] = useTheme();
  const current = moduleOf(route);
  // Alamat terakhir tiap modul. Modul yang pernah dibuka tetap hidup: isian & tab tidak hilang.
  const last = React.useRef({});
  last.current[current] = route;

  React.useEffect(() => {
    const roleNow = () => session.get().user?.role;
    if (window.location.pathname !== urlOf(getRoute(role))) window.history.replaceState(null, '', urlOf(getRoute(role))); // alamat lama atau "/"
    const onPop = () => setRoute(getRoute(roleNow()));
    const onKey = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setSearchOpen((o) => !o); }
      else if (e.key === '?' && !e.target.closest('input, textarea, select, dialog')) setKeysOpen(true);
    };
    window.addEventListener('popstate', onPop);
    window.addEventListener('keydown', onKey);
    window.addEventListener('focus', syncRuns);
    let last = Date.now();
    const timer = setInterval(() => { if (document.hidden && Date.now() - last < SYNC_HIDDEN_MS) return; last = Date.now(); syncRuns(); }, SYNC_MS); // test bisa dimulai orang lain
    return () => { clearInterval(timer); window.removeEventListener('popstate', onPop); window.removeEventListener('keydown', onKey); window.removeEventListener('focus', syncRuns); };
  }, []);
  React.useEffect(() => { syncRuns(); }, [route]);
  React.useEffect(() => { document.title = `${titleOf(route)} · Performance Studio`; }, [route]);

  // route = 'script/<channel>/<bp>' | 'run/<scenario>' | 'docs/<path>' … (lihat lib/nav.js)
  const go = React.useCallback((to, replace = false) => {
    const url = urlOf(to);
    if (window.location.pathname !== url) window.history[replace ? 'replaceState' : 'pushState'](null, '', url);
    setRoute(getRoute(session.get().user?.role));
  }, []);

  return (
    <ThemeContext.Provider value={theme}>
      <Shell route={route} go={go} lastRoute={(id) => last.current[id] || id} theme={theme} toggleTheme={toggleTheme} onSearch={() => setSearchOpen(true)} onKeys={() => setKeysOpen(true)}>
        {Object.entries(VIEWS).map(([id, View]) => last.current[id] && (
          <div key={id} hidden={id !== current} className="h-full">
            <View active={id === current} path={last.current[id].split('/').slice(1).filter(Boolean)} go={go} />
          </div>
        ))}
      </Shell>
      {keysOpen && <Shortcuts onClose={() => setKeysOpen(false)} />}
      {searchOpen && <SearchPalette onClose={() => setSearchOpen(false)} go={go} />}
    </ThemeContext.Provider>
  );
}

/* Aplikasi tetap terpasang di belakang layar login: sesi yang habis tidak menghilangkan
   isian yang belum disimpan. */
function Root() {
  const { loaded, user, error } = useStore(session);
  const inside = Boolean(user && !user.mustChange), entered = React.useRef(false);
  entered.current ||= inside;
  if (!loaded && !error) return null;
  return (
    <>
      {entered.current && <div inert={inside ? undefined : ''}><App /></div>}
      {!inside && <Gate />}
    </>
  );
}

loadMe();
createRoot(document.getElementById('root')).render(<Root />);
