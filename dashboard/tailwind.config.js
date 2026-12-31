/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        bg:          'var(--bg)',
        sidebar:     'var(--sidebar)',
        surface:     'var(--surface)',
        'surface-2': 'var(--surface-2)',
        input:       'var(--input)',
        code:        'var(--code)',
        border:      'var(--border)',
        'border-soft': 'var(--border-soft)',
        text:        'var(--text)',
        head:        'var(--head)',
        muted:       'var(--muted)',
        faint:       'var(--faint)',
        accent:      'var(--accent)',
        'accent-2':  'var(--accent-2)',
        'accent-soft': 'var(--accent-soft)',
        'accent-line': 'var(--accent-line)',
        'accent-strong': 'var(--accent-strong)',  // latar tombol: teks putih tetap terbaca di dua tema
        'danger-strong': 'var(--danger-strong)',
        good:        'rgb(var(--good) / <alpha-value>)',
        bad:         'rgb(var(--bad) / <alpha-value>)',
        cyan:        'rgb(var(--cyan) / <alpha-value>)',
        warn:        'rgb(var(--warn) / <alpha-value>)',
        purple:      'rgb(var(--purple) / <alpha-value>)',
      },
      fontFamily: {
        sans: ['"Geist Sans"', '"Segoe UI Variable Text"', '"Segoe UI"', 'system-ui', '-apple-system', 'sans-serif'],
        mono: ['"Geist Mono"', '"Cascadia Code"', '"JetBrains Mono"', '"Consolas"', 'ui-monospace', 'monospace'],
      },
      backgroundImage: {
        'accent-grad': 'linear-gradient(135deg, var(--accent-strong), var(--accent-2))',
      },
    },
  },
  plugins: [],
};
