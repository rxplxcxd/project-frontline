/**
 * Pictures out of a scene that is played in the finished game, at given moments.
 *   node tools/look/moment.mjs <map> --app <dir> --out <dir> [--variant id] [--size 1280x720] [--port 4172] [--gun kv7] "<name>=<x,y,z,yaw,pitch>|<acts>|<t,t,…>" …
 * Acts: rows `[from, to, {button: true, …}]` of the buttons of game/input.ts (fwd, jumpTap, proneTap, crouchHeld, sprint, …; seconds), as a JS list.
 */
import { mkdirSync } from 'node:fs';
import { openMap } from './boot.mjs';

const argv = process.argv.slice(2), opt = (n, d) => { const i = argv.indexOf(`--${n}`); return i < 0 ? d : argv.splice(i, 2)[1]; };
const app = opt('app', 'apps/game-client'), out = opt('out', '.'), size = opt('size', '1280x720').split('x').map(Number), port = +opt('port', '4172'), variant = opt('variant'), gun = opt('gun', 'kv7'), [map, ...scenes] = argv;
mkdirSync(out, { recursive: true });
const { page, close } = await openMap({ map, variant, port, app, size, gun: true });
try {
  await page.evaluate(() => {
    let T = performance.now();
    performance.now = () => T;
    window.__run(false);
    const engine = window.__frontline.stage.scene.getEngine();
    window.__tick = (s) => { T += s * 1000; engine.getDeltaTime = () => s * 1000; window.__frame(); };
  });
  for (const scene of scenes) {
    const [name, rest] = [scene.slice(0, scene.indexOf('=')), scene.slice(scene.indexOf('=') + 1)], [at, acts, times] = rest.split('|'), [x, y, z, yaw, pitch = 0] = at.split(',').map(Number);
    const wants = times.split(',').map(Number);
    await page.evaluate(({ x, y, z, yaw, pitch, gun }) => {
      const g = window.__frontline.game, me = g.me;
      window.__view = null;
      Object.assign(me.move, { slideT: 0, slideCd: 0, stance: 0, height: 1.8, eye: 1.62, eyeV: 0, onGround: true, sprinting: false, zip: null, ladder: false, mantle: null });
      Object.assign(me.move.pos, { x, y, z });
      Object.assign(me.move.vel, { x: 0, y: 0, z: 0 });
      Object.assign(g, { yaw, pitch });
      Object.assign(me, { yaw, pitch, hp: 100 });
      const i = me.weapons.findIndex((w) => w.id === gun);
      if (i >= 0) me.current = g.slot = i;
      window.__btn = {};
      window.__t = 0;
      for (let k = 0; k < 3; k++) window.__tick(1 / 30);
    }, { x, y, z, yaw, pitch, gun });
    for (const [i, t] of wants.entries()) {
      const s = await page.evaluate(({ t, acts }) => {
        const A = (0, eval)(acts);
        while (window.__t < t - 1e-6) {
          window.__t += 1 / 30;
          window.__btn = Object.assign({}, ...A.filter(([a, b]) => window.__t > a - 1e-6 && window.__t < b - 1e-6).map((r) => r[2]));
          window.__tick(1 / 30);
        }
        const m = window.__frontline.game.me.move;
        return [m.pos.x, m.pos.y, m.pos.z].map((v) => v.toFixed(2)).join(' ') + (m.ladder ? ' ladder' : '') + (m.zip ? ' zip' : '') + (m.mantle ? ' over' : '') + ` stance ${m.stance}`;
      }, { t, acts });
      await page.screenshot({ path: `${out}/${name}${wants.length > 1 ? `-${i + 1}` : ''}.png`, timeout: 120000 });
      console.log(`${name} ${t}: ${s}`);
    }
  }
} finally {
  await close();
}
