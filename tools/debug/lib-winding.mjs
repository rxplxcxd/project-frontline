#!/usr/bin/env node
// Winding, normals and culling side of library models as the game's loader delivers them.
//   node tools/debug/lib-winding.mjs <id> [...]
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { createServer } from 'vite';
const { chromium } = createRequire(import.meta.url)('playwright');
const root = join(import.meta.dirname, '../..', 'apps/game-client');
const s = await createServer({ configFile: join(root, 'vite.config.ts'), root, server: { port: 4391, host: '127.0.0.1', watch: null, hmr: false }, logLevel: 'error' });
await s.listen();
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const p = await b.newPage();
p.on('pageerror', (e) => console.log(e.message));
await p.goto(`http://127.0.0.1:4391${s.config.base}dev/assets.html`);
await p.waitForFunction('window.ready');
for (const id of process.argv.slice(2)) console.log(id + '\n  ' + (await p.evaluate((i) => window.winding(i), id)).join('\n  '));
await b.close();
await s.close();
process.exit(0);
