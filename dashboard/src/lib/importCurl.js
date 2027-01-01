/* cURL commands → requests. Supports "Copy as cURL (bash)" and "(cmd)" from
   DevTools, including several commands at once. Pure functions. */

const ANSI = { n: '\n', r: '\r', t: '\t', 0: '\0' };

// cmd.exe: ^x outside quotes = x; ^ at the end of a line continues it.
function undoCmdEscape(text) {
  let out = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '^' && !quoted) {
      i++;
      if (text[i] === '\r' && text[i + 1] === '\n') i++;
      if (text[i] === '\n') { // ^ + newline is dropped; when followed by an empty line, it is a real newline
        if (text[i + 1] === '\r') i++;
        if (text[i + 1] === '\n') { out += '\n'; i++; }
      } else out += text[i] ?? '';
      continue;
    }
    if (c === '"') quoted = !quoted;
    out += c;
  }
  return out;
}

// Shell text → list of commands, each command = list of arguments.
function tokenize(text, windows) {
  const commands = [[]];
  let arg = null;
  const endArg = () => { if (arg !== null) commands.at(-1).push(arg); arg = null; };
  const endCommand = () => { endArg(); if (commands.at(-1).length) commands.push([]); };

  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (!windows && c === '$' && text[i + 1] === "'") { // $'…' (ANSI-C)
      arg ??= '';
      for (i += 2; i < text.length && text[i] !== "'"; i++) {
        if (text[i] !== '\\') { arg += text[i]; continue; }
        const hex = /^(?:u([0-9a-f]{1,4})|x([0-9a-f]{1,2}))/i.exec(text.slice(i + 1, i + 6));
        if (hex) { arg += String.fromCharCode(parseInt(hex[1] || hex[2], 16)); i += hex[0].length; }
        else { i++; arg += ANSI[text[i]] ?? text[i] ?? ''; }
      }
    } else if (!windows && c === "'") {
      const end = text.indexOf("'", i + 1);
      if (end < 0) throw new Error("A single quote ' is not closed. Make sure the entire cURL command was copied.");
      arg = (arg ?? '') + text.slice(i + 1, end);
      i = end;
    } else if (c === '"') {
      arg ??= '';
      for (i++; text[i] !== '"'; i++) {
        if (i >= text.length) throw new Error('A double quote " is not closed. Make sure the entire cURL command was copied.');
        const next = text[i + 1];
        if (text[i] === '\\' && next === '\n') i++;
        else if (text[i] === '\\' && (next === '"' || next === '\\' || (!windows && (next === '$' || next === '`')))) { arg += next; i++; }
        else arg += text[i];
      }
    } else if (c === '\\' && !windows) {
      const eol = /^\r?\n/.exec(text.slice(i + 1, i + 3));
      if (eol) i += eol[0].length; // line continuation
      else arg = (arg ?? '') + (text[++i] ?? '');
    } else if (c === ';' || c === '&' || c === '|' || c === '\n') endCommand();
    else if (/\s/.test(c)) endArg();
    else arg = (arg ?? '') + c;
  }
  endArg();
  return commands.filter((a) => /^curl(\.exe)?$/i.test(a[0] || ''));
}

// Short → long options, and options with a value that do not affect the request.
const SHORT = {
  X: 'request', H: 'header', d: 'data', F: 'form', u: 'user', b: 'cookie', A: 'user-agent', e: 'referer', G: 'get', I: 'head',
  o: 'output', w: 'write-out', m: 'max-time', x: 'proxy', E: 'cert', c: 'cookie-jar', T: 'upload-file', K: 'config', r: 'range', D: 'dump-header', U: 'proxy-user', y: 'speed-time', Y: 'speed-limit', C: 'continue-at', z: 'time-cond', P: 'ftp-port', Q: 'quote', t: 'telnet-option',
};
const WITH_VALUE = new Set([
  ...Object.values(SHORT).filter((o) => o !== 'get' && o !== 'head'),
  'url', 'data-raw', 'data-binary', 'data-ascii', 'data-urlencode', 'json', 'form-string',
  'connect-timeout', 'retry', 'retry-delay', 'retry-max-time', 'cacert', 'capath', 'key', 'pass', 'cert-type', 'key-type', 'resolve', 'connect-to',
  'ciphers', 'tls-max', 'interface', 'limit-rate', 'max-redirs', 'noproxy', 'proxy-header', 'unix-socket', 'oauth2-bearer', 'trace', 'trace-ascii', 'stderr',
]);

// ['-sXPOST', '-H', 'a: b', url] → [['silent'], ['request','POST'], …]
function* readOptions(args) {
  for (let i = 1; i < args.length; i++) {
    const a = args[i];
    if (a.startsWith('--') && a.length > 2) {
      const name = a.slice(2);
      yield WITH_VALUE.has(name) ? [name, args[++i] ?? ''] : [name];
    } else if (a.startsWith('-') && a.length > 1) {
      for (let j = 1; j < a.length; j++) {
        const name = SHORT[a[j]];
        if (!WITH_VALUE.has(name)) { yield [name || a[j]]; continue; }
        yield [name, a.slice(j + 1) || (args[++i] ?? '')];
        break;
      }
    } else yield ['url', a];
  }
}

const base64 = (s) => btoa(String.fromCharCode(...new TextEncoder().encode(s)));
const BOUNDARY = '----k6FormBoundary';

function toRequest(args) {
  const headers = [], data = [], form = [], notes = [];
  let url = '', method = '', json = false, asQuery = false, head = false;
  const has = (name) => headers.some((h) => h.name.toLowerCase() === name);
  const addData = (value) => {
    if (value.startsWith('@')) notes.push(`The body from file ${value.slice(1)} is not copied. Fill in the body yourself.`);
    else data.push(value);
  };

  for (const [opt, value] of readOptions(args)) {
    switch (opt) {
      case 'url': url ||= value; break;
      case 'request': method = value.toUpperCase(); break;
      case 'header': {
        const at = value.indexOf(':');
        if (at > 0 && value.slice(at + 1).trim()) headers.push({ name: value.slice(0, at).trim(), value: value.slice(at + 1).trim() });
        break;
      }
      case 'cookie': headers.push({ name: 'Cookie', value }); break;
      case 'user': headers.push({ name: 'Authorization', value: `Basic ${base64(value)}` }); break;
      case 'oauth2-bearer': headers.push({ name: 'Authorization', value: `Bearer ${value}` }); break;
      case 'json': json = true; addData(value); break;
      case 'data': case 'data-binary': case 'data-ascii': addData(value); break;
      case 'data-raw': data.push(value); break;
      case 'data-urlencode': {
        const at = value.indexOf('=');
        data.push(at < 0 ? encodeURIComponent(value) : `${at ? `${value.slice(0, at)}=` : ''}${encodeURIComponent(value.slice(at + 1))}`);
        break;
      }
      case 'form': case 'form-string': form.push(value); break;
      case 'get': asQuery = true; break;
      case 'head': head = true; break;
      default: // -k, -s, --compressed, etc.: do not change the request
    }
  }
  if (!url) throw new Error('A cURL command has no URL.');
  if (!/^[a-z][a-z\d+.-]*:\/\//i.test(url)) url = `http://${url}`;

  let body = data.join('&');
  if (asQuery && body) { url += (url.includes('?') ? '&' : '?') + body; body = ''; }
  if (form.length) {
    const parts = form.map((f) => {
      const at = f.indexOf('=');
      const name = f.slice(0, at), value = f.slice(at + 1);
      const file = /^[@<]([^;]*)/.exec(value);
      return `--${BOUNDARY}\r\nContent-Disposition: form-data; name="${name}"${file ? `; filename="${file[1].split(/[\\/]/).pop()}"` : ''}\r\n\r\n${file ? '' : value}\r\n`;
    });
    body = `${parts.join('')}--${BOUNDARY}--\r\n`;
    const i = headers.findIndex((h) => h.name.toLowerCase() === 'content-type');
    if (i >= 0) headers.splice(i, 1);
    headers.push({ name: 'Content-Type', value: `multipart/form-data; boundary=${BOUNDARY}` });
  }
  if (json && !has('content-type')) headers.push({ name: 'Content-Type', value: 'application/json' });
  if (body && !has('content-type')) {
    // curl sends -d as a form; a body that is clearly JSON most likely lacks its header.
    headers.push({ name: 'Content-Type', value: /^\s*[{[]/.test(body) ? 'application/json' : 'application/x-www-form-urlencoded' });
  }
  return { method: method || (head ? 'HEAD' : body ? 'POST' : 'GET'), url, headers, body, notes };
}

export function parseCurl(text) {
  const windows = /\^"|\^[ \t]*\r?\n/.test(text);
  const commands = tokenize(windows ? undoCmdEscape(text) : text, windows);
  if (!commands.length) throw new Error('No cURL command found. In DevTools: right-click a request → Copy → Copy as cURL.');
  return commands.map(toRequest);
}
