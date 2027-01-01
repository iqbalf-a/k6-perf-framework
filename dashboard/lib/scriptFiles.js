/* Files in workspace/scripts that can be opened & saved from the dashboard: BP scripts,
   their CSV data, and the channel's parameter.config.js. */
import fs from 'fs';
import net from 'net';
import path from 'path';
import { parseTable } from '../shared/csv.js';
import { moduleError } from '../src/lib/scriptTemplate.js';
import { contentTypeOf } from '../../framework/data/fileTypes.js';
import { parseScript, readText, usedFiles, walk } from '../src/lib/scriptTree.js';

const NAME = /^[A-Za-z0-9_][A-Za-z0-9_-]*$/;
const RESERVED = /^(_template|con|prn|aux|nul|com\d|lpt\d)$/i; // framework template & names forbidden on Windows

export const fail = (status, message) => Object.assign(new Error(message), { status });
const quote = (s) => `'${s.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;
const csvCell = (s) => (/[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
export const read = (file) => { try { return fs.readFileSync(file, 'utf8'); } catch (e) { if (e.code === 'ENOENT') return null; throw e; } };
const lf = (s) => s.replace(/\r\n/g, '\n');
const show = (scriptsDir, p) => ['workspace', 'scripts', ...path.relative(scriptsDir, p).split(path.sep)].join('/');
const dirs = (dir) => { try { return fs.readdirSync(dir, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name).sort(); } catch { return []; } };

/* Is this request from this computer? Scripts are code that k6 executes, while a dashboard
   without sign-in is open to the whole network. The host must be localhost/an IP: a domain name
   means an external page pointed at this computer (DNS rebinding). */
export function isLocalRequest(req) {
  const ip = (s) => String(s || '').replace(/^::ffff:/, '');
  const remote = ip(req.socket.remoteAddress);
  const host = String(req.headers.host || '').replace(/:\d+$/, '').replace(/^\[|\]$/g, '');
  return !req.headers['x-forwarded-for']
    && (remote === '::1' || remote.startsWith('127.') || remote === ip(req.socket.localAddress))
    && (host === 'localhost' || net.isIP(host) > 0);
}

export function checkName(label, value) {
  if (typeof value !== 'string' || !NAME.test(value)) throw fail(400, `${label} may only contain letters, digits, _ and -.`);
}
function checkNames(channel, bp) {
  checkName('Channel', channel);
  checkName('BP name', bp);
}

export const DATA_FILE = /^[^\\/:*?"<>|]+\.(csv|dat)$/i;
/* A file that requests can send (photo, PDF, …): not code, not a backup, not hidden. */
export const isUploadName = (name) => typeof name === 'string' && /^[^\\/:*?"<>|%#\x00-\x1f.~][^\\/:*?"<>|%#\x00-\x1f]*$/.test(name) && !/\.(m?js|cjs|ts|bak|tmp)$/i.test(name) && !/[. ]$/.test(name) && !RESERVED.test(name.split('.')[0]);

/* Channel → folder content. script: <bp>/<bp>.js exists; data: .csv & .dat files in that folder;
   files: other files that requests can send. */
export function listScripts(scriptsDir) {
  return dirs(scriptsDir).map((channel) => ({
    channel,
    config: fs.existsSync(path.join(scriptsDir, channel, 'parameter.config.js')),
    bps: dirs(path.join(scriptsDir, channel)).map((bp) => {
      const files = fs.readdirSync(path.join(scriptsDir, channel, bp));
      return { bp, script: files.includes(`${bp}.js`), data: files.filter((f) => /\.(csv|dat)$/i.test(f)).sort(), files: files.filter((f) => !DATA_FILE.test(f) && isUploadName(f) && fs.statSync(path.join(scriptsDir, channel, bp, f)).isFile()).sort() };
    }),
  }));
}

/* Write one file that may also be edited outside the dashboard.
   previous : the content last opened/saved by that page. If the file is unchanged it may be
              overwritten without asking; if it differs, the file was edited by the user. */
function store(scriptsDir, file, content, { previous, overwrite }) {
  const bad = path.relative(scriptsDir, file).split(path.sep).find((part) => RESERVED.test(part));
  if (bad === '_template') throw fail(400, '_template is a built-in framework sample and cannot be changed here. Copy it to another channel.');
  if (bad) throw fail(400, `The name "${bad}" cannot be used on Windows.`);
  const current = read(file);
  const foreign = current !== null && lf(current) !== lf(content) && (typeof previous !== 'string' || lf(current) !== lf(previous));
  if (foreign && overwrite !== true) throw fail(409, `${path.basename(file)} already exists with different content.`);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  if (foreign) fs.writeFileSync(`${file}.bak`, current);
  fs.writeFileSync(file, current?.includes('\r\n') ? lf(content).replace(/\n/g, '\r\n') : content); // keep the line endings of the existing file
  return foreign ? `${show(scriptsDir, file)}.bak` : null;
}

export const baseUrlOf = (config) => /^\s*BASE_URL\s*:\s*(['"`])(.*?)\1/m.exec(config || '')?.[2] ?? null;

/* Text to search in all scripts & parameter.config.js (case-insensitive).
   → { total, hits: [{ channel, bp, line, text }] }. bp null = parameter.config.js */
export function searchScripts(scriptsDir, { q }, max = 60) {
  const query = String(q || '').trim().toLowerCase();
  const out = { total: 0, hits: [] };
  if (query.length < 2) return out;
  const channels = listScripts(scriptsDir).sort((a, b) => (a.channel === '_template') - (b.channel === '_template'));
  for (const { channel, config, bps } of channels) {
    const files = [...(config ? [[null, 'parameter.config.js']] : []), ...bps.filter((b) => b.script).map(({ bp }) => [bp, `${bp}/${bp}.js`])];
    for (const [bp, file] of files) {
      (read(path.join(scriptsDir, channel, file)) || '').split(/\r?\n/).forEach((text, i) => {
        if (!text.toLowerCase().includes(query)) return;
        out.total++;
        if (out.hits.length < max) out.hits.push({ channel, bp, line: i + 1, text: text.trim().slice(0, 300) });
      });
    }
  }
  return out;
}

/* All transactions in all scripts → { transactions: [{ name, channel, bp, line, requests, once }], skipped }.
   once: in the once-per-VU section. skipped: scripts that cannot be read as steps. */
export function listTransactions(scriptsDir) {
  const transactions = [], skipped = [];
  for (const { channel, bps } of listScripts(scriptsDir)) {
    if (channel === '_template') continue;
    for (const { bp } of bps.filter((b) => b.script)) {
      const code = lf(read(path.join(scriptsDir, channel, bp, `${bp}.js`)) || ''), { roots, error } = parseScript(code);
      if (error) { skipped.push(`${channel}/${bp}`); continue; }
      const collect = (once) => (node) => {
        if (node.kind !== 'transaction') return;
        let requests = 0;
        walk(node.children, (n) => { if (n.kind === 'api') requests++; });
        transactions.push({ name: readText(node.name.source), channel, bp, line: code.slice(0, node.start).split('\n').length, requests, once });
      };
      for (const root of roots) for (const part of root.children) walk([part], collect(part.kind === 'init'));
    }
  }
  return { transactions, skipped };
}

/* The script with its sleep() replaced by the framework's own (so think time can be skipped in tests).
   Line numbers do not change. null = does not use sleep from 'k6'. */
export function swapSleep(code) {
  let found = false;
  const out = code.replace(/^import\s*\{([^}]*)\}\s*from\s*(['"])k6\2;?/gm, (all, list) => {
    const names = list.split(',').map((s) => s.trim()).filter(Boolean), own = names.filter((n) => /^sleep\b/.test(n));
    if (!own.length) return all;
    found = true;
    const rest = names.filter((n) => !own.includes(n));
    return `${rest.length ? `import { ${rest.join(', ')} } from 'k6'; ` : ''}import { ${own.join(', ')} } from '../../../../framework/core/pause.js';${'\n'.repeat(all.split('\n').length - 1)}`;
  });
  return found ? out : null;
}

export function readScript(scriptsDir, { channel, bp }) {
  checkNames(channel, bp);
  const code = read(path.join(scriptsDir, channel, bp, `${bp}.js`));
  if (code === null) throw fail(404, `workspace/scripts/${channel}/${bp}/${bp}.js not found.`);
  return { code: lf(code) };
}

/* → { path, importPath, created: other files created along with it, backup, baseUrl in config } */
export function saveScript(scriptsDir, { channel, bp, code, previous, overwrite, baseUrl = '', csvColumns = null, filesFrom = [] }) {
  checkNames(channel, bp);
  if (typeof code !== 'string' || !/export\s+function\s/.test(code)) throw fail(400, 'Invalid script content.');

  const dir = path.join(scriptsDir, channel, bp);
  const file = path.join(dir, `${bp}.js`);
  const backup = store(scriptsDir, file, code, { previous, overwrite });

  const created = [];
  const createIfMissing = (target, content) => {
    if (fs.existsSync(target)) return;
    fs.writeFileSync(target, content);
    created.push(show(scriptsDir, target));
  };
  // A copied or renamed script brings the files it uses. The data file follows the BP name.
  for (const from of [].concat(filesFrom)) {
    checkNames(from?.channel, from?.bp);
    for (const name of usedFiles(code)) {
      const source = path.join(scriptsDir, from.channel, from.bp, name === `${bp}_data.csv` ? `${from.bp}_data.csv` : name), target = path.join(dir, name);
      if (!(DATA_FILE.test(name) || isUploadName(name)) || fs.existsSync(target) || !fs.existsSync(source)) continue;
      fs.copyFileSync(source, target);
      created.push(show(scriptsDir, target));
    }
  }
  const config = path.join(scriptsDir, channel, 'parameter.config.js');
  createIfMissing(config, newConfig(channel, baseUrl));
  if (Array.isArray(csvColumns)) {
    const cols = csvColumns.length ? csvColumns.map(String) : ['username'];
    createIfMissing(path.join(dir, `${bp}_data.csv`), `${cols.map(csvCell).join(',')}\n${cols.map((c) => csvCell(`value_${c}`)).join(',')}\n`);
  }
  return { path: show(scriptsDir, file), importPath: `../scripts/${channel}/${bp}/${bp}.js`, created, backup, baseUrl: baseUrlOf(read(config)) };
}

const newConfig = (channel, baseUrl = '') =>
  `export const parameter = {\n    BASE_URL: ${quote(/^https?:\/\//.test(baseUrl) ? baseUrl : '')},\n    CHANNEL : ${quote(channel)},\n};\n`;

// ── parameter.config.js ──────────────────────────────────────────────────────
/* A channel that does not exist yet: its initial content is prepared, the file is created on save. */
export function readConfig(scriptsDir, { channel }) {
  checkName('Channel', channel);
  const code = read(path.join(scriptsDir, channel, 'parameter.config.js'));
  const bps = (listScripts(scriptsDir).find((c) => c.channel === channel)?.bps || []).map(({ bp, script, data }) => {
    const dir = path.join(scriptsDir, channel, bp);
    const count = { transaction: 0, api: 0 };
    if (script) walk(parseScript(read(path.join(dir, `${bp}.js`))).roots, (n) => { if (n.kind in count) count[n.kind]++; });
    return { bp, script, transactions: count.transaction, requests: count.api, data: data.map((file) => ({ file, rows: parseTable(read(path.join(dir, file))).rows.length })) };
  });
  return { code: code === null ? newConfig(channel) : lf(code), exists: code !== null, bps };
}
export function saveConfig(scriptsDir, { channel, code, previous, overwrite }) {
  checkName('Channel', channel);
  if (typeof code !== 'string' || !/export\s+const\s+parameter\b/.test(code)) throw fail(400, 'parameter.config.js must contain export const parameter = { … }.');
  const file = path.join(scriptsDir, channel, 'parameter.config.js');
  return { path: show(scriptsDir, file), backup: store(scriptsDir, file, code, { previous, overwrite }) };
}

// ── CSV data of one BP ───────────────────────────────────────────────────────
function dataFile(scriptsDir, { channel, bp, file }) {
  checkNames(channel, bp);
  const name = file || `${bp}_data.csv`;
  if (typeof name !== 'string' || !DATA_FILE.test(name)) throw fail(400, 'Invalid data file name: it must end with .csv or .dat.');
  return path.join(scriptsDir, channel, bp, name);
}
export function readData(scriptsDir, q) {
  const file = dataFile(scriptsDir, q);
  const text = read(file), script = read(path.join(path.dirname(file), `${q.bp}.js`));
  return { text: text === null ? null : lf(text), path: show(scriptsDir, file), script: script && lf(script), used: usedFiles(script || '').includes(path.basename(file)) };
}
export function saveData(scriptsDir, { text, previous, overwrite, ...q }) {
  const file = dataFile(scriptsDir, q);
  if (typeof text !== 'string' || !text.trim()) throw fail(400, 'The CSV content is empty.');
  return { path: show(scriptsDir, file), backup: store(scriptsDir, file, text, { previous, overwrite }) };
}

// ── Files that requests send ─────────────────────────────────────────────────
function uploadFile(scriptsDir, { channel, bp, file }) {
  checkNames(channel, bp);
  if (!isUploadName(file) && !DATA_FILE.test(file)) throw fail(400, 'This file name cannot be used. Rename the file first: letters, digits, spaces, _ and - are fine, script files are not.');
  return path.join(scriptsDir, channel, bp, file);
}
/* → { path, size, type, modified, used: the BP script loads it } */
export function describeUpload(scriptsDir, q) {
  const at = uploadFile(scriptsDir, q), stat = fs.statSync(at, { throwIfNoEntry: false });
  if (!stat?.isFile()) throw fail(404, `${show(scriptsDir, at)} not found.`);
  return { at, path: show(scriptsDir, at), size: stat.size, type: contentTypeOf(q.file), modified: stat.mtimeMs, used: usedFiles(read(path.join(path.dirname(at), `${q.bp}.js`)) || '').includes(q.file) };
}
/* content = Buffer. An existing file with other content is only replaced with overwrite, and kept as .bak. */
export function saveUpload(scriptsDir, { overwrite, ...q }, content) {
  const at = uploadFile(scriptsDir, q);
  if (q.channel === '_template') throw fail(400, '_template is a built-in framework sample and cannot be changed here. Copy it to another channel.');
  if (!Buffer.isBuffer(content) || !content.length) throw fail(400, 'The file is empty.');
  const exists = fs.existsSync(at), same = exists && fs.readFileSync(at).equals(content);
  if (exists && !same && !overwrite) throw fail(409, `${q.file} already exists in this folder with different content.`);
  fs.mkdirSync(path.dirname(at), { recursive: true });
  if (exists && !same) fs.copyFileSync(at, `${at}.bak`);
  if (!same) fs.writeFileSync(at, content);
  return { path: show(scriptsDir, at), file: q.file, size: content.length, type: contentTypeOf(q.file) };
}

// ── Scenario files edited as code ────────────────────────────────────────────
export function saveScenarioCode(scenariosDir, { name, code, previous, overwrite }) {
  if (typeof code !== 'string' || !/export\s+default\b/.test(code)) throw fail(400, 'A scenario must have an export default function.');
  const problem = moduleError(code);
  if (problem) throw fail(400, `Invalid code: ${problem}`);
  const file = path.join(scenariosDir, `${name}.js`);
  const backup = store(scenariosDir, file, code, { previous, overwrite });
  return { name, backup: backup && `workspace/scenarios/${name}.js.bak` };
}
