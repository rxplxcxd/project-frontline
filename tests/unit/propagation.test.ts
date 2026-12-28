/** Sound on its way to the ear: walls by material and thickness, round corners, over walls, through the air. */
import { describe, expect, it } from 'vitest';
import { CollisionWorld, getMap, makeBox, Match, selectScenario, type SurfaceMaterial } from '@frontline/game-core';
import { air, echo, hear, through } from '../../apps/game-client/src/audio/propagation';

const wall = (mat: SurfaceMaterial, thick = 0.2, half = 40, high = 20) => { const w = new CollisionWorld(); w.add(makeBox(-half, 0, 5, half, high, 5 + thick, mat)); return w; };
const EAR = { x: 0, y: 1.6, z: 0 }, SRC = { x: 0, y: 1.2, z: 10 };

describe('sound on its way', () => {
  it('nothing in between: as loud as it is, from where it is', () => {
    const p = hear(new CollisionWorld(), EAR, SRC);
    expect(p.gain).toBe(1);
    expect(p.at).toEqual(SRC);
    expect(p.cut).toBeGreaterThan(15000);
  });
  it('a wall takes the more the heavier and the thicker it is', () => {
    const g = (m: SurfaceMaterial, t?: number) => hear(wall(m, t), EAR, SRC).gain;
    expect(g('grate')).toBeGreaterThan(0.9);
    expect(g('wood', 0.05)).toBeGreaterThan(g('metal', 0.05));
    expect(g('metal', 0.05)).toBeGreaterThan(g('concrete', 0.2));
    expect(g('concrete', 0.1)).toBeGreaterThan(g('concrete', 0.25));
    expect(g('concrete', 0.25)).toBeGreaterThan(0.02); // never quite silent
    expect(hear(wall('concrete'), EAR, SRC).cut).toBeLessThan(hear(wall('wood', 0.05), EAR, SRC).cut);
  });
  it('two walls take more than one', () => {
    const w = wall('wood', 0.05); w.add(makeBox(-40, 0, 7, 40, 20, 7.05, 'wood'));
    expect(through(w, EAR, SRC)).toBeCloseTo(2 * through(wall('wood', 0.05), EAR, SRC), 5);
  });
  it('it comes round the end of a wall, from the direction of the end, and louder than through it', () => {
    const w = new CollisionWorld(); w.add(makeBox(-40, 0, 5, 1.5, 20, 5.3, 'concrete'));
    const p = hear(w, EAR, SRC), shut = hear(wall('concrete', 0.3), EAR, SRC);
    expect(p.gain).toBeGreaterThan(shut.gain * 2);
    expect(p.at.x).toBeGreaterThan(1);
    expect(p.way).toBeGreaterThan(10);
    expect(p.way).toBeLessThan(14);
  });
  it('it comes over a low wall', () => {
    const p = hear(wall('concrete', 0.3, 40, 2.6), EAR, SRC);
    expect(p.at.y).toBeGreaterThan(2);
    expect(p.gain).toBeGreaterThan(hear(wall('concrete', 0.3), EAR, SRC).gain * 1.5);
  });
  it('from far off it is duller, and there is more of the place in it', () => {
    expect(air(300)).toBeLessThan(air(60));
    expect(air(60)).toBeLessThan(air(5));
    expect(echo(40)).toBeGreaterThan(echo(2) * 1.5);
    expect(echo(500)).toBeLessThanOrEqual(1);
  });
  it('on a real map it is quick enough for every sound of a fight', () => {
    const m = new Match(getMap('dead_freight'), { mapId: 'dead_freight', mode: 'tdm', botDifficulty: 'regular', seed: 3, scenario: selectScenario('dead_freight', 'tdm', 1) });
    const w = m.world, b = getMap('dead_freight').bounds, at = (k: number) => ({ x: b.min.x + ((k * 37.7) % (b.max.x - b.min.x)), y: 1.5 + (k % 3), z: b.min.z + ((k * 23.3) % (b.max.z - b.min.z)) });
    for (let k = 0; k < 200; k++) hear(w, at(k), at(k + 77));
    const t = performance.now();
    let low = 1, high = 0;
    for (let k = 0; k < 1000; k++) { const g = hear(w, at(k), at(k * 3 + 11)).gain; low = Math.min(low, g); high = Math.max(high, g); expect(Number.isFinite(g)).toBe(true); }
    expect((performance.now() - t) / 1000).toBeLessThan(0.6);
    expect(low).toBeGreaterThan(0.02);
    expect(high).toBe(1);
  });
});
