// ─────────────────────────────────────────────────────────────────────────────
// Saringan log k6 untuk layar live. Satu API yang gagal di loadtest menghasilkan
// ribuan baris per detik; mengirim semuanya membuat browser macet tanpa menambah
// informasi. Yang dilakukan:
//   - baris progres k6 ("running (…)") → angka progres, tidak dicetak
//   - error/warning yang sama           → dicetak REPEAT kali, sisanya dihitung
//   - selebihnya                        → dibatasi jumlah karakter per detik
// ─────────────────────────────────────────────────────────────────────────────
const REPEAT     = 10;
const MAX_GROUPS = 100;
const BURST      = 300_000;   // karakter: cukup untuk debug testhit secara utuh
const PER_SECOND = 20_000;

const LOG_LINE = /^time="([^"]*)" level=(\w+) msg="((?:[^"\\]|\\.)*)"/;
const LEVEL    = { error: 'ERROR', warning: 'WARN ', info: 'INFO ' };
const ESC      = { n: '\n', r: '', t: '\t' };
const STOPPED  = 'test run stopped from REST API'; // tombol Stop, bukan error
const RUNNING  = /^running \(.*\), \d+\/\d+ VUs/;
const PROGRESS = /^\S+\s.*\[\s*(\d+)%\s*\]/;
// Threshold yang selalu lolos (trxThresholds di framework) hanya alat hitung per
// transaksi, bukan aturan milik user: tidak perlu tampil di ringkasan.
const HELPER = /^ {4}trx_(?:duration|count|count_fail)\{transaction:.*\}$/;
const HELPER_RESULT = /^ {4}\S+ '(?:p\(95\)|count)>=0' /;

// Inti pesan tanpa bagian yang selalu berbeda, supaya error yang sama terkumpul.
const groupKey = (msg) => msg.replace(/\n[\s\S]*/, '').replace(/ \| VU \d+ iter \d+/, '')
  .replace(/\/(?:\d{5,}|[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})(?=[/ ]|$)/gi, '/{id}').slice(0, 240);

export function createLogFilter(now = Date.now) {
  const groups = new Map(); // key → { level, message, count }
  let quota = BURST, last = now(), skipped = 0, blank = false, progress = null;
  let held = null;   // judul yang baru dicetak bila isinya ternyata bukan milik threshold di atas

  // Ringkasan akhir k6 tanpa blok threshold bantu. → baris yang ditampilkan
  function summaryLine(line) {
    if (/^\s*█ THRESHOLDS\s*$/.test(line)) { held = [line]; return null; }
    if (held && !line.trim()) return null;
    if (held && HELPER.test(line)) { held = [held[0], line]; return null; }
    if (held && HELPER_RESULT.test(line) && held.length > 1) { held.pop(); return null; }
    if (!held) return line;
    const isTotal = /^\s*█/.test(line);
    const out = [...(isTotal && held.length === 1 ? [] : held), ...(isTotal ? [''] : []), line].join('\n');
    held = isTotal ? null : [];
    return out;
  }

  function countSame(level, key) {
    let g = groups.get(key);
    if (!g) {
      if (groups.size >= MAX_GROUPS) return { hidden: false, note: '' };
      groups.set(key, g = { level, message: key, count: 0 });
    }
    g.count++;
    return {
      hidden: g.count > REPEAT,
      note: g.count === REPEAT ? '\n… pesan yang sama berikutnya hanya dihitung, lihat "Error terbanyak"' : '',
    };
  }

  // Baris (tanpa \n) → teks yang ditampilkan, atau null bila disembunyikan.
  function push(line, isStderr) {
    if (!isStderr) { // banner, progres, dan ringkasan akhir: selalu sedikit, jangan dibatasi
      if (RUNNING.test(line)) return null;
      const p = PROGRESS.exec(line);
      if (p) { progress = Number(p[1]); return null; }
      const text = summaryLine(line);
      if (text === null) return null;
      const wasBlank = blank;
      blank = !text.trim();
      return blank && wasBlank ? null : text;
    }

    let text = line, suffix = '';
    const m = LOG_LINE.exec(line);
    if (m) { // time="…T10:20:30Z" level=error msg="a\nb" → 10:20:30 ERROR a⏎b
      if (m[3] === STOPPED) return null;
      const msg = m[3].replace(/\\(.)/g, (_, c) => ESC[c] ?? c);
      text = `${m[1].slice(11, 19)} ${LEVEL[m[2]] || m[2]} ${msg}`;
      if (m[2] === 'error' || m[2] === 'warning') {
        const { hidden, note } = countSame(m[2], groupKey(msg));
        if (hidden) return null;
        suffix = note;
      }
    }

    const t = now();
    quota = Math.min(BURST, quota + ((t - last) / 1000) * PER_SECOND);
    last = t;
    if (text.length > quota) { skipped++; return null; }
    quota -= text.length;
    return text + suffix;
  }

  return {
    push,
    get progress() { return progress; },
    // Jumlah baris yang dilewati sejak pemanggilan terakhir.
    takeSkipped() { const n = skipped; skipped = 0; return n; },
    top: (n = 8) => [...groups.values()].sort((a, b) => b.count - a.count).slice(0, n),
  };
}
