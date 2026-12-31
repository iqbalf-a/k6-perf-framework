import React from 'react';
import { createRoot } from 'react-dom/client';
// Geist font — di-vendor lokal via Fontsource (woff2 ikut ke-bundle Vite → offline).
import '@fontsource/geist-sans/400.css';
import '@fontsource/geist-sans/500.css';
import '@fontsource/geist-sans/600.css';
import '@fontsource/geist-sans/700.css';
import '@fontsource/geist-sans/800.css';
import '@fontsource/geist-mono/400.css';
import '@fontsource/geist-mono/700.css';
import './index.css';

import { SearchPalette } from './components/SearchPalette.jsx';
import { Shell } from './components/Shell.jsx';
import { AREAS, areaOf, DOCS_NAV, getRoute } from './lib/nav.js';
import { ThemeContext, useTheme } from './lib/theme.js';
import { MAIN } from './lib/ui.js';
import { ComparePage } from './pages/ComparePage.jsx';
import { DocsPage } from './pages/DocsPage.jsx';
import { HistoryPage } from './pages/HistoryPage.jsx';
import { InspectorPage } from './pages/InspectorPage.jsx';
import { ResultsPage } from './pages/ResultsPage.jsx';
import { RunnerPage } from './pages/RunnerPage.jsx';
import { ScenarioGeneratorPage } from './pages/ScenarioGeneratorPage.jsx';
import { ScriptGeneratorPage } from './pages/ScriptGeneratorPage.jsx';
import { ScriptsPage } from './pages/ScriptsPage.jsx';

const labelOf = (route) => [...AREAS.flatMap((a) => a.items || []), ...DOCS_NAV.flatMap((d) => d.items.map((it) => ({ id: `docs/${it.path}`, label: it.label })))]
  .find((it) => it.id === route)?.label;

function App() {
  const [route, setRoute] = React.useState(getRoute);
  const [result, setResult] = React.useState(null);        // hasil CSV yang sedang dibuka
  const [compare, setCompare] = React.useState({});        // dua hasil yang dibandingkan: { a, b, data }
  const [wanted, setWanted] = React.useState(null);        // scenario yang dipilih dari pencarian
  const [toInspect, setToInspect] = React.useState(null);  // script yang baru disimpan, langsung dicoba
  const [toEdit, setToEdit] = React.useState(null);        // script yang dibuka dari daftar / pencarian
  const [searchOpen, setSearchOpen] = React.useState(false);
  const [running, setRunning] = React.useState({ run: false, inspect: false });
  const [theme, toggleTheme] = useTheme();

  React.useEffect(() => {
    // Alamat lama atau "/" → alamat sebenarnya.
    const path = `/${getRoute()}`;
    if (window.location.pathname !== path) window.history.replaceState(null, '', path);
    const onPop = () => setRoute(getRoute());
    const onKey = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setSearchOpen((o) => !o); }
    };
    window.addEventListener('popstate', onPop);
    window.addEventListener('keydown', onKey);
    return () => { window.removeEventListener('popstate', onPop); window.removeEventListener('keydown', onKey); };
  }, []);
  React.useEffect(() => { document.title = `${labelOf(route) || areaOf(route).title} · k6 ${areaOf(route).label}`; }, [route]);

  // id = path URL: 'run' | 'tools/scenario' | 'docs/<path>'
  const go = React.useCallback((id) => {
    if (window.location.pathname !== `/${id}`) window.history.pushState(null, '', `/${id}`);
    const next = getRoute();
    if (next !== id) window.history.replaceState(null, '', `/${next}`); // 'docs' → halaman pertamanya
    setRoute(next);
    window.scrollTo(0, 0);
  }, []);

  const showResult = React.useCallback((r) => { setResult(r); go('run/results'); }, [go]);
  const editScript = React.useCallback((s) => { setToEdit({ ...s }); go('tools'); }, [go]);
  const runScenario = React.useCallback((name) => { setWanted({ name }); go('run'); }, [go]);
  const onRunBusy = React.useCallback((b) => setRunning((r) => ({ ...r, run: b })), []);
  const onInspectBusy = React.useCallback((b) => setRunning((r) => ({ ...r, inspect: b })), []);

  return (
    <ThemeContext.Provider value={theme}>
      <Shell route={route} go={go} theme={theme} toggleTheme={toggleTheme} onSearch={() => setSearchOpen(true)}
        running={running.run ? 'run' : running.inspect ? 'run/inspect' : null}>
        {searchOpen && (
          <SearchPalette onClose={() => setSearchOpen(false)} go={go} onScript={editScript}
            onScenario={runScenario} />
        )}

        {route.startsWith('docs/') && <DocsPage docPath={route.slice(5)} go={go} />}
        <main className={MAIN} hidden={route.startsWith('docs/')}>
          {/* Empat halaman ini tetap hidup saat pindah halaman: log & isian tidak hilang. */}
          <div hidden={route !== 'run'}><RunnerPage active={route === 'run'} wanted={wanted} onBusy={onRunBusy} onResult={showResult} /></div>
          <div hidden={route !== 'run/inspect'}><InspectorPage active={route === 'run/inspect'} wanted={toInspect} onBusy={onInspectBusy} /></div>
          <div hidden={route !== 'tools'}><ScriptGeneratorPage active={route === 'tools'} wanted={toEdit} onTry={(t) => { setToInspect(t); go('run/inspect'); }} /></div>
          {route === 'run/results' && <ResultsPage result={result} setResult={setResult} />}
          {route === 'run/history' && <HistoryPage onResult={showResult} onCompare={(a, b) => { setCompare({ a, b }); go('run/compare'); }} />}
          {route === 'run/compare' && <ComparePage state={compare} setState={setCompare} />}
          {route === 'tools/scripts' && <ScriptsPage onOpen={editScript} />}
          <div hidden={route !== 'tools/scenario'}><ScenarioGeneratorPage active={route === 'tools/scenario'} onRun={runScenario} /></div>
        </main>
      </Shell>
    </ThemeContext.Provider>
  );
}

createRoot(document.getElementById('root')).render(<App />);
