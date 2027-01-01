import React from 'react';
import { addChoice, choiceShares, nameChoice, OPS, readCondition, readLoop, readText, removeItem, replace, setProp, writeCondition, writeLoop, writeTest } from '../lib/scriptTree.js';
import { BTN_GHOST, BTN_ICON, BTN_OUTLINE, CHECKBOX, cx, LABEL, LINK, SELECT } from '../lib/ui.js';
import { Field } from './Field.jsx';
import { Icon } from './Icon.jsx';

const Hint = ({ children }) => <p className="m-0 text-[12.5px] text-muted">{children}</p>;

/* A condition as value, comparison, value; or as JavaScript when it does not fit.
   source = its code, write(code) = replace it. */
function Condition({ source, write }) {
  const fields = readCondition(source);
  const [code, setCode] = React.useState(!fields);
  if (code || !fields) {
    return (
      <>
        <Field multiline rows={2} label="Condition (JavaScript)" value={source} placeholder="session.total > 0 && session.status === 'OK'" commit={(v) => write(writeTest(v))} />
        {fields && <button type="button" className={cx(LINK, 'w-max')} onClick={() => setCode(false)}>Use fields</button>}
      </>
    );
  }
  const edit = (patch) => write(writeCondition({ ...fields, ...patch })), compares = !['filled', 'empty'].includes(fields.op);
  return (
    <>
      <Field values="text" label="Value" value={fields.left} placeholder="${session.status}" commit={(v) => edit({ left: v })} />
      <div className={cx('grid gap-3', compares && 'grid-cols-2')}>
        <label className={LABEL}>Comparison
          <select className={SELECT} value={fields.op} onChange={(e) => (e.target.value === 'code' ? setCode(true) : edit({ op: e.target.value }))}>
            {OPS.map(([op, text]) => <option key={op} value={op}>{text}</option>)}
            <option value="code">Write as JavaScript…</option>
          </select>
        </label>
        {compares && <Field values="text" label="Compare with" value={fields.right} placeholder="OK" commit={(v) => edit({ right: v })} />}
      </div>
    </>
  );
}

export function BlockPanel({ node, src, apply }) {
  const { keyword, condition } = node, write = (code) => apply(replace(src, condition, code));
  if (keyword !== 'for') {
    return (
      <>
        <Condition source={condition.source} write={write} />
        <Hint>{keyword === 'if' ? 'The steps inside run only when this is true. It is checked each time the script gets here.' : 'The steps inside repeat for as long as this is true.'}</Hint>
      </>
    );
  }
  const loop = readLoop(condition.source);
  if (!loop) return <><Field label="Loop (JavaScript)" value={condition.source} commit={(v) => { if (!v.trim()) throw new Error('Cannot be empty.'); write(v.trim()); }} /><Hint>This loop is written in a way the fields cannot show.</Hint></>;
  const edit = (patch) => write(writeLoop({ ...loop, ...patch }));
  return (
    <>
      <div className="grid grid-cols-2 gap-3">
        <Field label={loop.until ? 'Repeat at most (times)' : 'Repeat (times)'} value={loop.times} commit={(v) => edit({ times: v })} />
        <Field label="Up to (optional, random)" value={loop.to} commit={(v) => edit({ to: v })} />
      </div>
      <label className={CHECKBOX}>
        <input type="checkbox" className="m-0 w-4 h-4 accent-accent" checked={Boolean(loop.until)} onChange={(e) => edit({ until: e.target.checked ? "session.status != 'DONE'" : '' })} />
        Only continue while a condition is true
      </label>
      {loop.until && <Condition source={loop.until} write={(until) => edit({ until })} />}
      <Hint>{loop.until ? 'Useful for waiting on a status: put the status request and a think time inside. ' : ''}The number of the current round is <code className="font-mono text-head">{`\${${loop.name}}`}</code>, starting at {/= 0/.test(condition.source) ? 0 : 1}.</Hint>
    </>
  );
}

const percentOf = (choice) => choice.object.items.find((it) => it.key === 'percent')?.value?.source ?? '';
const nameOf = (choice) => { const name = choice.object.items.find((it) => it.key === 'name')?.value; return name ? readText(name.source) : ''; };
const writePercent = (v) => { const t = v.trim(); if (!/^\d+(\.\d+)?$/.test(t)) throw new Error('Enter a number, 0 or more.'); return String(Number(t)); };

export function RandomPanel({ node, src, apply, onSelect }) {
  const shares = choiceShares(node), given = node.children.map((c) => Number(percentOf(c))), total = Math.round(given.reduce((a, b) => a + b, 0) * 100) / 100;
  return (
    <>
      <div className="grid gap-2">
        <div aria-hidden="true" className="grid grid-cols-[minmax(0,1fr)_92px_28px_28px] gap-2 text-[12.5px] text-muted"><span>Option</span><span>Share (%)</span></div>
        {node.children.map((c, i) => (
          <div key={i} className="grid grid-cols-[minmax(0,1fr)_92px_28px_28px] gap-2 items-start">
            <Field bare mono={false} label={`Name of option ${i + 1}`} value={nameOf(c)} placeholder={`Option ${i + 1}`} commit={(v) => apply(nameChoice(src, c, v.trim()))} />
            <Field bare label={`Share of option ${i + 1}`} inputMode="decimal" value={percentOf(c)} commit={(v) => apply(setProp(src, c.object, 'percent', writePercent(v)))} />
            <button type="button" aria-label={`Open option ${i + 1}`} title="Go to this option" onClick={() => onSelect(c.path)} className={cx(BTN_ICON, 'mt-[3px]')}><Icon name="right" size={14} /></button>
            <button type="button" aria-label={`Delete option ${i + 1}`} title="Delete this option and its steps" disabled={node.children.length === 1} onClick={() => apply(removeItem(src, node.options, i))} className={cx(BTN_ICON, 'mt-[3px] hover:!text-bad')}><Icon name="trash" size={14} /></button>
          </div>
        ))}
      </div>
      <button type="button" className={cx(BTN_OUTLINE, 'w-max')} onClick={() => apply(addChoice(src, node))}><Icon name="plus" size={14} />Add option</button>
      <Hint>Each time the script gets here, one option is picked at random.{shares && total < 100 && ` The total is ${total}%, so nothing runs in the other ${Math.round((100 - total) * 100) / 100}%.`}{shares && total > 100 && ` The total is ${total}%, so the shares are used as a ratio.`}</Hint>
    </>
  );
}

export function ChoicePanel({ node, src, apply }) {
  const i = Number(node.path.split('.').at(-1)) + 1;
  return (
    <>
      <div className="grid grid-cols-[minmax(0,1fr)_110px] gap-3">
        <Field mono={false} label="Name (optional)" value={nameOf(node)} placeholder={`Option ${i}`} commit={(v) => apply(nameChoice(src, node, v.trim()))} />
        <Field label="Share (%)" inputMode="decimal" value={percentOf(node)} commit={(v) => apply(setProp(src, node.object, 'percent', writePercent(v)))} />
      </div>
      <Hint>Steps added now go inside this option. The name is only shown here.</Hint>
    </>
  );
}

const LOGIC = [
  ['if', 'branch', 'If', 'Run only when a condition is true'],
  ['loop', 'reload', 'Loop', 'Repeat a number of times, or while a condition is true'],
  ['random', 'random', 'Random', 'Pick one of several options by percentage'],
];
const KINDS = [
  ['header', 'headerAll', 'Header', 'For the next request, or for all following requests'],
  ['batch', 'swap', 'Parallel', 'Send several requests at the same time'],
  ['code', 'code', 'Code', 'Your own JavaScript'],
  ...LOGIC,
];
/* "More steps" button: the less common steps after the selected one, or if, loop, and random around it.
   around = the selected step can go inside one. onAdd(kind, around) */
export function StepMenu({ around, onAdd }) {
  const [open, setOpen] = React.useState(false);
  const box = React.useRef(null);
  React.useEffect(() => {
    if (!open) return undefined;
    box.current.querySelector('[role=menuitem]:not(:disabled)').focus();
    const outside = (e) => { if (!box.current.contains(e.target)) setOpen(false); };
    document.addEventListener('mousedown', outside);
    return () => document.removeEventListener('mousedown', outside);
  }, [open]);
  const onKeyDown = (e) => {
    if (!open) return;
    const items = [...box.current.querySelectorAll('[role=menuitem]:not(:disabled)')], at = items.indexOf(document.activeElement);
    if (e.key === 'Escape') { e.stopPropagation(); setOpen(false); box.current.querySelector('button').focus(); }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); items.at((at + (e.key === 'ArrowDown' ? 1 : -1)) % items.length).focus(); }
  };
  const group = (title, wrap) => (
    <div role="group" aria-label={title} className="py-1.5">
      <div className="px-3 pt-1 pb-1 text-[12.5px] text-muted">{title}</div>
      {(wrap ? LOGIC : KINDS).map(([kind, icon, label, text]) => (
        <button key={kind} type="button" role="menuitem" disabled={wrap && !around} aria-label={`${label}, ${title.toLowerCase()}`} onClick={() => { setOpen(false); onAdd(kind, wrap); }}
          className="flex items-center gap-2.5 w-full h-[30px] px-3 border-0 bg-transparent text-left text-text hover:bg-surface-2 hover:text-head disabled:opacity-45 disabled:hover:bg-transparent -outline-offset-2">
          <span className="flex text-accent"><Icon name={icon} size={14} /></span><span className="w-[62px] shrink-0">{label}</span><span className="text-[12.5px] text-muted whitespace-nowrap">{text}</span>
        </button>
      ))}
    </div>
  );
  return (
    <div ref={box} className="relative shrink-0" onKeyDown={onKeyDown}>
      <button type="button" className={cx(BTN_GHOST, open && '!text-accent')} aria-haspopup="menu" aria-expanded={open} title="Header, parallel requests, code, if, loop, and random" onClick={() => setOpen(!open)}>More steps<Icon name="down" size={12} /></button>
      {open && <div role="menu" aria-label="More steps" className="absolute right-0 top-[32px] z-30 w-max bg-surface text-text border border-border rounded-md shadow-2xl divide-y divide-border-soft">{group('After the selected step', false)}{group('Around the selected step', true)}</div>}
    </div>
  );
}
