import React from 'react';

/* Small state store outside components. Used for the running test: the header, status, and Run
   module read the same data, and only what changed is redrawn. */
export function createStore(initial) {
  let state = initial;
  const listeners = new Set();
  return {
    get: () => state,
    set(patch) { state = { ...state, ...(typeof patch === 'function' ? patch(state) : patch) }; listeners.forEach((fn) => fn()); },
    subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },
  };
}
// select must return a value whose reference is stable when its content does not change.
export const useStore = (store, select = (s) => s) => React.useSyncExternalStore(store.subscribe, () => select(store.get()));
