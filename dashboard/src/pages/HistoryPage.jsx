import React from 'react';
import { getJson } from '../lib/api.js';
import { BTN, BTN_OUTLINE, CARD, EYEBROW, cx } from '../lib/ui.js';
import { Notice, PageHeader } from '../components/common.jsx';
import { openPath } from './ResultsPage.jsx';

/* Daftar CSV di results/: buka satu di Results, atau centang dua untuk dibandingkan. */
export function HistoryPage({ onResult, onCompare }) {
  const [results, setResults] = React.useState(null);
  const [busy, setBusy] = React.useState('');
  const [error, setError] = React.useState('');
  const [picked, setPicked] = React.useState([]);
  // Centang ketiga menggantikan yang paling lama dicentang.
  const toggle = (item) => setPicked((cur) => (cur.includes(item) ? cur.filter((x) => x !== item) : [...cur, item].slice(-2)));
  const compare = () => { const [old, fresh] = [...picked].sort((a, b) => a.mtime - b.mtime); onCompare(old.path, fresh.path); };

  React.useEffect(() => {
    getJson('/api/results').then((d) => setResults(d.results)).catch((e) => { setError(e.message); setResults([]); });
  }, []);

  const open = async (item) => {
    setBusy(item.name); setError('');
    try { onResult(await openPath(item.path)); }
    catch (e) { setError(`${item.name}: ${e.message}`); setBusy(''); }
  };

  const th = cx(EYEBROW, 'text-left py-3 px-5 border-b border-border whitespace-nowrap');
  return (
    <>
      <div className="flex items-start justify-between gap-4">
        <PageHeader title="Run History" description="Hasil CSV di folder results/. Klik Buka untuk menganalisanya, atau centang dua untuk membandingkan." />
        <button type="button" className={BTN} onClick={compare} disabled={picked.length !== 2}>Bandingkan ({picked.length}/2)</button>
      </div>
      {error && <Notice className="mb-4">{error}</Notice>}
      <section className={cx(CARD, 'overflow-x-auto')}>
        <table className="w-full border-collapse text-[12.5px]">
          <thead><tr><th className={cx(th, 'w-[1%] !pr-0')}><span className="sr-only">Pilih</span></th><th className={th}>File</th><th className={cx(th, 'text-right')}>Ukuran</th><th className={th}>Waktu</th><th className={th}><span className="sr-only">Aksi</span></th></tr></thead>
          <tbody>
            {!results?.length && <tr><td className="py-4 px-5 text-muted" colSpan="5">{results ? 'Belum ada hasil. Jalankan test dengan Export CSV aktif.' : 'Memuat…'}</td></tr>}
            {results?.map((it) => (
              <tr key={it.name} className="border-b border-border-soft last:border-b-0 hover:bg-border-soft transition-colors">
                <td className="py-3 pl-5"><input type="checkbox" className="m-0 accent-accent cursor-pointer" aria-label={`Pilih ${it.name}`} checked={picked.includes(it)} onChange={() => toggle(it)} /></td>
                <td className="py-3 px-5 text-text font-medium font-mono break-all">{it.name}</td>
                <td className="py-3 px-5 text-muted whitespace-nowrap text-right tabular-nums">{it.sizeMB} MB</td>
                <td className="py-3 px-5 text-muted whitespace-nowrap tabular-nums">{new Date(it.mtime).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' })}</td>
                <td className="py-3 px-5 text-right whitespace-nowrap">
                  <button type="button" className={BTN_OUTLINE} onClick={() => open(it)} disabled={!!busy} aria-label={`Buka ${it.name}`}>{busy === it.name ? 'Membuka…' : 'Buka'}</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </>
  );
}
