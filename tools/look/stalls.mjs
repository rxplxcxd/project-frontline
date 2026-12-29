/**
 * Finds what still has to be built in the middle of a match. A shader that is not ready when it is
 * needed stops the picture for 50 to 500 ms on a phone, so all of them belong behind the loading
 * screen (stage.warm). This plays what happens in a match, chapter by chapter, and lists the shaders
 * each one had to wait for, and its longest frame (script only; the picture is drawn in software).
 *
 *   node tools/look/stalls.mjs <map> [--variant id] [--quality mobile-balanced] [--size 480x270]
 *                              [--mode tdm|sd|koth|ctf]
 *                              [--port 4170] [--app dir] [--diff] [--only match,weapons,…]
 */
import { readFileSync } from 'node:fs';
import { openMap } from './boot.mjs';
import { watchShaders } from './shaders.mjs';

const args = process.argv.slice(2);
const opt = (n, d) => { const i = args.indexOf(`--${n}`); return i < 0 ? d : args.splice(i, 2)[1]; };
const quality = opt('quality', 'mobile-balanced'), variant = opt('variant'), port = +opt('port', 4170), app = opt('app'), only = opt('only')?.split(','), mode = opt('mode', 'tdm');
const diff = args.includes('--diff') && !!args.splice(args.indexOf('--diff'), 1);
const size = opt('size', '480x270').split('x').map(Number), [map] = args;
const places = Object.fromEntries(Object.entries(JSON.parse(readFileSync(new URL('./places.json', import.meta.url), 'utf8'))[map] ?? {}).filter(([, v]) => !v.startsWith('room:')).map(([n, v]) => [n, v.split(',').map(Number)]));
const { page, close } = await openMap({ map, mode, variant, quality, port, app, size, gun: true, loaded: watchShaders });
const CHAPTERS = {
  match: async () => { await step(20); },
  // what the mode brings with it: the charge on a back, on the ground, set, and going up; the hills; the flags at home, on a back, lying about
  goals: async ({ F, M }) => {
    const me = F.game.me, o = [...M.players.values()].find((p) => p !== me), at = { x: me.move.pos.x + Math.sin(F.game.yaw) * 4, y: me.move.pos.y, z: me.move.pos.z + Math.cos(F.game.yaw) * 4 };
    const near = () => Object.assign(o.move.pos, at);
    if (M.rounds) {
      const s = M.rounds.state;
      for (const st of [{ phase: 'live', carrier: o.id, at: null }, { phase: 'live', carrier: '', at }, { phase: 'live', carrier: me.id, at: null, work: [{ id: me.id, since: M.time, at, yaw: 0 }] }, { phase: 'armed', carrier: '', at, site: 'A', work: [] }]) {
        Object.assign(s, st, { until: M.time + 30 });
        near();
        await step(10);
      }
      M.explode('charge', { ...at, y: at.y + 0.3 }, me.id);
      await step(30);
    } else if (M.hill) {
      for (const p of M.hill.places) {
        Object.assign(M.points[0], { id: p.id, until: M.time + 5, owner: 1, progress: 1 });
        await step(10);
      }
    } else if (M.flags) {
      for (const f of M.flags.state) for (const st of [{ home: true, carrier: '', at }, { home: false, carrier: o.id, at: null }, { home: false, carrier: '', at, until: M.time + 20 }]) {
        Object.assign(f, st);
        near();
        await step(10);
      }
    }
  },
  weather: async () => { await step(4); },
  weapons: async ({ F, S, M }) => {
    const core = window.__core, vm = S.viewmodel, g = F.game;
    for (const id of core.weapons) {
      for (const lo of core.loadouts(id)) {
        vm.setWeapon(id, lo, core.def(id));
        await step(3);
      }
    }
    g.applyLocalWeapon(g.me);
    for (const b of [{ fire: true }, { adsHeld: true }, { adsHeld: true, fire: true }, { reload: true }, { swap: true }, { fire: true }, { melee: true }]) {
      window.__btn = b;
      await step(12);
      window.__btn = null;
      await step(4);
    }
  },
  // the first look through a glass that magnifies: a second picture of the place, none of it new
  scopes: async ({ F, M }) => {
    const g = F.game, me = g.me;
    for (const [id, optic] of [['sr3', 'pilot'], ['kv7', 'skiff2x'], ['lr50', 'horizon'], ['vx9', 'closed']]) {
      M.setLoadout(me.id, id, 'p9', { [id]: { optic } }, me.kit);
      me.current = g.slot = 0;
      g.applyLocalWeapon(me);
      await step(20);
      window.__btn = { adsHeld: true };
      await step(25);
      window.__btn = { adsHeld: true, fire: true };
      await step(6);
      window.__btn = null;
      await step(12);
    }
  },
  gear: async ({ F, M }) => {
    const me = F.game.me;
    for (const kind of ['frag', 'smoke', 'flash']) {
      me.gear.nades && (me.gear.nades[kind] = 2);
      window.__btn = { pickNade: ['frag', 'smoke', 'flash'].indexOf(kind) };
      await step(2);
      window.__btn = { throwHeld: true };
      await step(14);
      window.__btn = null;
      await step(60);
    }
    me.hp = 40;
    window.__btn = { heal: true };
    await step(3);
    window.__btn = null;
    await step(50);
  },
  opponent: async ({ F, S, M, B, at }) => {
    const v = window.__view, foe = [...M.players.values()].find((p) => p.id !== F.game.me.id);
    window.__enemy = { x: v.x + Math.sin(v.yaw) * 4, y: v.y, z: v.z + Math.cos(v.yaw) * 4, yaw: v.yaw + Math.PI };
    await step(12);
    const o = { x: window.__enemy.x, y: v.y + 1.4, z: window.__enemy.z };
    S.effects.worldFlash(at(3), 0.6);
    S.effects.tracer(at(4), at(30), 'AR');
    // cases of every kind and everybody's magazine, on their way to the ground and lying there
    const ahead = at(1).subtract(at(0)), side = new B(ahead.z, 0, -ahead.x), there = S.viewmodel.root.getWorldMatrix().clone().setTranslation(at(3));
    for (const def of [{ perShellReload: 1 }, { class: 'SNIPER' }, { class: 'PISTOL' }, { class: 'AR' }]) S.litter.thrown(def, at(3), side, ahead, new B(0, 0, 0));
    for (const t of S.tpl.weapons.values()) S.litter.drops((t.spent.length ? t.spent : t.shell).map((part) => ({ part })), there, new B(side.x, 1, side.z), new B(2, 1, 3), null, !t.spent.length);
    await step(4);
    window.__kill(foe, F.game.me, 'kv7', false, 4, false);
    await step(40);
    S.objectives.syncTags([{ id: 1, pos: o, team: 1 }], () => ({ r: 1, g: 0.4, b: 0.3 }));
    await step(3);
    S.objectives.syncTags([], () => null);
    window.__enemy = null;
  },
  explosions: async ({ D, v }) => {
    const o = { x: v.x, y: v.y + 1.62, z: v.z };
    for (const kind of ['frag', 'grenade40', 'rocket', 'charge', 'barrel', 'cylinder', 'tank', 'vehicle'])
      for (let i = 0; i < 4; i++) {
        const yaw = v.yaw + i * 1.57 + 0.2, h = D.world.raycast(o, { x: Math.sin(yaw), y: -0.06, z: Math.cos(yaw) }, 60, 2);
        if (h && h.t > 3) D.burst(kind, { x: h.point.x + h.normal.x * 0.3, y: h.point.y + h.normal.y * 0.3, z: h.point.z + h.normal.z * 0.3 }, '');
        await step(6);
      }
    await step(40);
  },
  // what drives on the map: a train that comes, passes and is gone, a load on its way, a hand on every lever
  works: async ({ F, M, v }) => {
    const mc = M.machines, me = F.game.me;
    if (!mc) return;
    for (const [i, d] of mc.defs.entries()) {
      for (const c of d.controls) {
        Object.assign(me.move.pos, { x: c.at.x + 0.7, y: c.at.y - 1, z: c.at.z + 0.7 });
        Object.assign(v, { x: c.at.x + 0.7, z: c.at.z + 0.7, y: c.at.y - 1, yaw: -2.36, pitch: 0 });
        await step(6);
      }
      if (d.kind === 'shuttle' && mc.use(i, me.id, M)) await step(12);
      if (d.kind === 'storm') {
        // the warning, the wave from the deck, what slides, the water in the hold; and the next one on the other side
        for (const [n, x, z, y] of [[0, 34, 9, 0], [0, 20, 9, -6], [1, 34, -9, 0]]) {
          Object.assign(v, { x, z, y, yaw: 1.57, pitch: 0 });
          Object.assign(me.move.pos, { x, y, z });
          for (const t of [0.5 - d.warn, -1, 1, 3, 6, 16]) {
            M.time = d.first + n * d.every + t;
            await step(10);
          }
        }
      }
      // the flare, the dark and the light again, steam, mist, the bridge that burns through, falls and strikes
      if (['flare', 'power', 'vent', 'bridge'].includes(d.kind)) {
        const c = d.controls[0], at = d.kind === 'bridge' ? { x: c.at.x + 4, y: c.at.y - 1, z: c.at.z * 2.2 } : { x: c.at.x + 0.7, y: c.at.y - 1, z: c.at.z + 0.7 };
        Object.assign(v, { ...at, yaw: d.kind === 'bridge' ? -2.2 : -2.36, pitch: 0 });
        Object.assign(me.move.pos, at);
        for (const n of d.kind === 'power' ? [1, 2] : [1]) {
          if (!mc.use(i, me.id, M)) window.__notes.push(`${d.id} could not be used (${n})`);
          for (const t of [0.3, 1, 2, 4, (d.warn ?? 0) + 0.4, 1, 3]) {
            M.time += t;
            await step(8);
          }
        }
      }
      if (d.kind !== 'train') continue;
      Object.assign(v, { x: 0, z: d.tracks[0].z - 7, y: 0, yaw: 0, pitch: 0 });
      for (const t of [d.first - d.warn + 0.5, d.first - 1, d.first + 6, d.first + 12, d.first + 40]) {
        M.time = t;
        await step(10);
      }
    }
  },
  tour: async ({ S, places }) => {
    for (const [name, p] of Object.entries(places)) {
      const y = p[4] !== undefined ? p[4] - 1.62 : S.map.terrain ? S.map.terrain.floorAt(p[0], p[1]) + 0.02 : 0.02;
      window.__view = { x: p[0], z: p[1], yaw: p[2], pitch: 0, y };
      for (const turn of [0, 1.57, 3.14, 4.71]) {
        window.__view.yaw = p[2] + turn;
        await step(3);
        await S.mapRenderer.library?.prime(S.scene.activeCamera.globalPosition, 20000);
        await step(3);
      }
      const l = window.__fresh(window.__diff);
      if (l.length) window.__notes.push(`${name}: ${l.join(' | ')}`);
    }
  },
};
let code = 0;
try {
  const names = Object.keys(CHAPTERS).filter((n) => !only || only.includes(n));
  const r = await page.evaluate(async ([places, diff, names, code]) => {
    const F = window.__frontline, S = F.stage, e = S.scene.getEngine(), M = F.game.session.match, D = M.destruction, B = S.scene.activeCamera.globalPosition.constructor;
    const out = [`match begins: ${window.__fresh(diff).join(' | ') || '-'}`];
    window.__diff = diff;
    window.__notes = [];
    e.getDeltaTime = () => 33;
    const s = M.map.spawns[0], first = Object.values(places)[0], v = (window.__view = first ? { x: first[0], z: first[1], yaw: first[2], pitch: 0, y: first[4] !== undefined ? first[4] - 1.62 : S.map.terrain ? S.map.terrain.floorAt(first[0], first[1]) + 0.02 : 0.02 } : { x: s.pos.x, y: s.pos.y, z: s.pos.z, yaw: s.yaw, pitch: 0 });
    let most = 0;
    const px = new Uint8Array(4);
    window.step = async (n) => {
      for (let i = 0; i < n; i++) {
        const t = performance.now();
        window.__drawing = true;
        window.__frame();
        window.__drawing = false;
        most = Math.max(most, performance.now() - t);
        e._gl.readPixels(0, 0, 1, 1, e._gl.RGBA, e._gl.UNSIGNED_BYTE, px);
        if (i % 3 === 2) await new Promise((r) => setTimeout(r, 0));
      }
    };
    const at = (d) => new B(v.x + Math.sin(v.yaw) * d, v.y + 1.5, v.z + Math.cos(v.yaw) * d);
    const me = F.game.me, tpl = S.tpl;
    window.__core = {
      weapons: [...tpl.weapons.keys()].map((k) => k.replace(/^w_/, '')),
      def: (id) => ({ ...me.weapons[0].def, id }),
      loadouts: () => [undefined, me.weapons[0].loadout],
    };
    for (const n of names) {
      window.__notes.length = most = 0;
      const t = performance.now();
      try { await (0, eval)(`(${code[n]})`)({ F, S, M, D, B, v, at, places }); } catch (x) { window.__notes.push(`FAILED ${x.message}`); }
      const l = window.__fresh(diff);
      if (l.length) window.__notes.push(l.join(' | '));
      out.push(`${n} (${((performance.now() - t) / 1000).toFixed(0)} s, longest frame ${most.toFixed(0)} ms): ${window.__notes.join('\n    ') || '-'}`);
    }
    out.push(`shaders in all: ${Object.keys(e._compiledEffects).length}, ${window.__beside} of them built beside the game`);
    return out;
  }, [places, diff, names, Object.fromEntries(names.map((n) => [n, CHAPTERS[n].toString()]))]);
  console.log(`${map} ${variant ?? ''} ${quality}\n  ${r.join('\n  ')}`);
  if (r.some((l) => /: (?!-)/.test(l) && !/^(shaders in all|match begins)/.test(l))) code = 1;
} catch (e) {
  console.log('FAILED', e.message);
  code = 1;
}
await close();
process.exit(code);
