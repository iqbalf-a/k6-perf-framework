import path from 'path';
import { fileURLToPath } from 'url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const here = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  plugins: [react()],
  base: '/',
  server: {
    host: '0.0.0.0',
    port: 5173,
    // The UI uses the same load formulas, CSV reader, and JSONPath as the framework.
    // Only those two folders are exposed outside dashboard/.
    fs: { allow: [here, path.join(here, '..', 'framework', 'core'), path.join(here, '..', 'framework', 'utils')] },
    proxy: {
      '/api': 'http://localhost:3000',
    },
  },
});
