import React from 'react';
import { useStore } from '../lib/store.js';
import { CODE_BLOCK, cx } from '../lib/ui.js';

const ERROR = /\b(ERRO|ERROR|WARN|WARNING|FATA|PANIC)\b|\[(error|warning|fatal)\]|^\s*✗/;
const Chunk = React.memo(({ text }) => <div>{text}</div>);

/* Log dari createLog(). Mengikuti baris terbaru, kecuali user sedang menggulir ke atas. */
export function LogView({ log, onlyErrors, placeholder, className }) {
  const { chunks } = useStore(log);
  const ref = React.useRef(null);
  const follow = React.useRef(true);
  const shown = React.useMemo(() => (onlyErrors
    ? chunks.map((c) => ({ ...c, text: c.text.split('\n').filter((l) => ERROR.test(l)).join('\n') })).filter((c) => c.text)
    : chunks), [chunks, onlyErrors]);
  React.useLayoutEffect(() => {
    if (chunks.length === 0) follow.current = true;
    if (follow.current && ref.current) ref.current.scrollTop = ref.current.scrollHeight;
  }, [shown, chunks]);
  return (
    <pre ref={ref} tabIndex={0} aria-label="Log k6"
      onScroll={(e) => { const el = e.currentTarget; follow.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40; }}
      className={cx(CODE_BLOCK, 'py-2 px-3.5 whitespace-pre-wrap break-words -outline-offset-2', shown.length === 0 && 'text-muted', className)}>
      {shown.length === 0 ? (onlyErrors && chunks.length ? 'Tidak ada baris error.' : placeholder) : <>
        {chunks[0].id > 0 && <div className="text-muted">… (log awal dipotong)</div>}
        {shown.map((c) => <Chunk key={c.id} text={c.text} />)}
      </>}
    </pre>
  );
}
