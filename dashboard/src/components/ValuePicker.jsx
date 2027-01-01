import React from 'react';
import { VALUES } from '../lib/functions.js';
import { checkName } from '../lib/params.js';
import { BTN, BTN_OUTLINE, CHECKBOX, cx, INPUT, LABEL, SELECT } from '../lib/ui.js';
import { Modal, TextInput } from './common.jsx';

/* { params, data, session, parameter: [names] } available in this script.
   declare(name, def) turns a dynamic value into a BP parameter; its code is written together with this field. */
export const NamesContext = React.createContext(null);

// [key, title, prefix in code]
const FROM = [['params', 'BP parameters', 'data'], ['csv', 'CSV data', 'data'], ['session', 'From responses', 'session'], ['parameter', 'From channel', 'parameter']];
const HINT = { params: 'Parameters of this BP. Their rules are in the Parameters tab.', csv: 'Columns of the CSV row assigned to this VU.', session: 'Values saved by extracts in earlier requests.', parameter: 'From parameter.config.js, the same for every VU.' };

const nameOf = (n) => (typeof n === 'string' ? n : n.label);

/* Choose a dynamic value for one field. onPick(code) */
export function ValuePicker({ names, onPick, onClose }) {
  const [kind, setKind] = React.useState(names?.params?.length ? `data.${nameOf(names.params[0])}` : VALUES[0].id);
  const [saveAs, setSaveAs] = React.useState(null);      // null = write directly, text = parameter name
  const [forms, setForms] = React.useState({});
  const value = VALUES.find((v) => v.id === kind);
  const form = { ...Object.fromEntries((value?.fields || []).map(([k, , first]) => [k, first])), ...forms[kind] };
  let made = value ? null : { code: kind }, error = '';
  if (value) try { made = value.make(form); } catch (e) { error = e.message; }
  const source = FROM.find(([key, , base]) => names?.[key]?.some((n) => `${base}.${nameOf(n)}` === kind))?.[0];
  const named = Boolean(value && made?.param && saveAs !== null);
  if (named) try { checkName(saveAs.trim(), names.taken); made = { ...made, code: `data.${saveAs.trim()}` }; } catch (e) { error = saveAs.trim() ? e.message : 'Enter a parameter name.'; }
  const pick = () => { if (!made || error) return; if (named) names.declare(saveAs.trim(), made.param); onPick(made.code); };
  const row = (id, label, mono) => (
    <button key={id} type="button" aria-pressed={kind === id} onClick={() => setKind(id)} onDoubleClick={pick}
      className={cx('block w-full px-3 h-[28px] border-0 text-left truncate -outline-offset-2', mono && 'font-mono text-[13px]', kind === id ? 'bg-accent-soft text-head font-medium' : 'bg-transparent text-text hover:bg-surface-2')}>{label}</button>
  );
  const group = ([key, title, base]) => names?.[key]?.length > 0 && <React.Fragment key={key}>{head(title)}{names[key].map((n) => row(`${base}.${nameOf(n)}`, nameOf(n), true))}</React.Fragment>;
  const head = (text) => <h3 className="m-0 px-3 pt-3 pb-1 text-[12.5px] font-normal text-muted">{text}</h3>;
  return (
    <Modal label="Insert value" onClose={onClose}>
      <form className="grid grid-rows-[auto_minmax(0,1fr)_auto] w-[640px] h-[480px]" onSubmit={(e) => { e.preventDefault(); e.stopPropagation(); pick(); }}>
        <h2 className="m-0 px-5 py-3.5 text-[16px] font-semibold text-head border-b border-border">Insert value</h2>
        <div className="grid grid-cols-[230px_minmax(0,1fr)] min-h-0">
          <div className="overflow-auto scroll-thin border-r border-border pb-3">
            {FROM.slice(0, 1).map(group)}
            {head('Auto')}{VALUES.map((v) => row(v.id, v.label))}
            {FROM.slice(1).map(group)}
          </div>
          <div className="grid content-start gap-3.5 p-5 overflow-auto scroll-thin">
            <p className="m-0">{value ? value.hint : HINT[source]}</p>
            {value?.fields.map(([key, label, , options]) => {
              const props = { value: form[key], onChange: (e) => setForms({ ...forms, [kind]: { ...form, [key]: e.target.value } }) };
              return options
                ? <label key={`${kind}${key}`} className={LABEL}>{label}<select aria-label={label} className={SELECT} {...props}>{options.map((o) => <option key={o}>{o}</option>)}</select></label>
                : <TextInput key={`${kind}${key}`} label={label} spellCheck="false" {...props} />;
            })}
            {value && names?.declare && (
              <div className="grid gap-2">
                <label className={cx(CHECKBOX, '!items-start')}><input type="checkbox" className="m-0 mt-0.5 w-4 h-4 accent-accent" checked={saveAs !== null} onChange={(e) => setSaveAs(e.target.checked ? '' : null)} />
                  <span><span className="block text-head">Save as parameter</span><span className="block text-[12.5px] text-muted">The value is the same for all requests within an iteration, and can be configured in the Parameters tab.</span></span></label>
                {saveAs !== null && <input autoFocus aria-label="Parameter name" className={cx(INPUT, 'font-mono text-[13px]')} placeholder="Parameter name" spellCheck="false" value={saveAs} onChange={(e) => setSaveAs(e.target.value)} />}
              </div>
            )}
            {error ? <p role="alert" className="m-0 text-bad">{error}</p> : (
              <dl className="m-0 grid grid-cols-[64px_minmax(0,1fr)] gap-y-1.5 py-2.5 px-3 rounded bg-surface-2">
                {made.sample !== undefined && <><dt className="text-muted">Sample</dt><dd className="m-0 font-mono text-[13px] text-head break-all">{String(made.sample)}</dd></>}
                <dt className="text-muted">Code</dt><dd className="m-0 font-mono text-[13px] text-head break-all">{made.code}</dd>
              </dl>
            )}
          </div>
        </div>
        <div className="flex justify-end gap-2 px-5 py-3.5 border-t border-border"><button type="button" className={BTN_OUTLINE} onClick={onClose}>Cancel</button><button type="submit" className={BTN} disabled={!made || Boolean(error)}>Insert</button></div>
      </form>
    </Modal>
  );
}
