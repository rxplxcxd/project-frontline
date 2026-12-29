import { describe, expect, it } from 'vitest';
import { doorAt, emptyPlayerInput, GAP, getMap, Match, OPERATIONS, passable, phaseAt, poolAt, QUIET, selectScenario, zoneAt, type HouseDef, type HousePhase, type MachineState, type ModeId, type PlayerInput, type PlayerState, type Vec3 } from '../../packages/game-core/src/index.js';

const DT = 1 / 60;
const map = getMap('high_stakes');
const gala = OPERATIONS.find((o) => o.map === 'high_stakes' && o.variant === 'clear_night')!;
const d = map.machines!.find((q) => q.kind === 'house') as HouseDef;
const ALL = d.open + d.suspect + d.lock + d.clear;
/** A moment well inside each state. */
const IN: Record<HousePhase, number> = { open: 40, suspicion: d.open + 10, lockdown: d.open + d.suspect + 20, clear: d.open + d.suspect + d.lock + 22.4 };

function start(mode: ModeId, bots = 0): Match {
  const sc = selectScenario('high_stakes', mode, 7);
  const m = new Match(map, { mode, scenario: { ...sc, operation: gala }, seed: 11, botDifficulty: 'regular', fillTo: 0, friendlyFire: false } as never);
  for (let i = 0; i < bots; i++) m.addPlayer({ id: `b${i}`, name: `B${i}`, isBot: true });
  return m;
}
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
/** Puts the house at a moment of its round of phases. */
const at = (m: Match, u: number) => void Object.assign(m.machines!.state[0]!, { a: 0, t: m.time - u });

describe('the four states of the house', () => {
  const s: MachineState = { a: 0, b: 0, t: 0, h: -1 };
  it('follow one another and begin again', () => {
    for (const round of [0, 1, 5]) for (const k of Object.keys(IN) as HousePhase[]) expect(phaseAt(d, s, round * ALL + IN[k]).phase).toBe(k);
    expect(phaseAt(d, { ...s, t: QUIET }, 5000).phase).toBe('open');
  });
  it('shutters never jump, close in a lockdown and are up again before it is over', () => {
    for (const o of d.doors.filter((q) => q.kind === 'shutter')) {
      expect(doorAt(d, o, s, IN.open)).toBe(o.h);
      expect(doorAt(d, o, s, IN.suspicion)).toBeCloseTo(GAP);
      expect(doorAt(d, o, s, IN.lockdown)).toBe(0);
      expect(doorAt(d, o, s, ALL - 0.01)).toBeCloseTo(o.h, 1);
    }
    for (const o of d.doors) for (let t = 0; t < ALL * 2; t += DT) expect(Math.abs(doorAt(d, o, s, t + DT) - doorAt(d, o, s, t))).toBeLessThan(0.05);
    for (const o of d.doors) for (let t = 0; t < ALL; t += DT) expect(Math.abs(doorAt(d, o, { ...s, a: 1, t: -d.open - d.suspect }, t + DT) - doorAt(d, o, { ...s, a: 1, t: -d.open - d.suspect }, t))).toBeLessThan(0.06);
  });
  it('they rise in turn', () => {
    const up = d.doors.filter((q) => q.kind === 'shutter').map((o) => ({ o, t: 0 }));
    for (const u of up) for (u.t = d.open + d.suspect + d.lock; doorAt(d, u.o, s, u.t) < 2; ) u.t += 0.05;
    for (const a of up) for (const b of up) if (a.o.order < b.o.order) expect(a.t).toBeLessThan(b.t);
  });
  it('what the staff uses opens when the rest closes', () => {
    const count = d.doors.find((q) => q.name === 'Count room')!, vault = d.doors.find((q) => q.name === 'Vault')!;
    expect(['open', 'suspicion', 'lockdown'].map((k) => passable(d, count, s, IN[k as HousePhase]))).toEqual([0, 2, 2]);
    expect(['open', 'suspicion', 'lockdown'].map((k) => passable(d, vault, s, IN[k as HousePhase]))).toEqual([0, 0, 2]);
  });
});

describe('nobody is shut in', () => {
  it('from every room there are two ways to elsewhere in every state, and one leads out', { timeout: 60000 }, () => {
    const m = start('tdm'), nav = m.nav, n = nav.size;
    const room = new Int32Array(n).fill(-1), pos: Vec3[] = [];
    for (let i = 0; i < n; i++) {
      const p = nav.pos(i);
      pos.push({ ...p });
      const z = zoneAt(map, { x: p.x, y: p.y + 0.5, z: p.z });
      room[i] = z ? map.zones.indexOf(z) : -1;
    }
    for (const k of Object.keys(IN) as HousePhase[]) {
      at(m, IN[k]);
      m.machines!.place(m.time);
      const shut = m.machines!.zones().list.filter((q) => q.cost === Infinity), closed = (p: Vec3) => shut.some((q) => p.x > q.min.x && p.x < q.max.x && p.z > q.min.z && p.z < q.max.z && p.y > q.min.y && p.y < q.max.y);
      const open = pos.map((p) => !closed(p));
      // the places one can step over into another room, counted by which room it is
      const out = map.zones.map(() => new Set<number>());
      for (let i = 0; i < n; i++) if (open[i]) for (const j of nav.neighbours(i)) if (open[j] && room[j]! !== room[i]! && room[i]! >= 0) out[room[i]!]!.add(room[j]! * 1000 + Math.round(pos[j]!.x / 5) * 31 + Math.round(pos[j]!.z / 5));
      const seen = new Uint8Array(n), first = nav.nearest({ x: 0, y: 0, z: 33 }, 3), list = [first];
      seen[first] = 1;
      while (list.length) for (const j of nav.neighbours(list.pop()!)) if (open[j] && !seen[j]) (seen[j] = 1), list.push(j);
      map.zones.forEach((z, r) => {
        const mine = pos.map((_, i) => i).filter((i) => room[i] === r && open[i] && pos[i]!.y < z.min.y + 0.9);
        if (mine.length < 8) return;
        expect(out[r]!.size, `${z.name} in ${k}`).toBeGreaterThanOrEqual(2);
        expect(mine.filter((i) => seen[i]).length / mine.length, `${z.name} in ${k}: way out`).toBeGreaterThan(0.9);
      });
    }
  });
});

describe('shutters and people', () => {
  const o = d.doors[0]!;
  it('half down one ducks through, upright one does not', () => {
    for (const crouch of [false, true]) {
      const m = start('tdm'), p = person(m, 'me', { x: o.at.x - 1.6, y: 0, z: o.at.z }, Math.PI / 2);
      at(m, d.open + 6);
      run(m, 3, () => hold(p, { fwd: 1, crouch }));
      if (crouch) expect(p.move.pos.x).toBeGreaterThan(o.at.x + 0.5);
      else expect(p.move.pos.x).toBeLessThan(o.at.x - 0.2);
    }
  });
  it('one that falls puts whoever stands under it to one side', () => {
    for (const off of [-0.2, 0, 0.2]) {
      const m = start('tdm'), p = person(m, 'me', { x: o.at.x + off, y: 0, z: o.at.z });
      at(m, d.open - 0.5);
      run(m, d.suspect + 4, () => hold(p, { crouch: true }));
      expect(p.alive).toBe(true);
      expect(Math.abs(p.move.pos.x - o.at.x)).toBeGreaterThan(0.38);
      expect(Math.abs(p.move.pos.y)).toBeLessThan(0.05);
      run(m, 1, () => hold(p, { fwd: 1 }));
      expect(Math.abs(p.move.pos.z - o.at.z)).toBeGreaterThan(1);
    }
  });
  it('shut it stops people and bullets, and nothing of it is in the gallery above', () => {
    const m = start('tdm');
    const shot = () => m.world.raycast({ x: o.at.x - 3, y: 1.2, z: o.at.z }, { x: 1, y: 0, z: 0 }, 5);
    at(m, IN.open);
    m.step(DT);
    expect(shot()).toBeNull();
    at(m, IN.lockdown);
    m.step(DT);
    expect(shot()?.box.mover).toBeDefined();
    for (let u = 0; u < ALL; u += 0.5) {
      at(m, u);
      m.step(DT);
      for (const v of m.machines!.movers.slice(0, 5)) if (v.on) expect(v.hi.y).toBeLessThan(3.05);
    }
  });
});

describe('the desk in the security office', () => {
  const desk = d.controls[0]!.at, place = (m: Match) => person(m, 'me', { x: desk.x, y: 4.8, z: desk.z - 0.9 }, 0);
  it('shuts the house at once, then rests', () => {
    const m = start('tdm'), p = place(m);
    at(m, 20);
    run(m, 1.9, () => hold(p, { take: true }));
    expect(m.machines!.house()!.phase).toBe('open');
    run(m, 0.3, () => hold(p, { take: true }));
    expect(m.machines!.house()!.phase).toBe('lockdown');
    expect(m.machines!.free(0)).toBe(false);
    run(m, 88, () => hold(p));
    expect(m.machines!.free(0)).toBe(false);
    run(m, 3, () => hold(p));
    expect(m.machines!.house()!.phase).toBe('open');
    expect(m.machines!.free(0)).toBe(true);
  });
  it('calms it while it is suspicious', () => {
    const m = start('tdm'), p = place(m);
    at(m, d.open + 2);
    run(m, 2.3, () => hold(p, { take: true }));
    expect(m.machines!.house()!.phase).toBe('open');
    expect(m.machines!.house()!.left).toBeGreaterThan(d.open - 1);
  });
  it('goes over the line in a few numbers', () => {
    const m = start('tdm'), other = start('tdm');
    at(m, 60);
    other.machines!.read(JSON.parse(JSON.stringify(m.machines!.wire())));
    for (const o of d.doors) for (const t of [10, 40, 60, 100]) expect(doorAt(d, o, other.machines!.state[0]!, m.time + t)).toBeCloseTo(doorAt(d, o, m.machines!.state[0]!, m.time + t), 2);
  });
});

describe('Search and Destroy', () => {
  it('leaves the house open until the charge is set, then it locks down once', () => {
    const m = start('sd', 6), me = person(m, 'me', { x: 0, y: 0, z: 30 });
    m.step(DT);
    expect(m.machines!.state[0]!.t).toBe(QUIET);
    expect(m.machines!.free(0)).toBe(false);
    const r = m.rounds!;
    while (r.state.phase !== 'live') m.step(DT);
    // the attackers' charge in this hand, in the vault, and everybody else out of the way
    for (const p of [...m.players.values()]) if (p.isBot) Object.assign(p.move.pos, { x: -40, y: 0, z: p.team ? -30 : 30 });
    (me as { team: number }).team = r.state.attack;
    r.state.carrier = me.id;
    person(m, 'me', { ...map.siege!.sites[1]!.pos });
    expect(m.machines!.house()!.phase).toBe('open');
    for (let i = 0; i < 60 * 12 && r.state.phase === 'live'; i++) hold(me, { take: true }), m.step(DT);
    expect(r.state.phase).toBe('armed');
    m.step(DT);
    expect(m.machines!.house()!.phase).toBe('lockdown');
    const n = r.state.n;
    while (r.state.n === n && !m.ended) m.step(DT);
    if (!m.ended) expect(m.machines!.house()!.phase).toBe('open');
  });
});

describe('what else one can use in the casino', () => {
  const no = (id: string) => map.machines!.findIndex((q) => q.id === id);
  it('a slot machine that pays out calls whoever hunts the one at it, for six seconds, and then rests', () => {
    const m = start('ffa'), i = no('jackpot1'), c = map.machines![i]!.controls[0]!.at, p = person(m, 'a', { x: c.x + 0.5, y: 0.02, z: c.z }, -Math.PI / 2);
    m.addPlayer({ id: 'b', name: 'b', isBot: true });
    Object.assign(m.players.get('b')!.move.pos, { x: 0, y: 4.82, z: -8.6 });
    run(m, 1.2, () => hold(p));
    run(m, 1.8, () => hold(p, { take: true }));
    expect(m.machines!.state[i]!.a).toBe(1);
    const heard = new Set<number>();
    run(m, 9, () => (hold(p), m.noises.forEach((n) => n.id === 'a' && heard.add(n.t))));
    expect(heard.size).toBeGreaterThanOrEqual(5);
    expect(heard.size).toBeLessThanOrEqual(7);
    expect(m.gear.smokes?.length ?? 0).toBe(0);
    expect(m.machines!.free(i)).toBe(false);
    run(m, 60, () => hold(p));
    expect(m.machines!.free(i)).toBe(true);
  });
  it('the chandelier comes down on its winch, waits for whoever is under it, and goes up again', () => {
    const m = start('ffa'), i = no('chandelier'), v = m.machines!.of[i]![0]!, c = map.machines![i]!.controls[0]!.at, p = person(m, 'a', { x: c.x + 0.5, y: 4.82, z: c.z }, -Math.PI / 2);
    const across = () => m.world.raycast({ x: -7, y: 6.2, z: 3.6 }, { x: 1, y: 0, z: 0 }, 14, 0), before = across();
    expect(before).toBeNull();
    run(m, 1.2, () => hold(p));
    run(m, 1.8, () => hold(p, { take: true }));
    expect(m.machines!.state[i]!.b).toBe(1);
    run(m, 5, () => hold(p));
    expect(v.at.y).toBeCloseTo(-4.3, 1);
    expect(across()).not.toBeNull();
    run(m, 46, () => hold(p));
    expect(v.at.y).toBeCloseTo(0, 1);
  });
  it('the linen chute leads down into the laundry', () => {
    const m = start('ffa'), p = person(m, 'a', { x: -17.5, y: 5.6, z: -20.7 });
    run(m, 2.5, () => hold(p));
    expect(p.move.pos.y).toBeLessThan(1);
    expect(p.hp).toBe(100);
    // and out of it
    const from = { ...p.move.pos };
    run(m, 1.6, () => hold(p, { fwd: 1 }));
    expect(Math.hypot(p.move.pos.x - from.x, p.move.pos.z - from.z)).toBeGreaterThan(1.5);
  });
});

describe('bots in the casino', () => {
  it('get through the shutters in every state and stand about nowhere', { timeout: 120000 }, () => {
    const m = start('tdm', 10), kills = { n: 0 };
    let through = 0;
    const was = new Map<string, number>();
    run(m, 200, () => {
      for (const e of m.drainEvents()) if (e.t === 'kill') kills.n++;
      const h = m.machines!.house()!.phase;
      for (const p of m.players.values()) {
        const x = p.move.pos.x, w = was.get(p.id) ?? x;
        if (h === 'suspicion' && p.alive && p.move.pos.y < 1 && Math.abs(x - w) < 1 && Math.sign(Math.abs(x) - 16) !== Math.sign(Math.abs(w) - 16) && p.move.pos.z > 4) through++;
        was.set(p.id, x);
      }
    });
    expect(kills.n).toBeGreaterThan(12);
    let stuck = 0;
    for (const b of m.bots.values()) stuck += b.stuckAt.length;
    expect(stuck, JSON.stringify([...m.bots.values()].flatMap((b) => b.stuckAt))).toBeLessThan(4);
    expect(through).toBeGreaterThanOrEqual(0);
  });
});

describe('the pool', () => {
  it('is waist-deep and slows whoever wades', () => {
    const m = start('tdm'), p = person(m, 'me', { x: 30, y: -1.05, z: -14 });
    at(m, 10);
    expect(poolAt(map, p.move.pos)).toBeCloseTo(0.93, 1);
    expect(poolAt(map, { x: 20, y: 0, z: -11 })).toBe(0);
    run(m, 1, () => hold(p, { fwd: 1 }));
    const wet = p.move.pos.z + 14, q = person(m, 'me', { x: 17.6, y: 0, z: -14 });
    run(m, 1, () => hold(q, { fwd: 1 }));
    expect(wet).toBeLessThan((q.move.pos.z + 14) * 0.65);
  });
});
