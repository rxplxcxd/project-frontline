/**
 * The game's people from close by, in a map's own light: a row of them with a side, an outfit, a weapon and
 * a pose, looked at from wherever one likes.
 *
 *   node tools/look/figures.mjs [--map blackwater] [--variant overcast_day] [--at x,y,z] [--facing 1.571] [--gap 1] [--crew pmpd:0:kv7,dockside:2:m12:camo_gold]
 *                               [--quality pc-high] [--size 1280x720] [--port 4175] [--app dir] [--out dir] shot …
 *
 * A shot is <name>=<pose>|<camera>[|<facing>[|<crew>]]: the pose as an object with fields of RigState (engine/characters.ts), `{}` for standing
 * at ease, plus `for`: how many seconds they do that before the picture is taken (3); the camera as dx,dy,dz,tx,ty,tz[,fov] in metres
 * from the middle of the row; the facing in radians, 0 is north; the crew as above, as many as stand there. `--at none`: where the match begins; `--at sun`: the
 * first open place with the sun on it (said in the output). A fifth part of a picture is js run before it (`S` the stage, `rigs` the
 * figures), to try something out; what it returns is said. `--side 2048`: how fine
 * their pictures are (as in a match without it).
 */
import { mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { openMap } from './boot.mjs';

const args = process.argv.slice(2);
const opt = (n, d) => { const i = args.indexOf(`--${n}`); return i < 0 ? d : args.splice(i, 2)[1]; };
const map = opt('map', 'blackwater'), variant = opt('variant', 'overcast_day'), at = opt('at', 'sun'), facing = +opt('facing', Math.PI / 2), gap = +opt('gap', 1);
const crew = opt('crew', 'pmpd:0:kv7,aegis:1:vx9,northstar:2:m12,dockside:0:sr3,atlas:1:lr50,hct:2:p9').split(',').map((c) => c.split(':'));
const quality = opt('quality', 'pc-high'), size = opt('size', '1280x720').split('x').map(Number), port = +opt('port', 4175), app = opt('app'), out = resolve(opt('out', 'tests/browser/out/figures'));
const wait = +opt('wait', 1500), finer = +opt('side', quality.startsWith('mobile') || quality === 'pc-performance' ? 0 : 1024);
mkdirSync(out, { recursive: true });
const { page, close } = await openMap({ map, variant, quality, port, app, size });
let code = 0;
try {
  await page.evaluate(async ([at, facing, gap, crew, finer]) => {
    const F = window.__frontline, S = F.stage, g = F.game, cam = S.renderer.camera, V = cam.position.constructor;
    const me = g.me.move.pos, o = Array.isArray(at) ? new V(...at) : new V(me.x, me.y, me.z);
    if (at === 'sun') {
      // room for the row, five metres ahead of it and two behind (a fence is in the way too), one floor, and nothing between there and the sun
      const w = S.world, to = S.atmosphere.moon.direction.scale(-1).normalize(), row = [Math.cos(facing), -Math.sin(facing)], ahead = [Math.sin(facing), Math.cos(facing)], half = ((crew.length - 1) / 2) * gap + 0.3;
      const ray = (x, y, z, dx, dy, dz, far, skip) => !w.raycast({ x, y, z }, { x: dx, y: dy, z: dz }, far, skip);
      const open = (x, y, z) => [-1, -0.5, 0, 0.5, 1].every((k) => {
        const px = x + row[0] * half * k, pz = z + row[1] * half * k, floor = w.groundHeight(px, pz, y + 0.5, 1);
        return floor !== null && Math.abs(floor - y) < 0.05 && [0.6, 1.4].every((h) => ray(px, y + h, pz, ahead[0], 0, ahead[1], 5) && ray(px, y + h, pz, -ahead[0], 0, -ahead[1], 2)) && ray(px, y + 0.3, pz, to.x, to.y, to.z, 300, 3) && ray(px, y + 1, pz, 0, 1, 0, 60, 3);
      });
      let found = false;
      search: for (let r = 0; r < 140; r += 2)
        for (let i = 0; i < Math.max(1, r * 3); i++) {
          const a = (i / Math.max(1, r * 3)) * 6.2832, x = me.x + Math.sin(a) * r, z = me.z + Math.cos(a) * r, y = w.groundHeight(x, z, me.y + 0.6, 1.5);
          if (y === null || !open(x, y, z)) continue;
          o.set(x, y, z);
          found = true;
          break search;
        }
      if (!found) throw new Error('no open place with the sun on it from here: say where with --at x,y,z');
      window.__sun = [o.x, o.y, o.z, to.x, to.y, to.z].map((v) => +v.toFixed(2));
    }
    // the player and everybody else are out of the way
    window.__view = { x: o.x, y: -300, z: o.z, yaw: 0, pitch: 0 };
    await Promise.all(crew.map(([side, look]) => S.people.want(`${side}_${look ?? 0}`, finer)));
    const rigs = crew.map(([side, look, gun, camo], i) => {
      const r = S.factory.figure(`fig${i}`, `${side}_${look ?? 0}`);
      r.setWeapon(gun ?? 'kv7', camo ? S.camo(camo) : null);
      S.fine.want(gun ?? 'kv7');
      return r;
    });
    window.__crew = async (list) => {
      await Promise.all(list.map(([side, look]) => S.people.want(`${side}_${look ?? 0}`, finer)));
      list.forEach(([side, look, gun, camo], i) => {
        S.factory.dress(rigs[i], `${side}_${look ?? 0}`);
        rigs[i].setWeapon(gun ?? 'kv7', camo ? S.camo(camo) : null);
        S.fine.want(gun ?? 'kv7');
      });
      await Promise.all([S.fine.settled(), S.people.settled()]);
    };
    const L = (window.__look = { pose: {}, cam: [0, 1.4, 3, 0, 1.1, 0], facing, rigs, left: 1 });
    S.scene.onBeforeRenderObservable.add(() => {
      const c = L.cam, side = [Math.cos(L.facing), -Math.sin(L.facing)], { v, look, ...pose } = L.pose;
      // the camera first: how far away it is decides which body a figure shows
      cam.position.set(o.x + c[0], o.y + c[1], o.z + c[2]);
      cam.setTarget(new V(o.x + c[3], o.y + c[4], o.z + c[5]));
      cam.fov = c[6] ?? 0.9;
      cam.computeWorldMatrix(true);
      const place = rigs.map((_, i) => (i - (rigs.length - 1) / 2) * gap).map((k) => new V(o.x + side[0] * k, o.y, o.z + side[1] * k));
      // time runs on its own here: a few pictures in all are enough, however long the pose takes
      for (; L.left > 0; L.left -= 1 / 30)
        rigs.forEach((r, i) => r.update({ pos: place[i], yaw: L.facing, pitch: 0.03, vel: v ? new V(...v) : new V(0, 0, 0), onGround: true, stance: 0, sprinting: false, ads: 0, reloading: false, reloadT: 0, alive: true, mantle: false, fireKick: 0, swapT: 0, ...pose, ...(look ? { look: new V(o.x + look[0], o.y + look[1], o.z + look[2]) } : {}) }, 1 / 30));
      rigs.forEach((r, i) => r.setTint(S.sampleLight(new V(place[i].x, place[i].y + 1.2, place[i].z))));
      S.contact.begin();
      rigs.forEach((r) => S.contact.add(r, S.world, cam.position));
      S.contact.end();
    });
  }, [at === 'none' ? null : at === 'sun' ? at : at.split(',').map(Number), facing, gap, crew, finer]);
  if (at === 'sun') console.log('stands at', await page.evaluate(() => window.__sun.join(' ')));
  await page.evaluate(() => Promise.all([window.__frontline.stage.fine.settled(), window.__frontline.stage.people.settled()]).then(() => {}));
  for (const s of args) {
    const name = s.slice(0, s.indexOf('=')), [pose, cam, face, who, js] = s.slice(s.indexOf('=') + 1).split('|');
    if (who) await page.evaluate((list) => window.__crew(list), who.split(',').map((c) => c.split(':')));
    await page.evaluate(([pose, cam, face]) => {
      const L = window.__look;
      L.pose = (0, eval)(`(${pose || '{}'})`);
      L.cam = cam.split(',').map(Number);
      if (face) L.facing = Number(face);
      L.left = L.pose.for ?? 3;
    }, [pose, cam, face]);
    if (js) console.log(name, JSON.stringify(await page.evaluate((code) => new Function('S', 'rigs', code)(window.__frontline.stage, window.__look.rigs), js)));
    await page.waitForTimeout(wait);
    await page.screenshot({ path: join(out, `${name}.png`), timeout: 240000 });
    console.log(name);
  }
} catch (e) {
  console.log('stopped:', e.message);
  code = 1;
} finally {
  await close();
}
process.exit(code);
