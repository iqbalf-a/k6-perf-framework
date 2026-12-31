import React from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';

import { SearchPalette } from './components/SearchPalette.jsx';
import { Shell } from './components/Shell.jsx';
import { DOCS_NAV, getRoute, MODULES, urlOf } from './lib/nav.js';
import { syncRuns } from './lib/runs.js';
import { ThemeContext, useTheme } from './lib/theme.js';
import { AnalisaModule } from './modules/AnalisaModule.jsx';
import { DocsModule } from './modules/DocsModule.jsx';
import { RunModule } from './modules/RunModule.jsx';
import { ScenarioModule } from './modules/ScenarioModule.jsx';
import { ScriptModule } from './modules/ScriptModule.jsx';

const VIEWS = { script: ScriptModule, scenario: ScenarioModule, run: RunModule, analisa: AnalisaModule, docs: DocsModule };
const moduleOf = (route) => route.split('/')[0];
function titleOf(route) {
  const [id, ...rest] = route.split('/');
  if (id === 'docs') return DOCS_NAV.flatMap((s) => s.items).find((it) => it.path === rest.join('/'))?.label || 'Panduan';
  return rest.at(-1) || MODULES.find((m) => m.id === id).label;
}

function App() {
  const [route, setRoute] = React.useState(getRoute);
  const [searchOpen, setSearchOpen] = React.useState(false);
  const [theme, toggleTheme] = useTheme();
  const current = moduleOf(route);
  // Alamat terakhir tiap modul. Modul yang pernah dibuka tetap hidup: isian & tab tidak hilang.
  const last = React.useRef({});
  last.current[current] = route;

  React.useEffect(() => {
    if (window.location.pathname !== urlOf(getRoute())) window.history.replaceState(null, '', urlOf(getRoute())); // alamat lama atau "/"
    const onPop = () => setRoute(getRoute());
    const onKey = (e) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setSearchOpen((o) => !o); } };
    window.addEventListener('popstate', onPop);
    window.addEventListener('keydown', onKey);
    window.addEventListener('focus', syncRuns); // test bisa dimulai dari tab lain
    return () => { window.removeEventListener('popstate', onPop); window.removeEventListener('keydown', onKey); window.removeEventListener('focus', syncRuns); };
  }, []);
  React.useEffect(() => { syncRuns(); }, [current]);
  React.useEffect(() => { document.title = `${titleOf(route)} · Performance Studio`; }, [route]);

  // route = 'script/<channel>/<bp>' | 'run/<scenario>' | 'docs/<path>' … (lihat lib/nav.js)
  const go = React.useCallback((to, replace = false) => {
    const url = urlOf(to);
    if (window.location.pathname !== url) window.history[replace ? 'replaceState' : 'pushState'](null, '', url);
    setRoute(getRoute());
  }, []);

  return (
    <ThemeContext.Provider value={theme}>
      <Shell route={route} go={go} lastRoute={(id) => last.current[id] || id} theme={theme} toggleTheme={toggleTheme} onSearch={() => setSearchOpen(true)}>
        {Object.entries(VIEWS).map(([id, View]) => last.current[id] && (
          <div key={id} hidden={id !== current} className="h-full">
            <View active={id === current} path={last.current[id].split('/').slice(1).filter(Boolean)} go={go} />
          </div>
        ))}
      </Shell>
      {searchOpen && <SearchPalette onClose={() => setSearchOpen(false)} go={go} />}
    </ThemeContext.Provider>
  );
}

createRoot(document.getElementById('root')).render(<App />);
