import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  envDir: '..',
  envPrefix: 'VITE_',
  plugins: [react()],
  // MapLibre 6 loads its worker as a sibling module; prebundling drops it.
  optimizeDeps: { exclude: ['maplibre-gl'] },
  server: {
    port: 5173,
    proxy: {
      '/api': 'http://localhost:8787',
      '/audio': 'http://localhost:8787',
    },
  },
  test: {
    passWithNoTests: true,
  },
});
