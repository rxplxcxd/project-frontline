/**
 * Opens a map of the finished client build in a headless browser, with the interface hidden, the
 * player unhurt and everybody else out of the way, so that tools can look around freely.
 * `window.__view` = {x, y, z, yaw, pitch} holds the player there; `window.__btn` = {fire: true, …}
 * presses buttons; `window.__run(on)` starts and stops drawing. `loaded(page)` is called when the
 * game has loaded, before the match begins. `pics` = off, astc or bc: how pictures lie on the graphics card.
 */
import { createRequire } from 'node:module';
import { quietMouse, startPreview } from '../../tests/browser/preview.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');

/** Takes the player by the hand: hidden gun, no harm, everybody else far below the map. */
function hold(page, { gun = false, ads = false, variant }) {
  return page.evaluate(async ([gun, ads, variant]) => {
    const F = window.__frontline, g = F.game, s = F.stage, e = s.scene.getEngine();
    if (variant && !s.map.variants[variant]) return Object.keys(s.map.variants);
    // its sky is there before the first picture
    if (variant) await s.setVariant(variant);
    const loops = [...e.activeRenderLoops];
    window.__run = (on) => loops.forEach((f) => (on ? e.runRenderLoop(f) : e.stopRenderLoop(f)));
    window.__frame = () => loops.forEach((f) => f());
    window.__enemy = null;
    const poll = (window.__poll ??= g.input.poll.bind(g.input));
    g.input.poll = (...a) => {
      const r = poll(...a), v = window.__view, me = g.me, foe = window.__enemy;
      if (v) {
        me.move.pos.x = v.x; me.move.pos.y = v.y; me.move.pos.z = v.z;
        me.move.vel.x = me.move.vel.y = me.move.vel.z = 0; me.hp = 100; g.yaw = v.yaw; g.pitch = v.pitch;
      }
      let first = true;
      for (const p of g.session.match.players.values?.() ?? g.session.match.players) {
        if (p.id === me.id) continue;
        const show = foe && first;
        first = false;
        p.move.pos.x = show ? foe.x : 0; p.move.pos.y = show ? foe.y : -400; p.move.pos.z = show ? foe.z : 0;
        p.move.vel.x = p.move.vel.y = p.move.vel.z = 0;
        p.move.stance = 0;
        if (show) (p.yaw = foe.yaw), (p.pitch = 0);
      }
      return Object.assign(r, { adsHeld: ads }, window.__btn);
    };
    // a headless browser has no mouse to hold: the match would pause at once
    if (g.isPaused) g.setPaused(false);
    g.setPaused = () => {};
    // nobody is hurt, and nobody dies far below the map
    const m = g.session.match;
    m.applyDamage = () => false;
    window.__kill = m.kill.bind(m);
    m.kill = () => {};
    if (!gun) s.scene.onBeforeRenderObservable.add(() => s.viewmodel.root?.setEnabled(false));
    return null;
  }, [gun, ads, variant]);
}

/** Leaves the match and starts a new one on the same map, the way a player does. */
export async function again(page, { map, ...o }) {
  await page.evaluate((map) => {
    const F = window.__frontline;
    window.__run(true);
    window.__before = F.game;
    F.leaveMatch();
    void F.startMatch({ mode: 'tdm', difficulty: 'recruit', bots: 1, mixed: false, map });
  }, map);
  await page.waitForFunction((map) => {
    const F = window.__frontline, g = F.game;
    if (!g || g === window.__before || F.stage.map.id !== map) return false;
    if (g.isPaused) g.setPaused(false);
    return g.me?.alive;
  }, map, { timeout: 280000 });
  await hold(page, o);
  await page.evaluate(() => window.__run(false));
}

export async function openMap({ map, variant, quality = 'pc-high', port = 4170, app, size = [1280, 720], gun = false, ads = false, pics, loaded = null }) {
  const pv = await startPreview(port, app);
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const close = async () => {
    await browser.close();
    pv.stop();
  };
  try {
    const page = await (await browser.newContext({ viewport: { width: size[0], height: size[1] }, deviceScaleFactor: 1 })).newPage();
    await quietMouse(page);
    page.on('pageerror', (e) => console.log('page error:', e.message));
    page.on('console', (m) => /error|warning/.test(m.type()) && !/favicon|GPU stall/.test(m.text()) && console.log('console:', m.text().slice(0, 300)));
    await page.addInitScript(([map, quality]) => {
      localStorage.setItem('frontline.settings.v1', JSON.stringify({ map, quality, adaptive: false }));
      localStorage.setItem('frontline.profile.v2', JSON.stringify({ name: 'Look', tutorialDone: true }));
    }, [map, quality]);
    await page.goto(`${pv.url}?assumeGpu=1${pics ? `&pics=${pics}` : ''}`, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.__frontline?.startMatch, null, { timeout: 240000 });
    if (loaded) await loaded(page);
    // the match loads with this weather, as if it were the one of the week: changed afterwards it would need other shaders than those that were made ready
    if (variant) await page.evaluate((v) => {
      const p = Object.getPrototypeOf(window.__frontline.stage), set = p.setVariant;
      p.setVariant = function (id) { return set.call(this, this.map.variants[v] ? v : id); };
    }, variant);
    await page.evaluate((map) => void window.__frontline.startMatch({ mode: 'tdm', difficulty: 'recruit', bots: 1, mixed: false, map }), map);
    await page.waitForFunction((map) => window.__frontline.game?.me?.alive && window.__frontline.stage.map.id === map, map, { timeout: 280000 });
    await page.addStyleTag({ content: '#ui{visibility:hidden!important}' });
    const known = await hold(page, { gun, ads, variant });
    if (known) throw new Error(`no variant '${variant}' on this map, there are: ${known.join(', ')}`);
    return { page, close };
  } catch (e) {
    await close();
    throw e;
  }
}
