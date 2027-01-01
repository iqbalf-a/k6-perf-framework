/* Imported steps → content of a BP script file. Pure functions. */
export const hasBody = (method) => ['POST', 'PUT', 'PATCH', 'DELETE'].includes(method);

// The BP name is used as a function & folder name → must be a valid JS identifier.
export const toIdent = (s, fallback = 'BP001_Name') => {
  const id = String(s || '').trim().replace(/[^a-zA-Z0-9_]+/g, '_');
  if (!id || /^_+$/.test(id)) return fallback;
  return /^\d/.test(id) ? `BP${id}` : id;
};
export const quote = (s) => `'${JSON.stringify(String(s)).slice(1, -1).replace(/\\"/g, '"').replace(/'/g, "\\'")}'`;
const template = (s) => `\`${s.replace(/\\/g, '\\\\').replace(/`/g, '\\`')}\``;
const textOrTemplate = (s) => (s.includes('${') ? template(s) : quote(s));

/* Extract field, one per line:
       authToken = $.data.token
       sessionId = header X-Session-Id
       csrf      = /name="_csrf" value="([^"]+)"/        → { items, bad: unreadable lines } */
export function parseExtract(text) {
  const items = [], bad = [];
  for (const line of String(text || '').split('\n').map((l) => l.trim()).filter(Boolean)) {
    const [, name, rule] = /^([A-Za-z_$][\w$]*)\s*=\s*(.+)$/.exec(line) || [];
    const header = /^header\s+(\S+)$/i.exec(rule || '');
    if (rule?.startsWith('$')) items.push({ name, type: 'jsonpath', path: rule });
    else if (header) items.push({ name, type: 'header', header: header[1] });
    else if (/^\/.+\/$/.test(rule || '')) items.push({ name, type: 'regex', pattern: rule.slice(1, -1) });
    else bad.push(line);
  }
  return { items, bad };
}

/* Headers of a step, one per line: "Authorization: Bearer ${session.authToken}" */
export function parseHeaderLines(text) {
  const items = [], bad = [];
  for (const line of String(text || '').split('\n').map((l) => l.trim()).filter(Boolean)) {
    const at = line.indexOf(':');
    if (at > 0 && line.slice(at + 1).trim()) items.push([line.slice(0, at).trim(), line.slice(at + 1).trim()]);
    else bad.push(line);
  }
  return { items, bad };
}

// Fix the indentation of a multi-line body; template literals are left alone because their spaces are content.
const indentBody = (s) => (s.includes('`') ? s : s.replace(/\n/g, `\n${' '.repeat(20)}`));

function renderApi(item) {
  const lines = [
    ...(item.name ? [`name: ${quote(item.name)},`] : []), // empty = the framework uses the path
    `url: ${textOrTemplate(item.path)},`,
    `method: '${item.method || 'GET'}',`,
  ];
  if (hasBody(item.method) && item.body.trim()) lines.push(`body: ${indentBody(item.body.trim())},`);
  if (item.headers.trim()) lines.push(`headers: ${item.headers.trim()},`);
  const status = (item.expectedStatus || '').match(/\d{3}/g) || [];
  if (status.length && status.join() !== '200') lines.push(`expectedStatus: ${status.length > 1 ? `[${status.join(', ')}]` : status[0]},`);
  const extract = parseExtract(item.extract).items;
  if (extract.length) {
    lines.push('extract: [', ...extract.map((e) => `    { ${Object.entries(e).map(([k, v]) => `${k}: ${quote(v)}`).join(', ')} },`), '],');
  }
  return `                api({\n${lines.map((l) => `                    ${l}`).join('\n')}\n                });`;
}

const thinkOf = (step) => { const n = parseFloat(step.think); return n >= 0 ? n : 1; };

export function buildScript({ channel, bpName, steps }) {
  const bp = toIdent(bpName);
  const withHeaders = steps.map((s) => ({ ...s, auto: parseHeaderLines(s.autoHeaders).items }));
  const autoHeader = withHeaders.some((s) => s.auto.length) ? ', addAutoHeader' : '';
  const body = withHeaders.map((step) => `${step.auto.map(([k, v]) => `            addAutoHeader(${quote(k)}, ${textOrTemplate(v)});\n`).join('')}            transaction(${quote(step.transaction || bp)}, () => {
${step.apis.map((a) => renderApi(a)).join('\n\n')}
            });
            sleep(${thinkOf(step)});`).join('\n\n');

  return `// File: workspace/scripts/${channel || 'ProjectName'}/${bp}/${bp}.js
import { sleep } from 'k6';
import {
    runScript, transaction, api${autoHeader},
} from '../../../../framework/index.js';
import { parameter } from '../parameter.config.js';

export function ${bp}() {
    runScript({
        name: '${bp}', parameter, fn: (data, session) => {${body && `\n${body}`}
        }
    });
}
`;
}

export const parses = (source) => {
  try { new Function(`"use strict";${source}`); return null; } // only parsed, never executed
  catch (e) { return e.message; }
};
/* Syntax error message of a script file, or null. */
export const moduleError = (code) => parses(code
  .replace(/^import\b[^'"]*(['"])[^'"\n]*\1/gm, '')
  .replace(/^(\s*)export\s+default\b/gm, '$1_=')   // the function may be anonymous
  .replace(/^(\s*)export\s+(?=\w)/gm, '$1')
  .replace(/^(\s*)export\s*\{[^}]*\}/gm, '$1')
  .replace(/\bimport\.meta\b/g, '({})'));
