import React from 'react';
import { GROUPS } from '../lib/functions.js';
import { BTN_ICON, BTN_OUTLINE, cx, INPUT } from '../lib/ui.js';
import { Icon } from './Icon.jsx';
import { Panel } from './common.jsx';

/* Framework function list next to the code. onInsert(name) puts it at the cursor. */
export function FunctionList({ onInsert, onClose, readOnly }) {
  const [query, setQuery] = React.useState('');
  const [open, setOpen] = React.useState(null);
  const q = query.trim().toLowerCase();
  const groups = GROUPS.map(([title, table]) => [title, Object.entries(table).filter(([name, [, detail]]) => !q || `${name} ${detail}`.toLowerCase().includes(q))]).filter(([, rows]) => rows.length);
  return (
    <Panel title="Functions" actions={<button type="button" className={BTN_ICON} aria-label="Close function list" title="Close" onClick={onClose}><Icon name="x" /></button>}>
      <div className="sticky top-0 p-2 bg-surface border-b border-border-soft"><input type="search" aria-label="Search functions" placeholder="Search functions" className={cx(INPUT, '!h-7 !px-2 text-[13px]')} value={query} onChange={(e) => setQuery(e.target.value)} /></div>
      {groups.map(([title, rows]) => (
        <section key={title} aria-label={title}>
          <h3 className="m-0 px-3.5 pt-3 pb-1 text-[12.5px] font-normal text-muted">{title}</h3>
          {rows.map(([name, [, detail, example]]) => {
            const on = open === name;
            return (
              <div key={name} className={cx(on && 'bg-surface-2')}>
                <button type="button" aria-expanded={on} onClick={() => setOpen(on ? null : name)} className="grid w-full px-3.5 py-1.5 border-0 bg-transparent text-left hover:bg-surface-2 -outline-offset-2">
                  <span className="font-mono text-[13px] text-head">{name}</span><span className="text-[12.5px] text-muted">{detail}</span>
                </button>
                {on && (
                  <div className="grid gap-2 px-3.5 pb-3">
                    <pre className="m-0 p-2.5 rounded border border-border-soft bg-surface font-mono text-[12px] leading-[1.6] text-text overflow-auto scroll-thin">{example}</pre>
                    {!readOnly && <button type="button" className={cx(BTN_OUTLINE, 'w-max !h-7')} onClick={() => onInsert(name)}><Icon name="plus" size={14} />Insert at cursor</button>}
                  </div>
                )}
              </div>
            );
          })}
        </section>
      ))}
      {!groups.length && <p className="m-0 p-3.5 text-muted">No matching functions.</p>}
    </Panel>
  );
}
