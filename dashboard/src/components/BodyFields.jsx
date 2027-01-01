import React from 'react';
import { contentTypeOf } from '../../../framework/data/fileTypes.js';
import { uploadFile } from '../lib/api.js';
import { appendItem, dropUnusedFiles, fileSources, readExpression, readText, removeItem, renameProp, replace, setProp, useFile, writeExpression, writeText } from '../lib/scriptTree.js';
import { BTN_ICON, BTN_OUTLINE, cx, SELECT } from '../lib/ui.js';
import { Field } from './Field.jsx';
import { Icon } from './Icon.jsx';
import { Notice, Segmented } from './common.jsx';

const Hint = ({ children }) => <p className="m-0 text-[12.5px] text-muted">{children}</p>;
const UPLOAD = '\0upload', MAX = 50 * 1024 * 1024;

/* Files for all BP panels: what is in the BP folder, and how to add to it.
   files: names; upload(file) → Promise of its name. null = files cannot be added here (template). */
export const FilesContext = React.createContext({ files: [], upload: null });

/* Uploads for one BP folder. Asks before a file with other content is replaced. */
export function useUploads({ channel, bp, files, enabled, onDone }) {
  const upload = React.useCallback(async (file) => {
    if (file.size > MAX) throw new Error(`${file.name} is larger than 50 MB.`);
    try { await uploadFile({ channel, bp }, file); }
    catch (e) {
      if (e.status !== 409) throw e;
      if (!window.confirm(`${file.name} already exists in the folder of this script, with different content. Replace it?`)) return null;
      await uploadFile({ channel, bp, overwrite: true }, file);
    }
    await onDone();
    return file.name;
  }, [channel, bp]); // eslint-disable-line react-hooks/exhaustive-deps
  return React.useMemo(() => ({ files, upload: enabled ? upload : null }), [files, upload, enabled]);
}

/* Pick a file from the BP folder, or from this computer. value: the chosen name, or ''. */
function FilePicker({ label, value, onPick, empty = 'Choose a file' }) {
  const { files, upload } = React.useContext(FilesContext);
  const input = React.useRef(null);
  const [state, setState] = React.useState({ busy: false, error: '' });
  const pick = (name) => { try { onPick(name); setState({ busy: false, error: '' }); } catch (e) { setState({ busy: false, error: e.message }); } };
  const choose = async (e) => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    setState({ busy: true, error: '' });
    try { const name = await upload(file); if (name) latest.current(name); else setState({ busy: false, error: '' }); }
    catch (err) { setState({ busy: false, error: err.message }); }
  };
  const latest = React.useRef(pick);
  latest.current = pick;   // the script may have changed while the file was sent
  const lost = value && !files.includes(value);
  return (
    <div className="grid gap-1 content-start min-w-0">
      <select aria-label={label} className={cx(SELECT, lost && '!border-bad')} value={value} disabled={state.busy} onChange={(e) => (e.target.value === UPLOAD ? input.current.click() : pick(e.target.value))}>
        {!value && <option value="">{state.busy ? 'Uploading…' : empty}</option>}
        {lost && <option value={value}>{value} (not found)</option>}
        {files.map((f) => <option key={f}>{f}</option>)}
        {upload && <option value={UPLOAD}>From this computer…</option>}
      </select>
      <input ref={input} type="file" hidden aria-label={`${label}: upload`} onChange={choose} />
      {state.error && <span role="alert" className="text-[12.5px] text-bad break-words">{state.error}</span>}
    </div>
  );
}

// In a form everything is sent as text, so 12 and '12' are the same.
const PLAIN = /^(-?\d+(\.\d+)?|true|false)$/;
const MODES = [['text', 'JSON or text'], ['form', 'Form with files'], ['file', 'File only']];

/* Body of one request: an object or text, a form with files, or the content of one file. */
export function BodyFields({ node, src, apply }) {
  const { object } = node, body = object.items.find((it) => it.key === 'body');
  const sources = fileSources(src), fileOf = (it) => sources.find((s) => s.id && s.id === (it?.shorthand ? it.key : it?.value?.source))?.file || '';
  const fields = body?.object?.items || [], files = fields.filter(fileOf);
  const actual = fileOf(body) ? 'file' : files.length ? 'form' : 'text';
  const [chosen, setChosen] = React.useState(null);      // chosen before the code shows it
  const mode = chosen ?? actual;
  // apply() with the files that are no longer used removed from the top of the script.
  const edit = (next) => apply(dropUnusedFiles(next));
  const set = (source) => setProp(src, object, 'body', source);
  const free = (base) => { let name = base; for (let i = 2; fields.some((f) => f.key === name); i++) name = `${base}${i}`; return name; };
  const add = (key, source) => (body?.object ? appendItem(src, body.object, `${key}: ${source}`) : set(`{ ${key}: ${source} }`));
  const type = files.length || fileOf(body) ? contentTypeOf(fileOf(files[0] ?? body)) : '';

  return (
    <div className="grid gap-3">
      <Segmented label="Body type" value={mode} options={MODES} onChange={setChosen} />
      {mode === 'text' && (
        <Field values="code" multiline rows={7} label="Body" value={body ? (body.shorthand ? body.key : readExpression(src, body.value)) : ''} placeholder={'{ id: session.orderId, qty: 2 }'}
          hint="An object or JSON is sent as JSON. Place the cursor on the value to replace, then click { } for a dynamic value."
          commit={(v) => edit(v.trim() ? setProp(src, object, 'body', writeExpression(src, (body?.value ?? object.items[0] ?? node).start, v)) : set(null))} />
      )}
      {mode === 'form' && (
        <div className="grid gap-2">
          {body && !body.object && <Notice tone="warn">The current body is not a list of fields. Adding a field here replaces it.</Notice>}
          {fields.length > 0 && <div aria-hidden="true" className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)_28px] gap-2 text-[12.5px] text-muted"><span>Field</span><span>Value or file</span></div>}
          {fields.map((it, i) => {
            const file = fileOf(it);
            return (
              <div key={i} className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)_28px] gap-2 items-start">
                {it.key && it.value && !it.shorthand ? (
                  <>
                    <Field bare label={`Field name ${i + 1}`} value={it.key} commit={(v) => apply(renameProp(src, it, v))} />
                    {file ? <FilePicker label={`File ${i + 1}`} value={file} onPick={(name) => apply(useFile(src, name, (id) => replace(src, it.value, id)))} />
                      : <Field bare values="text" label={`Field value ${i + 1}`} value={PLAIN.test(it.value.source) ? it.value.source : readText(it.value.source)} commit={(v) => apply(replace(src, it.value, writeText(v)))} />}
                  </>
                ) : file ? (
                  <><code className="self-center font-mono text-[13px] truncate">{it.key}</code><FilePicker label={`File ${i + 1}`} value={file} onPick={(name) => apply(useFile(src, name, (id) => replace(src, it, `${it.key}: ${id}`)))} /></>
                ) : <code className="col-span-2 self-center font-mono text-[12.5px] text-muted truncate">{it.source}</code>}
                <button type="button" aria-label={`Delete field ${it.key || it.source}`} title={`Delete field ${it.key || it.source}`} className={cx(BTN_ICON, 'mt-[3px] hover:!text-bad')}
                  onClick={() => { setChosen('form'); edit(fields.length === 1 ? set(null) : removeItem(src, body.object, i)); }}><Icon name="trash" size={14} /></button>
              </div>
            );
          })}
          <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-2 items-start">
            <button type="button" className={cx(BTN_OUTLINE, '!h-[34px]')} onClick={() => { setChosen('form'); apply(add(free('field'), "'value'")); }}><Icon name="plus" size={14} />Add field</button>
            <AddFile onPick={(name) => { setChosen(null); apply(useFile(src, name, (id) => add(free('file'), id))); }} />
          </div>
          <Hint>{files.length ? 'Sent as multipart/form-data, like a form in the browser. Headers for it are set automatically.' : 'Add a file. Without one, these fields are sent as JSON.'}</Hint>
        </div>
      )}
      {mode === 'file' && (
        <div className="grid gap-2">
          {body && !fileOf(body) && <Notice tone="warn">Choosing a file replaces the current body.</Notice>}
          <FilePicker label="File" value={fileOf(body)} onPick={(name) => { setChosen(null); apply(useFile(src, name, set)); }} />
          <Hint>{type ? `The request contains only the content of this file, sent as ${type}. To change that, add a Content-Type header.` : 'The request contains only the content of the file, for example for an upload address from a storage service.'}</Hint>
        </div>
      )}
      {mode !== 'text' && type && <Hint>Each VU keeps its own copy in memory: use small files for tests with many VUs.</Hint>}
    </div>
  );
}

/* Starts again empty after every file. */
const AddFile = ({ onPick }) => { const [n, setN] = React.useState(0); return <FilePicker key={n} label="Add file" empty="Add file…" value="" onPick={(name) => { onPick(name); setN(n + 1); }} />; };
