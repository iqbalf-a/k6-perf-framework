import React from 'react';
import { isBusy } from '../lib/k6Stream.js';
import { enqueue, run } from '../lib/runs.js';
import { isViewer, useMe } from '../lib/session.js';
import { useStore } from '../lib/store.js';
import { BTN } from '../lib/ui.js';
import { useResults, useScenarios, useTabs } from '../lib/useTabs.js';
import { ResultItems, ScenarioItems, useRunning } from '../components/Lists.jsx';
import { Queue } from '../components/Queue.jsx';
import { Empty, Link, Main, Notice, SideFilter, SideGroup, Workspace } from '../components/common.jsx';
import { Icon } from '../components/Icon.jsx';
import { newScenario } from './ScenarioModule.jsx';
import { RunLive } from './RunLive.jsx';
import { RunReady } from './RunReady.jsx';

const OPTIONS = { mode: 'testhit', iterations: 1, vus: 50, tags: '', csv: true, debug: false, webdash: false, prometheus: false };

/* Pilih scenario → siapkan → jalankan & pantau. Test berjalan di server, jadi tampilan
   ini boleh ditutup kapan saja. */
export function RunModule({ active, path, go }) {
  const viewer = isViewer(useMe());
  const { list, error, reload } = useScenarios(active);
  const results = useResults(active);
  const [filter, setFilter] = React.useState('');
  const [options, setOptions] = React.useState(OPTIONS);
  const [setAside, setSetAside] = React.useState(null);     // testid yang tampilannya sudah ditutup user
  const { status, info } = useStore(run);
  const busy = isBusy({ status }), running = useRunning();
  const { tabs, current, bar } = useTabs({ module: 'run', path: path.join('/'), active, go, fallback: running || list?.[0]?.name });
  const items = bar((t) => ({ icon: 'load', live: t.path === running }));

  // Run dimulai atau selesai: daftar hasil berubah.
  React.useEffect(() => { if (active) results.reload(); }, [status, info?.testid]); // eslint-disable-line react-hooks/exhaustive-deps

  const request = () => ({ ...options, scenario: current.path, iterations: options.mode === 'testhit' ? options.iterations : undefined, vus: options.mode === 'spike' ? options.vus : undefined });
  const start = () => { setSetAside(null); run.start('/api/run', request()); };
  const newOne = () => { newScenario.set({ at: Date.now() }); go('scenario'); };
  const shown = (list || []).filter((s) => s.name.toLowerCase().includes(filter.trim().toLowerCase()));

  return (
    <Workspace label="Scenario dan hasil" side={(
      <>
        <SideGroup title="Scenario" add={!viewer && 'Scenario baru'} onAdd={newOne} />
        {list?.length > 10 && <SideFilter label="Cari scenario" value={filter} onChange={setFilter} />}
        <div className="min-h-[92px] max-h-[55%] overflow-auto scroll-thin">
          {error && <Notice className="mx-2">{error}</Notice>}
          <ScenarioItems list={shown} module="run" current={current?.path} go={go} />
        </div>
        <Queue go={go} />
        <div className="mt-2.5"><SideGroup title="Run terakhir" /></div>
        <div className="flex-1 min-h-0 overflow-auto scroll-thin pb-3">
          {results.list?.length === 0 && <p className="m-0 px-3 text-muted">Belum ada hasil. Simpan hasil ke CSV saat menjalankan test.</p>}
          <ResultItems list={(results.list || []).slice(0, 30)} go={go} />
        </div>
      </>
    )}>
      {current && (info?.scenario === current.path && info.testid !== setAside
        ? <RunLive tabs={items} active={active} go={go} busy={busy} onAgain={!viewer && (() => { setOptions((o) => ({ ...o, mode: info.mode })); setSetAside(info.testid); })} />
        : viewer ? (
          <Main tabs={items}>
            <Empty title={busy ? `Yang sedang berjalan: ${running}` : 'Tidak ada test berjalan'} actions={busy && <Link to={`run/${running}`} go={go} className={BTN}>Lihat test itu</Link>}>
              {busy ? 'Kamu bisa mengikutinya sampai selesai.' : 'Begitu seseorang menjalankan test, tombol untuk melihatnya muncul di sini. Hasil yang sudah selesai ada di Analisa.'}
            </Empty>
          </Main>
        ) : <RunReady tabs={items} active={active} go={go} name={current.path} detail={list?.find((s) => s.name === current.path)} loaded={Boolean(list)} busy={busy}
          results={results.list || []} options={options} setOptions={setOptions} onStart={start} onQueue={() => enqueue(request())} onReload={reload} />)}
      {!current && list?.length === 0 && (
        <Empty title="Belum ada scenario" actions={!viewer && <button type="button" className={BTN} onClick={newOne}><Icon name="plus" />Scenario baru</button>}>
          Test dijalankan dari sebuah scenario: daftar script, jumlah VU, dan lamanya.
        </Empty>
      )}
    </Workspace>
  );
}
