import React from 'react';
import { CODE_BLOCK, cx } from '../lib/ui.js';

const MAX_LOG = 300_000;   // karakter yang disimpan di browser
const CHUNK   = 8_000;     // satu potongan log = satu elemen
const PAINT_MS = 150;

/* Log disimpan sebagai potongan-potongan. Potongan yang sudah penuh tidak pernah
   berubah lagi, jadi browser hanya me-layout ekor log, bukan seluruh teksnya. */
export function useLogBuffer() {
  const [chunks, setChunks] = React.useState([]);
  const buf = React.useRef({ list: [], size: 0, id: 0 });
  const timer = React.useRef(null);
  React.useEffect(() => () => clearTimeout(timer.current), []);

  const append = React.useCallback((text) => {
    const b = buf.current;
    for (let rest = text; rest;) {
      const last = b.list.at(-1);
      const cut = rest.length > CHUNK ? rest.lastIndexOf('\n', CHUNK) + 1 || CHUNK : rest.length;
      const part = rest.slice(0, cut);
      rest = rest.slice(cut);
      // Potongan ditutup hanya di akhir baris: tiap potongan elemen blok sendiri.
      if (last && (last.text.length + part.length <= CHUNK || !last.text.endsWith('\n'))) b.list[b.list.length - 1] = { id: last.id, text: last.text + part };
      else b.list.push({ id: b.id++, text: part });
      b.size += part.length;
    }
    while (b.size > MAX_LOG && b.list.length > 1) b.size -= b.list.shift().text.length;
    timer.current ??= setTimeout(() => { timer.current = null; setChunks([...b.list]); }, PAINT_MS);
  }, []);
  const clear = React.useCallback(() => { buf.current = { list: [], size: 0, id: 0 }; setChunks([]); }, []);
  return [chunks, append, clear];
}

const Chunk = React.memo(({ text }) => <div>{text}</div>);

/* Mengikuti baris terbaru, kecuali user sedang menggulir ke atas. */
export function LogView({ chunks, visible = true, placeholder, className }) {
  const ref = React.useRef(null);
  const follow = React.useRef(true);
  React.useLayoutEffect(() => {
    if (chunks.length === 0) follow.current = true;
    if (visible && follow.current && ref.current) ref.current.scrollTop = ref.current.scrollHeight;
  }, [chunks, visible]);
  return (
    <pre ref={ref} tabIndex={0} aria-label="Log k6"
      onScroll={(e) => { const el = e.currentTarget; follow.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40; }}
      className={cx(CODE_BLOCK, 'py-3 px-4 whitespace-pre-wrap break-words', chunks.length === 0 && 'text-faint', className)}>
      {chunks.length === 0 ? placeholder : <>
        {chunks[0].id > 0 && <div className="text-faint">… (log awal dipotong)</div>}
        {chunks.map((c) => <Chunk key={c.id} text={c.text} />)}
      </>}
    </pre>
  );
}
