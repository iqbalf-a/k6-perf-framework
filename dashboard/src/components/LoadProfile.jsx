import React from 'react';
import { rampSteps } from '../../../framework/core/loadModel.js'; // rumus yang sama dengan engine
import { BTN_OUTLINE, cx, EYEBROW, PANEL_H2R } from '../lib/ui.js';
import { Modal } from './common.jsx';

const MAX_STEPS = 1000; // lebih dari ini tangga tampak seperti garis lurus
const fmtMin = (n) => String(+n.toFixed(2));

/* Tangga ramp-up → { marks: [{t, vus}], pts, rampMin, totalMin }. */
function buildProfile({ rampStep, rampInterval, holdDuration, total }) {
  const stepCount = rampStep > 0 ? Math.ceil(total / rampStep) : 1;
  const rampMin = (stepCount - 1) * rampInterval;
  const totalMin = rampMin + holdDuration;
  const marks = stepCount > MAX_STEPS
    ? [{ t: 0, vus: Math.min(rampStep, total) }, { t: rampMin, vus: total }]
    : rampSteps(rampStep, rampInterval, total);
  const pts = [[0, 0]];
  marks.forEach((m, i) => {
    if (i > 0 && stepCount <= MAX_STEPS) pts.push([m.t, marks[i - 1].vus]);
    pts.push([m.t, m.vus]);
  });
  pts.push([totalMin, total]);
  return { marks, pts, rampMin, totalMin };
}

function Sparkline({ profile, total, height }) {
  const { marks, pts, totalMin } = profile;
  // Skala 0–100 di kedua sumbu; titik hover (HTML) memakai persen yang sama
  // supaya tidak ikut terdistorsi preserveAspectRatio="none".
  const PAD = 5;
  const sx = (m) => (m / totalMin) * 100;
  const sy = (u) => 100 - PAD - (u / total) * (100 - PAD * 2);
  const line = pts.map(([m, u]) => `${sx(m).toFixed(2)},${sy(u).toFixed(2)}`).join(' ');
  const every = Math.max(1, Math.ceil(marks.length / 40));
  const shown = marks.filter((m, i) => i % every === 0 || i === marks.length - 1);

  const yTicks = total > 1 ? [0, Math.round(total / 2), total] : [0, total];
  const step = [0.1, 0.2, 0.5, 1, 2, 5, 10, 15, 20, 30, 60, 120, 240, 480].find((s) => totalMin / s <= 5) || Math.ceil(totalMin / 5);
  const xTicks = [];
  for (let i = 0; i * step < totalMin - step * 0.35; i++) xTicks.push(i * step);
  xTicks.push(totalMin);

  return (
    <div className="flex gap-2 text-[10.5px] text-muted font-mono tabular-nums">
      <div className="relative w-8 shrink-0" style={{ height }}>
        {yTicks.map((u) => <span key={u} className="absolute right-0 -translate-y-1/2" style={{ top: `${sy(u)}%` }}>{u}</span>)}
      </div>
      <div className="flex-1 min-w-0 mr-3">
        <div className="relative" style={{ height }}>
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 w-full h-full block" role="img"
            aria-label={`Profil beban: naik sampai ${total} VU, total ${fmtMin(totalMin)} menit`}>
            {yTicks.map((u) => <line key={u} x1="0" x2="100" y1={sy(u)} y2={sy(u)} stroke="var(--chart-grid)" vectorEffect="non-scaling-stroke" />)}
            <polygon points={`0,${sy(0)} ${line} 100,${sy(0)}`} fill="var(--accent-soft)" />
            <polyline points={line} fill="none" stroke="var(--accent)" strokeWidth="2" vectorEffect="non-scaling-stroke" />
          </svg>
          {shown.map((m) => (
            <span key={m.t} title={`Menit ${fmtMin(m.t)}: ${m.vus} VU`}
              className="absolute grid place-items-center w-5 h-5 -translate-x-1/2 -translate-y-1/2 cursor-help"
              style={{ left: `${sx(m.t)}%`, top: `${sy(m.vus)}%` }}>
              <span className="w-2 h-2 rounded-full bg-accent ring-2 ring-surface-2" />
            </span>
          ))}
        </div>
        <div className="relative h-4 mt-1">
          {xTicks.map((m, i) => (
            <span key={m} className={cx('absolute whitespace-nowrap', i === xTicks.length - 1 ? '-translate-x-full' : i > 0 && '-translate-x-1/2')}
              style={{ left: `${sx(m)}%` }}>{fmtMin(m)}{i === xTicks.length - 1 && ' min'}</span>
          ))}
        </div>
      </div>
    </div>
  );
}

/* Blok profil beban (durasi + tangga ramp), dipakai saat melihat & mengedit. */
export function LoadProfile({ rampStep, rampInterval, holdDuration, total }) {
  const [expanded, setExpanded] = React.useState(false);
  const profile = React.useMemo(
    () => (total > 0 ? buildProfile({ rampStep, rampInterval, holdDuration, total }) : null),
    [rampStep, rampInterval, holdDuration, total]
  );
  if (!profile || !(profile.totalMin > 0)) return null;

  const duration = (
    <span className="text-[11.5px] text-muted">
      Estimasi durasi <strong className="text-text">±{fmtMin(profile.totalMin)} menit</strong>
      {profile.rampMin > 0 ? ` (ramp ${fmtMin(profile.rampMin)} + hold ${fmtMin(holdDuration)})` : ' (semua VU mulai bersamaan)'}
    </span>
  );
  return (
    <div className="border border-border rounded-lg bg-surface-2 py-3 px-3.5">
      <div className="flex items-start gap-3 mb-3">
        <div className="mr-auto grid gap-0.5"><span className={EYEBROW}>Load Profile (loadtest)</span>{duration}</div>
        <button type="button" onClick={() => setExpanded(true)} className={BTN_OUTLINE}>Perbesar</button>
      </div>
      <Sparkline profile={profile} total={total} height={150} />
      {expanded && (
        <Modal label="Load Profile" onClose={() => setExpanded(false)} className="w-[min(94vw,1100px)] p-5">
          <div className="flex items-center gap-3 flex-wrap mb-4">
            <h3 className={cx(PANEL_H2R, 'mr-auto')}>Load Profile (loadtest)</h3>
            {duration}
            <button type="button" onClick={() => setExpanded(false)} className={BTN_OUTLINE}>Tutup</button>
          </div>
          <Sparkline profile={profile} total={total} height={Math.round(window.innerHeight * 0.55)} />
        </Modal>
      )}
    </div>
  );
}
