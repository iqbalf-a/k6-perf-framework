import React from 'react';
import { cleanScenarioName, generateScenarioSource, loadPlan, parseScenarioSource } from '../../shared/scenario.js';
import { getJson, postJson } from '../lib/api.js';
import { fmtMinutes, plural } from '../lib/format.js';
import { addBp, emptyForm, formFromDetail, setByRate, setGroup, setOwn, switchMode, toScenario, validateScenario } from '../lib/scenarioForm.js';
import { moduleError } from '../lib/scriptTemplate.js';
import { createStore, useStore } from '../lib/store.js';
import { BTN, BTN_GHOST, BTN_ICON, BTN_OUTLINE, BTN_QUIET, CODE_BLOCK, cx, INPUT, LABEL, SELECT } from '../lib/ui.js';
import { useFileDoc, useSaveKey } from '../lib/useFileDoc.js';
import { useScenarios, useTabs } from '../lib/useTabs.js';
import { CodeArea } from '../components/CodeEditor.jsx';
import { Icon } from '../components/Icon.jsx';
import { ScenarioItems, useRunning } from '../components/Lists.jsx';
import { useTrash } from '../components/Trash.jsx';
import { LoadChart } from '../components/LoadChart.jsx';
import { BpTable, Phases } from '../components/ScenarioForm.jsx';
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

  const { loadConfig: lc, own, byRate } = form, group = form.mode === 'group', turn = Math.min(picked, form.bps.length - 1);
  const limits = Object.keys(form.sla).length;
  const plan = loadPlan(detail, 'loadtest');
  // Transactions per second at the target rate. about = depends on the data, or a script cannot be read.
  const tpsOf = (b, i) => { const per = catalog.find((c) => c.fn === b.fn && c.importPath === b.importPath)?.perIteration, rate = plan.bps[i]?.rate; return rate && per ? { value: rate * per.count, about: !per.exact } : null; };
  const tps = byRate ? form.bps.map(tpsOf) : [];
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
          <Panel title="BPs to run" bodyClass="overflow-auto scroll-thin max-h-[42vh]" actions={(
            <>
              <span className="text-muted whitespace-nowrap">Scenario type</span>
              <Segmented label="Scenario type" value={group} options={[[false, 'Per BP', 'Every BP has its own VUs and its own ramp-up'], [true, 'Group', 'One group of VUs and one ramp-up for all BPs: a VU takes the next BP after every iteration']]} onChange={(v) => update('', setGroup(form, v, group ? [] : plan.bps.map((b) => b.vus)))} />
              {!group && (
                <>
                  <span className="pl-2 text-muted whitespace-nowrap">Set VUs by</span>
                  <Segmented label="Set VUs by" value={form.mode} options={[['users', 'Number', 'Number of VUs per BP'], ['percent', 'Percentage', 'Share of the total VUs']]} onChange={(m) => update('', switchMode(form, m))} />
                  <span className="pl-2 text-muted whitespace-nowrap">Set pace by</span>
                  <Segmented label="Set pace by" value={byRate} options={[[false, 'Pacing', 'Time between two iterations of one VU'], [true, 'Target rate', 'Iterations of all VUs of a BP together, for example 300 per minute']]} onChange={(v) => update('', setByRate(form, v, plan.bps.map((b) => b.vus)))} />
                </>
              )}
            </>
          )}>
            <BpTable {...{ form, plan, tps, go, setBp }} turn={lower === 'load' ? turn : null} setTotal={(v) => setLc('totalVus', v)} onSchedule={(i) => { setPicked(i); setLower('load'); }}
              onAdd={() => setAdding(true)} onRemove={(b) => update('', { ...form, bps: form.bps.filter((x) => x !== b) })} />
          </Panel>
          <div className="grid grid-rows-[38px_minmax(0,1fr)] gap-px min-h-0">
            <div className="flex items-center gap-3 px-3.5 bg-surface">
              <Tabs label="Scenario settings" height={38} tabs={[['load', 'Load over time'], ['sla', limits ? `SLA ${limits}` : 'SLA']]} value={lower} onChange={setLower} />
              {lower === 'load' && plan.minutes > 0 && <span className="pl-3 text-muted truncate" title="testhit and spike do not use the load over time"><strong className="font-semibold text-head">{fmtMinutes(plan.minutes)}</strong>, peak <strong className="font-semibold text-head">{plural(plan.vus, 'VU')}</strong>, in loadtest and stress modes</span>}
              <span className="flex-1" />
              {lower === 'load' ? (
                <>
                  {own && form.bps[turn] && <><span className="text-muted">Editing</span><select aria-label="BP" className={cx(SELECT, '!h-7 !w-[190px]')} value={turn} onChange={(e) => setPicked(Number(e.target.value))}>{form.bps.map((b, i) => <option key={b.key} value={i}>{b.name}</option>)}</select></>}
                  {!group && !own && <><span className="text-muted">One ramp-up, divided over the BPs</span><button type="button" className={cx(BTN_OUTLINE, '!h-[26px] !px-2.5 !text-[13px]')} onClick={() => { setPicked(0); update('', setOwn(form, true)); }}>Set per BP</button></>}
                </>
              ) : <span className="text-muted truncate">A test passes when every transaction stays within its limits. Empty = no limit.</span>}
            </div>
            {lower === 'sla' ? <div className="bg-surface min-h-0"><SlaTable bps={form.bps} sla={form.sla} active={active} onChange={(sla, key) => update(key, { ...form, sla })} /></div> : (
              <div className="grid grid-rows-[auto_minmax(0,1fr)] gap-px min-h-0">
                {own
                  ? form.bps[turn] ? <Phases key={turn} own value={form.bps[turn].schedule} onChange={(key, v) => setBp(turn, 'schedule', { ...form.bps[turn].schedule, [key]: v }, `${turn}.schedule.${key}`)} /> : <span />
                  : <Phases value={lc} shared={form.bps.length > 1} onChange={setLc} times={{ up: plan.rampMinutes, down: plan.minutes - plan.rampMinutes - plan.holdMinutes }} />}
                <div className="bg-surface min-h-0">{plan.minutes > 0 ? <LoadChart plan={plan} picked={own ? turn : undefined} legend={false} /> : <p className="m-0 p-3.5 text-muted">{form.bps.length === 0 ? 'Add a BP first.' : 'Set the number of VUs to see the load shape.'}</p>}</div>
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
