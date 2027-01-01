import React from 'react';
import { createStore, useStore } from './store.js';

/* The line to go to in a file about to be opened, e.g. from search results. */
const jump = createStore({ path: null, line: 0 });
export const jumpTo = (path, line) => jump.set({ path, line });

/* The editor of file `path` calls open(position) once, as soon as its content is loaded. */
export function useJump(path, active, text, open) {
  const target = useStore(jump);
  React.useEffect(() => {
    if (!active || text === null || target.path !== path) return;
    jump.set({ path: null });
    const start = text.split('\n').slice(0, target.line - 1).reduce((n, l) => n + l.length + 1, 0);
    open(start + (/^\s*/.exec(text.slice(start).split('\n')[0])[0].length));
  }, [active, text, target, path]); // eslint-disable-line react-hooks/exhaustive-deps
}
