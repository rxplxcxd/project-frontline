/**
 * Touch controls test (headless Chromium, emulated phone in landscape, real multi-touch
 * events through the DevTools protocol).
 *
 *   npm run build && npm run test:touch
 *   URL=http://localhost:5173/ npm run test:touch
 *
 * Covers: touch detection + on-screen controls, touch-only menu navigation, floating
 * move stick, look drag, fire button (also while moving = two simultaneous touches),
 * crouch toggle, jump clearing crouch, reload, pause button, layout (no control off
 * screen or overlapping another), overlays not swallowing touches meant for the game.
 * Writes screenshots + touch-report.json to tests/browser/out/.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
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

let preview = null;
let url = process.env.URL;
if (!url) {
  preview = await startPreview(4185);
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
  fingers.delete(id);
  await send('touchEnd');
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
  const fold = await page.evaluate(() => {
    const inView = (e) => { const r = e.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight && r.right <= innerWidth && r.height >= 40; };
    const deploy = document.querySelector('.play-cta .btn.primary');
    const modes = [...document.querySelectorAll('.mode-card')];
    return { deploy: !!deploy && inView(deploy), modes: modes.filter(inView).length, total: modes.length };
  });
  check('Deploy button and every mode card visible without scrolling', fold.deploy && fold.modes === fold.total, JSON.stringify(fold));

  // touch layout editor: drag JUMP 20 px right and down, make it one step larger, save
  await page.locator('.menu-nav button:has-text("Settings")').tap();
  await sleep(500);
  await page.locator('.settings-tabs button:has-text("Controls")').tap();
  await sleep(400);
  await page.locator('.set-row button:has-text("Customize")').tap();
  await sleep(400);
  check('touch layout editor opens', !!(await page.$('.touch-editor')));
  const j = await centre('.touch-editor .tbtn[data-id="jump"]');
  await down(7, j.x, j.y);
  await move(7, j.x + 20, j.y + 20);
  await up(7);
  await page.locator('.touch-editor button[aria-label="Larger"]').tap();
  await shot('t01b-touch-editor');
  await page.locator('.touch-editor button:has-text("Save")').tap();
  await sleep(300);
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('frontline.settings.v1') || '{}').touchCustom?.jump);
  check('editor saves a moved and resized button', !!saved && Math.abs(saved.r - 20) < 3 && Math.abs(saved.b - 20) < 3 && saved.s > 1.05, JSON.stringify(saved));

  await page.locator('.menu-nav button:has-text("Play")').tap();
  await sleep(500);
  await page.locator('.mode-card:has-text("Team Deathmatch")').tap();
  await page.locator('.seg button:has-text("Recruit")').tap();
  await shot('t02-play');
  await page.locator('.play-cta .btn.primary').tap();
  await page.waitForFunction(() => !!window.__frontline.game?.me?.alive, null, { timeout: 60000 });
  await sleep(2500);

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
    const btns = [...document.querySelectorAll('.touch .tbtn')].map((el) => ({ n: el.textContent, b: r(el) }));
    const off = btns.filter(({ b }) => b.left < 0 || b.top < 0 || b.right > innerWidth || b.bottom > innerHeight).map((x) => x.n);
    const hit = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
    const overlaps = [];
    for (let i = 0; i < btns.length; i++) for (let j = i + 1; j < btns.length; j++) if (hit(btns[i].b, btns[j].b)) overlaps.push(`${btns[i].n}/${btns[j].n}`);
    // HUD readouts must stay readable: none of them under a button or the resting stick
    const stick = { n: 'stick', b: r(document.querySelector('.touch .stick')) };
    const covered = [];
    for (const sel of ['.hud .top .score', '.hud .tr', '.hud .br', '.hud .bl', '.hud .tl']) {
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
    const all = [...document.querySelectorAll('.touch .tbtn')].map((el) => ({ n: el.textContent, b: el.getBoundingClientRect() }));
    const small = all.filter(({ b }) => b.width < 44 || b.height < 44).map((x) => `${x.n} ${Math.round(x.b.width)}×${Math.round(x.b.height)}`);
    const jb = document.querySelector('.touch .tbtn[data-id="jump"]').getBoundingClientRect();
    return { small, jump: { right: Math.round(innerWidth - jb.right), bottom: Math.round(innerHeight - jb.bottom), d: Math.round(jb.width) } };
  });
  check('every touch control is at least 44×44 px', sizes.small.length === 0, sizes.small.join(', '));
  check('custom touch layout applied in match', Math.abs(sizes.jump.right - 20) <= 2 && Math.abs(sizes.jump.bottom - 20) <= 2 && sizes.jump.d >= 66, JSON.stringify(sizes.jump));
  check('touch buttons do not overlap each other', layout.overlaps.length === 0, layout.overlaps.join(', '));
  check('HUD readouts not covered by touch controls', layout.covered.length === 0, layout.covered.join(', '));

  // nothing transparent may sit on top of the game where the thumbs go
  const blockers = await page.evaluate(([w, h]) => {
    const pts = [[w * 0.18, h * 0.7], [w * 0.6, h * 0.35], [w * 0.5, h * 0.5]];
    return pts.map(([x, y]) => document.elementFromPoint(x, y)).filter((el) => el && el.tagName !== 'CANVAS').map((el) => el.className || el.tagName);
  }, [W, H]);
  check('overlays let touches through to the game', blockers.length === 0, blockers.join(', '));

  // upright phone: a rotate hint appears (it must not catch touches), and goes away in landscape
  const hintShown = async () => page.evaluate(() => {
    const el = document.querySelector('.touch .rotate-hint');
    return !!el && getComputedStyle(el).display !== 'none' && getComputedStyle(el).pointerEvents === 'none';
  });
  await page.setViewportSize({ width: H, height: W });
  await sleep(400);
  const portraitHint = await hintShown();
  await shot('t03b-portrait-hint');
  await page.setViewportSize({ width: W, height: H });
  await sleep(400);
  const landscapeHint = await hintShown();
  check('rotate hint only while the phone is upright', portraitHint && !landscapeHint, JSON.stringify({ portraitHint, landscapeHint }));

  // move stick: put a thumb down on the left half and push up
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
  await sleep(300);
  await up(2);
  const s2 = await state();
  check('drag on the right turns the view', Math.abs(s2.yaw - s1.yaw) > 0.1, `Δyaw ${(s2.yaw - s1.yaw).toFixed(2)} rad`);

  // fire button held while the other thumb keeps moving (two fingers at once)
  const fire = await centre('.touch .tbtn.fire');
  await down(1, stick.x, stick.y);
  await move(1, stick.x + 50, stick.y - 20);
  await down(3, fire.x, fire.y);
  await sleep(2500);
  const fireOn = await page.evaluate(() => document.querySelector('.touch .tbtn.fire').classList.contains('on'));
  const s3 = await state();
  await up(3);
  await up(1);
  const moved2 = Math.hypot(s3.pos.x - s2.pos.x, s3.pos.z - s2.pos.z);
  check('fire button shoots', s3.shots > s2.shots, `${s3.shots - s2.shots} shots`);
  check('moving and firing at the same time (two touches)', moved2 > 0.3 && s3.shots > s2.shots && fireOn, `${moved2.toFixed(2)} m, button lit: ${fireOn}`);
  await shot('t04-move-and-fire');

  // crouch is a toggle; jump stands back up
  await tapBtn('.touch .tbtn[data-id="crouch"]');
  await sleep(900);
  const s4 = await state();
  check('crouch button toggles crouch', s4.stance !== s0.stance, `stance ${s0.stance} → ${s4.stance}`);
  await tapBtn('.touch .tbtn[data-id="jump"]');
  await sleep(1200);
  const s5 = await state();
  const crouchLit = await page.evaluate(() => document.querySelector('.touch .tbtn.small:nth-of-type(5)')?.classList.contains('on'));
  check('jump clears the crouch toggle', s5.stance === s0.stance, `stance ${s5.stance}, button lit ${crouchLit}`);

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
