import React from 'react';
import { RULE_VALUES } from '../../../framework/data/dataRule.js';
import { describeRule, runsOut } from '../lib/dataRule.js';
import { LABEL, SELECT } from '../lib/ui.js';

const RULE_TEXT = {
  next:   ['Ambil baris', { unique: 'Unik per VU (Unique)', sequential: 'Berurutan (Sequential)', random: 'Acak (Random)' }],
  update: ['Ganti baris', { once: 'Tidak, satu baris terus (Once)', iteration: 'Tiap iterasi (Each iteration)' }],
  end:    ['Bila baris habis', { abort: 'Hentikan VU itu (Abort)', cycle: 'Ulang dari awal (Cycle)', last: 'Pakai baris terakhir (Last)' }],
};
/* Cara memilih baris CSV, setara jendela Parameter di VuGen. onChange(aturan baru) */
export const RuleFields = ({ rule, onChange }) => (
  <div className="grid gap-2.5">
    {Object.entries(RULE_TEXT).filter(([key]) => key !== 'end' || runsOut(rule)).map(([key, [label, text]]) => (
      <label key={key} className={LABEL}>{label}
        <select aria-label={label} className={SELECT} value={rule[key]} onChange={(e) => onChange(key === 'next' ? { next: e.target.value, update: rule.update } : { ...rule, [key]: e.target.value })}>
          {RULE_VALUES[key].map((v) => <option key={v} value={v}>{key === 'end' && v === 'abort' && rule.update === 'once' ? 'Hentikan test (Abort)' : text[v]}</option>)}
        </select>
      </label>
    ))}
    <p className="m-0 text-[12.5px] text-muted">{describeRule(rule)}</p>
  </div>
);
