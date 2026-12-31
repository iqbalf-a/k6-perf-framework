import React from 'react';
import { cx, INPUT, LABEL, TEXTAREA } from '../lib/ui.js';

/* Laporan isian yang belum valid ke editor: (id, invalid) => void */
export const InvalidContext = React.createContext(() => {});

/* Isian yang ditulis ke kode saat selesai diketik (pindah isian / Enter).
   commit(teks) melempar Error bila isinya salah: teksnya tetap di isian, kode tidak
   berubah. Esc mengembalikan nilai semula. bare = tanpa label terlihat (sel tabel). */
export function Field({ label, hint, value, commit, multiline, bare, mono = true, className, ...props }) {
  const id = React.useId();
  const report = React.useContext(InvalidContext);
  const [draft, setDraft] = React.useState(null);
  const [error, setError] = React.useState('');
  React.useEffect(() => { report(id, Boolean(error)); return () => report(id, false); }, [error, id, report]);

  const reset = () => { setDraft(null); setError(''); };
  const save = () => {
    if (draft === null || draft === value) return reset();
    try { commit(draft); reset(); } catch (e) { setError(e.message); }
  };
  const Tag = multiline ? 'textarea' : 'input';
  const text = draft ?? value;
  const input = (
    <Tag {...props} value={text} spellCheck={false} aria-label={label} aria-invalid={Boolean(error)} aria-describedby={error ? id : hint ? `${id}h` : undefined}
      className={cx(multiline ? TEXTAREA : INPUT, mono && !multiline && 'font-mono', error && 'border-bad')}
      {...(multiline && { rows: Math.min(18, Math.max(props.rows || 2, text.split('\n').length)) })}
      onChange={(e) => setDraft(e.target.value)} onBlur={save}
      onKeyDown={(e) => {
        if (e.key === 'Enter' && (!multiline || e.ctrlKey || e.metaKey)) { e.preventDefault(); save(); }
        if (e.key === 'Escape') { e.stopPropagation(); reset(); }
      }} />
  );
  const note = error && <span id={id} role="alert" className="text-[11.5px] text-bad normal-case tracking-normal font-normal break-words">{error}</span>;
  if (bare) return <div className={cx('grid gap-1 content-start min-w-0', className)}>{input}{note}</div>;
  return (
    <label className={cx(LABEL, 'min-w-0', className)}>{label}{input}{note}
      {hint && <span id={`${id}h`} className="text-[11.5px] text-faint normal-case tracking-normal font-normal">{hint}</span>}
    </label>
  );
}
