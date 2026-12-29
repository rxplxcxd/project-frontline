import { describe, expect, it } from 'vitest';
import { emptyPlayerInput, FLARE_AT, flareAt, flareLight, getMap, Match, OPERATIONS, selectScenario, type BridgeDef, type FlareDef, type MachineState, type ModeId, type PlayerInput, type PlayerState, type Vec3 } from '@frontline/game-core';

const DT = 1 / 60;
const map = getMap('deepwater');
const night = OPERATIONS.find((o) => o.map === 'deepwater' && o.variant === 'clear_night')!;

function start(mode: ModeId, bots = 0, op = night): Match {
  const sc = selectScenario('deepwater', mode, 7);
  const m = new Match(map, { mode, scenario: { ...sc, operation: op }, seed: 11, botDifficulty: 'regular', fillTo: 0, friendlyFire: false } as never);
  for (let i = 0; i < bots; i++) m.addPlayer({ id: `b${i}`, name: `B${i}`, isBot: true });
  return m;
}
const no = (id: string) => map.machines!.findIndex((d) => d.id === id);
function person(m: Match, id: string, at: Vec3, yaw = 0): PlayerState {
  const p = m.players.get(id) ?? m.addPlayer({ id, name: id, isBot: false });
  if (!p.alive) m.respawn(p);
  Object.assign(p.move.pos, at);
  Object.assign(p.move.vel, { x: 0, y: 0, z: 0 });
  p.move.onGround = true;
  p.yaw = yaw;
  return p;
}
let seq = 1;
const hold = (p: PlayerState, inp: Partial<PlayerInput> = {}) => void (p.input = { ...emptyPlayerInput(), seq: seq++, slot: p.current, yaw: p.yaw, ...inp });
function run(m: Match, secs: number, each: (t: number) => void = () => {}): void {
  for (let i = 0; i < Math.round(secs / DT); i++) {
    each(m.time);
    m.step(DT);
  }
}
/** Stands before a control and holds it. */
function use(m: Match, id: string, c = 0, who = 'me'): PlayerState {
  const at = map.machines![no(id)]!.controls[c]!.at, nav = m.nav, n = nav.nearest({ x: at.x, y: at.y - 1, z: at.z }, 2.5), p = nav.pos(n);
  return person(m, who, { ...p }, Math.atan2(at.x - p.x, at.z - p.z));
}

describe('the flare', () => {
  const d = map.machines![no('flare')] as FlareDef, calm: MachineState = { a: 0, b: 0, t: 0, h: -1 };
  it('comes every hundred seconds, ten more or less, and says so before', () => {
    const at: number[] = [];
    for (let t = 0, was: number | null = null; t < 900; t += 0.25) {
      const now = flareAt(d, calm, t);
      if (now !== null && was === null) at.push(t);
      if (now !== null && was === null) expect(now).toBeCloseTo(-FLARE_AT.warn, 0);
      was = now;
    }
    expect(at.length).toBeGreaterThanOrEqual(8);
    for (let i = 1; i < at.length; i++) expect(Math.abs(at[i]! - at[i - 1]! - 100)).toBeLessThan(20.5);
  });
  it('one sent up by hand puts off the next two', () => {
    const s: MachineState = { a: 1, b: 0, t: 400, h: -1 };
    expect(flareAt(d, s, 410)).toBeCloseTo(10);
    for (let t = 443; t < 590; t++) expect(flareAt(d, s, t)).toBeNull();
    let again = false;
    for (let t = 590; t < 760; t++) again ||= flareAt(d, s, t) !== null;
    expect(again).toBe(true);
  });
  it('lights the deck, not the room under it, and only while it burns', () => {
    const m = start('tdm'), mc = m.machines!, roof = { x: -41, y: 4.8, z: -2 }, st = mc.state[no('power')]!;
    st.a = 1;
    m.dark.forget();
    let t = 1;
    while ((flareAt(d, calm, t) ?? 0) < 12) t += 0.5;
    mc.place(t);
    const bright = m.dark.at(roof), under = m.dark.at({ x: -41, y: -4.8, z: 5 });
    mc.place(t + 40);
    expect(flareLight(12).k).toBeGreaterThan(0.8);
    expect(bright).toBeGreaterThan(0.8);
    expect(under).toBeLessThan(0.5);
    expect(m.dark.at(roof)).toBeLessThan(0.2);
  });
  it('is not there by day', () => {
    const m = start('tdm', 0, OPERATIONS.find((o) => o.map === 'deepwater' && o.variant === 'fog_dawn')!);
    for (let t = 0; t < 400; t += 5) {
      m.machines!.place(t);
      expect(m.machines!.flare()).toBeNull();
    }
  });
});

describe('the generator', () => {
  it('takes the light of the whole map with it, and comes back by itself', () => {
    const m = start('tdm'), i = no('power'), lamp = { x: 28.4, y: -4.8, z: 0 }, p = use(m, 'power');
    const lit = m.dark.at(lamp);
    run(m, 3.3, () => hold(p, { take: true }));
    expect(m.machines!.state[i]!.a).toBe(1);
    expect(m.machines!.lamps).toBe(false);
    expect(m.dark.at(lamp)).toBeLessThan(lit * 0.5);
    run(m, 76, () => hold(p));
    expect(m.machines!.lamps).toBe(true);
    expect(m.dark.at(lamp)).toBeCloseTo(lit);
  });
  it('takes twice as long to start as to stop', () => {
    const m = start('tdm'), i = no('power'), p = use(m, 'power');
    run(m, 3.3, () => hold(p, { take: true }));
    run(m, 2.5, () => hold(p));
    run(m, 5, () => hold(p, { take: true }));
    expect(m.machines!.state[i]!.a).toBe(1);
    run(m, 1.5, () => hold(p, { take: true }));
    expect(m.machines!.state[i]!.a).toBe(0);
  });
});

describe('the bridge', () => {
  const i = no('bridge'), d = map.machines![i] as BridgeDef;
  const across = (m: Match) => {
    const nav = m.nav, w = nav.findPath(nav.nearest({ x: -18, y: 0, z: 0 }), nav.nearest({ x: 18, y: 0, z: 0 }));
    return w?.map((n) => nav.pos(n)) ?? null;
  };
  it('goes with one at both keys, one after the other, or faster with two', () => {
    for (const two of [false, true]) {
      const m = start('tdm'), a = use(m, 'bridge', 0, 'a'), b = two ? use(m, 'bridge', 1, 'b') : null;
      let at = -1;
      run(m, 10, (t) => {
        hold(a, { take: true });
        if (b) hold(b, { take: true });
        if (at < 0 && m.machines!.state[i]!.a) at = t;
      });
      expect(at, two ? 'two' : 'one').toBeGreaterThan(two ? 4 : 8.8);
      expect(at).toBeLessThan(two ? 5.2 : 9.4);
    }
  });
  it('carries people until it goes, and nobody after; every way round it is known at once', () => {
    const m = start('tdm'), p = person(m, 'me', { x: 3, y: 0, z: -0.6 }), q = person(m, 'you', { x: -30, y: 0, z: 9 });
    run(m, 1, () => (hold(p), hold(q)));
    expect(p.move.pos.y).toBeCloseTo(0, 1);
    expect(p.move.onGround).toBe(true);
    const before = across(m)!;
    expect(before.some((n) => Math.abs(n.x) < 6 && Math.abs(n.y) < 1)).toBe(true);
    m.machines!.use(i, 'you', m);
    run(m, d.warn - 1, () => (hold(p), hold(q)));
    expect(p.alive).toBe(true);
    expect(p.move.pos.y).toBeLessThan(-0.2);
    run(m, 4, () => (hold(p), hold(q)));
    expect(p.alive).toBe(false);
    const after = across(m)!;
    expect(after, 'another way').not.toBeNull();
    expect(after.some((n) => Math.abs(n.x) < 13 && Math.abs(n.y) < 1.5)).toBe(false);
  });
  it('stays where it is as long as it is fought for', () => {
    for (const mode of ['dom', 'koth'] as const) expect(start(mode).machines!.free(i), mode).toBe(false);
    for (const mode of ['tdm', 'sd', 'ctf'] as const) expect(start(mode).machines!.free(i), mode).toBe(true);
  });
  it('leaves nothing hanging in the air: what lay on it or fell with it is found again', () => {
    const on = { x: 5, y: 0, z: 0.6 }, firm = (m: Match, p: Vec3) => (m.world.groundHeight(p.x, p.z, p.y + 0.3, 1) ?? -99) > -1;
    const blow = (m: Match) => { m.machines!.use(no('bridge'), 'me', m); run(m, 20); expect(m.gone(on)).toBe(true); };
    // the flag: on the bridge it lies where it fell; afterwards it is home again
    const c = start('ctf'), me = person(c, 'me', on), f = c.flags!.state[1 - me.team]!;
    run(c, 0.2, () => hold(me));
    Object.assign(f, { home: false, carrier: 'me', at: null, until: 0 });
    run(c, 0.2, () => hold(me));
    c.flags!.fell(me);
    expect(Math.hypot(f.at!.x - on.x, f.at!.z - on.z)).toBeLessThan(0.5);
    person(c, 'me', { x: 30, y: 0, z: -4 });
    f.until = 1e6;
    blow(c);
    expect(f.home).toBe(true);
    // whoever goes down with it leaves it at the end
    const e = start('ctf'), you = person(e, 'me', on), g = e.flags!.state[1 - you.team]!;
    run(e, 0.2, () => hold(you));
    Object.assign(g, { home: false, carrier: 'me', at: null, until: 0 });
    e.machines!.use(no('bridge'), 'me', e);
    run(e, 13.5, () => hold(you));
    for (let k = 0; k < 600 && g.carrier; k++) (hold(you), e.step(DT));
    expect(you.alive).toBe(false);
    expect(g.home || firm(e, g.at!), JSON.stringify(g)).toBe(true);
    // the charge: at the end of the bridge
    const s = start('sd'), it = s.rounds!;
    const who = [0, 1].map((t) => person(s, `p${t}`, { x: t ? 30 : -30, y: 0, z: -9 }));
    for (let k = 0; k < 3000 && it.state.phase !== 'live'; k++) (who.forEach((p) => hold(p)), s.step(DT));
    expect(it.state.phase).toBe('live');
    const a = who.find((p) => it.state.carrier === p.id)!;
    person(s, a.id, on);
    run(s, 0.3, () => who.forEach((p) => hold(p)));
    it.fell(a);
    expect(Math.hypot(it.state.at!.x - on.x, it.state.at!.z - on.z)).toBeLessThan(0.5);
    person(s, a.id, { x: -30, y: 0, z: -9 });
    s.machines!.use(no('bridge'), a.id, s);
    run(s, 14, () => who.forEach((p) => hold(p)));
    expect(it.state.at && firm(s, it.state.at), JSON.stringify(it.state)).toBe(true);
    expect(it.state.at!.x).toBeGreaterThan(14);
  });
  it('bots go through the duct under it, ducking', () => {
    const m = start('tdm'), nav = m.nav, L = -4.8, way = nav.findPath(nav.nearest({ x: -17, y: L, z: -6.5 }), nav.nearest({ x: 17, y: L, z: -6.5 }))!;
    expect(way.map((k) => nav.pos(k)).filter((p) => Math.abs(p.x) < 13 && Math.abs(p.y - L) < 0.1).length).toBeGreaterThan(30);
    m.addPlayer({ id: 'b', name: 'b', isBot: true });
    for (let k = 0; k < 90; k++) m.step(DT);
    const p = m.players.get('b')!, brain = m.bots.get('b')! as unknown as { setGoal(m: Match, p: PlayerState, g: Vec3): void; goal: Vec3 | null };
    Object.assign(p.move.pos, { x: -17, y: L, z: -6.5 });
    let through = false;
    for (let k = 0; k < 60 * 25 && !through; k++) {
      if (k % 60 === 0) brain.setGoal(m, p, { x: 17, y: L, z: -6.5 });
      m.step(DT);
      through = p.move.pos.x > 15 && Math.abs(p.move.pos.y - L) < 0.3;
      if (Math.abs(p.move.pos.x) < 13) expect(p.move.height).toBeLessThan(1.45);
    }
    expect(through, JSON.stringify(p.move.pos)).toBe(true);
  });
  it('is back in the next round', () => {
    const m = start('sd', 8);
    run(m, 6);
    m.machines!.use(i, 'b0', m);
    run(m, d.warn + 1);
    expect(m.machines!.movers.filter((v) => v.steady && v.on).length).toBe(0);
    m.machines!.round(m);
    m.step(DT);
    expect(m.machines!.movers.filter((v) => v.steady && v.on).length).toBe(2);
  });
});

describe('mist and steam', () => {
  it('stand between people for as long as they say', () => {
    const m = start('tdm'), a = { x: -31, y: 1.5, z: 4 }, b = { x: -16, y: 1.5, z: 0.5 }, p = use(m, 'mist');
    expect(m.gear.blocks(a, b)).toBe(false);
    run(m, 3.3, () => hold(p, { take: true }));
    run(m, 3, () => hold(p));
    expect(m.gear.blocks(a, b)).toBe(true);
    expect(m.machines!.free(no('mist'))).toBe(false);
    run(m, 20, () => hold(p));
    expect(m.gear.blocks(a, b)).toBe(false);
  });
});

describe('the raft', () => {
  it('takes a passenger across', () => {
    const m = start('tdm'), p = person(m, 'me', { x: -14.2, y: -9.6, z: -6 });
    run(m, 9 + 14.2 + 2, () => hold(p));
    expect(p.alive).toBe(true);
    expect(p.move.pos.x).toBeGreaterThan(13.5);
    expect(p.move.pos.y).toBeCloseTo(-9.6, 1);
  });
});

describe('bots on the platform', () => {
  it('fight, use what is there, and few of them end in the sea', () => {
    const used = new Set<string>();
    // (every mode from beginning to end: whole-matches.test.ts)
    for (const mode of ['tdm', 'dom'] as const) {
      const m = start(mode, 10);
      let kills = 0, sea = 0;
      run(m, 130, () => {
        for (const e of m.events) {
          if (e.t === 'kill') (kills++, (sea += +(!e.k || e.k === e.v)));
          if (e.t === 'machine' && e.by) used.add(e.id);
        }
        m.events.length = 0;
      });
      expect(kills, mode).toBeGreaterThan(8);
      expect(sea / Math.max(1, kills), mode).toBeLessThan(0.12);
    }
    expect(used.size).toBeGreaterThan(2);
  }, 120000);
});
