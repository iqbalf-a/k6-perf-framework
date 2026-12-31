import React from 'react';
import { getJson } from '../lib/api.js';
import { PANEL, PANEL_H2 } from '../lib/ui.js';
import { Notice, PageHeader } from '../components/common.jsx';

/* Daftar channel & BP; klik BP untuk membukanya di Script Generator. */
export function ScriptsPage({ onOpen }) {
  const [channels, setChannels] = React.useState(null);
  const [error, setError] = React.useState('');
  React.useEffect(() => { getJson('/api/scripts').then((d) => setChannels(d.channels)).catch((e) => setError(e.message)); }, []);
  return (
    <>
      <PageHeader title="Scripts" description="Channel dan Business Process di workspace/scripts. Klik untuk membuka di Script Generator." />
      {error && <Notice>{error}</Notice>}
      {!error && !channels?.length && <p className="text-[12.5px] text-muted">{channels ? 'Belum ada channel di workspace/scripts.' : 'Memuat…'}</p>}
      <div className="grid gap-3">
        {channels?.map((ch) => (
          <section className={PANEL} key={ch.channel}>
            <h2 className={PANEL_H2}>{ch.channel} <span className="font-normal text-faint">{ch.bps.length} BP</span></h2>
            {ch.bps.length === 0
              ? <p className="m-0 text-[12.5px] text-muted">Belum ada BP.</p>
              : <ul className="list-none m-0 p-0 flex flex-wrap gap-1.5">{ch.bps.map((bp) => (
                <li key={bp}>
                  {ch.channel === '_template'
                    ? <span className="block font-mono text-[12px] text-muted bg-border-soft py-1 px-2.5 rounded-md">{bp}</span>
                    : <button type="button" onClick={() => onOpen({ channel: ch.channel, bp })} className="font-mono text-[12px] text-accent bg-accent-soft border-0 py-1 px-2.5 rounded-md cursor-pointer hover:underline">{bp}</button>}
                </li>
              ))}</ul>}
          </section>
        ))}
      </div>
    </>
  );
}
