/* HAR file (Network tab recording) → requests worth putting in a script. Pure functions. */

const STATIC_TYPES = new Set(['image', 'font', 'stylesheet', 'script', 'media', 'manifest', 'texttrack', 'websocket', 'eventsource', 'ping', 'preflight', 'cspviolationreport']);
const STATIC_MIME  = /^(image|font|audio|video)\/|css|javascript|ecmascript|wasm|font/i;
const STATIC_EXT   = /\.(js|mjs|css|map|png|jpe?g|gif|svg|ico|webp|avif|woff2?|ttf|otf|eot|mp[34]|webm|wasm|webmanifest)$/i;

function isStatic(entry, url) {
  const type = String(entry._resourceType || '').toLowerCase();
  if (type) return STATIC_TYPES.has(type);
  // Browsers other than Chrome do not write the type: infer it from content & extension, but only for GET.
  return entry.request.method === 'GET' && (STATIC_MIME.test(entry.response?.content?.mimeType || '') || STATIC_EXT.test(url.pathname));
}

function responseText(content) {
  if (!content?.text) return '';
  if (content.encoding !== 'base64') return content.text;
  try { return new TextDecoder().decode(Uint8Array.from(atob(content.text), (c) => c.charCodeAt(0))); }
  catch { return ''; }
}

function requestBody(post) {
  if (!post) return '';
  if (post.text) return post.text;
  return (post.params || []).map((p) => `${encodeURIComponent(p.name)}=${encodeURIComponent(p.value ?? '')}`).join('&');
}

const resolve = (to, from) => { try { return new URL(to, from).href; } catch { return ''; } };

export function parseHar(text) {
  let entries;
  try { entries = JSON.parse(text.replace(/^\uFEFF/, '')).log.entries; }
  catch { throw new Error('This file is not a valid HAR.'); }
  if (!Array.isArray(entries)) throw new Error('This file is not a valid HAR.');

  let skipped = 0;
  const requests = [];
  const sorted = entries.filter((e) => e?.request?.url)
    .map((e) => ({ e, start: Date.parse(e.startedDateTime) || 0 }))
    .sort((a, b) => a.start - b.start);

  for (const { e, start } of sorted) {
    let url;
    try { url = new URL(e.request.url); } catch { skipped++; continue; }
    if (!/^https?:$/.test(url.protocol) || e.request.method === 'OPTIONS' || isStatic(e, url)) { skipped++; continue; }

    const item = {
      method : e.request.method.toUpperCase(),
      url    : e.request.url,
      headers: (e.request.headers || []).filter((h) => !h.name.startsWith(':')).map(({ name, value }) => ({ name, value })),
      body   : requestBody(e.request.postData),
      status : e.response?.status || 0,
      responseHeaders: (e.response?.headers || []).map(({ name, value }) => ({ name, value })),
      response: responseText(e.response?.content),
      page   : /html/i.test(e.response?.content?.mimeType || ''),
      start, end: start + Math.max(0, e.time || 0),
      notes  : [],
    };
    if (item.body && !item.headers.some((h) => h.name.toLowerCase() === 'content-type') && e.request.postData.mimeType) {
      item.headers.push({ name: 'Content-Type', value: e.request.postData.mimeType });
    }

    // k6 follows redirects by itself: the follow-up request is not a separate step.
    const from = requests.findLast((r) => r.redirect && r.redirect === item.url.split('#')[0]);
    const next = item.status >= 300 && item.status < 400 && item.status !== 304 && e.response.redirectURL
      ? resolve(e.response.redirectURL, item.url).split('#')[0] : '';
    if (from) {
      Object.assign(from, { status: item.status, responseHeaders: item.responseHeaders, response: item.response, page: item.page, end: item.end, redirect: next });
    } else requests.push({ ...item, redirect: next });
  }
  return { requests, skipped };
}
