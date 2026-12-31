import React from 'react';

/* Detik sejak run dimulai, menurut jam server. Berhenti menghitung saat run selesai. */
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
