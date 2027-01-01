import React from 'react';
import { system } from './runs.js';
import { useStore } from './store.js';

const HISTORY = 100;

/* One file open in the editor: current content, last content on disk, Undo, and saving
   that never overwrites outside changes without asking.
     path    : shown in the status bar
     fresh   : initial content of a file not on disk yet (null = read from the server)
     load    : () => Promise<string>
     store   : (content, { previous, overwrite }) => Promise<server reply>
     check   : (content) => why it cannot be saved yet, or null
     backup  : copy name when a file changed outside the dashboard is overwritten          */
export function useFileDoc({ path, active, fresh = null, load, store, check = () => null, backup, onSaved, onDirty }) {
  const [doc, setDoc] = React.useState({ text: fresh, disk: null });
  const [past, setPast] = React.useState([]);
  const [message, setMessage] = React.useState(null);   // { tone, text }
  const [missing, setMissing] = React.useState('');     // the file cannot be opened
  const [saving, setSaving] = React.useState(false);
  const { text, disk } = doc;
  const dirty = text !== null && text !== disk;
  const latest = React.useRef(null);
  latest.current = { doc, dirty, active, load };

  const read = React.useCallback(() => latest.current.load().then((source) => {
    if (latest.current.dirty) return; // being edited: do not overwrite
    setMissing('');
    if (source !== latest.current.doc.disk) { setDoc({ text: source, disk: source }); setPast([]); }
  }).catch((e) => { if (latest.current.doc.text === null) setMissing(e.message); }), []);

  // The file may also be edited by others or outside the dashboard: read it again when someone
  // saves (rev) and when this tab is viewed again.
  const rev = useStore(system, (s) => s.rev);
  React.useEffect(() => {
    if (!active) return undefined;
    system.set({ path });
    if (latest.current.doc.disk !== null || latest.current.doc.text === null) read();
    const onFocus = () => { if (latest.current.doc.disk !== null) read(); };
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [active, path, read, rev]);

  React.useEffect(() => { onDirty?.(dirty); }, [dirty]); // eslint-disable-line react-hooks/exhaustive-deps
  React.useEffect(() => {
    if (!dirty) return undefined;
    const warn = (e) => e.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  // step: a change that can be undone (typing in the code uses the browser's Ctrl+Z).
  const change = (next, { step = true } = {}) => {
    if (next === latest.current.doc.text) return;
    if (step) setPast((p) => [...p.slice(1 - HISTORY), latest.current.doc.text]);
    setDoc((d) => ({ ...d, text: next }));
    setMessage((m) => (m?.tone === 'bad' ? null : m));   // the reason saving failed may no longer apply
  };
  const undo = () => { if (past.length) { setDoc((d) => ({ ...d, text: past.at(-1) })); setPast((p) => p.slice(0, -1)); setMessage(null); } };

  /* → server reply, or null when it was not saved. next: content other than what is shown. */
  const save = async (next = latest.current.doc.text) => {
    const problem = check(next);
    if (problem) { setMessage({ tone: 'bad', text: problem }); return null; }
    setSaving(true);
    const send = (overwrite) => store(next, { previous: latest.current.doc.disk, overwrite });
    try {
      const reply = await send(false).catch((e) => {
        if (e.status !== 409) throw e;
        return window.confirm(`${e.message}\n\nOverwrite it with this version?${backup ? ` The previous content is saved as ${backup}.` : ''}`) ? send(true) : null;
      });
      if (!reply) return null;
      setDoc((d) => ({ text: d.text === latest.current.doc.text ? next : d.text, disk: next }));
      setMessage(null);
      onSaved?.(reply);
      return reply;
    } catch (e) { setMessage({ tone: 'bad', text: e.message }); return null; }
    finally { setSaving(false); }
  };

  return { text, disk, dirty, past, change, undo, save, saving, message, setMessage, missing, isNew: disk === null };
}

/* Ctrl+S saves the visible tab. A field still being typed in is applied first. */
export function useSaveKey(active, save) {
  const ref = React.useRef(save);
  ref.current = save;
  React.useEffect(() => {
    if (!active) return undefined;
    const onKey = (e) => {
      if (!(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== 's') return;
      e.preventDefault();
      if (document.querySelector('dialog[open]')) return;
      document.activeElement?.blur();
      setTimeout(() => ref.current(), 0);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [active]);
}
