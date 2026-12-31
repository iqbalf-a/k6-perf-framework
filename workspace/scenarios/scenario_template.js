// ─────────────────────────────────────────────────────────────────────────────
// Scenario di-generate via dashboard (Run Test -> Setting Scenario).
// Boleh diedit manual, tapi simpan ulang dari dashboard akan menimpa file ini.
// ─────────────────────────────────────────────────────────────────────────────
import { MODE, createOptions, dispatchVu, setBpList } from '../../framework/index.js';

import { PizzaOrder } from '../scripts/_exampleChannel/PizzaOrder/PizzaOrder.js';
import { BPxxx_NamaBP } from '../scripts/_template/BPxxx_NamaBP/BPxxx_NamaBP.js';

const bpList = [
    { name: 'PizzaOrder', users: 1, fn: PizzaOrder, thinkTime: 1 },
    { name: 'BPxxx_NamaBP', users: 1, fn: BPxxx_NamaBP, thinkTime: 1 },
];

const loadConfig = {
    rampStep: 1,
    rampInterval: 1,
    holdDuration: 1,
};

setBpList(bpList);
export const options = createOptions(bpList, MODE, loadConfig);
export default function () { dispatchVu(bpList, MODE); }
