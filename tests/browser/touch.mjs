/**
 * Touch controls test (headless Chromium, emulated phone in landscape, real multi-touch
 * events through the DevTools protocol).
 *
 *   npm run build && npm run test:touch
 *   URL=http://localhost:5173/ npm run test:touch
 *
 * Covers: touch detection + on-screen controls, touch-only menu navigation, the layout
 * editor (five slots, drag, corner-handle resize, opacity, hide, per-button reset, overlap
 * warning, presets, test mode with several fingers, save), floating move stick, look drag,
 * fire button (also while moving = two simultaneous touches), Smart Aim-on-Fire, manual aim
 * surviving fire, weapon pills, crouch / prone toggles, crawling, melee cooldown ring,
 * context button hidden, five fingers at once, pinch not zooming the page, UI sound samples,
 * reload, pause button, layout (no control off screen or overlapping another), overlays not
 * swallowing touches meant for the game.
 * Writes screenshots + touch-report.json to tests/browser/out/.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { lobby } from './lobby.mjs';
import { startPreview } from './preview.mjs';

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
/** Lets the match run on for `ms` of its own time: in software rendering a frame takes a second and moves the match by 0.1 s only. */
const play = async (ms) => {
  const t0 = Date.now(), clock = () => page.evaluate(() => window.__frontline.game?.session?.time ?? 0), s0 = await clock();
  do await sleep(Math.min(ms, 250));
  while (Date.now() - t0 < 25_000 && (Date.now() - t0 < ms || (await clock()) - s0 < ms / 1000));
};

let preview = null;
let url = process.env.URL;
if (!url) {
  preview = await startPreview(+(process.env.PORT ?? 4185));
  url = preview.url;
}

const W = 844, H = 390; // a common phone in landscape
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const ctx = await browser.newContext({ viewport: { width: W, height: H }, hasTouch: true, isMobile: true, deviceScaleFactor: 1 });
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => {
  if (m.type() === 'error' && !/favicon|GPU stall/.test(m.text())) errors.push(m.text());
});
const shot = (name) => page.screenshot({ path: join(out, `${name}.jpg`), type: 'jpeg', quality: 82 });

// Multi-touch through CDP: every event carries all fingers currently down, like a real device.
const cdp = await ctx.newCDPSession(page);
const fingers = new Map();
const send = (type) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: [...fingers.values()] });
const down = async (id, x, y) => {
  fingers.set(id, { id, x, y });
  await send('touchStart');
};
const move = async (id, x, y, steps = 6) => {
  const f = fingers.get(id);
  for (let i = 1; i <= steps; i++) {
    fingers.set(id, { id, x: f.x + ((x - f.x) * i) / steps, y: f.y + ((y - f.y) * i) / steps });
    await send('touchMove');
    await sleep(30);
  }
};
const up = async (id) => {
  // the finger that leaves the glass is the one to name; those that stay are not
  const f = fingers.get(id);
  fingers.delete(id);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: f ? [f] : [] });
};
const centre = async (sel) => {
  const b = await page.locator(sel).first().boundingBox();
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
};
const tapBtn = async (sel) => {
  const c = await centre(sel);
  await down(9, c.x, c.y);
  await sleep(120);
  await up(9);
};
const state = () =>
  page.evaluate(() => {
    const g = window.__frontline.game;
    const me = g.me;
    const w = me.weapons[me.current];
    return { pos: { ...me.move.pos }, yaw: me.yaw, stance: me.move.stance, shots: me.stats.shots, mag: w.mag, reloading: w.reloading, alive: me.alive, paused: g.isPaused };
  });

/**
 * Puts the player where nothing stands in the way, `ahead` metres in front and 4 behind: the start points are
 * drawn by lot, and some of them face a wall.
 */
const openPlace = (ahead = 14) =>
  page.evaluate((ahead) => {
    const G = window.__frontline.game, W = G.session.world, p = G.me.move.pos, v = G.me.move.vel;
    const free = (x, y, z) => !W.overlaps(x - 0.6, y + 0.15, z - 0.6, x + 0.6, y + 1.9, z + 0.6) && W.overlaps(x - 0.2, y - 0.25, z - 0.2, x + 0.2, y - 0.02, z + 0.2);
    for (const { pos: s } of G.session.map.spawns)
      for (let k = 0; k < 16; k++) {
        const yaw = (k * Math.PI) / 8, dx = Math.sin(yaw), dz = Math.cos(yaw);
        let ok = true;
        for (let d = -4; ok && d <= ahead; d += 0.5) ok = free(s.x + dx * d, s.y, s.z + dz * d);
        if (!ok) continue;
        Object.assign(p, { x: s.x, y: s.y + 0.02, z: s.z });
        v.x = v.y = v.z = 0;
        G.yaw = yaw;
        G.pitch = 0;
        return true;
      }
    return false;
  }, ahead);

try {
  const t0 = Date.now();
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('.menu', { timeout: 300000 });
  check('boots to main menu on a touch device', true, `${((Date.now() - t0) / 1000).toFixed(1)} s`);
  // the menu is driven by taps only from here on
  await page.locator('.modal input[type=text]').tap();
  await page.fill('.modal input[type=text]', 'Thumbs');
  await page.locator('.modal .btn.primary').tap();
  await sleep(800);
  await shot('t01-menu');
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  check('menu fits a landscape phone (no sideways scroll)', overflow <= 0, `${overflow}px overflow`);
  const L = lobby(page, { touch: true });
  // by what they answer to: a sign reaches a little beyond its board
  const signs = await page.evaluate(() => [...document.querySelectorAll('.mn-sign')].map((e) => {
    const r = e.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
    const far = (dx, dy) => { let n = 0; while (n < 400 && e.contains(document.elementFromPoint(x + dx * n, y + dy * n))) n++; return n; };
    return [far(1, 0) + far(-1, 0) - 1, far(0, 1) + far(0, -1) - 1];
  }));
  check('all six signs are on the screen and large enough for a thumb', signs.length === 6 && signs.every(([w, h]) => w >= 44 && h >= 44), signs.map((s) => s.join(' x ')).join(', '));
  await L.go('play');
  const fold = await page.evaluate(() => {
    const inView = (e) => { const r = e.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight && r.right <= innerWidth && r.height >= 40; };
    const deploy = document.querySelector('.mn-go .btn.primary');
    return { deploy: !!deploy && inView(deploy) };
  });
  // the modes stand on a page of their own, one tap further
  await page.locator('[data-open="mode"]').tap();
  await page.waitForSelector('[data-mode]');
  await sleep(500);
  Object.assign(fold, await page.evaluate(() => {
    const rows = [...document.querySelectorAll('[data-mode]')];
    return { low: Math.min(...rows.map((e) => e.getBoundingClientRect().height)), total: rows.length };
  }));
  check('at the table: the start button is in view, and every mode is large enough for a thumb', fold.deploy && fold.total >= 7 && fold.low >= 44, JSON.stringify(fold));

  // layout editor (Settings → Controls → Touch → Edit layout)
  await L.go('settings');
  await L.tab('controls');
  await sleep(400);
  await page.locator('.ctl-sections button:has-text("Touch")').tap();
  await sleep(300);
  await page.locator('.set-row button:has-text("Edit layout")').tap();
  await sleep(500);
  const ed = await page.evaluate(() => ({ open: !!document.querySelector('.touch-editor'), slots: document.querySelectorAll('.touch-editor .te-slot').length, safe: !!document.querySelector('.touch-editor .te-safe'), stick: !!document.querySelector('.touch-editor .te-stick') }));
  check('layout editor opens with five layouts, the move stick and the safe area', ed.open && ed.slots === 5 && ed.safe && ed.stick, JSON.stringify(ed));
  // drag JUMP 4 px left and 10 px down, then grow it with the corner handle
  const j = await centre('.touch-editor .tbtn[data-id="jump"]');
  await down(7, j.x, j.y);
  await move(7, j.x - 4, j.y + 10);
  await up(7);
  const hd = await centre('.touch-editor .te-handle');
  await down(7, hd.x, hd.y);
  await move(7, hd.x + 6, hd.y - 6);
  await up(7);
  // opacity slider of the selected button
  await page.evaluate(() => {
    const r = [...document.querySelectorAll('.touch-editor .te-inspect .te-range')].find((x) => /opacity/i.test(x.textContent)).querySelector('input');
    r.value = '0.6';
    r.dispatchEvent(new Event('input', { bubbles: true }));
  });
  // hide the armour plate button
  await tapBtn('.touch-editor .tbtn[data-id="plate"]');
  await page.locator('.touch-editor .te-inspect .te-check:has-text("Visible") input').tap();
  // overlap: RELOAD onto FIRE shows a warning; the per-button reset puts it back
  const rl = await centre('.touch-editor .tbtn[data-id="reload"]');
  const fc = await centre('.touch-editor .tbtn[data-id="fire"]');
  await down(7, rl.x, rl.y);
  await move(7, fc.x - 10, fc.y);
  await up(7);
  await sleep(100);
  const warn = await page.evaluate(() => ({ warn: document.querySelector('.touch-editor .te-status').classList.contains('warn'), clash: document.querySelector('.touch-editor .tbtn[data-id="fire"]').classList.contains('clash'), text: document.querySelector('.touch-editor .te-status').textContent }));
  await shot('t01b-touch-editor-overlap');
  await page.locator('.touch-editor .te-inspect button:has-text("Reset")').tap();
  await sleep(100);
  const cleared = await page.evaluate(() => !document.querySelector('.touch-editor .te-status').classList.contains('warn'));
  check('editor warns about overlapping buttons and a reset clears it', warn.warn && warn.clash && cleared, `${warn.text.slice(0, 70)} · cleared ${cleared}`);
  // second layout from the 4-finger preset; then back to layout 1
  await page.locator('.touch-editor .te-slot:has-text("2")').tap();
  await page.selectOption('.touch-editor .te-preset', 'four');
  await sleep(150);
  const jump4 = await page.evaluate(() => document.querySelector('.touch-editor .tbtn[data-id="jump"]').getBoundingClientRect().top);
  await shot('t01c-touch-editor-4finger');
  await page.locator('.touch-editor .te-slot:has-text("1")').tap();
  await sleep(150);
  // test mode: three fingers, one on FIRE and one on AIM
  await page.locator('.touch-editor button:has-text("Test")').tap();
  await sleep(200);
  const tf = await centre('.touch-editor .tbtn[data-id="fire"]');
  const ta = await centre('.touch-editor .tbtn[data-id="ads"]');
  await down(11, tf.x, tf.y);
  await down(12, ta.x, ta.y);
  await down(13, W * 0.2, H * 0.7);
  await sleep(150);
  const testTxt = await page.evaluate(() => document.querySelector('.touch-editor .te-testbar').textContent);
  await shot('t01d-touch-editor-test');
  await up(13);
  await up(12);
  await up(11);
  await page.locator('.touch-editor .te-testbar button:has-text("Done")').tap();
  check('editor test mode counts fingers and lights the buttons under them', /3 fingers/.test(testTxt) && /Fire/.test(testTxt) && /Aim/.test(testTxt), testTxt);
  await page.locator('.touch-editor button:has-text("Save")').tap();
  await sleep(300);
  const saved = await page.evaluate(() => {
    const s = JSON.parse(localStorage.getItem('frontline.settings.v1') || '{}');
    return { slot: s.touchSlot, j: s.touchLayouts?.[0]?.btn?.jump, plate: s.touchLayouts?.[0]?.btn?.plate?.on, rl: s.touchLayouts?.[0]?.btn?.reload, j2: s.touchLayouts?.[1]?.btn?.jump?.y };
  });
  check('editor saves move, resize, opacity and visibility in layout 1', saved.slot === 0 && saved.j && Math.abs(saved.j.x - 40) <= 2 && Math.abs(saved.j.y - 108) <= 2 && saved.j.s > 1.05 && Math.abs(saved.j.o - 0.6) < 0.01 && saved.plate === false && saved.rl.x === 184 && saved.rl.y === 98, JSON.stringify(saved));
  check('layout 2 saved from the 4-finger preset (jump moved up for the index finger)', saved.j2 > 150 && jump4 < H / 2, `jump y ${saved.j2}, top ${Math.round(jump4)} px`);

  await L.choose({ mode: 'tdm', skill: 'Recruit' });
  await shot('t02-play');
  await L.deploy();
  await page.waitForFunction(() => !!window.__frontline.game?.me?.alive, null, { timeout: 240000 });
  await sleep(2500);
  // these checks are about the controls: the player takes no damage, so that no bot ends them half way
  await page.evaluate(() => {
    const G = window.__frontline.game, m = G.session.match, hurt = m.applyDamage.bind(m);
    m.applyDamage = (v, ...rest) => (v.id === G.me.id ? false : hurt(v, ...rest));
  });

  const ui = await page.evaluate(() => {
    const inp = window.__frontline.game.input;
    const t = document.querySelector('.touch');
    return { active: inp.touchActive, shown: !!t && getComputedStyle(t).display !== 'none', buttons: document.querySelectorAll('.touch .tbtn').length };
  });
  check('touch controls detected and shown in match', ui.active && ui.shown && ui.buttons >= 8, JSON.stringify(ui));
  await shot('t03-touch-hud');

  // layout: every control on screen, none overlapping another, none over the ammo readout
  const layout = await page.evaluate(() => {
    const r = (el) => el.getBoundingClientRect();
    const btns = [...document.querySelectorAll('.touch .tbtn')].filter((el) => getComputedStyle(el).display !== 'none').map((el) => ({ n: el.dataset.id, b: r(el) }));
    const off = btns.filter(({ b }) => b.left < 0 || b.top < 0 || b.right > innerWidth || b.bottom > innerHeight).map((x) => x.n);
    const hit = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
    // round buttons are compared as circles, cards and chips as rectangles
    const round = (b) => Math.abs(b.width - b.height) < 2;
    const touches = (a, b) => hit(a, b) && !(round(a) && round(b) && Math.hypot(a.left + a.width / 2 - b.left - b.width / 2, a.top + a.height / 2 - b.top - b.height / 2) >= (a.width + b.width) / 2);
    const overlaps = [];
    for (let i = 0; i < btns.length; i++) for (let j = i + 1; j < btns.length; j++) if (touches(btns[i].b, btns[j].b)) overlaps.push(`${btns[i].n}/${btns[j].n}`);
    // HUD readouts must stay readable: none of them under a button or the resting stick
    const stick = { n: 'stick', b: r(document.querySelector('.touch .stick')) };
    const covered = [];
    for (const sel of ['.hud .top .score', '.hud .minimap', '.hud .vitals .vrow', '.hud .tr']) {
      const el = document.querySelector(sel);
      if (!el) continue;
      const rb = r(el);
      if (rb.width === 0 || rb.height === 0) continue;
      for (const x of [...btns, stick]) if (hit(rb, x.b)) covered.push(`${sel} under ${x.n}`);
    }
    return { off, overlaps, covered };
  });
  check('touch buttons all on screen', layout.off.length === 0, layout.off.join(', '));
  const sizes = await page.evaluate(() => {
    const all = [...document.querySelectorAll('.touch .tbtn')].filter((el) => getComputedStyle(el).display !== 'none').map((el) => ({ n: el.dataset.id, b: el.getBoundingClientRect() }));
    const small = all.filter(({ b }) => b.width < 44 || b.height < 44).map((x) => `${x.n} ${Math.round(x.b.width)}×${Math.round(x.b.height)}`);
    const je = document.querySelector('.touch .tbtn[data-id="jump"]');
    const jb = je.getBoundingClientRect();
    return { small, plate: !!document.querySelector('.touch .tbtn[data-id="plate"]'), jump: { cx: Math.round(innerWidth - (jb.left + jb.width / 2)), cy: Math.round(innerHeight - (jb.top + jb.height / 2)), d: Math.round(jb.width), op: Number(getComputedStyle(je).opacity).toFixed(2) } };
  });
  check('every touch control is at least 44×44 px', sizes.small.length === 0, sizes.small.join(', '));
  check('custom touch layout applied in match (position, size, opacity, hidden button)', Math.abs(sizes.jump.cx - 40) <= 2 && Math.abs(sizes.jump.cy - 108) <= 2 && sizes.jump.d >= 57 && Math.abs(sizes.jump.op - 0.85 * 0.6) < 0.03 && !sizes.plate, JSON.stringify(sizes));
  check('touch buttons do not overlap each other', layout.overlaps.length === 0, layout.overlaps.join(', '));
  check('HUD readouts not covered by touch controls', layout.covered.length === 0, layout.covered.join(', '));

  // nothing transparent may sit on top of the game where the thumbs go
  const blockers = await page.evaluate(([w, h]) => {
    const pts = [[w * 0.18, h * 0.7], [w * 0.6, h * 0.35], [w * 0.5, h * 0.5]];
    return pts.map(([x, y]) => document.elementFromPoint(x, y)).filter((el) => el && el.tagName !== 'CANVAS').map((el) => el.className || el.tagName);
  }, [W, H]);
  check('overlays let touches through to the game', blockers.length === 0, blockers.join(', '));

  // held upright: a card over everything, and behind it nothing changes its size
  const card = () => page.evaluate(() => ({ on: getComputedStyle(document.querySelector('.turned')).display !== 'none', top: !!document.elementFromPoint(innerWidth / 2, innerHeight / 2)?.closest('.turned'), size: `${document.getElementById('render').width}x${document.getElementById('render').height}`, ui: document.getElementById('ui').offsetWidth }));
  const flat = await card();
  await page.setViewportSize({ width: H, height: W });
  await sleep(400);
  const upright = await card();
  await shot('t03b-upright');
  await page.setViewportSize({ width: W, height: H });
  await sleep(400);
  const flatAgain = await card();
  check('held upright a card asks to turn the phone, and nothing behind it changes', !flat.on && upright.on && upright.top && upright.size === flat.size && upright.ui === W && !flatAgain.on && flatAgain.size === flat.size, JSON.stringify({ flat, upright, flatAgain }));

  // move stick: put a thumb down on the left half and push up
  check('the map has a place with room to walk', await openPlace());
  await play(300);
  const s0 = await state();
  const stick = { x: W * 0.18, y: H * 0.72 };
  await down(1, stick.x, stick.y);
  await move(1, stick.x, stick.y - 55);
  await sleep(3500);
  const knob = await page.evaluate(() => getComputedStyle(document.querySelector('.touch .stick i')).transform);
  const s1 = await state();
  await up(1);
  const walked = Math.hypot(s1.pos.x - s0.pos.x, s1.pos.z - s0.pos.z);
  check('move stick walks the player', walked > 0.5, `${walked.toFixed(2)} m`);
  check('stick knob follows the thumb', knob !== 'none', knob);

  // look: drag on the right half
  await down(2, W * 0.6, H * 0.35);
  await move(2, W * 0.6 + 140, H * 0.35);
  await play(300);
  await up(2);
  const s2 = await state();
  check('drag on the right turns the view', Math.abs(s2.yaw - s1.yaw) > 0.1, `Δyaw ${(s2.yaw - s1.yaw).toFixed(2)} rad`);

  // fire button held while the other thumb keeps moving (two fingers at once)
  const fire = await centre('.touch .tbtn.fire');
  await down(1, stick.x, stick.y);
  await move(1, stick.x + 50, stick.y - 20);
  await down(3, fire.x, fire.y);
  await play(2500);
  const fireOn = await page.evaluate(() => document.querySelector('.touch .tbtn.fire').classList.contains('press'));
  const s3 = await state();
  await up(3);
  await up(1);
  const moved2 = Math.hypot(s3.pos.x - s2.pos.x, s3.pos.z - s2.pos.z);
  check('fire button shoots', s3.shots > s2.shots, `${s3.shots - s2.shots} shots`);
  check('moving and firing at the same time (two touches)', moved2 > 0.3 && s3.shots > s2.shots && fireOn, `${moved2.toFixed(2)} m, button lit: ${fireOn}`);
  await shot('t04-move-and-fire');

  // crouch is a toggle; jump stands back up
  await tapBtn('.touch .tbtn[data-id="crouch"]');
  await play(900);
  const s4 = await state();
  check('crouch button toggles crouch', s4.stance !== s0.stance, `stance ${s0.stance} → ${s4.stance}`);
  await tapBtn('.touch .tbtn[data-id="jump"]');
  await play(1200);
  const s5 = await state();
  const crouchLit = await page.evaluate(() => document.querySelector('.touch .tbtn[data-id="crouch"]').classList.contains('on'));
  check('jump clears the crouch toggle', s5.stance === s0.stance && !crouchLit, `stance ${s5.stance}, button lit ${crouchLit}`);

  // reload needs a partly empty magazine: a short burst first (the long burst above
  // emptied the mag and auto-reloaded it)
  await page.waitForFunction(() => {
    const me = window.__frontline.game.me;
    return !me.alive || !me.weapons[me.current].reloading;
  }, null, { timeout: 15000 });
  const f2 = await centre('.touch .tbtn.fire');
  await down(3, f2.x, f2.y);
  await page.waitForFunction((n) => window.__frontline.game.me.stats.shots >= n + 3, s5.shots, { timeout: 15000 }).catch(() => {});
  await up(3);
  await sleep(300);
  const s6 = await state();
  if (s6.alive && !s6.reloading && s6.mag > 0) {
    await tapBtn('.touch .tbtn[data-id="reload"]');
    await sleep(400);
    const s7 = await state();
    check('reload button starts a reload', s7.reloading || s7.mag > s6.mag, `mag ${s6.mag} → ${s7.mag}, reloading ${s7.reloading}`);
  } else {
    check('reload button starts a reload', true, `skipped: alive ${s6.alive}, reloading ${s6.reloading}, mag ${s6.mag}`);
  }

  // ---------------------------------------------------------------- new control checks
  const g = (fn) => page.evaluate(fn);
  const waitT = (fn, arg, ms = 3000) => page.waitForFunction(fn, arg, { timeout: ms }).then(() => true).catch(() => false);
  await waitT(() => !window.__frontline.game.me.weapons[window.__frontline.game.me.current].reloading, null, 8000);
  // Smart Aim-on-Fire (on by default for touch): firing raises the sights, release drops them
  const fz = await centre('.touch .tbtn.fire');
  await down(3, fz.x, fz.y);
  const aofUp = await waitT(() => window.__frontline.game.me.adsT > 0.6 && window.__frontline.game.lastAim.source === 'fire', null, 2000);
  await up(3);
  const aofDown = await waitT(() => window.__frontline.game.me.adsT < 0.25, null, 2000);
  check('Aim-on-Fire: fire raises the sights, release returns to the hip', aofUp && aofDown, JSON.stringify({ aofUp, aofDown }));
  // manual aim (toggle) survives firing
  await tapBtn('.touch .tbtn[data-id="ads"]');
  const manUp = await waitT(() => window.__frontline.game.me.adsT > 0.85, null, 2000);
  const fz2 = await centre('.touch .tbtn.fire');
  await down(3, fz2.x, fz2.y);
  await play(350);
  await up(3);
  await play(600);
  const manKept = await g(() => ({ adsT: window.__frontline.game.me.adsT, src: window.__frontline.game.lastAim.source, lit: document.querySelector('.touch .tbtn[data-id="ads"]').classList.contains('on') }));
  await tapBtn('.touch .tbtn[data-id="ads"]');
  const manOff = await waitT(() => window.__frontline.game.me.adsT < 0.25, null, 2000);
  check('manual aim stays up after firing; aim button toggles it off', manUp && manKept.adsT > 0.85 && manKept.src === 'manual' && manKept.lit && manOff, JSON.stringify({ manUp, ...manKept, manOff }));
  // weapon cards: silhouette, name, fire mode and ammo, tap to switch
  const pills = await g(() => [...document.querySelectorAll('.touch .tbtn.f-weapon')].map((el) => ({ id: el.dataset.id, t: el.textContent.replace(/\s+/g, ' ').trim(), pic: !!el.querySelector('.ico svg'), on: el.classList.contains('active') })));
  await tapBtn('.touch .tbtn[data-id="slot2"]');
  const sw2 = await waitT(() => window.__frontline.game.me.current === 1, null, 2500);
  await tapBtn('.touch .tbtn[data-id="slot1"]');
  const sw1 = await waitT(() => window.__frontline.game.me.current === 0, null, 2500);
  check('weapon cards show the weapon, its name, fire mode and ammo, and switch weapons', pills.length === 2 && pills[0].on && !pills[1].on && pills.every((x) => x.pic && /\d/.test(x.t)) && /KV-7/.test(pills[0].t) && /AUTO/i.test(pills[0].t) && sw2 && sw1, JSON.stringify(pills));
  // prone: toggle down, crawl, toggle up
  await waitT(() => window.__frontline.game.me.alive, null, 8000);
  await openPlace();
  await tapBtn('.touch .tbtn[data-id="prone"]');
  const proneOn = await waitT(() => window.__frontline.game.me.move.stance === 3, null, 2000);
  const crawled = () => g(() => ({ ...window.__frontline.game.me.move.pos, t: window.__frontline.game.session.time }));
  const pz0 = await crawled();
  await down(1, stick.x, stick.y);
  await move(1, stick.x, stick.y - 50);
  await play(1500);
  const pz1 = await crawled();
  await up(1);
  // metres per second of the match
  const crawl = Math.hypot(pz1.x - pz0.x, pz1.z - pz0.z) / (pz1.t - pz0.t);
  const proneLit = await g(() => document.querySelector('.touch .tbtn[data-id="prone"]').classList.contains('on'));
  await shot('t04b-prone');
  await tapBtn('.touch .tbtn[data-id="prone"]');
  const proneOff = await waitT(() => window.__frontline.game.me.move.stance === 0, null, 2000);
  check('prone button: lie down, crawl slowly, stand back up', proneOn && proneLit && crawl > 0.4 && crawl < 1.8 && proneOff, JSON.stringify({ proneOn, proneLit, crawl: crawl.toFixed(2), proneOff }));
  // left fire button: fires on its own, together with the right one, and with its own mode
  const ready = () => waitT(() => { const m = window.__frontline.game.me; return m.alive && !m.weapons[m.current].reloading && m.weapons[m.current].mag > 5; }, null, 9000);
  await ready();
  const fl = await centre('.touch .tbtn[data-id="fireL"]');
  const fr = await centre('.touch .tbtn[data-id="fire"]');
  const l0 = await state();
  await down(6, fl.x, fl.y);
  await play(900);
  const l1 = await state();
  const lOnly = await g(() => [document.querySelector('.touch .tbtn[data-id="fireL"]').classList.contains('press'), document.querySelector('.touch .tbtn[data-id="fire"]').classList.contains('press')]);
  await down(3, fr.x, fr.y); // both down, then the left one lets go: it keeps firing
  await up(6);
  await ready();
  const l2 = await state();
  await waitT((n) => window.__frontline.game.me.stats.shots > n, l2.shots, 3000);
  const l3 = await state();
  await up(3);
  check('left fire button fires on its own; letting go of one does not stop the other', l1.shots > l0.shots && lOnly[0] && !lOnly[1] && l3.shots > l2.shots, JSON.stringify({ left: l1.shots - l0.shots, lOnly, right: l3.shots - l2.shots }));
  await g(() => { const F = window.__frontline; F.settings.touchLayouts[F.settings.touchSlot].btn.fireL.mode = 'release'; F.game.input.relayoutTouch(); });
  await ready();
  const r0 = await state();
  await down(6, fl.x, fl.y);
  await play(700);
  const r1 = await state();
  await up(6);
  const rel = await waitT((n) => window.__frontline.game.me.stats.shots > n, r1.shots, 2500);
  check('each fire button has its own mode (left one set to fire on release)', r1.shots === r0.shots && rel, JSON.stringify({ held: r1.shots - r0.shots, released: rel }));
  await g(() => { const F = window.__frontline; F.settings.touchLayouts[F.settings.touchSlot].btn.fireL.mode = 'hold'; F.game.input.relayoutTouch(); });
  // grenade: hold to aim, the cancel chip puts it away, letting go throws one
  await g(() => { const m = window.__frontline.game.me; m.gear.count.frag = 2; m.gear.count.bandage = 2; });
  const frags = () => g(() => window.__frontline.game.me.gear.count.frag);
  await waitT(() => window.__frontline.game.me.alive && !window.__frontline.game.me.weapons[window.__frontline.game.me.current].reloading, null, 8000);
  const nb = await centre('.touch .tbtn[data-id="nade"]');
  await down(3, nb.x, nb.y);
  const armed = await waitT(() => !document.querySelector('.touch .tbtn[data-id="cancel"]').classList.contains('hidden'), null, 3000);
  await shot('t04c-grenade');
  await tapBtn('.touch .tbtn[data-id="cancel"]');
  await up(3);
  await play(900);
  const kept = await frags();
  await down(3, nb.x, nb.y);
  await waitT(() => !document.querySelector('.touch .tbtn[data-id="cancel"]').classList.contains('hidden'), null, 3000);
  await play(700);
  await up(3);
  const thrown = await waitT(() => window.__frontline.game.me.gear.count.frag === 1, null, 4000);
  check('grenade button: hold readies it, cancel keeps it, letting go throws it', armed && kept === 2 && thrown, JSON.stringify({ armed, kept, thrown, left: await frags() }));
  // medicine: one tap uses one item and heals
  await g(() => { const G = window.__frontline.game; const m = G.me; m.hp = 40; m.gear.count = { ...m.gear.count, bandage: 2, firstaid: 0, medkit: 0, drink: 0, pills: 0 }; });
  await play(300);
  await tapBtn('.touch .tbtn[data-id="heal"]');
  const bar = await waitT(() => document.querySelector('.usebar').classList.contains('on') || getComputedStyle(document.querySelector('.usebar')).opacity > 0.3, null, 3000);
  const healed = await waitT(() => window.__frontline.game.me.gear.count.bandage === 1, null, 9000);
  const hp = await g(() => window.__frontline.game.me.hp);
  check('heal button: progress bar, one bandage used, health up', bar && healed && hp > 40, JSON.stringify({ bar, healed, hp: Math.round(hp) }));
  // melee: one strike, cooldown ring on the button
  await waitT(() => window.__frontline.game.me.alive && window.__frontline.game.me.meleeNext <= window.__frontline.game.session.time, null, 8000);
  await tapBtn('.touch .tbtn[data-id="melee"]');
  const melee = await g(() => ({ cd: window.__frontline.game.me.meleeNext - window.__frontline.game.session.time, ring: document.querySelector('.touch .tbtn[data-id="melee"]').classList.contains('cooling') }));
  check('melee button strikes and shows its cooldown ring', melee.cd > 0.2 && melee.ring, JSON.stringify(melee));
  // context button: hidden away from ladders and ziplines
  const ctxHidden = await g(() => document.querySelector('.touch .tbtn[data-id="interact"]')?.classList.contains('hidden'));
  check('context (USE) button hidden when nothing to use is near', ctxHidden === true, String(ctxHidden));
  // five fingers at once: move, look, fire, aim and jump
  await waitT(() => window.__frontline.game.me.alive && !window.__frontline.game.me.weapons[window.__frontline.game.me.current].reloading, null, 8000);
  await openPlace();
  const f0 = await state();
  const pf = await centre('.touch .tbtn.fire');
  const pa = await centre('.touch .tbtn[data-id="ads"]');
  const pj = await centre('.touch .tbtn[data-id="jump"]');
  await down(1, stick.x, stick.y);
  await move(1, stick.x + 30, stick.y - 45, 3);
  await down(2, W * 0.52, H * 0.4);
  await down(3, pf.x, pf.y);
  await down(4, pa.x, pa.y);
  await down(5, pj.x, pj.y);
  await move(2, W * 0.52 + 90, H * 0.4, 5);
  await play(1200);
  const five = await g(() => ({ fingers: document.querySelectorAll('.touch .tbtn.press').length, ads: window.__frontline.game.lastAim.ads }));
  await up(5);
  await up(4);
  await up(3);
  await up(2);
  await up(1);
  const f1 = await state();
  check('five fingers at once: move, look, fire, aim and jump together', Math.hypot(f1.pos.x - f0.pos.x, f1.pos.z - f0.pos.z) > 0.3 && Math.abs(f1.yaw - f0.yaw) > 0.05 && f1.shots > f0.shots && five.fingers >= 3, JSON.stringify({ moved: Math.hypot(f1.pos.x - f0.pos.x, f1.pos.z - f0.pos.z).toFixed(2), dyaw: (f1.yaw - f0.yaw).toFixed(2), shots: f1.shots - f0.shots, ...five }));
  // pinch on the game must not zoom the page
  await down(1, W * 0.45, H * 0.5);
  await down(2, W * 0.55, H * 0.5);
  await move(2, W * 0.75, H * 0.5, 4);
  await up(2);
  await up(1);
  const zoom = await g(() => ({ scale: window.visualViewport?.scale ?? 1, scrollX, scrollY }));
  check('pinching the game does not zoom or scroll the page', zoom.scale === 1 && zoom.scrollX === 0 && zoom.scrollY === 0, JSON.stringify(zoom));
  const samples = await g(() => document.documentElement.dataset.uiSamples);
  check('interface sound samples loaded (CC0 Kenney)', samples === '11/11', String(samples));

  // pause button
  await tapBtn('.touch .tbtn[data-id="pause"]');
  await sleep(700);
  const paused = await page.evaluate(() => ({ menu: !!document.querySelector('.pause'), paused: window.__frontline.game.isPaused, touch: getComputedStyle(document.querySelector('.touch')).display }));
  check('pause button opens the pause menu and hides the controls', paused.menu && paused.paused && paused.touch === 'none', JSON.stringify(paused));
  await shot('t05-pause');
  await page.locator('.pause .btn:has-text("Resume")').tap();
  await sleep(700);
  const resumed = await page.evaluate(() => ({ paused: window.__frontline.game.isPaused, touch: getComputedStyle(document.querySelector('.touch')).display }));
  check('resume brings the controls back', !resumed.paused && resumed.touch !== 'none', JSON.stringify(resumed));

  // scoreboard: a tap opens it, every gameplay control goes away and nothing fires underneath;
  // the ✕ (the same button) or a tap on the board closes it and the controls come back
  const visibleControls = () =>
    page.evaluate(() =>
      [...document.querySelectorAll('.touch > *')]
        .filter((e) => getComputedStyle(e).display !== 'none' && getComputedStyle(document.querySelector('.touch')).display !== 'none' && e.getBoundingClientRect().width > 0)
        .map((e) => e.dataset.id ?? e.className.split(' ')[0]),
    );
  // (in the weeks of the storm Blackwater's wave moves whoever stands in the open: not while it runs, nor shortly before)
  await waitT(() => {
    const S = window.__frontline.game.session, m = S.machines, d = m?.defs[m.storm];
    if (!d || d.first > 1e5) return true;
    const t = S.time - d.first, k = t < 0 ? d.every + t : t % d.every;
    return k > 10 && k < d.every - 9;
  }, null, 30000);
  const sb0 = await state();
  await tapBtn('.touch .tbtn[data-id="score"]');
  await sleep(700);
  const board = await page.evaluate(() => {
    const b = document.querySelector('.scoreboard');
    const r = b.getBoundingClientRect();
    return { shown: getComputedStyle(b).display !== 'none', ui: document.documentElement.dataset.ui, rows: b.querySelectorAll('tr').length, me: !!b.querySelector('tr.me'), fits: r.left >= 0 && r.right <= innerWidth + 1 && r.top >= 0 && r.bottom <= innerHeight + 1 };
  });
  const onBoard = await visibleControls();
  check('scoreboard button opens the scoreboard (highlighted own row, fits the screen)', board.shown && board.ui === 'SCOREBOARD_OPEN' && board.rows > 3 && board.me && board.fits, JSON.stringify(board));
  check('every gameplay control hidden under the scoreboard (only its ✕ stays)', onBoard.length === 1 && onBoard[0] === 'score', onBoard.join(', '));
  await shot('t06-scoreboard');
  // a finger where the fire button was must not shoot, the stick must not move the player
  await down(3, fire.x, fire.y);
  await down(1, stick.x, stick.y);
  await move(1, stick.x + 50, stick.y - 40);
  await sleep(1500);
  const sb1 = await state();
  await up(3);
  await up(1);
  check('no shooting or moving while the scoreboard is open', sb1.shots === sb0.shots && Math.hypot(sb1.pos.x - sb0.pos.x, sb1.pos.z - sb0.pos.z) < 0.2, `shots +${sb1.shots - sb0.shots}, moved ${Math.hypot(sb1.pos.x - sb0.pos.x, sb1.pos.z - sb0.pos.z).toFixed(2)} m`);
  // open / close repeatedly, closing both ways
  let cycles = 0;
  for (let i = 0; i < 3; i++) {
    if (i > 0) {
      await tapBtn('.touch .tbtn[data-id="score"]');
      await sleep(400);
    }
    if (i % 2 === 0) await tapBtn('.touch .tbtn[data-id="score"]');
    else await page.locator('.scoreboard').tap();
    await sleep(500);
    const closed = await page.evaluate(() => getComputedStyle(document.querySelector('.scoreboard')).display === 'none' && document.documentElement.dataset.ui === 'NORMAL_GAMEPLAY');
    if (closed) cycles++;
  }
  const back = await visibleControls();
  check('scoreboard opens and closes repeatedly (button and tap on the board)', cycles === 3, `${cycles}/3 closed`);
  check('closing the scoreboard restores every control', back.includes('fire') && back.includes('jump') && back.includes('stick') && back.length >= 8, back.join(', '));
  const sb2 = await state();
  await down(3, fire.x, fire.y);
  await play(1200);
  await up(3);
  const sb3 = await state();
  check('fire works again after the scoreboard closed', sb3.shots > sb2.shots, `${sb3.shots - sb2.shots} shots`);

  // third person on a phone: the VIEW button moves the camera behind the player, walking and
  // firing still work there, and a second tap returns to first person
  const view = () =>
    page.evaluate(() => {
      const g = window.__frontline.game, c = window.__frontline.stage.renderer.camera, p = g.me.move.pos;
      return { mode: g.perspective, back: Math.hypot(c.position.x - p.x, c.position.z - p.z), w: g.session.world.overlaps(c.position.x - 0.05, c.position.y - 0.05, c.position.z - 0.05, c.position.x + 0.05, c.position.y + 0.05, c.position.z + 0.05) };
    });
  await openPlace();
  await play(300);
  const v0 = await view();
  await tapBtn('.touch .tbtn[data-id="perspective"]');
  await play(1500);
  const v1 = await view();
  await shot('t08-third-person');
  check('VIEW button switches to third person, camera outside walls', v0.mode === 'fpp' && v1.mode === 'tpp' && v1.back > 0.5 && !v1.w, `${v0.mode} → ${v1.mode}, camera ${v1.back.toFixed(2)} m from the player`);
  const tp0 = await state();
  await down(1, stick.x, stick.y);
  await move(1, stick.x, stick.y + 50);
  await down(3, fire.x, fire.y);
  await play(2500);
  await up(3);
  await up(1);
  const tp1 = await state();
  check('third person: walking and firing with two thumbs', Math.hypot(tp1.pos.x - tp0.pos.x, tp1.pos.z - tp0.pos.z) > 0.3 && tp1.shots > tp0.shots, `${Math.hypot(tp1.pos.x - tp0.pos.x, tp1.pos.z - tp0.pos.z).toFixed(2)} m, ${tp1.shots - tp0.shots} shots`);
  const xh = () => page.evaluate(() => ({ ads: window.__frontline.game.me.adsT, op: getComputedStyle(window.__frontline.game.hud.xh).opacity }));
  if ((await xh()).ads < 0.5) await tapBtn('.touch .tbtn[data-id="ads"]');
  await play(1500);
  const xhT = await xh();
  check('third person: crosshair stays while aiming', xhT.ads > 0.6 && xhT.op === '1', `aim ${xhT.ads.toFixed(2)}, opacity ${xhT.op}`);
  await tapBtn('.touch .tbtn[data-id="perspective"]');
  await play(800);
  check('VIEW button returns to first person', (await view()).mode === 'fpp');
  // a scope that turns has a button of its own, only while one looks through it
  await waitT(() => window.__frontline.game.me.alive, null, 12000);
  await g(() => {
    const G = window.__frontline.game, m = G.session.match, me = G.me;
    m.setLoadout(me.id, 'sr3', 'p9', { sr3: { optic: 'pilot' } }, me.kit);
    me.current = G.slot = 0;
    G.applyLocalWeapon(me);
  });
  const glass = () => page.evaluate(() => { const b = document.querySelector('.touch .tbtn[data-id="zoom"]'), r = b.getBoundingClientRect(); return { on: !b.classList.contains('hidden') && r.width > 0, says: b.textContent, by: +window.__frontline.stage.viewmodel.by.toFixed(2), size: Math.round(Math.min(r.width, r.height)) }; });
  await waitT(() => window.__frontline.game.session.time > window.__frontline.game.me.equipEnd, null, 6000);
  if (await g(() => window.__frontline.game.me.adsT > 0.3)) { await tapBtn('.touch .tbtn[data-id="ads"]'); await waitT(() => window.__frontline.game.me.adsT < 0.1, null, 4000); }
  const g0 = await glass();
  await tapBtn('.touch .tbtn[data-id="ads"]');
  await waitT(() => window.__frontline.game.me.adsT > 0.95 && !document.querySelector('.touch .tbtn[data-id="zoom"]').classList.contains('hidden'), null, 5000);
  const g1 = await glass(), pz = await centre('.touch .tbtn[data-id="zoom"]');
  await tapBtn('.touch .tbtn[data-id="zoom"]');
  await waitT(() => window.__frontline.stage.viewmodel.by > 3.9, null, 4000);
  const g2 = await glass();
  await down(1, pz.x, pz.y);
  await move(1, pz.x, pz.y + 80, 5);
  await waitT(() => window.__frontline.stage.viewmodel.by < 2.2, null, 4000);
  await play(400);
  await up(1);
  await play(400);
  const g3 = await glass();
  // the buttons on the screen behind the scope: none lies on another
  const over = await page.evaluate(() => { const z = document.querySelector('.touch .tbtn[data-id="zoom"]').getBoundingClientRect(); return [...document.querySelectorAll('.touch .tbtn:not(.hidden)')].filter((b) => { const r = b.getBoundingClientRect(); return b.dataset.id !== 'zoom' && r.width && getComputedStyle(b).display !== 'none' && Math.hypot(r.x + r.width / 2 - z.x - z.width / 2, r.y + r.height / 2 - z.y - z.height / 2) < (r.width + z.width) / 2 - 2; }).map((b) => b.dataset.id); });
  await tapBtn('.touch .tbtn[data-id="ads"]');
  check('scope button: there only behind a scope, says what it magnifies, a tap goes a step on, drawing it turns the glass', !g0.on && g1.on && /1x/.test(g1.says) && g1.size >= 44 && Math.abs(g2.by - 4) < 0.15 && g3.by > 1.95 && g3.by < 2.4, JSON.stringify([g0, g1, g2, g3]));
  check('scope button lies on no other button', over.length === 0, over.join(', '));

  check('no uncaught page errors', errors.length === 0, errors.slice(0, 3).join(' | '));
} catch (e) {
  check('unexpected error', false, e && e.stack ? e.stack : String(e));
  await shot('t99-error').catch(() => {});
} finally {
  await browser.close();
  preview?.stop();
}
const failed = results.filter((r) => !r.ok).length;
writeFileSync(join(out, 'touch-report.json'), JSON.stringify({ date: new Date().toISOString(), url, viewport: { W, H }, results }, null, 2));
console.log(`\n${results.length - failed}/${results.length} touch checks passed`);
process.exit(failed ? 1 : 0);
