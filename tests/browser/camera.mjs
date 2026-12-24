/**
 * Camera stability test on Meridian Island: walks, sprints and strafes up and down steep
 * slopes, climbs a staircase, drops off a ledge and slides; looks around on the spot after a blast
 * and after coming back to life. Every rendered frame records the
 * camera's roll and the horizon tilt, read from the view's world-space right vector (so it
 * measures what is on screen, whatever Euler convention the code uses).
 *
 *   npm run build && node tests/browser/camera.mjs
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { lobby } from './lobby.mjs';
import { quietMouse, startPreview } from './preview.mjs';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const here = dirname(fileURLToPath(import.meta.url));
const out = join(here, 'out');
mkdirSync(out, { recursive: true });
const results = [];
const check = (name, ok, detail = '') => {
  results.push({ name, ok: !!ok, detail: String(detail) });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`);
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const DEG = 180 / Math.PI;
/** Roll allowed while moving (≈ 0.75°); the hard cap in code is 2.6° and only a slide uses it. */
const MOVE_TILT = 0.013;

let preview = null;
let url = process.env.URL;
if (!url) {
  preview = await startPreview(4187, process.env.APP);
  url = preview.url;
}
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
const page = await ctx.newPage();
await quietMouse(page);
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
const shot = (name) => page.screenshot({ path: join(out, `camera-${name}.jpg`), type: 'jpeg', quality: 84 });

/** Places the player at (x, z) on the ground (or at `y`), facing `yaw`, level. */
const standAt = (x, z, yaw, y = null) =>
  page.evaluate(([x, z, yaw, y]) => {
    const g = window.__frontline.game;
    const t = g.session.map.terrain;
    const p = g.me.move.pos;
    p.x = x;
    p.z = z;
    p.y = (y ?? t.floorAt(x, z)) + 0.05;
    g.me.move.vel.x = g.me.move.vel.y = g.me.move.vel.z = 0;
    g.yaw = yaw;
    g.pitch = 0;
  }, [x, z, yaw, y]);

/**
 * Holds `buttons` for `ms`, sampling every rendered frame. `turn` rad/s turns the view meanwhile.
 * Returns the largest |roll| and |horizon tilt|, the height range, and the frame count.
 */
const drive = (buttons, ms, turn = 0, tap = null, place = null) =>
  page.evaluate(async ([buttons, ms, turn, tap, place]) => {
    const g = window.__frontline.game;
    const st = window.__frontline.stage;
    const cam = st.renderer.camera;
    const V = cam.position.constructor;
    const inp = g.input;
    const orig = inp.poll.bind(inp);
    // `tap` = [ms, buttons]: extra buttons for one poll once that much time has passed
    const t0 = performance.now();
    let tapped = false;
    inp.poll = () => {
      const b = { ...orig(), ...buttons };
      if (tap && !tapped && performance.now() - t0 >= tap[0]) {
        Object.assign(b, tap[1]);
        tapped = true;
      }
      return b;
    };
    const r = { frames: 0, maxRoll: 0, maxTilt: 0, y0: g.me.move.pos.y, y1: g.me.move.pos.y, dip: 0, ground: 0, slid: 0, lastRoll: 0, lastTilt: 0 };
    // the camera motion's own output, every update (frames are few under software rendering)
    const mu = g.motion.update.bind(g.motion);
    g.motion.update = (i) => {
      const o = mu(i);
      r.dip = Math.min(r.dip, o.y);
      if (i.land > 0) r.land = Math.max(r.land ?? 0, i.land);
      r.updates = (r.updates ?? 0) + 1;
      return o;
    };
    let last = performance.now();
    const obs = st.renderer.scene.onAfterRenderObservable.add(() => {
      const now = performance.now();
      if (turn) g.yaw += (turn * (now - last)) / 1000;
      last = now;
      const right = cam.getDirection(new V(1, 0, 0));
      const tilt = Math.abs(Math.asin(Math.max(-1, Math.min(1, right.y))));
      r.frames++;
      r.maxRoll = Math.max(r.maxRoll, Math.abs(cam.rotation.z));
      r.maxTilt = Math.max(r.maxTilt, tilt);
      r.lastRoll = cam.rotation.z;
      r.lastTilt = tilt;
      r.y1 = g.me.move.pos.y;
      if (g.me.move.onGround) r.ground++;
      if (g.me.move.stance === 2) r.slid++;
    });
    // `place` = [x, y, z]: teleport once the probes are in place (a drop must not land unseen)
    if (place) {
      const p = g.me.move.pos;
      [p.x, p.y, p.z] = place;
      g.me.move.vel.x = g.me.move.vel.y = g.me.move.vel.z = 0;
      r.y0 = p.y;
    }
    // `ms` counts simulated time: a slow software renderer skips simulation, which made a walk
    // up the stairs end halfway. The wall clock only caps the wait.
    const sim0 = g.session.time;
    while ((g.session.time - sim0) * 1000 < ms && performance.now() - t0 < Math.max(20000, ms * 10)) await new Promise((res) => setTimeout(res, 20));
    r.simMs = Math.round((g.session.time - sim0) * 1000);
    st.renderer.scene.onAfterRenderObservable.remove(obs);
    inp.poll = orig;
    g.motion.update = mu;
    return r;
  }, [buttons, ms, turn, tap, place]);

const fmt = (r) => `roll ≤ ${(r.maxRoll * DEG).toFixed(2)}°, horizon ≤ ${(r.maxTilt * DEG).toFixed(2)}°, ${r.frames} frames in ${r.simMs} ms, y ${r.y0.toFixed(1)}→${r.y1.toFixed(1)}`;

try {
  await page.addInitScript(() => {
    if (!localStorage.getItem('frontline.settings.v1')) localStorage.setItem('frontline.settings.v1', JSON.stringify({ map: 'meridian_island', motionPreset: 'realistic', motion: { headBob: 1, moveSway: 1, landing: 1, inertia: 1, weaponSway: 1, shake: 1 } }));
    localStorage.setItem('frontline.profile.v2', JSON.stringify({ name: 'Camera Test', welcomed: true }));
  });
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('.menu', { timeout: 300000 });
  if (await page.$('.modal input[type=text]')) {
    await page.fill('.modal input[type=text]', 'Camera Test');
    await page.click('.modal .btn.primary');
    await sleep(600);
  }
  // the island is what was played last: it is chosen already
  const L = lobby(page);
  await L.go('play');
  await L.deploy();
  await page.waitForFunction(() => window.__frontline.game?.me?.alive && window.__frontline.stage.map.id === 'meridian_island', null, { timeout: 300000 });
  await sleep(2000);
  const preset = await page.evaluate(() => window.__frontline.game.settings.motionPreset);
  check('runs with the Realistic camera preset (strongest motion)', preset === 'realistic', preset);

  // 0. on the spot, before the first step (and with reduced motion, where the roll is zero for good): the roll does not
  // change any more once the blast is over, so a tilt it leaves behind stays
  const still = { headBob: 0, moveSway: 0, landing: 0.2, inertia: 0, weaponSway: 0.35, shake: 0.2 };
  for (const [name, motion] of [['before the first step', null], ['with reduced motion', still]]) {
    await page.evaluate((motion) => {
      const g = window.__frontline.game;
      if (motion) (window.__motion = g.settings.motion), (g.settings.motion = motion), g.motion.reset();
      g.pitch = 0.9;
      g.trauma = 1;
    }, motion);
    await drive({}, 1500);
    await page.evaluate(() => (window.__frontline.game.pitch = 0));
    const after = await drive({}, 2500, 1.6);
    check(`looking around after a blast ${name}: the horizon is level`, after.maxTilt < 1e-3, fmt(after));
  }
  const back = await page.evaluate(async () => {
    const g = window.__frontline.game, m = g.session.match, until = async (f) => { for (let i = 0; i < 1200 && !f(); i++) await new Promise((r) => setTimeout(r, 50)); return f(); };
    g.pitch = 0.6;
    m.kill(g.me, null, 'frag', false, 0, false);
    const died = !g.me.alive;
    await until(() => m.time > g.me.deathTime + 1.6);
    g.me.respawnAt = Math.min(g.me.respawnAt, m.time + 0.2);
    return { died, alive: await until(() => g.me.alive) };
  });
  const fresh = await drive({}, 2500, 1.6);
  check('looking around after coming back to life: the horizon is level', back.died && back.alive && fresh.maxTilt < 1e-3, `${JSON.stringify(back)}, ${fmt(fresh)}`);
  await page.evaluate(() => (window.__frontline.game.settings.motion = window.__motion));

  // 1. steep ground: find the steepest walkable spot near the volcano rim
  const slope = await page.evaluate(() => {
    const t = window.__frontline.game.session.map.terrain;
    let best = null;
    for (let x = 820; x <= 1140; x += 8)
      for (let z = 600; z <= 920; z += 8) {
        const h = t.heightAt(x, z), hx = t.heightAt(x + 2, z), hz = t.heightAt(x, z + 2);
        if (h < t.waterAt(x, z) + 1) continue;
        const g = Math.hypot(hx - h, hz - h) / 2;
        const deg = (Math.atan(g) * 180) / Math.PI;
        if (deg < 40 && (!best || deg > best.deg)) best = { x, z, deg, yaw: Math.atan2(hx - h, hz - h) };
      }
    return best;
  });
  check('found a steep slope to test on', slope && slope.deg > 20, slope ? `${slope.deg.toFixed(1)}° at ${slope.x}, ${slope.z}` : 'none');
  if (slope) {
    await standAt(slope.x, slope.z, slope.yaw);
    await sleep(1500);
    const idle = await drive({}, 1500);
    check('standing on the slope: camera level', idle.maxRoll < 1e-6 && idle.maxTilt < 1e-4, fmt(idle));
    await shot('01-slope-idle');
    const up = await drive({ fwd: 1, right: 0, sprint: true }, 4000);
    check('sprinting up the slope: horizon stays level', up.maxTilt < MOVE_TILT, fmt(up));
    await shot('02-slope-sprint');
    await standAt(slope.x, slope.z, slope.yaw + Math.PI / 2);
    await sleep(800);
    const across = await drive({ fwd: 0.5, right: 1 }, 4000, 0.4);
    check('strafing across the slope while turning: horizon stays level', across.maxTilt < MOVE_TILT, fmt(across));
    await standAt(slope.x, slope.z, slope.yaw + Math.PI);
    await sleep(800);
    const down = await drive({ fwd: 1, sprint: true }, 4000);
    check('sprinting down the slope: horizon stays level', down.maxTilt < MOVE_TILT, fmt(down));
    const settle = await drive({}, 1500);
    check('after stopping the camera returns to exactly level', Math.abs(settle.lastRoll) < 0.001 && settle.lastTilt < 0.001, `roll ${(settle.lastRoll * DEG).toFixed(3)}°, horizon ${(settle.lastTilt * DEG).toFixed(3)}°`);
    await shot('03-slope-settled');
  }

  // 2. a staircase: walk up a straight flight
  const stair = await page.evaluate(() => {
    const m = window.__frontline.game.session.map;
    const s = (m.stairs ?? []).find((s) => !s.entry && s.y1 - s.y0 > 2.5 && s.width >= 1.2);
    if (!s) return null;
    const ax = s.dir === '+x' ? 1 : s.dir === '-x' ? -1 : 0, az = s.dir === '+z' ? 1 : s.dir === '-z' ? -1 : 0;
    return { x: s.x - ax * 0.9, z: s.z - az * 0.9, y: s.y0, yaw: Math.atan2(ax, az), rise: s.y1 - s.y0, run: s.run };
  });
  check('found a staircase', !!stair, stair ? JSON.stringify(stair) : 'none');
  if (stair) {
    await standAt(stair.x, stair.z, stair.yaw, stair.y);
    await sleep(1200);
    const climb = await drive({ fwd: 1 }, Math.round(((stair.run + 2) / 4) * 1000) + 1500);
    check('walking up stairs: horizon stays level', climb.maxTilt < MOVE_TILT, fmt(climb));
    check('walking up stairs: the player climbed', climb.y1 - climb.y0 > stair.rise * 0.6, `rise ${(climb.y1 - climb.y0).toFixed(2)} of ${stair.rise.toFixed(2)} m`);
    await shot('04-stairs');
  }

  // 3. a drop: fall 5 m onto flat ground, landing compresses the camera but never tilts it
  const flat = await page.evaluate(() => {
    const t = window.__frontline.game.session.map.terrain;
    for (let x = -60; x <= 60; x += 6)
      for (let z = -260; z <= -180; z += 6) {
        const h = t.heightAt(x, z);
        if (h > t.waterAt(x, z) + 1 && Math.abs(t.heightAt(x + 2, z) - h) < 0.1 && Math.abs(t.heightAt(x, z + 2) - h) < 0.1) return { x, z, y: t.floorAt(x, z) };
      }
    return null;
  });
  if (flat) {
    await standAt(flat.x, flat.z, 0.3);
    await sleep(1500);
    const fall = await drive({}, 3000, 0, null, [flat.x, flat.y + 5.05, flat.z]);
    check('5 m drop: lands and the camera dips', fall.ground > 0 && fall.dip < -0.05 && fall.dip >= -0.25, `dip ${(fall.dip * 100).toFixed(1)} cm at ${fall.land?.toFixed(1)} m/s (${fall.updates} updates), ${fmt(fall)}`);
    check('5 m drop: horizon stays level', fall.maxTilt < MOVE_TILT, fmt(fall));
    // jump repeatedly while running and turning
    const hop = await drive({ fwd: 1, sprint: true, jump: true }, 4000, 0.8);
    check('running jumps while turning: horizon stays level', hop.maxTilt < MOVE_TILT, fmt(hop));
    // slide: the one deliberate lean, then back upright
    await standAt(flat.x, flat.z, 0.3);
    await sleep(500);
    const slide = await drive({ fwd: 1, sprint: true }, 2600, 0, [1500, { crouchTap: true }]);
    const after = await drive({}, 400, 0, [0, { jumpTap: true, jump: true }]).then(() => drive({}, 1600));
    check('slide lean stays within the 2.6° cap and recovers', slide.slid > 0 && slide.maxTilt <= 0.0455 && after.lastTilt < 0.001, `slid ${slide.slid} frames, lean ≤ ${(slide.maxTilt * DEG).toFixed(2)}°, after ${(after.lastTilt * DEG).toFixed(3)}°`);
  }

  // 4. third person: never any roll
  await page.evaluate(() => {
    const g = window.__frontline.game;
    g.perspective = 'tpp';
  });
  if (slope) await standAt(slope.x, slope.z, slope.yaw);
  await sleep(800);
  const tpp = await drive({ fwd: 1, right: 0.6, sprint: true }, 3000, 0.5);
  check('third person on the slope: zero roll', tpp.maxRoll === 0 && tpp.maxTilt < 1e-4, fmt(tpp));
  await shot('05-tpp-slope');
  check('no page errors', errors.length === 0, errors.slice(0, 3).join(' | '));
} catch (e) {
  check('camera test ran to the end', false, e.message);
  await shot('error').catch(() => {});
} finally {
  writeFileSync(join(out, 'camera-results.json'), JSON.stringify(results, null, 2));
  await browser.close();
  preview?.stop();
  const failed = results.filter((r) => !r.ok).length;
  console.log(`\n${results.length - failed}/${results.length} passed`);
  process.exit(failed ? 1 : 0);
}
