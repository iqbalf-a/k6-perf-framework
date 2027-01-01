import React from 'react';
import { sendDelete } from '../lib/api.js';
import { fmtTime } from '../lib/format.js';
import { isBusy } from '../lib/k6Stream.js';
import { waitTimes } from '../lib/queue.js';
import { mayStop, run, syncRuns, system } from '../lib/runs.js';
import { useMe } from '../lib/session.js';
import { useStore } from '../lib/store.js';
import { BTN_ICON, cx } from '../lib/ui.js';
import { Icon } from './Icon.jsx';
import { Link, Notice, SideGroup } from './common.jsx';

/* Tests waiting for their turn, whoever owns them. */
export function Queue({ go }) {
  const { queue, nextIn, jobs } = useStore(system);
  const me = useMe();
  const { status, info } = useStore(run);
  const [error, setError] = React.useState('');
  if (!queue.length) return null;

  const busy = isBusy({ status }) || jobs.inspect?.running;
  const total = info?.plan?.minutes;
  const left = !busy ? (nextIn ?? 0) / 60_000 : isBusy({ status }) && total ? Math.max(0, total - (Date.now() - info.clock - info.startedAt) / 60_000) + 10 / 60 : null;
  const wait = waitTimes(queue, left);
  const when = (job, i) => {
    if (job.error) return job.error;
    if (i === 0 && !busy) return 'Starting soon';
    return wait[job.id] === null ? 'Waiting for its turn' : `Around ${fmtTime(Date.now() + wait[job.id] * 60_000).slice(0, 5)}`;
  };
  const cancel = (id) => { setError(''); sendDelete(`/api/run/queue/${id}`).catch((e) => setError(e.message)).then(syncRuns); };
  const first = queue.findIndex((j) => !j.error);
  return (
    <section aria-label="Queue" className="shrink-0 border-b border-border">
      <SideGroup title={`Queue (${queue.length})`} />
      {error && <Notice className="mx-2 mb-1">{error}</Notice>}
      <ol className="m-0 p-0 list-none max-h-[150px] overflow-auto scroll-thin">
        {queue.map((job, i) => {
          const owner = job.by && (job.by.id === me.id ? 'you' : job.by.name), text = when(job, i - first);
          return (
            <li key={job.id} className="flex items-center pr-2 hover:bg-surface-2">
              <Link to={`run/${job.scenario}`} go={go} title={`${job.scenario}, ${job.mode}${owner ? `, ${owner}` : ''}. ${text}`} className="flex items-center gap-2 flex-1 min-w-0 min-h-[46px] pl-3 pr-1 no-underline text-text -outline-offset-2">
                <span className={cx('flex', job.error ? 'text-bad' : 'text-muted')}><Icon name={job.error ? 'warn' : 'clock'} /></span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate">{job.scenario}<span className="text-muted">, {job.mode}</span></span>
                  <span className={cx('block truncate text-[12.5px]', job.error ? 'text-bad' : 'text-muted')}>{text}{!job.error && owner && `, ${owner}`}</span>
                </span>
              </Link>
              {mayStop(job.by) && <button type="button" className={BTN_ICON} aria-label={`Remove ${job.scenario} from the queue`} title="Cancel" onClick={() => cancel(job.id)}><Icon name="x" size={13} /></button>}
            </li>
          );
        })}
      </ol>
    </section>
  );
}
