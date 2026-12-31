// ─────────────────────────────────────────────────────────────────────────────
// Generator isi file scenario — SATU sumber untuk server (simpan scenario) dan
// UI (modul Scenario), supaya preview = file yang tersimpan.
// Fungsi murni: jangan import modul Node atau browser di sini.
// ─────────────────────────────────────────────────────────────────────────────
import { allocateVus, rampSteps } from '../../framework/core/loadModel.js';

export const GENERATED_MARK = 'Scenario di-generate via dashboard';

export const cleanScenarioName = (s) => String(s || '').replace(/[^a-zA-Z0-9._-]/g, '');
export const cleanBpName       = (s) => String(s || '').replace(/[^a-zA-Z0-9_-]/g, '');

// Angka >= 0; desimal dipertahankan (thinkTime 0.5, percent 0.5).
export const toNum = (v, fallback = 0) => {
  const n = parseFloat(v);
  return Number.isFinite(n) && n >= 0 ? n : fallback;
};
export const toInt = (v, fallback = 0) => Math.floor(toNum(v, fallback));

// Rapikan input form/API → angka valid. Dipakai server saat menyimpan dan UI saat
// preview, jadi keduanya menghasilkan file yang sama.
export function normalizeScenario({ mode, bps = [], loadConfig = {} }) {
  const m = mode === 'percent' ? 'percent' : 'users';
  return {
    mode: m,
    bps: bps.map((b) => {
      const raw = b.value ?? (m === 'percent' ? b.percent : b.users);
      return {
        name: cleanBpName(b.name), fn: b.fn, importPath: b.importPath,
        value: m === 'percent' ? toNum(raw) : toInt(raw), thinkTime: toNum(b.thinkTime),
      };
    }),
    loadConfig: {
      rampStep:     toInt(loadConfig.rampStep, 1),   // 0 = simultan (constant-vus)
      rampInterval: toNum(loadConfig.rampInterval) || 1,
      holdDuration: toNum(loadConfig.holdDuration) || 1,
      totalVus:     toInt(loadConfig.totalVus),
    },
  };
}

/* Beban yang akan terjadi saat scenario dijalankan dengan mode itu. detail = hasil
   parseScenarioSource. minutes = null bila lamanya tidak bisa diketahui di depan.
   → { vus, minutes, rampMinutes, steps: [{ t: menit, vus }], bps: [{ name, vus }], iterations } */
export function loadPlan({ bps, loadConfig }, mode, { vus = 0, iterations = 1 } = {}) {
  const lc = loadConfig || {};
  if (mode === 'testhit' || mode === 'spike') {
    const total = vus || (mode === 'spike' ? 50 : 1), minutes = mode === 'spike' ? 1 : null;
    return { vus: total, minutes, rampMinutes: 0, steps: [{ t: 0, vus: total }], bps: bps.map((b) => ({ name: b.name, vus: total })), iterations: mode === 'testhit' ? Math.max(iterations, total) : null };
  }
  const percent = bps.some((b) => b.percent != null);
  const users = percent ? allocateVus(bps.map((b) => b.percent), vus || lc.totalVus) : bps.map((b) => b.users || 0);
  const total = users.reduce((a, b) => a + b, 0);
  const rampStep = lc.rampStep ?? 10, interval = lc.rampInterval ?? 1; // default yang sama dengan createOptions
  const count = rampStep > 0 ? Math.ceil(total / rampStep) : 1;
  const rampMinutes = Math.max(0, count - 1) * interval;
  // Ribuan anak tangga tampak seperti garis lurus: cukup titik awal & akhirnya.
  const steps = count > 1000 ? [{ t: 0, vus: rampStep }, { t: rampMinutes, vus: total }] : rampSteps(rampStep, interval, total);
  return { vus: total, minutes: total > 0 ? rampMinutes + (lc.holdDuration ?? (mode === 'stress' ? 10 : 60)) : 0, rampMinutes, steps, bps: bps.map((b, i) => ({ name: b.name, vus: users[i] })), iterations: null };
}

// Masukan: hasil normalizeScenario.
export function generateScenarioSource({ mode, bps, loadConfig }) {
  // Dua file boleh mengekspor nama fungsi yang sama → yang kedua diberi alias.
  const locals = new Map(); // "fn|importPath" → nama lokal
  const used = new Set();
  for (const bp of bps) {
    const key = `${bp.fn}|${bp.importPath}`;
    if (locals.has(key)) continue;
    let local = bp.fn;
    for (let i = 2; used.has(local); i++) local = `${bp.fn}_${i}`;
    used.add(local);
    locals.set(key, local);
  }
  const localOf = (bp) => locals.get(`${bp.fn}|${bp.importPath}`);
  const imports = [...locals].map(([key, local]) => {
    const [fn, importPath] = key.split('|');
    return `import { ${fn === local ? fn : `${fn} as ${local}`} } from '${importPath}';`;
  });
  const usesPercent = mode === 'percent';
  const rows = bps.map((bp) =>
    `    { name: '${bp.name}', ${usesPercent ? 'percent' : 'users'}: ${bp.value}, fn: ${localOf(bp)}, thinkTime: ${bp.thinkTime} },`);

  const lc = [
    `    rampStep: ${loadConfig.rampStep},`,
    `    rampInterval: ${loadConfig.rampInterval},`,
    `    holdDuration: ${loadConfig.holdDuration},`,
  ];
  if (loadConfig.totalVus > 0) lc.push(`    totalVus: ${loadConfig.totalVus},`);

  return `// ─────────────────────────────────────────────────────────────────────────────
// ${GENERATED_MARK} (modul Scenario).
// Boleh diedit manual, tapi simpan ulang dari dashboard akan menimpa file ini.
// ─────────────────────────────────────────────────────────────────────────────
import { MODE, createOptions, dispatchVu, setBpList${usesPercent ? ', distributeVus' : ''} } from '../../framework/index.js';

${imports.join('\n')}

const bpList = [
${rows.join('\n')}
];

const loadConfig = {
${lc.join('\n')}
};

setBpList(bpList);${usesPercent ? `
// Ubah percent -> users absolut. Total dari -Vus (jika di-set) atau totalVus di atas.
distributeVus(bpList, parseInt(__ENV.VUS) || loadConfig.totalVus);` : ''}
export const options = createOptions(bpList, MODE, loadConfig);
export default function () { dispatchVu(bpList, MODE); }
`;
}

// Baca balik file scenario → struktur yang bisa diedit di UI.
//   generated : isi file = hasil generator (menimpanya tidak menghilangkan apa pun);
//               file hasil generate yang kemudian diedit manual → false
//   unparsed  : jumlah entri bpList yang tidak bisa dibaca (akan hilang bila ditimpa)
export function parseScenarioSource(content) {
  const src = content.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"])\/\/.*$/gm, '$1');

  // nama lokal → { fn, importPath }, termasuk `import { A as B }`
  const imports = {};
  for (const m of src.matchAll(/import\s*\{([^}]+)\}\s*from\s*['"]([^'"]+)['"]/g)) {
    m[1].split(',').forEach((raw) => {
      const [fn, local] = raw.trim().split(/\s+as\s+/);
      if (fn) imports[(local || fn).trim()] = { fn: fn.trim(), importPath: m[2] };
    });
  }

  const listMatch = src.match(/\bbpList\s*=\s*\[([\s\S]*?)\]\s*(?:;|\n)/);
  const bps = [];
  let unparsed = 0;
  for (const [obj] of (listMatch?.[1] || '').matchAll(/\{[^{}]*\}/g)) {
    // Urutan field bebas; nilai harus literal.
    const str = (k) => obj.match(new RegExp(`\\b${k}\\s*:\\s*['"\`]([^'"\`]*)['"\`]`))?.[1];
    const val = (k) => { const m = obj.match(new RegExp(`\\b${k}\\s*:\\s*(\\d+(?:\\.\\d+)?)\\s*[,}]`)); return m ? Number(m[1]) : null; };
    const local = obj.match(/\bfn\s*:\s*(\w+)\s*[,}]/)?.[1];
    const users = val('users'), percent = val('percent');
    const badThink = /\bthinkTime\s*:/.test(obj) && val('thinkTime') === null;
    if (!str('name') || !local || (users === null && percent === null) || badThink) { unparsed++; continue; }
    bps.push({
      name: str('name'), users, percent,
      fn: imports[local]?.fn || local, importPath: imports[local]?.importPath || null,
      thinkTime: val('thinkTime') ?? 0,
    });
  }

  const lcMatch = src.match(/\bloadConfig\s*=\s*\{([\s\S]*?)\}/);
  const lcVal = (k) => { const m = lcMatch[1].match(new RegExp(`\\b${k}\\s*:\\s*(\\d+(?:\\.\\d+)?)`)); return m ? Number(m[1]) : null; };
  const loadConfig = lcMatch
    ? { rampStep: lcVal('rampStep'), rampInterval: lcVal('rampInterval'), holdDuration: lcVal('holdDuration'), totalVus: lcVal('totalVus') }
    : null;

  return { bps, loadConfig, unparsed, generated: unparsed === 0 && isGenerated(content, bps, loadConfig) };
}

function isGenerated(content, bps, loadConfig) {
  if (!content.includes(GENERATED_MARK) || !loadConfig || bps.some((b) => !b.importPath)) return false;
  const mode = bps.some((b) => b.percent !== null) ? 'percent' : 'users';
  const squash = (s) => s.replace(/\s+/g, ' ').trim();
  const now = content.replace(`${GENERATED_MARK} (Run Test -> Setting Scenario)`, `${GENERATED_MARK} (modul Scenario)`); // nama menu lama
  return squash(now) === squash(generateScenarioSource(normalizeScenario({ mode, bps, loadConfig })));
}
