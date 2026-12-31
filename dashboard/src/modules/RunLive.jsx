import React from 'react';
import { change, MIN_DIFF_MS, MIN_SAMPLE } from '../lib/compare.js';
import { useElapsed } from '../lib/clock.js';
import { fmtClock, fmtDay, fmtMinutes, fmtMs, fmtN, fmtPct } from '../lib/format.js';
import { RUN_STATUS } from '../lib/k6Stream.js';
import { run, runLog, system } from '../lib/runs.js';
import { isViewer, useMe } from '../lib/session.js';
import { useStore } from '../lib/store.js';
import { BTN, BTN_OUTLINE, cx, seriesColor } from '../lib/ui.js';
import { ChartPanel } from '../components/Chart.jsx';
import { Icon } from '../components/Icon.jsx';
import { Kpis } from '../components/Kpis.jsx';
import { planAt, planPoints } from '../components/LoadChart.jsx';
import { LogView } from '../components/LogView.jsx';
import { CopyButton, Dock, Main, Messages, Notice, Panel } from '../components/common.jsx';

const BAD = 'rgb(var(--bad))';
const n1 = (v) => (v == null ? '-' : v.toLocaleString('en-US', { minimumFractionDigits: v < 100 ? 1 : 0, maximumFractionDigits: v < 100 ? 1 : 0 }));
const share = (a, b) => (b ? (a / b) * 100 : 0);
const clockTime = (ms) => new Date(ms).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
const NO_LINES = { times: [], rate: [], p95: [], errors: [] };

/* Test yang sedang (atau baru selesai) berjalan. Angkanya dari server tiap ±2 detik. */
export function RunLive({ tabs, active, go, busy, onAgain }) {
  const { status, info, points, progress, top, tx, error, csvPath } = useStore(run);
  const [dock, setDock] = React.useState('log');
  const me = useMe(), owner = info.by && ` oleh ${info.by.id === me.id ? 'kamu' : info.by.name}`;
  const p = points.at(-1);
  const live = useElapsed(info, busy);
  const elapsed = busy ? live : p?.t ?? 0;
  const csv = (csvPath || info.csvPath)?.split(/[\\/]/).pop();
  React.useEffect(() => { if (active) system.set({ path: `workspace/scenarios/${info.scenario}.js${csv ? ', CSV direkam' : ''}` }); }, [active, info, csv]);

  const lines = React.useMemo(() => {
    if (points.length < 2) return NO_LINES;
    const col = (k) => points.map((x) => x[k]);
    return {
      times: points.map((x) => info.startedAt + x.t * 1000),
      rate: [{ label: 'TPS', data: col('tps'), color: seriesColor(0) }, { label: 'RPS', data: col('rps'), color: seriesColor(1) }],
      p95: [{ label: 'p95', data: col('p95'), color: seriesColor(0) }],
      errors: [{ label: 'Gagal per detik', data: col('eps'), color: BAD }],
    };
  }, [points, info]);
  const chart = (title, series, props) => <ChartPanel title={title} times={lines.times} origin={info.startedAt} series={series} {...props} />;
  const peak = points.reduce((m, x) => (x.eps > m.eps ? x : m), { eps: 0 });
  const errorPct = p ? share(p.errors, p.reqs) : 0;

  return (
    <Main tabs={tabs} className="grid grid-rows-[auto_minmax(0,1fr)_auto] gap-px" actions={(
      <>
        <span className={cx('whitespace-nowrap', busy ? 'text-muted' : RUN_STATUS[status].color)}>{info.mode}, {busy ? `mulai ${new Date(info.startedAt).toLocaleTimeString('id-ID')}` : RUN_STATUS[status].label.toLowerCase()}{owner}</span>
        {busy && info.webdash && <a className={BTN_OUTLINE} href={`http://${window.location.hostname}:5665`} target="_blank" rel="noreferrer">k6 web dashboard</a>}
        {!busy && onAgain && <button type="button" className={BTN_OUTLINE} onClick={onAgain}><Icon name="undo" />Siapkan lagi</button>}
        {csv && p && <button type="button" className={busy ? BTN_OUTLINE : BTN} onClick={() => go(`analisa/${csv.replace(/\.csv$/i, '')}`)}><Icon name="chart" />{busy ? 'Analisa data sejauh ini' : 'Analisa hasil'}</button>}
      </>
    )}>
      <Messages>{error && <Notice>{error}</Notice>}</Messages>
      <div className="grid grid-rows-[104px_auto_minmax(190px,1fr)_auto] gap-px min-h-0 overflow-auto scroll-thin">
        <Schedule {...{ info, elapsed, busy, progress }} vus={p?.vus} />
        <Kpis items={[
          { label: busy ? 'VU aktif' : 'VU maksimum', value: fmtN(busy ? p?.vus : points.reduce((m, x) => Math.max(m, x.vus ?? 0), 0)), sub: `${fmtN(p?.iterations ?? 0)} iterasi` },
          { label: 'Transaksi per detik', value: n1(p && (busy ? p.tps : p.trx / Math.max(p.t, 1))), sub: `${fmtN(p?.trx ?? 0)} transaksi${p?.trxFail ? `, ${fmtN(p.trxFail)} gagal` : ''}` },
          { label: 'Request per detik', value: n1(p && (busy ? p.rps : p.reqs / Math.max(p.t, 1))), sub: `${fmtN(p?.reqs ?? 0)} request` },
          { label: 'Response time p95', value: fmtMs(p?.p95), sub: `rata-rata ${fmtMs(p?.avg)}` },
          { label: 'Request gagal', value: p ? fmtPct(errorPct) : '-', sub: `${fmtN(p?.errors ?? 0)} request`, tone: errorPct >= 1 ? 'bad' : errorPct > 0 ? 'warn' : null },
        ]} />
        <div className="grid grid-cols-3 gap-px min-h-0">
          {points.length > 1 ? (
            <>
              {chart('Throughput per detik', lines.rate, { digits: 1 })}
              {chart('Response time p95', lines.p95, { digits: 0, unit: ' ms', note: 'sejak awal test' })}
              {chart('Request gagal per detik', lines.errors, { digits: 1, note: peak.eps > 0 && `puncak di ${fmtClock(peak.t)}` })}
            </>
          ) : <div className="col-span-3 grid place-content-center bg-surface text-muted">{busy ? 'Menunggu angka pertama dari k6…' : 'Test selesai sebelum ada angka untuk digambar. Lihat log di bawah.'}</div>}
        </div>
        <div className="grid grid-cols-[minmax(0,1fr)_minmax(270px,27%)] gap-px min-h-[70px]">
          <Transactions tx={tx} previous={info.previous} />
          <Panel title="Error terbanyak" bodyClass="overflow-auto scroll-thin max-h-[230px]" actions={p?.errors > 0 && <span className="text-muted">{fmtN(p.errors)} request</span>}>
            {top.length === 0 && <p className="m-0 p-3.5 text-muted">Belum ada error.</p>}
            <ul className="m-0 p-0 list-none">{top.map((g) => <ErrorRow key={g.message} {...g} />)}</ul>
          </Panel>
        </div>
      </div>
      <Dock label="Log" height={150} value={dock} onChange={setDock} tabs={[['log', 'Log'], ['errors', 'Hanya error'], ['cmd', 'Perintah k6']]} actions={dock === 'cmd' && <CopyButton text={info.cmd} />}>
        {dock === 'cmd'
          ? <pre tabIndex={0} className="m-0 h-full py-2.5 px-3.5 font-mono text-[12.5px] leading-[1.6] text-head whitespace-pre-wrap break-all overflow-auto scroll-thin">{info.cmd}</pre>
          : <LogView log={runLog} onlyErrors={dock === 'errors'} placeholder={info.debug && isViewer(me) ? 'Log debug bisa berisi password dan token, jadi tidak ditampilkan untuk Pemantau.' : 'Log k6 tampil di sini.'} className="h-full" />}
      </Dock>
    </Main>
  );
}

/* Posisi test terhadap rencana bebannya. */
function Schedule({ info, elapsed, busy, progress, vus }) {
  const { plan } = info, { minutes } = plan;
  const total = minutes ? minutes * 60 : null;
  const at = total ? Math.min(1, elapsed / total) : (progress ?? 0) / 100;
  const left = total ? total - elapsed : null;
  const note = !busy ? total ? `rencana ${fmtClock(total)}` : 'lama test' : left === null ? `${plan.iterations || 1} iterasi` : left > 0 ? `sisa ${fmtClock(left)}, selesai ${clockTime(Date.now() + left * 1000)}` : 'menyelesaikan iterasi terakhir';
  const x = (m) => (m / minutes) * 100, y = (v) => 100 - (v / plan.vus) * 100;
  const shape = total && plan.vus ? `${planPoints(plan).map(([m, v]) => `${x(m).toFixed(2)},${y(v).toFixed(2)}`).join(' ')} 100,100 0,100` : '0,0 100,0 100,100 0,100';
  const planned = planAt(plan, elapsed / 60);
  const off = busy && total && vus != null && Math.abs(vus - planned) > Math.max(1, planned * 0.1);
  const clip = React.useId();
  const labelLeft = at < 0.24;
  return (
    <section aria-label="Jadwal test" className="grid grid-cols-[176px_minmax(0,1fr)] bg-surface">
      <div className="self-center px-4">
        <div className="text-[36px] leading-none font-semibold tracking-[-.02em] text-head tabular-nums">{fmtClock(elapsed)}</div>
        <div className="mt-1.5 text-muted whitespace-nowrap tabular-nums">{note}</div>
      </div>
      <div className="grid grid-rows-[minmax(0,1fr)_18px] gap-1 pt-4 pb-2 pr-[18px]">
        <div className="relative">
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true" className="absolute inset-0 w-full h-full">
            <clipPath id={clip}><rect x="0" y="0" width={at * 100} height="100" /></clipPath>
            <polygon points={shape} fill="var(--plan)" /><polygon points={shape} fill="var(--done)" clipPath={`url(#${clip})`} />
          </svg>
          {busy && <span className="absolute -top-2 bottom-0 w-0.5 -ml-px bg-head" style={{ left: `${at * 100}%` }} />}
          {vus != null && busy && (
            <span className={cx('absolute top-1.5 font-semibold text-head whitespace-nowrap', labelLeft ? 'ml-2.5' : '-translate-x-full -ml-2.5')} style={{ left: `${at * 100}%` }}>{vus} VU{total && (off ? `, rencana ${planned}` : ', sesuai rencana')}</span>
          )}
        </div>
        <div className="relative text-[12.5px] text-muted tabular-nums">
          {total && plan.rampMinutes > 0 && x(plan.rampMinutes) > 14 && <span className={cx('absolute left-0', busy && at < 0.2 && 'invisible')}>Naik sampai {plan.vus} VU</span>}
          {total && plan.rampMinutes > 0 && <span className={cx('absolute whitespace-nowrap', busy && Math.abs(at * 100 - x(plan.rampMinutes)) < 14 && 'invisible')} style={{ left: `${x(plan.rampMinutes)}%` }}>Tahan {fmtMinutes(minutes - plan.rampMinutes)}</span>}
          {busy && <span className="absolute -translate-x-1/2 font-semibold text-head" style={{ left: `${Math.min(97, Math.max(3, at * 100))}%` }}>Sekarang</span>}
          {total && at < 0.92 && <span className="absolute right-0">{fmtClock(total)}</span>}
        </div>
      </div>
    </section>
  );
}

function versus(row, before) {
  if (!before || before.p95 == null || row.p95 == null || Math.min(row.n, before.n) < MIN_SAMPLE) return ['-', 'text-muted', `Dinilai bila keduanya punya minimal ${MIN_SAMPLE} sampel`];
  const pct = change(before.p95, row.p95);
  if (pct === null || Math.abs(pct) < 10 || Math.abs(row.p95 - before.p95) < MIN_DIFF_MS) return ['setara', 'text-muted'];
  return pct > 0 ? [`${pct.toFixed(0)}% lebih lambat`, 'text-bad font-semibold'] : [`${Math.abs(pct).toFixed(0)}% lebih cepat`, 'text-good font-semibold'];
}

function Transactions({ tx, previous }) {
  const max = Math.max(1, ...tx.map((t) => t.p95 || 0));
  return (
    <div className="bg-surface overflow-auto scroll-thin max-h-[268px]">
      <table className="grid-table" aria-label="Transaksi">
        <thead><tr><th className="l">Transaksi</th><th className="l w-[24%]">p95</th><th>Rata-rata</th><th>Jumlah</th>{previous && <th title={`p95 dibanding ${previous.name}`}>Dibanding {fmtDay(previous.at)}</th>}<th>Gagal</th></tr></thead>
        <tbody>
          {tx.length === 0 && <tr><td colSpan="6" className="l text-muted">Belum ada transaksi yang selesai.</td></tr>}
          {tx.map((t) => {
            const failed = share(t.fail, t.n), [text, tone, why] = previous ? versus(t, previous.tx[t.name]) : [];
            return (
              <tr key={t.name ?? ''}>
                <th scope="row" className="max-w-[300px] truncate" title={t.name ?? undefined}>{t.name ?? <span className="text-muted font-normal">Transaksi lain</span>}</th>
                <td className="l">{t.p95 != null && <span className="flex items-center gap-2.5"><span className="h-2 rounded-[1px] bg-done shrink-0" style={{ width: `${Math.max(1, (t.p95 / max) * 55)}%` }} />{fmtMs(t.p95)}</span>}</td>
                <td>{fmtMs(t.avg)}</td><td>{fmtN(t.n)}</td>
                {previous && <td className={tone} title={why}>{text}</td>}
                <td className={failed >= 1 ? 'text-bad font-semibold' : failed > 0 ? 'text-warn font-semibold' : 'text-muted'}>{t.n ? fmtPct(failed) : '-'}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

// "[API ERROR] nama | POST https://… → status 503 | transaksi X" → dua baris yang mudah dibaca.
const API_ERROR = /^\[API ERROR\] .*? \| (\S+) (\S+) → (.+?) \| transaksi (.*)$/;
function ErrorRow({ level, message, count }) {
  const m = API_ERROR.exec(message);
  return (
    <li className="flex gap-3.5 py-2 px-3.5 border-b border-border-soft">
      <strong className={cx('min-w-[34px] text-[16px] leading-tight font-semibold tabular-nums', level === 'error' ? 'text-bad' : 'text-warn')}>{fmtN(count)}</strong>
      {m ? (
        <span className="min-w-0" title={message}><span className="block font-medium text-head break-all">{m[1]} {m[2].replace(/^https?:\/\/[^/]+/, '') || '/'}</span><span className="block text-[12.5px] text-muted break-words">{m[3]} di {m[4]}</span></span>
      ) : <span className="min-w-0 font-mono text-[12.5px] text-head break-words">{message}</span>}
    </li>
  );
}
