import { describe, expect, it } from 'vitest';
import { airOfLoop, BLIND, coldStart, emptyPlayerInput, freezeAt, fogAt, gateAt, getMap, HELD_OPEN, ICY, Match, melted, selectScenario, switchTo, THAWED, warmAt, type DrillDef, type FreezeDef, type GateDef, type Loop, type PlayerState, type ThermalDef, type Vec3 } from '@frontline/game-core';

const MAP = getMap('cold_storage'), DEFS = MAP.machines!, DT = 1 / 60;
const at = (kind: string): number => DEFS.findIndex((d) => d.kind === kind);
const H = at('thermal'), F = at('freeze'), HEAT = DEFS[H] as ThermalDef, COLD = DEFS[F] as FreezeDef, GATE = at('gate'), DRILL = at('drill'), POWER = at('power');

/** One player alone in the station, `from` seconds into the match. */
function guest(pos: Vec3, from = 1, yaw = 0): { m: Match; p: PlayerState; go: (secs: number, inp?: object, each?: () => void) => void } {
  const m = new Match(MAP, { mapId: 'cold_storage', mode: 'tdm', botDifficulty: 'regular', seed: 5, scenario: selectScenario('cold_storage', 'tdm', 1) }), p = m.addPlayer({ id: 'me', name: 'Me', team: 0, isBot: false, primary: 'kv7', secondary: 'p9' });
  m.open();
  m.step(DT);
  m.time = from;
  Object.assign(p.move.pos, pos);
  p.yaw = yaw;
  p.protectUntil = 0;
  let seq = 1;
  return {
    m, p, go: (secs, inp = {}, each) => {
      for (let i = 0; i < Math.round(secs / DT); i++) {
        p.input = { ...emptyPlayerInput(), seq: ++seq, slot: p.current, yaw: p.yaw, ...inp };
        m.step(DT);
        each?.();
      }
    },
  };
}

describe('the heating', () => {
  it('carries two loops of three: the one shut off is cold in 40 s, the one opened warm in 25', () => {
    const s = coldStart(HEAT);
    expect([0, 1, 2].map((l) => airOfLoop(HEAT, s, l as Loop, 0))).toEqual([16, 16, -25]);
    switchTo(HEAT, s, 0, 100);
    expect(warmAt(HEAT, s, 0, 100)).toBe(1);
    expect(airOfLoop(HEAT, s, 0, 140)).toBeCloseTo(-25, 5);
    expect(airOfLoop(HEAT, s, 2, 125)).toBeCloseTo(16, 5);
    expect(airOfLoop(HEAT, s, 1, 140)).toBe(16);
  });

  it('changes without a jump, also when it is turned back half way', () => {
    const s = coldStart(HEAT);
    let last = [1, 1, 0], turn = 0;
    for (let t = 0; t < 300; t += 0.1) {
      if (Math.floor(t / 17) > turn) switchTo(HEAT, s, ++turn % 7 === 6 ? 3 + (turn % 3) : turn % 3, t);
      const now = [0, 1, 2].map((l) => warmAt(HEAT, s, l as Loop, t));
      now.forEach((k, l) => expect(Math.abs(k - last[l]!), `loop ${l} at ${t.toFixed(1)}`).toBeLessThan(0.006));
      last = now;
    }
  });

  it('is set at the board, once a minute, and not to the loop that is cold already', () => {
    const { m } = guest({ x: 30, y: 0, z: 3.3 }), mc = m.machines!;
    expect(mc.free(H, 2)).toBe(false);
    expect(mc.use(H, 'me', m, 0)).toBe(true);
    expect(mc.state[H]!.a).toBe(0);
    expect(mc.use(H, 'me', m, 1)).toBe(false);
    m.time += HEAT.rest + 1;
    m.step(DT);
    expect(mc.free(H, 1)).toBe(true);
  });

  it('is worked by a hand on one of three wheels, for two seconds', () => {
    HEAT.controls.forEach((c, k) => {
      const { m, p, go } = guest({ x: c.at.x, y: 0, z: c.at.z - 0.75 });
      go(0.3);
      if (k === 2) return expect(m.machines!.may(p)).toBeNull();
      expect(m.machines!.near(p)).toMatchObject({ i: H, c: k });
      go(c.secs - 0.4, { take: true });
      expect(m.machines!.state[H]!.a).toBe(2);
      go(0.8, { take: true });
      expect(m.machines!.state[H]!.a).toBe(k);
    });
  });

  it('makes ice on the floors of a cold loop, and white panes nobody sees through', () => {
    const { m, p, go } = guest({ x: -20, y: 0, z: -3.6 }), mc = m.machines!;
    go(0.3);
    expect(p.move.slippery).toBe(false);
    // from the main lab through the pane of the corridor's wall
    const a = { x: -16, y: 1.6, z: -3.2 }, b = { x: -12.6, y: 1.6, z: -3.2 };
    expect(m.sight(a, b)).toBe(true);
    mc.use(H, 'x', m, 0);
    go(40);
    expect(mc.warm(0)).toBeLessThan(Math.min(ICY, BLIND));
    expect(p.move.slippery).toBe(true);
    expect(m.sight(a, b)).toBe(false);
    expect(m.los(a, b)).toBe(true);
    expect(p.body.chill).toBeGreaterThan(0.2);
  });

  it('melts the ice in the tunnel, and lets it grow again, but not through anybody who stands there', () => {
    const plug = HEAT.plugs[0]!, { m, p, go } = guest({ x: plug.at.x, y: plug.at.y, z: plug.at.z - 1.6 }), mc = m.machines!;
    go(2, { fwd: 1 });
    expect(p.move.pos.z).toBeLessThan(plug.at.z - 0.6);
    mc.use(H, 'x', m, 1);
    go(24);
    expect(melted(mc.warm(2))).toBe(1);
    expect(mc.warm(2)).toBeGreaterThan(THAWED);
    go(2.5, { fwd: 1 });
    expect(p.move.pos.z).toBeGreaterThan(plug.at.z + 0.6);
    // back into the opening, and the loop is shut off again
    Object.assign(p.move.pos, { x: plug.at.x, y: plug.at.y, z: plug.at.z });
    m.time = mc.state[H]!.h + HEAT.rest + 1;
    mc.use(H, 'x', m, 2);
    go(45);
    expect(p.alive).toBe(true);
    expect(m.world.overlaps(p.move.pos.x - 0.3, p.move.pos.y + 0.1, p.move.pos.z - 0.3, p.move.pos.x + 0.3, p.move.pos.y + 1.7, p.move.pos.z + 0.3)).toBe(false);
  });

  it('stops with the generator: every loop cools, and warms again when it runs', () => {
    const { m, go } = guest({ x: 26, y: 0, z: 9 }), mc = m.machines!;
    mc.use(POWER, 'x', m);
    go(40);
    for (const l of [0, 1, 2]) expect(mc.warm(l as Loop)).toBeCloseTo(0, 6);
    expect(mc.free(H, 0)).toBe(false);
    if (mc.state[POWER]!.a) mc.use(POWER, 'x', m);
    go(30);
    for (const l of [0, 1, 2]) expect(mc.warm(l as Loop)).toBeCloseTo(l === 2 ? 0 : 1, 6);
  });
});

describe('the deep store', () => {
  it('is frozen by timetable: warned for 20 s, shut for 25, aired for 10', () => {
    const seen: string[] = [];
    let last = '';
    for (let t = 0; t < COLD.first + COLD.every; t += 0.25) {
      const f = freezeAt(COLD, t);
      if (f.phase !== last) seen.push(`${f.phase}@${t}`);
      last = f.phase;
    }
    expect(seen).toEqual(['calm@0', 'warn@75', 'shut@95', 'vent@120', 'calm@130']);
    expect(fogAt(COLD, 94)).toBe(0);
    expect(fogAt(COLD, 110)).toBe(1);
  });

  it('shuts its doors, and every one of them opens from inside at any time', () => {
    const gates = DEFS.flatMap((d, i) => (d.kind === 'gate' ? [{ d, i }] : []));
    expect(gates).toHaveLength(6);
    for (const { d, i } of gates) {
      const c = d.controls[0]!, inward = d.axis === 'x' ? { x: 0, z: -Math.sign(d.at.z) * 0.7 } : { x: -Math.sign(d.at.x) * 0.7, z: 0 };
      const from = { x: c.at.x + inward.x, y: d.at.y, z: c.at.z + inward.z }, yaw = Math.atan2(-inward.x, -inward.z);
      const { m, p, go } = guest(from, COLD.first + COLD.warn + 2.2, yaw), mc = m.machines!;
      go(0.1);
      expect(gateAt(COLD, mc.state[i]!, m.time), d.id).toBe(0);
      expect(mc.near(p), d.id).toMatchObject({ i });
      go(c.secs + 0.15, { take: true });
      go(0.6);
      expect(gateAt(COLD, mc.state[i]!, m.time), d.id).toBe(1);
      // out through it
      Object.assign(p.move.pos, d.axis === 'x' ? { x: d.at.x, z: d.at.z + inward.z } : { x: d.at.x + inward.x, z: d.at.z });
      go(1.6, { fwd: 1 });
      expect(mc.inStore(p.move.pos), d.id).toBe(false);
      go(HELD_OPEN);
      expect(gateAt(COLD, mc.state[i]!, m.time), d.id).toBe(0);
    }
  });

  it('does not open from outside, and holds whoever walks against it', () => {
    const d = DEFS[GATE] as GateDef, { m, p, go } = guest({ x: d.at.x, y: 0, z: d.at.z + 1.4 }, COLD.first + COLD.warn + 2.2, Math.PI);
    go(1.5, { fwd: 1, take: true });
    expect(m.machines!.near(p)).toBeNull();
    expect(p.move.pos.z).toBeGreaterThan(d.at.z + 0.3);
  });

  it('hurts six a second after five seconds, and nobody outside', () => {
    const inside = guest({ x: 0, y: 0, z: 5.6 }, COLD.first + COLD.warn), out = guest({ x: 12.6, y: 0, z: 0 }, COLD.first + COLD.warn);
    inside.go(4.8);
    expect(inside.p.hp).toBe(100);
    inside.go(10);
    expect(inside.p.hp).toBeGreaterThan(35);
    expect(inside.p.hp).toBeLessThan(47);
    expect(inside.p.move.slippery).toBe(true);
    out.go(15);
    expect(out.p.hp).toBe(100);
    const fog = inside.m;
    expect(fog.sight({ x: 0, y: 1.6, z: 5 }, { x: 0, y: 1.6, z: 7.5 })).toBe(true);
    expect(fog.sight({ x: 0, y: 1.6, z: 3 }, { x: 0, y: 1.6, z: 7.5 })).toBe(false);
  });

  it('lets everybody go: bots who are in it when the lamps turn amber are out, or get out', () => {
    let died = 0, shut = 0;
    for (const seed of [3, 4, 5]) {
      const m = new Match(MAP, { mapId: 'cold_storage', mode: 'tdm', botDifficulty: 'regular', seed, scenario: selectScenario('cold_storage', 'tdm', seed) });
      for (let i = 0; i < 8; i++) m.addPlayer({ id: `b${i}`, name: `B${i}`, team: 0, isBot: true, difficulty: 'regular', primary: 'kv7', secondary: 'p9' });
      m.open();
      m.step(DT);
      m.time = COLD.first + 6;
      [...m.players.values()].forEach((p, i) => Object.assign(p.move.pos, { x: (i % 4) * 2 - 3, y: 0, z: i < 4 ? 5 : -5 }));
      for (let i = 0; i < 60 * 50; i++) {
        m.step(DT);
        for (const e of m.drainEvents()) if (e.t === 'kill') died++;
        if (Math.abs(m.time - (COLD.first + COLD.warn + 3)) < DT / 2) shut += [...m.players.values()].filter((p) => m.machines!.inStore(p.move.pos)).length;
      }
    }
    expect(died).toBe(0);
    expect(shut).toBeLessThanOrEqual(6);
  });
});

describe('the drill', () => {
  it('opens the way behind the ice once and for all', () => {
    const d = DEFS[DRILL] as DrillDef, { m, p, go } = guest({ x: d.at.x - 1.5, y: d.at.y, z: d.at.z }, 1, Math.PI / 2), mc = m.machines!;
    go(1.2, { fwd: 1 });
    expect(p.move.pos.x).toBeLessThan(d.at.x - 0.6);
    go(d.controls[0]!.secs + 0.2, { take: true });
    expect(mc.state[DRILL]!.a).toBe(1);
    go(3, { fwd: 1 });
    expect(p.move.pos.x).toBeGreaterThan(d.at.x + 0.6);
    expect(mc.free(DRILL)).toBe(false);
  });
});
