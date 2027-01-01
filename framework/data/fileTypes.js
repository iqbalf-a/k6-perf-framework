// File name → Content-Type. Pure; also used by the dashboard.
const TYPES = {
    jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', gif: 'image/gif', webp: 'image/webp', bmp: 'image/bmp', svg: 'image/svg+xml', heic: 'image/heic', tif: 'image/tiff', tiff: 'image/tiff',
    pdf: 'application/pdf', zip: 'application/zip', json: 'application/json', xml: 'application/xml', txt: 'text/plain', csv: 'text/csv', dat: 'text/plain', html: 'text/html',
    doc: 'application/msword', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    xls: 'application/vnd.ms-excel', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    ppt: 'application/vnd.ms-powerpoint', pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    mp3: 'audio/mpeg', wav: 'audio/wav', mp4: 'video/mp4', mov: 'video/quicktime',
};

export const contentTypeOf = (name) => TYPES[/\.([^.]+)$/.exec(String(name))?.[1].toLowerCase()] || 'application/octet-stream';
