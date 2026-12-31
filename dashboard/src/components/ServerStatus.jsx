import React from 'react';
import { getJson } from '../lib/api.js';
import { fmtBytes, fmtSpan } from '../lib/format.js';
import { cx } from '../lib/ui.js';
import { Notice, Panel } from './common.jsx';

const GB = 1024 ** 3;

const Meter = ({ label, used, value, sub, high }) => (
  <div className="grid gap-1.5 px-3.5 py-2.5">
    <span className="flex justify-between gap-3"><span>{label}</span><span className={cx('tabular-nums', high ? 'font-semibold text-bad' : 'text-head')}>{value}</span></span>
    <span role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(used)} className="h-1.5 rounded-full bg-border-soft overflow-hidden"><span className={cx('block h-full rounded-full', high ? 'bg-bad' : 'bg-accent')} style={{ width: `${Math.max(1, used)}%` }} /></span>
    {sub && <span className="text-[12.5px] text-muted">{sub}</span>}
  </div>
);

/* Keadaan komputer dashboard, untuk admin. k6 berjalan di komputer yang sama: bila CPU atau
   memorinya habis, angka response time ikut naik. */
export function ServerStatus({ active }) {
  const [s, setS] = React.useState(null);
  const [error, setError] = React.useState('');
  React.useEffect(() => {
    if (!active) return undefined;
    const load = () => { if (!document.hidden) getJson('/api/server').then((d) => { setS((old) => ({ ...d, cpu: d.cpu ?? old?.cpu ?? null })); setError(''); }).catch((e) => setError(e.message)); };
    load();
    const first = setTimeout(load, 1200), timer = setInterval(load, 5000);   // CPU dihitung dari jarak dua pembacaan
    return () => { clearTimeout(first); clearInterval(timer); };
  }, [active]);
  if (!s) return <Panel title="Komputer dashboard">{error && <Notice className="m-2">{error}</Notice>}</Panel>;
  const mem = 100 - (s.memory.free / s.memory.total) * 100, full = s.disk && s.disk.free < 5 * GB;
  return (
    <Panel title="Komputer dashboard" actions={<span className="text-muted truncate">{s.host}</span>}>
      {error && <Notice className="m-2">{error}</Notice>}
      {(s.cpu >= 85 || mem >= 92) && <Notice tone="warn" className="m-2">Komputer ini hampir penuh. Bila test sedang berjalan, response time bisa tercatat lebih lambat dari sebenarnya.</Notice>}
      {full && <Notice tone="warn" className="m-2">Sisa disk di bawah 5 GB. CSV hasil test bisa terpotong.</Notice>}
      <Meter label="CPU" used={s.cpu ?? 0} value={s.cpu == null ? 'Mengukur…' : `${s.cpu}%`} sub={`${s.cores} core`} high={s.cpu >= 85} />
      <Meter label="Memori" used={mem} value={`${Math.round(mem)}%`} sub={`${fmtBytes(s.memory.free)} tersisa dari ${fmtBytes(s.memory.total)}. Dashboard memakai ${fmtBytes(s.app)}.`} high={mem >= 92} />
      {s.disk && <Meter label="Disk" used={100 - (s.disk.free / s.disk.total) * 100} value={`${fmtBytes(s.disk.free)} tersisa`} sub={`Folder results berisi ${fmtBytes(s.results)}.`} high={full} />}
      <p className="m-0 px-3.5 py-2.5 border-t border-border-soft text-muted">Dashboard menyala {fmtSpan(s.uptime)}, Node.js {s.node.slice(1)}.</p>
    </Panel>
  );
}
