/* All server calls go through here: network & server errors always become an Error
   with a message that can be shown to the user. */
async function request(url, options) {
  let res;
  try { res = await fetch(url, options); }
  catch { throw new Error('Cannot reach the dashboard server.'); }
  let json;
  try { json = await res.json(); }
  catch { throw new Error(`Invalid server response (HTTP ${res.status}).`); }
  if (res.status === 401 && !url.startsWith('/api/login')) window.dispatchEvent(new Event('k6:login'));
  if (!res.ok) throw Object.assign(new Error(json.error || `HTTP ${res.status}`), { status: res.status });
  return json;
}

export const getJson = (url) => request(url);
export const postJson = (url, body = {}) => request(url, {
  method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
});
export const sendDelete = (url) => request(url, { method: 'DELETE' });
export const uploadCsv = (file) => {
  const fd = new FormData();
  fd.append('csvFile', file);
  return request('/api/upload', { method: 'POST', body: fd });
};
