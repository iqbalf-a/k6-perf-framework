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

/* State of the dashboard computer, for admins. k6 runs on the same computer: when its CPU or
   memory is exhausted, response times go up as well. */
export function ServerStatus({ active }) {
  const [s, setS] = React.useState(null);
  const [error, setError] = React.useState('');
  React.useEffect(() => {
    if (!active) return undefined;
    const load = () => { if (!document.hidden) getJson('/api/server').then((d) => { setS((old) => ({ ...d, cpu: d.cpu ?? old?.cpu ?? null })); setError(''); }).catch((e) => setError(e.message)); };
    load();
    const first = setTimeout(load, 1200), timer = setInterval(load, 5000);   // CPU is computed from the interval between two readings
    return () => { clearTimeout(first); clearInterval(timer); };
  }, [active]);
  if (!s) return <Panel title="Dashboard host">{error && <Notice className="m-2">{error}</Notice>}</Panel>;
  const mem = 100 - (s.memory.free / s.memory.total) * 100, full = s.disk && s.disk.free < 5 * GB;
  return (
    <Panel title="Dashboard host" actions={<span className="text-muted truncate">{s.host}</span>}>
      {error && <Notice className="m-2">{error}</Notice>}
      {(s.cpu >= 85 || mem >= 92) && <Notice tone="warn" className="m-2">This computer is almost at capacity. If a test is running, response times may be recorded as slower than they really are.</Notice>}
      {full && <Notice tone="warn" className="m-2">Less than 5 GB of disk space left. Test result CSVs may be truncated.</Notice>}
      <Meter label="CPU" used={s.cpu ?? 0} value={s.cpu == null ? 'Measuring…' : `${s.cpu}%`} sub={`${s.cores} cores`} high={s.cpu >= 85} />
      <Meter label="Memory" used={mem} value={`${Math.round(mem)}%`} sub={`${fmtBytes(s.memory.free)} free of ${fmtBytes(s.memory.total)}. The dashboard uses ${fmtBytes(s.app)}.`} high={mem >= 92} />
      {s.disk && <Meter label="Disk" used={100 - (s.disk.free / s.disk.total) * 100} value={`${fmtBytes(s.disk.free)} free`} sub={`The results folder holds ${fmtBytes(s.results)}.`} high={full} />}
      <p className="m-0 px-3.5 py-2.5 border-t border-border-soft text-muted">Dashboard uptime {fmtSpan(s.uptime)}, Node.js {s.node.slice(1)}.</p>
    </Panel>
  );
}
