// A photo of every map from the finished game, for the menu: on the cards to choose from and on the big screen
// in the hall. Needs a finished client build. Run again when a map has changed its looks.
// Usage: node tools/look/photos.mjs [map …] [--app <dir with dist>] [--port 4171]
import { writeFileSync } from 'node:fs';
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
  meridian_island: ['clear_dusk', -250, -820, 0.35, 0.08, 55],
};
const args = process.argv.slice(2), opt = (n, d) => { const i = args.indexOf(`--${n}`); return i < 0 ? d : args.splice(i, 2)[1]; };
const app = opt('app'), port = Number(opt('port', 4171));
for (const id of args.length ? args : Object.keys(PLACES)) {
  const [variant, x, z, yaw, pitch, eye] = PLACES[id];
  const { page, close } = await openMap({ map: id, variant, quality: 'pc-high', port, app, size: [1920, 1080] });
  try {
    await page.evaluate(async (v) => {
      window.__run(false);
      const s = window.__frontline.stage, lib = s.mapRenderer.library;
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
    }, { x, y: eye - 1.62, z, yaw, pitch });
    const file = path.join(dir, `${id}.view.webp`), out = await sharp(await page.screenshot({ timeout: 180000 })).resize(960, 540, { kernel: 'lanczos3' }).webp({ quality: 80, effort: 6, smartSubsample: true }).toBuffer();
    writeFileSync(file, out);
    console.log(`${id}.view.webp  ${(out.length / 1024).toFixed(0)} KB`);
  } finally {
    await close();
  }
}
