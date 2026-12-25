/**
 * What falls out of weapons: magazines, shells, cases. They fall, bounce, come to lie and then lie still, at every picture rate, on this side of
 * the walls and on what is really under them.
 */
import { CollisionWorld, makeBox, WEAPONS } from '@frontline/game-core';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { ITEM_FILES, loadParts, WEAPON_FILES, type Templates } from '../../apps/game-client/src/engine/assets';
import { Matrix, Quaternion, Vector3, VertexBuffer, type AbstractMesh, type Scene, type TransformNode } from '../../apps/game-client/src/engine/babylon';
import { Litter } from '../../apps/game-client/src/engine/litter';
import { QUALITY } from '../../apps/game-client/src/engine/quality';
import { headlessScene, PUBLIC } from './headless';

const EYE = new Vector3(0, 1.6, -1), AHEAD = new Vector3(0, 0, 1), UP = Vector3.UpReadOnly, IDS = Object.keys(WEAPONS), RATES = [30, 60, 120] as const;
let scene: Scene, tpl: Templates;
beforeAll(async () => {
  scene = (await headlessScene(640, 360)).scene;
  tpl = await loadParts(scene, PUBLIC, [...WEAPON_FILES, ...ITEM_FILES]);
}, 60000);

/** A floor, and whatever else is asked for. */
const room = (...more: [number, number, number, number, number, number][]): CollisionWorld => {
  const w = new CollisionWorld();
  for (const b of [[-30, -1, -30, 30, 0, 30] as const, ...more]) w.add(makeBox(...(b as [number, number, number, number, number, number]), 'concrete'));
  return w;
};
let L: Litter;
beforeEach(() => {
  L?.clear();
  L = new Litter(scene, QUALITY['pc-high'], room(), tpl);
});
const run = (secs: number, fps: number, see?: (t: number) => void): void => {
  for (let i = 0; i < Math.round(secs * fps); i++) {
    L.update(1 / fps, EYE, AHEAD);
    see?.((i + 1) / fps);
  }
};
/** The magazine of a weapon, or a shell, let go in front of the chest as it hangs in the well. */
const drop = (id: string, at = new Vector3(0.05, 1.3, 0.3), v = new Vector3(0.2, -0.4, 0.3), shell = false): void => {
  const t = tpl.weapons.get(id)!, m = Matrix.Compose(Vector3.One(), Quaternion.RotationYawPitchRoll(0.4, -0.3, -0.3), at);
  L.drops((shell ? t.shell : t.spent).map((part) => ({ part })), m, v, new Vector3(2, 0.5, -3), null, shell);
};
const fire = (id: string, at = new Vector3(0.12, 1.45, 0.3), from: Vector3 | null = null): void => L.thrown(WEAPONS[id]!, at, new Vector3(1, 0, 0), new Vector3(0, 0, 1), Vector3.Zero(), from);

/** Everything that is about now: where it is and how it is turned. */
const about = (): TransformNode[] => [...scene.transformNodes.filter((n) => n.name === 'fallen'), ...(scene.meshes as TransformNode[]).filter((n) => n.name.startsWith('case_') && n.isEnabled() && (n as AbstractMesh).isAnInstance)];
const pose = (n: TransformNode) => ({ p: n.position.clone(), q: n.rotationQuaternion!.clone() });
/** Its lowest and its highest corner. */
const reach = (n: TransformNode): [number, number] => {
  const parts = ((n as AbstractMesh).isAnInstance ? [n] : n.getChildMeshes()) as AbstractMesh[], v = new Vector3();
  let lo = 9, hi = -9;
  for (const m of parts) {
    const c = m.getVerticesData(VertexBuffer.PositionKind)!, w = m.computeWorldMatrix(true);
    for (let i = 0; i < c.length; i += 3) {
      Vector3.TransformCoordinatesFromFloatsToRef(c[i]!, c[i + 1]!, c[i + 2]!, w, v);
      lo = Math.min(lo, v.y);
      hi = Math.max(hi, v.y);
    }
  }
  return [lo, hi];
};

describe('what falls out of a weapon', () => {
  it.each(RATES)('comes to lie and then lies still, at %i pictures a second: every magazine, a shell, a case of every kind', (fps) => {
    for (const id of IDS) {
      if (tpl.weapons.get(id)!.spent.length) drop(id);
      fire(id);
    }
    drop('m12', undefined, undefined, true);
    const all = about(), lost: string[] = [];
    expect(all).toHaveLength(5 + 6 + 1);
    run(4, fps);
    const lay = all.map(pose);
    run(2, fps);
    all.forEach((n, i) => {
      const { p, q } = pose(n), a = lay[i]!, moved = Vector3.Distance(p, a.p) * 1000, turned = (2 * Math.acos(Math.min(1, Math.abs(Quaternion.Dot(q, a.q)))) * 180) / Math.PI, [lo, hi] = reach(n);
      if (moved > 0.01 || turned > 0.1) lost.push(`${n.name} ${i} goes on: ${moved.toFixed(2)} mm, ${turned.toFixed(1)}°`);
      if (lo < -0.004 || lo > 0.004) lost.push(`${n.name} ${i} is ${(lo * 1000).toFixed(1)} mm off the ground`);
      if (hi - lo > (n.name === 'fallen' ? 0.045 : 0.03)) lost.push(`${n.name} ${i} stands ${((hi - lo) * 1000).toFixed(0)} mm high`);
      if (Math.hypot(p.x, p.z) > 4) lost.push(`${n.name} ${i} went ${Math.hypot(p.x, p.z).toFixed(1)} m`);
    });
    expect(lost).toEqual([]);
  });

  it('falls in the time it takes, and hits the ground once', () => {
    let hits = 0, when = 0, low = 9;
    L.onLand = () => hits++;
    drop('kv7', new Vector3(0, 1.3, 0), Vector3.Zero());
    run(3, 60, (t) => {
      const y = about()[0]!.position.y;
      low = Math.min(low, y);
      if (hits && !when) when = t;
    });
    expect(hits).toBe(1);
    expect(when).toBeGreaterThan(0.4);
    expect(when).toBeLessThan(0.55);
    expect(low).toBeGreaterThan(0);
  });

  it('stays on this side of a wall, also where the weapon reaches into it', () => {
    L.setWorld(room([0.5, 0, -5, 0.7, 3, 5]));
    for (let i = 0; i < 12; i++) fire(IDS[i % 6]!);
    // the port is behind the wall, the eye before it
    for (let i = 0; i < 6; i++) fire(IDS[i]!, new Vector3(0.75, 1.45, 0), new Vector3(0, 1.6, 0));
    drop('kv7', new Vector3(0.4, 1.2, 0), new Vector3(2.5, 0, 0));
    let far = -9;
    run(3, 60, () => (far = Math.max(far, ...about().map((n) => n.position.x))));
    expect(far).toBeLessThan(0.485);
  });

  it('goes over an edge and falls on, and falls again when what it lies on is gone', () => {
    const w = room([-3, 0, -3, 0.4, 1, 3]), table = w.boxes[1]!;
    L.setWorld(w);
    drop('kv7', new Vector3(0.1, 1.6, 0), new Vector3(1.6, 0, 0));
    drop('kv7', new Vector3(-1.5, 1.6, 0), Vector3.Zero());
    run(3, 60);
    const [over, on] = about();
    expect(over!.position.y).toBeLessThan(0.05);
    expect(on!.position.y).toBeGreaterThan(1);
    w.disable(table);
    run(2.5, 60);
    expect(on!.position.y).toBeLessThan(0.05);
  });

  it('does not pile up: so many cases and magazines at most, and in the end nothing is left', () => {
    let most = { cases: 0, mags: 0 };
    for (let i = 0; i < 120; i++) {
      fire('vx9');
      if (i % 5 === 0) drop('kv7');
      run(1 / 15, 60, () => (most = { cases: Math.max(most.cases, L.count.cases), mags: Math.max(most.mags, L.count.mags) }));
    }
    expect(most.cases).toBeGreaterThan(40);
    expect(most.cases).toBeLessThanOrEqual(56);
    expect(most.mags).toBeLessThanOrEqual(12);
    run(12, 30);
    expect(L.count.cases).toBe(0);
    // a magazine waits until nobody looks
    run(40, 30);
    expect(L.count.mags).toBeGreaterThan(0);
    L.update(1 / 30, EYE, new Vector3(0, 0, -1));
    expect(L.count).toEqual({ cases: 0, mags: 0 });
    expect(about()).toHaveLength(0);
  });

  it('leaves no cases where the picture quality has none, magazines all the same', () => {
    L = new Litter(scene, { ...QUALITY['pc-high'], casings: false }, room(), tpl);
    fire('kv7');
    drop('kv7');
    expect(L.count).toEqual({ cases: 0, mags: 1 });
  });
});
