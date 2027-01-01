import React from 'react';
import { isBusy } from '../lib/k6Stream.js';
import { inspect } from '../lib/runs.js';
import { useStore } from '../lib/store.js';
import { renameBp } from '../lib/scriptTree.js';
import { toIdent } from '../lib/scriptTemplate.js';
import { BTN, BTN_OUTLINE, INPUT, LABEL } from '../lib/ui.js';
import { rememberScript, recentScripts } from '../lib/recent.js';
import { useList, useTabs } from '../lib/useTabs.js';
import { Icon } from '../components/Icon.jsx';
import { useTrash } from '../components/Trash.jsx';
import { Empty, FormDialog, Link, Notice, SideFilter, SideGroup, SideItem, TextInput, Workspace } from '../components/common.jsx';
import { BpEditor, newScript } from './BpEditor.jsx';
import { ChannelEditor } from './ChannelEditor.jsx';
import { DataEditor } from './DataEditor.jsx';
import { FileView } from './FileView.jsx';
import { TransactionList } from './TransactionList.jsx';

const NAME = /^[A-Za-z0-9_][A-Za-z0-9_-]*$/;
const partsOf = (t) => { const [channel, bp, file] = t.path.split('/'); return { channel, bp, file }; };
const KINDS = ['bp', 'data', 'channel'];
const TRX = '~transactions';                                 // not a valid channel name
const labelOf = (t) => {
  if (t.path === TRX) return 'All transactions';
  const { channel, bp, file } = partsOf(t); return file || bp || channel;
};
const byName = (a, b) => (a.channel === '_template') - (b.channel === '_template') || a.channel.localeCompare(b.channel); // built-in sample at the bottom

/* Everything in workspace/scripts: channel → script → its CSV data. One script, one row; its data
   files are collapsed underneath, following the folder structure on disk.
   path = address segments after /script. Open tabs stay mounted. */
export function ScriptModule({ active, path, go }) {
  const { list: channels, error, reload } = useList('/api/scripts', (d) => d.channels.sort(byName), active);
  const [folds, setFolds] = React.useState({});            // channel or channel/bp → expanded? (user choice)
  const [filter, setFilter] = React.useState('');
  const [creating, setCreating] = React.useState(null);    // { channel, importing, copy }
  const testing = useStore(inspect, (s) => (isBusy(s) ? s.target?.folder : null));

  const channel = path[0] === TRX ? undefined : path[0];
  const { tabs, current, patch, open, rename, drop, bar } = useTabs({ module: 'script', path: path.join('/'), active, go, labelOf });
  const trash = useTrash({ module: 'script', kinds: KINDS, active, tabs, drop, go, onChange: reload });
  const removable = (target) => (target.channel === '_template' ? undefined : () => trash.ask(target));
  const items = bar((t) => { if (t.path === TRX) return { icon: 'list' }; const f = partsOf(t); return { title: t.path, icon: f.file ? 'file' : f.bp ? 'code' : 'folder', live: Boolean(testing) && t.path === testing }; });

  const here = path.length === 2 ? path.join('/') : null;
  React.useEffect(() => { if (active && here && channel !== '_template') rememberScript(here); }, [active, here, channel]);
  const recent = current || !channels ? [] : recentScripts().filter((p) => channels.some((c) => c.bps.some((b) => b.script && `${c.channel}/${b.bp}` === p)));

  const create = (form) => {
    const at = form.get('channel').trim(), raw = form.get('bp').trim(), name = toIdent(raw, '');
    if (!NAME.test(at) || at === '_template') throw new Error('Enter a channel name using letters, digits, _ or -.');
    if (!name || name !== raw) throw new Error('BP names may only contain letters, digits, and _, and cannot start with a digit.');
    if (channels?.some((c) => c.channel === at && c.bps.some((b) => b.bp === name && b.script)) || tabs.some((t) => t.path === `${at}/${name}`)) throw new Error(`${name} already exists in channel ${at}.`);
    const { copy, importing } = creating;
    const code = copy
      ? renameBp(copy.code, copy.bp, name).replace(/^(\/\/ File: workspace\/scripts\/)[^/\n]*/, (_, head) => head + at)
      : newScript(at, name);
    setCreating(null); open({ path: `${at}/${name}`, fresh: { code, importing, from: copy && { channel: copy.channel, bp: copy.bp } } });
  };

  const q = filter.trim().toLowerCase();
  const shown = (channels || []).map((c) => (!q || c.channel.toLowerCase().includes(q) ? c : { ...c, bps: c.bps.filter((b) => b.bp.toLowerCase().includes(q)) })).filter((c) => !q || c.bps.length || c.channel.toLowerCase().includes(q));
  // Unsaved scripts are listed too.
  const unsaved = tabs.filter((t) => t.fresh).map((t) => ({ ...t, ...partsOf(t) })).filter((t) => !channels?.some((c) => c.channel === t.channel && c.bps.some((b) => b.bp === t.bp && b.script)));
  for (const c of new Set(unsaved.map((t) => t.channel))) if (!shown.some((x) => x.channel === c)) shown.unshift({ channel: c, bps: [], config: false });
  const folderOf = (f) => channels?.find((c) => c.channel === f.channel)?.bps.find((b) => b.bp === f.bp);
  const item = (to, props) => <SideItem key={to} to={`script/${to}`} go={go} on={to === path.join('/')} dirty={tabs.some((t) => t.dirty && t.path === to)} {...props} />;
  const toggle = (key, open) => ({ open, onToggle: () => setFolds((f) => ({ ...f, [key]: !open })) });
  const scriptItem = (c, b) => {
    const to = `${c}/${b.bp}`, inside = (p) => p.startsWith(`${to}/`), names = [...b.data, ...b.files];
    const files = names.map((f) => item(`${to}/${f}`, { icon: /\.(csv|dat)$/i.test(f) ? 'file' : 'clip', label: f, depth: 2, onRemove: removable({ kind: 'data', channel: c, bp: b.bp, file: f }) }));
    const open = folds[to] ?? inside(path.join('/'));      // its data file was opened from elsewhere
    return (
      <React.Fragment key={to}>
        {item(b.script ? to : `${to}/${names[0]}`, {
          icon: b.script ? 'code' : 'folder', label: b.bp, depth: 1, color: b.script && 'text-accent', on: b.script && to === path.join('/'),
          dirty: tabs.some((t) => t.dirty && (t.path === to || (!open && inside(t.path)))),
          title: b.script ? `${b.bp}.js${files.length ? ` and ${files.length} ${files.length > 1 ? 'files' : 'file'}` : ''}` : `${b.bp}, no script yet`,
          onRemove: removable({ kind: 'bp', channel: c, bp: b.bp }), ...(files.length > 0 && toggle(to, open)),
        })}
        {open && files}
      </React.Fragment>
    );
  };
  const count = (channels || []).reduce((n, c) => n + c.bps.length, 0);

  return (
    <Workspace label="Script list" side={(
      <>
        <SideGroup title="Scripts" add="New script" onAdd={() => setCreating({ channel: channel === '_template' ? '' : channel })} />
        {count > 8 && <SideFilter label="Search scripts" value={filter} onChange={setFilter} />}
        <div className="flex-1 min-h-0 overflow-auto scroll-thin pb-3">
          {error && <Notice className="mx-2">{error}</Notice>}
          {shown.map((c) => {
            const open = q ? true : folds[c.channel] ?? (c.channel === channel || (c.channel !== '_template' && shown.length <= 4));
            return (
              <React.Fragment key={c.channel}>
                {item(c.channel, { icon: 'folder', label: c.channel, ...toggle(c.channel, open), onRemove: channels?.some((x) => x.channel === c.channel) ? removable({ kind: 'channel', channel: c.channel }) : undefined })}
                {open && (
                  <>
                    {unsaved.filter((t) => t.channel === c.channel).map((t) => item(t.path, { icon: 'code', label: t.bp, depth: 1, color: 'text-accent' }))}
                    {c.bps.filter((b) => b.script || ((b.data.length || b.files.length) && !unsaved.some((t) => t.channel === c.channel && t.bp === b.bp))).map((b) => scriptItem(c.channel, b))}
                  </>
                )}
              </React.Fragment>
            );
          })}
          {channels?.length === 0 && <p className="m-0 px-3 text-muted">No scripts yet.</p>}
        </div>
        {count > 0 && <div className="shrink-0 border-t border-border py-1">{item(TRX, { icon: 'list', label: 'All transactions' })}</div>}
        {trash.footer}
      </>
    )}>
      {tabs.map((t) => {
        const f = partsOf(t);
        const props = { active: active && t === current, channel: f.channel, tabs: items, go, onSaved: reload, onDirty: (dirty) => patch(t.id, { dirty }) };
        const from = f.channel === '_template' ? '' : f.channel;
        return (
          <div key={t.id} hidden={t !== current} className="h-full">
            {t.path === TRX ? <TransactionList {...props} />
              : f.file ? (/\.(csv|dat)$/i.test(f.file) ? <DataEditor {...props} bp={f.bp} file={f.file} /> : <FileView {...props} bp={f.bp} file={f.file} />)
              : f.bp ? <BpEditor {...props} bp={f.bp} fresh={t.fresh} files={folderOf(f)?.data} uploads={folderOf(f)?.files} onCopy={(code) => setCreating({ channel: from, copy: { code, channel: f.channel, bp: f.bp } })} onRename={(name) => rename(t, `${f.channel}/${name}`)} />
                : <ChannelEditor {...props} onNew={(importing) => setCreating({ channel: f.channel, importing })} />}
          </div>
        );
      })}
      {!current && (
        <Empty title="Create or open a script" actions={(
          <>
            <button type="button" className={BTN} onClick={() => setCreating({})}><Icon name="plus" />New script</button>
            <button type="button" className={BTN_OUTLINE} onClick={() => setCreating({ importing: true })}><Icon name="downArrow" />From a HAR or cURL recording</button>
          </>
        )}>Select a script from the list on the left. Each BP has its test steps, CSV data, and the base URL of its channel.
          {recent.length > 0 && (
            <nav aria-label="Recently opened" className="mt-6 text-left text-text">
              <h3 className="m-0 mb-1 text-[14px] font-semibold text-head">Recently opened</h3>
              {recent.map((p) => { const [c, b] = p.split('/'); return <Link key={p} to={`script/${p}`} go={go} className="flex items-center gap-2 h-9 px-2 -mx-2 rounded border-b border-border-soft no-underline text-text hover:bg-surface-2"><span className="flex text-accent"><Icon name="code" /></span><span className="flex-1 truncate font-medium text-head">{b}</span><span className="text-muted">{c}</span></Link>; })}
            </nav>
          )}
        </Empty>
      )}
      {trash.dialog}
      {creating && (
        <FormDialog title={creating.copy ? `Copy ${creating.copy.bp}` : creating.importing ? 'New script from a recording' : 'New script'} submit={creating.importing ? 'Continue to recording' : 'Create'} onClose={() => setCreating(null)} onSubmit={create}>
          <label className={LABEL}>Channel
            <input name="channel" aria-label="Channel" list="channels" autoFocus={!creating.channel} defaultValue={creating.channel || ''} placeholder="ProjectName" className={INPUT} />
            <span>A folder for one application. Select an existing one, or type a new name.</span>
          </label>
          <datalist id="channels">{channels?.filter((c) => c.channel !== '_template').map((c) => <option key={c.channel} value={c.channel} />)}</datalist>
          <TextInput name="bp" label="BP name" autoFocus={Boolean(creating.channel)} defaultValue={creating.copy ? `${creating.copy.bp}_copy` : ''} placeholder="BP001_LoginInquiry" hint="Used as the file and function name." />
        </FormDialog>
      )}
    </Workspace>
  );
}
