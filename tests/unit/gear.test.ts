import { describe, expect, it } from 'vitest';
import {
  BTN_MASK, decodeInput, emptyPlayerInput, encodeInput, getMap, inputButtons, KITS, launch, MapBuilder, Match, mergeInput, packGear, pickMed, pickThrow, sanitizeInput,
  selectScenario, smokeRadius, stepProjectile, throwArc, THROWS, unpackGear, buildCollision, type GameEvent, type MapDef, type PlayerInput, type PlayerState, type Projectile,
} from '@frontline/game-core';

const DT = 1 / 60;

/** Open concrete yard, 60 × 60 m, with an optional wall across x = 5. */
function yard(wall = false): MapDef {
  const m = new MapBuilder();
  m.box(-30, -0.5, -30, 30, 0, 30, 'concrete', 'concrete');
  if (wall) m.box(4.8, 0, -6, 5.2, 3, 6, 'concrete', 'concrete');
  m.destructible(-3, 0, 8, -2, 1, 9, 'crate', 'wood', 60);
  m.spawn(0, 0, 0, 0, 0);
  m.spawn(20, 0, 0, 0, 1);
  return { id: 'yard' + wall, name: 'yard', subtitle: '', lore: '', boxes: m.boxes, containers: [], props: [], lights: [], spawns: m.spawns, zones: [], volumes: [], capture: [], bounds: { min: { x: -30, y: -1, z: -30 }, max: { x: 30, y: 20, z: 30 } }, killY: -10, waterY: -100, variants: {}, hotspots: [{ x: 0, y: 0, z: 0 }] } as unknown as MapDef;
}

function duel(wall = false): { m: Match; a: PlayerState; b: PlayerState; run: (n: number, inp?: Partial<PlayerInput>, inpB?: Partial<PlayerInput>) => GameEvent[] } {
  const m = new Match(yard(wall), { mapId: 'blackwater', mode: 'tdm', botDifficulty: 'regular', seed: 1, scenario: selectScenario('blackwater', 'tdm', 1) });
  const a = m.addPlayer({ id: 'a', name: 'A', team: 0 });
  const b = m.addPlayer({ id: 'b', name: 'B', team: 1 });
  const run = (n: number, inp: Partial<PlayerInput> = {}, inpB: Partial<PlayerInput> = {}): GameEvent[] => {
    const out: GameEvent[] = [];
    for (let i = 0; i < n; i++) {
      m.setInput('a', { ...emptyPlayerInput(), yaw: a.yaw, pitch: a.pitch, ...inp });
      m.setInput('b', { ...emptyPlayerInput(), yaw: b.yaw, pitch: b.pitch, ...inpB });
      m.step(DT);
      out.push(...m.drainEvents());
    }
    return out;
  };
  run(150); // spawn, spawn protection over
  return { m, a, b, run };
}
const place = (p: PlayerState, x: number, z: number, yaw = 0) => {
  p.move.pos = { x, y: 0, z };
  p.move.vel = { x: 0, y: 0, z: 0 };
  p.yaw = yaw;
  p.pitch = 0;
};
/** Puts a live grenade on the ground. */
const lay = (m: Match, kind: Projectile['kind'], by: string, x: number, z: number, fuse = 0.02) => m.gear.thrown.push({ pid: 900, kind, by, pos: { x, y: 0.05, z }, vel: { x: 0, y: 0, z: 0 }, fuse, rest: true });

describe('grenades', () => {
  it('hold readies, release throws; the weapon is down meanwhile', () => {
    const { m, a, run } = duel();
    place(a, 0, 0);
    const n = a.gear.count.frag;
    const held = run(40, { throwing: true, fire: true });
    expect(held.some((e) => e.t === 'pull')).toBe(true);
    expect(held.some((e) => e.t === 'shot')).toBe(false);
    expect(m.gear.busy(a)).toBe(true);
    const ev = run(1);
    const th = ev.find((e) => e.t === 'throw');
    expect(th && th.t === 'throw' && th.fuse).toBeCloseTo(THROWS.frag.fuse - 40 / 60, 1);
    expect(a.gear.count.frag).toBe(n - 1);
    expect(m.gear.thrown).toHaveLength(1);
    // the client flies the same path from the event
    const world = buildCollision(yard());
    const own: Projectile = { pid: 1, kind: 'frag', by: 'a', pos: { ...(th as { o: Projectile['pos'] }).o }, vel: { ...(th as { v: Projectile['pos'] }).v }, fuse: 3, rest: false };
    stepProjectile(world, own, DT); // the server already moved it once in the same step
    for (let i = 0; i < 60; i++) {
      stepProjectile(world, own, DT);
      run(1);
    }
    const sv = m.gear.thrown[0]!;
    expect(Math.hypot(sv.pos.x - own.pos.x, sv.pos.y - own.pos.y, sv.pos.z - own.pos.z)).toBeLessThan(1e-6);
    expect(sv.pos.z).toBeGreaterThan(12);
  });

  it('a frag held too long goes off in the hand', () => {
    const { a, run } = duel();
    place(a, 0, 0);
    const ev = run(Math.ceil((THROWS.frag.fuse + 0.3) * 60), { throwing: true });
    expect(ev.some((e) => e.t === 'boom')).toBe(true);
    expect(ev.some((e) => e.t === 'kill' && e.v === 'a')).toBe(true);
    expect(a.stats.kills).toBe(0);
  });

  it('frag damage falls with distance, stops at walls and pays the thrower', () => {
    const near = duel();
    place(near.b, 10, 0);
    lay(near.m, 'frag', 'a', 11.5, 0);
    const ev = near.run(3);
    const kill = ev.find((e) => e.t === 'kill');
    expect(kill && kill.t === 'kill' && [kill.k, kill.w]).toEqual(['a', 'frag']);
    expect(kill && kill.t === 'kill' && kill.medals.includes('frag_out')).toBe(true);
    const far = duel();
    place(far.b, 10, 0);
    lay(far.m, 'frag', 'a', 16, 0);
    far.run(3);
    expect(far.b.alive).toBe(true);
    expect(far.b.hp).toBeLessThan(100);
    expect(far.b.hp).toBeGreaterThan(40);
    const wall = duel(true);
    place(wall.b, 6.5, 0);
    lay(wall.m, 'frag', 'a', 4, 0);
    wall.run(3);
    expect(wall.b.hp).toBe(100);
    // team mates are safe, the thrower is not
    const self = duel();
    place(self.a, 0, 0);
    place(self.b, 25, 0);
    lay(self.m, 'frag', 'a', 3, 0);
    self.run(3);
    expect(self.a.hp).toBeLessThan(100);
  });

  it('breaks a crate it lies near; from further off the damage adds up', () => {
    const { m, run } = duel();
    const at = (z: number) => {
      lay(m, 'frag', 'a', -2.5, z);
      return run(30).some((e) => e.t === 'break' && e.i === 1);
    };
    expect(at(2)).toBe(false);
    expect(m.destruction.states.get(1)).toBeUndefined();
    expect(at(5.5)).toBe(false);
    expect(at(5.5)).toBe(true);
    const near = duel();
    lay(near.m, 'frag', 'a', -2.5, 7);
    expect(near.run(30).some((e) => e.t === 'break' && e.i === 1)).toBe(true);
  });

  it('smoke blocks what bots see, not bullets, and clears again', () => {
    const { m, run } = duel();
    lay(m, 'smoke', 'a', 0, 10);
    run(120);
    const p = { x: 0, y: 1.6, z: 0 }, q = { x: 0, y: 1.6, z: 20 };
    expect(m.los(p, q)).toBe(true);
    expect(m.sight(p, q)).toBe(false);
    expect(m.sight(p, { x: 20, y: 1.6, z: 0 })).toBe(true);
    run(Math.ceil(THROWS.smoke.duration! * 60));
    expect(m.gear.smokes).toHaveLength(0);
    expect(m.sight(p, q)).toBe(true);
    expect(smokeRadius({ start: 0, until: 13 }, 5)).toBeCloseTo(THROWS.smoke.radius, 1);
  });

  it('flash blinds by where you look', () => {
    const at = (yaw: number) => {
      const { m, b, run } = duel();
      place(b, 0, 5, yaw);
      lay(m, 'flash', 'a', 0, 10);
      const e = run(3).find((x) => x.t === 'flash' && x.v === 'b');
      return e && e.t === 'flash' ? e.dur : 0;
    };
    expect(at(0)).toBeGreaterThan(2);
    expect(at(Math.PI)).toBeLessThan(at(0) / 2);
  });

  it('the aiming arc ends where the grenade first lands', () => {
    const { m, a } = duel();
    place(a, 0, 0);
    const arc = throwArc(m.world, a, 'frag', 1.6);
    expect(arc.length).toBeGreaterThan(10);
    expect(Math.max(...arc.map((p) => p.y))).toBeGreaterThan(1.6);
    expect(arc[arc.length - 1]!.z).toBeGreaterThan(10);
  });

  it('asked for while the hands are busy, one comes as soon as they are free', () => {
    const pulls = (seconds: number, held: number, also: Partial<PlayerInput> = {}): number[] => {
      const { m, a, run } = duel();
      Object.assign(a.gear.count, { frag: 1, bandage: 1, firstaid: 0, medkit: 0, drink: 0, pills: 0 });
      a.hp = 40;
      run(1, { heal: true });
      run(30, {});
      expect(a.gear.use?.item).toBe('bandage');
      const from = m.time, out: number[] = [];
      for (let i = 0; i < Math.round(seconds / DT); i++) for (const e of run(1, { throwing: i * DT < held, ...(i === 3 ? also : {}) })) if (e.t === 'pull') out.push(m.time - from);
      expect(a.gear.count.bandage).toBe(1);
      return out;
    };
    // a tap and a held button alike, and only one of them
    for (const held of [0.05, 0.6]) {
      const at = pulls(1, held);
      expect(at).toHaveLength(1);
      expect(at[0]).toBeGreaterThan(0.1);
      expect(at[0]).toBeLessThan(0.2);
    }
    // somebody who would rather shoot does not get one
    expect(pulls(1, 0.05, { fire: true })).toEqual([]);
  });

  it('fly the line the screen shows', () => {
    for (const wall of [false, true]) for (const kind of ['frag', 'smoke', 'flash'] as const) for (const pitch of [-0.6, -0.1, 0.4]) {
      const { m, a } = duel(wall);
      a.pitch = pitch;
      a.yaw = 1.4;
      const { o, v } = launch(a, kind), arc = throwArc(m.world, a, kind), pr: Projectile = { pid: 1, kind, by: 'a', pos: { ...o }, vel: { ...v }, fuse: 9, rest: false };
      // every place it comes by, bounces included, lies on the line (a chord of it is off by some millimetres)
      let bounces = 0, off = 0, steps = 0;
      while (bounces < 2 && !pr.rest && steps++ < 95) {
        if (stepProjectile(m.world, pr, DT) > 0) bounces++;
        const p = pr.pos;
        off = Math.max(off, arc.slice(1).reduce((least, c, i) => {
          const s = arc[i]!, d = [c.x - s.x, c.y - s.y, c.z - s.z], e = [p.x - s.x, p.y - s.y, p.z - s.z], dot = (u: number[], v: number[]) => u.reduce((n, x, k) => n + x * v[k]!, 0);
          const u = Math.max(0, Math.min(1, dot(e, d) / (dot(d, d) || 1)));
          return Math.min(least, Math.hypot(e[0]! - d[0]! * u, e[1]! - d[1]! * u, e[2]! - d[2]! * u));
        }, 9));
      }
      expect(off, `${kind} ${pitch} ${wall}`).toBeLessThan(0.006);
    }
  });
});

describe('medicine and armour', () => {
  it('a bandage takes its time, heals once and is used up', () => {
    const { a, run } = duel();
    a.hp = 60;
    a.lastDamageTime = 1e9; // no natural recovery in this test
    run(1, { heal: true });
    expect(a.gear.use?.item).toBe('firstaid');
    run(1, { heal: true }); // still the same press
    expect(a.gear.use).not.toBeNull();
    run(1);
    run(1, { heal: true }); // second press: put it away
    expect(a.gear.use).toBeNull();
    expect(a.gear.count.firstaid).toBe(1);
    a.hp = 70;
    run(1);
    run(1, { heal: true, med: 0 });
    const ev = run(110);
    expect(ev.some((e) => e.t === 'used' && e.item === 'bandage')).toBe(true);
    expect(a.hp).toBe(100);
    expect(a.gear.count.bandage).toBe(0);
  });

  it('firing cancels an item and shoots', () => {
    const { a, run } = duel();
    a.hp = 40;
    run(1, { heal: true });
    const ev = run(40, { fire: true });
    expect(a.gear.use).toBeNull();
    expect(ev.some((e) => e.t === 'cancel')).toBe(true);
    expect(ev.some((e) => e.t === 'shot')).toBe(true);
  });

  it('the item fits the wound; a chosen one wins', () => {
    const g = { count: { ...KITS.medic.items, frag: 0, smoke: 0, flash: 0, drink: 0, ammo: 0, plate: 0 } } as unknown as PlayerState['gear'];
    expect(pickMed(g, 80, -1)).toBe('bandage');
    expect(pickMed(g, 50, -1)).toBe('firstaid');
    expect(pickMed(g, 100, -1)).toBeNull();
    expect(pickMed(g, 80, 2)).toBe('medkit');
    expect(pickMed(g, 100, 4)).toBe('pills');
    expect(pickThrow({ count: { ...g.count, smoke: 1 } }, 0)).toBe('smoke');
    expect(pickThrow({ count: { ...g.count } }, 0)).toBeNull();
  });

  it('plates take 40 % of body damage, never headshots', () => {
    const { m, a, b, run } = duel();
    run(1, {}, { equip: true });
    run(110);
    expect(b.gear.armor).toBe(25);
    m.applyDamage(b, a, 30, 'torso', 'kv7', 10, { x: 0, y: 1, z: 0 }, false, true);
    expect(b.hp).toBe(82);
    expect(b.gear.armor).toBe(13);
    const e = m.drainEvents().find((x) => x.t === 'hit');
    expect(e && e.t === 'hit' && [e.dmg, e.ab, e.ar]).toEqual([18, 12, 13]);
    m.applyDamage(b, a, 30, 'head', 'kv7', 10, { x: 0, y: 1, z: 0 }, false, true);
    expect(b.hp).toBe(52);
  });

  it('a fallen player leaves a pouch that a press picks up', () => {
    const { m, a, b, run } = duel();
    place(a, 10, 1);
    place(b, 10, 0);
    m.applyDamage(b, a, 500, 'torso', 'kv7', 3, { x: 0, y: 1, z: 0 }, false, true);
    const drop = m.gear.drops[0]!;
    expect(drop).toBeDefined();
    drop.item = 'medkit';
    const ev = run(1, { take: true });
    expect(ev.some((e) => e.t === 'taken' && e.by === 'a')).toBe(true);
    expect(a.gear.count.medkit).toBe(1);
    expect(m.gear.drops).toHaveLength(0);
  });
});

describe('input and network', () => {
  it('every button survives the wire (prone and melee were dropped by the server before)', () => {
    const inp: PlayerInput = { ...emptyPlayerInput(), jump: true, crouch: true, sprint: true, ads: true, fire: true, reload: true, prone: true, melee: true, throwing: true, heal: true, equip: true, take: true, lamp: true, empty: true, lampFix: true, nade: 2, med: 3 };
    const wire = sanitizeInput(JSON.parse(JSON.stringify(encodeInput(1, 0, 0, 0, 0, inputButtons(inp as Parameters<typeof inputButtons>[0]), 1, inp.nade, inp.med))))!;
    expect(wire.b).toBe(BTN_MASK);
    const back = decodeInput(wire);
    for (const k of ['jump', 'crouch', 'sprint', 'ads', 'fire', 'reload', 'prone', 'melee', 'throwing', 'heal', 'equip', 'take', 'lamp', 'empty', 'lampFix'] as const) expect(back[k], k).toBe(true);
    expect([back.nade, back.med]).toEqual([2, 3]);
    const plain = decodeInput(sanitizeInput(encodeInput(1, 0, 0, 0, 0, 0, 0))!);
    expect([plain.nade, plain.med]).toEqual([0, -1]);
    expect(sanitizeInput({ s: 1, f: 0, r: 0, y: 0, p: 0, b: 1 << 20, w: 0, g: 999 })).toEqual({ s: 1, f: 0, r: 0, y: 0, p: 0, b: 0, w: 0 });
  });

  it('a tap in a frame without a simulation step is kept', () => {
    const tap = mergeInput(null, { ...emptyPlayerInput(), reload: true, heal: true, yaw: 1 });
    const next = mergeInput(tap, { ...emptyPlayerInput(), yaw: 2 });
    expect([next.reload, next.heal, next.yaw]).toEqual([true, true, 2]);
  });

  it('an online client predicts counts but creates nothing', () => {
    const { m, a, run } = duel();
    m.authority = false;
    a.hp = 50;
    a.lastDamageTime = 1e9;
    run(30, { throwing: true });
    run(1);
    expect(a.gear.count.frag).toBe(1);
    expect(m.gear.thrown).toHaveLength(0);
    run(40);
    run(1, { heal: true, med: 0 });
    run(110);
    expect(a.gear.count.bandage).toBe(0);
    expect(a.hp).toBe(50);
    const wire = packGear(a);
    const { a: other } = duel();
    unpackGear(other, wire);
    expect(other.gear.count).toEqual(a.gear.count);
  });
});

describe('bots', () => {
  it('throw grenades, patch themselves up and keep the match running', () => {
    const map = getMap('blackwater');
    const n: Record<string, number> = {};
    let suicides = 0;
    // ten bots throw four to five times in 100 s, and one match alone swings between 1 and 11 (40 seeds
    // measured, mean 4.5, spread 2.4): three matches together say whether they do it at all
    for (const seed of [11, 12, 13]) {
      const m = new Match(map, { mapId: 'blackwater', mode: 'tdm', botDifficulty: 'veteran', seed, scenario: selectScenario('blackwater', 'tdm', 1), scoreLimit: 0 });
      for (let i = 0; i < 10; i++) m.addPlayer({ id: 'b' + i, name: 'b' + i, isBot: true, difficulty: 'veteran' });
      for (let i = 0; i < 60 * 100; i++) {
        m.step(DT);
        for (const e of m.drainEvents()) {
          n[e.t] = (n[e.t] ?? 0) + 1;
          if (e.t === 'kill' && e.w === 'frag') n[e.k === e.v ? 'self' : 'fragKill'] = (n[e.k === e.v ? 'self' : 'fragKill'] ?? 0) + 1;
          if (e.t === 'kill' && e.k === e.v) suicides++;
        }
      }
    }
    console.log('bot gear in 3 x 100 s', JSON.stringify(n));
    expect(n.throw ?? 0).toBeGreaterThan(4);
    expect(n.used ?? 0).toBeGreaterThan(9);
    expect(n.boom ?? 0).toBeGreaterThan(4);
    expect(n.kill ?? 0).toBeGreaterThan(30);
    expect(suicides).toBeLessThanOrEqual(Math.max(1, (n.kill ?? 0) * 0.06));
  });
});
