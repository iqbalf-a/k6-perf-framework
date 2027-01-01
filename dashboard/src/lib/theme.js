import React from 'react';

export const ThemeContext = React.createContext('dark');

export function useTheme() {
  const [theme, setTheme] = React.useState(() => localStorage.getItem('docs-theme') || 'dark');
  // Layout effect: the attribute must be set before the charts read the theme colors.
  React.useLayoutEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem('docs-theme', theme);
  }, [theme]);
  return [theme, () => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))];
}
