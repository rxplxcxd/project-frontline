import { beforeAll, describe, expect, it, vi } from 'vitest';
import { WEAPONS, type ReloadWay } from '../../packages/game-core/src/index.js';
import { Vector3 } from '../../apps/game-client/src/engine/babylon';
import { cycleOf, movementOf } from '../../apps/game-client/src/engine/reloads';
import { Bench, GREY, STILL, turned, type Pose, type Solid } from './bench';

/** Where the hands go while they load: round the weapon and not through it, with wrists as people have them, and the sights are back in time. */
const ALL = Object.values(WEAPONS), CASES = ALL.flatMap((d) => (['half', 'empty'] as ReloadWay[]).map((way): [string, ReloadWay] => [d.id, way]));

let B: Bench;
beforeAll(async () => {
  B = await Bench.open();
  await B.wear('fcig_0');
  vi.spyOn(Math, 'random').mockReturnValue(0.5);
}, 60000);

describe('the way of the hands while loading', () => {
  it.each(ALL.map((d) => d.id))('%s: goes round the weapon from one place to the next, not through it', (id) => {
    const FPS = 60, gun = (B.take(id), B.node('vm_gun')), names = ['vm_mag', 'vm_bolt', 'vm_charge', 'vm_trigger', 'vm_shell'], solids = new Map<string, Solid>();
    // every part that moves is a thing of its own
    const solid = (n: string): Solid => {
      if (!solids.has(n)) solids.set(n, n === 'vm_gun' ? B.solid(gun, B.drawnUnder(gun).filter((m) => !names.some((x) => m.isDescendantOf(B.node(x))))) : B.solid(B.node(n)));
      return solids.get(n)!;
    };
    const report: string[] = [];
    let run = 0, worst = '';
    const look = (what: string, t: number): void => {
      let deep = 0, at = '';
      for (const side of ['L', 'R'] as const) {
        const hand = B.hand(side);
        if (hand) for (const n of ['vm_gun', 'vm_mag', 'vm_bolt', 'vm_charge']) {
          if (!B.node(n).isEnabled() || !B.drawnUnder(B.node(n)).length) continue;
          const s = solid(n), p = B.corners(hand, s.on);
          for (let i = 0; i < p.length; i += 9) if (s.inside(p[i]!, p[i + 1]!, p[i + 2]!)) {
            const d = s.distance(p[i]!, p[i + 1]!, p[i + 2]!) * 1000;
            if (d > deep) [deep, at] = [d, `${side} ${n.slice(3)} at ${[p[i]!, p[i + 1]!, p[i + 2]!].map((v) => v.toFixed(3)).join()}`];
          }
        }
      }
      run = deep > 6.5 ? run + 1 : 0;
      if (deep > 6.5) worst = `${what}, ${t.toFixed(2)} s: ${deep.toFixed(0)} mm, ${at}`;
      // a finger that brushes past in two pictures is none
      if (run === 3) report.push(worst);
    };
    for (const way of ['half', 'empty'] as ReloadWay[]) {
      const m = movementOf(WEAPONS[id]!, way);
      // (the thumb follows the shell in through the gate, which gives way)
      B.load(id, { way, fps: FPS, after: 0 }, (t) => (m.thing === 'shell' && Math.abs(t - m.seat) < 0.06 ? void (run = 0) : look(way, t)));
    }
    if (cycleOf(id, false)) for (const last of [false, true]) {
      B.take(id);
      B.vm.fire(last ? 0 : 3);
      for (let k = 1; k <= 1.2 * FPS; k++) {
        B.vm.update({ ...STILL, dt: 1 / FPS, mag: last ? 0 : 3 }, GREY);
        look(last ? 'after the last shot' : 'after a shot', k / FPS);
      }
    }
    expect(report).toEqual([]);
  }, 60000);

  it('what stood open on the weapon before is no matter to the next one', () => {
    for (const a of ALL) for (const b of ALL) {
      if (a === b) continue;
      B.take(b.id);
      const plain = B.at('vm_bolt');
      // the last round is gone, bolt and handle stand open
      B.take(a.id, { state: { mag: 0 } });
      B.take(b.id);
      const now = B.at('vm_bolt');
      expect(Vector3.Distance(plain.p, now.p), `${b.id} after ${a.id}`).toBeLessThan(1e-4);
      expect(turned(plain.q, now.q), `${b.id} after ${a.id}`).toBeLessThan(0.05);
    }
  });

  it.each(['fcig_0', 'pmpd_0'])('no wrist is bent further than one goes, and no arm hides the picture (%s)', async (who) => {
    await B.wear(who);
    const report: string[] = [];
    for (const [id, way] of CASES) for (const slips of [false, true]) {
      const most = { R: 0, L: 0, arms: 0 };
      let k = 0;
      B.load(id, { way, fps: 40, shells: 3, slips }, () => {
        for (const side of ['R', 'L'] as const) most[side] = Math.max(most[side], B.bent(side));
        if (k++ % 4 === 0) most.arms = Math.max(most.arms, B.arms());
      });
      if (most.R > 65 || most.L > 65 || most.arms > 0.3) report.push(`${id} ${way}${slips ? ' slips' : ''}: right ${most.R.toFixed(0)}°, left ${most.L.toFixed(0)}°, arms ${(most.arms * 100).toFixed(0)} %`);
    }
    await B.wear('fcig_0');
    expect(report).toEqual([]);
  }, 60000);

  it.each(CASES)('%s %s: goes down from the eye to load and is back at it when it is over', (id, way) => {
    const shells = WEAPONS[id]!.perShellReload ? 2 : 1;
    B.take(id, { state: { ads: 1 } });
    const still = B.at('vm_gun'), from = B.wrist('L');
    let down = 0, went = 0;
    // a shotgun has to be brought up first: that is what BACK_UP in the rules waits for
    const over: { t: number; off: number; at: Pose }[] = [], { end } = B.load(id, { way, fps: 120, shells, after: 0.3, state: { ads: 1 } }, (t) => {
      down = Math.max(down, B.vm.loading);
      went = Math.max(went, Vector3.Distance(from, B.wrist('L')));
      over.push({ t, off: B.vm.loading, at: B.at('vm_gun') });
    });
    expect(down).toBeGreaterThan(0.99);
    expect(went).toBeGreaterThan(0.2);
    const back = over.find((o) => o.t >= end + (WEAPONS[id]!.perShellReload ? 0.18 : 0.009))!;
    expect(back.off).toBeLessThan(0.001);
    expect(Vector3.Distance(still.p, back.at.p)).toBeLessThan(0.004);
    expect(turned(still.q, back.at.q)).toBeLessThan(0.7);
  });
});
