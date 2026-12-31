import React from 'react';
import { CategoryScale, Chart as ChartJs, Filler, LinearScale, LineController, LineElement, PointElement, Tooltip } from 'chart.js';
import { fmtN, fmtOffset, fmtTime } from '../lib/format.js';
import { CARD, MAX_COLORS, PANEL_H2, cx } from '../lib/ui.js';
import { ThemeContext } from '../lib/theme.js';

ChartJs.register(CategoryScale, LinearScale, LineController, LineElement, PointElement, Filler, Tooltip);

// 'var(--s1)' → nilai nyata di tema aktif (canvas tidak mengerti CSS variable).
const resolveColor = (color, css) => {
  const m = /var\((--[\w-]+)\)/.exec(color);
  if (!m) return color;
  const v = css.getPropertyValue(m[1]).trim();
  return color.startsWith('rgb(') ? `rgb(${v})` : v;
};

/* Panel grafik garis terhadap waktu.
   times  : epoch ms, sumbu waktu bersama · origin : awal test (label = offset, sama dengan Time Filter)
   clock  : tampilkan jam di tooltip; false bila times sudah berupa offset
   series : [{ label, data, color, fill?, stepped? }], data sejajar dengan times */
export const ChartPanel = React.memo(function ChartPanel({ title, times, origin, series, unit = '', digits = 2, height = 250, clock = true }) {
  const canvasRef = React.useRef(null);
  const chartRef = React.useRef(null);
  const [showAll, setShowAll] = React.useState(false);
  const theme = React.useContext(ThemeContext);
  const extra = series.length - MAX_COLORS;
  const visible = React.useMemo(() => (showAll ? series : series.slice(0, MAX_COLORS)), [series, showAll]);

  // Susunan seri sama → cukup ganti datanya. Chart dibuat ulang hanya bila seri
  // atau tema berubah; penting untuk grafik live yang bertambah tiap 2 detik.
  const shape = visible.map((s) => `${s.label}|${s.color}`).join('\n');
  const latest = React.useRef(null);
  latest.current = { visible, times };

  React.useEffect(() => {
    const { visible, times } = latest.current;
    const css = getComputedStyle(document.documentElement);
    const v = (name) => css.getPropertyValue(name).trim();
    const font = { family: getComputedStyle(document.body).fontFamily, size: 11 };
    const single = visible.length === 1;
    const chart = new ChartJs(canvasRef.current, {
      type: 'line',
      data: {
        labels: times.map((t) => fmtOffset(t - origin)),
        datasets: visible.map((s) => {
          const color = resolveColor(s.color, css);
          return {
            label: s.label, data: s.data, borderColor: color,
            backgroundColor: color.startsWith('#') ? `${color}24` : color, // 14% untuk area
            borderWidth: 2, pointRadius: times.length === 1 ? 3 : 0, pointHoverRadius: 4,
            pointHoverBackgroundColor: color, pointHoverBorderColor: v('--surface'), pointHoverBorderWidth: 2,
            cubicInterpolationMode: 'monotone', stepped: !!s.stepped, fill: single, spanGaps: true,
          };
        }),
      },
      options: {
        responsive: true, maintainAspectRatio: false, animation: false,
        interaction: { mode: 'index', intersect: false },
        plugins: {
          tooltip: {
            backgroundColor: v('--surface-2'), borderColor: v('--border'), borderWidth: 1, padding: 10,
            titleColor: v('--head'), bodyColor: v('--text'), titleFont: font, bodyFont: font,
            usePointStyle: true, boxWidth: 8, boxHeight: 8, boxPadding: 4,
            itemSort: (a, b) => (b.parsed.y ?? -1) - (a.parsed.y ?? -1),
            callbacks: {
              title: ([it]) => (it ? `+${it.label}${clock ? ` · ${fmtTime(latest.current.times[it.dataIndex])}` : ''}` : ''),
              label: (c) => ` ${c.dataset.label}: ${c.parsed.y == null ? '-' : c.parsed.y.toFixed(digits)}${unit}`,
              labelColor: (c) => ({ borderColor: c.dataset.borderColor, backgroundColor: c.dataset.borderColor }),
              labelPointStyle: () => ({ pointStyle: 'circle', rotation: 0 }),
            },
          },
        },
        scales: {
          x: { ticks: { color: v('--muted'), font, maxTicksLimit: 7, maxRotation: 0, autoSkipPadding: 16 }, grid: { display: false }, border: { color: v('--border') } },
          y: { beginAtZero: true, ticks: { color: v('--muted'), font, maxTicksLimit: 6, callback: (n) => `${fmtN(n)}${unit}` }, grid: { color: v('--chart-grid') }, border: { display: false } },
        },
      },
    });
    chartRef.current = chart;
    return () => { chartRef.current = null; chart.destroy(); };
  }, [shape, origin, unit, digits, clock, theme]);

  React.useEffect(() => {
    const { data } = chartRef.current;
    if (data.datasets.every((d, i) => d.data === visible[i].data)) return; // baru saja dibuat
    data.labels = times.map((t) => fmtOffset(t - origin));
    data.datasets.forEach((d, i) => { d.data = visible[i].data; d.pointRadius = times.length === 1 ? 3 : 0; });
    chartRef.current.update('none');
  }, [visible, times, origin]);

  return (
    <figure className={cx(CARD, 'm-0 p-5')}>
      <figcaption className={PANEL_H2}>{title}</figcaption>
      <div className="relative" style={{ height }}><canvas ref={canvasRef} role="img" aria-label={`Grafik ${title}`} /></div>
      {series.length > 1 && (
        <div className="flex flex-wrap gap-x-3.5 gap-y-1.5 mt-3 text-[11.5px] text-muted">
          {visible.map((s) => (
            <span key={s.label} className="flex items-center gap-1.5 min-w-0">
              <span className="w-3 h-[3px] rounded-full shrink-0" style={{ background: s.color }} />
              <span className="truncate">{s.label}</span>
            </span>
          ))}
          {extra > 0 && (
            <button type="button" onClick={() => setShowAll((x) => !x)}
              className="bg-transparent border-0 p-0 text-accent text-[11.5px] cursor-pointer hover:underline">
              {showAll ? 'Tampilkan lebih sedikit' : `+${extra} lainnya`}
            </button>
          )}
        </div>
      )}
    </figure>
  );
});
