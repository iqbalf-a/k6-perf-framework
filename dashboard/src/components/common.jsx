import React from 'react';
import { BTN, BTN_ICON, BTN_OUTLINE, copyText, cx, INPUT, LABEL, PANEL_H2 } from '../lib/ui.js';
import { Icon } from './Icon.jsx';
import { setSize, Splitter, useSize } from './Splitter.jsx';

// ── Panel ────────────────────────────────────────────────────────────────────
/* Box with a 38px title and scrollable content. actions = buttons to the right of the title. */
export function Panel({ title, actions, children, className, bodyClass = 'overflow-auto scroll-thin' }) {
  return (
    <section aria-label={typeof title === 'string' ? title : undefined} className={cx('grid grid-rows-[38px_minmax(0,1fr)] bg-surface overflow-hidden min-w-0 min-h-0', className)}>
      <div className="flex items-center gap-3 px-3.5 border-b border-border min-w-0">
        <h2 className={cx(PANEL_H2, 'truncate')}>{title}</h2>
        <span className="flex-1" />
        {actions}
      </div>
      <div className={cx('min-w-0 min-h-0', bodyClass)}>{children}</div>
    </section>
  );
}

/* Underlined tabs. tabs: [id, label][] */
export function Tabs({ tabs, value, onChange, label, height = 34 }) {
  return (
    <div role="tablist" aria-label={label} className="flex items-stretch gap-5 shrink-0" style={{ height }}>
      {tabs.map(([id, text]) => (
        <button key={id} type="button" role="tab" aria-selected={value === id} onClick={() => onChange(id)}
          className={cx('border-0 bg-transparent p-0 whitespace-nowrap -outline-offset-2', value === id ? 'text-head font-semibold shadow-[inset_0_-2px_0_var(--accent)]' : 'text-muted hover:text-head')}>{text}</button>
      ))}
    </div>
  );
}

/* Bottom panel with tabs. Drag its edge, maximize it, or hide it down to its title row; the choice is remembered.
   shut: hidden at first on a small screen (until the user decides) · height: its normal height. */
export function Dock({ tabs, value, onChange, label, height, actions, shut, children }) {
  const id = `dock-${label}`, [tall, setTall] = React.useState(false), own = useSize(id);
  const shown = (useSize(`${id}-shown`) ?? (shut && window.innerHeight < 900 ? 0 : 1)) === 1;
  const show = (on) => { setSize(`${id}-shown`, on ? 1 : 0); if (!on) setTall(false); };
  const size = !shown ? 34 : tall ? '58vh' : own ? `min(${own}px, 62vh)` : height;
  return (
    <div className="relative min-w-0">
      {shown && <Splitter id={id} edge="top" label={`Resize the ${label} panel`} min={72} />}
      <section aria-label={label} className="grid grid-rows-[34px_minmax(0,1fr)] bg-surface overflow-hidden min-w-0" style={{ height: size }}>
        <div className={cx('flex items-center gap-3 pl-3.5 pr-2 min-w-0', shown && 'border-b border-border')}>
          <Tabs {...{ tabs, label }} value={shown ? value : null} onChange={(v) => { onChange(v); if (!shown) show(true); }} />
          <span className="flex-1" />
          {actions}
          <span className="flex">
            {shown && <button type="button" className={BTN_ICON} aria-label={tall ? 'Restore panel' : 'Maximize panel'} title={tall ? 'Restore' : 'Maximize'} onClick={() => setTall((t) => !t)}><Icon name={tall ? 'collapse' : 'expand'} size={14} /></button>}
            <button type="button" className={BTN_ICON} aria-label={shown ? 'Hide panel' : 'Show panel'} title={shown ? 'Hide' : 'Show'} aria-expanded={shown} onClick={() => show(!shown)}><span className={cx('flex', !shown && 'rotate-180')}><Icon name="down" size={15} /></span></button>
          </span>
        </div>
        {shown && <div className="min-w-0 min-h-0">{children}</div>}
      </section>
    </div>
  );
}

/* Right column of a module: file tabs + buttons at the top, content below.
   tabs: { items: [{ id, label, icon, live, dirty }], active, onSelect, onClose } */
export function Main({ tabs, actions, children, className }) {
  return (
    <div className="grid grid-rows-[42px_minmax(0,1fr)] h-full min-w-0 min-h-0">
      <div className="flex items-stretch bg-bg min-w-0">
        <div role="tablist" aria-label="Open files" className="flex items-stretch min-w-0 overflow-x-auto [scrollbar-width:none]">
          {tabs.items.map((t) => {
            const on = t.id === tabs.active;
            return (
              <div key={t.id} className={cx('flex items-center shrink-0 border-r border-border group', on ? 'bg-surface text-head font-semibold shadow-[inset_0_2px_0_var(--accent)]' : 'text-muted hover:bg-surface-2')}>
                <button type="button" role="tab" aria-selected={on} title={t.title || t.label} onClick={() => tabs.onSelect(t.id)}
                  className={cx('flex items-center gap-2 h-full pl-3.5 border-0 bg-transparent whitespace-nowrap max-w-[260px] -outline-offset-2', tabs.onClose ? 'pr-1' : 'pr-3.5')}>
                  {t.live ? <span className="w-2 h-2 rounded-full bg-good shrink-0" /> : <span className="flex text-muted"><Icon name={t.icon} size={14} /></span>}
                  <span className="truncate">{t.label}</span>
                </button>
                {tabs.onClose && (
                  <button type="button" aria-label={`Close ${t.label}${t.dirty ? ' (not saved)' : ''}`} title={t.dirty ? 'Not saved' : 'Close'} onClick={() => tabs.onClose(t.id)}
                    className="relative grid place-items-center w-6 h-6 mr-1.5 rounded border-0 bg-transparent text-muted hover:bg-border-soft hover:text-head">
                    {t.dirty && <span className="absolute w-2 h-2 rounded-full bg-accent group-hover:hidden" />}
                    <span className={cx('flex', t.dirty && 'invisible group-hover:visible')}><Icon name="x" size={13} /></span>
                  </button>
                )}
              </div>
            );
          })}
        </div>
        <span className="flex-1" />
        <span className="flex items-center gap-2 px-2.5 shrink-0">{actions}</span>
      </div>
      <div className={cx('min-w-0 min-h-0', className)}>{children}</div>
    </div>
  );
}

/* Module = list on the left + content on the right. */
export function Workspace({ label, side, children }) {
  const width = useSize('side');
  return (
    <div className="grid gap-px h-full min-h-0" style={{ gridTemplateColumns: `min(${width ?? 236}px, 40vw) minmax(0, 1fr)` }}>
      <nav aria-label={label} className="relative flex flex-col bg-surface min-h-0 min-w-0">{side}<Splitter id="side" edge="right" label="Resize the list" min={180} max={420} /></nav>
      <main className="min-w-0 min-h-0">{children}</main>
    </div>
  );
}

// ── List on the left ─────────────────────────────────────────────────────────
export const SideGroup = ({ title, add, onAdd, icon = 'plus' }) => (
  <div className="flex items-center justify-between h-[38px] shrink-0 pl-3 pr-2 font-semibold text-head">{title}
    {add && <button type="button" aria-label={add} title={add} onClick={onAdd} className={BTN_ICON}><Icon name={icon} /></button>}
  </div>
);
export const SideFilter = ({ value, onChange, label }) => (
  <div className="px-2 pb-1.5 shrink-0"><input type="search" aria-label={label} placeholder={label} className={cx(INPUT, '!h-7 !px-2 text-[13px]')} value={value} onChange={(e) => onChange(e.target.value)} /></div>
);
export function SideItem({ to, go, icon, label, sub, end, endTone, on, depth = 0, open, onToggle, color, dirty, title, onRemove }) {
  return (
    <div className={cx('group relative flex items-stretch', on ? 'bg-accent-soft text-head' : 'text-text hover:bg-surface-2')}>
      {onToggle && (
        <button type="button" aria-label={`${open ? 'Collapse' : 'Expand'} ${label}`} aria-expanded={open} onClick={onToggle} className="grid place-items-center w-[22px] pl-1 border-0 bg-transparent text-muted hover:text-head -outline-offset-2" style={{ marginLeft: depth * 14 }}>
          <span className={cx('flex', !open && '-rotate-90')}><Icon name="down" size={13} /></span>
        </button>
      )}
      <Link to={to} go={go} aria-current={on ? 'page' : undefined} title={title || label}
        className={cx('flex items-center gap-2 flex-1 min-w-0 no-underline text-inherit -outline-offset-2', sub ? 'min-h-[46px]' : 'min-h-[30px]', on && 'font-medium', onRemove && on ? 'pr-9' : 'pr-3')} style={{ paddingLeft: onToggle ? 2 : depth ? 24 + depth * 14 : 12 }}>
        <span className={cx('flex', color || 'text-muted')}><Icon name={icon} /></span>
        <span className="min-w-0 flex-1">
          <span className="block truncate">{label}</span>
          {sub && <span className="block truncate text-[12.5px] font-normal text-muted">{sub}</span>}
        </span>
        {dirty && <span title="Not saved" className="w-2 h-2 rounded-full bg-accent shrink-0" />}
        {end && <span className={cx('text-[12.5px] font-medium tabular-nums shrink-0', endTone || 'text-muted')}>{end}</span>}
      </Link>
      {/* Always visible on the selected row; on other rows when hovered or focused. */}
      {onRemove && <button type="button" aria-label={`Delete ${label}`} title={`Delete ${label}`} onClick={onRemove} className={cx('absolute right-1 inset-y-0 my-auto grid place-items-center w-7 h-7 rounded border-0 text-muted hover:text-bad', on ? 'bg-accent-soft' : 'bg-surface-2 opacity-0 group-hover:opacity-100 focus-visible:opacity-100')}><Icon name="trash" size={14} /></button>}
    </div>
  );
}

/* Row at the bottom of the list that opens a dialog. */
export const SideButton = ({ icon, label, end, endTone, title, onClick }) => (
  <button type="button" title={title} onClick={onClick} className="flex items-center gap-2 w-full min-h-[30px] px-3 border-0 bg-transparent text-text text-left hover:bg-surface-2 -outline-offset-2">
    <span className="flex text-muted"><Icon name={icon} /></span><span className="flex-1 truncate">{label}</span>
    {end && <span className={cx('text-[12.5px] tabular-nums shrink-0', endTone || 'text-muted')}>{end}</span>}
  </button>
);

/* A regular link (can open in a new tab), but a normal click does not reload the page. */
export function Link({ to, go, children, ...props }) {
  return (
    <a href={`/${to.split('/').map(encodeURIComponent).join('/')}`} {...props} onClick={(e) => { if (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return; e.preventDefault(); go(to); }}>{children}</a>
  );
}

// ── Small pieces ─────────────────────────────────────────────────────────────
/* Single choice as a row of buttons. options: [value, label, title?][] */
export function Segmented({ value, options, onChange, label }) {
  return (
    <div role="group" aria-label={label} className="inline-flex w-fit shrink-0 rounded border border-border overflow-hidden">
      {options.map(([val, text, title]) => (
        <button key={val} type="button" title={title} aria-pressed={value === val} onClick={() => value !== val && onChange(val)}
          className={cx('h-[26px] px-3 border-0 text-[13px] whitespace-nowrap -outline-offset-2', value === val ? 'bg-accent-soft text-head font-semibold' : 'bg-transparent text-muted hover:text-head')}>
          {text}
        </button>
      ))}
    </div>
  );
}

const NOTICE = {
  good: 'border-good/40 bg-good/10',
  warn: 'border-warn/40 bg-warn/10',
  bad:  'border-bad/40 bg-bad/10',
};
const NOTICE_ICON = { good: ['check', 'text-good'], warn: ['warn', 'text-warn'], bad: ['warn', 'text-bad'] };
export function Notice({ tone = 'bad', children, className, onClose }) {
  const [icon, color] = NOTICE_ICON[tone];
  return (
    <div role={tone === 'bad' ? 'alert' : 'status'} className={cx('flex items-start gap-2 border rounded py-[7px] px-2.5 text-[13px] leading-[1.45] text-head', NOTICE[tone], className)}>
      <span className={cx('flex mt-0.5', color)}><Icon name={icon} /></span>
      <div className="min-w-0 flex-1 break-words">{children}</div>
      {onClose && <button type="button" aria-label="Dismiss message" onClick={onClose} className="flex p-0.5 border-0 bg-transparent text-muted hover:text-head"><Icon name="x" size={13} /></button>}
    </div>
  );
}

/* Messages above the editor. The element always exists so the grid rows below it stay put. */
export const Messages = ({ children }) => {
  const items = React.Children.toArray(children).filter(Boolean);
  return <div className={cx(items.length > 0 && 'grid gap-1.5 p-2 bg-surface')}>{items}</div>;
};

/* Center of the screen when nothing is open. */
export const Empty = ({ title, children, actions }) => (
  <div className="grid place-content-center justify-items-center gap-2 h-full bg-surface text-center px-6">
    <h2 className="m-0 text-[16px] font-semibold text-head">{title}</h2>
    <div className="max-w-[440px] text-muted">{children}</div>
    {actions && <div className="flex gap-2 mt-2">{actions}</div>}
  </div>
);

export function CopyButton({ text, label = 'Copy' }) {
  const [state, setState] = React.useState('');
  React.useEffect(() => { setState(''); }, [text]);
  return (
    <button type="button" className="flex items-center gap-1.5 h-[26px] px-2 rounded border-0 bg-transparent text-muted hover:bg-surface-2 hover:text-head"
      onClick={() => copyText(text).then(() => setState('Copied'), () => setState('Could not copy'))}>
      <Icon name="copy" size={14} /><span role="status">{state || label}</span>
    </button>
  );
}

/* Native dialog: focus is trapped inside & Esc closes it, without extra code. */
export function Modal({ onClose, label, className, children }) {
  const ref = React.useRef(null);
  React.useEffect(() => {
    const el = ref.current;
    if (!el.open) el.showModal();
    return () => el.close();
  }, []);
  return (
    <dialog ref={ref} aria-label={label}
      onCancel={(e) => { e.preventDefault(); onClose(); }}
      onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}
      className={cx('p-0 bg-surface text-text border border-border rounded-md shadow-2xl backdrop:bg-black/50', className)}>
      {children}
    </dialog>
  );
}

/* Dialog with several fields. onSubmit (may be async) throws an Error when a field is wrong. */
export function FormDialog({ title, submit, onSubmit, onClose, children, width = 440, danger = false }) {
  const [error, setError] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const send = async (e) => {
    e.preventDefault();
    setBusy(true); setError('');
    try { await onSubmit(new FormData(e.currentTarget)); } catch (err) { setError(err.message); } finally { setBusy(false); }
  };
  return (
    <Modal label={title} onClose={onClose} className="max-w-[calc(100vw-32px)]">
      <form onSubmit={send} className="grid gap-4 p-5" style={{ width }}>
        <h2 className="m-0 text-[16px] font-semibold text-head">{title}</h2>
        {children}
        {error && <Notice>{error}</Notice>}
        <div className="flex justify-end gap-2"><button type="button" className={BTN_OUTLINE} onClick={onClose}>Cancel</button><button type="submit" disabled={busy} className={cx(BTN, danger && '!bg-stop !border-stop !text-white')}>{submit}</button></div>
      </form>
    </Modal>
  );
}
export const TextInput = ({ label, hint, className, ...props }) => (
  <label className={cx(LABEL, className)}>{label}<input aria-label={label} className={INPUT} {...props} />{hint && <span>{hint}</span>}</label>
);

/* Number with its unit inside the box. */
export const UnitInput = ({ label, unit, className, height = 34, ...props }) => {
  const input = (
    <span className="relative block">
      <input type="number" min="0" step="any" className={cx(INPUT, 'tabular-nums [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none')} style={{ height, paddingRight: `${unit.length + 2}ch` }} aria-label={label} {...props} />
      <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[13px] text-muted pointer-events-none">{unit}</span>
    </span>
  );
  return className?.includes('bare') ? input : <label className={cx(LABEL, className)}>{label}{input}</label>;
};
