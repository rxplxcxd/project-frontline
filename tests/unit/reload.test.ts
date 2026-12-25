import { beforeAll, describe, expect, it, vi } from 'vitest';
import { fireInterval, Lack, reloadLength, WEAPONS, type Loadout, type ReloadWay } from '../../packages/game-core/src/index.js';
import { Vector3 } from '../../apps/game-client/src/engine/babylon';
import { cycleOf, movementOf, WORKS } from '../../apps/game-client/src/engine/reloads';
import { Bench, GREY, STILL, turned, type Pose } from './bench';

/**
 * Loading as one's own hands do it, with the real models, the real first-person code and the rules of the match: the hand has what it
 * brings, what goes in goes in along its well and is seen going in, and what one sees is what counts. (That nothing of it jumps:
 * reload-motion.test.ts. That it goes round the weapon: reload-ways.test.ts.)
 */
const ALL = Object.values(WEAPONS), MAGS = ALL.filter((d) => !d.perShellReload), WAYS: ReloadWay[] = ['half', 'empty'];
const each = (list: typeof ALL): [string, ReloadWay][] => list.flatMap((d) => WAYS.map((way): [string, ReloadWay] => [d.id, way]));
const SCREENS: { name: string; size: [number, number]; fov: number }[] = [
  { name: 'a computer', size: [1280, 720], fov: 82 }, { name: 'a wide picture', size: [1280, 720], fov: 105 }, { name: 'a narrow one', size: [1280, 720], fov: 65 },
  { name: 'a phone', size: [844, 390], fov: 82 }, { name: 'a phone held upright', size: [390, 844], fov: 82 }, { name: 'a tablet', size: [1180, 820], fov: 82 }, { name: 'a wide tablet', size: [1024, 768], fov: 105 },
];

let B: Bench, luck = 0.5;
beforeAll(async () => {
  B = await Bench.open();
  await B.wear('fcig_0');
  vi.spyOn(Math, 'random').mockImplementation(() => luck);
}, 60000);

/** A place as something else sees it. */
const from = (a: Pose, p: Vector3): Vector3 => p.subtract(a.p).applyRotationQuaternion(a.q.conjugate());
const thing = (id: string): string => (WEAPONS[id]!.perShellReload ? 'vm_shell' : 'vm_mag');
const wayOut = (id: string): Vector3 => Vector3.FromArray([...WORKS[id]!.way]);

describe('what the hand brings', () => {
  it.each(each(ALL))('%s %s: hangs on the hand for as long as it moves, whatever is fitted', (id, way) => {
    for (const magazine of WEAPONS[id]!.perShellReload ? [undefined] : [undefined, 'extmag', 'fastmag']) {
      let was: { mag: Vector3; hand: Vector3 } | null = null, slid = 0, moved = 0;
      B.load(id, { way, shells: 2, loadout: { magazine } as Loadout }, () => {
        if (!B.node(thing(id)).isEnabled()) return void (was = null);
        const m = B.at(thing(id)), now = { mag: from(B.at('vm_gun'), m.p), hand: from(m, B.wrist('L')) };
        if (was && Vector3.Distance(now.mag, was.mag) > 0.001) {
          moved++;
          slid = Math.max(slid, Vector3.Distance(now.hand, was.hand));
        }
        was = now;
      });
      expect(moved, magazine).toBeGreaterThan(12);
      expect(slid * 1000, magazine).toBeLessThan(0.2);
    }
  });

  it.each(each(MAGS))('%s %s: goes along its well while it is in it, and does not cut the weapon outside of it', (id, way) => {
    B.take(id);
    const W = WORKS[id]!, line = wayOut(id), gun = B.node('vm_gun'), mag = B.node('vm_mag'), weapon = B.solid(gun, B.drawnUnder(gun).filter((m) => !m.isDescendantOf(mag)));
    const most = { side: 0, lean: 0, high: 0, cut: 0 };
    let inside = 0, outside = 0;
    B.load(id, { way, fps: 120 }, () => {
      if (!mag.isEnabled()) return;
      const g = B.at('vm_gun'), m = B.at('vm_mag'), o = from(g, m.p), down = Vector3.Dot(o, line);
      most.high = Math.max(most.high, -down * 1000);
      if (down < W.deep) {
        if (down > 0.001) inside++;
        most.side = Math.max(most.side, Vector3.Distance(o, line.scale(down)) * 1000);
        most.lean = Math.max(most.lean, turned(g.q, m.q));
      } else if (outside++ % 3 === 0) for (const x of B.drawnUnder(mag)) {
        const p = B.corners(x, gun);
        for (let i = 0; i < p.length; i += 3) if (weapon.inside(p[i]!, p[i + 1]!, p[i + 2]!)) most.cut = Math.max(most.cut, weapon.distance(p[i]!, p[i + 1]!, p[i + 2]!) * 1000);
      }
    });
    const say = JSON.stringify(most);
    expect(inside, 'pictures of it in the well').toBeGreaterThan(5);
    expect(outside, 'pictures of it outside').toBeGreaterThan(20);
    expect(most.side, say).toBeLessThan(0.3);
    expect(most.lean, say).toBeLessThan(0.4);
    expect(most.high, say).toBeLessThan(0.3);
    expect(most.cut, say).toBeLessThan(2.5);
  });
});

describe('what one sees of it', () => {
  it.each(each(ALL))('%s %s: comes from out of sight and is seen going in, on every screen', (id, way) => {
    const m = movementOf(WEAPONS[id]!, way), { seat } = m, shell = !!WEAPONS[id]!.perShellReload;
    for (const { name, size, fov } of SCREENS) for (const l of [0.02, 0.98]) {
      luck = l;
      const { tan } = B.take(id, { size, fov });
      let was = 0, on = !shell, first = true, near = 0;
      B.load(id, { way }, (t) => {
        const now = B.node(thing(id)).isEnabled(), part = now ? B.seen(thing(id), tan, size).inside : 0;
        // what falls by itself goes on falling outside of the hands, and a shell is gone once it is in the tube
        const known = (m.falls && Math.abs(t - m.falls) < 0.03) || (shell && Math.abs(t - seat) < 0.05);
        if (!first && now !== on && !known) expect(now ? part : was, `${name} (${l}): ${now ? 'there' : 'gone'} at ${t.toFixed(2)} s`).toBe(0);
        if (t > seat - 0.12 && t < seat) near = Math.max(near, part);
        [was, on, first] = [part, now, false];
      }, { size, fov });
      expect(near, `${name} (${l}), on its way in`).toBeGreaterThan(0.4);
    }
    luck = 0.5;
  });

  it.each(each(ALL))('%s %s: one that will not go in drops back so far that one understands it', (id, way) => {
    const W = WORKS[id]!, line = wayOut(id), shell = !!WEAPONS[id]!.perShellReload;
    for (const { name, size, fov } of SCREENS) {
      const { tan } = B.take(id, { size, fov });
      let out = 0, least = 1, start = NaN, seen = 0;
      B.load(id, { way, slips: true }, (t, w) => {
        const k = (100 + t - w.slipFrom) / (w.slipTo - w.slipFrom);
        if (!w.reloading || k < 0 || k >= 1) return;
        const down = Vector3.Dot(from(B.at('vm_gun'), B.at(thing(id)).p), line);
        if (Number.isNaN(start)) start = down;
        out = Math.max(out, shell ? down - start : down);
        if (k > 0.25 && k < 0.6) [least, seen] = [Math.min(least, B.seen(thing(id), tan, size).inside), seen + 1];
      }, { size, fov });
      expect(seen, name).toBeGreaterThan(5);
      // out of the well again and a hand's breadth away from where it belongs
      expect(out, `${name}: ${(out * 1000).toFixed(0)} mm`).toBeGreaterThan(shell ? 0.025 : W.deep + 0.015);
      expect(least, name).toBeGreaterThan(0.3);
    }
  });
});

describe('what counts', () => {
  it.each(each(ALL))('%s %s: happens when one sees it', (id, way) => {
    const W = WORKS[id]!, d = WEAPONS[id]!, m = movementOf(d, way), line = wayOut(id), FPS = 120, late = 1.5 / FPS;
    let gone = NaN, rounds = NaN, ready = NaN, left = NaN, seated = NaN, open = false, shut = NaN;
    const { falls } = B.load(id, { way, fps: FPS }, (t, w) => {
      if (Number.isNaN(gone) && w.lack === Lack.Mag) gone = t;
      if (Number.isNaN(rounds) && w.loaded) rounds = t;
      if (Number.isNaN(ready) && !Number.isNaN(rounds) && w.lack === Lack.Nothing) ready = t;
      const mag = B.node('vm_mag').isEnabled() ? Vector3.Dot(from(B.at('vm_gun'), B.at('vm_mag').p), line) : 1, back = -B.node('vm_bolt').position.z / W.travel;
      if (Number.isNaN(left) && mag > 0.0005) left = t;
      if (!Number.isNaN(left) && Number.isNaN(seated) && mag < 0.0005) seated = t;
      if (back > 0.9) open = true;
      if (!Number.isNaN(rounds) && open && Number.isNaN(shut) && back < 0.05) shut = t;
    });
    const say = JSON.stringify({ gone, rounds, ready, left, seated, shut });
    if (m.thing === 'mag') {
      expect(Math.abs(left - gone), say).toBeLessThan(late * 2);
      expect(Math.abs(seated - rounds), say).toBeLessThan(late);
      expect(falls.map((f) => f.t > gone - late && f.t < gone + late), say).toEqual(way === 'empty' ? [true] : []);
    }
    if (way === 'empty') {
      // the bolt runs home within a few hundredths of a second, one worked by hand is home before its handle is down
      expect(open, say).toBe(true);
      expect(shut - ready, say).toBeLessThan(0.055);
      expect(shut - ready, say).toBeGreaterThan(-0.2);
    } else expect(ready, say).toBe(rounds);
    expect(ready, say).toBeLessThan(reloadLength(d, way));
  });

  it.each(each(ALL))('%s %s: cut short, whatever is in the hand falls once, from where it was', (id, way) => {
    const len = reloadLength(WEAPONS[id]!, way), m = movementOf(WEAPONS[id]!, way);
    for (const share of [0.05, 0.15, 0.25, 0.35, 0.45, 0.55, 0.65, 0.75, 0.85, 0.95]) {
      const cut = len * share, name = thing(id), held = m.has.some(([a, b], i) => cut > a + (i === 0 && !m.falls && m.thing === 'mag' ? 0.03 : 0.01) && cut < b - 0.01), edge = m.has.some(([a, b], i) => Math.abs(cut - b) < 0.02 || Math.abs(cut - a - (i === 0 && m.thing === 'mag' ? 0.014 : 0)) < 0.03);
      let was: Vector3 | null = null;
      const { falls } = B.load(id, { way, fps: 120, cut, after: 0.4 }, (t) => {
        if (t < cut && B.node(name).isEnabled()) was = B.at(name).p;
      }), byItself = m.falls && cut > m.falls ? 1 : 0;
      if (edge) continue;
      const say = `cut at ${cut.toFixed(2)} s: ${falls.map((f) => f.t.toFixed(2)).join()}`;
      expect(falls.length, say).toBe(byItself + (held ? 1 : 0));
      if (held) expect(Vector3.Distance(falls.at(-1)!.at.getTranslation(), was!), say).toBeLessThan(0.05);
    }
  });

  it.each(ALL.filter((d) => cycleOf(d.id, false)).map((d) => d.id))('%s: is worked by hand after a shot, and that is done before the next one', (id) => {
    const d = WEAPONS[id]!, W = WORKS[id]!, dt = 1 / 120;
    for (const last of [false, true]) {
      const c = cycleOf(id, last)!, flew: number[] = [];
      B.take(id);
      let slid = 0, was: { bolt: number; hand: Vector3 } | null = null, back = 0, still = 0, t = 0;
      B.vm.onCase = () => void flew.push(t);
      B.vm.fire(last ? 0 : 3);
      for (let k = 1; k * dt <= 1.3; k++) {
        t = k * dt;
        B.vm.update({ ...STILL, dt, mag: last ? 0 : 3 }, GREY);
        const now = { bolt: B.node('vm_bolt').position.z, hand: from(B.at('vm_bolt'), B.wrist(W.cycle === 'pump' ? 'L' : 'R')) };
        back = Math.max(back, -now.bolt / W.travel);
        if (was && Math.abs(now.bolt - was.bolt) > 0.0003) {
          slid = Math.max(slid, Vector3.Distance(now.hand, was.hand) * 1000);
          still = t;
        }
        was = now;
      }
      B.vm.onCase = () => {};
      expect(slid, 'the hand slips on it (mm)').toBeLessThan(0.2);
      expect(back).toBeGreaterThan(0.98);
      expect(flew).toHaveLength(1);
      expect(Math.abs(flew[0]! - c.throws)).toBeLessThan(dt * 1.5);
      // it is home again, or stays open behind the last one
      expect(was!.bolt / -W.travel).toBeCloseTo(last ? 1 : 0, 3);
      expect(still).toBeLessThan(fireInterval(d) - 0.1);
    }
  });
});
