import React from 'react';
import { toRule } from '../../../framework/data/dataRule.js';
import { formatDate, isDateFormat } from '../../../framework/utils/dateHelper.js';
import { ruleOfParam } from '../../../framework/data/params.js';
import { parseTable } from '../../shared/csv.js';
import { plural } from '../lib/format.js';
import { postJson } from '../lib/api.js';
import { CHARS_TEXT, checkName, isFixed, sampleOf, TYPES, UNIT_TEXT, UPDATE_TEXT, writeParam } from '../lib/params.js';
import { BTN, BTN_OUTLINE, CHECKBOX, cx, LABEL, SELECT } from '../lib/ui.js';
import { Field, INVALID_TEXT, InvalidContext, useInvalid } from './Field.jsx';
import { Icon } from './Icon.jsx';
import { RuleFields } from './RuleFields.jsx';
import { Modal, Notice } from './common.jsx';

const Hint = ({ children }) => <p className="m-0 text-[12.5px] text-muted">{children}</p>;
export const Choice = ({ label, value, options, onChange, disabled }) => (
  <label className={LABEL}>{label}
    <select aria-label={label} className={SELECT} value={value} disabled={disabled} onChange={(e) => onChange(e.target.value)}>{options.map(([v, text]) => <option key={v} value={v}>{text}</option>)}</select>
  </label>
);
const FORMATS = ['YYYY-MM-DD', 'DD/MM/YYYY', 'DD-MM-YYYY', 'YYYYMMDD', 'DD MMM YYYY', 'YYYY-MM-DD HH:mm:ss', 'YYYY-MM-DDTHH:mm:ss+07:00', 'YYYYMMDDHHmmss', 'YYYYMMDDHHmmssSSS', 'HH:mm:ss', 'HHmmss', 'EPOCH_MS'];
const whole = (v, min = -1e15) => { const n = Number(v); if (!v.trim() || !Number.isInteger(n) || n < min) throw new Error(min > -1e15 ? `Enter a whole number, at least ${min}.` : 'Enter a whole number.'); return n; };
const optional = (v) => (v.trim() ? whole(v, 1) : undefined);

/* Fields of one parameter other than CSV. onChange(new def) throws an Error when the content is wrong. */
export function ParamFields({ def, onChange }) {
  const set = (more) => onChange({ ...def, ...more });
  const number = (key, label, min) => <Field label={label} value={String(def[key] ?? '')} commit={(v) => set({ [key]: whole(v, min) })} inputMode="numeric" />;
  const digits = <Field label="Number of digits (optional)" value={String(def.digits ?? '')} placeholder="e.g. 5 → 00001" commit={(v) => set({ digits: optional(v) })} inputMode="numeric" />;
  const body = {
    time: () => (
      <>
        <Choice label="Example formats" value={FORMATS.includes(def.format) ? def.format : ''} onChange={(format) => format && set({ format })}
          options={[['', 'Custom format'], ...FORMATS.map((f) => [f, `${formatDate(new Date(), f)}   ${f === 'EPOCH_MS' ? 'milliseconds since 1970' : f}`])]} />
        <Field label="Format" value={def.format} commit={(v) => { if (!isDateFormat(v)) throw new Error('No date or time parts yet. Example: YYYY-MM-DD or HHmmss.'); set({ format: v }); }}
          hint="YYYY year, MM month, DD day, HH hour, mm minute, ss second, SSS millisecond. Other text is written as is: uniqHHMMSS." />
        <div className="grid grid-cols-2 gap-3">
          <Field label="Shift time" value={String(def.offset ?? 0)} commit={(v) => set({ offset: whole(v), unit: def.unit || 'day' })} inputMode="numeric" />
          <Choice label="Unit" value={def.unit || 'day'} onChange={(unit) => set({ unit })} options={Object.entries(UNIT_TEXT)} />
        </div>
      </>
    ),
    text: () => <Field label="Content" value={String(def.value ?? '')} commit={(v) => set({ value: v })} hint="To combine other parameters, write their names inside { }. Example: INV-{date}-{vu}" />,
    number: () => <><div className="grid grid-cols-2 gap-3">{number('min', 'From')}{number('max', 'To', def.min)}</div>{digits}</>,
    list: () => (
      <>
        <Field multiline rows={4} label="Options, one per line" value={def.values.join('\n')}
          commit={(v) => { const values = v.split('\n').map((s) => s.trim()).filter(Boolean).map((s) => def.values.find((x) => String(x) === s) ?? s); if (!values.length) throw new Error('Enter at least one option.'); set({ values }); }} />
        <Choice label="Selection" value={def.next || 'random'} onChange={(next) => set({ next })} options={[['random', 'Random'], ['sequential', 'Sequential']]} />
      </>
    ),
    unique: () => <Field label="Prefix (optional)" value={def.prefix || ''} commit={(v) => set({ prefix: v.trim() || undefined })} hint="Followed by 16 digits that never repeat, across all VUs and later runs." />,
    randomText: () => (
      <div className="grid grid-cols-2 gap-3">{number('length', 'Length', 1)}
        <Choice label="Content" value={def.chars || 'alnum'} onChange={(chars) => set({ chars })} options={[...Object.entries(CHARS_TEXT), ...(def.chars && !CHARS_TEXT[def.chars] ? [[def.chars, `From ${def.chars}`]] : [])]} /></div>
    ),
    uuid: () => <Hint>For a request id or idempotency key.</Hint>,
    vuser: () => <>{digits}<Hint>VU number across the whole test, starting at 1.</Hint></>,
    iteration: () => <>{digits}<Hint>Counted separately by each VU, starting at 1.</Hint></>,
  }[def.type];
  return (
    <>
      {body?.()}
      {!isFixed(def.type) && <Choice label="Update value" value={def.update || 'iteration'} onChange={(update) => set({ update })} options={Object.entries(UPDATE_TEXT)} />}
    </>
  );
}

export const Sample = ({ value, onAgain, label = 'Sample value' }) => (
  <div className="flex items-center gap-2 py-2 pl-3 pr-1.5 rounded bg-surface-2 min-w-0">
    <span className="grid min-w-0 flex-1"><span className="text-[12.5px] text-muted">{label}</span><output title={value === undefined ? undefined : String(value)} className="font-mono text-[14px] text-head break-all line-clamp-2">{value === undefined || value === '' ? <span className="font-sans text-muted">{value === '' ? '(empty)' : 'none yet'}</span> : String(value)}</output></span>
    {onAgain && <button type="button" className="grid place-items-center w-7 h-7 shrink-0 rounded border-0 bg-transparent text-muted hover:text-head" aria-label="Another sample" title="Another sample" onClick={onAgain}><Icon name="reload" /></button>}
  </div>
);

const NEW = '';
/* Add parameter. files = data files in the BP folder; tables[file] = { columns, first }; main = the BP dataset file.
   onAdd({ name, def }) · onAddCsv({ file, columns, rule }) throw an Error when they cannot. */
export function AddParam({ folder, files, tables, loadTable, main, taken, samples, onAdd, onAddCsv, onClose }) {
  const [channel, bp] = folder.split('/');
  const [type, setType] = React.useState('time');
  const [name, setName] = React.useState('');
  const [defs, setDefs] = React.useState({});
  const [error, setError] = React.useState('');
  const [again, setAgain] = React.useState(0);
  const [invalid, report] = useInvalid();
  const def = defs[type] || { type, ...TYPES[type][2] };
  const csv = type === 'csv';

  const [file, setFile] = React.useState(files.find((f) => f !== main) ?? files[0] ?? NEW);
  const [off, setOff] = React.useState([]);                     // columns left out
  const [fresh, setFresh] = React.useState({ name: files.length ? '' : `${bp}_data.csv`, text: '' });
  const [rule, setRule] = React.useState(null);
  const upload = React.useRef(null);
  React.useEffect(() => { if (csv && file) loadTable(file); setOff([]); }, [csv, file]); // eslint-disable-line react-hooks/exhaustive-deps
  const columns = file === NEW ? parseTable(fresh.text).columns : tables[file]?.columns || [];
  const first = !main, used = file !== NEW && file === main;   // first file: all of its columns are readable right away
  const shownRule = rule || toRule(first ? null : { update: 'iteration' });
  const sample = React.useMemo(() => { try { return csv ? undefined : sampleOf(def, samples); } catch { return undefined; } }, [csv, def, samples, again]); // eslint-disable-line react-hooks/exhaustive-deps

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    try {
      if (invalid.current.size) throw new Error(INVALID_TEXT);
      if (!csv) { checkName(name.trim(), taken); writeParam(def); onAdd({ name: name.trim(), def }); return; }
      const picked = columns.filter((c) => first || !off.includes(c));
      if (!picked.length) throw new Error(file === NEW ? 'Enter the column names first.' : 'Select at least one column.');
      let target = file;
      if (file === NEW) {
        target = /\.(csv|dat)$/i.test(fresh.name.trim()) ? fresh.name.trim() : `${fresh.name.trim()}.csv`;
        if (!fresh.name.trim()) throw new Error('Enter the file name first.');
        if (files.includes(target)) throw new Error(`${target} already exists. Select it from the File list.`);
        const text = fresh.text.includes('\n') ? fresh.text : `${columns.join(',')}\n${columns.map((c) => `value_${c}`).join(',')}\n`;
        await postJson('/api/scripts/data', { channel, bp, file: target, text });
        await loadTable(target);
      }
      onAddCsv({ file: target, columns: picked, rule: shownRule, whole: first });
    } catch (err) { setError(err.message); }
  };
  return (
    <Modal label="Add parameter" onClose={onClose}>
      <form onSubmit={submit} className="grid grid-rows-[auto_minmax(0,1fr)_auto] w-[700px] max-w-[calc(100vw-32px)] h-[560px] max-h-[calc(100vh-32px)]">
        <h2 className="m-0 px-5 py-3.5 text-[16px] font-semibold text-head border-b border-border">Add parameter</h2>
        <div className="grid grid-cols-[220px_minmax(0,1fr)] min-h-0">
          <div role="radiogroup" aria-label="Parameter type" className="overflow-auto scroll-thin border-r border-border py-2">
            {Object.entries(TYPES).map(([id, [label, vugen]]) => (
              <label key={id} className={cx('grid px-4 py-1.5 cursor-pointer has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:-outline-offset-2 has-[:focus-visible]:outline-accent', type === id ? 'bg-accent-soft' : 'hover:bg-surface-2')}>
                <input type="radio" name="type" className="sr-only" checked={type === id} onChange={() => { setType(id); setError(''); }} />
                <span className={cx('text-head', type === id && 'font-medium')}>{label}</span>{vugen && <span className="text-[12.5px] text-muted">{vugen}</span>}
              </label>
            ))}
          </div>
          <div className="grid content-start gap-3.5 p-5 overflow-auto scroll-thin">
            <InvalidContext.Provider value={report}>
              {!csv && <Field key="name" label="Name" autoFocus value={name} placeholder="e.g. orderDate" commit={(v) => { if (v.trim()) checkName(v.trim(), taken); setName(v.trim()); }} hint={<>Read with <code className="font-mono text-head">data.{name || 'name'}</code></>} />}
              {!csv && <ParamFields key={type} def={def} onChange={(next) => { writeParam(next); setDefs({ ...defs, [type]: next }); }} />}
            </InvalidContext.Provider>
            {csv && (
              <>
                <Choice label="File" value={file} onChange={(v) => { setFile(v); setRule(null); }} options={[...files.map((f) => [f, f]), [NEW, 'New CSV file…']]} />
                {file === NEW && (
                  <>
                    <label className={LABEL}>File name<input aria-label="File name" className={SELECT} value={fresh.name} placeholder="e.g. stock.csv" onChange={(e) => setFresh({ ...fresh, name: e.target.value })} /></label>
                    {fresh.text.includes('\n') ? <Hint>Content from the selected file: {plural(parseTable(fresh.text).rows.length, 'row')}, columns {columns.join(', ')}.</Hint>
                      : <label className={LABEL}>Column names, separated by commas<input aria-label="Column names" className={SELECT} value={fresh.text} placeholder="username, password" onChange={(e) => setFresh({ ...fresh, text: e.target.value.replace(/,\s+/g, ',') })} /></label>}
                    <button type="button" className={cx(BTN_OUTLINE, 'w-max')} onClick={() => upload.current.click()}><Icon name="file" />Choose from this computer</button>
                    <input ref={upload} type="file" accept=".csv,.dat,.txt" hidden aria-label="CSV file from this computer" onChange={async (e) => { const f = e.target.files[0]; e.target.value = ''; if (f) setFresh({ name: f.name.replace(/\.txt$/i, '.csv'), text: await f.text() }); }} />
                  </>
                )}
                {used ? <Notice tone="good">All columns of {file} are already in the list: {columns.join(', ')}.</Notice> : columns.length > 0 && (
                  <>
                    {first ? file !== NEW && <Hint>All columns are ready to use: <span className="font-mono text-head">{columns.join(', ')}</span>.</Hint> : (
                      <fieldset className="m-0 p-0 border-0 grid gap-1.5"><legend className="p-0 mb-1 text-[12.5px] text-muted">Columns to use as parameters</legend>
                        {columns.map((c) => <label key={c} className={CHECKBOX}><input type="checkbox" className="m-0 w-4 h-4 accent-accent" checked={!off.includes(c)} onChange={(e) => setOff(e.target.checked ? off.filter((x) => x !== c) : [...off, c])} /><span className="font-mono text-[13px]">{c}</span></label>)}
                      </fieldset>
                    )}
                  </>
                )}
                {!used && <RuleFields rule={shownRule} onChange={(r) => setRule(toRule(r))} />}
              </>
            )}
            {error && <Notice>{error}</Notice>}
          </div>
        </div>
        <div className="flex items-center justify-end gap-2 px-5 py-2.5 min-h-[60px] border-t border-border">{!csv && <div className="flex-1 min-w-0 mr-3"><Sample value={sample} onAgain={() => setAgain(again + 1)} /></div>}<button type="button" className={BTN_OUTLINE} onClick={onClose}>Cancel</button><button type="submit" className={BTN} disabled={csv && used}>Add</button></div>
      </form>
    </Modal>
  );
}
export const ruleFromParam = (def) => toRule(ruleOfParam(def));
