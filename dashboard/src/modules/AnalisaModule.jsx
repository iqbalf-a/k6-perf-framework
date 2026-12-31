import React from 'react';
import { uploadCsv } from '../lib/api.js';
import { fmtDay } from '../lib/format.js';
import { openPath } from '../lib/results.js';
import { isViewer, useMe } from '../lib/session.js';
import { BTN, BTN_OUTLINE, cx, INPUT } from '../lib/ui.js';
import { useResults, useTabs } from '../lib/useTabs.js';
import { Icon } from '../components/Icon.jsx';
import { ResultItems, resultId } from '../components/Lists.jsx';
import { Empty, Main, Modal, Notice, SideFilter, SideGroup, Workspace } from '../components/common.jsx';
import { ResultView } from './ResultView.jsx';

const cleanId = (name) => name.split(/[\\/]/).pop().replace(/\.csv$/i, '');

/* Semua CSV hasil test: buka satu, dan bandingkan dengan yang lain. */
export function AnalisaModule({ active, path, go }) {
  const viewer = isViewer(useMe());
  const { list, error, reload } = useResults(active);
  const [filter, setFilter] = React.useState('');
  const [opening, setOpening] = React.useState(false);
  const [marks, setMarks] = React.useState({});     // id tab → nama hasil acuannya
  const find = (id) => list?.find((r) => resultId(r) === id);
  const { tabs, current, open, bar } = useTabs({ module: 'analisa', path: path.join('/'), active, go, fallback: list?.[0] && resultId(list[0]),
    labelOf: (t) => { const r = !t.data && find(t.path); return r ? fmtDay(r.mtime) : t.path; } });
  const items = bar((t) => ({ icon: 'chart', title: t.path, live: find(t.path)?.running }));

  const q = filter.trim().toLowerCase();
  const shown = (list || []).filter((r) => `${r.name} ${fmtDay(r.mtime)}`.toLowerCase().includes(q));
  const mark = current && marks[current.id];
  return (
    <Workspace label="Daftar hasil test" side={(
      <>
        <SideGroup title="Hasil test" add="Buka CSV lain" onAdd={() => setOpening(true)} />
        {list?.length > 6 && <SideFilter label="Cari hasil test" value={filter} onChange={setFilter} />}
        <div className="flex-1 min-h-0 overflow-auto scroll-thin pb-3">
          {error && <Notice className="mx-2">{error}</Notice>}
          {list?.length === 0 && <p className="m-0 px-3 text-muted">Belum ada CSV di folder results.</p>}
          {q && list?.length > 0 && shown.length === 0 && <p className="m-0 px-3 text-muted">Tidak ditemukan.</p>}
          <ResultItems list={shown} current={current?.path} go={go} sub={(r) => (mark && r.name === mark ? `Acuan, ${r.scenario || r.name}` : null)} />
        </div>
      </>
    )}>
      {tabs.map((t) => {
        const item = t.data ? null : find(t.path);
        return (
          <div key={t.id} hidden={t !== current} className="h-full">
            {t.data || item
              ? <ResultView tabs={items} active={active && t === current} item={item} data={t.data} name={t.path} list={list || []} onReference={(name) => setMarks((m) => ({ ...m, [t.id]: name }))} onLoaded={reload} />
              : <Main tabs={items}>{list && <Empty title="Hasil ini tidak ada di folder results" actions={<button type="button" className={BTN_OUTLINE} onClick={() => setOpening(true)}>Buka CSV lain</button>}>{t.path}.csv mungkin sudah dipindah atau dihapus.</Empty>}</Main>}
          </div>
        );
      })}
      {!current && list && (
        <Empty title="Belum ada hasil test" actions={(
          <>{!viewer && <button type="button" className={BTN} onClick={() => go('run')}><Icon name="play" size={14} />Jalankan test</button>}<button type="button" className={BTN_OUTLINE} onClick={() => setOpening(true)}><Icon name="file" />Buka CSV lain</button></>
        )}>Jalankan test dengan “Simpan hasil ke CSV” aktif, atau lewat terminal: <code className="font-mono text-head">k6perf run -Scenario nama -Mode loadtest -Csv</code></Empty>
      )}
      {opening && <OpenCsv viewer={viewer} onClose={() => setOpening(false)} onData={(name, data) => { setOpening(false); open({ path: name, data }); }} />}
    </Workspace>
  );
}

function OpenCsv({ viewer, onClose, onData }) {
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState('');
  const [drag, setDrag] = React.useState(false);
  const [file, setFile] = React.useState('');
  const load = async (name, request) => {
    setLoading(true); setError('');
    try { onData(cleanId(name) || 'hasil', await request()); }
    catch (e) { setError(e.message); setLoading(false); }
  };
  return (
    <Modal label="Buka CSV lain" onClose={onClose} className="w-[560px]">
      <div className="grid gap-4 p-5">
        <h2 className="m-0 text-[16px] font-semibold text-head">Buka CSV lain</h2>
        <div className={cx('relative grid place-content-center gap-1 h-[120px] border border-dashed rounded text-center focus-within:border-accent', drag ? 'border-accent bg-accent-soft' : 'border-border bg-surface-2 hover:border-accent')}>
          <input type="file" accept=".csv" aria-label="Upload CSV k6" disabled={loading} onDragEnter={() => setDrag(true)} onDragLeave={() => setDrag(false)} onDrop={() => setDrag(false)}
            onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) load(f.name, () => uploadCsv(f)); }} className="absolute inset-0 w-full h-full opacity-0 cursor-pointer disabled:cursor-wait" />
          <strong className="font-semibold text-head">{loading ? 'Membaca CSV…' : 'Pilih atau seret file CSV k6'}</strong>
          <span className="text-muted">dari komputer ini</span>
        </div>
        {!viewer && <form className="grid gap-1.5" onSubmit={(e) => { e.preventDefault(); if (file.trim()) load(file.trim(), () => openPath(file.trim())); }}>
          <span className="text-muted">File besar lebih cepat dibuka lewat letaknya di komputer yang menjalankan dashboard:</span>
          <span className="flex gap-2">
            <input className={cx(INPUT, 'font-mono text-[13px]')} aria-label="Path file CSV di komputer yang menjalankan dashboard" value={file} placeholder="D:\path\ke\hasil.csv" onChange={(e) => setFile(e.target.value)} />
            <button type="submit" className={cx(BTN, '!h-[34px]')} disabled={loading || !file.trim()}>Buka</button>
          </span>
        </form>}
        {error && <Notice>{error}</Notice>}
        <div className="flex justify-end"><button type="button" className={BTN_OUTLINE} onClick={onClose}>Batal</button></div>
      </div>
    </Modal>
  );
}
