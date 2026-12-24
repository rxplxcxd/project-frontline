// The maps' pictures for the menu, and the large maps' plans for the minimap and the map screen, drawn once and
// kept as files: drawing them in the game means building the whole map first, which takes a phone seconds and
// memory it needs for the match. Run again after a change to a map; tests/unit/map-cards.test.ts notices.
// Usage: node tools/look/cards.mjs [map …]
import { spawn } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const need = createRequire(import.meta.url), { chromium } = need('playwright'), sharp = need('sharp');
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..'), app = path.join(root, 'apps/game-client'), port = 4198;
const dir = path.join(app, 'public/assets/maps'), list = path.join(app, 'src/content/mapCards.json');
const srv = spawn(process.execPath, [path.join(root, 'node_modules/vite/bin/vite.js'), '--host', '127.0.0.1', '--port', String(port), '--strictPort', '--bypass-lock'], { cwd: app, stdio: 'pipe', env: { ...process.env, BASE: '/' } });
let browser;
try {
  await new Promise((res, rej) => {
    const t = setTimeout(() => rej(new Error('vite did not start')), 60000);
    srv.stdout.on('data', (d) => /Local|ready in/.test(String(d)) && (clearTimeout(t), res()));
    srv.stderr.on('data', (d) => process.stderr.write(d));
  });
  browser = await chromium.launch();
  const page = await browser.newPage();
  page.on('pageerror', (e) => { throw e; });
  await page.route('**/blank.html', (r) => r.fulfill({ contentType: 'text/html', body: '<!doctype html><title>cards</title>' }));
  await page.goto(`http://127.0.0.1:${port}/blank.html`);
  const maps = process.argv.slice(2).length ? process.argv.slice(2) : await page.evaluate(async () => (await import('/@id/@frontline/game-core')).MAP_LIST.filter((m) => m.available).map((m) => m.id));
  let stamps = {};
  try { stamps = JSON.parse(readFileSync(list, 'utf8')); } catch { /* the first time */ }
  mkdirSync(dir, { recursive: true });
  const write = async (name, url, quality) => {
    const out = await sharp(Buffer.from(url.split(',')[1], 'base64')).webp({ quality, effort: 6, smartSubsample: true }).toBuffer();
    writeFileSync(path.join(dir, name), out);
    console.log(`${name}  ${(out.length / 1024).toFixed(0)} KB`);
  };
  for (const id of maps) {
    const r = await page.evaluate(async (id) => {
      const { getMap, navStamp } = await import('/@id/@frontline/game-core'), { renderMinimap } = await import('/src/engine/mapRenderer.ts');
      await (await import('/src/game/mapFiles.ts')).fetchMap(id);
      const map = getMap(id), W = 520, H = 150, sharp = 3, mm = renderMinimap(map, 512 * sharp), cv = document.createElement('canvas');
      cv.width = W * sharp;
      cv.height = H * sharp;
      const ctx = cv.getContext('2d');
      ctx.scale(sharp, sharp);
      ctx.imageSmoothingQuality = 'high';
      // arenas are long along x (bow and west yard on the left): drawn as they are, centred. An island is cut close
      // to its shore and its sea goes on to the edges, so that it stays large in a small frame that shows only the middle
      const k = map.terrain ? H / (mm.canvas.height * 0.9) : Math.min((W - 24) / mm.canvas.width, (H - 20) / mm.canvas.height), w = mm.canvas.width * k, h = mm.canvas.height * k, x = (W - w) / 2, y = (H - h) / 2;
      if (map.terrain) {
        const [r, g, b] = mm.canvas.getContext('2d').getImageData(2, 2, 1, 1).data;
        ctx.fillStyle = `rgb(${r} ${g} ${b})`;
        ctx.fillRect(0, 0, W, H);
        // north is up, like on the printed map
        ctx.translate(0, H);
        ctx.scale(1, -1);
      }
      ctx.drawImage(mm.canvas, x, y, w, h);
      return { stamp: navStamp(map), card: cv.toDataURL('image/png'), plan: map.terrain ? renderMinimap(map, 1720).canvas.toDataURL('image/png') : null };
    }, id);
    await write(`${id}.webp`, r.card, 86);
    if (r.plan) await write(`${id}.plan.webp`, r.plan, 88);
    stamps[id] = r.stamp;
  }
  writeFileSync(list, JSON.stringify(Object.fromEntries(Object.entries(stamps).sort()), null, 1) + '\n');
} finally {
  await browser?.close();
  srv.kill();
}
