import React from 'react';
import { fmtDuration, fmtN } from '../lib/format.js';
import { CARD, EYEBROW, cx, seriesColor } from '../lib/ui.js';
import { ChartPanel } from './Chart.jsx';

const BAD = 'rgb(var(--bad))';
const n1 = (v) => (v == null ? '-' : v.toLocaleString('en-US', { maximumFractionDigits: v < 100 ? 1 : 0 }));
const pct = (a, b) => (b ? `${((a / b) * 100).toFixed(1)}%` : '0%');

function Stat({ label, value, sub, bad }) {
  return (
    <div className="min-w-0 py-3 px-4">
      <dt className="text-muted text-[11.5px]">{label}</dt>
      <dd className={cx('m-0 mt-0.5 text-[20px] font-semibold tracking-tight tabular-nums', bad ? 'text-bad' : 'text-head')}>{value}</dd>
      <dd className="m-0 text-faint text-[11px] truncate">{sub}</dd>
    </div>
  );
}

/* Ringkasan run yang sedang berjalan. points dari server tiap ±2 detik. */
export function LiveStats({ points, progress, top, startedAt, busy }) {
  const charts = React.useMemo(() => {
    const col = (k) => points.map((p) => p[k]);
    return {
      times: points.map((p) => startedAt + p.t * 1000),
      rate: [
        { label: 'RPS', data: col('rps'), color: seriesColor(1) },
        { label: 'TPS', data: col('tps'), color: seriesColor(0) },
        { label: 'Error/s', data: col('eps'), color: BAD },
      ],
      vus: [{ label: 'VU', data: col('vus'), color: seriesColor(0), stepped: true }],
    };
  }, [points, startedAt]);

  const p = points.at(-1);
  if (!p) return null;
  return (
    <section aria-label="Statistik live" className="grid gap-4 mb-4">
      <div className={cx(CARD, 'overflow-hidden')}>
        <div className="h-1 bg-border-soft" role="progressbar" aria-label="Progres test" aria-valuemin="0" aria-valuemax="100" aria-valuenow={progress ?? 0}>
          <div className="h-full bg-accent-strong transition-[width] motion-reduce:transition-none" style={{ width: `${progress ?? 0}%` }} />
        </div>
        <dl className="m-0 grid grid-cols-[repeat(auto-fit,minmax(130px,1fr))]">
          <Stat label="VU aktif" value={fmtN(p.vus)} sub={`${fmtN(p.iterations)} iterasi`} />
          <Stat label="RPS" value={n1(p.rps)} sub={`${fmtN(p.reqs)} request`} />
          <Stat label="TPS" value={n1(p.tps)} sub={`${fmtN(p.trx)} transaksi`} />
          <Stat label="Request error" value={pct(p.errors, p.reqs)} sub={`${fmtN(p.errors)} request`} bad={p.errors > 0} />
          <Stat label="Transaksi gagal" value={pct(p.trxFail, p.trx)} sub={`${fmtN(p.trxFail)} transaksi`} bad={p.trxFail > 0} />
          <Stat label="p95 response" value={p.p95 == null ? '-' : `${n1(p.p95)} ms`} sub={`rata-rata ${n1(p.avg)} ms`} />
        </dl>
        <p className="m-0 py-2 px-4 border-t border-border-soft text-faint text-[11px]">
          {busy
            ? `Berjalan ${fmtDuration(p.t * 1000)}. RPS & TPS = beberapa detik terakhir, sisanya sejak awal test.`
            : `Pembacaan terakhir di ${fmtDuration(p.t * 1000)}. Angka akhir ada di ringkasan k6 pada log.`}
        </p>
      </div>
      {points.length > 2 && (
        <div className="grid grid-cols-2 gap-4 max-[1100px]:grid-cols-[minmax(0,1fr)]">
          <ChartPanel title="RPS · TPS · Error per detik" times={charts.times} origin={startedAt} series={charts.rate} height={170} />
          <ChartPanel title="VU aktif" times={charts.times} origin={startedAt} series={charts.vus} digits={0} height={170} />
        </div>
      )}
      {top.length > 0 && (
        <div className={cx(CARD, 'overflow-hidden')}>
          <h2 className={cx(EYEBROW, 'm-0 py-2.5 px-4 border-b border-border')}>Error terbanyak</h2>
          <ul className="m-0 p-0 list-none">
            {top.map((g) => (
              <li key={g.message} className="flex gap-3 py-2 px-4 border-b border-border-soft last:border-b-0 text-[12px]">
                <strong className={cx('tabular-nums text-right min-w-[60px] shrink-0', g.level === 'error' ? 'text-bad' : 'text-warn')}>{fmtN(g.count)}×</strong>
                <span className="font-mono text-[11.5px] text-text break-words min-w-0">{g.message}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
