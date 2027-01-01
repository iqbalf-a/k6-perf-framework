// ─────────────────────────────────────────────────────────────────────────────
// k6 log filter for the live view. One failing API in a loadtest produces thousands
// of lines per second; sending them all freezes the browser without adding any
// information. What it does:
//   - k6 progress lines ("running (…)") → progress figures, not printed
//   - identical errors/warnings         → printed REPEAT times, the rest counted
//   - everything else                   → limited in characters per second
// ─────────────────────────────────────────────────────────────────────────────
const REPEAT     = 10;
const MAX_GROUPS = 100;
const BURST      = 300_000;   // characters: enough for a complete testhit debug log
const PER_SECOND = 20_000;

const LOG_LINE = /^time="([^"]*)" level=(\w+) msg="((?:[^"\\]|\\.)*)"/;
const LEVEL    = { error: 'ERROR', warning: 'WARN ', info: 'INFO ' };
const ESC      = { n: '\n', r: '', t: '\t' };
const STOPPED  = 'test run stopped from REST API'; // the Stop button, not an error
const RUNNING  = /^running \(.*\), \d+\/\d+ VUs/;
const PROGRESS = /^\S+\s.*\[\s*(\d+)%\s*\]/;
// Thresholds that always pass (trxThresholds in the framework) only make k6 count per
// transaction. They are not the user's rules, so they stay out of the summary.
const RESULT = /^ {4}[✓✗] /;
// BPs with their own schedule are one k6 scenario per group of VUs: list only the first ones.
const GROUP = /^\s+\* \S+: \d+ looping VUs /, MAX_LISTED = 12;
const HELPER_RESULT = /^ {4}\S+ '(?:p\(95\)|count)>=0' /;

// The core of a message without the parts that always differ, so identical errors group together.
const groupKey = (msg) => msg.replace(/\n[\s\S]*/, '').replace(/ \| VU \d+ iter \d+/, '')
  .replace(/\/(?:\d{5,}|[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})(?=[/ ]|$)/gi, '/{id}').slice(0, 240);

export function createLogFilter(now = Date.now) {
  const groups = new Map(); // key → { level, message, count }
  let quota = BURST, last = now(), skipped = 0, blank = false, progress = null;
  let held = null;   // threshold block: { title, metric }, printed once a line that is not a helper needs them
  let listed = 0;

  // k6's end summary without the helper threshold block. → line to display
  function summaryLine(line) {
    if (GROUP.test(line) && ++listed > MAX_LISTED) return null;
    if (/^\s*█ THRESHOLDS\s*$/.test(line)) { held = { title: line, metric: null, printed: false }; return null; }
    if (!held) return line;
    if (!line.trim() || HELPER_RESULT.test(line)) return null;
    if (/^ {4}\S/.test(line) && !RESULT.test(line)) { held.metric = line; return null; }
    const isTotal = /^\s*█/.test(line);
    const out = isTotal ? [...(held.printed ? [''] : []), line] : [...(held.printed ? [] : [held.title, '']), ...(held.metric ? [held.metric] : []), line];
    held = isTotal ? null : { ...held, metric: null, printed: true };
    return out.join('\n');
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
      note: g.count === REPEAT ? '\n… further identical messages are only counted, see "Top errors"' : '',
    };
  }

  // A line (without \n) → text to display, or null when hidden.
  function push(line, isStderr) {
    if (!isStderr) { // banner, progress, and end summary: always short, never limited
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
    // Number of lines skipped since the last call.
    takeSkipped() { const n = skipped; skipped = 0; return n; },
    top: (n = 8) => [...groups.values()].sort((a, b) => b.count - a.count).slice(0, n),
  };
}
