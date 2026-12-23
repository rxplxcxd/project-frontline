/**
 * Breaks things on a map and takes pictures of what happens, for judging destruction by eye.
 *
 *   node tools/look/break.mjs <map> <scenes.json> [--out dir] [--variant id] [--quality pc-high]
 *                             [--size 1280x720] [--port 4170] [--app dir] [--only a,b] [--stats]
 *
 * scenes.json: { "<name>": { "view": "x,z,yaw,pitch[,eyeY]", "do": "<js>", "at": [0, 0.3, 2] } }.
 * `do` runs in the page with D = the match's destruction, S = the stage, M = the match,
 * aim() = the point in the middle of the view, fire(point, shots) = the player's gun at a point and
 * hit(point, damage?, penetration?) = one bullet of any strength from the eye, spray(n, step) = the
 * player's gun at a grid of points around the middle of the view. `at` = seconds after
 * it at which a picture is taken; the time between is computed without drawing. `keep: true` = no
 * picture before it. Damage stays from scene to scene. `again: "sync"` shows it anew first, as to
 * somebody who joins later; `again: "match"` starts a new match first.
 */
import { mkdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { again, openMap } from './boot.mjs';

const args = process.argv.slice(2);
const opt = (n, d) => { const i = args.indexOf(`--${n}`); return i < 0 ? d : args.splice(i, 2)[1]; };
const flag = (n) => { const i = args.indexOf(`--${n}`); return i >= 0 && !!args.splice(i, 1); };
const quality = opt('quality', 'pc-high'), variant = opt('variant'), only = opt('only')?.split(','), port = +opt('port', 4170), app = opt('app');
const size = opt('size', '1280x720').split('x').map(Number), stats = flag('stats');
const [map, file] = args, out = resolve(opt('out', `tests/browser/out/break/${map}`)), scenes = JSON.parse(readFileSync(file, 'utf8'));
mkdirSync(out, { recursive: true });
const { page, close } = await openMap({ map, variant, quality, port, app, size });
let code = 0;
try {
  await page.evaluate(() => {
    const F = window.__frontline, S = F.stage, e = S.scene.getEngine();
    window.__run(false);
    e.getDeltaTime = () => window.__dt ?? 16;
    const draw = S.scene.render.bind(S.scene);
    /** Lets time pass; `see` draws every frame, otherwise only the last one is drawn. */
    window.__pass = async (sec, step = 1 / 30, see = false) => {
      const n = Math.max(1, Math.round(sec / step));
      window.__dt = step * 1000;
      for (let i = 0; i < n; i++) {
        S.scene.render = see || i === n - 1 ? draw : () => {};
        window.__frame();
        if (i % 20 === 19) await new Promise((r) => setTimeout(r, 0));
      }
      S.scene.render = draw;
    };
  });
  for (const [name, sc] of Object.entries(scenes)) {
    if (only && !only.includes(name)) continue;
    if (sc.again === 'match') await again(page, { map, variant });
    if (sc.again === 'sync') await page.evaluate(() => {
      const F = window.__frontline, D = F.game.session.match.destruction;
      F.stage.wreck.end();
      F.stage.wreck.begin(D);
    });
    await page.evaluate(async (v) => {
      const F = window.__frontline, S = F.stage, [x, z, yaw, pitch = 0, y] = v.split(',').map(Number), eye = 1.62;
      window.__view = { x, z, yaw, pitch, y: y !== undefined ? y - eye : S.map.terrain ? S.map.terrain.floorAt(x, z) + 0.02 : 0.02 };
      await window.__pass(0.1);
      const lib = S.mapRenderer.library;
      if (lib) await lib.prime(S.scene.activeCamera.globalPosition, 90000);
      // draw until every shader and shadow of the new place is there: two or three pictures as a rule
      for (let i = 0; i < 8; i++) {
        await window.__pass(0.1, 0.05);
        if (i && S.scene.isReady()) break;
      }
      S.atmosphere.settleEye(S.renderer.camera.globalPosition);
      await window.__pass(0.05);
    }, sc.view);
    const shot = async (n) => {
      await page.waitForTimeout(120);
      await page.screenshot({ path: join(out, `${n}.jpg`), type: 'jpeg', quality: 88, timeout: 90000 });
    };
    if (!sc.keep) await shot(`${name}_before`);
    const log = await page.evaluate((code) => {
      const F = window.__frontline, S = F.stage, M = F.game.session.match, D = M.destruction;
      // whoever watches does not get hurt
      const me = F.game.me; me.hp = 1e9;
      const eye = () => ({ x: me.move.pos.x, y: me.move.pos.y + 1.62, z: me.move.pos.z });
      const to = (p) => { const o = eye(), l = Math.hypot(p.x - o.x, p.y - o.y, p.z - o.z); return { x: (p.x - o.x) / l, y: (p.y - o.y) / l, z: (p.z - o.z) / l }; };
      const aim = () => {
        const v = window.__view, c = Math.cos(v.pitch), d = { x: Math.sin(v.yaw) * c, y: -Math.sin(v.pitch), z: Math.cos(v.yaw) * c }, h = D.world.raycast(eye(), d, 200, 2);
        return h?.point ?? { x: v.x + d.x * 10, y: v.y + 1.62 + d.y * 10, z: v.z + d.z * 10 };
      };
      const hit = (p, dmg = 27, pen = 0.55) => {
        const o = eye(), d = to(p), seen = [], h = D.world.raycast(o, d, 200, 3, seen);
        D.begin();
        D.shot(o, d, h?.t ?? 200, h ? [{ box: h.box, point: h.point }] : [], seen.filter((s) => !h || s.t < h.t), dmg, pen);
        D.end('shot', o, d, '');
        return h ? h.box.mat : 'miss';
      };
      const fire = (p, shots = 1) => {
        const w = me.weapons[me.slot ?? 0] ?? me.weapons[0], d = to(p), yaw = me.yaw, pitch = me.pitch, ads = me.adsT;
        for (let i = 0; i < shots; i++) {
          me.yaw = Math.atan2(d.x, d.z); me.pitch = -Math.asin(d.y); me.adsT = 1; w.bloom = 0; w.mag = 30;
          M.fire(me, w);
        }
        me.yaw = yaw; me.pitch = pitch; me.adsT = ads;
      };
      // the gun at a grid of points around the middle of the view, `step` metres apart
      const spray = (n = 8, step = 0.3) => {
        const a = aim(), v = window.__view, r = { x: Math.cos(v.yaw), z: -Math.sin(v.yaw) }, w = Math.ceil(Math.sqrt(n * 1.6)), h = Math.ceil(n / w), flat = Math.abs(v.pitch) > 0.7;
        for (let i = 0; i < n; i++) {
          const x = ((i % w) - (w - 1) / 2 + (Math.floor(i / w) & 1) * 0.4) * step, y = (Math.floor(i / w) - (h - 1) / 2) * step;
          fire({ x: a.x + r.x * x + (flat ? Math.sin(v.yaw) * y : 0), y: a.y + (flat ? 0 : y), z: a.z + r.z * x + (flat ? Math.cos(v.yaw) * y : 0) });
        }
      };
      S.wreck.cost.most = S.wreck.cost.things = 0;
      return String(new Function('D', 'S', 'M', 'F', 'aim', 'hit', 'fire', 'spray', code)(D, S, M, F, aim, hit, fire, spray) ?? '');
    }, sc.do ?? '');
    let t = 0;
    for (const at of sc.at ?? [0.05, 0.4, 3]) {
      await page.evaluate(([s]) => window.__pass(s), [Math.max(0.034, at - t)]);
      t = at;
      await shot(`${name}_${String(at).replace('.', '_')}`);
    }
    const info = await page.evaluate(() => {
      const S = window.__frontline.stage, D = window.__frontline.game.session.match.destruction, w = S.wreck;
      return `states ${D.states.size}, heaps ${D.rubble.size}, debris ${S.debris.count}, slabs ${w.slabs.list.length}, drawn ${w.cost.things} in at most ${w.cost.most.toFixed(1)} ms a frame`;
    });
    console.log(name, log, stats ? info : '');
  }
} catch (e) {
  console.log('FAILED', e.message);
  code = 1;
}
await close();
process.exit(code);
