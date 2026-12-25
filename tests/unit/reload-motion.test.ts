import { beforeAll, describe, expect, it, vi } from 'vitest';
import { reloadLength, WEAPONS, type ReloadWay } from '../../packages/game-core/src/index.js';
import { Vector3 } from '../../apps/game-client/src/engine/babylon';
import { Bench, turned, type Loading, type Pose } from './bench';

/** How the hands move while they load: nothing jumps, wherever it is cut short, and it is the same movement at every frame rate. */
const ALL = Object.values(WEAPONS), CASES = ALL.flatMap((d) => (['half', 'empty'] as ReloadWay[]).map((way): [string, ReloadWay] => [d.id, way]));
const thing = (id: string): string => (WEAPONS[id]!.perShellReload ? 'vm_shell' : 'vm_mag');

let B: Bench;
beforeAll(async () => {
  B = await Bench.open();
  await B.wear('fcig_0');
  vi.spyOn(Math, 'random').mockReturnValue(0.5);
}, 60000);

describe('the hands while loading', () => {
  it.each(CASES)('%s %s: nothing jumps, neither whole, nor when it slips, nor cut short, nor out of the aim', (id, way) => {
    const len = reloadLength(WEAPONS[id]!, way), FPS = 240, shells = WEAPONS[id]!.perShellReload ? 3 : 1;
    const kinds: Record<string, Partial<Loading>> = { whole: {}, slips: { slips: true }, 'cut in the middle': { cut: len * 0.42 }, 'cut late': { cut: len * 0.66 }, aimed: { state: { ads: 1 } } };
    for (const [what, o] of Object.entries(kinds)) {
      // m/s, and how much of a picture's way is new against the one before (mm); degrees a second
      const speed = { gun: 0, right: 0, left: 0, thing: 0, turn: 0 }, jump = { gun: 0, right: 0, left: 0, thing: 0 }, last: Record<string, Vector3[]> = {};
      let q = B.at('vm_gun').q, first = true;
      B.load(id, { way, fps: FPS, shells, ...o }, () => {
        const g = B.at('vm_gun'), now: Record<keyof typeof jump, Vector3 | null> = { gun: g.p, right: B.wrist('R'), left: B.wrist('L'), thing: B.node(thing(id)).isEnabled() ? B.at(thing(id)).p : null };
        if (!first) speed.turn = Math.max(speed.turn, turned(q, g.q) * FPS);
        for (const k of Object.keys(now) as (keyof typeof jump)[]) {
          const p = now[k], [b, a] = last[k] ?? [];
          if (p && b) speed[k] = Math.max(speed[k], Vector3.Distance(p, b) * FPS);
          if (p && b && a) jump[k] = Math.max(jump[k], p.subtract(b).subtract(b.subtract(a)).length() * 1000);
          last[k] = p ? [p, ...(b ? [b] : [])] : [];
        }
        [q, first] = [g.q, false];
      });
      const say = `${what} ${JSON.stringify({ speed, jump }, (_, v: unknown) => (typeof v === 'number' ? Math.round(v * 10) / 10 : v))}`, aimed = what === 'aimed';
      if (process.env.TELL) process.stdout.write(`${id} ${way} ${say}\n`);
      expect(speed.gun, say).toBeLessThan(aimed ? 6 : 2.6);
      expect(speed.right, say).toBeLessThan(aimed ? 6.5 : 3.4);
      expect(speed.left, say).toBeLessThan(8);
      expect(speed.thing, say).toBeLessThan(6.5);
      expect(speed.turn, say).toBeLessThan(900);
      expect(jump.gun, say).toBeLessThan(4);
      expect(jump.right, say).toBeLessThan(4);
      // (a hand that is stopped in the middle of its way stops)
      expect(jump.left, say).toBeLessThan(what.startsWith('cut') ? 22 : 11);
      expect(jump.thing, say).toBeLessThan(11);
    }
  }, 60000);

  it.each(CASES)('%s %s: the same picture at 30, 60 and 120 a second', (id, way) => {
    const run = (fps: number): { gun: Pose; left: Vector3; right: Vector3; thing: Pose | null }[] => {
      const seen: ReturnType<typeof run> = [];
      let k = 0;
      B.load(id, { way, fps, shells: 2, after: 0 }, () => void (k++ % (fps / 30) === 0 && seen.push({ gun: B.at('vm_gun'), left: B.wrist('L'), right: B.wrist('R'), thing: B.node(thing(id)).isEnabled() ? B.at(thing(id)) : null })));
      return seen;
    };
    const best = run(120);
    for (const fps of [30, 60]) {
      const other = run(fps), off = { gun: 0, turn: 0, left: 0, right: 0, thing: 0 };
      expect(other.length).toBeGreaterThan(20);
      other.forEach((a, i) => {
        const b = best[i];
        if (!b) return;
        off.gun = Math.max(off.gun, Vector3.Distance(a.gun.p, b.gun.p) * 1000);
        off.turn = Math.max(off.turn, turned(a.gun.q, b.gun.q));
        off.left = Math.max(off.left, Vector3.Distance(a.left, b.left) * 1000);
        off.right = Math.max(off.right, Vector3.Distance(a.right, b.right) * 1000);
        expect(!!a.thing, `at ${(i / 30).toFixed(2)} s`).toBe(!!b.thing);
        if (a.thing && b.thing) off.thing = Math.max(off.thing, Vector3.Distance(a.thing.p, b.thing.p) * 1000);
      });
      const say = `${fps}: ${JSON.stringify(off)}`;
      if (process.env.TELL) process.stdout.write(`${id} ${way} ${say}\n`);
      for (const v of [off.gun, off.left, off.right, off.thing]) expect(v, say).toBeLessThan(0.8);
      expect(off.turn, say).toBeLessThan(0.2);
    }
  });
});
