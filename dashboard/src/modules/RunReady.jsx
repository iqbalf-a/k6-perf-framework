import React from 'react';
import { loadPlan } from '../../shared/scenario.js';
import { getJson } from '../lib/api.js';
import { coverage } from '../lib/dataRule.js';
import { fmtDay, fmtMinutes, fmtMs, fmtN, fmtPct } from '../lib/format.js';
import { run, system, useBlocker } from '../lib/runs.js';
import { useStore } from '../lib/store.js';
import { BTN, BTN_OUTLINE, cx, INPUT, LABEL } from '../lib/ui.js';
import { testLabel } from './ChannelEditor.jsx';
import { Icon } from '../components/Icon.jsx';
import { resultId } from '../components/Lists.jsx';
import { LoadChart, LoadSummary } from '../components/LoadChart.jsx';
import { CopyButton, Dock, Empty, Link, Main, Messages, Notice, Panel, UnitInput } from '../components/common.jsx';

const MODES = [
  ['testhit', 'Cek cepat. 1 VU menjalankan semua BP berurutan.'],
  ['loadtest', 'Beban sesuai pembagian VU dan bentuk beban di scenario.'],
  ['stress', 'Seperti loadtest. Naikkan VU di scenario di atas beban normal.'],
  ['spike', 'Semua VU mulai sekaligus selama 1 menit.'],
];
const FLAGS = [
  ['csv', 'Simpan hasil ke CSV', 'Diperlukan untuk Analisa dan perbandingan.'],
  ['prometheus', 'Kirim ke Prometheus', 'Untuk Grafana. Alamatnya di framework/observability/prometheus.env.'],
  ['debug', 'Debug request', 'Mencetak isi tiap request ke log. Hanya untuk testhit.'],
  ['webdash', 'k6 web dashboard', 'Tampilan bawaan k6 di port 5665.'],
];

/* Hasil /check + rencana beban → daftar cek. ok: true | false (akan gagal) | null (sebaiknya dilihat). */
function buildChecks({ check, detail, plan, mode }) {
  const testhit = mode === 'testhit', wraps = testhit || mode === 'spike';
  const { bps, k6 } = check;
  const script = (b) => (b?.channel ? `script/${b.channel}/${b.bp}` : null);
  const out = [];
  const broken = bps.filter((b) => b.problem);
  const trx = bps.reduce((n, b) => n + b.transactions.length, 0);
  out.push(broken.length
    ? { ok: false, title: 'Script bermasalah', text: broken.map((b) => `${b.name}: ${b.problem}`).join('. '), to: script(broken[0]) }
    : detail.unparsed || !bps.length ? { ok: null, title: 'Sebagian script tidak bisa dicek', text: 'Daftar BP ditulis dengan cara yang tidak terbaca di sini. Test tetap bisa dijalankan.' }
      : { ok: true, title: 'Script bisa dibaca', text: `${bps.length} BP, ${trx} transaksi`, to: script(bps[0]) });

  const tested = bps.filter((b) => b.channel).map((b) => ({ b, label: testLabel(`${b.channel}/${b.bp}`) }));
  const untested = tested.find((t) => t.label[1] === 'text-muted'), failed = tested.find((t) => t.label[1].includes('text-bad'));
  if (tested.length) {
    const t = failed || untested;
    out.push(t ? { ok: null, title: failed ? 'Uji script terakhir gagal' : 'Script belum diuji', text: failed ? `${t.b.name}: ${t.label[0]}` : `${t.b.name}. Uji dulu supaya kesalahan script ketahuan sebelum beban naik.`, to: script(t.b), link: 'Uji' }
      : { ok: true, title: 'Uji script berhasil', text: tested.length === 1 ? `${tested[0].b.name}, ${tested[0].label[0].split(', ')[1]}` : `${tested.length} BP` });
  }

  const withCsv = bps.flatMap((b, i) => b.csvs.map((csv) => ({ ...b, csv, vus: plan.bps[i]?.vus || 0 })));
  if (withCsv.length) {
    const seen = withCsv.map((b) => ({ ...b, fit: coverage(b.csv.rule, { rows: b.csv.rows, vus: b.vus, minutes: plan.minutes, iterations: plan.iterations, wraps }) }));
    const bad = seen.find((b) => !b.csv.found || b.csv.missing.length || b.fit.ok === false), tight = seen.find((b) => b.fit.ok === null);
    const to = (b) => `${script(b)}/${b.csv.file}`;
    out.push(bad ? {
      ok: false, title: 'Data CSV belum siap', to: to(bad),
      text: !bad.csv.found ? `${bad.csv.file} tidak ditemukan` : bad.csv.missing.length ? `${bad.csv.file} tidak punya kolom ${bad.csv.missing.join(', ')}` : `${bad.csv.file} ${bad.fit.text}`,
    } : tight ? { ok: null, title: 'Data CSV mungkin habis', text: `${tight.csv.file}: ${[tight.fit.text, tight.fit.note].filter(Boolean).join('. ')}`, to: to(tight) } : { ok: true, title: 'Data CSV cukup', text: seen.length === 1 ? [seen[0].fit.text, seen[0].fit.note].filter(Boolean).join('. ') : `${seen.length} file`, to: to(seen[0]) });
  }

  const channels = [...new Map(bps.filter((b) => b.address !== 'none').map((b) => [b.channel, b.address]))];
  if (channels.length) {
    const empty = channels.find(([, a]) => a === 'empty');
    out.push(empty ? { ok: false, title: 'Alamat tujuan masih kosong', text: `Isi BASE_URL channel ${empty[0]}`, to: `script/${empty[0]}` }
      : { ok: true, title: 'Alamat tujuan terisi', text: channels.map(([c]) => c).join(', '), to: `script/${channels[0][0]}` });
  }

  if (!wraps && bps.length) {
    const idle = plan.bps.filter((b) => !b.vus);
    out.push(!plan.vus ? { ok: false, title: 'Jumlah VU belum diisi', text: 'Isi pembagian atau total VU', to: `scenario/${detail.name}` }
      : idle.length ? { ok: null, title: 'Ada BP yang tidak kebagian VU', text: idle.map((b) => b.name).join(', '), to: `scenario/${detail.name}` }
        : { ok: true, title: 'Beban terisi', text: `${plan.vus} VU, ${fmtMinutes(plan.minutes)}`, to: `scenario/${detail.name}` });
  }
  out.push(k6 ? { ok: true, title: 'k6 ditemukan', text: 'di folder bin' } : { ok: false, title: 'k6 tidak ditemukan', text: 'Unduh k6 lalu letakkan k6.exe di folder bin' });
  return out;
}
const MARK = { true: ['check', 'text-good', 'Siap'], false: ['x', 'text-bad', 'Belum siap'], null: ['warn', 'text-warn', 'Perlu dilihat'] };

/* Sebelum mulai: pilih mode, lihat bebannya, dan cek yang akan membuat test gagal. */
export function RunReady({ tabs, active, go, name, detail, loaded, busy, results, options, setOptions, onStart, onQueue }) {
  const [check, setCheck] = React.useState(null);
  const error = useStore(run, (s) => (s.info ? '' : s.error));
  const starting = useStore(run, (s) => s.status !== 'idle' && !s.info) && busy;
  const rev = useStore(system, (s) => s.rev), blocker = useBlocker(), waiting = useStore(system, (s) => s.queue.filter((j) => !j.error).length);
  const [queued, setQueued] = React.useState(null);   // { tone, text }
  const toQueue = () => onQueue().then(() => setQueued({ tone: 'good', text: `${name} masuk antrean dan mulai sendiri saat gilirannya. Posisinya ada di Antrean, di kiri.` }), (e) => setQueued({ tone: 'bad', text: e.message }));
  React.useEffect(() => { setQueued(null); }, [name]);
  const set = (key, value) => setOptions((o) => ({ ...o, [key]: value }));
  const { mode } = options, testhit = mode === 'testhit', spike = mode === 'spike';

  React.useEffect(() => {
    if (!active) return undefined;
    system.set({ path: `workspace/scenarios/${name}.js` });
    let alive = true;
    const load = () => getJson(`/api/scenarios/${encodeURIComponent(name)}/check`).then((c) => alive && setCheck({ name, ...c })).catch(() => {});
    load();
    window.addEventListener('focus', load);
    return () => { alive = false; window.removeEventListener('focus', load); };
  }, [active, name, rev]);

  if (!detail) return <Main tabs={tabs}>{loaded ? <Empty title={`Scenario ${name} tidak ada`}>Mungkin sudah dihapus atau diganti namanya.</Empty> : null}</Main>;
  const plan = loadPlan(detail, mode, { vus: spike ? Number(options.vus) || 0 : 0, iterations: Number(options.iterations) || 1 });
  const checks = check?.name === name ? buildChecks({ check, detail, plan, mode }) : [];
  const good = checks.filter((c) => c.ok).length;
  const last = results.find((r) => r.scenario === name && r.summary && !r.running);
  const command = ['k6perf run', `-Scenario ${name}`, `-Mode ${mode}`, testhit && Number(options.iterations) > 1 && `-Iterations ${options.iterations}`, spike && `-Vus ${options.vus}`,
    options.debug && '-Debug', options.webdash && '-Dashboard', options.csv && '-Csv', options.prometheus && '-Prometheus'].filter(Boolean).join(' ');

  return (
    <Main tabs={tabs} className="grid grid-rows-[auto_minmax(0,1fr)_auto] gap-px" actions={(
      <>
        {blocker && !starting && <span className="max-w-[320px] truncate text-muted" title={blocker}>{blocker}</span>}
        <button type="button" className={BTN_OUTLINE} onClick={() => go(`scenario/${name}`)}><Icon name="load" />Ubah scenario</button>
        {!starting && (blocker || waiting > 0)
          ? <button type="button" className={BTN} onClick={toQueue} disabled={check?.k6 === false} title="Mulai sendiri setelah test yang lebih dulu selesai"><Icon name="clock" size={14} />Antrekan {mode}</button>
          : <button type="button" className={BTN} onClick={onStart} disabled={busy || check?.k6 === false}><Icon name="play" size={14} />{starting ? 'Memulai…' : `Jalankan ${mode}`}</button>}
      </>
    )}>
      <Messages>{error && <Notice>{error}</Notice>}{queued && <Notice tone={queued.tone} onClose={() => setQueued(null)}>{queued.text}</Notice>}</Messages>
      <div className="grid grid-cols-[minmax(0,1fr)_minmax(300px,30%)] gap-px min-h-0">
        <div className="grid grid-rows-[auto_minmax(190px,1fr)_auto] gap-px min-h-0 overflow-auto scroll-thin">
          <Panel title="Mode test">
            <div role="radiogroup" aria-label="Mode test" className="grid grid-cols-4 gap-px bg-border-soft">
              {MODES.map(([id, text]) => (
                <label key={id} className={cx('flex items-start gap-3 py-3 px-3.5 cursor-pointer has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:-outline-offset-2 has-[:focus-visible]:outline-accent', mode === id ? 'bg-accent-soft' : 'bg-surface hover:bg-surface-2')}>
                  <input type="radio" name={`mode-${name}`} className="m-0 mt-0.5 w-4 h-4 shrink-0 accent-accent" checked={mode === id} onChange={() => set('mode', id)} />
                  <span><span className="block mb-0.5 text-[15px] font-semibold text-head">{id}</span><span className={cx('block text-[12.5px]', mode === id ? 'text-text' : 'text-muted')}>{text}</span></span>
                </label>
              ))}
            </div>
          </Panel>
          {testhit ? (
            <Panel title="Yang akan dijalankan">
              <div className="grid content-start gap-4 p-3.5">
                <UnitInput label="Ulangi" unit="kali" min="1" step="1" className="w-[150px]" value={options.iterations} onChange={(e) => set('iterations', e.target.value)} />
                <ol aria-label="Urutan BP" className="m-0 p-0 list-none flex flex-wrap items-center gap-2">
                  {detail.bps.map((b, i) => <li key={i} className="flex items-center gap-2">{i > 0 && <span className="flex -rotate-90 text-muted"><Icon name="down" size={14} /></span>}<span className="py-1.5 px-2.5 rounded border border-border text-head">{b.name}</span></li>)}
                </ol>
                <p className="m-0 text-muted">1 VU menjalankan semua BP satu per satu, tanpa beban. Pembagian VU di scenario tidak dipakai.</p>
              </div>
            </Panel>
          ) : (
            <Panel title="Beban yang akan dijalankan" bodyClass="grid grid-rows-[auto_minmax(0,1fr)]" actions={plan.minutes > 0 && <LoadSummary plan={plan} />}>
              {spike ? <div className="flex items-end gap-3 pt-3 px-3.5"><UnitInput label="Jumlah VU" unit="VU" min="1" step="1" className="w-[150px]" value={options.vus} onChange={(e) => set('vus', e.target.value)} /><span className="pb-2 text-muted">Tiap VU menjalankan semua BP berurutan.</span></div> : <span />}
              {plan.minutes > 0 ? <LoadChart plan={plan} /> : <p className="m-0 p-3.5 text-muted">Jumlah VU di scenario ini belum terbaca, jadi bentuk bebannya tidak bisa digambar.</p>}
            </Panel>
          )}
          <Panel title="Pilihan">
            <div className="grid grid-cols-2 gap-x-6 gap-y-3 p-3.5">
              {FLAGS.map(([key, label, hint]) => (
                <label key={key} className="flex items-start gap-2.5 cursor-pointer">
                  <input type="checkbox" className="m-0 mt-px w-4 h-4 shrink-0 accent-accent" checked={options[key]} onChange={(e) => set(key, e.target.checked)} />
                  <span><span className="block font-medium text-head">{label}</span><span className="block text-[12.5px] text-muted">{hint}</span></span>
                </label>
              ))}
              <label className={cx(LABEL, 'col-span-2 !grid-cols-[auto_minmax(0,1fr)] !gap-3 items-center')}>Tag laporan<input className={cx(INPUT, '!h-[30px]')} value={options.tags} placeholder="env=staging,build=123" onChange={(e) => set('tags', e.target.value)} /></label>
              {options.debug && !testhit && <Notice tone="warn" className="col-span-2">Debug mencetak isi setiap request. Pada beban besar log menjadi sangat besar dan memengaruhi hasil.</Notice>}
            </div>
          </Panel>
        </div>
        <Panel title="Siap dijalankan" actions={checks.length > 0 && <span className={cx('font-semibold', good === checks.length ? 'text-good' : 'text-warn')}>{good} dari {checks.length}</span>}>
          <ul className="m-0 p-0 list-none">
            {checks.map((c) => {
              const [icon, color, label] = MARK[c.ok];
              return (
                <li key={c.title} className="flex items-center gap-[11px] py-[9px] px-3.5 border-b border-border-soft">
                  <span className={cx('flex', color)} title={label}><Icon name={icon} size={17} width={2.2} /></span>
                  <span className="flex-1 min-w-0"><span className="block font-medium text-head">{c.title}</span><span className="block text-[12.5px] text-muted break-words">{c.text}</span></span>
                  {c.to && <Link to={c.to} go={go} className="font-medium text-accent no-underline hover:underline">{c.link || (c.ok ? 'Buka' : 'Perbaiki')}</Link>}
                </li>
              );
            })}
          </ul>
          {last && (
            <div className="grid gap-1 p-3.5">
              <Link to={`analisa/${resultId(last)}`} go={go} className="font-semibold text-head no-underline hover:underline">Terakhir dijalankan {fmtDay(last.mtime)}{last.summary.by && ` oleh ${last.summary.by.name}`}</Link>
              <span className="text-muted">{last.mode}, p95 {fmtMs(last.summary.p95)}, {fmtPct(last.summary.errorPct)} request gagal</span>
            </div>
          )}
        </Panel>
      </div>
      <Dock label="Perintah" height={92} tabs={[['cmd', 'Perintah yang sama di terminal']]} value="cmd" onChange={() => {}} actions={<CopyButton text={command} />}>
        <pre tabIndex={0} className="m-0 py-3.5 px-3.5 font-mono text-[13px] text-head whitespace-pre-wrap">{command}{options.tags.trim() && <span className="text-muted font-sans">   (tag laporan hanya dikirim dari sini)</span>}</pre>
      </Dock>
    </Main>
  );
}
