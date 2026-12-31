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
    // UI memakai rumus ramp/alokasi VU yang sama dengan framework (loadModel.js).
    // Hanya folder itu yang dibuka di luar dashboard/.
    fs: { allow: [here, path.join(here, '..', 'framework', 'core')] },
    proxy: {
      '/api': 'http://localhost:3000',
    },
  },
});
