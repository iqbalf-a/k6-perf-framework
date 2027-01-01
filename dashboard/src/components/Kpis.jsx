import React from 'react';
import { cx } from '../lib/ui.js';

const TONE = { good: 'text-good', bad: 'text-bad', warn: 'text-warn' };

/* Row of key figures. items: [{ label, value, sub, tone?, diff?, diffTone?, wide? }] */
export const Kpis = ({ items }) => (
  <dl aria-label="Summary" className="m-0 grid gap-px bg-border-soft" style={{ gridTemplateColumns: items.map((k) => `minmax(0, ${k.wide ? 1.35 : 1}fr)`).join(' ') }}>
    {items.map((k) => (
      <div key={k.label} className="pt-[9px] pb-2.5 px-4 bg-surface whitespace-nowrap tabular-nums overflow-hidden">
        <dt className="text-muted truncate">{k.label}</dt>
        <dd className="m-0 flex items-baseline gap-2"><strong className={cx('text-[24px] leading-[1.2] font-semibold tracking-[-.01em]', TONE[k.tone] || 'text-head')}>{k.value}</strong>{k.diff && <span className={cx('font-semibold', TONE[k.diffTone] || 'text-muted')}>{k.diff}</span>}</dd>
        <dd className="m-0 text-[12.5px] text-muted truncate" title={k.sub}>{k.sub}</dd>
      </div>
    ))}
  </dl>
);
