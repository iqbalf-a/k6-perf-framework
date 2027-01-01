import React from 'react';
import { insertValue } from '../lib/codeText.js';
import { BTN_ICON, cx, INPUT, LABEL, TEXTAREA } from '../lib/ui.js';
import { Icon } from './Icon.jsx';
import { NamesContext, ValuePicker } from './ValuePicker.jsx';

/* Report an invalid field to the editor: (id, invalid) => void */
export const InvalidContext = React.createContext(() => {});

/* The editor uses this to block saving / switching steps while a field is red. */
export function useInvalid() {
  const ids = React.useRef(new Set());
  const report = React.useCallback((id, bad) => { if (bad) ids.current.add(id); else ids.current.delete(id); }, []);
  return [ids, report];
}
export const INVALID_TEXT = 'Fix the fields marked in red first, or press Esc in a field to restore its value.';

/* A field written to the code when typing is finished (blur / Enter).
   commit(text) throws an Error when the content is wrong: the text stays in the field and the
   code does not change. Esc restores the value. bare = no visible label (table cells).
   values = the { } button that inserts dynamic values: 'text' (${…}) or 'code'. */
export function Field({ label, hint, value, commit, multiline, bare, mono = true, className, side, values, ...props }) {
  const id = React.useId();
  const report = React.useContext(InvalidContext);
  const [draft, setDraft] = React.useState(null);
  const [error, setError] = React.useState('');
  React.useEffect(() => { report(id, Boolean(error)); return () => report(id, false); }, [error, id, report]);

  const names = React.useContext(NamesContext);
  const [picking, setPicking] = React.useState(false);
  const el = React.useRef(null), used = React.useRef(false);   // was this field ever clicked? if not, insert at the end

  const reset = () => { setDraft(null); setError(''); };
  const write = (next) => { if (next === value) return reset(); try { commit(next); reset(); } catch (e) { setDraft(next); setError(e.message); } };
  const save = () => (draft === null ? reset() : write(draft));
  const pick = (code) => {
    const { selectionStart, selectionEnd } = el.current, end = text.length;
    setPicking(false);
    write(insertValue(text, used.current ? selectionStart : end, used.current ? selectionEnd : end, code, values === 'code').text);
  };
  const withValues = values && names && !props.readOnly;
  const Tag = multiline ? 'textarea' : 'input';
  const text = draft ?? value;
  const box = (
    <Tag {...props} ref={el} onFocus={() => { used.current = true; }} value={text} spellCheck={false} aria-label={label} aria-invalid={Boolean(error)} aria-describedby={error ? id : hint ? `${id}h` : undefined}
      className={cx(multiline ? TEXTAREA : INPUT, mono && !multiline && 'font-mono text-[13px]', error && '!border-bad', withValues && '!pr-8')}
      {...(multiline && { rows: Math.min(16, Math.max(props.rows || 2, text.split('\n').length)) })}
      onChange={(e) => setDraft(e.target.value)} onBlur={save}
      onKeyDown={(e) => {
        if (e.key === 'Enter' && (!multiline || e.ctrlKey || e.metaKey)) { e.preventDefault(); save(); }
        if (e.key === 'Escape') { e.stopPropagation(); if (draft !== null) e.preventDefault(); reset(); }   // the dialog around it stays open
      }} />
  );
  const input = withValues ? (
    <span className="relative grid min-w-0">{box}
      <button type="button" className={cx(BTN_ICON, 'absolute right-[3px] top-[3px]')} aria-label={`Insert a value into ${label}`} title="Insert a value: date, unique number, extracted value, …" onClick={(e) => { e.preventDefault(); setPicking(true); }}><Icon name="braces" size={14} /></button>
      {picking && <ValuePicker names={names} onPick={pick} onClose={() => setPicking(false)} />}
    </span>
  ) : box;
  const note = error && <span id={id} role="alert" className="text-[12.5px] text-bad break-words">{error}</span>;
  if (bare) return <div className={cx('grid gap-1 content-start min-w-0', className)}>{input}{note}</div>;
  return (
    <label className={cx(LABEL, 'min-w-0', className)}>{label}{side ? <span className="flex gap-2">{input}{side}</span> : input}{note}
      {hint && <span id={`${id}h`}>{hint}</span>}
    </label>
  );
}
