import React from 'react';
import { cleanScenarioName, generateScenarioSource, loadPlan, parseScenarioSource } from '../../shared/scenario.js';
import { getJson, postJson } from '../lib/api.js';
import { fmt2, fmtClock, fmtMinutes, fmtN, fmtRate, plural } from '../lib/format.js';
import { addBp, emptyForm, folderOf, formFromDetail, RATE_UNITS, setByRate, setOwn, sum, switchMode, toScenario, validateScenario } from '../lib/scenarioForm.js';
import { moduleError } from '../lib/scriptTemplate.js';
import { createStore, useStore } from '../lib/store.js';
import { BTN, BTN_GHOST, BTN_ICON, BTN_OUTLINE, BTN_QUIET, CODE_BLOCK, cx, INPUT, LABEL, SELECT } from '../lib/ui.js';
import { useFileDoc, useSaveKey } from '../lib/useFileDoc.js';
import { useScenarios, useTabs } from '../lib/useTabs.js';
import { CodeArea } from '../components/CodeEditor.jsx';
import { Icon } from '../components/Icon.jsx';
import { ScenarioItems, useRunning } from '../components/Lists.jsx';
import { useTrash } from '../components/Trash.jsx';
import { LoadChart, LoadSummary } from '../components/LoadChart.jsx';
import { SlaTable } from '../components/SlaTable.jsx';
import { CopyButton, Dock, Empty, FormDialog, Link, Main, Messages, Modal, Notice, Panel, Segmented, SideFilter, SideGroup, Tabs, TextInput, UnitInput, Workspace } from '../components/common.jsx';

// Other modules request a new scenario with newScenario.set({ at: Date.now() }).
export const newScenario = createStore({ at: 0 });

export function ScenarioModule({ active, path, go }) {
  const { list, error, reload } = useScenarios(active);
  const [creating, setCreating] = React.useState(null);   // { copy: code, from } or {}
  const [filter, setFilter] = React.useState('');
  const { tabs, current, patch, open, drop, bar } = useTabs({ module: 'scenario', path: path.join('/'), active, go, fallback: list?.[0]?.name });
  const trash = useTrash({ module: 'scenario', kinds: ['scenario'], active, tabs, drop, go, onChange: reload });
  const running = useRunning();
  const items = bar((t) => ({ icon: 'load', live: t.path === running }));
  const asked = useStore(newScenario).at, seen = React.useRef(0);
  React.useEffect(() => { if (active && asked > seen.current) { seen.current = asked; setCreating({}); } }, [asked, active]);

  const create = (form) => {
    const name = form.get('name').trim();
    if (!name || cleanScenarioName(name) !== name) throw new Error('Names may only contain letters, digits, periods, _ and -.');
    if (list?.some((s) => s.name === name) || tabs.some((t) => t.path === name)) throw new Error(`${name} already exists.`);
    const code = creating.copy ?? generateScenarioSource(toScenario(emptyForm()));
    setCreating(null); open({ path: name, fresh: code });
  };
  const unsaved = tabs.filter((t) => t.fresh && !list?.some((s) => s.name === t.path)).map((t) => ({ name: t.path, bps: [], fresh: true }));
  const shown = [...unsaved, ...(list || [])].filter((s) => s.name.toLowerCase().includes(filter.trim().toLowerCase()));

  return (
    <Workspace label="Scenario list" side={(
      <>
        <SideGroup title="Scenarios" add="New scenario" onAdd={() => setCreating({})} />
        {list?.length > 10 && <SideFilter label="Search scenarios" value={filter} onChange={setFilter} />}
        <div className="flex-1 min-h-0 overflow-auto scroll-thin pb-3">
          {error && <Notice className="mx-2">{error}</Notice>}
          <ScenarioItems list={shown} module="scenario" current={current?.path} go={go} dirty={(name) => tabs.some((t) => t.dirty && t.path === name)} onRemove={(name) => trash.ask({ kind: 'scenario', name })} />
        </div>
        {trash.footer}
      </>
    )}>
      {tabs.map((t) => (
        <div key={t.id} hidden={t !== current} className="h-full">
          <ScenarioEditor tabs={items} active={active && t === current} name={t.path} fresh={t.fresh} running={running === t.path} go={go}
            onSaved={reload} onDirty={(dirty) => patch(t.id, { dirty })} onCopy={(copy) => setCreating({ copy, from: t.path })} />
        </div>
      ))}
      {!current && list && (
        <Empty title="Create a scenario" actions={<button type="button" className={BTN} onClick={() => setCreating({})}><Icon name="plus" />New scenario</button>}>
          A scenario defines which scripts run, with how many VUs, and for how long.
        </Empty>
      )}
      {trash.dialog}
      {creating && (
        <FormDialog title={creating.from ? `Copy ${creating.from}` : 'New scenario'} submit="Create" onClose={() => setCreating(null)} onSubmit={create}>
          <TextInput name="name" label="Scenario name" autoFocus defaultValue={creating.from ? `${creating.from}_copy` : ''} placeholder="scenario_project_name" hint="Used as the file name in workspace/scenarios." />
        </FormDialog>
      )}
    </Workspace>
  );
}

const short = (v) => String(+v.toFixed(2)), fmtSeconds = (s) => `${short(s)} s`;
/* The time an iteration may take: one figure, or the range over the BPs with a target rate. */
function pacingText({ bps }) {
  const all = bps.filter((b) => b.rate > 0).map((b) => b.pacing), low = Math.min(...all), high = Math.max(...all);
  return short(low) === short(high) ? fmtSeconds(low) : `${short(low)} to ${fmtSeconds(high)}, depending on the BP`;
}

/* The scenario is written as code; the form is just another way to edit the same code. */
function ScenarioEditor({ tabs, active, name, fresh, running, go, onSaved, onDirty, onCopy }) {
  const [view, setView] = React.useState('form');
  const [form, setForm] = React.useState(emptyForm);
  const [catalog, setCatalog] = React.useState([]);
  const [adding, setAdding] = React.useState(false);
  const [lower, setLower] = React.useState('load');       // 'load' | 'sla'
  const [picked, setPicked] = React.useState(0);          // BP whose schedule is shown
  const [saved, setSaved] = React.useState(null);         // old copy created when saving
  const url = `/api/scenarios/${encodeURIComponent(name)}`;
  const structured = (code) => { const d = parseScenarioSource(code); return d.generated ? toScenario(formFromDetail(d)) : null; };

  const doc = useFileDoc({
    path: `workspace/scenarios/${name}.js`, active, fresh: fresh ?? null, backup: `${name}.js.bak`, onDirty,
    load: () => getJson(`${url}/source`).then((r) => r.code),
    check: (code) => { const s = structured(code); return s ? validateScenario(s) : moduleError(code); },
    store: (code, how) => { const s = structured(code); return s ? postJson(url, { ...s, ...how }) : postJson(`${url}/source`, { code, ...how }); },
    onSaved: (r) => { setSaved(r.backup); onSaved(); },
  });
  const code = doc.text ?? '';
  const detail = React.useMemo(() => parseScenarioSource(code), [code]);
  const original = React.useMemo(() => (doc.disk === null ? null : parseScenarioSource(doc.disk)), [doc.disk]);

  // Code changed outside the form (opened, undone, typed): the form follows.
  const written = React.useRef(null);
  React.useEffect(() => { if (code !== written.current) { written.current = code; setForm(formFromDetail(detail)); } }, [code, detail]);
  const field = React.useRef('');
  const update = (key, next) => {
    setForm(next);
    written.current = generateScenarioSource(toScenario(next));
    doc.change(written.current, { step: field.current !== key || !key });   // typing in one field = one Undo step
    field.current = key;
  };
  const setBp = (i, key, value, field = `${i}.${key}`) => update(['rampType', 'downType'].some((k) => field.endsWith(k)) ? '' : field, { ...form, bps: form.bps.map((b, k) => (k === i ? { ...b, [key]: value } : b)) });
  const setLc = (key, value) => update(key, { ...form, loadConfig: { ...form.loadConfig, [key]: value } });

  const save = async () => {
    // Rewriting a hand-written file from the form drops its comments & extra code.
    if (doc.dirty && original && !original.generated && detail.generated && !window.confirm(`${name}.js was written by hand. Its comments and extra code will not be rewritten; the previous content is saved as ${name}.js.bak.\n\nRewrite this file?`)) return null;
    return doc.save();
  };
  useSaveKey(active, save);
  React.useEffect(() => { if (active) getJson('/api/bp-catalog').then((d) => setCatalog(d.catalog)).catch(() => {}); }, [active]);
  const toRun = async () => { if (!doc.dirty || await save()) go(`run/${name}`); };

  const percent = form.mode === 'percent', { loadConfig: lc, own, byRate } = form, turn = Math.min(picked, form.bps.length - 1);
  const limits = Object.keys(form.sla).length;
  const plan = loadPlan(detail, 'loadtest');
  // Transactions per second at the target rate. about = depends on the data, or a script cannot be read.
  const tpsOf = (b, i) => { const per = catalog.find((c) => c.fn === b.fn && c.importPath === b.importPath)?.perIteration, rate = plan.bps[i]?.rate; return rate && per ? { value: rate * per.count, about: !per.exact } : null; };
  const tps = byRate ? form.bps.map(tpsOf) : [], known = tps.filter(Boolean);
  const total = percent ? sum(form.bps.map((b) => b.value)) : 0;
  const readable = detail.bps.length > 0 || detail.generated;
  const [head, tail] = code.split(/\n(?=const loadConfig = \{)/);

  if (doc.missing) return <Main tabs={tabs}><Empty title={`Cannot open scenario ${name}`}>{doc.missing}</Empty></Main>;
  return (
    <Main tabs={tabs} className={cx('grid gap-px', view === 'form' ? 'grid-rows-[auto_auto_minmax(0,1fr)_auto]' : 'grid-rows-[auto_minmax(0,1fr)]')} actions={(
      <>
        <button type="button" className={BTN_ICON} aria-label="Undo" title="Undo the last change" onClick={() => { field.current = ''; doc.undo(); }} disabled={!doc.past.length}><Icon name="undo" size={16} /></button>
        <Segmented label="View" value={view} options={[['form', 'Form'], ['code', 'Code']]} onChange={setView} />
        <button type="button" className={BTN_QUIET} onClick={() => onCopy(code)} disabled={doc.text === null}><Icon name="copy" />Copy to new scenario</button>
        <button type="button" className={BTN_OUTLINE} onClick={save} disabled={doc.saving || !doc.dirty} title="Ctrl+S"><Icon name="save" />{doc.saving ? 'Saving…' : 'Save'}</button>
        <button type="button" className={BTN} onClick={toRun} disabled={doc.text === null || doc.saving} title="Choose a mode and start the test in the Run module"><Icon name="play" size={14} />{running ? 'View in Run' : 'Run'}</button>
      </>
    )}>
      <Messages>
        {doc.message && <Notice tone={doc.message.tone} onClose={() => doc.setMessage(null)}>{doc.message.text}</Notice>}
        {saved && !doc.dirty && <Notice tone="good" onClose={() => setSaved(null)}>Saved. Previous content: {saved}.</Notice>}
        {running && <Notice tone="warn">This scenario is currently running. Changes apply to the next test.</Notice>}
        {view === 'form' && readable && original && !original.generated && (
          <Notice tone="warn">This file was written by hand. Editing it in the form rewrites all of its content without comments and extra code{original.unparsed > 0 && `, and without ${plural(original.unparsed, 'BP')} that the form could not read`}. Use the Code view to keep the content.</Notice>
        )}
      </Messages>
      {view === 'code' && <CodeArea label="Scenario code" value={code} onChange={(v) => doc.change(v, { step: false })} error={doc.text !== null && !doc.message && moduleError(code)} />}
      {view === 'form' && !readable && (
        <Empty title={doc.text === null ? 'Opening…' : 'This scenario can only be viewed as code'} actions={doc.text !== null && <button type="button" className={BTN_OUTLINE} onClick={() => setView('code')}>Open Code view</button>}>
          {doc.text !== null && 'Its BP list is written in a way the form cannot read. The test can still run as usual.'}
        </Empty>
      )}
      {view === 'form' && readable && (
        <>
          <Panel title="BPs to run" bodyClass="overflow-auto scroll-thin max-h-[34vh]" actions={(
            <>
              {percent && form.bps.length > 0 && <span className={cx('tabular-nums whitespace-nowrap', total === 100 ? 'text-good' : 'text-warn')}>Total {total}%{total !== 100 && ', split as a ratio'}</span>}
              <span className="text-muted whitespace-nowrap">Pace</span>
              <Segmented label="Pace" value={byRate} options={[[false, 'Pacing', 'Time between two iterations of one VU'], [true, 'Target rate', 'Iterations of all VUs of a BP together, for example 300 per minute']]} onChange={(v) => update('', setByRate(form, v, plan.bps.map((b) => b.vus)))} />
              <span className="text-muted whitespace-nowrap">VU allocation</span>
              <Segmented label="VU allocation" value={form.mode} options={[['percent', 'Percentage', 'Share of the total VUs'], ['users', 'Fixed number', 'Number of VUs per BP']]} onChange={(m) => update('', switchMode(form, m))} />
            </>
          )}>
            <table className="grid-table">
              <thead><tr><th className="l">BP</th><th className="l">Channel</th><th className="l w-[150px]">{percent ? 'Share' : 'Count'}</th><th>VUs</th><th className="l w-[150px]" title="Pause after the BP finishes">Think time</th>{byRate
                ? <><th className="l w-[225px]" title="Iterations of all VUs of this BP together, in loadtest and stress modes. Empty = as fast as possible.">Target rate</th><th title="Transactions per second at the target rate">TPS</th></>
                : <th className="l w-[150px]" title="From the start of one iteration to the start of the next, in loadtest and stress modes. Empty = the next iteration starts right away.">Pacing</th>}{own && <th className="l w-[140px]">Schedule</th>}<th className="w-12"><span className="sr-only">Delete</span></th></tr></thead>
              <tbody>
                {form.bps.map((b, i) => {
                  const folder = folderOf(b.importPath), vus = plan.bps[i]?.vus ?? 0;
                  return (
                    <tr key={b.key}>
                      <th scope="row">{folder ? <Link to={`script/${folder}`} go={go} title={`Open ${b.fn}`} className="text-head no-underline hover:underline">{b.name}</Link> : b.name}</th>
                      <td className="l text-muted">{folder.split('/')[0] || '-'}</td>
                      <td className="l"><UnitInput className="bare" height={30} label={`${percent ? 'Share' : 'Number of VUs'} ${b.name}`} unit={percent ? '%' : 'VU'} step={percent ? 'any' : 1} value={b.value} onChange={(e) => setBp(i, 'value', e.target.value)} /></td>
                      <td className={cx('font-semibold', vus ? 'text-head' : 'text-warn')} title={vus ? undefined : 'This BP gets no VUs'}>{vus}</td>
                      <td className="l"><UnitInput className="bare" height={30} label={`Think time ${b.name}`} unit="seconds" value={b.thinkTime} onChange={(e) => setBp(i, 'thinkTime', e.target.value)} /></td>
                      {byRate ? (
                        <>
                          <td className="l" title={plan.bps[i]?.rate ? `Each of the ${vus} VUs starts an iteration every ${fmtSeconds(plan.bps[i].pacing)}. An iteration that takes longer needs more VUs.` : undefined}>
                            <span className="flex gap-1.5"><input type="number" min="0" step="any" aria-label={`Target rate ${b.name}`} placeholder="none" className={cx(INPUT, '!h-[30px] !w-[84px] tabular-nums [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none')} value={b.rate} onChange={(e) => setBp(i, 'rate', e.target.value)} />
                              <select aria-label={`Unit of the target rate ${b.name}`} className={cx(SELECT, '!h-[30px] !w-[112px] shrink-0 !px-1.5')} value={b.rateUnit} onChange={(e) => setBp(i, 'rateUnit', e.target.value)}>{RATE_UNITS.map(([v, text]) => <option key={v} value={v}>{text}</option>)}</select></span>
                          </td>
                          <td className="text-muted">{tps[i] ? `${tps[i].about ? '±' : ''}${fmt2(tps[i].value)}` : '-'}</td>
                        </>
                      ) : <td className="l" title={b.pacing > 0 ? `At most ${fmtN(Math.round((vus * 3600) / b.pacing))} iterations per hour with ${plural(vus, 'VU')}` : undefined}><UnitInput className="bare" height={30} label={`Pacing ${b.name}`} unit="seconds" placeholder="none" value={b.pacing} onChange={(e) => setBp(i, 'pacing', e.target.value)} /></td>}
                      {own && <td className="l"><button type="button" aria-pressed={i === turn} title={`Edit the schedule of ${b.name}`} className={cx('h-[30px] px-2.5 rounded border tabular-nums', i === turn && lower === 'load' ? 'border-accent bg-accent-soft text-head font-semibold' : 'border-border bg-transparent text-text hover:bg-surface-2')} onClick={() => { setPicked(i); setLower('load'); }}>{vus ? `${fmtClock(plan.bps[i].start * 60)} to ${fmtClock((plan.bps[i].start + plan.bps[i].minutes) * 60)}` : 'No VUs'}</button></td>}
                      <td><button type="button" className={cx(BTN_ICON, 'hover:!text-bad')} aria-label={`Delete ${b.name}`} title={`Delete ${b.name}`} onClick={() => update('', { ...form, bps: form.bps.filter((x) => x !== b) })}><Icon name="trash" /></button></td>
                    </tr>
                  );
                })}
                <tr><td colSpan="9" className="l !py-2.5"><span className="flex items-center gap-4"><button type="button" className={BTN_OUTLINE} onClick={() => setAdding(true)}><Icon name="plus" size={14} />Add BP</button>
                  {plan.rate > 0 && <span className="text-muted">Target at the peak: {fmtRate(plan.rate)}{known.length > 0 && <>, {known.some((t) => t.about) && 'about '}<strong className="font-semibold text-head">{fmt2(known.reduce((n, t) => n + t.value, 0))} TPS</strong></>}. An iteration must finish within {pacingText(plan)}, otherwise add VUs.</span>}</span></td></tr>
              </tbody>
            </table>
          </Panel>
          <div className="grid grid-rows-[34px_minmax(0,1fr)] gap-px min-h-0">
            <div className="flex items-center gap-3 px-3.5 bg-surface">
              <Tabs label="Scenario settings" tabs={[['load', 'Load'], ['sla', limits ? `SLA ${limits}` : 'SLA']]} value={lower} onChange={setLower} />
              <span className="flex-1" />
              {lower === 'load' ? plan.minutes > 0 && <LoadSummary plan={plan} /> : <span className="text-muted truncate">A test passes when every transaction stays within its limits. Empty = no limit.</span>}
            </div>
            {lower === 'sla' ? <div className="bg-surface min-h-0"><SlaTable bps={form.bps} sla={form.sla} active={active} onChange={(sla, key) => update(key, { ...form, sla })} /></div> : (
              <div className="grid grid-cols-[minmax(0,1fr)_330px] gap-px min-h-0">
                <div className="bg-surface min-h-0">{plan.minutes > 0 ? <LoadChart plan={plan} /> : <p className="m-0 p-3.5 text-muted">{form.bps.length === 0 ? 'Add a BP first.' : 'Set the number of VUs to see the load shape.'}</p>}</div>
                <div className="grid content-start gap-2.5 py-2.5 px-3.5 bg-surface overflow-auto scroll-thin">
                  {percent && <UnitInput label="Total VUs" unit="VU" min="1" step="1" value={lc.totalVus} onChange={(e) => setLc('totalVus', e.target.value)} />}
                  <div className="flex items-center justify-between gap-2 text-[12.5px] text-muted">Schedule
                    <Segmented label="Schedule" value={own} options={[[false, 'Same for all BPs', 'All BPs ramp up together'], [true, 'Per BP', 'Each BP starts, ramps up, and stops on its own']]} onChange={(v) => { setPicked(0); update('', setOwn(form, v)); }} />
                  </div>
                  {own && form.bps[turn] && (
                    <label className={LABEL}>BP
                      <select aria-label="BP" className={SELECT} value={turn} onChange={(e) => setPicked(Number(e.target.value))}>{form.bps.map((b, i) => <option key={b.key} value={i}>{b.name}</option>)}</select>
                    </label>
                  )}
                  {own
                    ? form.bps[turn] && <Timing key={turn} own value={form.bps[turn].schedule} onChange={(key, v) => setBp(turn, 'schedule', { ...form.bps[turn].schedule, [key]: v }, `${turn}.schedule.${key}`)} />
                    : <Timing value={lc} onChange={setLc} />}
                  <p className="m-0 pt-2.5 border-t border-border text-[12.5px] text-muted">Applies to loadtest and stress modes.{plan.minutes > 0 && ` Total ${fmtMinutes(plan.minutes)}.`}</p>
                </div>
              </div>
            )}
          </div>
          <Dock label="Code" height="24vh" shut tabs={[['code', doc.dirty ? 'Code to be written' : 'File content']]} value="code" onChange={() => {}} actions={<><CopyButton text={code} /><button type="button" className={BTN_GHOST} onClick={() => setView('code')}><Icon name="code" size={14} />Edit code</button></>}>
            <div className={cx('grid h-full min-h-0 divide-x divide-border-soft', tail && 'grid-cols-2')}>
              <pre tabIndex={0} aria-label="BP list in code" className={cx(CODE_BLOCK, 'py-2 px-3.5 text-head')}>{detail.generated ? head.replace(/^(?:\/\/.*\n)+/, '') : head}</pre>
              {tail && <pre tabIndex={0} aria-label="Load settings in code" className={cx(CODE_BLOCK, 'py-2 px-3.5 text-head')}>{tail}</pre>}
            </div>
          </Dock>
        </>
      )}
      {adding && <PickBp catalog={catalog} used={form.bps} onClose={() => setAdding(false)} onPick={(c) => { setAdding(false); update('', addBp(form, c)); }} />}
    </Main>
  );
}

/* Ramp up, hold, and ramp down. own = of one BP, which may also start later. */
function Timing({ value, onChange, own = false }) {
  const field = (key, label, unit, props) => <UnitInput label={label} unit={unit} value={value[key]} onChange={(e) => onChange(key, e.target.value)} {...props} />;
  const type = (key, label, options) => <div className="flex items-center justify-between gap-2 text-[12.5px] text-muted">{label}<Segmented label={label} value={value[key]} options={options} onChange={(v) => onChange(key, v)} /></div>;
  const step = (stepKey, intervalKey, verb) => <div className="grid grid-cols-2 gap-2.5">{field(stepKey, verb, 'VU', { min: 1, step: 1 })}{field(intervalKey, 'Every', 'minutes')}</div>;
  return (
    <>
      {type('rampType', 'Start', [['stepped', 'Gradual', 'Add a number of VUs at each interval'], ['simultaneous', 'All at once', 'All VUs start together']])}
      {value.rampType === 'stepped' && step('rampStep', 'rampInterval', 'Add')}
      <div className={cx(own && 'grid grid-cols-2 gap-2.5')}>{own && field('startAfter', 'Start after', 'minutes')}{field('holdDuration', 'Hold at peak', 'minutes')}</div>
      {type('downType', 'Stop', [['stepped', 'Gradual', 'Stop a number of VUs at each interval'], ['simultaneous', 'All at once', 'All VUs stop together']])}
      {value.downType === 'stepped' && step('rampDownStep', 'rampDownInterval', 'Remove')}
    </>
  );
}

function PickBp({ catalog, used, onPick, onClose }) {
  const [query, setQuery] = React.useState('');
  const q = query.trim().toLowerCase();
  const shown = catalog.filter((c) => `${c.channel}/${c.bp} ${c.fn}`.toLowerCase().includes(q)).sort((a, b) => (a.channel === '_template') - (b.channel === '_template'));
  return (
    <Modal label="Add a BP" onClose={onClose} className="w-[520px]">
      <div className="grid gap-3 p-4 border-b border-border">
        <h2 className="m-0 text-[16px] font-semibold text-head">Add BP</h2>
        <input autoFocus type="search" aria-label="Search BPs" placeholder="Search by BP name or channel" className={INPUT} value={query} onChange={(e) => setQuery(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && shown[0]) onPick(shown[0]); }} />
      </div>
      <ul className="m-0 p-0 list-none max-h-[46vh] overflow-auto scroll-thin">
        {shown.map((c) => (
          <li key={`${c.fn}|${c.importPath}`}>
            <button type="button" onClick={() => onPick(c)} className="flex items-center gap-2.5 w-full min-h-[46px] px-4 border-0 border-b border-solid border-border-soft bg-transparent text-left hover:bg-surface-2 -outline-offset-2">
              <span className="flex text-accent"><Icon name="code" /></span>
              <span className="min-w-0 flex-1"><span className="block text-head truncate">{c.bp}{c.fn !== c.bp && <span className="text-muted">, {c.fn}</span>}</span><span className="block text-[12.5px] text-muted">{c.channel}</span></span>
              {used.some((b) => b.importPath === c.importPath && b.fn === c.fn) && <span className="text-[12.5px] text-muted">already used</span>}
            </button>
          </li>
        ))}
        {shown.length === 0 && <li className="p-4 text-muted">{catalog.length ? 'Not found.' : 'No BP scripts in workspace/scripts yet. Create one in the Script module first.'}</li>}
      </ul>
    </Modal>
  );
}
