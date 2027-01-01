import React from 'react';
import { isBusy } from '../lib/k6Stream.js';
import { enqueue, run } from '../lib/runs.js';
import { isViewer, useMe } from '../lib/session.js';
import { useStore } from '../lib/store.js';
import { BTN } from '../lib/ui.js';
import { useResults, useScenarios, useTabs } from '../lib/useTabs.js';
import { ResultItems, ScenarioItems, useRunning } from '../components/Lists.jsx';
import { NotificationItem } from '../components/Notifications.jsx';
import { Queue } from '../components/Queue.jsx';
import { ScheduledRuns } from '../components/ScheduledRuns.jsx';
import { Empty, Link, Main, Notice, SideFilter, SideGroup, Workspace } from '../components/common.jsx';
import { Icon } from '../components/Icon.jsx';
import { newScenario } from './ScenarioModule.jsx';
import { RunLive } from './RunLive.jsx';
import { RunReady } from './RunReady.jsx';

const OPTIONS = { mode: 'testhit', iterations: 1, vus: 50, tags: '', csv: true, debug: false, webdash: false, prometheus: false };

/* Choose a scenario → prepare → run & monitor. The test runs on the server, so this view
   can be closed at any time. */
export function RunModule({ active, path, go }) {
  const me = useMe(), viewer = isViewer(me), isAdmin = me.role === 'admin';
  const { list, error, reload } = useScenarios(active);
  const results = useResults(active);
  const [filter, setFilter] = React.useState('');
  const [options, setOptions] = React.useState(OPTIONS);
  const [setAside, setSetAside] = React.useState(null);     // testid whose view the user has closed
  const { status, info } = useStore(run);
  const busy = isBusy({ status }), running = useRunning();
  const { tabs, current, bar } = useTabs({ module: 'run', path: path.join('/'), active, go, fallback: running || list?.[0]?.name });
  const items = bar((t) => ({ icon: 'load', live: t.path === running }));

  // A run started or finished: the result list changes.
  React.useEffect(() => { if (active) results.reload(); }, [status, info?.testid]); // eslint-disable-line react-hooks/exhaustive-deps

  const request = () => ({ ...options, scenario: current.path, iterations: options.mode === 'testhit' ? options.iterations : undefined, vus: options.mode === 'spike' ? options.vus : undefined });
  const start = () => { setSetAside(null); run.start('/api/run', request()); };
  const newOne = () => { newScenario.set({ at: Date.now() }); go('scenario'); };
  const shown = (list || []).filter((s) => s.name.toLowerCase().includes(filter.trim().toLowerCase()));

  return (
    <Workspace label="Scenarios and results" side={(
      <>
        <SideGroup title="Scenarios" add={!viewer && 'New scenario'} onAdd={newOne} />
        {list?.length > 10 && <SideFilter label="Search scenarios" value={filter} onChange={setFilter} />}
        <div className="min-h-[92px] max-h-[55%] overflow-auto scroll-thin border-b border-border">
          {error && <Notice className="mx-2">{error}</Notice>}
          <ScenarioItems list={shown} module="run" current={current?.path} go={go} />
        </div>
        <Queue go={go} />
        <ScheduledRuns go={go} />
        <div className="shrink-0"><SideGroup title="Recent runs" /></div>
        <div className="flex-1 min-h-0 overflow-auto scroll-thin pb-3">
          {results.list?.length === 0 && <p className="m-0 px-3 text-muted">No results yet. Save results to CSV when running a test.</p>}
          <ResultItems list={(results.list || []).slice(0, 30)} go={go} />
        </div>
        {isAdmin && <div className="shrink-0 border-t border-border py-1 empty:hidden"><NotificationItem active={active} /></div>}
      </>
    )}>
      {current && (info?.scenario === current.path && info.testid !== setAside
        ? <RunLive tabs={items} active={active} go={go} busy={busy} onAgain={!viewer && (() => { setOptions((o) => ({ ...o, mode: info.mode })); setSetAside(info.testid); })} />
        : viewer ? (
          <Main tabs={items}>
            <Empty title={busy ? `Currently running: ${running}` : 'No test running'} actions={busy && <Link to={`run/${running}`} go={go} className={BTN}>View that test</Link>}>
              {busy ? 'You can follow it until it finishes.' : 'When someone runs a test, a button to view it appears here. Finished results are in Analysis.'}
            </Empty>
          </Main>
        ) : <RunReady tabs={items} active={active} go={go} name={current.path} detail={list?.find((s) => s.name === current.path)} loaded={Boolean(list)} busy={busy}
          results={results.list || []} options={options} setOptions={setOptions} onStart={start} request={request} onQueue={() => enqueue(request())} onReload={reload} />)}
      {!current && list?.length === 0 && (
        <Empty title="No scenarios yet" actions={!viewer && <button type="button" className={BTN} onClick={newOne}><Icon name="plus" />New scenario</button>}>
          A test runs from a scenario: the list of scripts, the number of VUs, and the duration.
        </Empty>
      )}
    </Workspace>
  );
}
