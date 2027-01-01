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
import { TransactionList } from './TransactionList.jsx';

const NAME = /^[A-Za-z0-9_][A-Za-z0-9_-]*$/;
const partsOf = (t) => { const [channel, bp, file] = t.path.split('/'); return { channel, bp, file }; };
const KINDS = ['bp', 'data', 'channel'];
const TRX = '~transaksi';                                 // bukan nama channel yang sah
const labelOf = (t) => {
  if (t.path === TRX) return 'Semua transaksi';
  const { channel, bp, file } = partsOf(t); return file || (bp ? `${bp}.js` : channel);
};
const byName = (a, b) => (a.channel === '_template') - (b.channel === '_template') || a.channel.localeCompare(b.channel); // contoh bawaan paling bawah

/* Semua file di workspace/scripts: script BP, data CSV, dan parameter channel.
   path = potongan alamat sesudah /script. Tab yang terbuka tetap hidup. */
export function ScriptModule({ active, path, go }) {
  const { list: channels, error, reload } = useList('/api/scripts', (d) => d.channels.sort(byName), active);
  const [folds, setFolds] = React.useState({});            // channel → terbuka? (pilihan user)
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
    if (!NAME.test(at) || at === '_template') throw new Error('Isi nama channel dengan huruf, angka, _ atau -.');
    if (!name || name !== raw) throw new Error('Nama BP hanya boleh huruf, angka, dan _, tidak diawali angka.');
    if (channels?.some((c) => c.channel === at && c.bps.some((b) => b.bp === name && b.script)) || tabs.some((t) => t.path === `${at}/${name}`)) throw new Error(`${name} sudah ada di channel ${at}.`);
    const { copy, importing } = creating;
    const code = copy
      ? renameBp(copy.code, copy.bp, name).replace(/^(\/\/ File: workspace\/scripts\/)[^/\n]*/, (_, head) => head + at)
      : newScript(at, name);
    setCreating(null); open({ path: `${at}/${name}`, fresh: { code, importing } });
  };

  const q = filter.trim().toLowerCase();
  const shown = (channels || []).map((c) => (!q || c.channel.toLowerCase().includes(q) ? c : { ...c, bps: c.bps.filter((b) => b.bp.toLowerCase().includes(q)) })).filter((c) => !q || c.bps.length || c.channel.toLowerCase().includes(q));
  // Script yang belum disimpan ikut tampil di daftar.
  const unsaved = tabs.filter((t) => t.fresh).map((t) => ({ ...t, ...partsOf(t) })).filter((t) => !channels?.some((c) => c.channel === t.channel && c.bps.some((b) => b.bp === t.bp && b.script)));
  for (const c of new Set(unsaved.map((t) => t.channel))) if (!shown.some((x) => x.channel === c)) shown.unshift({ channel: c, bps: [], config: false });
  const item = (to, props) => <SideItem key={to} to={`script/${to}`} go={go} on={to === path.join('/')} dirty={tabs.some((t) => t.dirty && t.path === to)} {...props} />;
  const count = (channels || []).reduce((n, c) => n + c.bps.length, 0);

  return (
    <Workspace label="Daftar script" side={(
      <>
        <SideGroup title="Script" add="Script baru" onAdd={() => setCreating({ channel: channel === '_template' ? '' : channel })} />
        {count > 8 && <SideFilter label="Cari script" value={filter} onChange={setFilter} />}
        <div className="flex-1 min-h-0 overflow-auto scroll-thin pb-3">
          {error && <Notice className="mx-2">{error}</Notice>}
          {shown.map((c) => {
            const open = q ? true : folds[c.channel] ?? (shown.length <= 4 || c.channel === channel);
            return (
              <React.Fragment key={c.channel}>
                {item(c.channel, { icon: 'folder', label: c.channel, open, onToggle: () => setFolds((f) => ({ ...f, [c.channel]: !open })), onRemove: channels?.some((x) => x.channel === c.channel) ? removable({ kind: 'channel', channel: c.channel }) : undefined })}
                {open && (
                  <>
                    {unsaved.filter((t) => t.channel === c.channel).map((t) => item(t.path, { icon: 'code', label: `${t.bp}.js`, depth: 1, color: 'text-accent' }))}
                    {c.bps.map((b) => (
                      <React.Fragment key={b.bp}>
                        {b.script && item(`${c.channel}/${b.bp}`, { icon: 'code', label: `${b.bp}.js`, depth: 1, color: 'text-accent', onRemove: removable({ kind: 'bp', channel: c.channel, bp: b.bp }) })}
                        {b.data.map((f) => item(`${c.channel}/${b.bp}/${f}`, { icon: 'file', label: f, depth: 1, onRemove: removable({ kind: 'data', channel: c.channel, bp: b.bp, file: f }) }))}
                      </React.Fragment>
                    ))}
                  </>
                )}
              </React.Fragment>
            );
          })}
          {channels?.length === 0 && <p className="m-0 px-3 text-muted">Belum ada script.</p>}
        </div>
        {count > 0 && <div className="shrink-0 border-t border-border py-1">{item(TRX, { icon: 'list', label: 'Semua transaksi' })}</div>}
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
              : f.file ? <DataEditor {...props} bp={f.bp} file={f.file} />
              : f.bp ? <BpEditor {...props} bp={f.bp} fresh={t.fresh} files={channels?.find((c) => c.channel === f.channel)?.bps.find((b) => b.bp === f.bp)?.data} onCopy={(code) => setCreating({ channel: from, copy: { code, bp: f.bp } })} onRename={(name) => rename(t, `${f.channel}/${name}`)} />
                : <ChannelEditor {...props} onNew={(importing) => setCreating({ channel: f.channel, importing })} />}
          </div>
        );
      })}
      {!current && (
        <Empty title="Buat atau buka script" actions={(
          <>
            <button type="button" className={BTN} onClick={() => setCreating({})}><Icon name="plus" />Script baru</button>
            <button type="button" className={BTN_OUTLINE} onClick={() => setCreating({ importing: true })}><Icon name="downArrow" />Dari rekaman HAR atau cURL</button>
          </>
        )}>Pilih script di daftar kiri. Tiap BP punya langkah test, data CSV, dan alamat dari channel-nya.
          {recent.length > 0 && (
            <nav aria-label="Terakhir dibuka" className="mt-6 text-left text-text">
              <h3 className="m-0 mb-1 text-[14px] font-semibold text-head">Terakhir dibuka</h3>
              {recent.map((p) => { const [c, b] = p.split('/'); return <Link key={p} to={`script/${p}`} go={go} className="flex items-center gap-2 h-9 px-2 -mx-2 rounded border-b border-border-soft no-underline text-text hover:bg-surface-2"><span className="flex text-accent"><Icon name="code" /></span><span className="flex-1 truncate font-medium text-head">{b}</span><span className="text-muted">{c}</span></Link>; })}
            </nav>
          )}
        </Empty>
      )}
      {trash.dialog}
      {creating && (
        <FormDialog title={creating.copy ? `Salin ${creating.copy.bp}` : creating.importing ? 'Script baru dari rekaman' : 'Script baru'} submit={creating.importing ? 'Lanjut pilih rekaman' : 'Buat'} onClose={() => setCreating(null)} onSubmit={create}>
          <label className={LABEL}>Channel
            <input name="channel" aria-label="Channel" list="channels" autoFocus={!creating.channel} defaultValue={creating.channel || ''} placeholder="NamaProject" className={INPUT} />
            <span>Folder untuk satu aplikasi. Pilih yang ada, atau ketik nama baru.</span>
          </label>
          <datalist id="channels">{channels?.filter((c) => c.channel !== '_template').map((c) => <option key={c.channel} value={c.channel} />)}</datalist>
          <TextInput name="bp" label="Nama BP" autoFocus={Boolean(creating.channel)} defaultValue={creating.copy ? `${creating.copy.bp}_salinan` : ''} placeholder="BP001_LoginInquiry" hint="Jadi nama file dan function." />
        </FormDialog>
      )}
    </Workspace>
  );
}
