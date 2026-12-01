import react from '@vitejs/plugin-react';
import { loadEnv } from 'vite';
import { defineConfig } from 'vitest/config';

export default defineConfig(({ mode }) => {
  const envDir = '..';
  // The Vercel router owns /api and /audio in Services mode, including vercel dev.
  // This proxy is only for running the two workspaces directly with npm run dev.
  const port = loadEnv(mode, envDir, 'PORT').PORT || '8787';
  const target = `http://127.0.0.1:${port}`;
  return {
    envDir,
    envPrefix: 'VITE_',
    plugins: [react()],
    // MapLibre 6 loads its worker as a sibling module; prebundling drops it.
    optimizeDeps: { exclude: ['maplibre-gl'] },
    server: {
      port: 5173,
      proxy: mode === 'vercel' ? undefined : { '/api': target, '/audio': target },
    },
    test: {
      passWithNoTests: true,
    },
  };
});
