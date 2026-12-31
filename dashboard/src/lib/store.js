import React from 'react';

/* Penyimpan keadaan kecil di luar komponen. Dipakai untuk test yang berjalan: header,
   status, dan modul Run membaca data yang sama, dan hanya yang berubah yang digambar. */
export function createStore(initial) {
  let state = initial;
  const listeners = new Set();
  return {
    get: () => state,
    set(patch) { state = { ...state, ...(typeof patch === 'function' ? patch(state) : patch) }; listeners.forEach((fn) => fn()); },
    subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },
  };
}
// select harus mengembalikan nilai yang referensinya tetap bila isinya tidak berubah.
export const useStore = (store, select = (s) => s) => React.useSyncExternalStore(store.subscribe, () => select(store.get()));
