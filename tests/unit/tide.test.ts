import { describe, expect, it } from 'vitest';
import { emptyPlayerInput, floatPos, getMap, letGo, Match, openable, settle, selectScenario, Stance, standOf, swims, tideAt, turnOf, type MachineState, type PlayerState, type TideDef } from '@frontline/game-core';

const MAP = getMap('sunfall'), I = MAP.machines!.findIndex((d) => d.kind === 'tide'), D = MAP.machines![I] as TideDef, DT = 1 / 60;
const st = (over: Partial<MachineState> = {}): MachineState => ({ a: 0, b: 0, t: 0, h: -1, ...over });
const HIGH = 0, LOW = D.secs.high + D.secs.fall, ALL = turnOf(D);

/** One player alone on the map, at a moment of the tide. */
function bather(at: { x: number; y: number; z: number }, from: number): { m: Match; p: PlayerState; go: (secs: number, inp?: object, each?: () => void) => void } {
  const m = new Match(MAP, { mapId: 'sunfall', mode: 'tdm', botDifficulty: 'regular', seed: 5, scenario: selectScenario('sunfall', 'tdm', 1) }), p = m.addPlayer({ id: 'me', name: 'Me', isBot: false, primary: 'kv7' });
  m.open();
  m.step(DT);
  m.machines!.state[I]!.t = m.time - from;
  Object.assign(p.move.pos, at);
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

describe('the tide', () => {
  it('goes round in five minutes without a jump, and stands high and low for a minute each', () => {
    expect(ALL).toBe(300);
    let last = tideAt(D, st(), 0).level;
    for (let t = 0; t <= ALL * 2; t += 0.1) {
      const { level, left } = tideAt(D, st(), t);
      expect(Math.abs(level - last)).toBeLessThan(0.003);
      expect(level).toBeGreaterThanOrEqual(D.low - 1e-9);
      expect(level).toBeLessThanOrEqual(D.high + 1e-9);
      expect(left).toBeGreaterThanOrEqual(0);
      last = level;
    }
    expect([tideAt(D, st(), 30).phase, tideAt(D, st(), LOW + 30).phase]).toEqual(['high', 'low']);
    expect(standOf(D, st(), 30)).toBe(0);
    expect(standOf(D, st(), LOW + 30)).toBe(1);
    expect(standOf(D, st(), 100)).toBe(-1);
  });

  it('is held by the sluice: the stand lasts longer, the level never jumps, and the clock goes on from there', () => {
    for (const [from, half] of [[30, 0], [LOW + 30, 1]] as const) {
      const s = st({ a: 1, h: half });
      let last = tideAt(D, s, from).level;
      const stood = half ? D.low : D.high, len = half ? D.secs.low : D.secs.high, begin = half ? LOW : HIGH;
      for (let t = from; t < from + ALL; t += 0.1) {
        const { level } = tideAt(D, s, t);
        expect(Math.abs(level - last), `at ${t}`).toBeLessThan(0.003);
        if (t < begin + len + D.hold - 0.1) expect(level).toBeCloseTo(stood, 5);
        last = level;
      }
    }
  });

  it('lifts what floats and lays it down again, never faster than the water', () => {
    for (const f of D.floats) {
      const p = { x: 0, y: 0, z: 0 };
      let last = NaN;
      for (let t = 0; t < ALL; t += 0.1) {
        floatPos(D, f, st(), t, p);
        if (last === last) expect(Math.abs(p.y - last), f.name).toBeLessThan(0.02);
        last = p.y;
      }
      floatPos(D, f, st(), LOW + 30, p);
      expect(p.y).toBeLessThan(D.high - 0.5);
    }
  });

  it('belongs to its own match', () => {
    const a = bather({ x: 0, y: 2.1, z: 28 }, 30), b = bather({ x: 0, y: 2.1, z: 28 }, LOW + 30);
    a.go(0.1);
    b.go(0.1);
    expect(a.m.world.terrain!.seaY).toBeCloseTo(D.high, 2);
    expect(b.m.world.terrain!.seaY).toBeCloseTo(D.low, 2);
  });
});

/** The middle of the lagoon where the sand lies lowest. */
const deepest = (() => {
  let best = { x: 0, y: 9, z: 0 };
  for (let x = -20; x <= 20; x += 0.5) for (let z = -18; z <= 26; z += 0.5) {
    const y = MAP.ground!.heightAt(x, z);
    if (y < best.y && !MAP.boxes.some((b) => x > b.min.x - 0.6 && x < b.max.x + 0.6 && z > b.min.z - 0.6 && z < b.max.z + 0.6 && b.min.y < 2.2 && b.max.y > y)) best = { x, y, z };
  }
  return best;
})();

describe('in the water', () => {
  it('one swims slowly and has no weapon, at low water one walks there and shoots', () => {
    const wet = bather(deepest, 20), dry = bather(deepest, LOW + 5);
    const ways: number[] = [];
    for (const [who, inWater] of [[wet, true], [dry, false]] as const) {
      who.go(0.5);
      expect(swims(MAP, who.m.world, who.p.move)).toBe(inWater);
      const mag = who.p.weapons[who.p.current]!.mag;
      who.go(0.6, { fire: true });
      expect(who.p.weapons[who.p.current]!.mag < mag).toBe(!inWater);
      let far = 0;
      for (const yaw of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) {
        Object.assign(who.p.move.pos, deepest);
        Object.assign(who.p.move.vel, { x: 0, y: 0, z: 0 });
        who.go(1.2, { fwd: 1, yaw });
        far = Math.max(far, Math.hypot(who.p.move.pos.x - deepest.x, who.p.move.pos.z - deepest.z));
      }
      ways.push(far);
      expect(who.p.alive).toBe(true);
    }
    // (the deepest place keeps a foot of water at low tide: one wades there, but faster than one swims)
    expect(ways[0]).toBeLessThan(2.4 * 1.2 + 0.1);
    expect(ways[1]).toBeGreaterThan(ways[0]! * 1.05);
  });

  it('nobody lies down or crouches with the head under it', () => {
    const w = bather(deepest, 20);
    w.go(0.5);
    w.go(0.5, { prone: true });
    expect(w.p.move.stance).toBe(Stance.Stand);
    w.go(0.5, { crouch: true });
    expect(w.p.move.stance).toBe(Stance.Stand);
    // on the dry sand both
    const d = bather(deepest, LOW + 5);
    d.go(0.5);
    if (d.m.world.terrain!.seaY - d.p.move.pos.y < 0.3) {
      d.go(0.8, { prone: true });
      expect(d.p.move.stance).toBe(Stance.Prone);
    }
  });

  it('whoever lies on the sand when it comes is up before it is over them', () => {
    // a place that is dry at low water and half a metre deep at high
    let at = deepest;
    for (let x = -30; x <= -20; x += 0.5) if (Math.abs(MAP.ground!.heightAt(x, 0) - (D.high - 0.6)) < 0.1) at = { x, y: MAP.ground!.heightAt(x, 0), z: 0 };
    const w = bather(at, LOW + D.secs.low - 5);
    let worst = 9;
    w.go(D.secs.rise + 8, { prone: true }, () => (worst = Math.min(worst, w.p.move.pos.y + w.p.move.eye - w.m.world.terrain!.seaY)));
    expect(worst).toBeGreaterThan(0.05);
    expect(w.p.move.stance).toBe(Stance.Stand);
  });

  it('the sluice is worked once in a tide', () => {
    const c = D.controls[0]!, node = { x: c.at.x, y: c.at.y - 1, z: c.at.z + 1.1 }, w = bather(node, 5), s = w.m.machines!.state[I]!;
    w.go(0.3, { yaw: Math.PI });
    w.go(c.secs + 0.6, { yaw: Math.PI, take: true });
    expect(s.a).toBe(1);
    expect(s.b).toBe(1);
    w.go(0.3, { yaw: Math.PI });
    w.go(c.secs + 1, { yaw: Math.PI, take: true });
    expect(s.b).toBe(1);
  });

  it('the gates let standing water go early, held or not, without a jump', () => {
    for (const k of [0, 2]) for (const held of [false, true]) {
      const s = { a: 0, b: 0, t: 0, h: -1 }, from = k ? D.secs.high + D.secs.fall : 0, at = from + 20;
      expect(openable(D, s, from + 5)).toBe(false);
      if (held) Object.assign(s, { a: 1, h: standOf(D, s, at) });
      const was = tideAt(D, s, at);
      expect(openable(D, s, at)).toBe(true);
      letGo(D, s, at);
      const now = tideAt(D, s, at);
      expect(now.level).toBeCloseTo(was.level, 6);
      expect(now.phase).toBe(k ? 'rising' : 'falling');
      expect(now.left).toBeCloseTo(k ? D.secs.rise : D.secs.fall, 6);
      expect(openable(D, s, at + 1)).toBe(false);
      let y = now.level;
      for (let t = at; t < at + 400; t += 0.1) {
        settle(D, s, t);
        const l = tideAt(D, s, t).level;
        expect(Math.abs(l - y)).toBeLessThan(0.01);
        y = l;
      }
    }
  });
});
