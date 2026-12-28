/**
 * The sight picture of every weapon with everything that can be mounted on it, in the running game:
 * one picture per combination, taken while aiming. Whether the target can be seen is judged by
 * tests/unit/sights.test.ts; this shows how it looks.
 *
 *   node tools/look/sights.mjs [--map dead_freight] [--variant id] [--view x,z,yaw,pitch[,eyeY]] [--out dir]
 *                              [--quality pc-high] [--size 640x360] [--port 4170] [--app dir] [--ui]
 *                              [--weapons kv7,p9] [--slots optic,muzzle] [--turn rad/s] [--ads 0.5] [--only optic=reddot]
 *                              [--ink #48ff62] [--each] [--target 25] [--prefer '{"heat":"black"}']
 *
 * --slots: which slots are varied (every combination of what fits; default optic, then muzzle on iron sights).
 * --turn: the player turns while aiming. --ads: how far the weapon is raised (default 1). --ui: with the HUD. --ink: colour of the lit marks.
 * --each: one picture for every step of a glass that magnifies. --target: somebody stands so many metres ahead. --prefer: the settings for what is in the glass.
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openMap } from './boot.mjs';

const args = process.argv.slice(2);
const opt = (n, d) => { const i = args.indexOf(`--${n}`); return i < 0 ? d : args.splice(i, 2)[1]; };
const flag = (n) => { const i = args.indexOf(`--${n}`); return i >= 0 && !!args.splice(i, 1); };
const map = opt('map', 'dead_freight'), variant = opt('variant'), view = opt('view', '10,3.5,-1.571,0,1.62').split(',').map(Number);
const out = resolve(opt('out', 'tests/browser/out/sights')), quality = opt('quality', 'pc-high'), port = +opt('port', 4170), app = opt('app');
const size = opt('size', '640x360').split('x').map(Number), weapons = opt('weapons')?.split(','), slots = opt('slots', 'optic,muzzle').split(',');
const ink = opt('ink'), each = flag('each'), target = +opt('target', 0), prefer = opt('prefer');
const turn = +opt('turn', 0), ads = +opt('ads', 1), ui = flag('ui'), only = opt('only')?.split(',').map((s) => s.split('='));
mkdirSync(out, { recursive: true });
// what fits on what, from the game's own tables
const core = JSON.parse(execFileSync('npx', ['tsx', '-e', "import { WEAPONS, ATTACHMENTS, PRIMARY_IDS, SECONDARY_IDS } from './packages/game-core/src/index.ts'; console.log(JSON.stringify({ WEAPONS, ATTACHMENTS, PRIMARY_IDS, SECONDARY_IDS }));"], { cwd: fileURLToPath(new URL('../..', import.meta.url)), encoding: 'utf8' }));
const list = [];
for (const id of weapons ?? [...core.PRIMARY_IDS, ...core.SECONDARY_IDS]) {
  const w = core.WEAPONS[id];
  let sets = [{}];
  for (const slot of slots) {
    const fit = Object.values(core.ATTACHMENTS).filter((a) => a.slot === slot && a.classes.includes(w.class) && w.slots.includes(slot));
    sets = sets.flatMap((s) => [s, ...fit.map((a) => ({ ...s, [slot]: a.id }))]);
  }
  for (const s of sets) if (!only || only.every(([k]) => only.some(([a, v]) => a === k && (s[k] ?? 'none') === v))) list.push({ id, s, second: core.SECONDARY_IDS.includes(id) });
}
const { page, close } = await openMap({ map, variant, quality, port, app, size, gun: true, ads: true });
let code = 0;
try {
  if (ui) await page.addStyleTag({ content: '#ui{visibility:visible!important}' });
  if (ink) await page.evaluate((ink) => window.__frontline.stage.viewmodel.glass.setInk(ink), ink);
  if (prefer) await page.evaluate((p) => window.__frontline.stage.viewmodel.glass.prefer({ open: 'own', deep: 'own', bright: 1, heat: 'white', night: 'green', ...JSON.parse(p) }), prefer);
  await page.evaluate((view) => {
    window.__run(false);
    window.__frontline.stage.scene.getEngine().getDeltaTime = () => 16;
    window.__view = { x: view[0], z: view[1], yaw: view[2], pitch: view[3], y: (view[4] ?? 1.62) - 1.62 };
    window.__btn = { adsHeld: true };
  }, view);
  for (const { id, s, second } of list) for (const step of (each && core.ATTACHMENTS[s.optic]?.glass?.steps) || [0]) {
    const name = [id, ...Object.values(s), ...(step ? [`${step}x`] : [])].join('-');
    await page.evaluate(async ([id, s, second, turn, ads, step, target]) => {
      const F = window.__frontline, g = F.game, m = g.session.match, me = g.me;
      m.setLoadout(me.id, second ? 'kv7' : id, second ? id : 'p9', { [id]: s }, me.kit);
      window.__btn.slot = me.current = g.slot = second ? 1 : 0;
      g.applyLocalWeapon(me);
      // settle without drawing: the picture is what takes the time here
      const sc = F.stage.scene, draw = sc.render;
      sc.render = () => {};
      const poll = g.input.poll, v = window.__view;
      if (target) window.__enemy = { x: v.x + Math.sin(v.yaw) * target, y: v.y, z: v.z + Math.cos(v.yaw) * target, yaw: v.yaw + 2.6 };
      if (step) g.turned.set(`${id} ${me.weapons[me.current].def.glass.steps.join()}`, step);
      const hold = () => {
        me.equipEnd = me.sprintEnd = 0;
        me.adsT = ads;
        g.visAds = ads;
      };
      if (turn) g.input.poll = (...a) => {
        window.__view.yaw += turn / 60;
        g.input.lookX = turn / 60;
        return poll(...a);
      };
      for (let i = 0; i < 90; i++) (hold(), window.__frame());
      sc.render = draw;
      for (let i = 0; i < 3; i++) (hold(), window.__frame(), await new Promise((r) => setTimeout(r, 20)));
      g.input.poll = poll;
    }, [id, s, second, turn, ads, step, target]);
    await page.waitForTimeout(60);
    await page.screenshot({ path: join(out, `${name}.jpg`), type: 'jpeg', quality: 90, timeout: 90000 });
    console.log(name);
  }
} catch (e) {
  console.log('FAILED', e.message);
  code = 1;
}
await close();
process.exit(code);
