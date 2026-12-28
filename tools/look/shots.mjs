/**
 * Pictures of fixed places on every map, for judging the look by eye and comparing before and after.
 *
 *   node tools/look/shots.mjs <map> [--out dir] [--quality pc-high] [--variant id] [--size 1280x720]
 *                             [--port 4170] [--gun] [--only a,b] [--ads] [--pics off|astc|bc] [--mode tdm|sd|koth|ctf]
 *                             [name=x,z,yaw,pitch[,eyeY]] …
 *
 * Places come from places.json (x, z, yaw, pitch and the height of the eye; on the island the eye
 * stands on the ground, and `room:<use>[#n]` stands in a corner of such a room). The interface is
 * hidden, the first-person weapon too unless --gun is given. Needs a finished client build.
 * Several weathers (`--variant a,b`) go one after another in the same page: <place>.jpg for one,
 * <weather>-<place>.jpg for more.
 */
import { mkdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openMap } from './boot.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const opt = (n, d) => { const i = args.indexOf(`--${n}`); return i < 0 ? d : args.splice(i, 2)[1]; };
const flag = (n) => { const i = args.indexOf(`--${n}`); return i >= 0 && !!args.splice(i, 1); };
const quality = opt('quality', 'pc-high'), variants = (opt('variant') ?? '').split(','), only = opt('only')?.split(','), port = +opt('port', 4170), app = opt('app'), pics = opt('pics'), mode = opt('mode', 'tdm');
const [w, h] = opt('size', '1280x720').split('x').map(Number);
const gun = flag('gun'), ads = flag('ads'), stats = flag('stats');
const map = args.shift(), out = resolve(opt('out', `tests/browser/out/shots/${map}`));
// places given on the command line stand alone, or beside the listed ones named with --only
const own = Object.fromEntries(args.map((a) => a.split('=')));
const places = args.length && !only ? own : { ...JSON.parse(readFileSync(join(here, 'places.json'), 'utf8'))[map], ...own };
if (only) only.push(...Object.keys(own));
mkdirSync(out, { recursive: true });
const { page, close } = await openMap({ map, mode, variant: variants[0] || undefined, quality, port, app, size: [w, h], gun, ads, pics });
let code = 0, at = variants[0];
try {
  await page.evaluate(() => {
    window.__run(false);
    window.__frontline.stage.scene.getEngine().getDeltaTime = () => 16;
  });
  for (const [name, v, weather] of variants.flatMap((w) => Object.entries(places).filter(([n]) => !only || only.includes(n)).map(([n, v]) => [variants.length > 1 ? `${w}-${n}` : n, v, w]))) {
    if (weather !== at) {
      at = weather;
      await page.evaluate((w) => window.__frontline.stage.setVariant(w), weather);
    }
    const ok = await page.evaluate((v) => {
      const map = window.__frontline.stage.map, eye = 1.62;
      const m = /^room:([^#]+)(?:#(\d+))?$/.exec(v);
      if (m) {
        const r = map.rooms.filter((r) => r.theme === m[1])[+(m[2] ?? 0)];
        if (!r) return false;
        const near = map.boxes.filter((b) => !b.noCollide && b.min.x < r.x1 && b.max.x > r.x0 && b.min.z < r.z1 && b.max.z > r.z0 && b.min.y < r.y + 1.8 && b.max.y > r.y + 0.3);
        const cx = (r.x0 + r.x1) / 2, cz = (r.z0 + r.z1) / 2;
        let best = [cx, cz], bd = -1;
        for (let x = r.x0 + 0.45; x < r.x1 - 0.4; x += 0.2) for (let z = r.z0 + 0.45; z < r.z1 - 0.4; z += 0.2) {
          if (near.some((b) => x + 0.36 > b.min.x && x - 0.36 < b.max.x && z + 0.36 > b.min.z && z - 0.36 < b.max.z)) continue;
          const d = Math.hypot(x - cx, z - cz);
          if (d > bd) (bd = d), (best = [x, z]);
        }
        window.__view = { x: best[0], z: best[1], y: r.y + 0.02, yaw: Math.atan2(cx - best[0], cz - best[1]), pitch: 0.12 };
        return true;
      }
      const [x, z, yaw, pitch = 0, y] = v.split(',').map(Number);
      window.__view = { x, z, yaw, pitch, y: y !== undefined ? y - eye : map.terrain ? map.terrain.floorAt(x, z) + 0.02 : 0.02 };
      return true;
    }, v);
    if (!ok) { console.log(name, 'not found'); continue; }
    // software rendering takes seconds a picture: draw no more of them than it needs
    await page.evaluate(async () => {
      const s = window.__frontline.stage, lib = s.mapRenderer.library;
      window.__frame();
      if (lib) await lib.prime(s.scene.activeCamera.globalPosition, 90000);
      for (let i = 0; i < 6; i++) {
        window.__frame();
        await new Promise((r) => setTimeout(r, 30));
        if (i && s.scene.isReady()) break;
      }
      s.atmosphere.settleEye(s.renderer.camera.globalPosition);
      window.__frame();
    });
    await page.waitForTimeout(100);
    await page.screenshot({ path: join(out, `${name}.jpg`), type: 'jpeg', quality: 88, timeout: 90000 });
    const info = stats ? await page.evaluate(async () => {
      const s = window.__frontline.stage, e = s.scene.getEngine();
      const frame = () => (window.__frame(), e._drawCalls.current);
      frame(); const a = frame(), b = frame();
      return `draws ${b - a}, triangles ${Math.round(s.scene.getActiveIndices() / 3000)}k`;
    }) : '';
    console.log(name, info);
  }
} catch (e) {
  console.log('FAILED', e.message);
  code = 1;
}
await close();
process.exit(code);
