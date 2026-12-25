/**
 * What the player sees of their own hands, in the finished game: any person's hands on any weapon, in any light, frozen in the middle
 * of whatever they are doing.
 *
 *   node tools/look/hold.mjs <map> --app <dir> --out <dir> [--port 4170] [--size 800x450] [--quality pc-high] "<name>=<variant>|<x,z,yaw,pitch[,y]>|<who>|<weapon>[+attachment…]|<pose>" …
 *
 * A field left empty stays as in the picture before. Poses: hip, aim, or a JavaScript object with fields of ViewState, for example
 * {load:{way:'half',r:.3,slip:0,caught:false}} or {hold:{item:'frag',phase:'ready',t:1}}.
 */
import { mkdirSync } from 'node:fs';
import { openMap } from './boot.mjs';

const args = process.argv.slice(2), opt = (n, d) => {
  const i = args.indexOf(`--${n}`);
  return i < 0 ? d : args.splice(i, 2)[1];
};
const out = opt('out', 'hold'), port = +opt('port', 4170), size = opt('size', '800x450').split('x').map(Number), quality = opt('quality', 'pc-high'), app = opt('app'), [map, ...list] = args;
mkdirSync(out, { recursive: true });
const { page, close } = await openMap({ map, variant: list[0].split('=')[1].split('|')[0] || undefined, quality, port, app, size, gun: true });
page.on('console', (m) => /warn|error/.test(m.type()) && !/GPU stall|GL Driver/.test(m.text()) && console.log(`  [${m.type()}] ${m.text().slice(0, 300)}`));
try {
  await page.evaluate(() => {
    const vm = window.__frontline.stage.viewmodel, update = vm.update.bind(vm);
    window.__steps = 1;
    vm.update = (s, light) => {
      // a new pose has settled before the picture is drawn
      for (let i = window.__steps; i > 0; i--) update({ ...s, ...window.__pose, ...(window.__steps > 1 ? { dt: 1 / 60 } : {}) }, light);
      window.__steps = 1;
    };
  });
  for (const x of list) {
    const name = x.slice(0, x.indexOf('=')), [variant, view, who, gun, pose] = x.slice(name.length + 1).split('|'), t = Date.now();
    await page.evaluate(async ([variant, view, who, gun, pose]) => {
      const F = window.__frontline, g = F.game, S = F.stage, me = g.me, m = g.session.match;
      window.__run(false);
      if (variant) await S.setVariant(variant);
      if (view) {
        const [x, z, yaw, pitch, y = 0] = view.split(',').map(Number);
        window.__view = { x, y, z, yaw, pitch };
      }
      if (gun) {
        const [id, ...on] = gun.split('+'), second = id === 'p9', slot = { reddot: 'optic', holo: 'optic', ranger3x: 'optic', vgrip: 'underbarrel', agrip: 'underbarrel', laser: 'laser', extmag: 'magazine', fastmag: 'magazine' };
        m.setLoadout(me.id, second ? 'kv7' : id, 'p9', { [id]: Object.fromEntries(on.map((a) => [slot[a] ?? (/barrel/.test(a) ? 'barrel' : 'muzzle'), a])) }, me.kit);
        me.current = g.slot = second ? 1 : 0;
        window.__btn = { ...window.__btn, slot: g.slot };
        g.applyLocalWeapon(me);
        me.equipEnd = 0;
      }
      if (who) window.__who = who;
      if (window.__who) await S.hands(window.__who);
      if (pose) {
        window.__pose = pose === 'hip' || pose === 'aim' ? {} : (0, eval)(`(${pose})`);
        window.__btn = { ...window.__btn, adsHeld: pose === 'aim' };
      }
      await S.fine.settled();
      window.__steps = 60;
      // the first pictures bring the view in place, the last one is looked at
      for (let i = 0; i < (pose || gun ? 14 : 5); i++) {
        window.__frame();
        await new Promise((ok) => setTimeout(ok, 5));
      }
      window.__steps = 60;
      window.__frame();
    }, [variant, view, who, gun, pose]);
    await page.screenshot({ path: `${out}/${name}.png`, timeout: 240000 });
    console.log(name, ((Date.now() - t) / 1000).toFixed(0) + ' s');
  }
} finally {
  await close();
}
