import { getJson, postJson } from './api.js';
import { createStore } from './store.js';

/* One k6 run. The run lives on the server: this only "watches" it over SSE, and reconnects
   automatically after a refresh or a lost connection.
   status: idle | running | stopping | done | stopped | error                */
export const RUN_STATUS = {
  idle:     { label: 'Ready',         color: 'text-muted' },
  running:  { label: 'Running',     color: 'text-good'  },
  stopping: { label: 'Stopping', color: 'text-warn'  },
  done:     { label: 'Finished',      color: 'text-good'  },
  stopped:  { label: 'Stopped',   color: 'text-warn'  },
  error:    { label: 'Error',        color: 'text-bad'   },
};
export const isBusy = (s) => s.status === 'running' || s.status === 'stopping';

const RETRY_MS = 2000;
const MAX_RETRY = 15;

/* kind: 'run' | 'inspect'. initial = store content other than status. on = { start, log, stats,
   history, done, error }. on.start is always followed by the full history, so it must clear
   its display there. */
export function createK6Stream(kind, initial, on) {
  const store = createStore({ status: 'idle', ...initial });
  let es = null, retry = null, seen = null;
  const setStatus = (status) => store.set({ status });

  function attach() {
    es?.close();
    clearTimeout(retry);
    setStatus('running');
    const mine = es = new EventSource(`/api/run/live?kind=${kind}`);
    const listen = (event, fn) => mine.addEventListener(event, (e) => fn(JSON.parse(e.data)));
    const end = (next) => { mine.close(); es = null; clearTimeout(retry); setStatus(next); };

    listen('start', (d) => { on.start?.(d); if (d.stopping) setStatus('stopping'); });
    listen('log', (d) => on.log?.(d.text));
    listen('stats', (d) => on.stats?.(d));
    listen('history', (d) => on.history?.(d.points));
    listen('done', (d) => {   // 99 = finished, but a threshold (SLA) was crossed
      const next = d.stopped ? 'stopped' : d.code === 0 || d.code === 99 ? 'done' : 'error';
      on.done?.(d, next);
      end(next);
    });
    // Lost connection ≠ test stopped: ask the server first, then reconnect.
    const giveUp = (message) => { end('error'); on.error?.(message); };
    const reconnect = (left = MAX_RETRY) => {
      retry = setTimeout(async () => {
        const all = await getJson('/api/run/status').catch(() => null);
        if (es !== mine) return; // already on another run
        if (all?.[kind]) attach();
        else if (all) giveUp('The dashboard server was restarted, so this test stopped as well. Its CSV may be incomplete.');
        else if (left > 0) reconnect(left - 1);
        else { seen = null; giveUp('The connection to the dashboard server was lost. If the server is still up, the test keeps running: this view reconnects automatically once the server responds.'); }
      }, RETRY_MS);
    };
    // The 'error' event is used by both: the server (has data) and the browser (lost connection).
    mine.addEventListener('error', (e) => {
      if (e.data) { giveUp(JSON.parse(e.data).message); return; }
      mine.close();
      reconnect();
    });
  }

  return {
    ...store,
    // Attach to the run on the server, including one started from another tab.
    sync(all) {
      const run = all[kind];
      if (run && !es && !isBusy(store.get()) && run.testid !== seen) { seen = run.testid; attach(); }
    },
    async start(url, body) {
      if (isBusy(store.get())) return;
      store.set({ ...initial, status: 'running' });
      on.start?.(null);
      try {
        const { testid } = await postJson(url, body);
        seen = testid;
        attach();
      } catch (err) {
        setStatus('error');
        on.error?.(err.message);
      }
    },
    // The stream stays open: the k6 summary & `done` event are still to come.
    stop() {
      setStatus('stopping');
      postJson('/api/run/stop').catch((err) => { if (es) setStatus('running'); on.error?.(err.message); });
    },
  };
}
