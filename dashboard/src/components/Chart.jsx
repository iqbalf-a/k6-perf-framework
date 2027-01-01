import React from 'react';
import { CategoryScale, Chart as ChartJs, Filler, LinearScale, LineController, LineElement, PointElement, Tooltip } from 'chart.js';
import { fmtAxis, fmtN, fmtTime } from '../lib/format.js';
import { LINK, MAX_COLORS } from '../lib/ui.js';
import { ThemeContext } from '../lib/theme.js';
import { Panel } from './common.jsx';

ChartJs.register(CategoryScale, LinearScale, LineController, LineElement, PointElement, Filler, Tooltip);

// A point without neighbors does not form a line: draw it as a dot.
const alone = ({ dataset, dataIndex: i }) => (dataset.data[i] != null && dataset.data[i - 1] == null && dataset.data[i + 1] == null ? 3 : 0);

// 'var(--s1)' → actual value in the active theme (canvas does not understand CSS variables).
const resolveColor = (color, css) => {
  const m = /var\((--[\w-]+)\)/.exec(color);
  if (!m) return color;
  const v = css.getPropertyValue(m[1]).trim();
  return color.startsWith('rgb(') ? `rgb(${v})` : v;
};

const Swatch = ({ color, dash }) => <span className="w-3 shrink-0 border-t-[3px]" style={{ borderColor: color, borderTopStyle: dash ? 'dotted' : 'solid' }} />;
export const Legend = ({ items }) => items.map((s) => (
  <span key={s.label} className="flex items-center gap-1.5 min-w-0 text-[12.5px] text-muted" title={s.label}><Swatch {...s} /><span className="truncate">{s.label}</span></span>
));

// A line that runs exactly under an earlier one is drawn wider, so both stay visible (e.g. TPS = RPS).
const widthOf = (s, all) => (all.slice(0, all.indexOf(s)).some((o) => o.data.length === s.data.length && o.data.every((v, i) => v === s.data[i])) ? 5 : 2);

/* Line chart panel over time; its height follows the available space.
   times  : epoch ms, shared time axis · origin : test start (label = offset, same as the Time Filter)
   clock  : show the time of day in the tooltip; false when times are already offsets
   series : [{ label, data, color, stepped?, dash? }], data aligned with times
   labels, hints : instead of the time axis, one label per point (and its tooltip title); every point is drawn
   onPick : called with the index of the clicked point
   note   : small caption to the right of the title (e.g. the unit) */
export const ChartPanel = React.memo(function ChartPanel({ title, times, origin, series, unit = '', digits = 2, clock = true, labels, hints, onPick, note, className }) {
  const canvasRef = React.useRef(null);
  const chartRef = React.useRef(null);
  const [showAll, setShowAll] = React.useState(false);
  const theme = React.useContext(ThemeContext);
  const extra = series.length - MAX_COLORS;
  const visible = React.useMemo(() => (showAll ? series : series.slice(0, MAX_COLORS)), [series, showAll]);

  // Same set of series → just replace the data. The chart is only recreated when the series
  // or theme change; important for live charts that grow every 2 seconds.
  const shape = visible.map((s) => `${s.label}|${s.color}`).join('\n');
  const latest = React.useRef(null);
  latest.current = { visible, times, hints, onPick };
  const axis = () => labels || times.map((t) => fmtAxis(t - origin, times.at(-1) - origin));
  const discrete = Boolean(labels);

  React.useEffect(() => {
    const { visible, times } = latest.current;
    const css = getComputedStyle(document.documentElement);
    const v = (name) => css.getPropertyValue(name).trim();
    const font = { family: getComputedStyle(document.body).fontFamily, size: 12 };
    const single = visible.length === 1;
    const chart = new ChartJs(canvasRef.current, {
      type: 'line',
      data: {
        labels: axis(),
        datasets: visible.map((s) => {
          const color = resolveColor(s.color, css);
          return {
            label: s.label, data: s.data, borderColor: color,
            backgroundColor: color.startsWith('#') ? `${color}26` : color.replace(')', ' / .15)'), // 15% for the area
            borderWidth: widthOf(s, visible), ...(s.dash && { borderDash: [5, 4] }), pointRadius: discrete && !s.dash ? 3.5 : alone, ...(discrete && { pointBackgroundColor: color, pointBorderColor: v('--surface'), pointBorderWidth: 1.5 }), pointHoverRadius: 4,
            pointHoverBackgroundColor: color, pointHoverBorderColor: v('--surface'), pointHoverBorderWidth: 2,
            stepped: !!s.stepped, fill: single, spanGaps: true,
          };
        }),
      },
      options: {
        responsive: true, maintainAspectRatio: false, animation: false,
        interaction: { mode: 'index', intersect: false },
        ...(discrete && { layout: { padding: { top: 6, right: 6 } }, onClick: (e, items) => items[0] && latest.current.onPick?.(items[0].index), onHover: (e, items) => { e.native.target.style.cursor = items.length && latest.current.onPick ? 'pointer' : ''; } }),
        plugins: {
          tooltip: {
            backgroundColor: v('--surface-2'), borderColor: v('--border'), borderWidth: 1, padding: 10,
            titleColor: v('--head'), bodyColor: v('--text'), titleFont: font, bodyFont: font,
            usePointStyle: true, boxWidth: 8, boxHeight: 8, boxPadding: 4,
            itemSort: (a, b) => (b.parsed.y ?? -1) - (a.parsed.y ?? -1),
            callbacks: {
              title: ([it]) => (!it ? '' : discrete ? latest.current.hints[it.dataIndex] : `+${it.label}${clock ? ` · ${fmtTime(latest.current.times[it.dataIndex])}` : ''}`),
              label: (c) => ` ${c.dataset.label}: ${c.parsed.y == null ? '-' : c.parsed.y.toFixed(digits)}${unit}`,
              labelColor: (c) => ({ borderColor: c.dataset.borderColor, backgroundColor: c.dataset.borderColor }),
              labelPointStyle: () => ({ pointStyle: 'circle', rotation: 0 }),
            },
          },
        },
        scales: {
          x: { ticks: { color: v('--muted'), font, maxTicksLimit: 7, maxRotation: 0, autoSkipPadding: 16 }, grid: { display: false }, border: { color: v('--border') } },
          y: { beginAtZero: true, ticks: { color: v('--muted'), font, maxTicksLimit: 5, callback: (n) => `${fmtN(n)}${unit}` }, grid: { color: v('--chart-grid') }, border: { display: false } },
        },
      },
    });
    chartRef.current = chart;
    return () => { chartRef.current = null; chart.destroy(); };
  }, [shape, origin, unit, digits, clock, discrete, theme]); // eslint-disable-line react-hooks/exhaustive-deps

  React.useEffect(() => {
    const { data } = chartRef.current;
    if (data.datasets.every((d, i) => d.data === visible[i].data)) return; // just created
    data.labels = axis();
    data.datasets.forEach((d, i) => { d.data = visible[i].data; d.borderWidth = widthOf(visible[i], visible); });
    chartRef.current.update('none');
  }, [visible, times, origin]); // eslint-disable-line react-hooks/exhaustive-deps

  // Few series: legend in the title row. Many: below the chart.
  const inTitle = series.length > 1 && series.length <= 3;
  return (
    <Panel title={title} className={className} bodyClass="flex flex-col px-3 pt-3 pb-2"
      actions={inTitle ? <span className="flex gap-3.5 min-w-0"><Legend items={visible} /></span> : note && <span className="text-muted whitespace-nowrap">{note}</span>}>
      <div className="relative flex-1 min-h-0"><canvas ref={canvasRef} role="img" aria-label={`Chart ${title}`} /></div>
      {series.length > 3 && (
        <div className="flex flex-wrap gap-x-3.5 gap-y-1 pt-2 max-h-[72px] overflow-auto scroll-thin">
          <Legend items={visible} />
          {extra > 0 && <button type="button" onClick={() => setShowAll((x) => !x)} className={`${LINK} text-[12.5px]`}>{showAll ? 'Show fewer' : `+${extra} more`}</button>}
        </div>
      )}
    </Panel>
  );
});
