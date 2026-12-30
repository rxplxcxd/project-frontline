import { describe, expect, it } from 'vitest';
import { CollisionWorld, EYE, atScreens, getMap, inPicture, selectScenario, type HouseDef } from '@frontline/game-core';
import { RelevanceTracker } from '../../packages/game-core/src/relevance.js';
import { Match } from '../../packages/game-core/src/match.js';

const map = getMap('high_stakes'), house = map.machines!.find((d) => d.kind === 'house') as HouseDef, eyes = house.eyes!;

describe('the cameras of High Stakes', () => {
  const world = new CollisionWorld();
  for (const b of map.boxes) if (!b.noCollide) world.add(b);

  it('are twelve, each with a lens of its own on a wall, and see the floor before them', () => {
    expect(eyes.length).toBe(12);
    for (const e of eyes) {
      const b = map.boxes[e.lens]!;
      expect(b.vis, e.name).toBe('glass');
      expect(Math.abs((b.min.x + b.max.x) / 2 - e.at.x), e.name).toBeLessThan(1e-6);
      // nothing in front of the lens, and a good part of the room in the picture
      let free = 0, all = 0;
      const f = Math.atan2(e.to.x - e.at.x, e.to.z - e.at.z), down = Math.atan2(e.at.y - e.to.y, Math.hypot(e.to.x - e.at.x, e.to.z - e.at.z));
      for (let i = -4; i <= 4; i++) for (let k = -2; k <= 2; k++) {
        const a = f + Math.atan((i / 5) * EYE.wide), p = down + Math.atan((k / 3) * EYE.high), d = { x: Math.sin(a) * Math.cos(p), y: -Math.sin(p), z: Math.cos(a) * Math.cos(p) };
        const o = { x: e.at.x + d.x * 0.12, y: e.at.y + d.y * 0.12, z: e.at.z + d.z * 0.12 }, r = world.raycast(o, d, 60);
        all++;
        if (!r || r.t > 1.2) free++;
      }
      expect(free / all, e.name).toBeGreaterThan(0.8);
    }
  });

  it('know who is in the picture', () => {
    const e = eyes[0]!;
    expect(inPicture(e, e.to)).toBe(true);
    expect(inPicture(e, { x: e.at.x, y: e.at.y - 3, z: e.at.z })).toBe(false);
    expect(inPicture(e, { x: 2 * e.at.x - e.to.x, y: e.to.y, z: 2 * e.at.z - e.to.z })).toBe(false);
  });

  it('show their picture to whoever stands before the screens and looks at them', () => {
    const s = house.screens!.at;
    expect(atScreens(house, { x: 0, y: 4.8, z: s.z + 2 }, Math.PI)).toBe(true);
    expect(atScreens(house, { x: 0, y: 4.8, z: s.z + 2 }, 0)).toBe(false);
    expect(atScreens(house, { x: 0, y: 0, z: s.z + 2 }, Math.PI)).toBe(false);
    expect(atScreens(house, { x: 0, y: 4.8, z: s.z + 9 }, Math.PI)).toBe(false);
  });

  it('online: the server sends an enemy to whoever watches them on a screen, not without the camera, not without the look', () => {
    const m = new Match(map, { mapId: 'high_stakes', mode: 'tdm', botDifficulty: 'regular', seed: 3, scenario: selectScenario('high_stakes', 'tdm', 1) } as never);
    const a = m.addPlayer({ id: 'a', name: 'a', team: 0 } as never), b = m.addPlayer({ id: 'b', name: 'b', team: 1 } as never);
    for (let i = 0; i < 240 && !(a?.alive && b?.alive); i++) m.step(1 / 20);
    const p = m.players.get('a')!, q = m.players.get('b')!;
    const put = (w: typeof p, x: number, y: number, z: number, yaw: number) => (Object.assign(w.move.pos, { x, y, z }), Object.assign(w.move.vel, { x: 0, y: 0, z: 0 }), (w.yaw = yaw), (w.alive = true));
    put(p, 0, 4.8, house.screens!.at.z + 2, Math.PI);
    put(q, 22, 0, 9, 0);
    const see = () => new RelevanceTracker(m).visibleTo(p).has('b');
    expect(see()).toBe(true);
    p.yaw = 0;
    expect(see()).toBe(false);
    p.yaw = Math.PI;
    const bar = eyes.find((e) => e.name === 'Bar')!;
    m.world.disable(map.boxes[bar.lens]! as never);
    expect(see()).toBe(false);
  });
});
