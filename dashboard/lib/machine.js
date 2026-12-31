/* Keadaan komputer yang menjalankan dashboard dan k6. */
import fs from 'fs';
import os from 'os';

const busy = () => os.cpus().reduce((a, { times: t }) => { const all = t.user + t.nice + t.sys + t.idle + t.irq; return [a[0] + all - t.idle, a[1] + all]; }, [0, 0]);
let before = busy();

/* Pemakaian CPU sejak dipanggil terakhir (0–100), atau null bila jaraknya terlalu dekat. */
function cpuPercent() {
  const now = busy(), total = now[1] - before[1];
  if (total < 100) return null;
  const share = ((now[0] - before[0]) / total) * 100;
  before = now;
  return Math.round(share);
}

function sizeOf(dir) {
  try { return fs.readdirSync(dir, { withFileTypes: true }).filter((f) => f.isFile()).reduce((n, f) => n + fs.statSync(`${dir}/${f.name}`).size, 0); }
  catch { return 0; }
}

/* → angka dalam byte, detik, dan persen. disk null bila Node-nya belum mendukung. */
export function machineStatus({ root, resultsDir }) {
  let disk = null;
  try { const s = fs.statfsSync(root); disk = { total: s.blocks * s.bsize, free: s.bavail * s.bsize }; } catch { /* Node < 18.15 */ }
  return {
    host: os.hostname(), cores: os.cpus().length, cpu: cpuPercent(),
    memory: { total: os.totalmem(), free: os.freemem() }, app: process.memoryUsage().rss,
    disk, results: sizeOf(resultsDir), uptime: Math.round(process.uptime()), node: process.version,
  };
}
