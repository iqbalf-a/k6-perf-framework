// Request bodies: JSON, form, form with files (multipart), or one file. Pure functions.

const isPlainObject = (v) => v !== null && typeof v === 'object' && !(v instanceof ArrayBuffer) && !ArrayBuffer.isView(v);

// A value from loadFile() or http.file().
export const isFile = (v) => isPlainObject(v) && 'filename' in v && 'content_type' in v;

// Form with files: k6 writes other objects as Go text (map[a:1]), so they are sent as JSON text.
function multipart(body) {
    const out = {};
    for (const key of Object.keys(body)) {
        const v = body[key];
        if (Array.isArray(v) && v.some(isFile)) throw new Error(`[FILE] Field "${key}" holds a list of files. A field can hold one file: give each file its own field name.`);
        out[key] = v === null || v === undefined ? '' : isFile(v) ? v : typeof v === 'object' ? JSON.stringify(v) : String(v);
    }
    return out;
}

// → { body, contentType }. contentType null = the header is left out, because k6 sets it itself
// (multipart has a boundary); undefined = keep the header of the request.
// Object + JSON Content-Type → JSON. Without this k6 sends it as a form (a=1&b=2) while
// the header claims JSON. For forms, k6 does the encoding.
export function encodeBody(body, headers) {
    if (!isPlainObject(body)) return { body };
    if (isFile(body)) return { body: body.data, contentType: body.content_type };
    if (Object.values(body).some((v) => [].concat(v).some(isFile))) return { body: multipart(body), contentType: null };
    const type = Object.keys(headers).find((h) => h.toLowerCase() === 'content-type');
    return { body: type && /json/i.test(headers[type]) ? JSON.stringify(body) : body };
}

const size = (data) => {
    const bytes = data?.byteLength ?? data?.length ?? 0;
    return bytes < 1024 ? `${bytes} B` : bytes < 1024 * 1024 ? `${(bytes / 1024).toFixed(1)} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`;
};
export const describeFile = (f) => `[file ${f.filename}, ${f.content_type}, ${size(f.data)}]`;

// The body as text for logs and the test panel: file content is never written out.
export function bodyText(body) {
    if (body === null || body === undefined || typeof body === 'string') return body ?? null;
    if (isFile(body)) return describeFile(body);
    if (!isPlainObject(body)) return typeof body === 'object' ? `[binary, ${size(body)}]` : String(body);
    return JSON.stringify(body, (key, v) => (isFile(v) ? describeFile(v) : v));
}
