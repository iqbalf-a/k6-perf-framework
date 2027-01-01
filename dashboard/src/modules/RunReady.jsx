import React from 'react';
import { loadPlan } from '../../shared/scenario.js';
import { getJson } from '../lib/api.js';
import { coverage } from '../lib/dataRule.js';
import { fmtDay, fmtMinutes, fmtMs, fmtPct, fmtRate, plural } from '../lib/format.js';
import { run, system, useBlocker } from '../lib/runs.js';
import { useStore } from '../lib/store.js';
import { BTN, BTN_OUTLINE, BTN_QUIET, cx, INPUT, LABEL } from '../lib/ui.js';
import { testLabel } from './ChannelEditor.jsx';
import { Icon } from '../components/Icon.jsx';
import { resultId, SlaBadge } from '../components/Lists.jsx';
import { ScheduleDialog } from '../components/ScheduledRuns.jsx';
import { LoadChart, LoadSummary } from '../components/LoadChart.jsx';
import { CopyButton, Dock, Empty, Link, Main, Messages, Notice, Panel, UnitInput } from '../components/common.jsx';

const MODES = [
  ['testhit', 'Quick check. 1 VU runs every BP in order.'],
  ['loadtest', 'Load follows the VU allocation and load shape in the scenario.'],
  ['stress', 'Like loadtest. Raise the VUs in the scenario above normal load.'],
  ['spike', 'All VUs start at once for 1 minute.'],
];
const FLAGS = [
  ['csv', 'Save results to CSV', 'Required for Analysis and comparisons.'],
  ['prometheus', 'Send to Prometheus', 'For Grafana. The address is in framework/observability/prometheus.env.'],
  ['debug', 'Debug requests', 'Prints the content of every request to the log. For testhit only.'],
  ['webdash', 'k6 web dashboard', 'k6\'s built-in view on port 5665.'],
];

/* /check result + load plan → list of checks. ok: true | false (will fail) | null (worth a look). */
function buildChecks({ check, detail, plan, mode }) {
  const testhit = mode === 'testhit', wraps = testhit || mode === 'spike';
  const { bps, k6 } = check;
  const script = (b) => (b?.channel ? `script/${b.channel}/${b.bp}` : null);
  const out = [];
  const broken = bps.filter((b) => b.problem);
  const trx = bps.reduce((n, b) => n + b.transactions.length, 0);
  out.push(broken.length
    ? { ok: false, title: 'Script has problems', text: broken.map((b) => `${b.name}: ${b.problem}`).join('. '), to: script(broken[0]) }
    : detail.unparsed || !bps.length ? { ok: null, title: 'Some scripts cannot be checked', text: 'The BP list is written in a way that cannot be read here. The test can still run.' }
      : { ok: true, title: 'Scripts are readable', text: `${plural(bps.length, 'BP')}, ${plural(trx, 'transaction')}`, to: script(bps[0]) });

  const tested = bps.filter((b) => b.channel).map((b) => ({ b, label: testLabel(`${b.channel}/${b.bp}`) }));
  const untested = tested.find((t) => t.label[1] === 'text-muted'), failed = tested.find((t) => t.label[1].includes('text-bad'));
  if (tested.length) {
    const t = failed || untested;
    out.push(t ? { ok: null, title: failed ? 'The last script test failed' : 'Scripts not tested yet', text: failed ? `${t.b.name}: ${t.label[0]}` : `${t.b.name}. Test first to catch script errors before the load ramps up.`, to: script(t.b), link: 'Test' }
      : { ok: true, title: 'Script tests passed', text: tested.length === 1 ? `${tested[0].b.name}, ${tested[0].label[0].split(', ')[1]}` : plural(tested.length, 'BP') });
  }

  const withCsv = bps.flatMap((b, i) => b.csvs.map((csv) => ({ ...b, csv, vus: plan.bps[i]?.vus || 0, minutes: plan.bps[i]?.minutes, pacing: plan.bps[i]?.pacing })));
  if (withCsv.length) {
    const seen = withCsv.map((b) => ({ ...b, fit: coverage(b.csv.rule, { rows: b.csv.rows, vus: b.vus, minutes: b.minutes, pacing: b.pacing, iterations: plan.iterations, wraps }) }));
    const bad = seen.find((b) => !b.csv.found || b.csv.missing.length || b.fit.ok === false), tight = seen.find((b) => b.fit.ok === null);
    const to = (b) => `${script(b)}/${b.csv.file}`;
    out.push(bad ? {
      ok: false, title: 'CSV data not ready', to: to(bad),
      text: !bad.csv.found ? `${bad.csv.file} not found` : bad.csv.missing.length ? `${bad.csv.file} has no column ${bad.csv.missing.join(', ')}` : `${bad.csv.file} ${bad.fit.text}`,
    } : tight ? { ok: null, title: 'CSV data may run out', text: `${tight.csv.file}: ${[tight.fit.text, tight.fit.note].filter(Boolean).join('. ')}`, to: to(tight) } : { ok: true, title: 'CSV data is sufficient', text: seen.length === 1 ? [seen[0].fit.text, seen[0].fit.note].filter(Boolean).join('. ') : plural(seen.length, 'file'), to: to(seen[0]) });
  }

  const channels = [...new Map(bps.filter((b) => b.address !== 'none').map((b) => [b.channel, b.address]))];
  if (channels.length) {
    const empty = channels.find(([, a]) => a === 'empty');
    out.push(empty ? { ok: false, title: 'Target URL is empty', text: `Set BASE_URL for channel ${empty[0]}`, to: `script/${empty[0]}` }
      : { ok: true, title: 'Target URL is set', text: channels.map(([c]) => c).join(', '), to: `script/${channels[0][0]}` });
  }

  if (!wraps && bps.length) {
    const idle = plan.bps.filter((b) => !b.vus);
    out.push(!plan.vus ? { ok: false, title: 'Number of VUs not set', text: 'Set the allocation or total VUs', to: `scenario/${detail.name}` }
      : idle.length ? { ok: null, title: 'Some BPs get no VUs', text: idle.map((b) => b.name).join(', '), to: `scenario/${detail.name}` }
        : { ok: true, title: 'Load is configured', text: `${plural(plan.vus, 'VU')}, ${fmtMinutes(plan.minutes)}${plan.rate > 0 ? `, target ${fmtRate(plan.rate)}` : ''}`, to: `scenario/${detail.name}` });
  }
  const limits = testhit ? [] : Object.keys(detail.sla || {});
  if (limits.length) {
    const names = new Set(bps.flatMap((b) => b.transactions)), gone = limits.filter((n) => !names.has(n)), open = [...names].filter((n) => !limits.includes(n)).length;
    out.push(gone.length ? { ok: null, title: 'SLA without a transaction', text: `Not found in the scripts: ${gone.slice(0, 3).join(', ')}${gone.length > 3 ? `, and ${gone.length - 3} more` : ''}`, to: `scenario/${detail.name}` }
      : { ok: true, title: 'SLA is set', text: `${plural(limits.length, 'transaction')} with limits${open ? `, ${open} without` : ''}`, to: `scenario/${detail.name}` });
  }
  out.push(k6 ? { ok: true, title: 'k6 found', text: 'in the bin folder' } : { ok: false, title: 'k6 not found', text: 'Download k6 and place k6.exe in the bin folder' });
  return out;
}
const MARK = { true: ['check', 'text-good', 'Ready'], false: ['x', 'text-bad', 'Not ready'], null: ['warn', 'text-warn', 'Needs attention'] };

/* Before starting: choose a mode, see the load, and check what would make the test fail. */
export function RunReady({ tabs, active, go, name, detail, loaded, busy, results, options, setOptions, request, onStart, onQueue }) {
  const [scheduling, setScheduling] = React.useState(false);
  const [check, setCheck] = React.useState(null);
  const error = useStore(run, (s) => (s.info ? '' : s.error));
  const starting = useStore(run, (s) => s.status !== 'idle' && !s.info) && busy;
  const rev = useStore(system, (s) => s.rev), blocker = useBlocker(), waiting = useStore(system, (s) => s.queue.filter((j) => !j.error).length);
  const [queued, setQueued] = React.useState(null);   // { tone, text }
  const toQueue = () => onQueue().then(() => setQueued({ tone: 'good', text: `${name} is queued and will start automatically when its turn comes. Its position is shown under Queue, on the left.` }), (e) => setQueued({ tone: 'bad', text: e.message }));
  React.useEffect(() => { setQueued(null); }, [name]);
  const set = (key, value) => setOptions((o) => ({ ...o, [key]: value }));
  const { mode } = options, testhit = mode === 'testhit', spike = mode === 'spike';

  React.useEffect(() => {
    if (!active) return undefined;
    system.set({ path: `workspace/scenarios/${name}.js` });
    let alive = true;
    const load = () => getJson(`/api/scenarios/${encodeURIComponent(name)}/check`).then((c) => alive && setCheck({ name, ...c })).catch(() => {});
    load();
    window.addEventListener('focus', load);
    return () => { alive = false; window.removeEventListener('focus', load); };
  }, [active, name, rev]);

  if (!detail) return <Main tabs={tabs}>{loaded ? <Empty title={`Scenario ${name} does not exist`}>It may have been deleted or renamed.</Empty> : null}</Main>;
  const plan = loadPlan(detail, mode, { vus: spike ? Number(options.vus) || 0 : 0, iterations: Number(options.iterations) || 1 });
  const checks = check?.name === name ? buildChecks({ check, detail, plan, mode }) : [];
  const good = checks.filter((c) => c.ok).length;
  const last = results.find((r) => r.scenario === name && r.summary && !r.running);
  const command = ['k6perf run', `-Scenario ${name}`, `-Mode ${mode}`, testhit && Number(options.iterations) > 1 && `-Iterations ${options.iterations}`, spike && `-Vus ${options.vus}`,
    options.debug && '-Debug', options.webdash && '-Dashboard', options.csv && '-Csv', options.prometheus && '-Prometheus'].filter(Boolean).join(' ');

  return (
    <Main tabs={tabs} className="grid grid-rows-[auto_minmax(0,1fr)_auto] gap-px" actions={(
      <>
        {blocker && !starting && <span className="max-w-[320px] truncate text-muted" title={blocker}>{blocker}</span>}
        <button type="button" className={BTN_QUIET} onClick={() => go(`scenario/${name}`)}><Icon name="load" />Edit scenario</button>
        <button type="button" className={BTN_OUTLINE} onClick={() => setScheduling(true)} title="Start at a set time, once or repeatedly"><Icon name="calendar" size={14} />Schedule</button>
        {!starting && (blocker || waiting > 0)
          ? <button type="button" className={BTN} onClick={toQueue} disabled={check?.k6 === false} title="Start automatically after the earlier tests finish"><Icon name="clock" size={14} />Add to queue {mode}</button>
          : <button type="button" className={BTN} onClick={onStart} disabled={busy || check?.k6 === false}><Icon name="play" size={14} />{starting ? 'Starting…' : `Run ${mode}`}</button>}
      </>
    )}>
      <Messages>{error && <Notice>{error}</Notice>}{queued && <Notice tone={queued.tone} onClose={() => setQueued(null)}>{queued.text}</Notice>}</Messages>
      {scheduling && <ScheduleDialog request={request()} summary={testhit ? `testhit, ${plural(plan.iterations, 'iteration')}` : `${mode}, ${plural(plan.vus, 'VU')}, ${fmtMinutes(plan.minutes)}`} onClose={() => setScheduling(false)} onDone={(text) => { setScheduling(false); setQueued({ tone: 'good', text }); }} />}
      <div className="grid grid-cols-[minmax(0,1fr)_minmax(300px,30%)] gap-px min-h-0">
        <div className="grid grid-rows-[auto_minmax(190px,1fr)_auto] gap-px min-h-0 overflow-auto scroll-thin">
          <Panel title="Test mode">
            <div role="radiogroup" aria-label="Test mode" className="grid grid-cols-4 gap-px bg-border-soft">
              {MODES.map(([id, text]) => (
                <label key={id} className={cx('flex items-start gap-3 py-3 px-3.5 cursor-pointer has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:-outline-offset-2 has-[:focus-visible]:outline-accent', mode === id ? 'bg-accent-soft' : 'bg-surface hover:bg-surface-2')}>
                  <input type="radio" name={`mode-${name}`} className="m-0 mt-0.5 w-4 h-4 shrink-0 accent-accent" checked={mode === id} onChange={() => set('mode', id)} />
                  <span><span className="block mb-0.5 text-[15px] font-semibold text-head">{id}</span><span className={cx('block text-[12.5px]', mode === id ? 'text-text' : 'text-muted')}>{text}</span></span>
                </label>
              ))}
            </div>
          </Panel>
          {testhit ? (
            <Panel title="What will run">
              <div className="grid content-start gap-4 p-3.5">
                <UnitInput label="Repeat" unit="times" min="1" step="1" className="w-[150px]" value={options.iterations} onChange={(e) => set('iterations', e.target.value)} />
                <ol aria-label="BP order" className="m-0 p-0 list-none flex flex-wrap items-center gap-2">
                  {detail.bps.map((b, i) => <li key={i} className="flex items-center gap-2">{i > 0 && <span className="flex -rotate-90 text-muted"><Icon name="down" size={14} /></span>}<span className="py-1.5 px-2.5 rounded border border-border text-head">{b.name}</span></li>)}
                </ol>
                <p className="m-0 text-muted">1 VU runs every BP one by one, without load. The VU allocation in the scenario is not used.</p>
              </div>
            </Panel>
          ) : (
            <Panel title="Load that will run" bodyClass="grid grid-rows-[auto_minmax(0,1fr)]" actions={plan.minutes > 0 && <LoadSummary plan={plan} />}>
              {spike ? <div className="flex items-end gap-3 pt-3 px-3.5"><UnitInput label="Number of VUs" unit="VU" min="1" step="1" className="w-[150px]" value={options.vus} onChange={(e) => set('vus', e.target.value)} /><span className="pb-2 text-muted">Each VU runs every BP in order.</span></div> : <span />}
              {plan.minutes > 0 ? <LoadChart plan={plan} /> : <p className="m-0 p-3.5 text-muted">The number of VUs in this scenario could not be read, so its load shape cannot be drawn.</p>}
            </Panel>
          )}
          <Panel title="Options">
            <div className="grid grid-cols-2 gap-x-6 gap-y-3 p-3.5">
              {FLAGS.map(([key, label, hint]) => (
                <label key={key} className="flex items-start gap-2.5 cursor-pointer">
                  <input type="checkbox" className="m-0 mt-px w-4 h-4 shrink-0 accent-accent" checked={options[key]} onChange={(e) => set(key, e.target.checked)} />
                  <span><span className="block font-medium text-head">{label}</span><span className="block text-[12.5px] text-muted">{hint}</span></span>
                </label>
              ))}
              <label className={cx(LABEL, 'col-span-2 !grid-cols-[auto_minmax(0,1fr)] !gap-3 items-center')}>Report tags<input className={cx(INPUT, '!h-[30px]')} value={options.tags} placeholder="env=staging,build=123" onChange={(e) => set('tags', e.target.value)} /></label>
              {options.debug && !testhit && <Notice tone="warn" className="col-span-2">Debug prints the content of every request. Under heavy load the log becomes very large and affects the results.</Notice>}
            </div>
          </Panel>
        </div>
        <Panel title="Ready to run" actions={checks.length > 0 && <span className={cx('font-semibold', good === checks.length ? 'text-good' : 'text-warn')}>{good} of {checks.length}</span>}>
          <ul className="m-0 p-0 list-none">
            {checks.map((c) => {
              const [icon, color, label] = MARK[c.ok];
              return (
                <li key={c.title} className="flex items-center gap-[11px] py-[9px] px-3.5 border-b border-border-soft">
                  <span className={cx('flex', color)} title={label}><Icon name={icon} size={17} width={2.2} /></span>
                  <span className="flex-1 min-w-0"><span className="block font-medium text-head">{c.title}</span><span className="block text-[12.5px] text-muted break-words">{c.text}</span></span>
                  {c.to && <Link to={c.to} go={go} className="font-medium text-accent no-underline hover:underline">{c.link || (c.ok ? 'Open' : 'Fix')}</Link>}
                </li>
              );
            })}
          </ul>
          {last && (
            <div className="grid gap-1 p-3.5">
              <Link to={`analysis/${resultId(last)}`} go={go} className="font-semibold text-head no-underline hover:underline">Last run {fmtDay(last.mtime)}{last.summary.by && ` by ${last.summary.by.name}`}</Link>
              <span className="text-muted">{last.mode}, p95 {fmtMs(last.summary.p95)}, {fmtPct(last.summary.errorPct)} of requests failed</span>
              <SlaBadge passed={last.summary.slaPassed} prefix />
            </div>
          )}
        </Panel>
      </div>
      <Dock label="Command" height={92} shut tabs={[['cmd', 'The same command in the terminal']]} value="cmd" onChange={() => {}} actions={<CopyButton text={command} />}>
        <pre tabIndex={0} className="m-0 py-3.5 px-3.5 font-mono text-[13px] text-head whitespace-pre-wrap">{command}{options.tags.trim() && <span className="text-muted font-sans">   (report tags are only sent from here)</span>}</pre>
      </Dock>
    </Main>
  );
}
