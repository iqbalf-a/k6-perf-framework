import React from 'react';
import { RULE_VALUES } from '../../../framework/data/dataRule.js';
import { describeRule, runsOut } from '../lib/dataRule.js';
import { LABEL, SELECT } from '../lib/ui.js';

const RULE_TEXT = {
  next:   ['Select next row', { unique: 'Unique per VU', sequential: 'Sequential', random: 'Random' }],
  update: ['Update value on', { once: 'Once, keep one row', iteration: 'Each iteration' }],
  end:    ['When out of rows', { abort: 'Stop that VU', cycle: 'Start over', last: 'Keep using the last row' }],
};
/* How CSV rows are selected, equivalent to the Parameter window in VuGen. onChange(new rule) */
export const RuleFields = ({ rule, onChange }) => (
  <div className="grid gap-2.5">
    {Object.entries(RULE_TEXT).filter(([key]) => key !== 'end' || runsOut(rule)).map(([key, [label, text]]) => (
      <label key={key} className={LABEL}>{label}
        <select aria-label={label} className={SELECT} value={rule[key]} onChange={(e) => onChange(key === 'next' ? { next: e.target.value, update: rule.update } : { ...rule, [key]: e.target.value })}>
          {RULE_VALUES[key].map((v) => <option key={v} value={v}>{key === 'end' && v === 'abort' && rule.update === 'once' ? 'Stop the test' : text[v]}</option>)}
        </select>
      </label>
    ))}
    <p className="m-0 text-[12.5px] text-muted">{describeRule(rule)}</p>
  </div>
);
