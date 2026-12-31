import React from 'react';
import { VALUES } from '../lib/functions.js';
import { BTN, BTN_OUTLINE, cx, LABEL, SELECT } from '../lib/ui.js';
import { Modal, TextInput } from './common.jsx';

/* { session: [nama], data: [kolom], parameter: [nama] } yang bisa dipakai di script ini. */
export const NamesContext = React.createContext(null);

const FROM = [['session', 'Hasil extract'], ['data', 'Data CSV'], ['parameter', 'Parameter channel']];

/* Pilih nilai dinamis untuk satu isian. onPick(kode) */
export function ValuePicker({ names, onPick, onClose }) {
  const [kind, setKind] = React.useState(VALUES[0].id);
  const [forms, setForms] = React.useState({});
  const value = VALUES.find((v) => v.id === kind);
  const form = { ...Object.fromEntries((value?.fields || []).map(([k, , first]) => [k, first])), ...forms[kind] };
  let made = value ? null : { code: kind }, error = '';
  if (value) try { made = value.make(form); } catch (e) { error = e.message; }
  const row = (id, label, mono) => (
    <button key={id} type="button" aria-pressed={kind === id} onClick={() => setKind(id)} onDoubleClick={() => made && onPick(made.code)}
      className={cx('block w-full px-3 h-[28px] border-0 text-left truncate -outline-offset-2', mono && 'font-mono text-[13px]', kind === id ? 'bg-accent-soft text-head font-medium' : 'bg-transparent text-text hover:bg-surface-2')}>{label}</button>
  );
  const head = (text) => <h3 className="m-0 px-3 pt-3 pb-1 text-[12.5px] font-normal text-muted">{text}</h3>;
  return (
    <Modal label="Sisipkan nilai" onClose={onClose}>
      <form className="grid grid-rows-[auto_minmax(0,1fr)_auto] w-[640px] h-[440px]" onSubmit={(e) => { e.preventDefault(); e.stopPropagation(); if (made) onPick(made.code); }}>
        <h2 className="m-0 px-5 py-3.5 text-[16px] font-semibold text-head border-b border-border">Sisipkan nilai</h2>
        <div className="grid grid-cols-[230px_minmax(0,1fr)] min-h-0">
          <div className="overflow-auto scroll-thin border-r border-border pb-3">
            {head('Otomatis')}{VALUES.map((v) => row(v.id, v.label))}
            {FROM.map(([key, title]) => names?.[key]?.length > 0 && <React.Fragment key={key}>{head(title)}{names[key].map((n) => { const name = typeof n === 'string' ? n : n.label; return row(`${key}.${name}`, name, true); })}</React.Fragment>)}
          </div>
          <div className="grid content-start gap-3.5 p-5 overflow-auto scroll-thin">
            <p className="m-0">{value ? value.hint : kind.startsWith('session.') ? 'Nilai yang disimpan extract di request sebelumnya.' : kind.startsWith('data.') ? 'Kolom di baris CSV milik VU ini.' : 'Dari parameter.config.js, sama untuk semua VU.'}</p>
            {value?.fields.map(([key, label, , options]) => {
              const props = { value: form[key], onChange: (e) => setForms({ ...forms, [kind]: { ...form, [key]: e.target.value } }) };
              return options
                ? <label key={`${kind}${key}`} className={LABEL}>{label}<select aria-label={label} className={SELECT} {...props}>{options.map((o) => <option key={o}>{o}</option>)}</select></label>
                : <TextInput key={`${kind}${key}`} label={label} spellCheck="false" {...props} />;
            })}
            {error ? <p role="alert" className="m-0 text-bad">{error}</p> : (
              <dl className="m-0 grid grid-cols-[64px_minmax(0,1fr)] gap-y-1.5 py-2.5 px-3 rounded bg-surface-2">
                {made.sample !== undefined && <><dt className="text-muted">Contoh</dt><dd className="m-0 font-mono text-[13px] text-head break-all">{String(made.sample)}</dd></>}
                <dt className="text-muted">Kode</dt><dd className="m-0 font-mono text-[13px] text-head break-all">{made.code}</dd>
              </dl>
            )}
          </div>
        </div>
        <div className="flex justify-end gap-2 px-5 py-3.5 border-t border-border"><button type="button" className={BTN_OUTLINE} onClick={onClose}>Batal</button><button type="submit" className={BTN} disabled={!made}>Sisipkan</button></div>
      </form>
    </Modal>
  );
}
