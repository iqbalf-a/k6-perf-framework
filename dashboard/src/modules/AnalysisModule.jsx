import React from 'react';
import { uploadCsv } from '../lib/api.js';
import { fmtBytes, fmtDay, plural } from '../lib/format.js';
import { openPath } from '../lib/results.js';
import { mayStop } from '../lib/runs.js';
import { isViewer, session, useMe } from '../lib/session.js';
import { useStore } from '../lib/store.js';
import { BTN, BTN_OUTLINE, cx, INPUT } from '../lib/ui.js';
import { useResults, useTabs } from '../lib/useTabs.js';
import { Icon } from '../components/Icon.jsx';
import { ResultItems, resultId } from '../components/Lists.jsx';
import { DeleteResult, StorageItem } from '../components/ResultStorage.jsx';
import { Empty, Main, Modal, Notice, SideFilter, SideGroup, SideItem, Workspace } from '../components/common.jsx';
import { trendGroups } from '../lib/trend.js';
import { KeptResult } from './KeptResult.jsx';
import { ResultView } from './ResultView.jsx';
import { TrendView } from './TrendView.jsx';

const isTrend = (t) => !t.data && /^trend(\/|$)/.test(t.path);
const cleanId = (name) => name.split(/[\\/]/).pop().replace(/\.csv$/i, '');

const NONE = [];
const cleaned = ({ deleted, bytes, failed }) => [deleted > 0 && `${plural(deleted, 'CSV')} deleted, ${fmtBytes(bytes)} freed.`, failed > 0 && `${plural(failed, 'CSV')} could not be deleted now and will be tried again after the next run.`].filter(Boolean).join(' ');

/* All test result CSVs: open one, and compare it with another. */
export function AnalysisModule({ active, path, go }) {
  const me = useMe(), viewer = isViewer(me);
  const { open: noSignIn, canSetup } = useStore(session);
  const mayDelete = !viewer && (!noSignIn || canSetup);      // without sign-in: only on the dashboard computer
  const { list, data, error, reload } = useResults(active);
  const [filter, setFilter] = React.useState('');
  const [opening, setOpening] = React.useState(false);
  const [deleting, setDeleting] = React.useState(null);      // the result being deleted
  const [note, setNote] = React.useState('');
  const [marks, setMarks] = React.useState({});     // tab id → name of its baseline result
  const kept = data?.kept || NONE;      // their CSV was deleted, their figures are still in Trends
  const find = (id) => list?.find((r) => resultId(r) === id);
  const groups = React.useMemo(() => trendGroups([...(list || []), ...kept]), [list, kept]);
  const findKept = (id) => kept.find((r) => resultId(r) === id);
  const groupOf = (t) => (t.path === 'trend' ? groups.find((g) => g.count > 1) || groups[0] : groups.find((g) => `trend/${g.id}` === t.path));
  const { tabs, current, open, rename, drop, bar } = useTabs({ module: 'analysis', path: path.join('/'), active, go, fallback: list?.[0] && resultId(list[0]),
    labelOf: (t) => { if (isTrend(t)) return `Trend ${groupOf(t)?.scenario || ''}`; const r = !t.data && (find(t.path) || findKept(t.path)); return r ? fmtDay(r.mtime) : t.path; } });
  const items = bar((t) => ({ icon: isTrend(t) ? 'trend' : 'chart', title: t.path, live: find(t.path)?.running }));

  const q = filter.trim().toLowerCase();
  const toTrend = (r) => (r?.scenario ? () => go(`analysis/trend/${r.scenario}/${r.mode}`) : undefined);
  const shown = (list || []).filter((r) => `${r.name} ${fmtDay(r.mtime)}`.toLowerCase().includes(q));
  const mark = current && marks[current.id];
  return (
    <Workspace label="Test result list" side={(
      <>
        <SideGroup title="Test results" add="Open another CSV" onAdd={() => setOpening(true)} />
        {list?.length > 6 && <SideFilter label="Search test results" value={filter} onChange={setFilter} />}
        <div className="flex-1 min-h-0 overflow-auto scroll-thin pb-3">
          {error && <Notice className="mx-2">{error}</Notice>}
          {note && <Notice tone="good" className="mx-2 mb-1" onClose={() => setNote('')}>{note}</Notice>}
          {list?.length === 0 && <p className="m-0 px-3 text-muted">No CSV files in the results folder yet.</p>}
          {q && list?.length > 0 && shown.length === 0 && <p className="m-0 px-3 text-muted">Not found.</p>}
          <ResultItems list={shown} current={current?.path} go={go} onRemove={mayDelete ? setDeleting : undefined} sub={(r) => (mark && r.name === mark ? `Baseline, ${r.scenario || r.name}` : null)} />
        </div>
        {(groups.length > 0 || list?.length > 0) && <div className="shrink-0 border-t border-border py-1">{groups.length > 0 && <SideItem to="analysis/trend" go={go} icon="trend" label="Trends" title="Results of the same scenario, run after run" on={Boolean(current && isTrend(current))} />}
          {me.role === 'admin' && mayDelete && list && <StorageItem list={list} onDone={(keep, d) => { reload(); setNote(cleaned(d)); }} />}</div>}
      </>
    )}>
      {tabs.map((t) => {
        if (isTrend(t)) {
          const group = groupOf(t);
          return (
            <div key={t.id} hidden={t !== current} className="h-full">
              {group ? <TrendView tabs={items} active={active && t === current} group={group} groups={groups} go={go}
                onGroup={(id) => { const to = `trend/${id}`; if (tabs.some((x) => x.path === to)) go(`analysis/${to}`); else rename(t, to); }} /> : <Main tabs={items}>{list && <Empty title="No results for this trend">The results may have been deleted.</Empty>}</Main>}
            </div>
          );
        }
        const item = t.data ? null : find(t.path), old = !t.data && !item && findKept(t.path);
        return (
          <div key={t.id} hidden={t !== current} className="h-full">
            {t.data || item
              ? <ResultView tabs={items} active={active && t === current} item={item} data={t.data} name={t.path} list={list || []} onTrend={toTrend(item)} onReference={(name) => setMarks((m) => ({ ...m, [t.id]: name }))} onLoaded={reload} />
              : old ? <KeptResult tabs={items} active={active && t === current} item={old} onTrend={toTrend(old)} onDelete={mayDelete && mayStop(old.by) ? () => setDeleting({ ...old, kept: true }) : undefined} />
              : <Main tabs={items}>{list && <Empty title="This result is not in the results folder" actions={<button type="button" className={BTN_OUTLINE} onClick={() => setOpening(true)}>Open another CSV</button>}>{t.path}.csv may have been moved or deleted.</Empty>}</Main>}
          </div>
        );
      })}
      {!current && list && (
        <Empty title="No test results yet" actions={(
          <>{!viewer && <button type="button" className={BTN} onClick={() => go('run')}><Icon name="play" size={14} />Run a test</button>}<button type="button" className={BTN_OUTLINE} onClick={() => setOpening(true)}><Icon name="file" />Open another CSV</button></>
        )}>Run a test with “Save results to CSV” enabled, or from the terminal: <code className="font-mono text-head">k6perf run -Scenario name -Mode loadtest -Csv</code></Empty>
      )}
      {deleting && <DeleteResult result={deleting} onClose={() => setDeleting(null)} onDone={async (r) => {
        setDeleting(null);
        await reload();      // first, so the next tab is not the deleted result
        drop((t) => !t.data && t.path === resultId(r));
      }} />}
      {opening && <OpenCsv viewer={viewer} onClose={() => setOpening(false)} onData={(name, data) => { setOpening(false); open({ path: name, data }); }} />}
    </Workspace>
  );
}

function OpenCsv({ viewer, onClose, onData }) {
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState('');
  const [drag, setDrag] = React.useState(false);
  const [file, setFile] = React.useState('');
  const load = async (name, request) => {
    setLoading(true); setError('');
    try { onData(cleanId(name) || 'result', await request()); }
    catch (e) { setError(e.message); setLoading(false); }
  };
  return (
    <Modal label="Open another CSV" onClose={onClose} className="w-[560px]">
      <div className="grid gap-4 p-5">
        <h2 className="m-0 text-[16px] font-semibold text-head">Open another CSV</h2>
        <div className={cx('relative grid place-content-center gap-1 h-[120px] border border-dashed rounded text-center focus-within:border-accent', drag ? 'border-accent bg-accent-soft' : 'border-border bg-surface-2 hover:border-accent')}>
          <input type="file" accept=".csv" aria-label="Upload k6 CSV" disabled={loading} onDragEnter={() => setDrag(true)} onDragLeave={() => setDrag(false)} onDrop={() => setDrag(false)}
            onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) load(f.name, () => uploadCsv(f)); }} className="absolute inset-0 w-full h-full opacity-0 cursor-pointer disabled:cursor-wait" />
          <strong className="font-semibold text-head">{loading ? 'Reading CSV…' : 'Choose or drop a k6 CSV file'}</strong>
          <span className="text-muted">from this computer</span>
        </div>
        {!viewer && <form className="grid gap-1.5" onSubmit={(e) => { e.preventDefault(); if (file.trim()) load(file.trim(), () => openPath(file.trim())); }}>
          <span className="text-muted">Large files open faster by their path on the computer running the dashboard:</span>
          <span className="flex gap-2">
            <input className={cx(INPUT, 'font-mono text-[13px]')} aria-label="CSV file path on the computer running the dashboard" value={file} placeholder="D:\path\to\result.csv" onChange={(e) => setFile(e.target.value)} />
            <button type="submit" className={cx(BTN, '!h-[34px]')} disabled={loading || !file.trim()}>Open</button>
          </span>
        </form>}
        {error && <Notice>{error}</Notice>}
        <div className="flex justify-end"><button type="button" className={BTN_OUTLINE} onClick={onClose}>Cancel</button></div>
      </div>
    </Modal>
  );
}
