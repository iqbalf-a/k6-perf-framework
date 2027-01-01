import exec from 'k6/execution';
import { getSeat, getVuUserIndex, iterationOfVu, TEST_ROW, whenReseated } from '../core/vuContext.js';
import { watchColumns } from '../utils/watchColumns.js';
import { isDefaultRule, pickRow, toRule } from './dataRule.js';
import { attachParams, ruleOfParam } from './params.js';

const warned = {};   // per VU: 1 warning per BP + column, not on every iteration
const memory = {};   // per VU: constant parameter values reused in later iterations, per BP

export const getData = (dataset, bp) => takeData({ dataset, name: bp }).data;

// `data` for this iteration: the CSV row plus the content of `params`, see params.js.
// → { data, row, live }, or null when this VU's share of rows is used up.
//   row : row number in the main CSV starting at 1, null = no dataset
//   live: names of parameters whose value changes on every read
export function takeData(options) {
    const { name: bp, params = {} } = options;
    // Check the key, not its value: a `dataset` that is written but undefined is a
    // script error, not a BP without a CSV.
    const main = 'dataset' in options ? drawRow(options.dataset, bp, options.dataRule) : null;
    if (main && main.index === null) return null;

    const data = { ...main?.data }, drawn = {};
    let done = false, live;
    // Parameters from the same file with the same rule always use the same row.
    const drawCsv = (def, name) => {
        const rule = ruleOfParam(def), key = `${fileId(def.file)}|${JSON.stringify(toRule(rule))}`;
        const { data: row, index } = drawn[key] ??= drawRow(def.file, bp, rule, key);
        if (index === null) { done = true; return {}; }
        if (!(def.column in row)) exec.test.abort(`[${bp}] parameter ${name}: column "${def.column}" does not exist in the CSV. Available columns: ${Object.keys(row).join(', ')}`);
        return row;
    };
    try {
        live = attachParams(data, params, { vu: __VU, iteration: iterationOfVu() + 1, memory: memory[bp] ??= {}, drawCsv });
    } catch (e) { exec.test.abort(`[${bp}] ${e.message}`); }
    if (done) return null;

    return { row: main && main.index + 1, live, data: watchColumns(data, main ? missingColumn(bp, data) : missingParam(bp)) };
}

// Only a warning: optional columns (data.x || '') are still allowed.
const missingColumn = (bp, data) => (col) => {
    const id = `${bp}|${col}`;
    if (warned[id]) return;
    warned[id] = true;
    console.warn(`[${bp}] column "${col}" does not exist in the CSV, so data.${col} is undefined. Available columns: ${Object.keys(data).join(', ')}`);
};
// BP without a CSV: reading a name that does not exist stops the test with a clear message.
// Otherwise requests would be sent with "undefined" and the results would be misleading.
const missingParam = (bp) => (col) => {
    exec.test.abort(`[${bp}] the script reads data.${col}, but there is no parameter named ${col} and runScript() was called without a dataset. Add ${col} to params, use dataset: loadCSV(...), or remove data.${col}.`);
};

const files = new Map();
const fileId = (file) => { if (!files.has(file)) files.set(file, files.size + 1); return files.get(file); };

// One row of a file → { data, index }; index null = this VU's share is used up.
// key = empty for the BP's main dataset.
function drawRow(dataset, bp, rule, key = '') {
    if (!dataset || dataset.length === 0) {
        exec.test.abort(`[${bp}] the dataset is empty or not loaded. If this BP does not need a CSV, remove dataset from runScript().`);
    }
    const index = nextIndex(dataset.length, bp, rule, key);
    if (index === null) return { data: null, index };
    const data = dataset[index];
    if (!data) throw new Error(`[${bp}] data not found! VU=${__VU} idx=${index} total=${dataset.length}`);
    return { data, index };
}

const used = {};   // per VU: { rule, turn, kept, done } per BP + file
whenReseated(() => [used, memory].forEach((all) => Object.keys(all).forEach((bp) => delete all[bp])));

function nextIndex(rows, bp, given, key) {
    const mine = used[`${bp}|${key}`] ??= { rule: readRule(bp, given), turn: 0, kept: null, done: false };
    const { rule } = mine;
    if (isDefaultRule(rule) && (!key || !TEST_ROW)) return getVuUserIndex(rows);
    if (rule.update === 'once' && mine.kept !== null) return mine.kept;
    if (!key && TEST_ROW > rows) return getVuUserIndex(rows);   // stops the test with a clear message

    const seat = getSeat();
    // A test from the dashboard starts at the chosen row; additional files may be shorter than that.
    const index = pickRow(rule, { rows, ...seat, turn: mine.turn++, skip: Math.max(0, TEST_ROW - 1) % (key ? rows : Infinity) });
    if (index === 'short') {
        exec.test.abort(`[${bp}] the number of VUs (${seat.vus}) exceeds the number of CSV rows (${rows}). Add rows to the CSV, lower the VUs, or change the "when out of rows" rule (end) to 'cycle'.`);
    }
    if (index === 'done') {
        if (!mine.done) console.error(`[${bp}] out of CSV data: the VU stopped after using all of its rows. Add rows to the CSV, or change the "when out of rows" rule (end) to 'cycle'.`);
        mine.done = true;
        return null;
    }
    mine.kept = index;
    return index;
}

function readRule(bp, rule) {
    try { return toRule(rule); } catch (e) { return exec.test.abort(`[${bp}] ${e.message}`); }
}
