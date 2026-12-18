import { defineConfig } from 'vite';

// BASE is set by the GitHub Pages workflow to "/<repo>/"; local dev serves from "/".
export default defineConfig({
  base: process.env.BASE ?? '/',
  server: { port: 5173, host: true },
  preview: { port: 4173, host: true },
  optimizeDeps: { exclude: ['@babylonjs/havok'] },
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 6000,
    sourcemap: false,
    assetsInlineLimit: 0,
  },
  define: {
    __BUILD_TIME__: JSON.stringify(new Date().toISOString()),
    __VERSION__: JSON.stringify(process.env.npm_package_version ?? '0.1.0'),
    __COMMIT__: JSON.stringify((process.env.GITHUB_SHA ?? 'dev').slice(0, 7)),
  },
});
