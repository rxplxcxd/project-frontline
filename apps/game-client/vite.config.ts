import { readFileSync } from 'node:fs';
import { defineConfig, type Plugin } from 'vite';

const { version } = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version: string };

/**
 * One letter that is not ASCII, and the browser keeps the whole program at two bytes a letter:
 * 6 MB more for this game. Such letters are written as \u escapes.
 */
const plainLetters: Plugin = {
  name: 'plain-letters',
  enforce: 'post',
  generateBundle(_, bundle) {
    const plain = (s: string) => s.replace(/[^\0-\x7f]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`);
    for (const f of Object.values(bundle)) {
      if (!f.fileName.endsWith('.js')) continue;
      if (f.type === 'chunk') f.code = plain(f.code);
      else f.source = plain(typeof f.source === 'string' ? f.source : new TextDecoder().decode(f.source));
    }
  },
};

// BASE is set by the GitHub Pages workflow to "/<repo>/"; local dev serves from "/".
export default defineConfig({
  base: process.env.BASE ?? '/',
  server: { port: 5173, host: true },
  preview: { port: 4173, host: true },
  optimizeDeps: { exclude: ['@babylonjs/havok'] },
  plugins: [plainLetters],
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 6000,
    sourcemap: false,
    assetsInlineLimit: 0,
  },
  define: {
    __BUILD_TIME__: JSON.stringify(new Date().toISOString()),
    __VERSION__: JSON.stringify(version),
    __COMMIT__: JSON.stringify((process.env.GITHUB_SHA ?? 'dev').slice(0, 7)),
  },
});
