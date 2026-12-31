import React from 'react';
import { getJson } from '../lib/api.js';
import { BTN, BTN_DANGER, BTN_OUTLINE, CARD, CHECKBOX, INPUT, LABEL, PANEL, SELECT, cx } from '../lib/ui.js';
import { addPoint } from '../../lib/liveStats.js';
import { RUN_STATUS, useK6Stream } from '../lib/useK6Stream.js';
import { Notice, PageHeader } from '../components/common.jsx';
import { LiveStats } from '../components/LiveStats.jsx';
import { LogView, useLogBuffer } from '../components/LogView.jsx';
import { ScenarioSettings } from '../components/ScenarioSettings.jsx';
import { SearchableSelect } from '../components/SearchableSelect.jsx';
import { openPath } from './ResultsPage.jsx';

const FLAGS = [
  ['csv', 'Export CSV'],
  ['debug', 'Debug (http-debug)', 'Log lengkap request/response. Hanya untuk testhit.'],
  ['webdash', 'k6 web dashboard', 'Dashboard live bawaan k6 di port 5665'],
  ['prometheus', 'Prometheus (Grafana)', 'Kirim metric via remote write (alamat di framework/observability/prometheus.env)'],
];

const MODE_HINT = {
  testhit: 'Cek cepat: 1 VU menjalankan semua BP berurutan.',
  loadtest: 'Beban sesuai alokasi VU dan load profile di scenario.',
  stress: 'Sama seperti loadtest. Naikkan VU di scenario untuk beban di atas normal.',
  spike: 'Semua VU mulai sekaligus selama 1 menit. Tiap VU menjalankan semua BP berurutan.',
};
const NO_LIVE = { points: [], progress: null, top: [], startedAt: 0 };

/* Jalankan scenario & pantau live. `active` = halaman sedang tampil. */
export function RunnerPage({ active, wanted, onBusy, onResult }) {
  const [scenarios, setScenarios] = React.useState(null); // [{ name, bps, loadConfig, … }]
  const [error, setError] = React.useState('');
  const [form, setForm] = React.useState({ scenario: '', mode: 'testhit', iterations: 1, vus: 50, tags: '', csv: true, debug: false, webdash: false, prometheus: false });
  const [log, append, clear] = useLogBuffer();
  const [live, setLive] = React.useState(NO_LIVE);
  const [run, setRun] = React.useState(null);            // { testid, webdash, csvPath } run yang ditampilkan
  const [runError, setRunError] = React.useState('');
  const [opening, setOpening] = React.useState(false);
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));

  const load = React.useCallback((select) => getJson('/api/scenarios/detail')
    .then(({ scenarios: list }) => {
      setScenarios(list); setError('');
      setForm((f) => {
        const pick = [select, f.scenario].find((n) => list.some((s) => s.name === n)) || list[0]?.name || '';
        return { ...f, scenario: pick };
      });
    })
    .catch((e) => setError(e.message)), []);

  // Muat ulang tiap halaman dibuka: file scenario bisa berubah dari luar dashboard.
  React.useEffect(() => { if (active) load(); }, [active, load]);
  React.useEffect(() => { if (wanted) load(wanted.name); }, [wanted, load]);

  const reset = () => { clear(); setLive(NO_LIVE); setRun(null); setRunError(''); };
  const stream = useK6Stream('run', {
    active,
    onStart: ({ cmd, testid, startedAt, scenario, mode, webdash }) => {
      reset();
      setRun({ testid, webdash });
      setLive({ ...NO_LIVE, startedAt });
      setForm((f) => ({ ...f, scenario, mode })); // tab lain / setelah refresh: samakan pilihannya
      append(`$ ${cmd}\n\n`);
    },
    onLog: append,
    onHistory: (points) => setLive((l) => ({ ...l, points })),
    onStats: ({ point, progress, top }) => setLive((l) => ({ ...l, progress, top, points: point ? addPoint(l.points, point) : l.points })),
    onDone: (d, status) => {
      append(status === 'stopped' ? '\n[dihentikan] test berhenti atas permintaan\n' : `\n[selesai] exit code ${d.code}\n`);
      setRun((r) => ({ ...r, csvPath: d.csvPath }));
    },
    onError: setRunError,
  });
  const { status, busy } = stream;
  React.useEffect(() => { onBusy(busy); }, [busy, onBusy]);

  const begin = () => {
    reset();
    const { iterations, vus, ...rest } = form;
    stream.start('/api/run', { ...rest, ...(form.mode === 'testhit' && { iterations }), ...(form.mode === 'spike' && { vus }) });
  };
  const openResult = async () => {
    setOpening(true); setRunError('');
    try { onResult(await openPath(run.csvPath)); }
    catch (e) { setRunError(e.message); }
    finally { setOpening(false); }
  };

  const detail = scenarios?.find((s) => s.name === form.scenario);
  const st = RUN_STATUS[status];

  const settings = detail && <ScenarioSettings detail={detail} onSaved={load} />;

  return (
    <>
      <PageHeader eyebrow="Runner" title="Run Test" description="Pilih scenario, atur mode, jalankan k6, dan lihat log real-time." />
      {error && <Notice className="mb-4">Gagal memuat scenario: {error}</Notice>}
      {scenarios?.length === 0 && <Notice tone="warn" className="mb-4">Belum ada scenario di workspace/scenarios. Salin scenario_template.js, atau susun lewat Scenario Generator.</Notice>}

      <section className={cx(PANEL, 'grid gap-4 mb-4')}>
        <div className="grid grid-cols-[repeat(auto-fit,minmax(180px,1fr))] gap-3">
          <label className={LABEL}>Scenario
            <SearchableSelect value={form.scenario} options={(scenarios || []).map((s) => s.name)} onChange={(v) => set('scenario', v)} disabled={busy} placeholder="Pilih scenario…" />
          </label>
          <label className={LABEL}>Mode
            <select className={SELECT} value={form.mode} onChange={(e) => set('mode', e.target.value)} disabled={busy}>
              <option value="testhit">testhit</option>
              <option value="loadtest">loadtest</option>
              <option value="stress">stress</option>
              <option value="spike">spike</option>
            </select>
          </label>
          {form.mode === 'testhit' && (
            <label className={LABEL}>Iterations
              <input className={INPUT} type="number" min="1" value={form.iterations} onChange={(e) => set('iterations', e.target.value)} disabled={busy} />
            </label>
          )}
          {form.mode === 'spike' && (
            <label className={LABEL}>VUs
              <input className={INPUT} type="number" min="1" value={form.vus} onChange={(e) => set('vus', e.target.value)} disabled={busy} />
            </label>
          )}
          <label className={LABEL}>Tags
            <input className={INPUT} value={form.tags} placeholder="env=staging,build=123" onChange={(e) => set('tags', e.target.value)} disabled={busy} />
          </label>
        </div>

        <p className="m-0 text-muted text-[12px]">{MODE_HINT[form.mode]}</p>

        <div className="flex flex-wrap gap-x-5 gap-y-2">
          {FLAGS.map(([key, label, hint]) => (
            <label key={key} className={CHECKBOX} title={hint}>
              <input type="checkbox" className="m-0 accent-accent" checked={form[key]} onChange={(e) => set(key, e.target.checked)} disabled={busy} /> {label}
            </label>
          ))}
        </div>
        {form.debug && form.mode !== 'testhit' && <Notice tone="warn">Debug mencetak isi setiap request. Pada loadtest log menjadi sangat besar dan memengaruhi hasil.</Notice>}

        <div className="flex items-center gap-3 flex-wrap">
          {busy
            ? <button type="button" className={BTN_DANGER} onClick={stream.stop} disabled={status === 'stopping'}>■ Stop</button>
            : <button type="button" className={BTN} onClick={begin} disabled={!detail}>▶ Run</button>}
          <span role="status" className={cx('text-[12px]', st.color)}>{st.label}</span>
          {busy && <span className="text-[12px] text-muted">Test tetap berjalan walau halaman ini ditutup.</span>}
          {busy && run?.webdash && (
            <a className="text-[12px] text-accent hover:underline" href={`http://${window.location.hostname}:5665`} target="_blank" rel="noreferrer">Buka k6 web dashboard ↗</a>
          )}
          {!busy && run?.csvPath && <button type="button" className={BTN_OUTLINE} onClick={openResult} disabled={opening}>{opening ? 'Membuka…' : 'Analisa hasil'}</button>}
        </div>
        {runError && <Notice>{runError}</Notice>}
      </section>

      <LiveStats {...live} busy={busy} />
      {/* Sebelum run: setting scenario dulu. Sesudahnya: log & hasil yang dicari. */}
      {!run && settings}

      <section className={cx(CARD, 'overflow-hidden')}>
        <LogView chunks={log} visible={active} placeholder="Log k6 tampil di sini saat test berjalan." className="max-h-[58vh] min-h-[200px]" />
      </section>
      {run && !busy && <div className="mt-4">{settings}</div>}
    </>
  );
}
