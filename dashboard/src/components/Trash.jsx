import React from 'react';
import { getJson, postJson } from '../lib/api.js';
import { fmtDay, plural } from '../lib/format.js';
import { BTN_ICON, BTN_OUTLINE, cx, LINK } from '../lib/ui.js';
import { useList } from '../lib/useTabs.js';
import { Icon } from './Icon.jsx';
import { FormDialog, Modal, Notice } from './common.jsx';

const nameOf = (t) => (t.kind === 'scenario' ? t.name : t.kind === 'channel' ? `channel ${t.channel}` : t.file || t.bp);
/* Tab address of the file, without its module name. */
export const pathOf = (t) => (t.kind === 'scenario' ? t.name : [t.channel, t.bp, t.file].filter(Boolean).join('/'));
const pickItems = (d) => d.items;

/* Delete & restore files in one module.
   kinds: the kinds this module handles; tabs, drop: from useTabs; onChange: reload the list.
   → ask(target) opens the confirmation, footer for the bottom of the list, dialog. */
export function useTrash({ module, kinds, active, tabs, drop, go, onChange }) {
  const { list, reload } = useList('/api/trash', pickItems, active);
  const [asked, setAsked] = React.useState(null), [removed, setRemoved] = React.useState(null);
  const [open, setOpen] = React.useState(false), [error, setError] = React.useState('');
  const items = (list || []).filter((i) => kinds.includes(i.kind));
  const within = (target) => { const p = pathOf(target); return (t) => t.path === p || (target.kind !== 'scenario' && t.path.startsWith(`${p}/`)); };

  const remove = async () => {
    const item = await postJson('/api/trash', asked.target);
    setAsked(null); setRemoved(item); setError('');
    await Promise.all([onChange(), reload()]);   // the list first, so the tab is not opened again
    drop(within(item));
  };
  const restore = async (item) => {
    try {
      await postJson(`/api/trash/${item.id}/restore`);
      setRemoved(null); setOpen(false); setError('');
      await Promise.all([onChange(), reload()]);
      go(`${module}/${pathOf(item)}`);
    } catch (e) { setError(e.message); setOpen(true); reload(); }
  };
  const ask = (target) => {
    setAsked({ target });
    getJson(`/api/trash/check?${new URLSearchParams(target)}`).then((info) => setAsked((a) => (a?.target === target ? { target, info } : a)), (e) => setAsked((a) => (a?.target === target ? { target, error: e.message } : a)));
  };

  const undo = removed && items.find((i) => i.id === removed.id);
  const footer = (undo || items.length > 0) && (
    <div className="shrink-0 border-t border-border">
      {undo ? (
        <div role="status" className="flex items-center gap-2 pl-3 pr-1.5 min-h-[38px]">
          <span className="flex-1 min-w-0 truncate" title={`${nameOf(undo)} deleted`}>{nameOf(undo)} deleted</span>
          <button type="button" className={LINK} onClick={() => restore(undo)}>Restore</button>
          <button type="button" className={BTN_ICON} aria-label="Dismiss message" onClick={() => setRemoved(null)}><Icon name="x" size={14} /></button>
        </div>
      ) : (
        <button type="button" onClick={() => { setError(''); setOpen(true); }} className="flex items-center gap-2 w-full min-h-[34px] px-3 border-0 bg-transparent text-left text-text hover:bg-surface-2 -outline-offset-2">
          <span className="flex text-muted"><Icon name="trash" /></span><span className="flex-1">Recently deleted</span><span className="text-[12.5px] text-muted">{items.length}</span>
        </button>
      )}
    </div>
  );

  const { target, info } = asked || {};
  const unsaved = target && tabs.some((t) => t.dirty && within(target)(t));
  const dialog = (
    <>
      {asked && (
        <FormDialog title={`Delete ${nameOf(target)}?`} submit="Delete" danger onClose={() => setAsked(null)} onSubmit={remove}>
          <p className="m-0">{info ? <><span className="font-mono text-[13px] break-all text-head">{info.path}</span>{info.files > 1 && ` (${plural(info.files, 'file')})`} will be moved to <strong className="text-head">Recently deleted</strong> and can still be restored.</> : asked.error || 'Checking where it is used…'}</p>
          {info?.scenarios.length > 0 && <Notice tone="warn">Used in scenario {info.scenarios.join(', ')}. It cannot run while this script is missing.</Notice>}
          {info?.scripts.length > 0 && <Notice tone="warn">Used by script {info.scripts.join(', ')}. It will fail to run.</Notice>}
          {unsaved && <Notice tone="warn">Unsaved changes inside will also be lost and cannot be restored.</Notice>}
        </FormDialog>
      )}
      {open && (
        <Modal label="Recently deleted" onClose={() => setOpen(false)} className="w-[560px]">
          <div className="flex items-center justify-between pl-5 pr-3 h-[52px] border-b border-border"><h2 className="m-0 text-[16px] font-semibold text-head">Recently deleted</h2><button type="button" className={BTN_ICON} aria-label="Close" onClick={() => setOpen(false)}><Icon name="x" /></button></div>
          <div className="grid gap-3 p-5 max-h-[60vh] overflow-auto scroll-thin">
            {error && <Notice>{error}</Notice>}
            {items.length === 0 && <p className="m-0 text-muted">Nothing to restore.</p>}
            <ul className="m-0 p-0 list-none">
              {items.map((i) => (
                <li key={i.id} className="flex items-center gap-3 py-2 border-b border-border-soft last:border-b-0">
                  <span className="flex-1 min-w-0"><span className="block truncate font-medium text-head">{nameOf(i)}</span><span className="block truncate text-[12.5px] text-muted" title={i.path}>{i.path}</span></span>
                  <span className="text-[12.5px] text-muted text-right shrink-0">{fmtDay(i.at)}{i.by && <span className="block">{i.by.name}</span>}</span>
                  <button type="button" className={cx(BTN_OUTLINE, 'shrink-0')} aria-label={`Restore ${nameOf(i)}`} onClick={() => restore(i)}><Icon name="undo" size={14} />Restore</button>
                </li>
              ))}
            </ul>
          </div>
        </Modal>
      )}
    </>
  );
  return { ask, footer, dialog };
}
