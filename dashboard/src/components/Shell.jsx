import React from 'react';
import { useElapsed } from '../lib/clock.js';
import { fmtClock } from '../lib/format.js';
import { isBusy } from '../lib/k6Stream.js';
import { modulesFor } from '../lib/nav.js';
import { mayStop, run, stopAny, system } from '../lib/runs.js';
import { useMe } from '../lib/session.js';
import { useStore } from '../lib/store.js';
import { cx } from '../lib/ui.js';
import { Account } from './Account.jsx';
import { Icon } from './Icon.jsx';
import { Link } from './common.jsx';

const BAR = 'flex items-center h-9 border-0 rounded bg-transparent text-bar-text hover:bg-bar-hover';

/* Test yang sedang berjalan milik siapa pun, terlihat dari modul mana pun. */
function RunCapsule({ go, me }) {
  const { status, info, progress } = useStore(run);
  const { jobs: { inspect: test }, queue } = useStore(system);
  const waiting = queue.filter((j) => !j.error);
  const busy = isBusy({ status }), testing = Boolean(test?.running);
  const elapsed = useElapsed(info, busy);
  if (!busy && !testing && waiting.length > 0) {
    return <Link to={`run/${waiting[0].scenario}`} go={go} className={cx(BAR, 'gap-[9px] px-2.5 no-underline')}><span className="w-2 h-2 rounded-full border-2 border-live box-border" /><span className="max-w-[180px] truncate">{waiting[0].scenario}</span>mulai sebentar lagi</Link>;
  }
  if (!busy && !testing) {
    return <span className="flex items-center gap-[9px] h-9 px-2.5 text-bar-dim"><span className="w-2 h-2 rounded-full border-2 border-bar-dim box-border" />Tidak ada test berjalan</span>;
  }
  const total = busy && info?.plan?.minutes ? info.plan.minutes * 60 : null;
  const share = !busy ? null : total ? Math.min(100, (elapsed / total) * 100) : progress;
  const stopping = busy ? status === 'stopping' : test.stopping;
  const by = busy ? info?.by : test.by, owner = by && by.id !== me.id ? by.name : '';
  return (
    <div role="group" aria-label="Test yang berjalan" title={owner && `Dijalankan ${owner}`} className="flex items-center h-9 border border-bar-line rounded overflow-hidden">
      <Link to={busy ? `run/${info?.scenario || ''}` : `script/${test.name}`} go={go} className="relative flex items-center gap-[9px] h-full px-3 text-bar-text no-underline hover:bg-bar-hover -outline-offset-2">
        <span className="w-2 h-2 rounded-full bg-live" />
        <span className="max-w-[180px] truncate">{busy ? info?.scenario || 'Memulai…' : `Uji ${test.name.split('/')[1]}`}</span>
        {owner && <span className="max-w-[84px] truncate text-bar-dim">{owner}</span>}
        {busy && info && <span className="tabular-nums text-bar-dim">{fmtClock(elapsed)}{total ? ` / ${fmtClock(total)}` : ''}</span>}
        {waiting.length > 0 && <span className="text-[12.5px] text-bar-dim tabular-nums" title={`${waiting.length} test menunggu di antrean`}>+{waiting.length}</span>}
        {share !== null && <span className="absolute left-0 bottom-0 h-[3px] bg-live" style={{ width: `${share}%` }} />}
      </Link>
      {(busy ? Boolean(info) : true) && mayStop(by) && <button type="button" onClick={busy ? run.stop : stopAny} disabled={stopping} className="flex items-center gap-1.5 h-full px-3 border-0 bg-stop text-white font-semibold hover:brightness-110 disabled:opacity-70 -outline-offset-2">
        <Icon name="stop" size={13} />{stopping ? 'Menghentikan…' : 'Stop'}
      </button>}
    </div>
  );
}

function StatusBar({ route, me, onKeys }) {
  const { k6, path, online } = useStore(system);
  const { status, info, points, progress } = useStore(run);
  const p = points.at(-1);
  const busy = isBusy({ status });
  const together = /^s\w+\/./.test(route) ? online.filter((u) => u.id !== me.id && u.at.includes(route)).map((u) => u.name) : [];   // script & scenario
  return (
    <footer className="flex items-center gap-5 px-3 bg-surface text-[12.5px] text-muted whitespace-nowrap tabular-nums min-w-0">
      <span className="truncate">{path}</span>{together.length > 0 && <span className="text-warn">Juga dibuka {together.join(', ')}</span>}<span className="flex-1" />
      {busy && info ? (
        <>
          <span className="text-good">{info.mode}{progress != null && ` ${progress}%`}</span>
          {p && <><span>{p.vus ?? '-'} VU</span><span>{p.tps.toFixed(1)} TPS</span><span>{p.rps.toFixed(1)} RPS</span><span className={cx(p.errors > 0 && 'text-warn')}>{p.errors.toLocaleString('en-US')} error</span></>}
        </>
      ) : k6 === false ? <span className="text-bad">k6 tidak ditemukan di folder bin</span> : k6 ? <span>k6 siap</span> : null}
      <button type="button" onClick={onKeys} title="Daftar shortcut (?)" className="border-0 bg-transparent p-0 text-muted hover:text-head">Shortcut</button>
    </footer>
  );
}

/* Kerangka aplikasi: modul di atas, isi di tengah, keterangan di bawah. */
export function Shell({ route, go, lastRoute, theme, toggleTheme, onSearch, onKeys, children }) {
  const current = route.split('/')[0], me = useMe();
  return (
    <div className="grid grid-rows-[52px_minmax(0,1fr)_27px] h-screen min-w-[1024px] bg-border">
      <header className="flex items-stretch gap-2 pr-3 bg-bar text-bar-text border-b border-bar-edge">
        <strong className="flex items-center gap-2.5 w-[228px] pl-3 shrink-0 text-[15px] font-semibold">
          <span className="grid place-items-center w-7 h-7 rounded-[5px] bg-[#6cb2ff] text-[#0d1b2a] text-[13px]">k6</span>Performance Studio
        </strong>
        <nav aria-label="Modul" className="flex">
          {modulesFor(me.role).map((m) => {
            const on = m.id === current;
            return (
              <Link key={m.id} to={on ? m.id : lastRoute(m.id)} go={go} aria-current={on ? 'page' : undefined}
                className={cx('flex items-center gap-[9px] px-5 text-[15px] no-underline -outline-offset-2', on ? 'bg-bar-on-bg text-bar-on font-semibold' : 'text-bar-dim font-medium hover:bg-bar-hover')}>
                <Icon name={m.icon} size={17} />{m.label}
              </Link>
            );
          })}
        </nav>
        <span className="flex-1" />
        <div className="flex items-center gap-2">
          <RunCapsule go={go} me={me} />
          <button type="button" onClick={onSearch} title="Cari (Ctrl+K)" className={cx(BAR, 'gap-2 px-3 !border border-solid border-bar-line')}><Icon name="search" />Cari<span className="text-[12.5px] text-bar-dim">Ctrl K</span></button>
          <Link to="docs/getting-started" go={go} aria-label="Panduan" title="Panduan" aria-current={current === 'docs' ? 'page' : undefined}
            className={cx(BAR, 'justify-center w-9', current === 'docs' && '!bg-bar-on-bg !text-bar-on')}><Icon name="book" size={17} /></Link>
          <button type="button" onClick={toggleTheme} aria-label={`Ganti ke mode ${theme === 'dark' ? 'terang' : 'gelap'}`} title={`Ganti ke mode ${theme === 'dark' ? 'terang' : 'gelap'}`} className={cx(BAR, 'justify-center w-9')}>
            <Icon name={theme === 'dark' ? 'light' : 'dark'} size={17} />
          </button>
          <Account go={go} bar={BAR} />
        </div>
      </header>
      <div className="min-h-0 min-w-0">{children}</div>
      <div className="grid pt-px min-w-0"><StatusBar route={route} me={me} onKeys={onKeys} /></div>
    </div>
  );
}
