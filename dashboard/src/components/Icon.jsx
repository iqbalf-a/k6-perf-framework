import React from 'react';

const P = (d, extra) => <path d={d} {...extra} />;
const ICONS = {
  play: P('M7 4.5v15l12-7.5z', { fill: 'currentColor' }),
  stop: <rect x="6" y="6" width="12" height="12" rx="1.5" fill="currentColor" />,
  search: <><circle cx="11" cy="11" r="6.5" />{P('m20 20-4.3-4.3')}</>,
  down: P('m7 10 5 5 5-5'),
  right: P('m10 7 5 5-5 5'),
  file: <>{P('M6 3.5h8l4 4v13H6z')}{P('M14 3.5v4h4')}</>,
  folder: P('M3.5 6.5h6l2 2.5h9v10h-17z'),
  plus: P('M12 5v14M5 12h14'),
  chart: <>{P('M4 20V4M4 20h16')}{P('m7 15 4-5 3 3 5-7')}</>,
  x: P('m7 7 10 10M17 7 7 17'),
  book: P('M12 6.5C10 5 7 4.5 3.5 4.8v13.4c3.5-.3 6.5.2 8.5 1.8 2-1.6 5-2.1 8.5-1.8V4.8C17 4.5 14 5 12 6.5zM12 6.5V20'),
  gear: <><circle cx="12" cy="12" r="3" />{P('M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.2 2.2M16.2 16.2l2.2 2.2M5.6 18.4l2.2-2.2M16.2 7.8l2.2-2.2')}</>,
  check: P('m5 12.5 4.5 4.5L19 7.5'),
  clock: <><circle cx="12" cy="12" r="8.5" />{P('M12 7v5l3.5 2')}</>,
  save: <>{P('M5 4h11l3 3v13H5z')}{P('M8 4v5h7V4M8 20v-6h8v6')}</>,
  up: P('M12 19V6M6 11l6-6 6 6'),
  downArrow: P('M12 5v13M6 13l6 6 6-6'),
  code: P('m8 7-5 5 5 5M16 7l5 5-5 5'),
  trash: P('M5 7h14M9.5 7V4.5h5V7M7 7l1 12.5h8L17 7'),
  load: P('M3 19 9 8h12v11z'),
  light: <><circle cx="12" cy="12" r="4" />{P('M12 2.5v2M12 19.5v2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M2.5 12h2M19.5 12h2M6.7 17.3l-1.4 1.4M18.7 5.3l-1.4 1.4')}</>,
  dark: P('M20.5 13A8.5 8.5 0 1 1 11 3.5 6.7 6.7 0 0 0 20.5 13z'),
  undo: P('M8 5 4 9l4 4M4 9h10a5.5 5.5 0 0 1 0 11h-3'),
  reload: P('M19.5 12a7.5 7.5 0 1 1-2.2-5.3L20 9.5M20 4v5.5h-5.5'),
  copy: <>{P('M9 8.5h10.5v12H9z')}{P('M15 8.5v-5H4.5v12H9')}</>,
  warn: <>{P('M12 4 2.8 19.5h18.4z')}{P('M12 10v4.5M12 17v.1')}</>,
  swap: P('M4 9h15l-4-4M20 15H5l4 4'),
  user: <><circle cx="12" cy="8" r="3.8" />{P('M4.5 20c.6-4 3.6-6 7.5-6s6.9 2 7.5 6')}</>,
  key: <><circle cx="8" cy="15.5" r="4" />{P('m11 12.5 8.5-8.5M16 7.5l3 3')}</>,
  list: P('M8.5 6.5H20M8.5 12H20M8.5 17.5H20M4 6.5h.1M4 12h.1M4 17.5h.1'),
  braces: P('M9 4.5c-3 0-3 1.2-3 3.7S5.5 11.5 4 12c1.5.5 2 1.3 2 3.8s0 3.7 3 3.7M15 4.5c3 0 3 1.2 3 3.7s.5 3.3 2 3.8c-1.5.5-2 1.3-2 3.8s0 3.7-3 3.7'),
  power: P('M12 3.5v8M7 6.5a7.5 7.5 0 1 0 10 0'),
  collapse: P('M7 4.5l5 5 5-5M7 19.5l5-5 5 5'),
  expand: P('M7 9l5-5 5 5M7 15l5 5 5-5'),
  headerAll: P('M5 4.5h14M12 9v11M6.5 14.5 12 20l5.5-5.5'),
  headerOnce: P('M6 4.5V13a3 3 0 0 0 3 3h10M14.5 11.5 19 16l-4.5 4.5'),
  exit: P('M13.5 4H5v16h8.5M10 12h10.5M17 8l4 4-4 4'),
  eye: <>{P('M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z')}<circle cx="12" cy="12" r="2.7" /></>,
};

export const Icon = ({ name, size = 15, width = 1.8 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={width} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="shrink-0">{ICONS[name]}</svg>
);
