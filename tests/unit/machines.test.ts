import { describe, expect, it } from 'vitest';
import {
  buildCollision, createMoveState, emptyInput, getMap, Machines, Match, MapBuilder, MoveEvent, selectScenario, stepMovement, stepProjectile, trainAt, wayTime,
  type CollisionWorld, type MachineDef, type MapDef, type MoveInput, type MoveState, type PlayerState, type Projectile, type ShuttleDef, type TrainDef,
} from '@frontline/game-core';

const DT = 1 / 60;

/** A yard with one track along x, a wall at each end, a lift and a load that is carried from place to place. */
function yard(): { world: CollisionWorld; mc: Machines; train: TrainDef; lift: ShuttleDef; load: ShuttleDef } {
  const m = new MapBuilder();
  m.box(-80, -0.5, -40, 80, 0, 40, 'gravel');
  for (const s of [-1, 1]) m.box(s * 40 - 0.25, 0, -40, s * 40 + 0.25, 12, 40, 'gravel', 'metal', 2);
  const part = (f: (b: MapBuilder) => void) => {
    const b = new MapBuilder();
    f(b);
    return { boxes: b.boxes };
  };
  const loco = part((b) => void b.box(-6, 0, -1.4, 6, 3.6, 1.4, 'steel_dark')), flat = part((b) => {
    b.box(-6, 0, -1.3, 6, 1.1, 1.3, 'steel_dark');
    b.box(-6, 1.1, -1.3, -5.8, 2.6, 1.3, 'steel_dark');
  });
  const train: TrainDef = {
    kind: 'train', id: 'train', name: 'Train', controls: [], cars: [{ part: loco, len: 13 }, { part: flat, len: 13 }, { part: flat, len: 13 }],
    tracks: [{ name: 'Main', y: 0, z: 0 }, { name: 'Loading', y: 0, z: 10 }], far: 70, yard: 40, speed: 5.5, first: 10, every: 60, warn: 8,
  };
  const lift: ShuttleDef = { kind: 'shuttle', what: 'lift', id: 'lift', name: 'Lift', part: part((b) => void b.box(18, -0.2, 18, 22, 0.02, 22, 'grate')), stops: [{ name: 'Down', at: { x: 0, y: 0, z: 0 } }, { name: 'Up', at: { x: 0, y: 4, z: 0 } }], speed: 1, controls: [{ at: { x: 20, y: 1.1, z: 17.4 }, secs: 1 }] };
  const load: ShuttleDef = { kind: 'shuttle', what: 'crane', id: 'load', name: 'Load', part: part((b) => void b.box(-3, 0, -21.2, 3, 2.6, -18.8, 'steel_dark')), stops: [0, 6].map((z) => ({ name: String(z), at: { x: 0, y: 0, z } })), speed: 1, up: { by: 4, speed: 1 }, cycle: 100, controls: [] };
  const defs: MachineDef[] = [train, lift, load], world = buildCollision({ boxes: m.boxes, volumes: [] } as unknown as MapDef);
  return { world, mc: new Machines(defs, world), train, lift, load };
}
const man = (x: number, y: number, z: number): MoveState => Object.assign(createMoveState({ x, y, z }), { onGround: true });
/** From `from` on, step by step, as a match does it. */
function run(w: ReturnType<typeof yard>, s: MoveState, from: number, secs: number, inp: (t: number) => Partial<MoveInput> = () => ({}), each?: (t: number, ev: number) => void): number {
  let all = 0;
  for (let i = 1; i <= Math.round(secs * 60); i++) {
    const t = from + i * DT;
    w.mc.place(t);
    const ev = stepMovement(s, { ...emptyInput(), ...inp(t) }, DT, w.world);
    all |= ev;
    each?.(t, ev);
  }
  return all;
}
/** Where the middle of the first flat wagon is. */
const wagon = (w: ReturnType<typeof yard>, k = 1) => w.mc.movers[k]!.at.x;

describe('trains', () => {
  it('take nobody out of the map with them, however late one climbs on', () => {
    let climbs = 0;
    for (let k = 0; k < 40; k++) {
      const w = yard(), s = man(37 + (k % 5) * 0.5, 0, 2.1), t = 24 + k * 0.1;
      w.mc.place(t);
      run(w, s, t, 6, (now) => ({ yaw: Math.PI, fwd: now < t + 2 ? 1 : 0, jump: now < t + 2 }), () => {
        climbs += +(s.mantle?.on !== undefined && s.mantle.on >= 0);
        expect(Math.abs(s.pos.x), `from ${t.toFixed(1)}`).toBeLessThan(39.75 - 0.3);
      });
    }
    expect(climbs).toBeGreaterThan(50);
  });

  it('come when the table says, from either side in turn, and leave', () => {
    const { mc, train } = yard();
    expect(trainAt(train, 0)).toMatchObject({ n: 0, at: 10, dir: 1 });
    expect(trainAt(train, 40)).toMatchObject({ n: 1, at: 70, dir: -1 });
    expect(mc.coming(0, 1)).toBeNull();
    expect(mc.coming(0, 3)!.left).toBeCloseTo(7);
    mc.place(10);
    expect(mc.movers[0]!.hi.x).toBeCloseTo(-40.5, 5);
    mc.place(70);
    expect(mc.movers[0]!.lo.x).toBeCloseTo(40.5, 5);
    // the loading gauge turns round with it
    expect(mc.movers[1]!.boxes[1]!.min.x).toBeGreaterThan(mc.movers[1]!.at.x);
  });

  it('take whoever stands on them along, and whoever walks on them walks on them', () => {
    const w = yard(), t0 = 16;
    w.mc.place(t0);
    const s = man(wagon(w), 1.1, 0.4);
    run(w, s, t0, 0.6);
    const rel = s.pos.x - wagon(w);
    run(w, s, t0 + 0.6, 2.6, undefined, () => expect(s.onGround).toBe(true));
    expect(s.pos.x - wagon(w)).toBeCloseTo(rel, 2);
    expect(s.on).toBe(1);
    expect(Math.hypot(s.vel.x, s.vel.z)).toBeLessThan(0.05);
    // half a second across the deck is as far as on the ground
    const g = man(0, 0, 20), from = s.pos.z;
    run(w, s, t0 + 3.2, 0.12, () => ({ fwd: 1, yaw: Math.PI }));
    run(w, g, t0 + 3.2, 0.12, () => ({ fwd: 1, yaw: Math.PI }));
    expect(from - s.pos.z).toBeCloseTo(20 - g.pos.z, 1);
  });

  it('a jump on a wagon comes down where it went up', () => {
    const w = yard(), t0 = 16;
    w.mc.place(t0);
    const s = man(wagon(w), 1.1, 0);
    run(w, s, t0, 0.5);
    const rel = s.pos.x - wagon(w);
    let air = 0;
    run(w, s, t0 + 0.5, 1.4, (t) => ({ jump: t < t0 + 0.55 }), () => (air += +!s.onGround));
    expect(air).toBeGreaterThan(20);
    expect(s.on).toBe(1);
    expect(Math.abs(s.pos.x - wagon(w) - rel)).toBeLessThan(0.12);
  });

  it('one gets up onto a wagon that passes, and off it again with its speed', () => {
    const w = yard(), t0 = 16.2;
    w.mc.place(t0);
    const s = man(wagon(w) + 2, 0, -1.8);
    let up = 0, t = t0;
    while (t < t0 + 1.4 && !(up && !s.mantle)) (run(w, s, t, DT, () => ({ fwd: 1, jump: true })), (t += DT), (up += +!!s.mantle));
    expect(up).toBeGreaterThan(10);
    run(w, s, t, 0.1);
    expect(s.on).toBe(1);
    expect(s.pos.y).toBeCloseTo(1.1, 1);
    run(w, s, t + 0.1, 1.2, () => ({ fwd: 1 }));
    expect(s.on).toBe(-1);
    expect(s.pos.y).toBeLessThan(0.05);
  });

  it('set down whoever has not got off beside the track at the end of the yard', () => {
    const w = yard(), t0 = 20;
    w.mc.place(t0);
    const s = man(wagon(w), 1.1, 0.2);
    const ev = run(w, s, t0, 12);
    expect(ev & MoveEvent.Vault).toBeTruthy();
    expect(ev & MoveEvent.Struck).toBe(0);
    expect(s.on).toBe(-1);
    expect(s.pos.x).toBeLessThan(39.8);
    expect(Math.abs(s.pos.z)).toBeGreaterThan(1.6);
    expect(s.pos.y).toBeCloseTo(0, 1);
  });

  it('throw aside whoever stands at the edge of the track, and run over whoever stands in the middle', () => {
    for (const [z, struck] of [[1.2, 1], [-1.3, 1], [0.1, 2]] as const) {
      const w = yard(), s = man(0, 0, z);
      let hit = 0, at = 0;
      run(w, s, 14, 6, undefined, (t, ev) => {
        if (ev & MoveEvent.Struck) (hit ||= s.struck), (at ||= t);
      });
      expect(hit).toBe(struck);
      expect(at).toBeCloseTo(10 + 40 / 5.5, 0);
      if (struck === 1) expect(Math.sign(s.pos.z)).toBe(Math.sign(z));
      expect(Math.abs(s.pos.z)).toBeGreaterThan(1.7);
    }
  });

  it('are a wall to whoever walks against their side, and to bullets', () => {
    const w = yard(), s = man(0, 0, 4);
    run(w, s, 18, 1.5, () => ({ fwd: 1, yaw: Math.PI }));
    expect(s.struck).toBe(0);
    expect(s.pos.z).toBeGreaterThan(1.4 + 0.33);
    const o = { x: w.mc.movers[0]!.at.x, y: 1.5, z: 6 };
    expect(w.world.raycast(o, { x: 0, y: 0, z: -1 }, 20)!.point.z).toBeCloseTo(1.4);
    expect(w.world.still(() => w.world.raycast(o, { x: 0, y: 0, z: -1 }, 20))).toBeNull();
  });

  it('keep their track once they are announced', () => {
    const { mc } = yard(), m = { time: 1, events: [] as unknown[], players: new Map<string, PlayerState>() } as unknown as Match;
    mc.place(1);
    expect(mc.use(0, 'a', m)).toBe(true);
    // (the points move at once, the one that comes takes them)
    mc.tick(m);
    expect(mc.state[0]).toMatchObject({ a: 1, b: 1 });
    mc.place(4);
    expect(mc.use(0, 'a', m)).toBe(false);
    expect(mc.danger({ x: 0, y: 0, z: 10 })).toBe(true);
    expect(mc.danger({ x: 0, y: 0, z: 0 })).toBe(false);
    expect(mc.danger({ x: 0, y: 0, z: 10 }, 5)).toBe(false);
    mc.place(9.5);
    expect(mc.danger({ x: -10, y: 0, z: 10 }, 7)).toBe(true);
    // what is behind it is behind it
    mc.place(10 + 90 / 5.5);
    expect(mc.danger({ x: -20, y: 0, z: 10 })).toBe(false);
  });

  it('carry a grenade that has come to rest on them', () => {
    const w = yard(), t0 = 16;
    w.mc.place(t0);
    const p: Projectile = { pid: 1, kind: 'frag', by: 'a', pos: { x: wagon(w) + 1, y: 2.2, z: 0 }, vel: { x: 5.5, y: 0, z: 0 }, fuse: 9, rest: false };
    for (let i = 1; i <= 240; i++) {
      w.mc.place(t0 + i * DT);
      stepProjectile(w.world, p, DT);
    }
    expect(p.rest).toBe(true);
    expect(p.on).toBe(1);
    expect(Math.abs(p.pos.x - wagon(w))).toBeLessThan(5);
  });
});

describe('lifts and loads', () => {
  it('a lift takes one up and down, feet on the floor all the way', () => {
    const w = yard(), s = man(20, 0.02, 20);
    Object.assign(w.mc.state[1]!, { a: 0, b: 1, t: 1 });
    run(w, s, 1, 5, undefined, () => expect(s.onGround).toBe(true));
    expect(s.pos.y).toBeCloseTo(4.02, 2);
    Object.assign(w.mc.state[1]!, { a: 1, b: 0, t: 6 });
    let off = 0;
    run(w, s, 6, 5, undefined, () => (off = Math.max(off, Math.abs(s.pos.y - w.mc.movers[3]!.hi.y))));
    expect(off).toBeLessThan(0.03);
    expect(s.pos.y).toBeCloseTo(0.02, 2);
  });

  it('a load goes up, over and down, and waits above whoever is under it', () => {
    const w = yard(), d = w.load, m = { time: 0, events: [] as unknown[], players: new Map<string, PlayerState>() } as unknown as Match;
    const p = { id: 'p', alive: true, move: man(0, 0, -14) } as unknown as PlayerState;
    m.players.set('p', p);
    const step = () => {
      m.time += DT;
      w.mc.place(m.time);
      w.mc.tick(m);
    };
    w.mc.use(2, 'p', m);
    const way = wayTime(d, 0, 1);
    expect(way).toBeCloseTo(14);
    let low = Infinity;
    while (m.time < 25) {
      step();
      if (Math.abs(w.mc.movers[4]!.at.z - 6) < 0.5) low = Math.min(low, w.mc.movers[4]!.lo.y);
    }
    expect(low).toBeGreaterThan(1.8);
    expect(w.mc.state[2]!.h).toBeGreaterThan(0);
    p.move.pos.x = 9;
    while (m.time < 35) step();
    expect(w.mc.movers[4]!.at).toMatchObject({ x: 0, y: 0, z: 6 });
    expect(w.mc.state[2]).toMatchObject({ a: 1, b: 1, h: -1 });
    // and by itself back again after a while
    while (m.time < 160) step();
    expect(w.mc.state[2]).toMatchObject({ a: 0, b: 0 });
  });

  it('two clients that know the state and the time see the same', () => {
    const a = yard(), b = yard();
    Object.assign(a.mc.state[2]!, { a: 0, b: 1, t: 33.21 });
    Object.assign(a.mc.state[0]!, { a: 1, b: 1 });
    b.mc.read(JSON.parse(JSON.stringify(a.mc.wire())) as number[][]);
    for (const t of [34, 37.77, 41, 90]) {
      a.mc.place(t);
      b.mc.place(t);
      a.mc.movers.forEach((m, i) => expect(b.mc.movers[i]!.at).toEqual(m.at));
    }
  });
});

describe('bots and what moves', () => {
  it('somebody with nobody to fight goes to a lever or a desk and moves it', () => {
    let used = 0;
    for (const seed of [1, 2, 3]) {
      const m = new Match(getMap('dead_freight'), { mapId: 'dead_freight', mode: 'tdm', botDifficulty: 'regular', seed, scenario: selectScenario('dead_freight', 'tdm') });
      m.addPlayer({ id: 'a', name: 'A', isBot: true, primary: 'kv7' });
      m.open();
      while (m.time < 150) {
        m.step(1 / 60);
        for (const e of m.drainEvents()) if (e.t === 'machine' && e.by === 'a') used++;
      }
    }
    expect(used).toBeGreaterThanOrEqual(3);
  });

  it('nobody is run over in a whole match among themselves', () => {
    const m = new Match(getMap('dead_freight'), { mapId: 'dead_freight', mode: 'tdm', botDifficulty: 'regular', seed: 4, scenario: selectScenario('dead_freight', 'tdm') });
    for (let i = 0; i < 10; i++) m.addPlayer({ id: `b${i}`, name: `B${i}`, isBot: true, primary: 'kv7' });
    m.open();
    let kills = 0, under = 0;
    while (!m.ended && m.time < 400) {
      m.step(1 / 60);
      for (const e of m.drainEvents()) if (e.t === 'kill') kills++, e.w === 'train' && under++;
    }
    expect(kills).toBeGreaterThan(30);
    expect(under).toBe(0);
  });
});
