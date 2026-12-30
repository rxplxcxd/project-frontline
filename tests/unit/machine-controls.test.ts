import { describe, expect, it } from 'vitest';
import { emptyPlayerInput, getMap, Match, selectScenario, STAND, type PlayerState } from '@frontline/game-core';
import { heldAt, knifeAt, strokeAt } from '../../apps/game-client/src/engine/world/controls';

const DT = 1 / 60;
const REACH: Record<string, number> = { wheel: 0.82, knife: 0.86, desk: 0.8, lever: 0.9, push: 0.82, pair: 0.82 };

describe('what hands turn, throw and press', () => {
  const maps = (['blackwater', 'dead_freight', 'deepwater', 'high_stakes', 'sunfall', 'cold_storage', 'last_train', 'final_cut', 'paper_wings', 'skyhook'] as const).filter((id) => getMap(id).machines?.some((d) => d.controls.some((c) => c.as)));
  it('stands on every map that has machines', () => expect(maps.length).toBeGreaterThanOrEqual(9));

  for (const id of maps)
    it(`${id}: one can step up to each of them, it is in reach, and nothing is in the way of the hand`, () => {
      const bad: string[] = [];
      getMap(id).machines!.forEach((d, i) => d.controls.forEach((q, c) => {
        if (!q.as) return;
        const m = new Match(getMap(id), { mapId: id, mode: 'tdm', fillTo: 0, botDifficulty: 'regular', seed: 5, scenario: selectScenario(id, 'tdm') } as never), p = m.addPlayer({ id: 'me', name: 'me', isBot: false, team: 0 } as never) as PlayerState, M = m.machines!;
        // (the machine lets anybody at it: here only the place counts)
        M.free = () => true;
        const yaw = q.yaw!, step = (secs: number, take: boolean): void => {
          for (let k = 0; k < Math.round(secs / DT); k++) Object.assign(p.input, { ...emptyPlayerInput(), yaw, slot: p.current, take }), m.step(DT);
        };
        // (the match has begun)
        for (let k = 0; k < 60 * 11; k++) m.step(DT);
        const at = M.hold(i, c), x = at.x - Math.sin(yaw) * 0.85, z = at.z - Math.cos(yaw) * 0.85, floor = m.world.raycast({ x, y: at.y + 0.3, z }, { x: 0, y: -1, z: 0 }, 3), say = (what: string): void => void bad.push(`${d.id} ${c} (${q.as}): ${what}`);
        if (!floor) return say('no floor before it');
        p.move.pos = { x, y: floor.point.y + 0.01, z };
        p.move.vel = { x: 0, y: 0, z: 0 };
        p.yaw = yaw;
        step(0.15, false);
        const near = M.near(p);
        if (near?.i !== i || near.c !== c) return say(`the hand goes to ${near ? `${M.defs[near.i]!.id} ${near.c}` : `nothing (${p.alive ? 'alive' : 'dead'}, ${p.move.onGround ? 'on the ground' : 'in the air'}, ${(at.y - p.move.pos.y).toFixed(2)} m up, ${Math.hypot(at.x - p.move.pos.x, at.z - p.move.pos.z).toFixed(2)} m off)`}`);
        step(Math.min(0.45, q.secs - 0.1), true);
        const now = M.hold(i, c), off = Math.hypot(p.move.pos.x - now.x + Math.sin(yaw) * STAND, p.move.pos.z - now.z + Math.cos(yaw) * STAND);
        if (off > 0.1) say(`stands ${off.toFixed(2)} m off`);
        if (!M.doing(p.id, m.time)) say('let go');
        // from the shoulder to where the hand is
        const to = { x: now.x - Math.sin(yaw) * 0.05, y: now.y + (q.as === 'knife' ? 0.3 : 0), z: now.z - Math.cos(yaw) * 0.05 }, eye = { x: p.move.pos.x, y: p.move.pos.y + 1.42, z: p.move.pos.z };
        const dx = to.x - eye.x, dy = to.y - eye.y, dz = to.z - eye.z, far = Math.hypot(dx, dy, dz), hit = m.world.raycast(eye, { x: dx / far, y: dy / far, z: dz / far }, far);
        if (far > REACH[q.as]!) say(`${far.toFixed(2)} m from the shoulder, which is ${(eye.y - to.y).toFixed(2)} m above it`);
        if (hit) say(`something is before it, ${hit.t.toFixed(2)} m of ${far.toFixed(2)}`);
      }));
      expect(bad).toEqual([]);
    });

  it('a wheel goes round without a jump and never back, one hand after the other', () => {
    for (const secs of [1.5, 2, 3, 4]) {
      let was = 0, most = 0;
      for (let t = 0; t <= secs; t += DT) {
        const s = strokeAt(t, secs), v = s.n + s.k;
        expect(v).toBeGreaterThanOrEqual(was - 1e-9);
        most = Math.max(most, v - was);
        was = v;
      }
      expect(was).toBeCloseTo(strokeAt(0, secs).of, 1);
      expect(most).toBeLessThan(0.09);
    }
  });
  it('a switch is over when the time is, a button is out again', () => {
    expect(knifeAt(0.2, 3)).toBe(0);
    expect(knifeAt(3, 3)).toBeCloseTo(1, 5);
    for (const secs of [0.6, 2, 9]) expect([heldAt(0, secs), heldAt(secs * 0.75, secs) > 0.95, heldAt(secs + 0.05, secs)]).toEqual([0, true, 0]);
  });
});
