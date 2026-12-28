/**
 * Weapon handling in the finished game: does what one sees, how one moves and what one hits belong together, at every frame rate?
 *
 *   npm run build && node tests/browser/handling.mjs [--only=guns,moves,times,views,breath,strain,pad,flick,items,body,zoom,phone,pictures] [--table]
 *
 * The real game runs here with a clock of the test's own: a second is cut into exactly 30, 60 or 120 pictures (or into uneven ones), whatever
 * this machine manages. Everything happens as in a match, only the graphics card is spared most of the drawing. Keys, mouse, fingers and a
 * controller are played as a player would. Every picture notes where the camera is and where the weapon in it really points, read from the
 * drawn weapon itself and not from the numbers the game keeps about it; every shot is held against that.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { quietMouse, startPreview } from './preview.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const out = join(dirname(fileURLToPath(import.meta.url)), 'out');
mkdirSync(out, { recursive: true });
const arg = (n) => process.argv.find((a) => a.startsWith(`--${n}`))?.split('=')[1];
const ONLY = arg('only')?.split(','), TABLE = process.argv.includes('--table'), DEG = Math.PI / 180;
const want = (n) => !ONLY || ONLY.includes(n);
const results = [];
const check = (name, ok, detail = '') => {
  results.push({ name, ok: !!ok, detail: String(detail) });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`);
};

/** Runs before anything else in the page: a clock, a graphics card that can be spared, a controller, dice that can be loaded. */
const before = () => {
  const real = performance.now.bind(performance), raf = window.requestAnimationFrame.bind(window), caf = window.cancelAnimationFrame.bind(window), dice = Math.random;
  let now = null, id = 1e9, seed = 0;
  const due = new Map();
  performance.now = () => now ?? real();
  window.requestAnimationFrame = (f) => (now === null ? raf(f) : (due.set(++id, f), id));
  window.cancelAnimationFrame = (i) => void (due.delete(i) || caf(i));
  Math.random = () => (seed ? (seed = (seed * 48271) % 2147483647) / 2147483647 : dice());
  const P = WebGL2RenderingContext.prototype;
  window.__dry = false;
  for (const k of ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced', 'clear']) {
    const f = P[k];
    P[k] = function (...a) { if (!window.__dry) f.apply(this, a); };
  }
  window.__clock = {
    hold() { now ??= real(); },
    get waiting() { return due.size; },
    tick(ms) {
      now += ms;
      const all = [...due.values()];
      due.clear();
      for (const f of all) f(now);
    },
  };
  window.__dice = (s) => (seed = s);
  const pad = { id: 'Test pad (STANDARD GAMEPAD)', index: 0, connected: false, mapping: 'standard', timestamp: 0, axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, touched: false, value: 0 })) };
  window.__pad = pad;
  navigator.getGamepads = () => [pad.connected ? pad : null, null, null, null];
  window.__touches = 0;
  for (const t of ['touchstart', 'touchmove', 'touchend']) window.addEventListener(t, () => window.__touches++, { capture: true, passive: true });
};

/** What the page can do for the test, once a match runs. */
const helpers = () => {
  const F = window.__frontline, G = F.game, S = G.session, M = S.match, st = F.stage, vm = st.viewmodel, cam = st.renderer.camera, V = cam.position.constructor, T = window.__clock, H = (window.__H = {});
  // most pictures are only worked out, not drawn: the match, the camera and the weapon are all this is about
  const scene = st.renderer.scene, draw = scene.render.bind(scene);
  scene.render = (...a) => (window.__dry ? void (cam.getViewMatrix(true), vm.root.computeWorldMatrix(true)) : draw(...a));
  const v3 = (v) => [v.x, v.y, v.z], dir = (m, x, y, z) => v3(V.TransformNormal(new V(x, y, z), m)), at = (m, p) => v3(V.TransformCoordinates(p, m));
  // the scenes together last longer than a match
  M.timeLimit = 1e9;
  H.me = () => G.me;
  /** Keeps how the picture just drawn sees the world; the answer turns a place into a place on the screen. `deg`: what a pixel is worth there. */
  H.eye = () => {
    cam.getViewMatrix(true);
    cam.getProjectionMatrix(true);
    const m = cam.getViewMatrix().multiply(cam.getProjectionMatrix()), w = innerWidth, h = innerHeight, wide = Math.atan(1 / m.m[0]) * 2;
    return ([x, y, z]) => { const v = V.TransformCoordinates(new V(x, y, z), m); return { x: (v.x * 0.5 + 0.5) * w, y: (0.5 - v.y * 0.5) * h, deg: (Math.tan(wide / 2) * 2 / w) * 57.296 }; };
  };
  const shots = [];
  let pictures = [], asked = null, strain = null;
  const seen = G.onEvent.bind(G), step = S.update.bind(S);
  S.update = (dt, inp) => {
    if (inp.at) asked = v3(inp.at);
    step(dt, inp);
  };
  G.onEvent = (e) => {
    if (e.t === 'shot' && e.id === S.localId) shots.push({ k: pictures.length, t: S.time, from: v3(e.o), to: v3(e.e[0]), at: asked, yaw: G.yaw, pitch: G.pitch, ads: G.me.adsT, eye: G.me.move.eye });
    seen(e);
  };
  // what is done with things in the hands: their sounds, what falls, grenades that leave, and where the line on the screen says they go
  const deeds = { cues: [], falls: [], arc: null, thrown: [] }, fx = st.gearFx, cue = vm.onCue, fall = vm.onFall, away = fx.throw.bind(fx), line = fx.showArc.bind(fx);
  vm.onCue = (key, ...a) => { deeds.cues.push([pictures.length, key]); cue(key, ...a); };
  vm.onFall = (what, ...a) => { deeds.falls.push([pictures.length, a[3]]); fall(what, ...a); };
  fx.throw = (pid, kind, by, ...a) => { if (by === S.localId) deeds.thrown.push({ k: pictures.length, pid, kind, arc: deeds.arc }); away(pid, kind, by, ...a); };
  fx.showArc = (path, near) => { if (path) deeds.arc = path.map(v3); line(path, near); };
  /** What the hands have to do with in the picture just drawn. */
  H.items = () => {
    const me = G.me, g = me.gear, held = [...vm.gear.things.values()].filter((t) => t.node.isEnabled(false)).map((t) => t.node), last = deeds.thrown.at(-1), f = last && fx.flying.get(last.pid);
    return {
      held: held.map((n) => n.name.replace('vm_', '')), use: g.use?.item ?? g.ready?.item ?? null, hp: me.hp, armor: g.armor, count: { ...g.count }, until: me.equipEnd,
      things: held.map((n) => at(n.computeWorldMatrix(true), V.ZeroReadOnly)), fly: f && f.node.isEnabled(false) ? v3(f.node.position) : null, true: f ? v3(f.p.pos) : null,
    };
  };
  H.deeds = () => ({ ...deeds });
  /** Where the eye and the weapon are in the picture just drawn. */
  H.look = () => {
    cam.computeWorldMatrix(true);
    const c = cam.getWorldMatrix(), own = S.own, me = G.me, tpp = G.perspective === 'tpp';
    vm.gun.computeWorldMatrix(true);
    // what a lit sight draws is read from what its glass is told to draw
    const g = vm.gun.getWorldMatrix(), sight = vm.view.clone(), mark = vm.glass.fitted ? vm.glass.panes[0].axis : null;
    if (vm.glass.fitted && vm.glass.on() === vm.boltNode) sight.addInPlace(vm.boltNode.position);
    return {
      eye: v3(cam.globalPosition), cam: v3(cam.globalPosition), ahead: dir(c, 0, 0, 1), right: dir(c, 1, 0, 0), up: dir(c, 0, 1, 0), yaw: G.yaw, pitch: G.pitch, bore: dir(g, 0, 0, 1), mark: mark && [mark.x, mark.y], sight: at(g, sight), muzzle: at(g, vm.muzzle),
      ads: own.ads, loading: vm.loading, slip: own.time >= me.weapons[me.current].slipFrom && own.time < me.weapons[me.current].slipTo, body: [me.body.effort, me.body.stress, me.body.cold], breaths: vm.motion.breaths, busy: me.weapons[me.current].reloading, vis: G.visAds, hidden: vm.hidden, scoped: vm.scope.running, by: vm.near ? 1 : vm.by, glass: vm.scope.running ? (vm.scope.follow(), Array.from(vm.scope.cam.getTransformationMatrix().m)) : null, roll: cam.rotation.z, time: own.time, tpp, pos: v3(S.renderPos(S.localId, { x: 0, y: 0, z: 0 })), eyes: own.eye, stance: me.move.stance, ground: me.move.onGround, fov: cam.fov, sprint: me.move.sprinting, eyeH: own.eye, stance: me.move.stance, on: G.grasps.out ? Math.max(G.grasps.out.L.on, G.grasps.out.R.on) : 0, over: me.move.mantle ? 'over' : me.move.ladder ? 'ladder' : me.move.zip ? 'zip' : '', gun: me.weapons[me.current].id, drawn: vm.meshes[0]?.uniqueId ?? 0, ready: me.equipEnd,
    };
  };
  H.tick = (ms) => {
    // somebody who stays out of breath, afraid or cold for the whole scene
    if (strain) Object.assign(G.me.body, strain, { tense: S.time + 9 });
    T.tick(ms);
    pictures.push(H.look());
    if (H.track) Object.assign(pictures.at(-1), H.items());
    return pictures.length;
  };
  const send = (type, o, to = window) => to.dispatchEvent(type.startsWith('key') ? new KeyboardEvent(type, { code: o, bubbles: true, cancelable: true }) : new MouseEvent(type, { ...o, bubbles: true, cancelable: true }));
  const pad = window.__pad;
  H.key = (code, down) => {
    if (code.startsWith('Pad')) {
      pad.connected = true;
      pad.timestamp++;
      pad.buttons[+code.slice(3)] = { pressed: !!down, touched: !!down, value: down ? 1 : 0 };
    } else if (code.startsWith('Axis')) {
      pad.connected = true;
      pad.timestamp++;
      pad.axes[+code.slice(4)] = +down || 0;
    } else button(code, down);
  };
  const button = (code, down) => (code.startsWith('Mouse') ? send(down ? 'mousedown' : 'mouseup', { button: +code[5] }, down ? st.renderer.engine.getRenderingCanvas() : window) : send(down ? 'keydown' : 'keyup', code));
  /** Turns by an angle (rad), as a mouse does that reports in the pace of the pictures. It counts in whole steps; what is left over comes with the next. */
  const left = [0, 0];
  H.mouse = (yaw, pitch) => {
    const s = G.settings, k = 0.0022 * s.sens;
    left[0] += yaw / (k * s.sensX);
    left[1] += pitch / (k * s.sensY);
    const x = Math.round(left[0]), y = Math.round(left[1]);
    left[0] -= x;
    left[1] -= y;
    if (x || y) send('mousemove', { movementX: x, movementY: y });
  };
  /** Puts the player down at rest, with a full weapon and as if nothing had happened before. */
  H.start = ({ x, y, z, yaw = 0, pitch = 0, gun = null, parts = {}, spread = 0, tpp = false, kick = 1, body = null, keep = false, slips, items = null, hp = 100 }) => {
    const me = G.me;
    G.input.keys.clear();
    G.input.pressed.clear();
    if (gun) {
      const slot = gun === 'p9' ? 1 : 0;
      M.setLoadout(S.localId, slot ? 'kv7' : gun, 'p9', { [gun]: parts }, undefined);
      M.spawn(me);
      for (const e of S.drainEvents()) G.onEvent(e);
      G.slot = me.current = slot;
    }
    Object.assign(me.move, { mantle: null, slideT: 0, slideCd: 0, stance: 0, height: 1.8, eye: 1.62, eyeV: 0, onGround: true, sprinting: false, zip: null, ladder: false });
    Object.assign(me.move.pos, { x, y, z });
    Object.assign(me.move.vel, { x: 0, y: 0, z: 0 });
    Object.assign(me, { hp: 100, alive: true, adsT: 0, equipEnd: 0, sprintEnd: -9, protectUntil: 0, yaw, pitch });
    for (const w of me.weapons) {
      const d = w.def;
      Object.assign(w, { mag: d.magSize, reserve: 400, reloading: false, nextFire: 0, bloom: 0, triggerHeld: false, pull: 0, lack: 0 });
      if (!spread) d.spread = { hip: 0, ads: 0, moveAdd: 0, airAdd: 0, perShot: 0, maxBloom: 0, recovery: 10 };
      if (!kick) d.recoil = { ...d.recoil, vertical: 0, horizontal: 0 };
    }
    H.track = !!items;
    if (items) {
      Object.assign(me, { hp, lastDamageTime: S.time + 99 });
      Object.assign(me.gear, { use: null, ready: null, armor: 0, boostUntil: -1 });
      for (const k of Object.keys(me.gear.count)) me.gear.count[k] = items[k] ?? 0;
      // nothing of the scene before goes off here
      M.gear.thrown.length = 0;
      fx.clear();
      G.inHand.reset();
      vm.gear.clear();
      Object.assign(deeds, { cues: [], falls: [], arc: null, thrown: [] });
    }
    G.perspective = tpp ? 'tpp' : 'fpp';
    G.yaw = yaw;
    G.pitch = pitch;
    G.turned.clear();
    G.applyLocalWeapon(me);
    if (gun && !!(parts.optic || me.weapons[me.current].def.scope) !== vm.glass.fitted) throw new Error(`${gun}: the sight asked for is not on the weapon`);
    // nobody brings anything along from the scene before; `body` is how one starts, `keep` that it stays so
    const fresh = { effort: 0, stress: 0, cold: 0, ...body };
    Object.assign(me.body, fresh, { tense: S.time + (body ? 2.5 : 0), passed: 0, slipped: -99, looked: 0 });
    Object.assign(G.signs.body, fresh);
    strain = keep ? fresh : null;
    M.cfg.slips = slips;
    G.climb.reset();
    G.motion.reset();
    G.motion.s = 0;
    vm.motion.rest();
    vm.postures.clear();
    G.grasps.reset();
    Object.assign(vm.motion, { t: 0, lungs: 0.6, drift: 0 });
    Object.assign(G.breath, { air: 1, steady: 0, spent: false });
    Object.assign(G, { eyeY: NaN, trauma: 0, inspectT: 0, meleeT: 0, prevSprint: false });
    G.aim.reset();
    G.stance.reset();
    G.input.resetToggles();
    S.acc = 0;
    window.__dice(4711);
  };
  H.fresh = () => {
    Object.assign(deeds, { cues: [], falls: [], arc: null, thrown: [] });
    pictures = [];
    shots.length = 0;
  };
  H.taken = () => ({ pictures, shots: [...shots], ...(H.track ? H.deeds() : {}) });
  /**
   * Plays a scene: `acts` [[second, key, down], …] and `turns` [[from, to, yaw per s, pitch per s], …]. `pace`: pictures a second, or a list of
   * their lengths that repeats. `rest`: seconds before it starts. In one go with `play`, or `begin`, then `go` up to one moment after the other.
   */
  let now = null;
  H.begin = ({ start, acts = [], turns = [], secs, pace, rest = 0.4 }) => {
    left.fill(0);
    H.start(start);
    for (let t = 0; t < rest; t += 1 / 60) H.tick(1000 / 60);
    // what is measured is what is asked for
    const held = G.me.weapons[G.me.current].id;
    if (vm.weapon !== held) throw new Error(`the hands hold the ${vm.weapon}, not the ${held}`);
    H.fresh();
    Object.assign(vm.motion, { t: 0, lungs: 0.6, drift: 0 });
    S.acc = 0;
    window.__dice(4711);
    now = { t: 0, k: 0, times: [], acts, list: [...acts].sort((a, b) => a[0] - b[0]), turns, secs, len: Array.isArray(pace) ? (k) => pace[k % pace.length] : () => 1 / pace };
  };
  H.go = (until) => {
    const q = now;
    while (q.t < until - 1e-6) {
      const d = Math.min(q.len(q.k++), q.secs - q.t);
      while (q.list.length && q.list[0][0] <= q.t + 1e-6) { const [, code, down] = q.list.shift(); H.key(code, down); }
      let yaw = 0, pitch = 0;
      for (const [a, b, y, p = 0] of q.turns) { const s = Math.max(0, Math.min(b, q.t + d) - Math.max(a, q.t)); yaw += y * s; pitch += p * s; }
      H.mouse(yaw, pitch);
      q.t += d;
      H.tick(d * 1000);
      q.times.push(q.t);
    }
    return { times: q.times, ...H.taken() };
  };
  H.end = () => {
    for (const [, code] of now.acts) H.key(code, false);
    pad.connected = false;
    G.input.gpPrev = [];
  };
  H.play = (o) => {
    H.begin(o);
    const r = H.go(o.secs);
    H.end();
    return r;
  };
};

// ------------------------------------------------------------------------------------------------------ measuring
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], len = (a) => Math.hypot(...a), unit = (a) => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
/** Angle between two directions, degrees (exact for small ones too). */
const angle = (a, b) => Math.atan2(len(cross(a, b)), dot(a, b)) / DEG;
/** `v` turned the way a player turns: right about the vertical, down about the right hand. */
const turned = (v, yaw, dyaw, dpitch) => {
  const c = Math.cos(dyaw), s = Math.sin(dyaw), w = [v[0] * c + v[2] * s, v[1], -v[0] * s + v[2] * c], y = yaw + dyaw, r = [Math.cos(y), 0, -Math.sin(y)];
  // about r, down + (left-handed axes)
  const cp = Math.cos(dpitch), sp = Math.sin(dpitch), d = dot(r, w), x = cross(r, w);
  return [0, 1, 2].map((i) => w[i] * cp + x[i] * sp + r[i] * d * (1 - cp));
};
/** Where a picture says a shot will go: aimed under the lit mark or along the iron sights, else through the middle (crosshair). Null on the way between the two, and while loading. */
const says = (p) => (p.loading > 0.0005 ? null : p.tpp || p.ads <= 0.0005 ? p.ahead : p.ads < 0.9995 ? null : p.mark ? unit(p.ahead.map((v, i) => v + p.right[i] * p.mark[0] + p.up[i] * p.mark[1])) : p.bore);

/**
 * Holds every shot against the pictures around it.
 * `aim`: from the eye in the picture that shows the shot, how far the point it was meant for lies from where the sights were in the picture before,
 * moved on by nothing but the player's own turn (°). `line`: how far the bullet's own way misses that point (°). `short`: it hit something before.
 */
const judge = ({ pictures, shots }) => shots.map((s) => {
  const a = pictures[s.k - 1], b = pictures[s.k];
  if (!a || !b) return null;
  const sa = says(a);
  if (!sa) return { ...s, between: true };
  if (!s.at) return { ...s, aim: 90, line: 90, miss: 90 };
  const moved = turned(sa, a.yaw, s.yaw - a.yaw, s.pitch - a.pitch), way = sub(s.at, s.from), hit = sub(s.to, s.from);
  // from over the shoulder the line of the crosshair starts at the camera
  const from = b.tpp ? b.cam : b.eye, to = unit(sub(s.at, from)), short = len(way) - len(hit) > 0.02;
  return { ...s, aim: angle(to, moved), line: angle(way, hit), by: a.by, seen: a.glass && Math.hypot(...through(a.glass, s.to)), miss: short ? 0 : angle(unit(sub(s.to, from)), moved), short, dist: len(sub(s.to, from)), aimed: a.ads > 0.9, tpp: b.tpp, scoped: b.scoped };
}).filter(Boolean);
/** Where a point lies in the picture of a magnifying glass (0: under the mark, 1: at its edge). */
const through = (m, [x, y, z]) => { const w = x * m[3] + y * m[7] + z * m[11] + m[15]; return [(x * m[0] + y * m[4] + z * m[8] + m[12]) / w, (x * m[1] + y * m[5] + z * m[9] + m[13]) / w]; };
/** On the mark: within a thirtieth of a degree, or within a centimetre where something is right in front of the player. */
const sits = (x) => { const off = Math.max(x.aim, x.miss); return x.line < 0.01 && (off < 0.03 || off * DEG * x.dist < 0.01); };
/** Aimed through its own sights: how far the eye is off the line of the weapon (mm). */
const offLine = (p) => len(cross(sub(p.sight, p.eye), p.bore)) * 1000;
const max = (a, f = (x) => x) => a.reduce((m, x) => Math.max(m, f(x)), 0);

const run = async () => {
  const preview = await startPreview(+(process.env.PORT ?? 4190), process.env.APP);
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const errors = [];
  const open = async ({ size = [1280, 720], touch = false, sharp = false, settings = {} } = {}) => {
    const ctx = await browser.newContext({ viewport: { width: size[0], height: size[1] }, deviceScaleFactor: 1, ...(touch ? { hasTouch: true, isMobile: true } : {}) });
    const page = await ctx.newPage();
    page.on('pageerror', (e) => errors.push(e.message));
    await quietMouse(page);
    await page.addInitScript(before);
    await page.addInitScript((settings) => {
      localStorage.setItem('frontline.settings.v1', JSON.stringify({ map: 'blackwater', quality: 'pc-high', adaptive: false, tutorialHints: false, ...settings }));
      localStorage.setItem('frontline.profile.v2', JSON.stringify({ name: 'Handling', tutorialDone: true }));
    }, settings);
    await page.goto(preview.url + (sharp ? (preview.url.includes('?') ? '&' : '?') + 'assumeGpu=1' : ''), { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.__frontline?.startMatch, null, { timeout: 240000, polling: 200 });
    await page.evaluate(() => void window.__frontline.startMatch({ mode: 'tdm', difficulty: 'recruit', bots: 0, mixed: false, map: 'blackwater' }));
    await page.waitForFunction(() => window.__frontline.game?.me?.alive, null, { timeout: 280000, polling: 200 });
    await page.evaluate(() => {
      if (window.__frontline.game.isPaused) window.__frontline.game.setPaused(false);
      window.__clock.hold();
    });
    await page.waitForFunction(() => window.__clock.waiting > 0, null, { polling: 50, timeout: 60000 });
    await page.evaluate(helpers);
    return { ctx, page };
  };
  try {
    if (['guns', 'moves', 'times', 'views', 'breath', 'strain', 'pad', 'flick', 'items', 'body', 'zoom'].some(want)) await body({ open });
    if (want('phone')) await phone({ open });
    if (want('pictures')) await pictures({ open });
    check('something was measured', results.length > 0, ONLY?.join(','));
    check('no errors in the page', !errors.length, errors.slice(0, 3).join(' | '));
  } finally {
    writeFileSync(join(out, 'handling-report.json'), JSON.stringify(results, null, 1));
    await browser.close();
    preview.stop();
  }
  const bad = results.filter((r) => !r.ok).length;
  console.log(`\n${results.length - bad}/${results.length} handling checks passed`);
  process.exit(bad ? 1 : 0);
};


/** The longest clear way on the deck, and a wall to the right of the player. */
const places = () => {
  const G = window.__frontline.game, W = G.session.world;
  const free = (x, y, z) => !W.overlaps(x - 0.6, y + 0.15, z - 0.6, x + 0.6, y + 1.9, z + 0.6) && W.overlaps(x - 0.2, y - 0.25, z - 0.2, x + 0.2, y - 0.02, z + 0.2);
  let run = null, wall = null;
  for (const { pos: s } of G.session.map.spawns) for (let k = 0; k < 16; k++) {
    const yaw = (k * Math.PI) / 8, dx = Math.sin(yaw), dz = Math.cos(yaw);
    let d = 0;
    while (d < 40 && free(s.x + dx * d, s.y, s.z + dz * d)) d += 0.5;
    if (!run || d > run.d) run = { x: s.x, y: s.y + 0.001, z: s.z, yaw, d };
  }
  // along a wall: it starts within half a metre of the right shoulder and goes on for a while, and the way ahead is clear
  for (const { pos: s } of G.session.map.spawns) for (let k = 0; k < 4; k++) {
    const yaw = (k * Math.PI) / 2, dx = Math.sin(yaw), dz = Math.cos(yaw), rx = Math.cos(yaw), rz = -Math.sin(yaw);
    const h = W.raycast({ x: s.x, y: s.y + 1.6, z: s.z }, { x: rx, y: 0, z: rz }, 12, 3);
    if (!h || h.t < 0.6) continue;
    const x = s.x + rx * (h.t - 0.4), z = s.z + rz * (h.t - 0.4), y = s.y;
    const side = (d) => W.raycast({ x: x + dx * d, y: y + 1.6, z: z + dz * d }, { x: rx, y: 0, z: rz }, 0.8, 3), ahead = W.raycast({ x, y: y + 1.6, z }, { x: dx, y: 0, z: dz }, 60, 3);
    if (W.overlaps(x - 0.34, y + 0.1, z - 0.34, x + 0.34, y + 1.8, z + 0.34) || !side(-1.5) || !side(0) || !side(1) || !ahead || ahead.t < 4) continue;
    if (!wall || ahead.t < wall.ahead) wall = { x, y: y + 0.001, z, yaw, ahead: ahead.t };
  }
  const st = (G.session.map.stairs ?? []).map((q) => ({ ...q }));
  // something to climb, as high as asked for, in front of somebody who stands on the ground of the ship and has room above
  const climb = (lo, hi) => {
    for (const { pos: s } of G.session.map.spawns) for (let k = 0; k < 4; k++) {
      const yaw = (k * Math.PI) / 2, dx = Math.sin(yaw), dz = Math.cos(yaw), h = W.raycast({ x: s.x, y: s.y + 0.5, z: s.z }, { x: dx, y: 0, z: dz }, 14, 3);
      if (!h || h.t < 1.6) continue;
      const at = (d, up) => ({ x: s.x + dx * d, y: s.y + up, z: s.z + dz * d }), top = W.raycast(at(h.t + 0.3, 5), { x: 0, y: -1, z: 0 }, 5.2, 0), rise = top ? 5 - top.t : 0;
      const room = (d, y) => { const p = at(d, y); return !W.overlaps(p.x - 0.42, p.y + 0.05, p.z - 0.42, p.x + 0.42, p.y + 1.9, p.z + 0.42); };
      if (rise < lo || rise > hi || !room(h.t - 1.1, 0) || !room(h.t - 0.6, rise) || !room(h.t + 0.6, rise)) continue;
      const p = at(h.t - 1.1, 0.001);
      return { ...p, yaw, rise };
    }
    return null;
  };
  const rungs = G.session.map.volumes.filter((v) => v.kind === 'ladder').map((v) => ({ min: { ...v.min }, max: { ...v.max }, n: { ...v.normal } }));
  return { run, wall, stairs: st, low: climb(0.85, 1.28), high: climb(1.45, 2.3), rungs };
};

const PACES = { 30: 30, 60: 60, 120: 120, uneven: [1 / 60, 1 / 45, 1 / 90, 1 / 31, 1 / 120, 1 / 60, 1 / 24, 1 / 75] };
const GUNS = [['kv7', {}], ['kv7', { optic: 'reddot', muzzle: 'suppressor' }], ['vx9', { optic: 'holo' }], ['m12', {}], ['sr3', {}], ['sr3', { optic: 'ranger3x' }], ['lr50', {}], ['p9', {}]];
/** How much slower than an assault rifle the bolt or the pump lets one shoot. */
const SLOW = { lr50: 1.9, m12: 1.3 };
const label = (g, p = {}) => [g.toUpperCase(), ...Object.values(p)].join('+');
const pc = (v, d = 3) => v.toFixed(d);
const each = (lines, f) => lines.map((l) => `${l.fps}: ${f(l)}`).join(', ');

/** How the first grenade of a scene flew: against the line the screen showed, and out of the hand. */
const flight = (r, kind) => {
  const q = r.thrown[0], b = q && r.pictures.findIndex((p, k) => k >= q.k && p.fly), gone = b > 0 && r.pictures[b], before = b > 0 && r.pictures[b - 1];
  // its way against the line of the picture before it was thrown, moved on by nothing but the player's own turn: every place on the way lies on it
  const a0 = q?.arc[0], dy = q ? r.pictures[q.k].yaw - r.pictures[q.k - 1].yaw : 0, arc = q?.arc.map((v) => { const d = sub(v, a0), c = Math.cos(dy), n = Math.sin(dy); return [a0[0] + d[0] * c + d[2] * n, v[1], a0[2] - d[0] * n + d[2] * c]; });
  const near = (p) => arc.slice(1).reduce((m, c, i) => { const a = arc[i], d = sub(c, a), u = Math.max(0, Math.min(1, dot(sub(p, a), d) / (dot(d, d) || 1))); return Math.min(m, len(sub(p, a.map((v, j) => v + d[j] * u)))); }, 99);
  // as far as it is sure what it strikes: a hair beside a corner it bounces off quite elsewhere
  let length = 0;
  if (q) for (let i = 1; i < q.arc.length; i++) {
    const a = sub(q.arc[i], q.arc[i - 1]), b = q.arc[i + 1] && sub(q.arc[i + 1], q.arc[i]);
    length += len(a);
    if (b && dot(a, b) < 0.97 * len(a) * len(b)) break;
  }
  let way = 0, offLine = 0, last = null, jump = 0;
  if (gone) for (let k = q.k; k < r.pictures.length && r.pictures[k].true; k++) {
    const p = r.pictures[k];
    if (last) way += len(sub(p.true, last));
    if (way + (r.times[k] - r.times[k - 1]) * 25 < length) offLine = Math.max(offLine, near(p.true));
    if (k > b && p.fly) jump = Math.max(jump, len(sub(p.fly, r.pictures[k - 1].fly)) / (r.times[k] - r.times[k - 1]));
    last = p.true;
  }
  // from the hand into the air: one picture still shows it in the hand, the next one beside it
  const hand = before && before.things.length ? Math.min(...before.things.map((x) => len(sub(x, gone.fly)))) : 9, step = gone ? r.times[b] - r.times[b - 1] : 0;
  // never two of them, never none
  const twice = q ? r.pictures.filter((p, k) => k >= q.k - 1 && k < b + 5 && p.held.filter((n) => /^g_[a-z]+$/.test(n)).length + (p.fly ? 1 : 0) !== 1).length : 9;
  return { ok: !!gone, cast: q ? r.times[q.k] - 0.2 : 9, left: gone ? r.times[b] - r.times[q.k] : 9, hand: hand * 100, step, offLine: offLine * 100, way, length, jump, twice, count: r.pictures.at(-1).count[kind], end: last };
};

const body = async ({ open }) => {
  const { page, ctx } = await open();
  const P = await page.evaluate(places), play = (o) => page.evaluate((o) => window.__H.play(o), o);
  await page.evaluate(() => (window.__dry = true));
  if (TABLE) console.log('places', JSON.stringify({ run: P.run, wall: P.wall, stairs: P.stairs.length }));
  /** One scene at every pace. */
  const paces = async (o, list = PACES) => {
    const lines = [];
    for (const [fps, pace] of Object.entries(list)) {
      const r = await play({ ...o, pace }), all = judge(r), shots = all.filter((x) => !x.between);
      lines.push({ fps, r, all, shots, n: shots.length, aim: max(shots, (x) => Math.max(x.aim, x.miss)), line: max(shots, (x) => x.line), short: shots.filter((x) => x.short).length, eye: max(r.pictures.filter((p) => p.ads > 0.9995 && !p.busy && !p.tpp), offLine) });
    }
    return lines;
  };
  /** The heart of it: whatever happened, every shot went where the sights pointed. */
  const hits = (name, lines, few) => {
    check(`${name}: every shot lands where the sights in the picture were`, lines.every((l) => l.n >= few && l.shots.every(sits)), each(lines, (l) => `${l.n} shots ≤ ${pc(l.aim)}°${l.short ? ` (${l.short} hit something nearer)` : ''}`));
    if (TABLE) for (const l of lines) for (const x of l.all) console.log(`   ${name} ${l.fps} ${JSON.stringify({ t: +l.r.times[x.k].toFixed(3), ads: x.ads, aim: x.aim, line: x.line, miss: x.miss, short: x.short, dist: x.dist, between: x.between })}`);
  };

  // ---------------------------------------------------------------- every weapon: from the hip and aimed, standing, walking, turning, ducking, in bursts
  if (want('guns')) for (const [gun, parts] of GUNS.filter(([g]) => !arg('gun') || g === arg('gun'))) {
    const T = (t) => Math.round(t * (SLOW[gun] ?? 1) * 30) / 30, name = label(gun, parts);
    const acts = [], hold = (code, a, b) => acts.push([T(a), code, true], [T(b), code, false]), pull = (a, n = 1) => acts.push([T(a), 'Mouse0', true], [T(a) + n / 30, 'Mouse0', false]);
    pull(0.2);                             // from the hip, standing
    hold('KeyD', 0.6, 1.2); pull(0.95, 3);  // from the hip, walking sideways
    hold('Mouse2', 1.4, 5.8);
    pull(2);                               // aimed, standing
    hold('KeyA', 2.4, 3.3); pull(2.65, 13); // aimed, a burst while walking sideways
    pull(3.6, 3);                          // aimed, while the view turns
    hold('KeyW', 3.95, 4.7); pull(4.3, 3);
    hold('ControlLeft', 4.85, 5.6); pull(4.95, 3); pull(5.4, 3); // on the way down, and down
    const turns = [[T(3.45), T(3.75), 3.5, 0.6], [T(3.75), T(3.9), -5, -0.8]], lines = await paces({ start: { ...P.run, gun, parts }, acts, turns, secs: T(6) });
    hits(name, lines, gun === 'lr50' ? 5 : 7);
    check(`${name}: the eye stays on the line of the sights`, max(lines, (l) => l.eye) < 0.3 && lines.every((l) => gun === 'lr50' || l.shots.filter((x) => x.aimed).length > 4), `≤ ${pc(max(lines, (l) => l.eye))} mm`);
    check(`${name}: shoots as fast at every frame rate`, lines.every((l) => Math.abs(l.n - lines[1].n) <= (l.fps === 'uneven' ? 4 : 0)), each(lines, (l) => l.n));
    // a sprint that ends in a slide; then a jump and its landing, from the hip and aimed: shots in the middle of all of it, and in the moment the feet touch the ground
    const slow = !!SLOW[gun], wild = [], keep = (code, a, b) => wild.push([a, code, true], [b, code, false]), tap = (a, b = a + 1 / 30) => wild.push([a, 'Mouse0', true], [b, 'Mouse0', false]);
    keep('KeyW', 0.2, 1.7); keep('ShiftLeft', 0.3, 1.3); keep('ControlLeft', 1.2, 1.9); tap(1.45, 1.6);
    keep('Space', 2.4, 2.5); keep('KeyD', 2.3, 3.4); if (!slow) { tap(2.45); tap(2.75); } tap(3.03, 3.17);
    keep('Mouse2', 3.45, 5.6); keep('Space', 4.1, 4.2); keep('KeyA', 4, 5); if (!slow) { tap(4.17); tap(4.45); } tap(4.74, 4.87); if (!slow) tap(5.1);
    hits(`${name}, sliding, jumping, landing`, await paces({ start: { ...P.run, gun, parts }, acts: wild, secs: 5.6 }), slow ? 3 : 7);
  }

  // ---------------------------------------------------------------- running, sliding, jumping, landing, quick changes of direction
  const FINE = { ...PACES, 240: 240 }, AXES = ['muzzle right mm', 'muzzle up mm', 'muzzle ahead mm', 'weapon yaw °', 'weapon pitch °', 'head right mm', 'head up mm', 'head roll °', 'head pitch °', 'head yaw °'];
  /** What of a picture is the weapon's and the head's own movement: where the player goes and looks is taken out. */
  const own = (p) => {
    const m = sub(p.muzzle, p.eye), h = [p.eye[0] - p.pos[0], p.eye[1] - p.pos[1] - p.eyes, p.eye[2] - p.pos[2]], right = [Math.cos(p.yaw), 0, -Math.sin(p.yaw)], r = (v) => Math.atan2(v[0], v[2]), b = [dot(p.bore, p.right), dot(p.bore, p.up), dot(p.bore, p.ahead)];
    return [dot(m, p.right) * 1000, dot(m, p.up) * 1000, dot(m, p.ahead) * 1000, r(b) / DEG, -Math.asin(b[1]) / DEG, dot(h, right) * 1000, h[1] * 1000, p.roll / DEG, (-Math.asin(p.ahead[1]) - p.pitch) / DEG, wrap(Math.atan2(p.ahead[0], p.ahead[2]) - p.yaw) / DEG];
  };
  const wrap = (a) => ((a + Math.PI * 5) % (Math.PI * 2)) - Math.PI;
  /** How far a run strays from the way the same run takes at 240 pictures a second. A key counts from the next picture on, so everything may be early or late by the longest one. */
  const stray = (run, ref) => {
    const A = run.pictures.map(own), B = ref.pictures.map(own), out = AXES.map(() => ({ d: 0, t: 0 })), d = Math.max(1 / 60, ...run.times.map((t, i) => t - (run.times[i - 1] ?? 0))) + 1e-6;
    A.forEach((a, k) => {
      const t = run.times[k], near = B.filter((_, i) => Math.abs(ref.times[i] - t) <= d);
      a.forEach((v, i) => {
        const lo = Math.min(...near.map((n) => n[i])), hi = Math.max(...near.map((n) => n[i])), e = Math.max(0, lo - v, v - hi);
        if (e > out[i].d) out[i] = { d: e, t };
      });
    });
    return out;
  };
  const LEAST = [4, 4, 4, 0.3, 0.3, 4, 4, 0.1, 0.1, 0.1];
  /** The biggest step of each of them from one picture to the next; another weapon and the cut into a telescope are none. */
  const steps = (run) => { const q = run.pictures.map(own), m = AXES.map(() => ({ d: 0, t: 0 })), cut = (i) => run.pictures[i].scoped !== run.pictures[i - 1].scoped || run.pictures[i].drawn !== run.pictures[i - 1].drawn; q.forEach((v, i) => i && !cut(i) && v.forEach((x, j) => { const d = Math.abs(x - q[i - 1][j]); if (d > m[j].d) m[j] = { d, t: run.times[i] }; })); return m; };
  if (want('moves')) for (const [gun, parts] of [['kv7', {}], ['p9', {}], ['lr50', {}]].filter(([g]) => !arg('gun') || g === arg('gun'))) {
    const acts = [], hold = (code, a, b) => acts.push([a, code, true], [b, code, false]), T = (n) => n / 30, name = label(gun, parts);
    hold('KeyW', T(6), T(56)); hold('ShiftLeft', T(15), T(56)); hold('ControlLeft', T(48), T(62)); // run, sprint, slide
    hold('KeyS', T(75), T(110)); hold('Space', T(84), T(88));                                    // backwards, jump, land
    for (let i = 0; i < 6; i++) hold(i % 2 ? 'KeyA' : 'KeyD', T(120 + i * 7), T(127 + i * 7));    // left and right in quick turns
    hold('ControlLeft', T(168), T(182));                                                         // down and up again
    hold('Mouse2', T(190), T(245)); hold('KeyA', T(200), T(214)); hold('KeyD', T(214), T(228)); hold('Space', T(230), T(233)); // aimed: the same, and a jump
    // giving way to a wall depends on the last inch of the way and has a scene of its own below
    await page.evaluate(() => (window.__frontline.game.inTheWay = () => 0));
    const o = { start: { ...P.run, gun, parts }, acts, secs: T(262), turns: [[T(20), T(24), 6, 0], [T(24), T(28), -6, 0], [T(100), T(103), 8, -1], [T(103), T(106), -8, 1]] }, runs = {};
    for (const [fps, pace] of Object.entries(FINE)) runs[fps] = await play({ ...o, pace });
    const ref = runs[240], far = Object.fromEntries(Object.keys(PACES).map((k) => [k, stray(runs[k], ref)]));
    const w = (k) => [Math.max(...far[k].slice(0, 3).map((x) => x.d)), Math.max(far[k][3].d, far[k][4].d), Math.max(far[k][5].d, far[k][6].d), Math.max(...far[k].slice(7).map((x) => x.d))], rough = { uneven: 1.6 };
    // a twentieth of the whole movement of weapon and head at the most
    const q240 = ref.pictures.map(own), wide = AXES.map((_, i) => max(q240, (x) => x[i]) - Math.min(...q240.map((x) => x[i])));
    check(`${name}: running, sprinting, sliding, jumping, landing, turning about and ducking look the same at every frame rate`, Object.keys(PACES).every((k) => far[k].every((x, i) => x.d < Math.max(LEAST[i], wide[i] * 0.05) * (rough[k] ?? 1))),
      Object.keys(PACES).map((k) => { const v = w(k); return `${k}: muzzle ≤ ${pc(v[0], 1)} mm, weapon ≤ ${pc(v[1], 2)}°, head ≤ ${pc(v[2], 1)} mm and ${pc(v[3], 2)}°`; }).join('; ') + `; of ${pc(Math.max(...wide.slice(0, 3)), 0)} mm and ${pc(Math.max(wide[3], wide[4]), 0)}° in all`);
    // a movement gets four times finer with four times the pictures; a jump stays as big as it is
    // (the cut into and out of a telescope is one, and one weapon in place of the other below the edge of the picture)
    const s60 = steps(runs[60]), s240 = steps(runs[240]), jumps = AXES.filter((n, i) => s240[i].d > (n.endsWith('mm') ? 2.5 : 0.25) && s240[i].d > 0.45 * s60[i].d);
    check(`${name}: nothing in it jumps from one picture to the next`, !jumps.length, jumps.length ? jumps.map((n) => `${n} by ${pc(s240[AXES.indexOf(n)].d, 1)} at ${pc(s240[AXES.indexOf(n)].t, 2)} s`).join(', ') : `at most ${pc(Math.max(s240[0].d, s240[1].d, s240[2].d), 1)} mm and ${pc(Math.max(s240[3].d, s240[4].d), 2)}° in 4 ms`);
    const head = ref.pictures.map(own);
    check(`${name}: the head moves, but never much`, max(head, (h) => Math.abs(h[5])) < 25 && max(head, (h) => Math.abs(h[6])) < 70 && max(head, (h) => Math.abs(h[7])) < 1 && max(head, (h) => Math.abs(h[8])) < 1.5, `sideways ${pc(max(head, (h) => Math.abs(h[5])), 0)} mm, down ${pc(max(head, (h) => -h[6]), 0)} mm, tilt ${pc(max(head, (h) => Math.abs(h[7])), 2)}°, nod ${pc(max(head, (h) => Math.abs(h[8])), 2)}°`);
    if (TABLE) console.log(`   ${name} steps: ${AXES.map((n, i) => `${n} ${pc(s60[i].d, 2)}→${pc(s240[i].d, 2)} (${pc(s240[i].t, 2)} s)`).join(', ')}`);
    if (TABLE) for (const [k, f] of Object.entries(far)) console.log(`   ${name} ${k}: ${f.map((x, i) => `${AXES[i]} ${pc(x.d, 2)} (${pc(x.t, 2)} s)`).join(', ')}`);
    if (arg('at')) for (const k of (arg('paces') ?? '240,uneven').split(',')) runs[k].pictures.forEach((p, i) => { const [a, b] = arg('at').split('-').map(Number), t = runs[k].times[i]; if (t >= a && t <= b) console.log(`   ${k} ${t.toFixed(3)} ${own(p).map((v) => v.toFixed(2).padStart(8)).join(' ')}  ads ${p.ads.toFixed(2)} vis ${p.vis.toFixed(2)}${p.scoped ? ' scoped' : ''}${p.ground ? '' : ' air'}`); });
    if (TABLE) { const q = ref.pictures.map(own); console.log(`   ${name} range: ${AXES.map((n, i) => `${n} ${pc(Math.min(...q.map((x) => x[i])), 1)}…${pc(max(q, (x) => x[i]), 1)}`).join(', ')}`); }
    // up to a wall and away from it: the weapon gives way
    await page.evaluate(() => delete window.__frontline.game.inTheWay);
    const wall = {};
    for (const [fps, pace] of Object.entries(FINE)) wall[fps] = await play({ start: { ...P.wall, gun, parts }, secs: 3.2, pace, acts: [[0.1, 'KeyW', true], [1.6, 'KeyW', false], [2, 'KeyS', true], [2.5, 'KeyS', false]] });
    const w2 = Object.fromEntries(Object.keys(PACES).map((k) => { const f = stray(wall[k], wall[240]); return [k, [Math.max(...f.slice(0, 3).map((x) => x.d)), Math.max(f[3].d, f[4].d)]]; }));
    const up = -Math.min(...wall[240].pictures.map((p) => own(p)[4]));
    check(`${name}: in front of a wall the weapon gives way, the same at every frame rate`, up > 8 && Object.keys(PACES).every((k) => w2[k].every((v, i) => v < [25, 1.5][i] * (rough[k] ?? 1))), `muzzle up ${pc(up, 0)}°, ` + Object.keys(PACES).map((k) => `${k}: ≤ ${pc(w2[k][0], 1)} mm, ${pc(w2[k][1], 2)}°`).join('; '));
  }

  // ---------------------------------------------------------------- how long a weapon takes: to the eye, and from a sprint to the first shot
  if (want('times')) {
    const DEFS = await page.evaluate(() => Object.fromEntries(['kv7', 'vx9', 'm12', 'sr3', 'lr50', 'p9'].map((id) => { window.__H.start({ x: 0, y: 0, z: 0, gun: id }); const d = window.__H.me().weapons[window.__H.me().current].def; return [id, { ads: d.adsTime, fire: d.sprintToFire }]; }))), aim = [], run = [];
    for (const [gun, d] of Object.entries(DEFS)) for (const [fps, pace] of Object.entries(PACES)) {
      const pic = Array.isArray(pace) ? 1 / 24 : 1 / pace, r = await play({ start: { ...P.run, gun }, secs: 1, pace, acts: [[0.2, 'Mouse2', true]] }), k = r.pictures.findIndex((p) => p.ads > 0.999);
      aim.push({ gun, fps, d: r.times[k] - 0.2 - d.ads, pic });
      const q = await play({ start: { ...P.run, gun }, secs: 1.6, pace, acts: [[0.1, 'KeyW', true], [0.1, 'ShiftLeft', true], [0.9, 'Mouse0', true]] });
      run.push({ gun, fps, d: q.shots.length ? q.times[q.shots[0].k] - 0.9 - d.fire : 9, pic });
    }
    // the picture that shows it comes at most one step of the simulation and one picture later
    const ok = (a) => a.every((x) => x.d > -1 / 60 - 0.001 && x.d < x.pic + 1 / 30 + 0.002), worst = (a) => Object.keys(PACES).map((f) => `${f}: ${pc(max(a.filter((x) => x.fps === f), (x) => x.d) * 1000, 0)} ms`).join(', ');
    check('raising the weapon takes as long as the weapon says, at every frame rate', ok(aim), `latest after ${worst(aim)}`);
    check('one click while sprinting is enough: the shot comes as soon as the weapon is up', ok(run), `latest after ${worst(run)}`);
    if (TABLE) for (const x of [...aim, ...run]) console.log(`   ${JSON.stringify(x)}`);
  }

  // ---------------------------------------------------------------- from over the shoulder, and beside a wall that pushes the camera in
  if (want('views')) for (const [name, where] of [['in the open', P.run], ['beside a wall', P.wall]]) {
    const T = (n) => n / 30, acts = [], hold = (code, a, b) => acts.push([T(a), code, true], [T(b), code, false]);
    hold('Mouse0', 6, 7); hold('KeyW', 12, 34); hold('Mouse0', 18, 21); hold('KeyS', 36, 58); hold('Mouse0', 44, 47);
    hold('Mouse2', 62, 140); hold('Mouse0', 76, 77); hold('KeyA', 80, 98); hold('Mouse0', 86, 99); hold('ControlLeft', 104, 124); hold('Mouse0', 106, 109);
    const lines = await paces({ start: { ...where, gun: 'kv7', tpp: true }, acts, turns: [[T(66), T(70), 2, 0.2], [T(86), T(94), -1.2, -0.1]], secs: T(130) });
    hits(`from over the shoulder, ${name}`, lines, 11);
  }

  // ---------------------------------------------------------------- the picture in the telescope: it breathes, and holding the breath steadies it
  // ---------------------------------------------------------------- a glass that is turned: what it magnifies, and the hit under its mark at every step
  if (want('zoom')) for (const [gun, optic, steps] of [['lr50', undefined, [4, 8, 12]], ['lr50', 'horizon', [6, 12, 18]], ['sr3', 'pilot', [1, 4, 8]], ['kv7', 'bastion4x', [4]], ['vx9', 'skiff2x', [2]], ['vx9', 'latch3x', [1, 3]], ['sr3', 'ridge4x', [1, 4]], ['sr3', 'ember', [2, 4]], ['kv7', 'owl', [3]]].filter(([g, o]) => !arg('optic') || arg('optic').split(',').includes(o ?? g))) {
    const acts = [[0.1, 'Mouse2', true]], at = [];
    for (let i = 0; i <= steps.length; i++) {
      const t = 1 + i * 2.4;
      at.push([t + 0.8, steps[i % steps.length]]);
      acts.push([t + 0.8, 'Mouse0', true], [t + 0.84, 'Mouse0', false], [t + 1.9, 'KeyB', true], [t + 1.95, 'KeyB', false]);
    }
    const lines = await paces({ start: { ...P.run, gun, parts: optic ? { optic } : {} }, acts, secs: 1 + 2.4 * at.length }), name = optic ?? gun, two = ['latch3x', 'ridge4x'].includes(optic);
    check(`${name}: the glass turns through its steps and back to the first`, lines.every((l) => at.every(([t, by]) => { const p = l.r.pictures[l.r.times.findIndex((x) => x > t - 0.05)]; return Math.abs(p.by / by - 1) < 0.01; })), each(lines, (l) => at.map(([t]) => pc(l.r.pictures[l.r.times.findIndex((x) => x > t - 0.05)]?.by ?? 0, 2)).join(", ")));
    check(`${name}: seen through the glass, every hit lies under the mark`, lines.every((l) => l.shots.length >= at.length && l.shots.every((x) => (two && x.by === 1 ? x.seen === null : x.seen !== null && x.seen < 0.012))), each(lines, (l) => `${l.shots.length} shots, off by ≤ ${pc(max(l.shots, (x) => x.seen ?? (two && x.by === 1 ? 0 : 9)) * 100, 2)} % of the glass${two ? ' (swung aside: none)' : ''}`));
    hits(`${name} at every step`, lines, at.length);
  }

  if (want('breath')) {
    const lines = [];
    for (const [fps, pace] of Object.entries(PACES)) {
      const r = await play({ start: { ...P.run, gun: 'lr50' }, secs: 15, pace, acts: [[0.2, 'Mouse2', true], [6, 'ShiftLeft', true], [14.8, 'ShiftLeft', false]] }), o = r.pictures.map((p) => { const v = says(p) ?? p.ahead; return [(-Math.asin(v[1]) - p.pitch) / DEG, wrap(Math.atan2(v[0], v[2]) - p.yaw) / DEG]; });
      const wide = (a, b) => { const q = o.filter((_, i) => r.times[i] > a && r.times[i] < b), span = (i) => Math.max(...q.map((x) => x[i])) - Math.min(...q.map((x) => x[i])); return Math.hypot(span(0), span(1)); };
      lines.push({ fps, scoped: r.pictures.at(-1).scoped, free: wide(1.5, 6), held: wide(6.8, 10), out: wide(10.8, 14.8), still: max(o.filter((_, i) => r.times[i] > 1.5), (x) => Math.hypot(...x)) });
    }
    if (TABLE) for (const l of lines) console.log(`   ${JSON.stringify(l)}`);
    check('telescope: the picture breathes, a held breath steadies it, and the air runs out', lines.every((l) => l.scoped && l.free > 0.05 && l.free < 0.6 && l.held < l.free * 0.45 && l.out > l.held * 1.5), each(lines, (l) => `free ${pc(l.free, 2)}°, held ${pc(l.held, 2)}°, out of air ${pc(l.out, 2)}°`));
    check('telescope: the same at every frame rate', lines.every((l) => Math.abs(l.free - lines[1].free) < 0.02 && Math.abs(l.held - lines[1].held) < 0.02), each(lines, (l) => `${pc(l.free)}° and ${pc(l.held)}°`));
  }

  // ---------------------------------------------------------------- out of breath, under fire, frozen
  if (want('strain')) {
    const STATES = { rested: {}, spent: { effort: 1 }, 'under fire': { stress: 1 }, frozen: { cold: 0.9 }, 'all of it': { effort: 1, stress: 1, cold: 0.9 } };
    for (const [gun, parts] of [['kv7', { optic: 'reddot' }], ['sr3', {}], ['lr50', {}], ['p9', {}]].filter(([g]) => !arg('gun') || g === arg('gun'))) {
      const name = label(gun, parts), rows = {}, all = [];
      for (const [state, body] of Object.entries(STATES)) {
        // five seconds of aiming at rest, a shot now and then, then sideways and at the end of a turn
        const acts = [[0.1, 'Mouse2', true], [5.4, 'KeyD', true], [6.4, 'KeyD', false]], beat = 0.6 * (SLOW[gun] ?? 1);
        for (let t = 1.2; t < 7.5; t += beat) acts.push([t, 'Mouse0', true], [t + 1 / 30, 'Mouse0', false]);
        const lines = await paces({ start: { ...P.run, gun, parts, body, keep: true, kick: 0 }, acts, turns: [[6.7, 7, 2.5, 0.3]], secs: 7.6 });
        rows[state] = lines.map((l) => {
          const o = l.r.pictures.map(own).filter((_, i) => l.r.times[i] > 1.4 && l.r.times[i] < 5.3).map((h) => Math.hypot(h[3], h[4]));
          return { rms: Math.sqrt(o.reduce((a, v) => a + v * v, 0) / o.length), most: max(o) };
        });
        lines.forEach((l) => all.push({ ...l, state }));
      }
      const few = gun === 'lr50' ? 4 : 9;
      check(`${name}, rested, spent, under fire, frozen and all of it: every shot lands where the sights in the picture were`, all.every((l) => l.n >= few && l.shots.every(sits)), Object.keys(PACES).map((f) => { const q = all.filter((l) => l.fps === f); return `${f}: ${q.reduce((a, l) => a + l.n, 0)} shots ≤ ${pc(max(q, (l) => l.aim))}°`; }).join(', '));
      check(`${name}: the eye stays on the line of the sights in every state`, max(all, (l) => l.eye) < 0.3, `≤ ${pc(max(all, (l) => l.eye))} mm`);
      const m = (s) => rows[s][1].rms;
      check(`${name}: the sights wander a little more with each of them, never wildly`, ['spent', 'under fire'].every((s) => m(s) > m('rested') * 1.2) && m('frozen') > m('rested') * 1.05 && m('all of it') > m('spent') && Object.values(rows).flat().every((r) => r.most < 1.1), Object.keys(STATES).map((s) => `${s} ${pc(m(s), 2)}° (at most ${pc(rows[s][1].most, 2)}°)`).join(', '));
      check(`${name}: by the same at every frame rate`, Object.values(rows).every((r) => r.every((x, i) => Math.abs(x.rms - r[1].rms) < r[1].rms * (i === 3 ? 0.14 : 0.08) + 0.004)), Object.keys(PACES).map((f, i) => `${f}: ${Object.keys(STATES).map((s) => pc(rows[s][i].rms, 3)).join(' ')}`).join('; '));
    }
    // how one gets there and back: a long run, and a rest
    {
      const r = await play({ start: { ...P.run, gun: 'kv7' }, secs: 26, pace: 60, acts: [[0.1, 'Mouse2', true], [2, 'Mouse2', false], [2, 'KeyW', true], [2, 'ShiftLeft', true], [14, 'KeyW', false], [14, 'ShiftLeft', false]], turns: [6, 10].map((t) => [t, t + 0.15, Math.PI / 0.15, 0]) });
      const at = (t) => r.pictures[r.times.findIndex((x) => x >= t - 1e-6)].body[0], breaths = (a, b) => { const q = r.pictures.filter((_, i) => r.times[i] > a && r.times[i] < b); return (q.at(-1).breaths - q[0].breaths) / (b - a) * 60; };
      check('a long run takes the breath away, a rest brings it back', at(1.9) < 0.05 && at(14) > 0.6 && at(25.9) < 0.1 && breaths(12, 14) > breaths(0.2, 1.9) * 1.5, `${pc(at(1.9), 2)} before, ${pc(at(14), 2)} after twelve seconds, ${pc(at(25.9), 2)} after as long a rest; ${pc(breaths(0.2, 1.9), 0)} breaths a minute, then ${pc(breaths(12, 14), 0)}`);
    }
    // a magazine that will not go in: seen in the picture and said on the screen, over after half a second, sooner with another push
    const say = () => page.evaluate(() => ({ hint: document.querySelector('.ammo-hint')?.textContent ?? '', ring: !!document.querySelector('.reload-ring.stuck') }));
    const load = async (gun, pace, { key = 'KeyR', again = 0, slips = 99, parts = {} } = {}) => {
      const acts = [[0.2, key, true], [0.27, key, false]], secs = 5.2;
      if (key.startsWith('Pad')) acts.unshift([0, 'Axis0', 0]);
      await page.evaluate((o) => window.__H.begin(o), { start: { ...P.run, gun, parts, body: { stress: 1 }, keep: true, slips }, secs, pace, acts: [...acts] });
      await page.evaluate(() => { const w = window.__H.me().weapons[window.__H.me().current]; w.mag = 3; });
      let said = null, begun = 0, r = null;
      for (let t = 0.3; t < secs; t += 1 / 30) {
        r = await page.evaluate((t) => { const r = window.__H.go(t); return { t: r.times.at(-1), p: r.pictures.at(-1) }; }, t);
        if (r.p.slip && !begun) begun = r.t;
        if (r.p.slip && !said && r.t > begun + 0.05) said = await say();
        if (begun && again && r.t > begun + again) { await page.evaluate((k) => window.__H.key(k, true), key); again = 0; }
        if (begun && !r.p.busy) break;
      }
      await page.evaluate((k) => window.__H.key(k, false), key);
      const end = await page.evaluate(() => { const r = window.__H.taken(), i = r.pictures.findIndex((p, k) => k && r.pictures[k - 1].busy && !p.busy), n = window.__H.me().weapons[window.__H.me().current]; window.__H.end(); return { from: r.pictures.findIndex((p) => p.busy), to: i, mag: n.mag, size: n.def.magSize, sec: n.def.reloadTime }; });
      return { said, begun, ...end };
    };
    const rows = [];
    for (const [gun, key] of [['kv7', 'KeyR'], ['p9', 'KeyR'], ['sr3', 'Pad2']]) for (const pace of [30, 60, 120]) {
      const plain = await load(gun, pace, { key }), pushed = await load(gun, pace, { key, again: 0.1 }), took = (x) => (x.to - x.from) / pace;
      rows.push({ gun, key, pace, plain: took(plain) - plain.sec, pushed: took(pushed) - pushed.sec, said: plain.said, full: plain.mag === plain.size && pushed.mag === pushed.size });
    }
    if (TABLE) for (const x of rows) console.log(`   ${JSON.stringify(x)}`);
    check('a magazine that slips is said on the screen while it happens', rows.every((x) => x.said?.ring && /Push it in/.test(x.said.hint)), rows.map((x) => x.said?.hint || 'nothing')[0]);
    check('it costs half a second at every frame rate, and the weapon is loaded in the end', rows.every((x) => x.full && Math.abs(x.plain - 0.5) < 0.05 + 1 / x.pace), rows.map((x) => `${x.gun} ${x.pace}: ${pc(x.plain, 2)} s`).join(', '));
    check('another press, on the keyboard and on a controller, drives it home sooner', rows.every((x) => x.pushed < x.plain - 0.15), rows.map((x) => `${x.gun} ${x.key} ${x.pace}: ${pc(x.pushed, 2)} s`).join(', '));
    // loading with the sights at the eye: down, back up in time, and nothing leaves the barrel before that. Fired by a tap just before the end
    // of it (a magazine) or in the middle (shells), so that the shot comes at the first moment the rules allow
    const up = [];
    for (const [gun, parts, wait] of [['kv7', { optic: 'reddot' }, 1.87], ['p9', {}, 1.28], ['m12', {}, 0.9]]) for (const pace of [30, 60, 120]) {
      const acts = [[0.1, 'Mouse2', true], [0.6, 'Mouse0', true], [0.64, 'Mouse0', false], [1.6, 'KeyR', true], [1.65, 'KeyR', false]];
      acts.push([1.6 + wait, 'Mouse0', true], [1.64 + wait, 'Mouse0', false]);
      const r = await play({ start: { ...P.run, gun, parts, kick: 0 }, secs: 4.6, pace, acts }), all = judge(r);
      up.push({ gun, pace, down: max(r.pictures, (p) => p.loading), shots: all.length, early: all.filter((x) => x.between).length, aim: max(all.filter((x) => !x.between), (x) => Math.max(x.aim, x.miss)) });
    }
    check('loading takes the weapon off the eye and back; no shot before the sights are up again', up.every((x) => x.down > 0.99 && x.shots === 2 && !x.early && x.aim < 0.03), up.map((x) => `${x.gun} ${x.pace}: ${x.shots} shots, ${x.early} too early, ≤ ${pc(x.aim)}°`).join(', '));
  }

  // ---------------------------------------------------------------- a controller
  if (want('pad')) {
    const stick = (x, y) => [[0, 'Axis0', 0], [0.2, 'Axis2', x], [0.2, 'Axis3', y], [1.2, 'Axis2', 0], [1.2, 'Axis3', 0]], turn = [];
    for (const [x, y] of [[1, 0], [0.7, 0.45], [0.4, 0.15]]) for (const [fps, pace] of Object.entries(PACES)) {
      const r = await play({ start: { ...P.run, gun: 'kv7' }, secs: 1.4, pace, acts: stick(x, y) }), e = r.pictures.at(-1);
      turn.push({ x, y, fps, yaw: (e.yaw - P.run.yaw) / DEG, pitch: e.pitch / DEG });
    }
    if (TABLE) for (const t of turn) console.log(`   ${JSON.stringify(t)}`);
    const of = (x) => turn.filter((t) => t.x === x);
    check('controller: a stick turns just as fast at every frame rate', [1, 0.7, 0.4].every((x) => of(x).every((t) => Math.abs(t.yaw - of(x)[1].yaw) < 0.05 * Math.abs(of(x)[1].yaw) + 0.05)), [1, 0.7, 0.4].map((x) => `${x}: ${of(x).map((t) => pc(t.yaw, 1)).join(', ')}° a second`).join('; '));
    check('controller: the view goes where the stick points', [0.7, 0.4].every((x) => of(x).every((t) => Math.abs(Math.atan2(t.pitch, t.yaw) - Math.atan2(t.y, t.x)) / DEG < 4)), [0.7, 0.4].map((x) => { const t = of(x)[1]; return `stick ${pc(Math.atan2(t.y, t.x) / DEG, 0)}°, view ${pc(Math.atan2(t.pitch, t.yaw) / DEG, 0)}°`; }).join('; '));
    const acts = [[0, 'Axis0', 0], [0.2, 'Pad7', true], [0.234, 'Pad7', false], [0.6, 'Axis0', 1], [0.9, 'Pad7', true], [1, 'Pad7', false], [1.2, 'Axis0', 0], [1.4, 'Pad6', true], [2, 'Pad7', true], [2.034, 'Pad7', false], [2.4, 'Axis0', -1], [2.6, 'Axis2', 0.6], [2.6, 'Axis3', 0.2], [2.667, 'Pad7', true], [3.1, 'Pad7', false], [3.3, 'Axis0', 0], [3.3, 'Axis2', 0], [3.3, 'Axis3', 0], [3.9, 'Pad6', false]];
    for (const [gun, parts, few] of [['kv7', { optic: 'reddot' }, 9], ['sr3', { optic: 'ranger3x' }, 4]]) hits(`controller, ${label(gun, parts)}`, await paces({ start: { ...P.run, gun, parts }, acts, secs: 4 }), few);
  }

  // ---------------------------------------------------------------- what is done with the hands besides shooting: bandages, medicine, plates, grenades
  if (want('items')) {
    const at30 = { 30: 30, 60: 60, 120: 120 }, KEYS = { kbd: { heal: 'KeyH', plate: 'KeyT', throw: 'KeyG' }, pad: { heal: 'Pad4', plate: 'Pad12', throw: 'Pad5' } };
    /** Longest way the weapon still is from where it rests at a shot (mm, °), and whether anything is still in the hands. */
    const back = (r, k) => { const a = own(r.pictures[k - 1]), b = own(r.pictures.at(-1)); return { mm: Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]), deg: Math.hypot(a[3] - b[3], a[4] - b[4]), held: r.pictures[k - 1].held.length }; };
    // each one from beginning to end, then fire at the first moment the rules allow
    const whole = [];
    for (const [item, secs, gun] of [['bandage', 1.6, 'kv7'], ['firstaid', 2.8, 'vx9'], ['medkit', 4.4, 'm12'], ['drink', 1.5, 'p9'], ['pills', 1.8, 'sr3'], ['plate', 1.7, 'lr50']]) for (const by of ['kbd', 'pad']) for (const [fps, pace] of Object.entries(at30)) {
      const key = KEYS[by][item === 'plate' ? 'plate' : 'heal'], fire = by === 'kbd' ? 'Mouse0' : 'Pad7', press = 0.2, from = press + (by === 'pad' && item === 'plate' ? 0.06 : 0), end = from + secs; // (that button means something else when it is held, so it counts when it is let go)
      const r = await play({ start: { ...P.run, gun, kick: 0, items: { [item]: 2 }, hp: 40 }, secs: end + 1.1, pace, acts: [[press, key, true], [press + 0.06, key, false], [end + 0.05, fire, true], [end + 0.5, fire, false]] });
      const t = (k) => r.times[k], first = r.pictures.findIndex((p) => p.held.length), done = r.pictures.findIndex((p) => p.count[item] === 1), last = r.pictures.findLastIndex((p) => p.held.length), s = r.shots[0];
      whole.push({ item, by, fps, gun, first: t(first) - from, done: t(done) - from - secs, better: item === 'plate' ? r.pictures.at(-1).armor : r.pictures[done].hp - 40, last: t(last) - end, cues: r.cues.map(([k, n]) => [n, t(k) - from]), shot: s ? t(s.k) - end - 0.25 : 9, ...(s ? back(r, s.k) : {}), falls: r.falls.length });
    }
    if (TABLE) for (const x of whole) console.log(`   ${JSON.stringify(x)}`);
    const HELPS = { bandage: 30, firstaid: 60, medkit: 60, drink: 0, pills: 10, plate: 25 }, kinds = [...new Set(whole.map((x) => x.item))], of = (i) => whole.filter((x) => x.item === i);
    check('medicine and plate: what the hands do ends in the picture in which it helps, by keyboard and controller, at every frame rate', whole.every((x) => Math.abs(x.done) < 1 / x.fps + 2 / 60 + 1e-3 && Math.abs(x.better - HELPS[x.item]) < 1.5), kinds.map((i) => `${i}: ≤ ${pc(max(of(i), (x) => Math.abs(x.done)) * 1000, 0)} ms, +${pc(of(i)[0].better, 0)}`).join(', '));
    check('... the thing is in the hands from the first moments to the end, and every sound comes at its moment', whole.every((x) => { const ref = of(x.item).find((y) => y.fps === '120' && y.by === 'kbd'); return x.first < 0.3 && x.last < 0.035 && x.cues.length >= 3 && x.cues.length === ref.cues.length && x.cues.every(([n, t], i) => n === ref.cues[i][0] && Math.abs(t - ref.cues[i][1]) < 1 / x.fps + 1 / 60 + 1e-3); }), kinds.map((i) => `${i}: ${of(i)[0].cues.length} sounds`).join(', '));
    check('... and the weapon is back in both hands when it may fire again', whole.every((x) => x.shot > -1e-3 && x.shot < 1 / x.fps + 2 / 60 + 1e-3 && x.mm < (x.gun === 'lr50' ? 16 : 12) && x.deg < 1.2 && !x.held), kinds.map((i) => `${of(i)[0].gun} after ${i}: ≤ ${pc(max(of(i), (x) => x.mm), 1)} mm, ${pc(max(of(i), (x) => x.deg), 2)}°`).join(', '));

    // broken off in the middle: by firing, by the other weapon, by the same button, by a blow, by a grenade
    const off = [];
    for (const [item, secs] of [['bandage', 1.6], ['medkit', 4.4], ['drink', 1.5], ['plate', 1.7]]) for (const [how, key] of [['fire', 'Mouse0'], ['swap', 'Digit2'], ['again', KEYS.kbd[item === 'plate' ? 'plate' : 'heal']], ['blow', 'KeyE'], ['grenade', 'KeyG']]) for (const [fps, pace] of Object.entries(at30)) {
      const at = 0.2 + secs * 0.55, r = await play({ start: { ...P.run, gun: 'kv7', kick: 0, items: { [item]: 2, frag: 1 }, hp: 40 }, secs: at + 1.4, pace, acts: [[0.2, KEYS.kbd[item === 'plate' ? 'plate' : 'heal'], true], [0.26, KEYS.kbd[item === 'plate' ? 'plate' : 'heal'], false], [at, key, true], [at + (how === 'fire' ? 0.6 : 0.08), key, false]] });
      const e = r.pictures.at(-1), k = r.times.findIndex((x) => x >= at + 0.45), s = r.shots[0];
      off.push({ item, how, fps, kept: e.count[item] === 2 && e.hp === 40 && !e.armor, held: how === 'grenade' ? r.pictures[k].held.filter((n) => !/frag/.test(n)).length : r.pictures[k].held.length, late: how === 'fire' ? (s ? r.times[s.k] - at : 9) : 0, ...(how === 'fire' && s ? { mm: back(r, s.k).mm, deg: back(r, s.k).deg } : {}), thrown: r.thrown.length, falls: r.falls.length, now: e.use });
    }
    if (TABLE) for (const x of off) console.log(`   ${JSON.stringify(x)}`);
    check('broken off by firing, the other weapon, the same button, a blow or a grenade: nothing used up, nothing healed, the hands are free', off.every((x) => x.kept && !x.held && !x.now && (x.how !== 'grenade' || x.thrown === 1)), `${off.length} times`);
    check('... and the shot asked for comes at once, from a weapon that is back up', off.filter((x) => x.how === 'fire').every((x) => x.late < 0.18 + 1 / x.fps + 2 / 60 && x.mm < 60 && x.deg < 6), off.filter((x) => x.how === 'fire').map((x) => `${x.item} ${x.fps}: ${pc(x.late * 1000, 0)} ms, ${pc(x.mm, 0)} mm, ${pc(x.deg, 1)}°`).join(', '));

    // grenades: they fly where the line on the screen says, and come out of the hand that threw them
    const away = [];
    for (const [kind, by, how] of [['frag', 'kbd', 'stand'], ['smoke', 'pad', 'stand'], ['flash', 'kbd', 'stand'], ['frag', 'kbd', 'run'], ['frag', 'pad', 'turn'], ['smoke', 'kbd', 'tap']]) for (const [fps, pace] of Object.entries(at30)) {
      const key = KEYS[by].throw, up = how === 'tap' ? 0.24 : 0.9, acts = [[0.2, key, true], [up, key, false]], turns = [];
      if (how === 'run') acts.push([0, 'KeyW', true], [0.05, 'ShiftLeft', true]);
      if (how === 'turn') turns.push([0.7, 1, -2.5, 0]);
      const r = await play({ start: { ...P.run, gun: 'kv7', kick: 0, items: { [kind]: 1 } }, secs: 2.6, pace, acts, turns });
      away.push({ kind, by, how, fps, ...flight(r, kind) });
    }
    if (TABLE) for (const x of away) console.log(`   ${JSON.stringify(x)}`);
    const same = (x) => { const y = away.find((q) => q.fps === '60' && q.kind === x.kind && q.how === x.how); return x.how === 'stand' || x.how === 'tap' ? len(sub(x.end, y.end)) : 0; };
    check('grenades: they fly along the line the screen shows, standing, running and in a turn, and just the same at every frame rate', away.every((x) => x.ok && x.offLine < (x.how === 'stand' || x.how === 'tap' ? 2 : 30) && x.way > 4 && !x.count && same(x) < 0.05), away.map((x) => `${x.kind} ${x.how} ${x.fps}: ${pc(x.offLine, 1)} cm`).join(', '));
    check('... they leave the hand that threw them, without a jump, and are never seen twice or not at all', away.every((x) => x.ok && !x.twice && x.hand < 12 + 2400 * x.step * 0.6 && x.left < 0.2 && x.jump < 36), away.map((x) => `${x.kind} ${x.how} ${x.fps}: ${pc(x.hand, 0)} cm`).join(', '));
  }

  // ---------------------------------------------------------------- one's own body: down on the ground, along it, over things, up a ladder, the other weapon
  if (want('body')) {
    const K = { kbd: { fwd: 'KeyW', run: 'ShiftLeft', jump: 'Space', crouch: 'KeyC', prone: 'KeyZ', other: 'Digit2', fire: 'Mouse0', ads: 'Mouse2' }, pad: { fwd: 'Axis1', run: 'Pad10', jump: 'Pad0', crouch: 'Pad1', prone: 'Pad13', other: 'Pad3', fire: 'Pad7', ads: 'Pad6' } };
    const on = (by, k, t) => [t, K[by][k], by === 'pad' && k === 'fwd' ? -1 : true], off = (by, k, t) => [t, K[by][k], false], tap = (by, k, t) => [on(by, k, t), off(by, k, t + 0.07)];
    const own2 = (p) => own(p), rest = (gun) => play({ start: { ...P.run, gun, kick: 0 }, secs: 0.3, pace: 60 }).then((r) => own2(r.pictures.at(-1)));
    const REST = Object.fromEntries(await Promise.all(['kv7', 'p9', 'lr50'].map(async (g) => [g, await rest(g)])));
    if (TABLE) console.log(`   ${JSON.stringify({ low: P.low, high: P.high, rungs: P.rungs })}`);

    // over a crate, up a wall: the finger is on the trigger all the way, and the first shot goes where the sights are
    const over = [];
    for (const [what, place, gun] of [['a crate', P.low, 'kv7'], ['a crate', P.low, 'p9'], ['a wall', P.high, 'kv7'], ['a wall', P.high, 'lr50']]) for (const aim of [false, true]) for (const [fps, pace] of Object.entries(PACES)) {
      const by = aim && gun === 'kv7' ? 'pad' : 'kbd', acts = [on(by, 'fwd', 0.1), ...tap(by, 'jump', 0.3), off(by, 'fwd', what === 'a wall' ? 0.75 : 1.1), ...(aim ? [on(by, 'ads', 0.45)] : [])];
      const secs = gun === 'lr50' ? 3.6 : 2.5;
      for (let t = 0.6; t < secs - 0.1; t += 0.2) acts.push(on(by, 'fire', t), off(by, 'fire', t + 0.1));
      const r = await play({ start: { ...place, gun, kick: 0 }, acts, secs, pace }), k = r.pictures.findLastIndex((p) => p.over === 'over'), s = r.shots.find((x) => x.k > k), j = judge({ pictures: r.pictures, shots: r.shots.filter((x) => x.k > k) });
      const before = s && r.pictures[s.k - 1], o = before && own2(before), z = REST[gun];
      over.push({ what, gun, aim, by, fps, held: r.pictures.filter((p) => p.on > 0.5).length / r.pictures.length * secs, rose: max(r.pictures, (p) => p.pos[1]) - place.y, late: s ? r.times[s.k] - r.times[k] : 9, on: before?.on ?? 9, ok: j.length > 0 && j.every((x) => x.between || sits(x)), n: j.filter((x) => !x.between).length, off: max(j.filter((x) => !x.between), (x) => x.aim), mm: aim || !o ? 0 : Math.hypot(o[0] - z[0], o[1] - z[1], o[2] - z[2]), during: r.shots.filter((x) => x.k <= k).length });
    }
    if (TABLE) for (const x of over) console.log(`   ${JSON.stringify(x)}`);
    check('over a crate and up a wall: the hands take hold, one gets up, and no shot falls while they do', over.every((x) => x.rose > (x.what === 'a wall' ? 1.9 : 0.5) && x.held > 0.12 && !x.during), `${over.length} times, hands on it for ${pc(Math.min(...over.map((x) => x.held)), 2)} to ${pc(max(over, (x) => x.held), 2)} s`);
    check('... the first shot afterwards comes from a weapon that is back up, and every one goes where the sights are', over.every((x) => x.ok && x.n > 0 && x.on < 0.01 && x.late < 0.6), over.filter((x) => x.fps !== 'uneven').map((x) => `${x.what} ${x.gun}${x.aim ? ' aimed' : ''} ${x.fps}: ${pc(x.late, 2)} s, ${pc(x.off)}°`).join(', '));

    // off the far side of it and down on the ground, firing all the way: the eyes go with the knees, the shots with the eyes
    const fell = [];
    for (const [gun, aim] of [['kv7', false], ['kv7', true], ['p9', false], ['sr3', true]]) for (const [fps, pace] of Object.entries(PACES)) {
      const back = P.high.yaw + Math.PI, top = { ...P.high, x: P.high.x + Math.sin(P.high.yaw) * 1.7, z: P.high.z + Math.cos(P.high.yaw) * 1.7, y: P.high.y + P.high.rise + 0.001, yaw: back }, acts = [...(aim ? [on('kbd', 'ads', 0)] : []), on('kbd', 'fwd', 0.1), off('kbd', 'fwd', 0.9)];
      for (let t = 0.25; t < 1.9; t += 0.15) acts.push(on('kbd', 'fire', t), off('kbd', 'fire', t + 0.08));
      const r = await play({ start: { ...top, gun, kick: 0 }, acts, secs: 2, pace }), j = judge(r).filter((x) => !x.between);
      fell.push({ gun, aim, fps, fell: r.pictures[0].pos[1] - r.pictures.at(-1).pos[1], n: j.length, ok: j.every(sits), off: max(j, (x) => Math.max(x.aim, x.miss)) });
    }
    if (TABLE) for (const x of fell) console.log(`   ${JSON.stringify(x)}`);
    check('down from a wall, firing all the way: every shot goes where the sights are, also the one of the landing', fell.every((x) => x.ok && x.n > 3 && x.fell > 1.4), fell.filter((x) => x.fps !== 'uneven').map((x) => `${x.gun}${x.aim ? ' aimed' : ''} ${x.fps}: ${pc(x.off)}°`).join(', '));

    // the same way at every frame rate: down, along the ground, up again; a slide out of a run; the other weapon; a ladder
    const L = P.rungs[0], ladder = { x: (L.n.x > 0 ? L.max.x : L.n.x < 0 ? L.min.x : (L.min.x + L.max.x) / 2) + L.n.x * 0.1, y: L.min.y + 0.01, z: (L.n.z > 0 ? L.max.z : L.n.z < 0 ? L.min.z : (L.min.z + L.max.z) / 2) + L.n.z * 0.1, yaw: Math.atan2(-L.n.x, -L.n.z) };
    // (what is broken off half way has to be broken off at a moment every frame rate has a picture for, or it has gone further at the slow ones)
    const WAYS = [
      ['down, crawling, up', 'kv7', P.run, 4.6, (by) => [...tap(by, 'prone', 0.2), on(by, 'fwd', 1.2), off(by, 'fwd', 2.8), ...tap(by, 'prone', 3.2)], (r) => Math.min(...r.pictures.map((p) => p.eyeH)) < 0.45 && r.pictures.at(-1).eyeH > 1.6 && len(sub(r.pictures.at(-1).pos, r.pictures[0].pos)) > 1.4],
      ['down and up again at once', 'lr50', P.run, 2.2, (by) => [...tap(by, 'prone', 0.2), ...tap(by, 'prone', 14 / 30)], (r) => r.pictures.at(-1).eyeH > 1.6],
      ['a run and a slide', 'kv7', P.run, 3.2, (by) => [on(by, 'fwd', 0.1), on(by, 'run', 0.15), on(by, 'crouch', 1.3), off(by, 'crouch', 1.4), off(by, 'fwd', 2.2), off(by, 'run', 2.2)], (r) => r.pictures.some((p) => p.stance === 2)],
      ['a run that ends', 'p9', P.run, 2.6, (by) => [on(by, 'fwd', 0.1), on(by, 'run', 0.15), off(by, 'run', 1.5), off(by, 'fwd', 1.5)], (r) => r.pictures.some((p) => p.sprint)],
      ['the other weapon', 'kv7', P.run, 1.4, (by) => tap(by, 'other', 0.2), (r) => r.pictures.at(-1).gun === 'p9'],
      ['looking at the weapon', 'kv7', P.run, 4, (by) => (by === 'pad' ? [[0.2, 'Pad14', true], [0.9, 'Pad14', false]] : [[0.2, 'KeyI', true], [0.27, 'KeyI', false]]), (r) => max(r.pictures, (p) => Math.abs(own(p)[3])) > 25],
    ], ways = [];
    for (const [name, gun, place, secs, acts, did] of WAYS) {
      const runs = {}, start = { ...place, gun, kick: 0 };
      for (const [fps, pace] of Object.entries(FINE)) runs[fps] = await play({ start, acts: acts('kbd'), secs, pace });
      const pad = await play({ start, acts: acts('pad'), secs, pace: 60 }), ref = runs[240], q = ref.pictures.map(own), wide = AXES.map((_, i) => max(q, (x) => x[i]) - Math.min(...q.map((x) => x[i])));
      const far = Object.fromEntries(Object.keys(PACES).map((k) => [k, stray(runs[k], ref)])), odd = [], coarse = steps(runs[60]), fine = steps(ref);
      for (const [k, f] of Object.entries(far)) f.forEach((x, i) => { if (x.d > Math.max(LEAST[i], wide[i] * 0.065) * (k === 'uneven' ? 1.6 : 1)) odd.push(`${name} ${k}: ${AXES[i]} ${pc(x.d, 2)} of ${pc(wide[i], 1)} at ${pc(x.t, 2)} s`); });
      const jumps = AXES.map((n, i) => [n, fine[i], coarse[i]]).filter(([n, f, c]) => f.d > (n.endsWith('mm') ? 2.5 : 0.25) && f.d > 0.45 * c.d).map(([n, f]) => `${name}: ${n} by ${pc(f.d, 2)} at ${pc(f.t, 2)} s`);
      ways.push({ name, did: [...Object.values(runs), pad].every(did), same: max(pad.pictures, (p) => p.eyeH) - max(runs[60].pictures, (p) => p.eyeH), odd, jumps, w: [Math.max(...Object.values(far).flatMap((f) => f.slice(0, 3).map((x) => x.d))), Math.max(...Object.values(far).flatMap((f) => [f[3].d, f[4].d]))] });
    }
    if (TABLE) for (const x of ways) console.log(`   ${JSON.stringify(x)}`);
    check('lying down, crawling, getting up, sliding, stopping, changing the weapon, looking at it: they do it, by keyboard and controller', ways.every((x) => x.did), ways.filter((x) => !x.did).map((x) => x.name).join(', ') || `${ways.length} ways`);
    check('... it looks the same at every frame rate', ways.every((x) => !x.odd.length), ways.flatMap((x) => x.odd).slice(0, 8).join('; ') || ways.map((x) => `${x.name}: muzzle ≤ ${pc(x.w[0], 1)} mm, weapon ≤ ${pc(x.w[1], 2)}°`).join(', '));
    check('... and nothing jumps', ways.every((x) => !x.jumps.length), ways.flatMap((x) => x.jumps).slice(0, 8).join('; '));

    // shots on the way: going down, on the ground, crawling, in a slide, with the weapon just taken up
    const shot = [], clicks = (by, a, z, step = 0.12) => { const o = []; for (let t = a; t < z; t += step) o.push(on(by, 'fire', t), off(by, 'fire', t + 0.05)); return o; };
    for (const [name, gun, acts, secs, least] of [
      ['aimed, going down and up', 'kv7', (by) => [on(by, 'ads', 0.1), ...tap(by, 'prone', 0.5), ...clicks(by, 0.45, 2.6), ...tap(by, 'prone', 1.6)], 2.8, 10],
      ['aimed, crawling', 'sr3', (by) => [...tap(by, 'prone', 0.1), on(by, 'ads', 0.9), on(by, 'fwd', 0.95), ...clicks(by, 1.5, 3, 0.24)], 3.1, 5],
      ['from the hip, in a slide', 'kv7', (by) => [on(by, 'fwd', 0.1), on(by, 'run', 0.15), on(by, 'crouch', 1.2), off(by, 'crouch', 1.3), ...clicks(by, 1.25, 2.1)], 2.3, 3],
      ['the other weapon, aimed', 'kv7', (by) => [on(by, 'ads', 0.1), ...tap(by, 'other', 0.4), ...clicks(by, 0.5, 1.6, 0.16)], 1.8, 3],
    ]) for (const by of ['kbd', 'pad']) for (const [fps, pace] of Object.entries(PACES)) {
      const r = await play({ start: { ...P.run, gun, kick: 0 }, acts: acts(by), secs, pace }), j = judge(r).filter((x) => !x.between);
      shot.push({ name, by, fps, n: j.length, least, ok: j.every(sits), off: max(j, (x) => Math.max(x.aim, x.miss)), between: r.shots.length - j.length });
    }
    if (TABLE) for (const x of shot) console.log(`   ${JSON.stringify(x)}`);
    check('shots while going down, crawling, sliding and with a weapon just taken up land where the sights in the picture were', shot.every((x) => x.ok && x.n >= x.least), shot.filter((x) => x.by === 'kbd').map((x) => `${x.name} ${x.fps}: ${x.n} ≤ ${pc(x.off)}°`).join(', '));

    // up a ladder and over its top
    const up = [];
    for (const [fps, pace] of Object.entries(PACES)) {
      const r = await play({ start: { ...ladder, gun: 'kv7', kick: 0 }, acts: [[0.1, 'KeyW', true], [0.3, 'Mouse0', true], [0.35, 'Mouse0', false], [0.9, 'Mouse0', true], [0.95, 'Mouse0', false], [1.9, 'KeyW', false]], secs: 3.2, pace }), on = r.pictures.filter((p) => p.over === 'ladder');
      up.push({ fps, rose: max(r.pictures, (p) => p.pos[1]) - ladder.y, held: on.filter((p) => p.on > 0.9).length / Math.max(1, on.length), shots: r.shots.filter((x) => r.pictures[Math.min(x.k, r.pictures.length - 1)].over).length, end: r.pictures.at(-1).on });
    }
    if (TABLE) for (const x of up) console.log(`   ${JSON.stringify(x)}`);
    check('up a ladder and over its top: hands on the rungs all the way, no shot while they are, and both back on the weapon', up.every((x) => x.rose > 2 && x.held > 0.7 && !x.shots && x.end < 0.01), up.map((x) => `${x.fps}: ${pc(x.rose, 2)} m, ${pc(x.held * 100, 0)} % of it with a hand on a rung`).join(', '));
  }

  // ---------------------------------------------------------------- abrupt turns: half a circle in a tenth of a second, and stopped dead
  if (want('flick')) for (const [gun, parts] of [['kv7', { optic: 'reddot' }], ['lr50', {}], ['p9', {}]]) {
    const name = label(gun, parts), T = (n) => n / 30, half = Math.PI / 0.1;
    // from the hip there and back, up and down; then aimed, a quarter
    const turns = [[T(6), T(9), half, 0], [T(30), T(33), -half, 0], [T(54), T(56), 0, -12], [T(56), T(58), 0, 12], [T(110), T(113), half / 2, 0], [T(140), T(143), -half / 2, 0]];
    const acts = [[T(75), 'Mouse2', true], [T(110), 'Mouse0', true], [T(111), 'Mouse0', false], [T(141), 'Mouse0', true], [T(142), 'Mouse0', false]], out = [];
    for (const [fps, pace] of Object.entries(PACES)) {
      const r = await play({ start: { ...P.run, gun, parts, kick: 0 }, acts, turns, secs: T(175), pace }), k = (t) => r.times.findIndex((x) => x >= t - 1e-6), at = (t) => r.pictures[k(t)], o = r.pictures.map(own), rest = o[k(T(5))];
      const still = o.slice(k(T(75) - 0.05) - 1)[0], hip = o.filter((_, i) => r.times[i] < T(73)), aimed = o.filter((_, i) => r.times[i] > T(105)), shots = judge(r);
      out.push({ fps, turn: [at(T(9)).yaw - P.run.yaw, at(T(33)).yaw - at(T(9)).yaw, at(T(56)).pitch, at(T(113)).yaw - P.run.yaw].map((v) => v / DEG), side: max(hip, (h) => Math.abs(h[0] - rest[0])), yaw: max(hip, (h) => Math.abs(h[3] - rest[3])), back: Math.hypot(...[0, 1, 2].map((i) => still[i] - rest[i])),
        sights: max(aimed, (h) => Math.hypot(h[3], h[4])), end: Math.hypot(o.at(-1)[3], o.at(-1)[4]), hit: shots.length ? max(shots, (x) => x.aim) : 9, n: shots.length });
    }
    if (TABLE) for (const x of out) console.log(`   ${name} ${JSON.stringify(x)}`);
    check(`${name}: the view follows the hand at once, however fast it is, and stops when it stops`, out.every((x) => Math.abs(Math.abs(x.turn[0]) - 180) < 0.2 && Math.abs(Math.abs(x.turn[1]) - 180) < 0.2 && Math.abs(Math.abs(x.turn[2]) - 45.8) < 0.5), out.map((x) => `${x.fps}: ${pc(x.turn[0], 1)}°, back ${pc(x.turn[1], 1)}°, up ${pc(-x.turn[2], 1)}°`).join(', '));
    check(`${name}: the weapon trails behind, stays in hand and comes to rest`, out.every((x) => x.side > 3 && x.side < (gun === 'lr50' ? 160 : 100) && x.yaw < 9 && x.back < 6), out.map((x) => `${x.fps}: ${pc(x.side, 0)} mm, ${pc(x.yaw, 1)}°, half a second later ${pc(x.back, 1)} mm`).join('; '));
    check(`${name}: aimed, the sights leave the middle a little and return, and the shots in the turn go where they are`, out.every((x) => x.sights < 2 && x.end < 0.25 && x.n >= 1 && x.hit < 0.03), out.map((x) => `${x.fps}: ≤ ${pc(x.sights, 2)}°, at rest ${pc(x.end, 2)}°, ${x.n} shots ≤ ${pc(x.hit)}°`).join('; '));
  }
};

/** Fingers on the glass: `put(1, x, y)` lays one down or slides it on, `put(1)` lifts it. The answer comes when the page has seen it. */
const fingersOf = async (page, ctx) => {
  const cdp = await ctx.newCDPSession(page), down = new Map();
  let sent = await page.evaluate(() => window.__touches);
  // (laid down or moved: all that are on the glass; lifted: the one that leaves it, or none for all of them)
  const send = async (type, points = [...down.values()]) => {
    await cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points });
    for (let i = 0, was = sent; i < 200 && (sent = await page.evaluate(() => window.__touches)) <= was; i++) await new Promise((r) => setTimeout(r, 5));
  };
  return {
    down,
    at: (id) => page.evaluate((id) => { const r = document.querySelector(`.tbtn[data-id="${id}"]`).getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }, id),
    put: async (id, x, y) => {
      const f = down.get(id);
      if (x === undefined) return void (f && (down.delete(id), await send('touchEnd', [f])));
      if (f && f.x === x && f.y === y) return;
      down.set(id, { id, x, y });
      await send(f ? 'touchMove' : 'touchStart');
    },
    clear: async () => { if (down.size) { down.clear(); await send('touchEnd'); } },
  };
};

/** The same with fingers, in the format of a phone held sideways. */
const phone = async ({ open }) => {
  const { page, ctx } = await open({ size: [844, 390], touch: true, settings: { quality: 'mobile-high' } }), P = await page.evaluate(places), hand = await fingersOf(page, ctx);
  await page.evaluate(() => (window.__dry = true));
  const FIRE = await hand.at('fire'), AIM = await hand.at('ads'), STICK = [150, 270], EYE = [560, 170];
  /** `plan`: [[second, finger, x, y], …]; no place = the finger goes up. A finger that has a later place slides there. */
  const play = async ({ start, plan, secs, fps }) => {
    await page.evaluate((o) => window.__H.begin(o), { start, secs, pace: fps });
    const slot = 1 / Math.min(60, fps), ids = [...new Set(plan.map((p) => p[1]))];
    let r = null;
    for (let t = 0; t < secs - 1e-6; t += slot) {
      for (const id of ids) {
        const mine = plan.filter((p) => p[1] === id), k = mine.findLastIndex((p) => p[0] <= t + 1e-6), a = mine[k], b = mine[k + 1];
        if (!a || a.length < 4) { await hand.put(id); continue; }
        const u = b && b.length > 3 ? (t - a[0]) / (b[0] - a[0]) : 0;
        await hand.put(id, Math.round(a[2] + (u ? (b[2] - a[2]) * u : 0)), Math.round(a[3] + (u ? (b[3] - a[3]) * u : 0)));
      }
      r = await page.evaluate(([u, last]) => { const r = window.__H.go(u); return last ? r : null; }, [t + slot, t + slot >= secs - 1e-6]);
    }
    await hand.clear();
    await page.evaluate(() => window.__H.end());
    return r;
  };
  const lines = { kv7: [], lr50: [] }, turns = [];
  for (const fps of [30, 60, 120]) {
    // look; tap; run and shoot; aim by the button and shoot while turning
    const r = await play({ start: { ...P.run, gun: 'kv7', parts: { optic: 'reddot' } }, secs: 5.4, fps, plan: [
      [0.2, 1, ...EYE], [0.6, 1, EYE[0] + 120, EYE[1] + 20], [0.7, 1], [0.9, 1, EYE[0] + 120, EYE[1] + 20], [1.1, 1, EYE[0], EYE[1]], [1.2, 1],
      [1.4, 2, ...FIRE], [1.5, 2],
      [2, 3, ...STICK], [2.1, 3, STICK[0] + 45, STICK[1] - 10], [3.1, 3], [2.4, 2, ...FIRE], [2.8, 2, FIRE[0] - 40, FIRE[1] - 6], [2.9, 2],
      [3.4, 4, ...AIM], [3.5, 4], [4, 2, ...FIRE], [4.1, 2], [4.3, 1, ...EYE], [4.7, 1, EYE[0] - 90, EYE[1] - 12], [4.9, 1], [4.4, 2, ...FIRE], [4.8, 2]] });
    const all = judge(r), k = (t) => r.pictures[r.times.findIndex((x) => x >= t - 1e-6)];
    turns.push([(k(0.75).yaw - P.run.yaw) / DEG, k(0.75).pitch / DEG, (k(1.3).yaw - P.run.yaw) / DEG]);
    lines.kv7.push({ fps, r, all, shots: all.filter((x) => !x.between), up: all.filter((x) => x.between) });
    const q = await play({ start: { ...P.run, gun: 'lr50' }, secs: 4.4, fps, plan: [[0.4, 2, ...FIRE], [1.2, 2], [1.5, 1, ...EYE], [1.9, 1, EYE[0] + 60, EYE[1]], [2, 1], [2.4, 2, ...FIRE], [3.2, 2, FIRE[0] - 30, FIRE[1]], [3.3, 2]] }), qa = judge(q);
    lines.lr50.push({ fps, r: q, all: qa, shots: qa.filter((x) => !x.between), up: qa.filter((x) => x.between) });
  }
  if (TABLE) for (const [n, ls] of Object.entries(lines)) for (const l of ls) for (const x of l.all) console.log(`   phone ${n} ${l.fps} ${JSON.stringify({ t: +l.r.times[x.k].toFixed(3), ads: x.ads, aim: x.aim, line: x.line, miss: x.miss, dist: x.dist, scoped: x.scoped, between: x.between })}`);
  check('phone: a finger turns the view just as far at every frame rate', turns.every((t) => t.every((v, i) => Math.abs(v - turns[1][i]) < 0.35)) && turns[1][0] > 20 && Math.abs(turns[1][2]) < 0.4, turns.map((t) => t.map((v) => pc(v, 1)).join('° / ')).join('°, ') + '°');
  for (const [n, few] of [['kv7', 10], ['lr50', 2]]) {
    const ls = lines[n].map((l) => ({ ...l, n: l.shots.length, aim: max(l.shots, (x) => Math.max(x.aim, x.miss)), line: max(l.shots, (x) => x.line) }));
    check(`phone, ${n === 'kv7' ? 'KV7 with red dot: running, turning, aiming with several fingers' : 'LR50: the fire button raises the telescope first'}: every shot lands where the sights in the picture were`, ls.every((l) => l.n >= few && l.shots.every(sits)), each(ls, (l) => `${l.n} shots ≤ ${pc(l.aim)}°`));
  }
  const up = lines.kv7.flatMap((l) => l.up.map((x) => angle(unit(sub(x.at, l.r.pictures[x.k].eye)), l.r.pictures[x.k].ahead)));
  // one's own body by the buttons: up a wall, down on the ground and along it, the other weapon; and shots after each of them
  {
    const JUMP = await hand.at('jump'), LIE = await hand.at('prone'), OTHER = await hand.at('slot2'), UP = [STICK[0], STICK[1] - 45], shoot = (a, z) => { const o = []; for (let t = a; t < z; t += 0.3) o.push([t, 2, ...FIRE], [t + 0.12, 2]); return o; }, body = [];
    for (const fps of [30, 60, 120]) {
      const w = await play({ start: { ...P.high, gun: 'kv7', kick: 0 }, secs: 2.4, fps, plan: [[0.1, 3, ...STICK], [0.15, 3, ...UP], [0.35, 4, ...JUMP], [0.45, 4], [0.85, 3], ...shoot(0.6, 2.2)] });
      const l = await play({ start: { ...P.run, gun: 'kv7', kick: 0 }, secs: 4, fps, plan: [[0.2, 4, ...LIE], [0.3, 4], ...shoot(0.4, 3.7), [1, 3, ...STICK], [1.05, 3, ...UP], [2.2, 3], [2.6, 4, ...LIE], [2.7, 4]] });
      const o = await play({ start: { ...P.run, gun: 'kv7', kick: 0 }, secs: 1.8, fps, plan: [[0.2, 4, ...OTHER], [0.3, 4], ...shoot(0.45, 1.6)] });
      body.push({ fps, rose: max(w.pictures, (p) => p.pos[1]) - P.high.y, held: max(w.pictures, (p) => p.on), low: Math.min(...l.pictures.map((p) => p.eyeH)), way: len(sub(l.pictures.at(-1).pos, l.pictures[0].pos)), end: l.pictures.at(-1).eyeH, gun: o.pictures.at(-1).gun, all: [w, l, o].map((r) => judge(r)) });
    }
    if (TABLE) for (const x of body) console.log(`   phone body ${JSON.stringify({ ...x, all: x.all.map((a) => [a.length, max(a, (y) => Math.max(y.aim, y.miss))]) })}`);
    check('phone: up a wall, down on the ground, along it and up again, and the other weapon, each with its button', body.every((x) => x.rose > 1.9 && x.held > 0.9 && x.low < 0.45 && x.way > 0.8 && x.end > 1.55 && x.gun === 'p9'), body.map((x) => `${x.fps}: up ${pc(x.rose, 1)} m, crawled ${pc(x.way, 1)} m`).join(', '));
    check('phone: the shots in between and afterwards land where the sights in the picture were', body.every((x) => x.all.every((a) => a.filter((y) => !y.between).length > 1 && a.every((y) => y.between || sits(y)))), body.map((x) => `${x.fps}: ${x.all.map((a) => `${a.length} ≤ ${pc(max(a.filter((y) => !y.between), (y) => y.aim))}°`).join(', ')}`).join('; '));
  }
  // bandage and plate by a tap; a grenade held, aimed with the same finger and thrown by letting go; one put away again
  const items = [], BTN = { heal: await hand.at('heal'), plate: await hand.at('plate'), nade: await hand.at('nade'), cancel: await page.evaluate(() => { const b = document.querySelector('.tbtn[data-id="cancel"]'), h = b.classList.contains('hidden'); b.classList.remove('hidden'); const r = b.getBoundingClientRect(); b.classList.toggle('hidden', h); return [r.left + r.width / 2, r.top + r.height / 2]; }) };
  for (const fps of [30, 60, 120]) {
    const use = async (item, button, secs) => {
      const r = await play({ start: { ...P.run, gun: 'kv7', kick: 0, items: { [item]: 1 }, hp: 40 }, secs: secs + 0.8, fps, plan: [[0.2, 1, ...button], [0.3, 1]] });
      const a = r.pictures.findIndex((p) => p.use), b = r.pictures.findIndex((p) => p.count[item] === 0);
      return { late: r.times[a] - 0.2, took: r.times[b] - r.times[a] - secs, good: r.pictures.at(-1).hp - 40 + r.pictures.at(-1).armor, cues: r.cues.length, free: !r.pictures.at(-1).held.length };
    };
    const E = BTN.nade, aimed = [[0.2, 1, ...E], [0.5, 1, ...E], [0.8, 1, E[0] - 60, E[1] - 20]];
    items.push({
      fps, bandage: await use('bandage', BTN.heal, 1.6), plate: await use('plate', BTN.plate, 1.7),
      nade: flight(await play({ start: { ...P.run, gun: 'kv7', kick: 0, items: { frag: 1 } }, secs: 2.4, fps, plan: [...aimed, [1, 1]] }), 'frag'),
      kept: await play({ start: { ...P.run, gun: 'kv7', kick: 0, items: { frag: 1 } }, secs: 1.8, fps, plan: [...aimed, [0.9, 2, ...BTN.cancel], [1, 2], [1.1, 1]] }).then((r) => ({ count: r.pictures.at(-1).count.frag, thrown: r.thrown.length, held: r.pictures.at(-1).held.length })),
    });
  }
  if (TABLE) for (const x of items) console.log(`   phone ${JSON.stringify(x)}`);
  check('phone: a tap bandages and puts a plate in, in the time it takes, at every frame rate', items.every((x) => [[x.bandage, 30], [x.plate, 25]].every(([u, n]) => u.late < 0.12 && Math.abs(u.took) < 1 / x.fps + 2 / 60 + 1e-3 && Math.abs(u.good - n) < 0.5 && u.cues >= 4 && u.free)), items.map((x) => `${x.fps}: ${pc(x.bandage.took * 1000, 0)} and ${pc(x.plate.took * 1000, 0)} ms off`).join(', '));
  check('phone: a grenade is aimed and thrown with one finger, flies along the line shown, and can be put away', items.every((x) => x.nade.ok && !x.nade.count && !x.nade.twice && x.nade.offLine < 2 && x.nade.jump < 36 && x.kept.count === 1 && !x.kept.thrown && !x.kept.held), items.map((x) => `${x.fps}: ${pc(x.nade.offLine, 1)} cm`).join(', '));
  // a magazine that will not go in: the button lights up, and another tap on it drives it home
  const LOAD = await hand.at('reload'), taps = [];
  for (const fps of [30, 60, 120]) for (const again of [false, true]) {
    await page.evaluate((o) => window.__H.begin(o), { start: { ...P.run, gun: 'kv7', body: { stress: 1 }, keep: true, slips: 99 }, secs: 4, pace: fps });
    await page.evaluate(() => (window.__H.me().weapons[0].mag = 3));
    let from = 0, begun = 0, lit = false, dark = false, end = 0, tapped = false;
    for (let t = 1 / 30; t < 4 && !end; t += 1 / 30) {
      if (t > 0.2 && t < 0.235) await hand.put(1, ...LOAD);
      if (t > 0.3 && t < 0.335) await hand.put(1);
      const s = await page.evaluate((t) => { const r = window.__H.go(t), p = r.pictures.at(-1); return { t: r.times.at(-1), busy: p.busy, slip: p.slip, now: document.querySelector('.tbtn[data-id="reload"]').classList.contains('now') }; }, t);
      if (s.busy && !from) from = s.t;
      if (s.slip) { begun ||= s.t; lit ||= s.now; } else if (from) dark ||= !s.now;
      if (again && begun && !tapped && s.t > begun + 0.08) { await hand.put(1, ...LOAD); tapped = true; } else if (tapped) await hand.put(1);
      if (from && !s.busy) end = s.t;
    }
    await hand.clear();
    await page.evaluate(() => window.__H.end());
    taps.push({ fps, again, lit, dark, late: end - from - 1.95 });
  }
  if (TABLE) for (const x of taps) console.log(`   phone ${JSON.stringify(x)}`);
  check('phone: the reload button lights up while a magazine is stuck, and a second tap drives it home', taps.every((x) => x.lit && x.dark && (x.again ? x.late < 0.36 && x.late > 0.1 : Math.abs(x.late - 0.5) < 0.05 + 1 / 30)), taps.map((x) => `${x.fps}${x.again ? ' tapped' : ''}: ${pc(x.late, 2)} s`).join(', '));
  check('phone: shots while the weapon is still coming up leave the middle of the picture by next to nothing', up.length > 2 && max(up) < 0.7, `${up.length} shots ≤ ${pc(max(up), 2)}°`);
  await ctx.close();
};

/** Where the lit arms of a cross meet, within 16 px of the middle of a picture: the row of the level arms and the column of the upright one. */
const meet = async (png) => {
  const { data, info: { width: W, height: H } } = await createRequire(import.meta.url)('sharp')(png).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const n = 32, x0 = Math.round(W / 2) - 16, y0 = Math.round(H / 2) - 16, cols = new Array(n).fill(0), rows = new Array(n).fill(0);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const i = ((y0 + y) * W + x0 + x) * 3, w = Math.max(0, data[i] - Math.max(data[i + 1], data[i + 2]) - 45); cols[x] += w; rows[y] += w; }
  // around the strongest line only: the other arms count for nothing
  const at = (l) => { const k = l.indexOf(Math.max(...l)); let s = 0, m = 0; for (let i = Math.max(0, k - 2); i <= Math.min(n - 1, k + 2); i++) { const w = Math.max(0, l[i] - l[k] * 0.35); s += w; m += w * (i + 0.5); } return s ? m / s : null; };
  const x = at(cols), y = at(rows);
  return x === null || y === null ? null : [x0 + x, y0 + y];
};

/** Middle of the smallest patch of red light within `box` px of the middle of a picture; null if there is none. */
const spot = async (png, box) => {
  const { data, info: { width: W, height: H } } = await createRequire(import.meta.url)('sharp')(png).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const x0 = Math.round(W / 2 - box), y0 = Math.round(H / 2 - box), n = box * 2, red = (x, y) => { const i = ((y0 + y) * W + x0 + x) * 3; return Math.max(0, data[i] - Math.max(data[i + 1], data[i + 2]) - 45); };
  const seen = new Uint8Array(n * n), patches = [];
  for (let s = 0; s < n * n; s++) {
    if (seen[s] || !red(s % n, (s / n) | 0)) continue;
    const todo = [s], p = { w: 0, x: 0, y: 0, x0: n, x1: 0, y0: n, y1: 0 };
    seen[s] = 1;
    while (todo.length) {
      const k = todo.pop(), x = k % n, y = (k / n) | 0, w = red(x, y);
      p.w += w; p.x += w * (x + 0.5); p.y += w * (y + 0.5);
      p.x0 = Math.min(p.x0, x); p.x1 = Math.max(p.x1, x); p.y0 = Math.min(p.y0, y); p.y1 = Math.max(p.y1, y);
      for (const [a, b] of [[x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1]]) if (a >= 0 && b >= 0 && a < n && b < n && !seen[b * n + a] && red(a, b)) { seen[b * n + a] = 1; todo.push(b * n + a); }
    }
    if (p.w > 300) patches.push({ ...p, size: Math.max(p.x1 - p.x0, p.y1 - p.y0) });
  }
  const d = patches.filter((p) => p.size < 24).sort((a, b) => a.size - b.size)[0];
  return d ? [x0 + d.x / d.w, y0 + d.y / d.w] : null;
};

/** Real pictures: what the player sees under the sights is what gets hit, measured on the screen itself. */
const pictures = async ({ open }) => {
  const sharp = createRequire(import.meta.url)('sharp');
  const LIST = [['kv7', {}, 'hip'], ['kv7', {}], ['kv7', { optic: 'reddot' }], ['vx9', {}], ['vx9', { optic: 'holo' }], ['m12', {}], ['sr3', {}], ['sr3', { optic: 'ranger3x' }], ['lr50', {}], ['p9', {}], ['p9', { optic: 'reddot' }], ['kv7', { optic: 'reddot' }, 'shoulder'],
    ['kv7', { optic: 'reddot' }, 'moving'], ['vx9', { optic: 'holo' }, 'moving'], ['sr3', { optic: 'ranger3x' }, 'moving'], ['p9', { optic: 'reddot' }, 'moving']];
  for (const [format, size, touch] of [['desktop', [1280, 720], false], ['phone', [844, 390], true]]) {
    const { page, ctx } = await open({ size, touch, sharp: true, settings: { quality: touch ? 'mobile-high' : 'pc-high' } }), P = await page.evaluate(places), marks = [];
    const hand = touch && (await fingersOf(page, ctx)), FIRE = touch && (await hand.at('fire')), AIM = touch && (await hand.at('ads')), go = (t) => page.evaluate((t) => void window.__H.go(t), t);
    for (const [gun, parts, how] of touch ? LIST.filter(([g, p, h]) => (p.optic === 'reddot' && g === 'kv7' && h !== 'shoulder') || g === 'lr50' || h === 'hip') : LIST) {
      const name = `${label(gun, parts)}${how ? ` ${how}` : ''}`, file = join(out, `handling-${format}-${name.replace(/\W+/g, '-').toLowerCase()}`);
      // moving: sideways and at the end of a quick turn, so that the sights are well off the middle of the picture
      const moving = how === 'moving', acts = touch ? [] : [...(how === 'hip' ? [] : [[0.1, 'Mouse2', true]]), ...(moving ? [[0.8, 'KeyD', true], [1.6, 'KeyD', false]] : []), [1.5, 'Mouse0', true], [1.55, 'Mouse0', false]];
      await page.evaluate((o) => { window.__dry = true; window.__H.begin(o); }, { start: { ...P.run, gun, parts, tpp: how === 'shoulder', kick: 0 }, secs: 9, pace: 60, acts, turns: moving && !touch ? [[1.4, 1.5, -5, 0.8]] : [] });
      // on glass: a tap on aim, then one on fire; the telescope comes with the fire button and shoots when the finger lets go
      if (touch && gun === 'lr50') await hand.put(1, ...FIRE);
      else if (touch && how !== 'hip') { await hand.put(1, ...AIM); await go(0.1); await hand.put(1); }
      if (touch && moving) {
        await go(0.8); await hand.put(3, 150, 270); await go(0.85); await hand.put(3, 195, 270);
        await go(1.2); await hand.put(4, 640, 150);
        for (let k = 0; k < 5; k++) { await go(1.4 + k / 60); await hand.put(4, 640 - 18 * (k + 1), 150 + 3 * (k + 1)); }
      }
      await go(1.5 - 1 / 60);
      if (touch && moving) await hand.put(4, 640 - 18 * 6, 150 + 3 * 6);
      await page.evaluate(() => { window.__dry = false; window.__H.go(1.5); window.__eye = window.__H.eye(); });
      const png = await page.screenshot({ path: `${file}.png`, timeout: 120000 });
      await page.evaluate(() => void (window.__dry = true));
      if (touch && gun === 'lr50') await hand.put(1);
      else if (touch) await hand.put(2, ...FIRE);
      // the player has moved on by one step when the shot falls: seen from there, on the picture the trigger was pulled at
      const hit = await page.evaluate(() => { const a = window.__H.look().eye, r = window.__H.go(1.6), s = r.shots[0], b = r.pictures[s.k].eye; window.__H.end(); return window.__eye(s.to.map((v, i) => v - b[i] + a[i])); });
      if (touch) await hand.clear();
      // the lit dot: the small patch of red light around the middle (rings and hairs are larger)
      const lit = (parts.optic || gun === 'lr50') && how !== 'shoulder' && how !== 'hip', dot = lit ? await (gun === 'lr50' ? meet(png) : spot(png, 60)) : null, seen = lit ? dot : [size[0] / 2, size[1] / 2], off = seen ? Math.hypot(hit.x - seen[0], hit.y - seen[1]) : 999;
      const kind = lit ? 'the lit mark' : how ? 'the middle' : null, away = seen ? Math.hypot(seen[0] - size[0] / 2, seen[1] - size[1] / 2) : 0;
      if (kind) marks.push({ name, kind, off, away, moving, deg: off * hit.deg });
      // for the eye: where it hit, drawn over the picture
      const c = 150, x0 = Math.max(0, Math.round(hit.x - c)), y0 = Math.max(0, Math.round(hit.y - c));
      await sharp(png).composite([{ input: Buffer.from(`<svg width="${size[0]}" height="${size[1]}"><g stroke="#3f6" stroke-width="1" fill="none"><circle cx="${hit.x}" cy="${hit.y}" r="11"/><path d="M${hit.x - 22} ${hit.y}h10M${hit.x + 12} ${hit.y}h10M${hit.x} ${hit.y + 12}v10"/></g></svg>`) }]).toBuffer().then((b) => sharp(b).extract({ left: x0, top: y0, width: Math.min(2 * c, size[0] - x0), height: Math.min(2 * c, size[1] - y0) }).resize(600).jpeg({ quality: 88 }).toFile(`${file}-hit.jpg`));
    }
    check(`${format}: on the screen itself the hit lies under the mark one aims with`, marks.length >= (touch ? 4 : 11) && marks.every((m) => m.off < 1), marks.map((m) => `${m.name}: ${pc(m.off, 1)} px from ${m.kind}${m.moving ? `, which stood ${pc(m.away, 0)} px off the middle` : ''}`).join(', '));
    check(`${format}: the sights really were off the middle while moving`, marks.filter((m) => m.moving).every((m) => m.away > 2), marks.filter((m) => m.moving).map((m) => `${m.name}: ${pc(m.away, 1)} px`).join(', '));
    await ctx.close();
  }
};

await run();
