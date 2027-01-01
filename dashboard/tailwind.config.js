/** @type {import('tailwindcss').Config} */
const token = (name) => `var(--${name})`;
const alpha = (name) => `rgb(var(--${name}) / <alpha-value>)`;

export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      // Values per color mode are in src/index.css.
      colors: {
        ...Object.fromEntries(['bg', 'surface', 'surface-2', 'border', 'border-soft', 'text', 'head', 'muted', 'accent', 'on-accent', 'accent-soft', 'accent-line',
          'fill', 'plan', 'done', 'stop', 'bar', 'bar-line', 'bar-text', 'bar-dim', 'bar-hover', 'bar-on', 'bar-on-bg', 'bar-edge'].map((k) => [k, token(k)])),
        ...Object.fromEntries(['good', 'bad', 'cyan', 'warn', 'purple'].map((k) => [k, alpha(k)])),
        live: '#5fd39a', // "running" dot in the top bar, whose background is dark in both modes
      },
      fontFamily: {
        sans: ['"IBM Plex Sans"', '"Segoe UI"', 'system-ui', 'sans-serif'],
        mono: ['"IBM Plex Mono"', '"Cascadia Code"', 'Consolas', 'ui-monospace', 'monospace'],
      },
    },
  },
  plugins: [],
};
