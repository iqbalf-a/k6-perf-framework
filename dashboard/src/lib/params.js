/* BP parameters in the UI: reads & writes runScript({ params: { … } }), the list of values from
   responses, and the CSV files used by a script. Types & rules are in framework/data/params.js. */
import { toRule } from '../../../framework/data/dataRule.js';
import { CHARS, checkLoops, checkParam, fillText, namesIn, PARAM_TYPES, ruleOfParam } from '../../../framework/data/params.js';
import { readRule, runsOut } from './dataRule.js';
import { quote } from './scriptTemplate.js';
import {
  addCsvSource, appendItem, csvSources, dropCsvSource, indentAt, objectAt, parentPath, parseScript, readExtract, readLiteral, readText, references, removeItem, replace, findNode, walk,
} from './scriptTree.js';

// type: [label, name in VuGen, initial content]
export const TYPES = {
  time:       ['Date and time', 'Date/Time', { format: 'YYYY-MM-DD' }],
  text:       ['Text', 'Custom', { value: '' }],
  csv:        ['CSV file', 'File', { next: 'unique', update: 'iteration' }],
  number:     ['Random number', '', { min: 1, max: 100 }],
  list:       ['Choice from a list', '', { values: ['BCA', 'BNI', 'BRI'] }],
  unique:     ['Unique number', '', {}],
  randomText: ['Random text', '', { length: 8 }],
  uuid:       ['UUID', '', {}],
  vuser:      ['VU number', 'Vuser ID', {}],
  iteration:  ['Iteration number', '', {}],
};
export const typeLabel = (type) => TYPES[type]?.[0] ?? type;
const SHORT = { time: 'Date, time', list: 'Options' };   // for narrow columns
export const isFixed = (type) => Boolean(PARAM_TYPES[type]?.fixed);
export const UPDATE_TEXT = { iteration: 'Each iteration', once: 'Once per VU', use: 'Each occurrence' };
export const UNIT_TEXT = { second: 'seconds', minute: 'minutes', hour: 'hours', day: 'days', month: 'months', year: 'years' };
export const CHARS_TEXT = { alnum: 'Lowercase letters and digits', digits: 'Digits only', letters: 'Lowercase letters', upper: 'Uppercase letters' };
export { CHARS };

// ── Reading ──────────────────────────────────────────────────────────────────
const paramsItem = (root) => root?.object?.items.find((it) => it.key === 'params' && !it.shorthand);

/* All parameters of one runScript → [{ name, def, item }]. def null = written as code that
   cannot be changed in the fields. def.file = CSV file name, not its variable name. */
export function readParams(src, root) {
  const at = paramsItem(root), object = at && objectAt(src, at.value.start);
  if (!object) return [];
  const files = new Map(csvSources(src).map((s) => [s.id, s.file]));
  return object.items.filter((it) => it.key).map((item) => ({ name: item.key, item, def: readDef(src, item, files) }));
}
function readDef(src, item, files) {
  const object = objectAt(src, item.value?.start);
  if (!object || object.commented) return null;
  const def = {};
  for (const it of object.items) {
    const value = !it.key ? undefined : it.key === 'file' ? files.get(it.value.source) : readLiteral(it.value.source);
    if (value === undefined) return null;
    def[it.key] = value;
  }
  return PARAM_TYPES[def.type] ? def : null;
}
/* Parameter names from every runScript in the file. */
export const allParams = (src) => parseScript(src).roots.flatMap((root) => readParams(src, root));

/* CSV files used by a script → [{ file, main, rule, custom, columns }]. main = the BP dataset, all of
   its columns are readable; otherwise only the columns used as parameters. columns = columns read. */
export function csvUses(src) {
  const { roots } = parseScript(src), sources = csvSources(src), out = [];
  const params = roots.flatMap((root) => readParams(src, root)), names = new Set(params.map((p) => p.name));
  const root = roots.find((r) => r.object.items.some((it) => it.key === 'dataset'));
  if (sources.length && (root || !roots.length)) {
    const id = root?.object.items.find((it) => it.key === 'dataset').value.source;
    const columns = [...new Set(references(src, 'data').map((r) => r.name))].filter((n) => !names.has(n));
    out.push({ file: (sources.find((s) => s.id === id) || sources[0]).file, main: true, ...(root ? readRule(root.object) : { rule: toRule(), custom: false }), columns });
  }
  for (const { def } of params) {
    if (def?.type !== 'csv') continue;
    let use = out.find((u) => u.file === def.file);
    if (!use) out.push(use = { file: def.file, main: false, rule: toRule(ruleOfParam(def)), custom: false, columns: [] });
    if (!use.columns.includes(def.column)) use.columns.push(def.column);
  }
  return out;
}

/* Values from responses and code → [{ name, all, rule, type, node, tx, init }]. node = the request
   that sets it, null = set directly in code (session.x = …). */
export function sessionValues(src, tree) {
  const out = [], seen = new Set();
  walk(tree.roots, (node) => {
    if (node.kind !== 'api') return;
    const list = node.object.items.find((it) => it.key === 'extract')?.array?.items || [];
    for (const row of list.map(readExtract).filter(Boolean)) {
      let parent = node, tx = null;
      while ((parent = parent.path.split('.').length > 2 ? findNode(tree, parentPath(parent.path)) : null)) if (parent.kind === 'transaction') tx ??= readText(parent.name.source);
      out.push({ ...row, node, tx, init: node.path.split('.')[1] === 'init' }); seen.add(row.name);
    }
  });
  for (const r of references(src, 'session')) {
    if (seen.has(r.name) || !/^\s*\]?\s*=[^=>]/.test(src.slice(r.end))) continue;
    out.push({ name: r.name, type: 'code', rule: '', node: null, at: r.start }); seen.add(r.name);
  }
  return out;
}

const shown = (v) => (v === '' ? '(empty)' : String(v));
/* Content of one parameter in a single line, for the list. */
export function describeParam(def) {
  if (!def) return 'Written in code';
  const digits = def.digits ? `, ${def.digits} digits` : '';
  switch (def.type) {
    case 'time':       return `${def.format}${def.offset ? `, ${def.offset > 0 ? '+' : '−'}${Math.abs(def.offset)} ${UNIT_TEXT[def.unit || 'day']}` : ''}`;
    case 'text':       return shown(def.value);
    case 'csv':        return `${def.file}, column ${def.column}`;
    case 'number':     return `${def.min} to ${def.max}${digits}`;
    case 'list':       return `${def.values.join(', ')}${def.next === 'sequential' ? ' (sequential)' : ''}`;
    case 'unique':     return def.prefix ? `prefix ${def.prefix}` : '16 digits';
    case 'randomText': return `${def.length} characters, ${(CHARS_TEXT[def.chars || 'alnum'] || `of ${def.chars}`).toLowerCase()}`;
    case 'vuser':      return `starting at 1${digits}`;
    case 'iteration':  return `starting at 1${digits}`;
    default:           return '';
  }
}

/* Sample value. others = name → sample value, for {name} inside text and for CSV columns. */
export function sampleOf(def, others = {}, now = new Date()) {
  if (!def) return undefined;
  if (def.type === 'text') return fillText(def.value, (n) => n in others, (n) => others[n]);
  if (def.type === 'csv') return others[`${def.file}|${def.column}`];
  return PARAM_TYPES[def.type].make(def, { vu: 1, iteration: 1, now, turn: 0 });
}

const METHOD = { jsonpath: 'JSONPath', header: 'Header', regex: 'Regex', boundary: 'Boundary', code: 'Code' };
/* Rows for the Parameter list: declared, from responses, and from the channel.
   step(position) → { path, label } of the step at that position · label(node) → its name
   start = start of the iteration shown { data, live } · vars = session content at the end of that iteration. */
export function paramRows({ src, tree, root, tables, channel, step, label, start, vars }) {
  const params = readParams(src, root), names = new Set(params.map((p) => p.name));
  const refs = { data: references(src, 'data'), session: references(src, 'session'), parameter: references(src, 'parameter') };
  const usesOf = (base, name, all) => {
    const own = refs[base].filter((r) => (r.name === name || (all && new RegExp(`^${name.replace(/\$/g, '\\$')}_(\\d+|count)$`).test(r.name))) && !(base === 'session' && /^\s*=[^=>]/.test(src.slice(r.end))));
    const inText = base !== 'data' ? [] : params.filter((p) => p.def?.type === 'text' && namesIn(p.def.value).includes(name));
    const steps = new Map(own.map((r) => step(r.start)).filter(Boolean).map((s) => [s.path, s]));
    return { count: own.length + inText.length, uses: [...steps.values(), ...inText.map((p) => ({ path: `data.${p.name}`, label: `Parameter ${p.name}` }))] };
  };
  const rows = params.map(({ name, def, item }) => ({
    id: `data.${name}`, group: 'declared', name, def, at: item.start, label: def ? SHORT[def.type] || typeLabel(def.type) : 'Code', text: describeParam(def),
    value: start?.data?.[name], live: Boolean(start?.live?.includes(name)), ...usesOf('data', name),
  }));
  const main = root.object.items.some((it) => it.key === 'dataset') && csvUses(src).find((u) => u.main);
  if (main) {
    const columns = tables[main.file]?.columns;
    for (const name of new Set([...(columns || []), ...main.columns])) {
      if (names.has(name)) continue;
      const missing = Boolean(columns) && !columns.includes(name);
      rows.push({ id: `data.${name}`, group: 'declared', column: true, file: main.file, name, missing, label: 'CSV file', text: missing ? `not in ${main.file}` : `${main.file}, column ${name}`, value: start?.data?.[name], ...usesOf('data', name) });
    }
  }
  const last = new Map(vars.map((v) => [v.name, v.value]));
  for (const s of sessionValues(src, tree)) {
    if (rows.some((r) => r.id === `session.${s.name}`)) continue;      // extracted again in another request
    const from = s.node ? label(s.node) : 'script code';
    rows.push({ ...s, id: `session.${s.name}`, group: 'session', label: METHOD[s.type], from, text: s.node ? `${from}, ${s.type === 'boundary' ? `${s.rule} … ${s.right}` : s.rule}` : from, value: last.get(s.all ? `${s.name}_1` : s.name), ...usesOf('session', s.name, s.all) });
  }
  for (const name of channel) rows.push({ id: `parameter.${name}`, group: 'channel', name, label: 'Channel', text: 'parameter.config.js', auto: ['BASE_URL', 'CHANNEL', 'TIMEOUT'].includes(name), ...usesOf('parameter', name) });
  return rows;
}

// ── Writing ──────────────────────────────────────────────────────────────────
const KEY = /^[A-Za-z_$][\w$]*$/;
const write = (v) => (Array.isArray(v) ? `[${v.map(write).join(', ')}]` : typeof v === 'string' ? quote(v) : String(v));

/* Fields → code. Values equal to the default are not written. fileId = loadCSV variable name. */
export function writeParam(given, fileId) {
  const def = { type: given.type };
  for (const key of PARAM_TYPES[given.type].keys) if (given[key] !== undefined && given[key] !== '') def[key] = given[key];
  if (given.type === 'text') def.value = given.value ?? '';
  if (!def.offset) { delete def.offset; delete def.unit; }
  if (def.chars === 'alnum') delete def.chars;
  if (def.type === 'list' && def.next === 'random') delete def.next;
  if (def.type === 'csv') {
    const rule = toRule(ruleOfParam({ ...given }));
    Object.assign(def, { next: rule.next, update: rule.update });
    if (runsOut(rule) && given.end) def.end = rule.end; else delete def.end;
  } else if (!isFixed(def.type) && given.update && given.update !== 'iteration') def.update = given.update;
  checkParam(def);
  return `{ ${Object.entries(def).map(([k, v]) => `${k}: ${k === 'file' ? fileId : write(v)}`).join(', ')} }`;
}

export function checkName(name, taken) {
  if (!KEY.test(name)) throw new Error('Only letters, digits, and _, and cannot start with a digit.');
  if (taken.includes(name)) throw new Error(`${name} is already in use.`);
}

const rootOf = (src, path) => parseScript(src).roots.find((r) => r.path === path);
/* Variable name for that file; its loadCSV line is added when missing. */
function useFile(src, file) {
  const sources = csvSources(src), have = sources.find((s) => s.file === file && s.id);
  if (have) return [src, have.id];
  const base = file.replace(/\.\w+$/, '').split(/[^A-Za-z0-9]+/).filter(Boolean).map((w, i) => (i ? w[0].toUpperCase() + w.slice(1) : w[0].toLowerCase() + w.slice(1))).join('') || 'file';
  let id = /^\d/.test(base) ? `file${base}` : base;
  for (let i = 2, first = id; new RegExp(`(?<![\\w$.'"/])${id}(?![\\w$])`).test(src); i++) id = `${first}${i}`;
  return [addCsvSource(src, id, file), id];
}

const noLoops = (code, path) => { checkLoops(Object.fromEntries(readParams(code, rootOf(code, path)).filter((p) => p.def).map((p) => [p.name, p.def]))); return code; };

/* Add several parameters to one runScript: list = [[name, def]] → new code. */
export function addParams(src, path, list) {
  let code = src;
  for (const [name, def] of list) {
    let id = null;
    if (def.type === 'csv') [code, id] = useFile(code, def.file);
    const text = `${name}: ${writeParam(def, id)}`, root = rootOf(code, path), item = paramsItem(root);
    checkName(name, readParams(code, root).map((p) => p.name));
    if (item) { code = appendItem(code, objectAt(code, item.value.start), text); continue; }
    // Placed before init / fn, aligned with them.
    const before = root.object.items.find((it) => it.key === 'init' || it.key === 'fn'), base = indentAt(code, before.start);
    code = `${code.slice(0, before.start)}params: {\n${base}    ${text},\n${base}},\n${base}${code.slice(before.start)}`;
  }
  return noLoops(code, path);
}

/* Replace the content of one parameter. The CSV row rule applies to all parameters from the same
   file, so its columns keep coming from a single row. */
export function setParam(src, path, name, def) {
  const old = readParams(src, rootOf(src, path)).find((p) => p.name === name);
  let code = src, id = null;
  if (def.type === 'csv') [code, id] = useFile(code, def.file);
  const put = (target, next) => { const { item } = readParams(code, rootOf(code, path)).find((p) => p.name === target); code = replace(code, item.value, writeParam(next, id)); };
  put(name, def);
  if (def.type === 'csv') {
    const { next, update, end } = def;
    for (const p of readParams(code, rootOf(code, path))) if (p.name !== name && p.def?.type === 'csv' && p.def.file === def.file) put(p.name, { ...p.def, next, update, end });
  }
  noLoops(code, path);
  return old?.def?.type === 'csv' && old.def.file !== def.file ? dropFile(code, old.def.file) : code;
}
const dropFile = (src, file) => { const source = csvSources(src).find((s) => s.file === file && s.id); return source ? dropCsvSource(src, source.id) : src; };

export function removeParam(src, path, name) {
  const root = rootOf(src, path), item = paramsItem(root), object = objectAt(src, item.value.start);
  const { def } = readParams(src, root).find((p) => p.name === name);
  const last = object.items.length === 1;
  const code = last ? removeItem(src, root.object, root.object.items.indexOf(item)) : removeItem(src, object, object.items.findIndex((it) => it.key === name));
  return def?.type === 'csv' ? dropFile(code, def.file) : code;
}

/* Rename along with every use: data.old and {old} in text parameters. */
export function renameParam(src, path, from, to) {
  const list = readParams(src, rootOf(src, path));
  checkName(to, list.map((p) => p.name));
  const edits = references(src, 'data').filter((r) => r.name === from).map((r) => ({ start: r.start, end: r.end, text: r.quoted ? quote(to) : to }));
  for (const p of list) {
    if (p.name === from) edits.push({ ...p.item.keyRange, text: to });
    if (p.def?.type === 'text' && String(p.def.value).includes(`{${from}}`)) edits.push({ ...p.item.value, text: writeParam({ ...p.def, value: p.def.value.replaceAll(`{${from}}`, `{${to}}`) }) });
  }
  return edits.sort((a, b) => b.start - a.start).reduce((code, e) => replace(code, e, e.text), src);
}
