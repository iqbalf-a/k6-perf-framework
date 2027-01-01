import React from 'react';

/* Seconds since the run started, by the server clock. Stops counting when the run finishes. */
export function useElapsed(info, busy) {
  const now = () => (info ? Math.max(0, (Date.now() - info.clock - info.startedAt) / 1000) : 0);
  const [, tick] = React.useReducer((n) => n + 1, 0);
  React.useEffect(() => {
    if (!busy) return undefined;
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [busy]);
  return now();
}
