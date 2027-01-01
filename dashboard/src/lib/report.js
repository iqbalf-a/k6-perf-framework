/* Test result report as a single HTML file: can be sent, opened without the dashboard, and printed.
   Pure functions: all figures are already formatted by the caller. */
import { fmtAxis, fmtN } from './format.js';

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const W = 640, H = 236, L = 58, R = 12, T = 10, B = 24, MAX_SERIES = 7;

/* Readable upper bound & grid spacing, 3 to 5 lines. */
export function niceScale(max) {
  if (!(max > 0)) return { top: 1, step: 1 };
  const raw = max / 4, unit = 10 ** Math.floor(Math.log10(raw)), step = [1, 2, 2.5, 5, 10].find((m) => m * unit >= raw) * unit;
  return { top: Math.ceil(max / step - 1e-9) * step, step };
}
const round = (v) => +v.toFixed(1), tidy = (v) => +v.toPrecision(12);

function svg({ title, times, origin, series, unit = '' }) {
  const shown = series.slice(0, MAX_SERIES), values = shown.flatMap((s) => s.data).filter((v) => v != null);
  const { top, step } = niceScale(Math.max(0, ...values)), n = times.length;
  const x = (i) => L + (n > 1 ? (i / (n - 1)) * (W - L - R) : (W - L - R) / 2), y = (v) => T + (1 - v / top) * (H - T - B);
  const lines = [], ticks = Math.min(6, n);
  for (let v = 0; v <= top + step / 2; v += step) lines.push(`<line x1="${L}" x2="${W - R}" y1="${round(y(v))}" y2="${round(y(v))}" class="grid"/><text x="${L - 8}" y="${round(y(v) + 4)}" text-anchor="end">${esc(fmtN(tidy(v)))}${esc(unit)}</text>`);
  for (let k = 0; k < ticks; k++) {
    const i = Math.round((k / Math.max(1, ticks - 1)) * (n - 1));
    lines.push(`<text x="${round(x(i))}" y="${H - 6}" text-anchor="${k === 0 ? 'start' : k === ticks - 1 ? 'end' : 'middle'}">${fmtAxis(times[i] - origin, times[n - 1] - origin)}</text>`);
  }
  const paths = shown.map((s) => {
    const pts = s.data.map((v, i) => (v == null ? null : [round(x(i)), round(y(v))])).filter(Boolean);
    if (pts.length === 1) return `<circle cx="${pts[0][0]}" cy="${pts[0][1]}" r="3" fill="${s.color}"/>`;
    return `<path d="${pts.map(([a, b], i) => (i === 0 ? `M${a} ${b}` : s.stepped ? `H${a}V${b}` : `L${a} ${b}`)).join('')}" stroke="${s.color}"${s.dash ? ' stroke-dasharray="5 4"' : ''}/>`;
  });
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Chart ${esc(title)}">${lines.join('')}<g fill="none" stroke-width="2" stroke-linejoin="round">${paths.join('')}</g></svg>`;
}

function figure(chart, i) {
  const { title, series, times, origin, unit = '', digits = 2 } = chart, shown = series.slice(0, MAX_SERIES), extra = series.length - shown.length;
  const legend = series.length > 1 ? `<ul>${shown.map((s) => `<li><i style="border-top:3px ${s.dash ? 'dotted' : 'solid'} ${s.color}"></i>${esc(s.label)}</li>`).join('')}${extra > 0 ? `<li>${extra} more in the table</li>` : ''}</ul>` : '';
  const data = { t: times.map((t) => t - origin), unit, digits, s: shown.map((s) => ({ n: s.label, c: s.color, d: s.data.map((v) => (v == null ? null : +v.toFixed(digits))) })) };
  return `<figure><figcaption>${esc(title)}</figcaption><div class="plot">${svg(chart)}<div class="tip" hidden></div></div>${legend}<script type="application/json" id="d${i}">${JSON.stringify(data).replace(/</g, '\\u003c')}</script></figure>`;
}

/* columns: [{ key, label, format?, className? }], same as DataTable. */
function table({ title, columns, rows }) {
  const cell = (c, r) => `<td class="${c.format ? '' : 'l'}${/text-bad/.test(c.className?.(r[c.key], r) || '') ? ' bad' : /text-good/.test(c.className?.(r[c.key], r) || '') ? ' good' : ''}">${esc(c.format ? c.format(r[c.key], r) : r[c.key])}</td>`;
  return `<section><h2>${esc(title)} <small>${rows.length}</small></h2><div class="wide"><table><thead><tr>${columns.map((c) => `<th class="${c.format ? '' : 'l'}">${esc(c.label)}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${columns.map((c) => cell(c, r)).join('')}</tr>`).join('')}</tbody></table></div></section>`;
}

const CSS = `:root{--border:#c4ced8;--soft:#e1e7ed;--text:#26323f;--head:#0f1c2b;--muted:#52606d;--good:26 117 72;--bad:179 38 30;--warn:184 74 0;--s1:#257de0;--s2:#f47230;--s3:#00b894;--s4:#f2a600;--s5:#ee7fac;--s6:#008a17;--s7:#6a4ce2}
*{box-sizing:border-box}body{margin:0;background:#fff;color:var(--text);font:14px/1.45 "IBM Plex Sans","Segoe UI",system-ui,sans-serif;-webkit-print-color-adjust:exact;print-color-adjust:exact}
main{max-width:1240px;margin:0 auto;padding:36px 28px 56px}h1{margin:0 0 4px;font-size:26px;line-height:1.2;color:var(--head)}h2{margin:36px 0 8px;font-size:17px;color:var(--head)}h2 small{font-size:14px;font-weight:400;color:var(--muted)}p{margin:0;color:var(--muted)}
.note{margin-top:14px;padding:8px 12px;border:1px solid var(--border);border-radius:4px;color:var(--text)}
dl{display:grid;grid-template-columns:repeat(auto-fit,minmax(136px,1fr));gap:18px 16px;margin:26px 0 30px;padding:18px 0;border:solid var(--border);border-width:1px 0}dt{color:var(--muted);font-size:13px}dd{margin:0;font-size:13px;color:var(--muted)}dd b{font-size:24px;line-height:1.25;font-weight:600;color:var(--head)}dd span{margin-left:8px;font-weight:600}.bad,dd b.bad{color:rgb(var(--bad));font-weight:600}.good{color:rgb(var(--good));font-weight:600}.warn,dd b.warn{color:rgb(var(--warn))}
.charts{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:28px 32px}figure{margin:0;break-inside:avoid;min-width:0}figcaption{margin-bottom:6px;font-weight:600;color:var(--head)}.plot{position:relative}svg{display:block;width:100%;height:auto}svg text{fill:var(--muted);font-size:12px}.grid{stroke:var(--soft)}
figure ul{display:flex;flex-wrap:wrap;gap:2px 14px;margin:6px 0 0;padding:0;list-style:none;font-size:12.5px;color:var(--muted)}figure i{display:inline-block;width:12px;margin-right:6px;vertical-align:middle}
.tip{position:absolute;top:4px;padding:6px 10px;border:1px solid var(--border);border-radius:4px;background:#fff;box-shadow:0 4px 14px rgb(15 28 43/.14);font-size:12.5px;white-space:nowrap;pointer-events:none}.tip b{display:block;color:var(--head)}.tip i{display:inline-block;width:8px;height:8px;margin-right:6px;border-radius:50%}.rule{position:absolute;top:4%;bottom:10%;width:1px;background:var(--muted);pointer-events:none}
.wide{overflow-x:auto}table{width:100%;border-collapse:collapse;font-variant-numeric:tabular-nums;font-size:13px}th,td{padding:6px 8px;text-align:right;white-space:nowrap;border-bottom:1px solid var(--soft)}thead th{font-weight:500;color:var(--muted);border-bottom-color:var(--border)}.l{text-align:left}td.l{white-space:normal;overflow-wrap:break-word}td.l:first-child{color:var(--head);font-weight:500}tr{break-inside:avoid}
@media(max-width:800px){.charts{grid-template-columns:1fr}}@media print{main{padding:0;max-width:none}.wide{overflow:visible}table{font-size:10px}td.l{overflow-wrap:anywhere}th,td{padding:3px 5px}@page{size:A4 landscape;margin:12mm}}`;

// Values at the mouse position. Without JavaScript, the charts and tables are still complete.
const JS = `document.querySelectorAll('figure').forEach(function(f){var d=JSON.parse(f.querySelector('script').textContent),p=f.querySelector('.plot'),t=f.querySelector('.tip'),r=document.createElement('div');r.className='rule';r.hidden=true;p.appendChild(r);
p.addEventListener('mousemove',function(e){var b=p.getBoundingClientRect(),n=d.t.length,x=(e.clientX-b.left)/b.width*${W},i=Math.max(0,Math.min(n-1,Math.round((x-${L})/(${W - L - R})*(n-1)))),at=(n>1?${L}+i/(n-1)*${W - L - R}:${L + (W - L - R) / 2})/${W}*b.width,s=Math.round(d.t[i]/1000),z=function(v){return String(v).padStart(2,'0')};
t.textContent='';var h=document.createElement('b');h.textContent=Math.floor(s/3600)+':'+z(Math.floor(s%3600/60))+':'+z(s%60);t.appendChild(h);
d.s.map(function(q){return[q,q.d[i]]}).sort(function(a,b){return(b[1]==null?-1:b[1])-(a[1]==null?-1:a[1])}).forEach(function(q){var l=document.createElement('div'),c=document.createElement('i');c.style.background=q[0].c;l.appendChild(c);l.appendChild(document.createTextNode(q[0].n+': '+(q[1]==null?'-':q[1].toLocaleString('en-US')+d.unit)));t.appendChild(l)});
t.hidden=r.hidden=false;r.style.left=at+'px';t.style.left=at>b.width/2?'auto':at+10+'px';t.style.right=at>b.width/2?b.width-at+10+'px':'auto'});p.addEventListener('mouseleave',function(){t.hidden=r.hidden=true})})`;

/* { title, lines: [text], notes: [text], kpis, charts, tables } → HTML */
export function reportHtml({ title, lines, notes = [], kpis, charts, tables }) {
  const kpi = (k) => `<div><dt>${esc(k.label)}</dt><dd><b class="${k.tone || ''}">${esc(k.value)}</b>${k.diff ? `<span class="${k.diffTone || ''}">${esc(k.diff)}</span>` : ''}</dd><dd>${esc(k.sub)}</dd></div>`;
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(title)}</title><style>${CSS}</style></head>
<body><main><h1>${esc(title)}</h1>${lines.map((l) => `<p>${esc(l)}</p>`).join('')}${notes.map((n) => `<p class="note">${esc(n)}</p>`).join('')}
<dl>${kpis.map(kpi).join('')}</dl>
<div class="charts">${charts.map(figure).join('\n')}</div>
${tables.filter((t) => t.rows.length).map(table).join('\n')}
</main><script>${JS}</script></body></html>
`;
}
