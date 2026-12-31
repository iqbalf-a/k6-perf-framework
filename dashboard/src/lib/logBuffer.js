import { createStore } from './store.js';

const MAX_LOG  = 300_000;   // karakter yang disimpan di browser
const CHUNK    = 8_000;     // satu potongan log = satu elemen
const PAINT_MS = 150;

/* Log disimpan sebagai potongan-potongan. Potongan yang sudah penuh tidak pernah
   berubah lagi, jadi browser hanya me-layout ekor log, bukan seluruh teksnya. */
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
        // Potongan ditutup hanya di akhir baris: tiap potongan elemen blok sendiri.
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
