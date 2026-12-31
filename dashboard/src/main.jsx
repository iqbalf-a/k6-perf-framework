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
import { Sidebar } from './components/Sidebar.jsx';
import { getRoute } from './lib/nav.js';
import { ThemeContext, useTheme } from './lib/theme.js';
import { MAIN } from './lib/ui.js';
import { DocsPage } from './pages/DocsPage.jsx';
import { HistoryPage } from './pages/HistoryPage.jsx';
import { InspectorPage } from './pages/InspectorPage.jsx';
import { ResultsPage } from './pages/ResultsPage.jsx';
import { RunnerPage } from './pages/RunnerPage.jsx';
import { ScenarioGeneratorPage } from './pages/ScenarioGeneratorPage.jsx';
import { ScriptGeneratorPage } from './pages/ScriptGeneratorPage.jsx';
import { ScriptsPage } from './pages/ScriptsPage.jsx';

function App() {
  const [route, setRoute] = React.useState(getRoute);
  const [result, setResult] = React.useState(null);        // hasil CSV yang sedang dibuka
  const [wanted, setWanted] = React.useState(null);        // scenario yang dipilih dari pencarian
  const [toInspect, setToInspect] = React.useState(null);  // script yang baru disimpan, langsung dicoba
  const [searchOpen, setSearchOpen] = React.useState(false);
  const [running, setRunning] = React.useState({ run: false, inspect: false });
  const [theme, toggleTheme] = useTheme();

  React.useEffect(() => {
    const onPop = () => setRoute(getRoute());
    const onKey = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setSearchOpen((o) => !o); }
    };
    window.addEventListener('popstate', onPop);
    window.addEventListener('keydown', onKey);
    return () => { window.removeEventListener('popstate', onPop); window.removeEventListener('keydown', onKey); };
  }, []);

  // id: '' | 'run' | … | 'docs/<path>'
  const go = React.useCallback((id) => {
    if (window.location.hash.slice(1) !== id) window.history.pushState(null, '', `#${id}`);
    setRoute(getRoute());
    window.scrollTo(0, 0);
  }, []);

  const showResult = React.useCallback((r) => { setResult(r); go(''); }, [go]);
  const onRunBusy = React.useCallback((b) => setRunning((r) => ({ ...r, run: b })), []);
  const onInspectBusy = React.useCallback((b) => setRunning((r) => ({ ...r, inspect: b })), []);

  return (
    <ThemeContext.Provider value={theme}>
      <div className="min-h-screen grid grid-cols-[264px_minmax(0,1fr)] max-[900px]:grid-cols-[minmax(0,1fr)] max-[900px]:content-start">
        <Sidebar route={route} go={go} theme={theme} toggleTheme={toggleTheme} onSearch={() => setSearchOpen(true)}
          running={running.run ? 'run' : running.inspect ? 'inspect' : null} />
        {searchOpen && (
          <SearchPalette onClose={() => setSearchOpen(false)} go={go}
            onScenario={(name) => { setWanted({ name }); go('run'); }} />
        )}

        {route.startsWith('docs/')
          ? <DocsPage docPath={route.slice(5)} go={go} />
          : null}
        <main className={MAIN} hidden={route.startsWith('docs/')}>
          {/* Tiga halaman ini tetap hidup saat pindah halaman: log & isian tidak hilang. */}
          <div hidden={route !== 'run'}><RunnerPage active={route === 'run'} wanted={wanted} onBusy={onRunBusy} onResult={showResult} /></div>
          <div hidden={route !== 'inspect'}><InspectorPage active={route === 'inspect'} wanted={toInspect} onBusy={onInspectBusy} /></div>
          {route === '' && <ResultsPage result={result} setResult={setResult} />}
          {route === 'scripts' && <ScriptsPage />}
          {route === 'results' && <HistoryPage onResult={showResult} />}
          <div hidden={route !== 'script'}><ScriptGeneratorPage active={route === 'script'} onTry={(t) => { setToInspect(t); go('inspect'); }} /></div>
          {route === 'scenario' && <ScenarioGeneratorPage />}
        </main>
      </div>
    </ThemeContext.Provider>
  );
}

createRoot(document.getElementById('root')).render(<App />);
