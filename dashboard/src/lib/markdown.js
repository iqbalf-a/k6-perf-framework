import { marked } from 'marked';

// "::: tip … :::" blocks (VitePress syntax) → blockquote with a title.
const TITLES = { tip: 'Tip', info: 'Info', warning: 'Caution', danger: 'Important' };
const containers = (md) => md.replace(/^::: *(\w+) *(.*)\n([\s\S]*?)^::: *$/gm, (m, type, title, body) =>
  `> **${title || TITLES[type] || type}**\n>\n${body.trim().split('\n').map((l) => `> ${l}`).join('\n')}\n`);

/* Renders markdown → { html, toc }. Headings get an id for the table of contents. */
export function renderMarkdown(md) {
  const div = document.createElement('div');
  div.innerHTML = marked.parse(containers(md));
  const used = new Set();
  const toc = [];
  div.querySelectorAll('h1,h2,h3,h4,h5,h6').forEach((h) => {
    const base = h.textContent.toLowerCase().trim().replace(/\s+/g, '-').replace(/[^\w-]/g, '') || 'section';
    let id = base;
    for (let i = 2; used.has(id); i++) id = `${base}-${i}`;
    used.add(id);
    h.id = id;
    if (/^H[23]$/.test(h.tagName)) toc.push({ id, level: Number(h.tagName[1]), text: h.textContent });
  });
  div.querySelectorAll('a[href^="http"]').forEach((a) => {
    a.setAttribute('target', '_blank');
    a.setAttribute('rel', 'noopener noreferrer');
  });
  return { html: div.innerHTML, toc };
}

export const stripMd = (md) => String(md || '')
  .replace(/```[\s\S]*?```/g, ' ')
  .replace(/`([^`]*)`/g, '$1')
  .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
  .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
  .replace(/^#{1,6}\s*/gm, '')
  .replace(/[|>*_~]+/g, ' ')
  .replace(/\s+/g, ' ')
  .trim();

// A link inside the docs → { path, hash } when it leads to a docs page; null = not docs.
export function resolveDocLink(currentPath, href, known) {
  if (!href) return null;
  const url = new URL(href, `http://docs.local/${currentPath}`);
  if (url.host !== 'docs.local') return null;
  const path = url.pathname.slice(1).replace(/\.md$/, '');
  return known.includes(path) ? { path, hash: decodeURIComponent(url.hash.slice(1)) } : null;
}
