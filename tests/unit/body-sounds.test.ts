import { beforeAll, describe, expect, it } from 'vitest';
import { WEAPONS, stowTime, type PlayerInput } from '@frontline/game-core';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Color3, Mesh, MeshBuilder, Scene, Vector3 } from '../../apps/game-client/src/engine/babylon';
import type { ItemTemplate } from '../../apps/game-client/src/engine/assets';
import { Trolleys } from '../../apps/game-client/src/engine/trolleys';
import sounds from '../../apps/game-client/src/content/worldSounds.json';
import { Bench } from './bench';
import { built, Mover, wall } from './mover';

/** What one hears of one's own body falls together with what one sees of it; and the trolley of a rope is where the hands are. */
let b: Bench;
beforeAll(async () => {
  b = await Bench.open([]);
  await b.wear('fcig_0');
}, 120_000);

const flat = (): void => {}, FPS = [30, 60, 120];
type Press = (t: number) => Partial<PlayerInput>;
const listen = (fps: number, secs: number, build: ConstructorParameters<typeof Mover>[2], press: Press): Mover => {
  const m = new Mover(b, fps, build);
  m.run(secs, press);
  return m;
};
const only = (m: Mover, key: string): number[] => m.heard.filter((h) => h.key === key).map((h) => h.t);

describe('what one hears of oneself', () => {
  it('every one of these sounds is a recording in the bank', () => {
    const src = ['edge', 'rung', 'heave', 'cloth', 'drag', 'skid', 'down', 'stow', 'draw', 'kit', 'wheels'];
    const bank = JSON.stringify(sounds);
    for (const key of src) expect(bank, key).toContain(`"own_${key}"`);
  });

  it('down on the elbows, along the ground, up again: each at its moment and at every frame rate', () => {
    for (const fps of FPS) {
      const m = listen(fps, 5, flat, (t) => ({ prone: t > 0.1 && t < 4, fwd: t > 1 && t < 3.5 ? 1 : 0 }));
      expect(only(m, 'heave'), 'down and up').toHaveLength(2);
      expect(only(m, 'down')).toHaveLength(1);
      const after = only(m, 'down')[0]! - only(m, 'heave')[0]!;
      expect(after).toBeGreaterThan(0.279);
      expect(after).toBeLessThan(0.281 + 1 / fps);
      // one pull after the other, half a second apart
      const pulls = only(m, 'drag');
      expect(pulls.length).toBeGreaterThanOrEqual(4);
      expect(pulls.length).toBeLessThanOrEqual(6);
      for (let i = 1; i < pulls.length; i++) expect(pulls[i]! - pulls[i - 1]!).toBeGreaterThan(0.35);
    }
  });

  it('a hand is heard in the picture in which it lands', () => {
    for (const fps of FPS) {
      const m = new Mover(b, fps, wall(1.7)), landed: number[] = [];
      let on = 0;
      m.run(1.6, (t) => ({ fwd: t < 0.9 ? 1 : 0, jump: t > 0.05 && t < 0.12 }), (p) => {
        const now = (['R', 'L'] as const).filter((s) => p.grasp && p.grasp[s].at && p.grasp[s].on >= 1 && (p.grasp[s].k >= 1 || !p.grasp[s].from)).length;
        if (now > on) landed.push(p.t);
        on = now;
      });
      const edges = [...new Set(only(m, 'edge'))];
      expect(edges.length).toBeGreaterThan(0);
      expect(landed.length).toBeGreaterThan(0);
      for (const t of landed) expect(Math.min(...edges.map((e) => Math.abs(e - t)))).toBeLessThan(1e-6);
      expect(only(m, 'heave')).toHaveLength(1);
    }
  });

  it('on a ladder one hears every rung', () => {
    const m = listen(60, 2.2, built((w) => {
      w.box(-3, 0, 0.75, 3, 4, 5, 'concrete', 'concrete');
      w.ladder(0, 0.75, 0, 4, '+z');
    }), () => ({ fwd: 1 }));
    expect(only(m, 'rung').length).toBeGreaterThanOrEqual(5);
    expect(only(m, 'rung').length).toBeLessThan(16);
  });

  it('one weapon goes away, the other one comes, and only the last one asked for', () => {
    const away = stowTime(WEAPONS.kv7!);
    for (const fps of FPS) {
      const m = listen(fps, 1.2, flat, (t) => ({ slot: t < 0.2 ? 0 : 1 }));
      expect(only(m, 'stow')).toHaveLength(1);
      expect(only(m, 'draw')).toHaveLength(1);
      expect(Math.abs(only(m, 'draw')[0]! - only(m, 'stow')[0]! - away)).toBeLessThan(0.04);
    }
    const back = listen(60, 1.4, flat, (t) => ({ slot: t < 0.2 || t > 0.28 ? 0 : 1 }));
    expect(only(back, 'draw')).toHaveLength(1);
  });

  it('straps are heard while one runs, not while one walks', () => {
    const m = listen(60, 3, flat, (t) => ({ fwd: 1, sprint: t < 1.5 })), kit = only(m, 'kit');
    expect(kit.length).toBeGreaterThan(3);
    expect(Math.max(...kit)).toBeLessThan(1.8);
  });

  it('the slide is heard once, the wheels as long as one rides', () => {
    expect(only(listen(60, 2, flat, (t) => ({ fwd: 1, sprint: t < 0.9, crouch: t > 0.9 && t < 1.7 })), 'skid')).toHaveLength(1);
    const wheels = only(listen(60, 4, built((w) => w.zipline({ x: 0, y: 2.6, z: -1 }, { x: 0, y: 2.3, z: 40 })), (t) => ({ jump: t > 0.05 && t < 0.12, use: t > 0.05 && t < 0.3 })), 'wheels');
    expect(wheels.length).toBeGreaterThanOrEqual(3);
    for (let i = 1; i < wheels.length; i++) expect(Math.abs(wheels[i]! - wheels[i - 1]! - 0.98)).toBeLessThan(0.02);
  });
});

describe('the trolley of a rope', () => {
  const make = (): { t: Trolleys; rope: ReturnType<typeof volume>; scene: Scene; seen: () => Mesh[] } => {
    const scene = new Scene(new NullEngine()), part = (name: string): Mesh => MeshBuilder.CreateBox(name, { size: 0.1 }, scene);
    const it: ItemTemplate = { id: 'trolley', parts: new Map([['body', [{ mesh: part('body'), mat: 'x' }]], ['wheel_a', [{ mesh: part('wheel_a'), mat: 'x' }]]]), points: { body: Vector3.Zero(), wheel_a: new Vector3(0, 0.05, -0.05) } };
    const t = new Trolleys(it);
    t.tint = () => new Color3(0.5, 0.6, 0.7);
    const rope = volume();
    t.setRopes([rope]);
    return { t, rope, scene, seen: () => t.sources[0]!.instances as unknown as Mesh[] };
  };
  const volume = () => ({ kind: 'zipline' as const, a: { x: 0, y: 10, z: 0 }, b: { x: 0, y: 8, z: 40 }, min: { x: 0, y: 0, z: 0 }, max: { x: 0, y: 0, z: 0 } });

  it('waits at the start, goes with the rider, comes back and is there once', () => {
    const { t, rope, seen } = make();
    expect(seen()).toHaveLength(1);
    expect(seen()[0]!.position.z).toBeLessThan(0.3);
    for (let z = 0.5; z < 30; z += 0.2) t.update(1 / 60, [{ id: 'me', p: { x: 0, y: 10 - z / 20 - 0.15, z } }], [rope as never]);
    expect(seen()).toHaveLength(1);
    expect(seen()[0]!.position.z).toBeCloseTo(29.9, 0);
    // on the rope
    expect(seen()[0]!.position.y).toBeCloseTo(10 - seen()[0]!.position.z / 20, 3);
    // a second one takes the next, while the first is still out there
    t.update(1 / 60, [{ id: 'me', p: { x: 0, y: 8.3, z: 30 } }, { id: 'you', p: { x: 0, y: 9.8, z: 1 } }], [rope as never]);
    expect(seen()).toHaveLength(2);
    for (let i = 0; i < 400; i++) t.update(1 / 60, [], [rope as never]);
    expect(seen()).toHaveLength(1);
    expect(seen()[0]!.position.z).toBeLessThan(0.3);
  });

  it('is gone with its rope', () => {
    const { t, seen } = make();
    t.update(1 / 60, [], []);
    expect(seen()).toHaveLength(0);
  });
});
