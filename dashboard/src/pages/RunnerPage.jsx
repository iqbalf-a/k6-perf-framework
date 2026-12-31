import React from 'react';
import { getJson } from '../lib/api.js';
import { BTN, BTN_DANGER, BTN_OUTLINE, CARD, CHECKBOX, CODE_BLOCK, INPUT, LABEL, PANEL, SELECT, cx } from '../lib/ui.js';
import { RUN_STATUS, useK6Stream, useLogBuffer } from '../lib/useK6Stream.js';
import { Notice, PageHeader } from '../components/common.jsx';
import { ScenarioSettings } from '../components/ScenarioSettings.jsx';
import { SearchableSelect } from '../components/SearchableSelect.jsx';

const FLAGS = [
  ['csv', 'Export CSV'],
  ['debug', 'Debug (http-debug)', 'Log lengkap request/response. Hanya untuk testhit.'],
  ['webdash', 'k6 web dashboard', 'Dashboard live bawaan k6 di port 5665'],
  ['prometheus', 'Prometheus (Grafana)', 'Kirim metric via remote write (alamat di framework/observability/prometheus.env)'],
];

/* Jalankan scenario, log real-time via SSE. Tetap ter-mount saat pindah halaman
   supaya test tidak ikut berhenti; `active` = halaman sedang tampil. */
export function RunnerPage({ active, go, wanted, onBusy }) {
  const [scenarios, setScenarios] = React.useState(null); // [{ name, bps, loadConfig, … }]
  const [error, setError] = React.useState('');
  const [form, setForm] = React.useState({ scenario: '', mode: 'testhit', iterations: 1, tags: '', csv: true, debug: false, webdash: false, prometheus: false });
  const [log, append, clear] = useLogBuffer();
  const [lastRun, setLastRun] = React.useState(null); // { csv, webdash }
  const logRef = React.useRef(null);
  const follow = React.useRef(true); // ikut ke bawah, kecuali user sedang menggulir ke atas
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

  const stream = useK6Stream({
    onStart: ({ cmd }) => append(`$ ${cmd}\n\n`),
    onLog: append,
    onDone: (d, status) => {
      append(status === 'stopped' ? '\n[dihentikan] test berhenti atas permintaan\n' : `\n[selesai] exit code ${d.code}\n`);
      setLastRun({ csv: d.csv });
    },
    onError: (message) => append(`\n[error] ${message}\n`),
  });
  const { status, busy } = stream;
  React.useEffect(() => { onBusy(busy); }, [busy, onBusy]);

  React.useLayoutEffect(() => {
    const el = logRef.current;
    if (el && follow.current) el.scrollTop = el.scrollHeight;
  }, [log, active]);

  const run = () => {
    clear(); follow.current = true;
    setLastRun({ webdash: form.webdash });
    const { iterations, ...rest } = form;
    stream.start(`/api/run?${new URLSearchParams(form.mode === 'testhit' ? { ...rest, iterations } : rest)}`);
  };

  const detail = scenarios?.find((s) => s.name === form.scenario);
  const st = RUN_STATUS[status];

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
              <option value="stress" disabled>stress (segera hadir)</option>
              <option value="spike" disabled>spike (segera hadir)</option>
            </select>
          </label>
          {/* loadtest memakai alokasi & durasi dari scenario; testhit 1 VU */}
          {form.mode === 'testhit' && (
            <label className={LABEL}>Iterations
              <input className={INPUT} type="number" min="1" value={form.iterations} onChange={(e) => set('iterations', e.target.value)} disabled={busy} />
            </label>
          )}
          <label className={LABEL}>Tags
            <input className={INPUT} value={form.tags} placeholder="env=staging,build=123" onChange={(e) => set('tags', e.target.value)} disabled={busy} />
          </label>
        </div>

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
            : <button type="button" className={BTN} onClick={run} disabled={!detail}>▶ Run</button>}
          <span role="status" className={cx('text-[12px]', st.color)}>{st.label}</span>
          {busy && lastRun?.webdash && (
            <a className="text-[12px] text-accent hover:underline" href={`http://${window.location.hostname}:5665`} target="_blank" rel="noreferrer">Buka k6 web dashboard ↗</a>
          )}
          {!busy && lastRun?.csv && <button type="button" className={BTN_OUTLINE} onClick={() => go('results')}>Lihat {lastRun.csv} di Run History</button>}
        </div>
      </section>

      {detail && <ScenarioSettings detail={detail} onSaved={load} />}

      <section className={cx(CARD, 'overflow-hidden')}>
        <pre ref={logRef} tabIndex={0} aria-label="Log k6"
          onScroll={(e) => { const el = e.currentTarget; follow.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40; }}
          className={cx(CODE_BLOCK, 'py-3 px-4 whitespace-pre-wrap break-words max-h-[58vh] min-h-[200px]', !log && 'text-faint')}>{log || 'Log k6 tampil di sini saat test berjalan.'}</pre>
      </section>
    </>
  );
}
