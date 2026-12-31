/* Menyimpan script dari Script Generator ke workspace/scripts/<channel>/<bp>/. */
import fs from 'fs';
import net from 'net';
import path from 'path';

const NAME = /^[A-Za-z0-9_][A-Za-z0-9_-]*$/;
const RESERVED = /^(_template|con|prn|aux|nul|com\d|lpt\d)$/i; // template framework & nama terlarang di Windows

const fail = (status, message) => Object.assign(new Error(message), { status });
const quote = (s) => `'${s.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;
const csvCell = (s) => (/[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
const read = (file) => { try { return fs.readFileSync(file, 'utf8'); } catch (e) { if (e.code === 'ENOENT') return null; throw e; } };
const lf = (s) => s.replace(/\r\n/g, '\n');

/* Request dari komputer ini sendiri? Script = kode yang dijalankan k6, sedangkan
   dashboard terbuka ke jaringan tanpa login. Host harus localhost/IP: nama domain
   berarti halaman luar yang diarahkan ke komputer ini (DNS rebinding). */
export function isLocalRequest(req) {
  const ip = (s) => String(s || '').replace(/^::ffff:/, '');
  const remote = ip(req.socket.remoteAddress);
  const host = String(req.headers.host || '').replace(/:\d+$/, '').replace(/^\[|\]$/g, '');
  return !req.headers['x-forwarded-for']
    && (remote === '::1' || remote.startsWith('127.') || remote === ip(req.socket.localAddress))
    && (host === 'localhost' || net.isIP(host) > 0);
}

function checkNames(channel, bp) {
  for (const [label, value] of [['Channel', channel], ['Nama Business Process', bp]]) {
    if (typeof value !== 'string' || !NAME.test(value)) throw fail(400, `${label} hanya boleh berisi huruf, angka, _ dan -.`);
    if (RESERVED.test(value)) throw fail(400, `${label} "${value}" tidak bisa dipakai.`);
  }
}

export function readScript(scriptsDir, { channel, bp }) {
  checkNames(channel, bp);
  const code = read(path.join(scriptsDir, channel, bp, `${bp}.js`));
  if (code === null) throw fail(404, `workspace/scripts/${channel}/${bp}/${bp}.js tidak ditemukan.`);
  return { code: lf(code) };
}

/* previous : isi terakhir yang disimpan halaman ini. Bila file masih sama, boleh ditimpa
              tanpa bertanya; bila berbeda, file itu milik/hasil edit user.
   → { path, importPath, created: file lain yang ikut dibuat, backup, baseUrl di config } */
export function saveScript(scriptsDir, { channel, bp, code, previous, overwrite, baseUrl = '', csvColumns = null }) {
  checkNames(channel, bp);
  if (typeof code !== 'string' || !/export\s+function\s/.test(code)) throw fail(400, 'Isi script tidak valid.');

  const dir = path.join(scriptsDir, channel, bp);
  const file = path.join(dir, `${bp}.js`);
  const show = (p) => ['workspace', 'scripts', ...path.relative(scriptsDir, p).split(path.sep)].join('/');

  const current = read(file);
  const foreign = current !== null && lf(current) !== lf(code) && (typeof previous !== 'string' || lf(current) !== lf(previous));
  if (foreign && overwrite !== true) throw fail(409, `${show(file)} sudah ada dan isinya berbeda.`);

  fs.mkdirSync(dir, { recursive: true });
  const created = [];
  const createIfMissing = (target, content) => {
    if (fs.existsSync(target)) return;
    fs.writeFileSync(target, content);
    created.push(show(target));
  };

  const config = path.join(scriptsDir, channel, 'parameter.config.js');
  createIfMissing(config, `export const parameter = {\n    BASE_URL: ${quote(/^https?:\/\//.test(baseUrl) ? baseUrl : '')},\n    CHANNEL : ${quote(channel)},\n};\n`);
  if (Array.isArray(csvColumns)) {
    const cols = csvColumns.length ? csvColumns.map(String) : ['username'];
    createIfMissing(path.join(dir, `${bp}_data.csv`), `${cols.map(csvCell).join(',')}\n${cols.map((c) => csvCell(`isi_${c}`)).join(',')}\n`);
  }

  if (foreign) fs.writeFileSync(`${file}.bak`, current);
  fs.writeFileSync(file, current?.includes('\r\n') ? lf(code).replace(/\n/g, '\r\n') : code); // akhir baris file lama dipertahankan
  return {
    path: show(file), importPath: `../scripts/${channel}/${bp}/${bp}.js`, created,
    backup: foreign ? `${show(file)}.bak` : null,
    baseUrl: /^\s*BASE_URL\s*:\s*(['"`])(.*?)\1/m.exec(read(config) || '')?.[2] ?? null,
  };
}
