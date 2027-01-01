import test from 'node:test';
import assert from 'node:assert/strict';
import { formatDate, moveDate } from '../framework/utils/dateHelper.js';
import { attachParams, checkParam } from '../framework/data/params.js';
import { addParams, csvUses, readParams, removeParam, renameParam, sampleOf, sessionValues, setParam } from '../dashboard/src/lib/params.js';
import { parseScript } from '../dashboard/src/lib/scriptTree.js';
import { moduleError } from '../dashboard/src/lib/scriptTemplate.js';

const at = new Date(2026, 2, 5, 7, 9, 57, 42);   // 5 Maret 2026 07:09:57.042

test('formatDate: format bebas, MM dibaca menit di dekat jam', () => {
    const f = (format) => formatDate(at, format);
    assert.equal(f('uniqHHMMSS'), 'uniq070957');
    assert.equal(f('YYYYMMDDHHMMSS'), '20260305070957');
    assert.equal(f('YYYYMMDDHHmmss'), '20260305070957');
    assert.equal(f('yyyy-MM-dd hh:mm'), '2026-03-05 07:09');
    assert.equal(f('HHmmssSSS'), '070957042');
    assert.equal(f('MMSS'), '0957');
    assert.equal(f('DD MMMM YY'), '05 March 26');
    assert.equal(f('YYYY-MM-DDTHH:mm:ss+07:00'), '2026-03-05T07:09:57+07:00');
    assert.equal(f('[ADD]-DD'), 'ADD-05');
    assert.equal(f('EPOCH_MS'), String(at.getTime()));
    assert.equal(f('START_OF_DAY_TZ'), '2026-03-05T00:00:00+07:00');
});

test('moveDate: bulan tidak melompat', () => {
    assert.equal(formatDate(moveDate(new Date(2026, 0, 31), 1, 'month'), 'YYYY-MM-DD'), '2026-02-28');
    assert.equal(formatDate(moveDate(new Date(2024, 1, 29), 1, 'year'), 'YYYY-MM-DD'), '2025-02-28');
    assert.equal(formatDate(moveDate(at, -8, 'hour'), 'YYYY-MM-DD HH:mm'), '2026-03-04 23:09');
});

test('attachParams: kapan nilainya berganti', () => {
    const memory = {}, params = {
        sekali: { type: 'number', min: 1, max: 1e9, update: 'once' }, urut: { type: 'list', values: ['a', 'b'], next: 'sequential' },
        tiap: { type: 'list', values: ['x', 'y', 'z'], next: 'sequential', update: 'use' }, vu: { type: 'vuser', digits: 4 }, ke: { type: 'iteration' },
        ref: { type: 'text', value: 'INV-{vu}-{urut}-{lain}' }, campur: { type: 'text', value: '{tiap}!' },
    };
    const run = (iteration) => { const d = { kolom: 'K1' }; const live = attachParams(d, params, { vu: 7, iteration, memory }); return { d, live }; };
    const a = run(1), b = run(2), c = run(3);
    assert.deepEqual([a.d.urut, a.d.urut, b.d.urut, c.d.urut], ['a', 'a', 'b', 'a']);
    assert.equal(a.d.sekali, c.d.sekali);
    assert.deepEqual([a.d.tiap, a.d.tiap, b.d.tiap, b.d.campur], ['x', 'y', 'z', 'x!']);
    assert.deepEqual(a.live, ['tiap', 'campur']);
    assert.deepEqual([b.d.ref, b.d.ke, b.d.kolom], ['INV-0007-b-{lain}', 2, 'K1']);
});

test('attachParams: kesalahan disebut dengan jelas', () => {
    const run = (params, target = {}) => () => attachParams(target, params, { vu: 1, iteration: 1, memory: {} });
    assert.throws(run({ a: { type: 'text', value: 'x' } }, { a: 1 }), /a: nama ini sudah dipakai kolom CSV/);
    assert.throws(run({ a: { type: 'waktu' } }), /parameter a: type 'waktu' tidak dikenal/);
    assert.throws(run({ a: { type: 'time', format: 'uniq' } }), /tidak berisi tanggal atau jam/);
    assert.throws(run({ a: { type: 'uuid', prefix: 'x' } }), /'prefix' tidak dikenal/);
    assert.throws(() => checkParam({ type: 'csv', column: 'a' }), /file harus diisi/);
    assert.throws(run({ a: { type: 'text', value: '{b}' }, b: { type: 'text', value: '{a}' } }), /a: isinya memakai dirinya sendiri \(a → b → a\)/);
});

const SRC = `import { runScript, transaction, api } from '../../../../framework/index.js';
import { parameter } from '../parameter.config.js';

export function A() {
    runScript({ name: 'A', parameter,
    fn: (data, session) => {
        transaction('A_01', () => {
            api({ url: \`/x?t=\${data.tgl}\`, method: 'POST', body: { t: data['tgl'], k: data.kode }, extract: [{ name: 'token', type: 'jsonpath', path: '$.t' }] });
        });
        session.hitung = 1;
    }});
}
`;
const names = (code) => readParams(code, parseScript(code).roots[0]).map((p) => p.name);

test('params di kode: tambah, ubah, ganti nama, hapus', () => {
    let code = addParams(SRC, '0', [['tgl', { type: 'time', format: 'uniqHHMMSS', offset: 0, unit: 'day' }]]);
    assert.match(code, /parameter,\n    params: \{\n        tgl: \{ type: 'time', format: 'uniqHHMMSS' \},\n    \},\n    fn:/);
    code = addParams(code, '0', [['isi', { type: 'text', value: "it's {tgl}" }], ['jml', { type: 'number', min: -5, max: 5, update: 'use' }]]);
    assert.deepEqual(names(code), ['tgl', 'isi', 'jml']);
    assert.deepEqual(readParams(code, parseScript(code).roots[0]).map((p) => p.def)[2], { type: 'number', min: -5, max: 5, update: 'use' });
    assert.throws(() => addParams(code, '0', [['tgl', { type: 'uuid' }]]), /sudah dipakai/);

    code = renameParam(code, '0', 'tgl', 'waktu');
    assert.match(code, /\$\{data\.waktu\}/); assert.match(code, /data\['waktu'\]/); assert.match(code, /it\\'s \{waktu\}/);
    code = setParam(code, '0', 'waktu', { type: 'time', format: 'YYYY', offset: -1, unit: 'year' });
    assert.match(code, /waktu: \{ type: 'time', format: 'YYYY', offset: -1, unit: 'year' \}/);
    assert.equal(moduleError(code), null);
    assert.throws(() => setParam(code, '0', 'isi', { type: 'text', value: '{isi}' }), /memakai dirinya sendiri/);
    for (const n of names(code)) code = removeParam(code, '0', n);
    assert.equal(code, SRC.replaceAll('tgl', 'waktu'));
});

test('params csv: satu file satu aturan, loadCSV ikut ditambah & dibuang', () => {
    const csv = (column, more) => ({ type: 'csv', file: 'stok-barang.csv', column, next: 'unique', update: 'iteration', ...more });
    let code = addParams(SRC, '0', [['kode', csv('kode')], ['harga', csv('harga')]]);
    assert.match(code, /const stokBarang = loadCSV\(import\.meta\.resolve\('\.\/stok-barang\.csv'\)\);/);
    assert.match(code, /kode: \{ type: 'csv', file: stokBarang, column: 'kode', next: 'unique', update: 'iteration' \}/);
    code = setParam(code, '0', 'harga', csv('harga', { next: 'random', update: 'once' }));
    assert.deepEqual(csvUses(code), [{ file: 'stok-barang.csv', main: false, rule: { next: 'random', update: 'once', end: 'cycle' }, custom: false, columns: ['kode', 'harga'] }]);
    code = removeParam(removeParam(code, '0', 'kode'), '0', 'harga');
    assert.ok(!code.includes('loadCSV(')); assert.ok(!code.includes('params'));
});

test('csvUses: kolom dataset tidak memuat parameter', () => {
    const code = addParams(SRC.replace('{ name:', '{ dataset, name:').replace('\n\nexport', "\n\nconst dataset = loadCSV(import.meta.resolve('./A_data.csv'));\n\nexport"), '0', [['tgl', { type: 'uuid' }]]);
    assert.deepEqual(csvUses(code).map((u) => [u.file, u.main, u.columns]), [['A_data.csv', true, ['kode']]]);
});

test('sessionValues: dari respons dan dari kode', () => {
    const rows = sessionValues(SRC, parseScript(SRC));
    assert.deepEqual(rows.map((r) => [r.name, r.type, r.rule, r.tx ?? null]), [['token', 'jsonpath', '$.t', 'A_01'], ['hitung', 'code', '', null]]);
});

test('sampleOf & parameter yang ditulis sebagai kode', () => {
    assert.equal(sampleOf({ type: 'text', value: 'a-{b}-{c}' }, { b: 1 }), 'a-1-{c}');
    const code = SRC.replace('parameter,\n', "parameter, params: { a: { type: 'text', value: parameter.X }, b: buat() },\n");
    assert.deepEqual(readParams(code, parseScript(code).roots[0]).map((p) => p.def), [null, null]);
});
