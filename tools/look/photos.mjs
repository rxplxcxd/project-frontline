// A photo of every map from the finished game, for the menu: on the cards to choose from and on the big screen
// in the hall. Needs a finished client build. Run again when a map has changed its looks.
// With --settings: a small one of every weather a map can be played in, from the same place, for the choice of the setting.
// Usage: node tools/look/photos.mjs [map[/weather] …] [--settings] [--app <dir with dist>] [--port 4171]
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openMap } from './boot.mjs';

const sharp = createRequire(import.meta.url)('sharp'), root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..'), dir = path.join(root, 'apps/game-client/public/assets/maps');
/** Weather, x, z, yaw, pitch, height of the eye. */
const PLACES = {
  blackwater: ['clear_dusk', 52, -10, -1.42, 0.16, 15],
  dead_freight: ['clear_dusk', -60, -22, 1.2, 0.12, 11],
  deepwater: ['overcast_day', 22, -24, -0.95, 0.05, 12],
  high_stakes: ['clear_night', 11.6, 14.6, -2.5, 0.12, 6.42],
  sunfall: ['clear_dusk', -20.5, -13.5, 0.55, 0.06, 5.4],
  cold_storage: ['clear_night', -37, -22, 0.85, 0.06, 4.6],
  last_train: ['clear_night', -27, 3.4, 1.62, 0.02, 1.7],
  final_cut: ['clear_dusk', -20.6, 13.6, 2.3, 0.14, 7],
  paper_wings: ['clear_dusk', -20, -8, 1.1, 0.08, 6],
  skyhook: ['clear_dusk', -56, -42, 0.92, 0.3, 32],
  meridian_island: ['clear_dusk', -250, -820, 0.35, 0.08, 55],
};
/** Where one sees more of the weather than from the place above (for --settings). */
const OUTSIDE = { final_cut: [-22, 25, 1.5, -0.03, 1.7], high_stakes: [38.6, 0.4, -2.42, -0.03, 2.3] };
/** On a small picture a real night would be a black field: as much brighter as it takes to tell what is there, never by day. */
const lift = async (img) => {
  const { channels } = await sharp(img).stats(), mean = channels.slice(0, 3).reduce((a, c) => a + c.mean, 0) / 3;
  return mean > 46 ? sharp(img) : sharp(await sharp(img).gamma(1, 1 + Math.min(0.7, (46 - mean) / 34)).toBuffer()).linear(1.16, -9);
};
const args = process.argv.slice(2), opt = (n, d) => { const i = args.indexOf(`--${n}`); return i < 0 ? d : args.splice(i, 2)[1]; };
const app = opt('app'), port = Number(opt('port', 4171)), all = args.includes('--settings');
/** What the tables of the game say: every map with the weathers there is an operation for. */
const weathers = (id) => [...new Set([...readFileSync(path.join(root, 'packages/game-core/src/operations.ts'), 'utf8').matchAll(/map: '(\w+)',\s+variant: '(\w+)'/g)].filter((m) => m[1] === id).map((m) => m[2]))];
const jobs = (args.filter((a) => !a.startsWith('--')).length ? args.filter((a) => !a.startsWith('--')) : Object.keys(PLACES)).flatMap((a) => {
  const [id, w] = a.split('/');
  return all ? (w ? [w] : weathers(id)).map((v) => [id, v, `${id}.${v}`, [640, 360]]) : [[id, PLACES[id][0], `${id}.view`, [960, 540]]];
});
// (one map after the other, its weathers in one go)
for (const id of new Set(jobs.map((j) => j[0]))) {
  const mine = jobs.filter((j) => j[0] === id), [x, z, yaw, pitch, eye] = (all && OUTSIDE[id]) || PLACES[id].slice(1);
  const { page, close } = await openMap({ map: id, variant: mine[0][1], quality: 'pc-high', port, app, size: [1920, 1080] });
  try {
    for (const [, variant, name, big] of mine) {
      await page.evaluate(async ([v, weather]) => {
        window.__run(false);
        const s = window.__frontline.stage, lib = s.mapRenderer.library;
        if (weather) await s.setVariant(weather);
        s.scene.getEngine().getDeltaTime = () => 16;
        window.__view = v;
        window.__frame();
        if (lib) await lib.prime(s.scene.activeCamera.globalPosition, 120000);
        // a second look at the light of the place, and the shaders of what has only now come into view
        for (let i = 0; i < 8; i++) {
          window.__frame();
          await new Promise((r) => setTimeout(r, 30));
          if (i > 2 && s.scene.isReady()) break;
        }
        window.__frame();
      }, [{ x, y: eye - 1.62, z, yaw, pitch }, variant === mine[0][1] ? null : variant]);
      const file = path.join(dir, `${name}.webp`), shot = await page.screenshot({ timeout: 180000 }), out = await (all ? await lift(shot) : sharp(shot)).resize(...big, { kernel: 'lanczos3' }).webp({ quality: 80, effort: 6, smartSubsample: true }).toBuffer();
      writeFileSync(file, out);
      console.log(`${name}.webp  ${(out.length / 1024).toFixed(0)} KB`);
    }
  } finally {
    await close();
  }
}
