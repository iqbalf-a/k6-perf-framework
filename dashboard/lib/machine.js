/* State of the computer running the dashboard and k6. */
import fs from 'fs';
import os from 'os';

const busy = () => os.cpus().reduce((a, { times: t }) => { const all = t.user + t.nice + t.sys + t.idle + t.irq; return [a[0] + all - t.idle, a[1] + all]; }, [0, 0]);
let before = busy();

/* CPU usage since the last call (0–100), or null when the calls are too close together. */
function cpuPercent() {
  const now = busy(), total = now[1] - before[1];
  if (total < 100) return null;
  const share = ((now[0] - before[0]) / total) * 100;
  before = now;
  return Math.round(share);
}

/* Address of this computer on the network, or null. */
export const lanAddress = () => Object.values(os.networkInterfaces()).flat().find((a) => a.family === 'IPv4' && !a.internal && !a.address.startsWith('169.254.'))?.address || null;

function sizeOf(dir) {
  try { return fs.readdirSync(dir, { withFileTypes: true }).filter((f) => f.isFile()).reduce((n, f) => n + fs.statSync(`${dir}/${f.name}`).size, 0); }
  catch { return 0; }
}

/* → figures in bytes, seconds, and percent. disk is null when this Node does not support it. */
export function machineStatus({ root, resultsDir }) {
  let disk = null;
  try { const s = fs.statfsSync(root); disk = { total: s.blocks * s.bsize, free: s.bavail * s.bsize }; } catch { /* Node < 18.15 */ }
  return {
    host: os.hostname(), cores: os.cpus().length, cpu: cpuPercent(),
    memory: { total: os.totalmem(), free: os.freemem() }, app: process.memoryUsage().rss,
    disk, results: sizeOf(resultsDir), uptime: Math.round(process.uptime()), node: process.version,
  };
}
