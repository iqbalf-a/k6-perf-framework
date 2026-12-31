import React from 'react';
import { system } from './runs.js';
import { useStore } from './store.js';

const HISTORY = 100;

/* Satu file yang dibuka di editor: isi sekarang, isi terakhir di disk, Urungkan, dan
   simpan yang tidak menimpa perubahan dari luar tanpa bertanya.
     path    : ditampilkan di baris status
     fresh   : isi awal file yang belum ada di disk (null = dibaca dari server)
     load    : () => Promise<string>
     store   : (isi, { previous, overwrite }) => Promise<balasan server>
     check   : (isi) => alasan belum bisa disimpan, atau null
     backup  : nama salinan bila file yang diubah di luar dashboard ditimpa          */
export function useFileDoc({ path, active, fresh = null, load, store, check = () => null, backup, onSaved, onDirty }) {
  const [doc, setDoc] = React.useState({ text: fresh, disk: null });
  const [past, setPast] = React.useState([]);
  const [message, setMessage] = React.useState(null);   // { tone, text }
  const [missing, setMissing] = React.useState('');     // file tidak bisa dibuka
  const [saving, setSaving] = React.useState(false);
  const { text, disk } = doc;
  const dirty = text !== null && text !== disk;
  const latest = React.useRef(null);
  latest.current = { doc, dirty, active, load };

  const read = React.useCallback(() => latest.current.load().then((source) => {
    if (latest.current.dirty) return; // sedang diedit: jangan ditimpa
    setMissing('');
    if (source !== latest.current.doc.disk) { setDoc({ text: source, disk: source }); setPast([]); }
  }).catch((e) => { if (latest.current.doc.text === null) setMissing(e.message); }), []);

  // File juga boleh diedit orang lain atau di luar dashboard: baca ulang saat ada yang
  // menyimpan (rev) dan saat tab ini dilihat lagi.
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

  // step: perubahan yang bisa diurungkan (mengetik di kode memakai Ctrl+Z browser).
  const change = (next, { step = true } = {}) => {
    if (next === latest.current.doc.text) return;
    if (step) setPast((p) => [...p.slice(1 - HISTORY), latest.current.doc.text]);
    setDoc((d) => ({ ...d, text: next }));
    setMessage((m) => (m?.tone === 'bad' ? null : m));   // alasan gagal simpan tadi belum tentu berlaku lagi
  };
  const undo = () => { if (past.length) { setDoc((d) => ({ ...d, text: past.at(-1) })); setPast((p) => p.slice(0, -1)); setMessage(null); } };

  /* → balasan server, atau null bila tidak jadi disimpan. next: isi lain dari yang tampil. */
  const save = async (next = latest.current.doc.text) => {
    const problem = check(next);
    if (problem) { setMessage({ tone: 'bad', text: problem }); return null; }
    setSaving(true);
    const send = (overwrite) => store(next, { previous: latest.current.doc.disk, overwrite });
    try {
      const reply = await send(false).catch((e) => {
        if (e.status !== 409) throw e;
        return window.confirm(`${e.message}\n\nTimpa dengan yang ini?${backup ? ` Isi lamanya disimpan sebagai ${backup}.` : ''}`) ? send(true) : null;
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

/* Ctrl+S menyimpan tab yang sedang tampil. Isian yang masih diketik diterapkan dulu. */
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
