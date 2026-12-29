import { describe, expect, it } from 'vitest';
import { DEED, emptyPlayerInput, getMap, Match, selectScenario, STAND, trainAt, type PlayerState, type TrainDef } from '@frontline/game-core';

const DT = 1 / 60;
function yard(): { m: Match; p: PlayerState; foe: PlayerState; d: TrainDef; i: number } {
  const m = new Match(getMap('dead_freight'), { mapId: 'dead_freight', mode: 'tdm', fillTo: 0, botDifficulty: 'regular', seed: 5, scenario: selectScenario('dead_freight', 'tdm') } as never);
  const p = m.addPlayer({ id: 'me', name: 'me', isBot: false, team: 0 } as never), foe = m.addPlayer({ id: 'foe', name: 'foe', isBot: false, team: 1 } as never);
  const i = m.machines!.defs.findIndex((d) => d.kind === 'train');
  return { m, p, foe, d: m.machines!.defs[i] as TrainDef, i };
}
/** Puts somebody before a control, a good way off, looking at it. */
function before(m: Match, p: PlayerState, i: number, c: number, off = 1.1, aside = 0.2): void {
  const q = m.machines!.defs[i]!.controls[c]!, yaw = q.yaw!;
  p.move.pos = { x: q.at.x - Math.sin(yaw) * off + Math.cos(yaw) * aside, y: 3.6, z: q.at.z - Math.cos(yaw) * off - Math.sin(yaw) * aside };
  p.move.vel = { x: 0, y: 0, z: 0 };
  p.yaw = p.input.yaw = yaw;
}
const run = (m: Match, secs: number, each?: () => void): void => {
  for (let k = 0; k < Math.round(secs / DT); k++) (each?.(), m.step(DT));
};
const hold = (p: PlayerState, take: boolean): void => void Object.assign(p.input, { ...emptyPlayerInput(), yaw: p.yaw, slot: p.current, take });

describe('the signal box', () => {
  it('one steps up to the lever, and a train that is asked for comes when it says', () => {
    const { m, p, i, d } = yard();
    run(m, 12); // the match has begun
    before(m, p, i, 1);
    run(m, 0.3, () => hold(p, false));
    const was = trainAt(d, m.time, m.machines!.state[i]!.h).at;
    let called = 0;
    run(m, 2.4, () => {
      hold(p, true);
      if (!called && m.machines!.state[i]!.h > 0) called = m.time;
    });
    const q = d.controls[1]!;
    expect(Math.hypot(p.move.pos.x - q.at.x + Math.sin(q.yaw!) * STAND, p.move.pos.z - q.at.z + Math.cos(q.yaw!) * STAND)).toBeLessThan(0.08);
    expect(called).toBeGreaterThan(0);
    const now = trainAt(d, m.time, m.machines!.state[i]!.h).at;
    expect(now).toBeCloseTo(called + d.call!, 1);
    expect(now).toBeLessThan(was - 5);
    expect(m.machines!.free(i, 1)).toBe(false);
    expect(p.stats.xpBy.world).toBe(0); // paid when it comes, not for the pull
    run(m, d.call! + 2, () => hold(p, false));
    expect(m.machines!.coming(i)!.left).toBeLessThan(0);
    expect(p.stats.xpBy.world).toBe(10);
    expect(m.machines!.senders()).toEqual(['me']);
  });

  it('throwing the points to and fro brings nothing', () => {
    const { m, p, i } = yard();
    run(m, 5);
    before(m, p, i, 0);
    for (let k = 0; k < 2; k++) {
      run(m, 2.2, () => hold(p, true));
      run(m, 0.2, () => hold(p, false));
    }
    expect(m.machines!.state[i]!.b).toBe(0);
    run(m, 40, () => hold(p, false));
    expect(p.stats.xpBy.world).toBe(0);
  });
});

describe('what the world is worth', () => {
  it('the same machine pays three times, then nothing; everything together has a ceiling', () => {
    const { m, p, foe } = yard();
    run(m, 1);
    const got: number[] = [];
    for (let k = 0; k < 6; k++) (m.time += DEED.again + 1), got.push(m.deeds.worked('me', 'a', 'A'));
    expect(got).toEqual([10, 10, 5, 0, 0, 0]);
    // at once again: only takes back what it did
    expect(m.deeds.worked('me', 'b', 'B')).toBe(10);
    expect(m.deeds.worked('me', 'b', 'B')).toBe(0);
    for (let k = 0; k < 200; k++) (m.time += 30), m.deeds.worked('me', `m${k}`, 'M'), m.deeds.small('me', `s${k}`, 'S'), m.deeds.effect('me', foe, 'E');
    expect(p.stats.xpBy.world).toBe(DEED.cap);
    expect(p.stats.score).toBe(0);
    expect(p.stats.xp).toBe(DEED.cap);
  });

  it('nobody is paid for their own side', () => {
    const { m, p } = yard();
    const mate = m.addPlayer({ id: 'mate', name: 'mate', isBot: false, team: 0 } as never);
    expect(m.deeds.effect('me', mate, 'E')).toBe(0);
    expect(m.deeds.effect('me', p, 'E')).toBe(0);
  });
});
