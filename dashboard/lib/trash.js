/* Deletes scripts, CSV data & other files, channels, and scenarios from the dashboard. Files are not erased,
   only moved to .studio/trash/<id>/ so they can be restored. */
import fs from 'fs';
import path from 'path';
import { randomUUID } from 'crypto';
import { usedFiles } from '../src/lib/scriptTree.js';
import { checkName, DATA_FILE, fail, isUploadName, listScripts, read } from './scriptFiles.js';

const ID = /^\d+-[0-9a-f]{8}$/;
const SCENARIO = /^[A-Za-z0-9_][A-Za-z0-9._-]*$/;

/* root = repo folder. */
export function createTrash(root) {
  const SCRIPTS = path.join(root, 'workspace', 'scripts'), SCENARIOS = path.join(root, 'workspace', 'scenarios');
  const DIR = path.join(root, '.studio', 'trash');

  // { kind: 'bp'|'data'|'channel'|'scenario', channel, bp, file, name } → where the file is
  function locate({ kind, channel, bp, file, name }) {
    if (kind === 'scenario') {
      if (typeof name !== 'string' || !SCENARIO.test(name)) throw fail(400, 'Invalid scenario name.');
      return { target: { kind, name }, at: path.join(SCENARIOS, `${name}.js`) };
    }
    checkName('Channel', channel);
    if (channel === '_template') throw fail(400, '_template is a built-in framework sample and cannot be deleted.');
    if (kind === 'channel') return { target: { kind, channel }, at: path.join(SCRIPTS, channel) };
    checkName('BP name', bp);
    if (kind === 'bp') return { target: { kind, channel, bp }, at: path.join(SCRIPTS, channel, bp) };
    if (kind !== 'data' || typeof file !== 'string' || !(DATA_FILE.test(file) || isUploadName(file))) throw fail(400, 'Invalid file to delete.');
    return { target: { kind, channel, bp, file }, at: path.join(SCRIPTS, channel, bp, file) };
  }
  const show = (at) => path.relative(root, at).split(path.sep).join('/');
  const move = (from, to) => {
    try { fs.renameSync(from, to); }
    catch (e) {
      if (['EPERM', 'EBUSY', 'EACCES'].includes(e.code)) throw fail(409, `${show(from)} is open in another program, such as Excel. Close it first, then try again.`);
      throw e;
    }
  };

  /* What gets deleted along with it and what still uses it → { path, files, scenarios, scripts } */
  function inspect(input) {
    const { target: t, at } = locate(input);
    if (!fs.existsSync(at)) throw fail(404, `${show(at)} no longer exists.`);
    const files = fs.statSync(at).isDirectory() ? fs.readdirSync(at, { recursive: true, withFileTypes: true }).filter((f) => f.isFile()).length : 1;
    const out = { path: show(at), files, scenarios: [], scripts: [] };
    if (t.kind === 'scenario') return out;
    if (t.kind !== 'data') {
      const inside = `scripts/${t.channel}/${t.bp ? `${t.bp}/` : ''}`;
      const names = fs.existsSync(SCENARIOS) ? fs.readdirSync(SCENARIOS).filter((f) => f.endsWith('.js') && !f.startsWith('_inspect')) : [];
      out.scenarios = names.filter((f) => read(path.join(SCENARIOS, f)).includes(inside)).map((f) => f.slice(0, -3)).sort();
    }
    // Other scripts that import files inside it, or use that CSV.
    for (const { channel, bps } of listScripts(SCRIPTS)) {
      for (const { bp, script } of bps) {
        const same = channel === t.channel;
        if (!script || (same && (t.kind === 'channel' || (t.kind === 'bp' && bp === t.bp)))) continue;
        const code = read(path.join(SCRIPTS, channel, bp, `${bp}.js`)) || '';
        const paths = [`/${t.channel}/${t.bp ? `${t.bp}/` : ''}`, ...(same && t.bp ? [`../${t.bp}/`] : [])].map((p) => p + (t.file || ''));
        const used = (t.kind === 'data' && same && bp === t.bp) ? usedFiles(code).includes(t.file) : (code.match(/(['"`])[^'"`\n]*\1/g) || []).some((s) => paths.some((p) => s.includes(p)));
        if (used) out.scripts.push(`${channel}/${bp}`);
      }
    }
    return out;
  }

  function remove(input, by = null) {
    const { target, at } = locate(input);
    if (!fs.existsSync(at)) throw fail(404, `${show(at)} no longer exists.`);
    const id = `${Date.now()}-${randomUUID().slice(0, 8)}`, box = path.join(DIR, id), info = { ...target, path: show(at), at: Date.now(), by };
    fs.mkdirSync(box, { recursive: true });
    try {
      fs.writeFileSync(path.join(box, 'info.json'), JSON.stringify(info, null, 2));
      move(at, path.join(box, 'item'));
    } catch (e) { fs.rmSync(box, { recursive: true, force: true }); throw e; }
    if (target.kind === 'data') { try { fs.rmdirSync(path.dirname(at)); } catch { /* the folder still has content */ } }
    return { id, ...info };
  }

  const info = (id) => { try { return { id, ...JSON.parse(read(path.join(DIR, id, 'info.json'))) }; } catch { return null; } };
  const list = () => {
    let ids = []; try { ids = fs.readdirSync(DIR); } catch { /* nothing deleted yet */ }
    return ids.filter((id) => ID.test(id) && fs.existsSync(path.join(DIR, id, 'item'))).map(info).filter(Boolean).sort((a, b) => b.at - a.at);
  };

  function restore(id) {
    const entry = ID.test(id) && list().find((e) => e.id === id);
    if (!entry) throw fail(404, 'This file has already been restored or no longer exists.');
    const { at } = locate(entry);
    if (fs.existsSync(at)) throw fail(409, `${show(at)} exists again. Rename or delete the current one first.`);
    fs.mkdirSync(path.dirname(at), { recursive: true });
    move(path.join(DIR, id, 'item'), at);
    fs.rmSync(path.join(DIR, id), { recursive: true, force: true });
    return entry;
  }

  return { inspect, remove, list, restore };
}
