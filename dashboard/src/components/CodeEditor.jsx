import React from 'react';
import { FRAMEWORK } from '../lib/functions.js';
import { commentLines, expand, findAll, formatIndent, highlight, importEdit, indentLines, newLine, placeOf, suggest } from '../lib/codeText.js';
import { BTN_GHOST, BTN_ICON, cx, INPUT } from '../lib/ui.js';
import { Icon } from './Icon.jsx';
import { Messages, Notice } from './common.jsx';

const LINE = 21, PAD = 12, MAX_RICH = 300_000;   // di atas ini: kotak teks biasa supaya mengetik tetap ringan
const FONT = 'font-mono text-[13px] leading-[21px] [tab-size:4]';

/* Kode yang bisa diedit penuh. error = pesan di atasnya. Untuk teks non-kode: plain.
   names  : { session, data, parameter } untuk saran otomatis
   reveal : { at } → kursor dipindah ke posisi itu saat berubah
   insert : { name } → fungsi framework disisipkan di kursor saat berubah; { format } → indentasi dirapikan
   onCaret: (posisi) dipanggil saat kursor pindah                                      */
export function CodeArea({ error: problem, plain, ...props }) {
  // Kode yang sedang diketik hampir selalu salah sesaat: tunggu berhenti mengetik dulu,
  // supaya pesannya tidak muncul-hilang dan menggeser teks.
  const [error, setError] = React.useState(problem);
  React.useEffect(() => {
    const t = setTimeout(() => setError(problem), problem ? 900 : 0);
    return () => clearTimeout(t);
  }, [problem, props.value]);
  return (
    <div className="grid grid-rows-[auto_minmax(0,1fr)] h-full min-h-0 bg-surface">
      <Messages>{error && <Notice>{error}</Notice>}</Messages>
      {plain || props.value.length > MAX_RICH ? <PlainText {...props} /> : <CodeEditor {...props} />}
    </div>
  );
}

const PlainText = ({ value, onChange, label, readOnly }) => (
  <textarea aria-label={label} spellCheck={false} wrap="off" value={value} readOnly={readOnly} onChange={(e) => onChange(e.target.value)}
    onKeyDown={(e) => { if (e.key === 'Tab' && !e.shiftKey) { e.preventDefault(); document.execCommand('insertText', false, '    '); } }}
    className={cx(FONT, 'row-start-2 w-full h-full resize-none border-0 bg-surface text-head py-3 px-4 scroll-thin focus:outline-none')} />
);

const Line = React.memo(({ html }) => <div className="h-[21px]" dangerouslySetInnerHTML={{ __html: html }} />);

// execCommand menjaga Ctrl+Z browser, termasuk untuk perubahan yang dibuat editor ini.
function put(ta, start, end, text, from, to = from) {
  ta.focus({ preventScroll: true });
  ta.setSelectionRange(start, end);
  if (text) document.execCommand('insertText', false, text); else if (end > start) document.execCommand('delete');
  ta.setSelectionRange(from, to);
}

/* Teks yang diketik ada di <textarea> yang transparan; warnanya digambar persis di bawahnya. */
function CodeEditor({ value, onChange, label, readOnly, names, reveal, insert, onCaret }) {
  const box = React.useRef(null), ta = React.useRef(null), ruler = React.useRef(null);
  const [caret, setCaret] = React.useState(0);
  const [hint, setHint] = React.useState(null);     // { from, items, at }
  const [find, setFind] = React.useState(null);     // { query, replace, both, at }
  const listId = React.useId();
  const lines = React.useMemo(() => highlight(value), [value]);
  const hits = React.useMemo(() => findAll(value, find?.query), [value, find?.query]);
  const char = () => ruler.current.getBoundingClientRect().width / 50;
  const spot = (at) => { const { line, col } = placeOf(value, at); return { top: PAD + line * LINE, left: `calc(16px + ${col}ch)`, line, col }; };

  const show = React.useCallback((src, at) => {
    const el = box.current, { line, col } = placeOf(src, at), top = PAD + line * LINE, x = col * char();
    if (top < el.scrollTop + LINE || top > el.scrollTop + el.clientHeight - 3 * LINE) el.scrollTop = top - el.clientHeight / 3;
    if (x < el.scrollLeft || x > el.scrollLeft + el.clientWidth - 120) el.scrollLeft = Math.max(0, x - el.clientWidth / 2);
  }, []);
  React.useEffect(() => {
    if (!reveal) return;
    ta.current.focus({ preventScroll: true }); ta.current.setSelectionRange(reveal.at, reveal.at); setCaret(reveal.at); show(ta.current.value, reveal.at);
  }, [reveal, show]);

  React.useEffect(() => {
    if (!insert || readOnly) return undefined;
    // Ditunda: di dalam effect React mengembalikan isi textarea ke nilai lama.
    const t = setTimeout(() => {
      if (insert.format) { format(); return; }
      const el = ta.current, src = el.value, start = el.selectionStart, line = src.slice(src.lastIndexOf('\n', start - 1) + 1, start);
      place(start, expand(FRAMEWORK[insert.name][0], /^[ \t]*/.exec(line)[0]), insert.name);
      show(el.value, el.selectionStart);
    });
    return () => clearTimeout(t);
  }, [insert]); // eslint-disable-line react-hooks/exhaustive-deps

  const moved = () => {
    const at = ta.current.selectionStart;
    if (at === caret) return;
    setCaret(at); onCaret?.(at);
    setHint((h) => (h && at >= h.from && /^[\w$]*$/.test(ta.current.value.slice(h.from, at)) ? h : null));
  };
  const ask = (asked) => {
    if (readOnly) return;
    const el = ta.current, found = el.selectionStart === el.selectionEnd && suggest(el.value, el.selectionStart, names, asked);
    setHint(found ? { ...found, at: 0 } : null);
  };
  const typed = (e) => {
    onChange(e.target.value);
    setCaret(e.target.selectionStart);
    const type = e.nativeEvent.inputType;
    if (type === 'insertText' && /^[\w$.]$/.test(e.nativeEvent.data || '')) ask(false);
    else if (type === 'deleteContentBackward' && hint) ask(false);
    else setHint(null);
  };
  function format() {
    const el = ta.current, src = el.value, next = formatIndent(src);
    if (next === src) return;
    // Kursor tetap di baris dan huruf yang sama.
    const { line } = placeOf(src, el.selectionStart), past = src.slice(0, el.selectionStart).split('\n')[line].trimStart().length;
    const lines = next.split('\n'), row = lines[line], at = lines.slice(0, line).join('\n').length + (line ? 1 : 0) + Math.min(row.length, row.length - row.trimStart().length + past);
    put(el, 0, src.length, next, at); setHint(null); setCaret(at); show(next, at);
  }
  // Tulis teks di start (menggantikan pilihan), sekalian import-nya.
  function place(start, { text, caret: at }, name) {
    const el = ta.current;
    put(el, start, el.selectionEnd, text, start + at);
    const edit = name && importEdit(el.value, name);
    if (edit) { const shift = edit.text.length - (edit.end - edit.start); put(el, edit.start, edit.end, edit.text, start + at + (edit.start <= start ? shift : 0)); }
    setHint(null); setCaret(el.selectionStart);
  }
  const accept = (item) => {
    const el = ta.current, start = hint.from, src = el.value;
    const indent = /^[ \t]*/.exec(src.slice(src.lastIndexOf('\n', start - 1) + 1))[0];
    // Sudah diikuti "(" atau ":" → cukup namanya.
    const what = /^\s*[(:]/.test(src.slice(el.selectionEnd)) ? { text: item.label, caret: item.label.length } : expand(item.insert, indent);
    place(start, what, item.known && item.label);
  };

  // ── Cari & ganti ───────────────────────────────────────────────────────────
  const openFind = (both) => {
    const el = ta.current, picked = el.value.slice(el.selectionStart, el.selectionEnd);
    const query = picked && !picked.includes('\n') ? picked : find?.query || '';
    const first = findAll(el.value, query).findIndex((p) => p >= el.selectionStart);
    setFind({ replace: '', ...find, query, both: both && !readOnly, at: Math.max(0, first) }); setHint(null);
  };
  const step = (dir) => { if (!hits.length) return; const at = (find.at + dir + hits.length) % hits.length; setFind({ ...find, at }); show(value, hits[at]); };
  const search = (query) => { const list = findAll(value, query), at = Math.max(0, list.findIndex((p) => p >= caret)); setFind({ ...find, query, at }); if (list.length) show(value, list[at]); };
  const closeFind = () => { const at = hits[find.at]; setFind(null); ta.current.focus({ preventScroll: true }); if (at !== undefined) ta.current.setSelectionRange(at, at + find.query.length); };
  const replaceOne = (e) => {
    const at = hits[find.at];
    if (at === undefined) return;
    const field = e.currentTarget;
    put(ta.current, at, at + find.query.length, find.replace, at + find.replace.length);
    field.focus();
    const next = findAll(ta.current.value, find.query), to = next.findIndex((p) => p >= at + find.replace.length);
    setFind({ ...find, at: Math.max(0, to) }); if (next.length) show(ta.current.value, next[Math.max(0, to)]);
  };
  const replaceAll = (e) => {
    if (!hits.length) return;
    const field = e.currentTarget;
    let out = '', from = 0;
    for (const at of hits) { out += value.slice(from, at) + find.replace; from = at + find.query.length; }
    put(ta.current, hits[0], from, out.slice(hits[0]), hits[0]); field.focus(); setFind({ ...find, at: 0 });
  };

  const onKeyDown = (e) => {
    const el = ta.current, a = el.selectionStart, b = el.selectionEnd, src = el.value, mod = e.ctrlKey || e.metaKey, key = e.key.toLowerCase();
    if (mod && (key === 'f' || key === 'h')) { e.preventDefault(); openFind(key === 'h'); return; }
    if (e.shiftKey && e.altKey && e.code === 'KeyF') { e.preventDefault(); if (!readOnly) format(); return; }
    if (e.key === 'F3') { e.preventDefault(); if (find) step(e.shiftKey ? -1 : 1); else openFind(false); return; }
    if (readOnly) return;
    if (hint && !mod) {
      const go = { ArrowDown: 1, ArrowUp: -1 }[e.key];
      if (go) { e.preventDefault(); setHint({ ...hint, at: (hint.at + go + hint.items.length) % hint.items.length }); return; }
      if (e.key === 'Enter' || e.key === 'Tab') { e.preventDefault(); accept(hint.items[hint.at]); return; }
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setHint(null); return; }
    }
    if (mod && e.code === 'Space') { e.preventDefault(); ask(true); return; }
    const lineEdit = mod && e.key === '/' ? commentLines(src, a, b) : e.key === 'Tab' && !e.shiftKey && src.slice(a, b).includes('\n') ? indentLines(src, a, b) : null;
    if (lineEdit) { e.preventDefault(); put(el, lineEdit.start, lineEdit.end, lineEdit.text, lineEdit.from, lineEdit.to); return; }
    if (e.key === 'Tab' && !e.shiftKey) { e.preventDefault(); put(el, a, b, '    ', a + 4); return; }   // Shift+Tab tetap untuk pindah fokus
    if (e.key === 'Enter' && !mod && !e.nativeEvent.isComposing) { e.preventDefault(); const n = newLine(src, a, b); put(el, a, b, n.text, a + n.caret); show(el.value, a + n.caret); }
  };

  const here = placeOf(value, Math.min(caret, value.length));
  const popup = hint && spot(hint.from), above = popup && popup.top + LINE + 232 > (box.current?.scrollTop ?? 0) + (box.current?.clientHeight ?? 999) && popup.top > 240;
  return (
    <div className="relative row-start-2 grid grid-rows-[auto_minmax(0,1fr)] min-h-0 min-w-0">
      {find ? (
        <div role="search" aria-label="Cari di kode" className="flex flex-wrap items-center gap-2 px-3 py-1.5 border-b border-border bg-surface-2"
          onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); closeFind(); } else if (e.key === 'F3') { e.preventDefault(); step(e.shiftKey ? -1 : 1); } }}>
          <input aria-label="Cari" autoFocus value={find.query} placeholder="Cari" onChange={(e) => search(e.target.value)} onFocus={(e) => e.target.select()}
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); step(e.shiftKey ? -1 : 1); } }} className={cx(INPUT, '!w-[220px] !h-7 font-mono text-[13px]')} />
          <span role="status" className="min-w-[76px] text-[12.5px] text-muted tabular-nums">{find.query ? hits.length ? `${Math.min(find.at, hits.length - 1) + 1} dari ${hits.length}` : 'Tidak ada' : ''}</span>
          <button type="button" className={BTN_ICON} aria-label="Sebelumnya" title="Sebelumnya (Shift+F3)" disabled={!hits.length} onClick={() => step(-1)}><Icon name="up" /></button>
          <button type="button" className={BTN_ICON} aria-label="Berikutnya" title="Berikutnya (F3)" disabled={!hits.length} onClick={() => step(1)}><Icon name="downArrow" /></button>
          {find.both ? (
            <>
              <input aria-label="Ganti dengan" value={find.replace} placeholder="Ganti dengan" onChange={(e) => setFind({ ...find, replace: e.target.value })}
                onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); replaceOne(e); } }} className={cx(INPUT, '!w-[200px] !h-7 font-mono text-[13px]')} />
              <button type="button" className={BTN_GHOST} disabled={!hits.length} onClick={replaceOne}>Ganti</button>
              <button type="button" className={BTN_GHOST} disabled={!hits.length} onClick={replaceAll}>Ganti semua</button>
            </>
          ) : !readOnly && <button type="button" className={BTN_GHOST} onClick={() => setFind({ ...find, both: true })}>Ganti…</button>}
          <span className="flex-1" />
          <button type="button" className={BTN_ICON} aria-label="Tutup pencarian" title="Tutup (Esc)" onClick={closeFind}><Icon name="x" /></button>
        </div>
      ) : <span />}
      <div ref={box} className={cx(FONT, 'relative overflow-auto scroll-thin bg-surface')}>
        <div className="grid grid-cols-[auto_minmax(0,1fr)] w-max min-w-full min-h-full">
          <div aria-hidden="true" className="sticky left-0 z-10 bg-surface border-r border-border-soft py-3 pl-3 pr-2.5 text-right text-muted select-none whitespace-pre">{lines.map((_, i) => i + 1).join('\n')}</div>
          <div className="relative grid">
            <div aria-hidden="true" className="absolute inset-x-0 h-[21px] bg-surface-2" style={{ top: PAD + here.line * LINE }} />
            {find && hits.slice(0, 500).map((at, i) => { const s = spot(at); return <div key={at} aria-hidden="true" className={cx('absolute h-[21px] rounded-[2px]', i === find.at ? 'bg-accent-line' : 'bg-accent-soft')} style={{ top: s.top, left: s.left, width: `${find.query.length}ch` }} />; })}
            <div aria-hidden="true" className="relative [grid-area:1/1] py-3 pl-4 pr-16 text-head whitespace-pre pointer-events-none">
              <span ref={ruler} className="absolute invisible">{'0'.repeat(50)}</span>
              {lines.map((html, i) => <Line key={i} html={html} />)}
            </div>
            <textarea ref={ta} aria-label={label} spellCheck={false} autoCapitalize="off" autoComplete="off" wrap="off" value={value} readOnly={readOnly}
              aria-autocomplete="list" aria-expanded={Boolean(hint)} aria-controls={hint ? listId : undefined} aria-activedescendant={hint ? `${listId}-${hint.at}` : undefined}
              onChange={typed} onSelect={moved} onKeyDown={onKeyDown} onBlur={() => setHint(null)}
              className={cx(FONT, 'relative [grid-area:1/1] w-full h-full resize-none overflow-hidden border-0 bg-transparent text-transparent caret-head py-3 pl-4 pr-0 whitespace-pre focus:outline-none selection:bg-accent/30 selection:text-transparent')} />
            {hint && (
              <ul id={listId} role="listbox" aria-label="Saran" className="absolute z-20 m-0 p-1 list-none w-max min-w-[220px] max-w-[520px] max-h-[224px] overflow-auto scroll-thin bg-surface border border-border rounded shadow-xl"
                style={{ left: popup.left, ...(above ? { top: popup.top - 4, transform: 'translateY(-100%)' } : { top: popup.top + LINE + 2 }) }}>
                {hint.items.map((it, i) => (
                  <li key={it.label} id={`${listId}-${i}`} role="option" aria-selected={i === hint.at} ref={i === hint.at ? (el) => el?.scrollIntoView({ block: 'nearest' }) : undefined}
                    onMouseDown={(e) => { e.preventDefault(); accept(it); }} className={cx('flex items-baseline gap-4 px-2 rounded-[3px] cursor-pointer', i === hint.at ? 'bg-accent-soft text-head' : 'hover:bg-surface-2')}>
                    <span className="flex-1">{it.label}</span>{it.detail && <span className="font-sans text-[12.5px] text-muted truncate">{it.detail}</span>}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
