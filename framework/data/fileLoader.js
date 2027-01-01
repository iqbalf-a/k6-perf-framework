import http from 'k6/http';
import { filePathOf } from '../utils/filePath.js';
import { contentTypeOf } from './fileTypes.js';

const cache = {};

// A file to send in a request. k6 can only open files at the top of the script, outside runScript():
//   const photo = loadFile(import.meta.resolve('./photo.jpg'));
//   api({ url: '/upload', method: 'POST', body: { note: 'x', photo } });   // form with files
//   api({ url: '/upload', method: 'PUT', body: photo });                   // the file itself
// Options: { name, type } replace the file name and Content-Type that are sent.
// Every VU keeps its own copy in memory: use small files for tests with many VUs.
export function loadFile(filePath, { name, type } = {}) {
    const path = filePathOf(filePath);
    if (!cache[path]) cache[path] = open(path, 'b');
    const filename = name || path.split(/[\\/]/).pop();
    return http.file(cache[path], filename, type || contentTypeOf(filename));
}
