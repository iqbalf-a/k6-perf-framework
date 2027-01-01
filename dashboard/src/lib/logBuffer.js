import { createStore } from './store.js';

const MAX_LOG  = 300_000;   // characters kept in the browser
const CHUNK    = 8_000;     // one log chunk = one element
const PAINT_MS = 150;

/* The log is kept in chunks. A full chunk never changes again, so the browser only lays out
   the tail of the log, not the entire text. */
export function createLog() {
  const store = createStore({ chunks: [] });
  let list = [], size = 0, id = 0, timer = null;
  const paint = () => { timer = null; store.set({ chunks: [...list] }); };
  return {
    ...store,
    append(text) {
      for (let rest = text; rest;) {
        const last = list.at(-1);
        const cut = rest.length > CHUNK ? rest.lastIndexOf('\n', CHUNK) + 1 || CHUNK : rest.length;
        const part = rest.slice(0, cut);
        rest = rest.slice(cut);
        // Chunks are only closed at the end of a line: each chunk is its own block element.
        if (last && (last.text.length + part.length <= CHUNK || !last.text.endsWith('\n'))) list[list.length - 1] = { id: last.id, text: last.text + part };
        else list.push({ id: id++, text: part });
        size += part.length;
      }
      while (size > MAX_LOG && list.length > 1) size -= list.shift().text.length;
      timer ??= setTimeout(paint, PAINT_MS);
    },
    clear() { clearTimeout(timer); list = []; size = 0; id = 0; paint(); },
  };
}
