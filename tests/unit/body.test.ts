import { describe, expect, it } from 'vitest';
import {
  blastFright, chillAt, chillOf, CollisionWorld, createMoveState, emptyPlayerInput, feltAir, fright, fumble, getMap, hitFright, makeBox, MAP_LIST, Match, mistAt, nearMiss, newBody, packBody, RelevanceTracker,
  relieve, reloadPhase, SEAT, selectScenario, SLIP_FROM, SLIP_SHELL, SLIP_TIME, slipChance, Stance, stepBody, strainOf, unpackBody, WEAPONS, type BodyState, type Doing, type GameEvent, type PlayerInput,
  type PlayerState,
} from '@frontline/game-core';

const DT = 1 / 60, REST: Doing = { sprinting: false, speed: 0, hard: false, resting: true, load: 3.7, hp: 100 }, RUN: Doing = { ...REST, sprinting: true, speed: 7.7, resting: false };
/** Lets `sec` seconds pass; returns what `see` was worth at the end of every one of them. */
function live(b: BodyState, d: Doing, sec: number, from = 100, see: (b: BodyState) => number = () => 0): number[] {
  const out: number[] = [];
  for (let k = 1; k <= Math.round(sec * 60); k++) {
    stepBody(b, d, from + k * DT, DT);
    if (k % 60 === 0) out.push(see(b));
  }
  return out;
}

/** Two sides on a bare floor under the open sky. */
function field(weapon = 'kv7', more: { slips?: number; mode?: 'tdm' | 'ffa' } = {}): { m: Match; me: PlayerState; mate: PlayerState; foe: PlayerState; w: CollisionWorld; step: (i?: Partial<PlayerInput>, who?: PlayerState) => GameEvent[] } {
  const mode = more.mode ?? 'tdm', m = new Match(getMap('blackwater'), { mapId: 'blackwater', mode, botDifficulty: 'regular', seed: 3, scenario: selectScenario('blackwater', mode, 1), ...(more.slips === undefined ? {} : { slips: more.slips }) });
  const add = (id: string, team: number): PlayerState => m.addPlayer({ id, name: id, isBot: false, team, primary: weapon });
  const me = add('me', 0), mate = add('mate', 0), foe = add('foe', 1);
  m.step(DT);
  const w = new CollisionWorld();
  w.add(makeBox(-60, -1, -60, 60, 0, 60, 'concrete'));
  (m as unknown as { world: CollisionWorld }).world = w;
  [me, mate, foe].forEach((p, i) => {
    Object.assign(p, { alive: true, hp: 100, protectUntil: 0, equipEnd: 0, body: newBody() });
    p.move = createMoveState({ x: [0, 30, 0][i]!, y: 0, z: [0, -30, -30][i]! });
    p.move.onGround = true;
  });
  let seq = 0;
  const step = (i: Partial<PlayerInput> = {}, who = me): GameEvent[] => {
    (m as unknown as { time: number }).time += DT;
    m.stepPlayer(who, { ...emptyPlayerInput(), seq: ++seq, slot: who.current, ...i }, DT);
    return m.drainEvents();
  };
  step();
  return { m, me, mate, foe, w, step };
}

describe('out of breath', () => {
  it('after some ten seconds of sprinting, sooner with a heavy weapon, and rested again as soon', () => {
    const full = (load: number): number => {
      const b = newBody();
      return live(b, { ...RUN, load }, 30, 0, (x) => x.effort).findIndex((e) => e >= 0.999) + 1;
    };
    const rifle = full(WEAPONS.kv7!.build.mass), long = full(WEAPONS.lr50!.build.mass), pistol = full(WEAPONS.p9!.build.mass);
    expect(rifle).toBeGreaterThan(9);
    expect(rifle).toBeLessThan(15);
    expect(long).toBeLessThan(rifle);
    expect(pistol).toBeGreaterThan(rifle);
    const b = newBody();
    b.effort = 1;
    const back = live(b, REST, 20, 0, (x) => x.effort);
    expect(back[4]!).toBeLessThan(0.35);
    expect(back[14]!).toBeLessThan(0.05);
    // a brisk walk leaves nobody gasping
    live(b, { ...REST, speed: 5.3, resting: false }, 60, 0);
    expect(b.effort).toBeLessThan(0.12);
  });

  it('jumps, strikes and throws cost some, a drink gives some back', () => {
    const { me, step } = field();
    step({ jump: true });
    const jumped = me.body.effort;
    expect(jumped).toBeGreaterThan(0.03);
    step({ melee: true });
    expect(me.body.effort).toBeGreaterThan(jumped);
    me.body.effort = 1;
    relieve(me.body, 'drink');
    expect(me.body.effort).toBeLessThan(0.5);
  });
});

describe('under pressure', () => {
  it('a bullet close to the head is felt by the one it was meant for, not by friends and not from afar', () => {
    const pass = (off: number, who: 'me' | 'mate'): { me: number; foe: number; mate: number } => {
      const { m, me, mate, foe, step } = field();
      const shooter = who === 'me' ? me : mate;
      if (who === 'mate') mate.move = createMoveState({ x: 0, y: 0, z: 20 });
      // the shot passes `off` metres beside the foe's head (from behind the foe's own side it would be a friend's)
      const at = { x: off, y: 1.62, z: -30 }, yaw = Math.atan2(at.x - shooter.move.pos.x, at.z - shooter.move.pos.z);
      shooter.adsT = 1;
      for (let k = 0; k < 30; k++) step({ ads: true, yaw }, shooter);
      expect(step({ ads: true, fire: true, yaw, at }, shooter).some((e) => e.t === 'shot')).toBe(true);
      void m;
      return { me: me.body.stress, foe: foe.body.stress, mate: mate.body.stress };
    };
    const near = pass(0.6, 'me'), wide = pass(4, 'me');
    expect(near.foe).toBeGreaterThan(0.04);
    expect(wide.foe).toBe(0);
    expect(near.me).toBe(0);
    // a friend's bullet flies past one's own ear on its way: nothing
    const friend = pass(0.6, 'mate');
    expect(friend.foe).toBeGreaterThan(0.04);
    expect(friend.me).toBe(0);
  });

  it('adds up in a fight, holds as long as it lasts, and goes within seconds of quiet', () => {
    const b = newBody();
    let t = 0;
    const wait = (s: number, d = REST): void => void (live(b, d, s, t), (t += s));
    for (let k = 0; k < 10; k++) nearMiss(b, 0.8, t), wait(1 / 12);
    const shot = b.stress;
    expect(shot).toBeGreaterThan(0.25);
    expect(shot).toBeLessThan(0.55);
    fright(b, hitFright(27), t);
    fright(b, hitFright(27), t);
    fright(b, blastFright(6, 7), t);
    const top = b.stress;
    expect(top).toBeGreaterThan(0.75);
    expect(top).toBeLessThanOrEqual(1);
    wait(2);
    expect(b.stress).toBeGreaterThan(top * 0.9);
    wait(16);
    expect(b.stress).toBeLessThan(0.1);
    // a burst counts now and then, not bullet by bullet
    const c = newBody();
    for (let k = 0; k < 9; k++) nearMiss(c, 0.5, 5);
    expect(c.stress).toBeLessThan(0.15);
    // badly hurt nobody grows calm; patched up they do; painkillers help at once
    wait(20, { ...REST, hp: 10 });
    expect(b.stress).toBeGreaterThan(0.35);
    const hurt = b.stress;
    relieve(b, 'pills');
    expect(b.stress).toBeLessThan(hurt * 0.6);
    wait(20);
    expect(b.stress).toBeLessThan(0.05);
  });

  it('a hit, a blast and a friend who falls are felt; the wall in front of one takes half of a blast', () => {
    const { m, me, mate, foe, w, step } = field();
    m.applyDamage(me, foe, 30, 'torso', 'kv7', 30, foe.move.pos, false, true);
    expect(me.body.stress).toBeGreaterThan(0.18);
    me.body = newBody();
    mate.move = createMoveState({ x: 4, y: 0, z: 0 });
    m.applyDamage(mate, foe, 200, 'torso', 'kv7', 30, foe.move.pos, false, true);
    expect(mate.alive).toBe(false);
    expect(me.body.stress).toBeGreaterThan(0.05);
    const blast = (): number => {
      me.body = newBody();
      m.shake({ x: 0, y: 0.3, z: 8 }, 7);
      return me.body.stress;
    };
    const open = blast();
    w.add(makeBox(-6, 0, 3, 6, 5, 3.4, 'concrete'));
    expect(open).toBeGreaterThan(0.1);
    expect(blast()).toBeCloseTo(open * 0.45, 2);
    step();
    // who only watches (an online client) decides nothing of this
    m.authority = false;
    me.body = newBody();
    m.shake({ x: 0, y: 0.3, z: 8 }, 7);
    expect(me.body.stress).toBe(0);
  });
});

describe('cold', () => {
  it('minutes in the storm are something else than a moment in it, and nothing of it comes or goes at once', () => {
    const b = newBody();
    b.chill = chillOf(feltAir(4, 1, 1));
    const out = live(b, REST, 300, 0, (x) => x.cold);
    expect(out[9]!).toBeLessThan(0.08);
    expect(out[179]!).toBeGreaterThan(0.35);
    out.forEach((v, i) => expect(v - (out[i - 1] ?? 0)).toBeLessThan(0.012));
    b.chill = 0;
    const back = live(b, REST, 90, 300, (x) => x.cold);
    expect(back[9]!).toBeGreaterThan(out.at(-1)! * 0.6);
    expect(back[89]!).toBeLessThan(0.05);
    // running keeps one warmer
    const still = newBody(), busy = newBody();
    still.chill = busy.chill = 0.6;
    live(still, REST, 120, 0);
    live(busy, RUN, 120, 0);
    expect(busy.cold).toBeLessThan(still.cold * 0.8);
  });

  it('wind and rain make it colder, a roof keeps the rain off, a room most of it, a fire all', () => {
    expect(feltAir(4, 1, 0)).toBeLessThan(feltAir(4, 0.2, 0) - 2);
    expect(feltAir(4, 1, 1)).toBeLessThan(feltAir(4, 1, 0) - 4);
    expect(feltAir(17, 0.5, 0)).toBeGreaterThan(12);
    const map = getMap('blackwater'), storm = map.variants.storm_night, w = new CollisionWorld(), hold = map.zones.find((z) => z.name === 'Cargo Hold')!, at = { x: 0, y: 0, z: 0 };
    w.add(makeBox(-60, -1, -60, 60, 0, 60, 'concrete'));
    const open = chillAt(map, storm, w, at), inside = chillAt(map, storm, w, { x: (hold.min.x + hold.max.x) / 2, y: hold.min.y + 0.6, z: 0 });
    w.add(makeBox(-3, 3, -3, 3, 3.2, 3, 'metal'));
    const roof = chillAt(map, storm, w, at);
    expect(open).toBeGreaterThan(0.4);
    expect(roof).toBeLessThan(open - 0.12);
    expect(inside).toBeLessThan(roof);
    expect(chillAt({ ...map, heat: [{ pos: { x: 1, y: 0, z: 0 }, r: 3 }] }, storm, w, at)).toBe(0);
    // the island is warm enough for everybody
    const island = getMap('dead_freight');
    expect(chillAt(island, { ...island.variants.clear_dusk!, air: 19 }, new CollisionWorld(), at)).toBe(0);
  });

  it('breath is seen in the cold, less in a room, not where it is warm', () => {
    const seen = (map: string, variant: string, x: number, y: number, z: number): number => mistAt(getMap(map), getMap(map).variants[variant]!, { x, y, z });
    // on the deck in the storm, and on the bridge behind closed doors
    expect(seen('blackwater', 'storm_night', 0, 1, 0)).toBeGreaterThan(0.4);
    expect(seen('blackwater', 'fog_dawn', 0, 1, 0)).toBeGreaterThan(seen('blackwater', 'clear_dusk', 0, 1, 0));
    expect(seen('dead_freight', 'fog_dawn', 0, 1, 0)).toBeGreaterThan(0.6);
    expect(seen('meridian_island', 'overcast_day', 0, 40, 0)).toBe(0);
    for (const id of ['blackwater', 'dead_freight']) {
      const map = getMap(id), room = map.zones!.find((z) => z.indoor)!, at = { x: (room.min.x + room.max.x) / 2, y: room.min.y + 1, z: (room.min.z + room.max.z) / 2 };
      for (const v of Object.values(map.variants)) expect(mistAt(map, v, at)).toBeLessThan(mistAt(map, v, { x: 0, y: 60, z: 0 }) + 1e-9);
    }
  });

  it('every map says how warm its air is', () => {
    for (const info of MAP_LIST.filter((x) => x.available && x.id !== 'meridian_island')) for (const v of Object.values(getMap(info.id).variants)) expect(Number.isFinite(v!.air), `${info.id} ${v!.id}`).toBe(true);
  });
});

describe('what it does to a player', () => {
  it('the hands grow a little unsteadier with each of the three, together never more than some', () => {
    const calm = strainOf({ effort: 0, stress: 0, cold: 0 }), all = strainOf({ effort: 1, stress: 1, cold: 1 });
    expect(calm).toEqual({ hand: 1, deep: 1, rate: 0.23, tremor: 0 });
    for (const one of [{ effort: 1, stress: 0, cold: 0 }, { effort: 0, stress: 1, cold: 0 }, { effort: 0, stress: 0, cold: 1 }]) expect(strainOf(one).hand).toBeGreaterThan(1.2);
    expect(all.hand).toBeLessThan(3);
    expect(all.tremor).toBeLessThan(0.0035);
  });

  it('nobody runs slower, aims later, hits less hard or shoots wider for it', () => {
    const run = (worn: boolean): string => {
      const { me, foe, step } = field(), log: string[] = [];
      foe.move = createMoveState({ x: 0, y: 0, z: 25 });
      for (let k = 0; k < 240; k++) {
        if (worn) Object.assign(me.body, { effort: 1, stress: 0.55, cold: 1 });
        const ev = step({ fwd: 1, sprint: k < 60, jump: k === 40, ads: k > 90, fire: k > 130, yaw: 0, pitch: 0 });
        for (const e of ev) if (e.t === 'shot' || e.t === 'hit') log.push(JSON.stringify(e));
        log.push([me.move.pos.x, me.move.pos.y, me.move.pos.z, me.adsT, me.weapons[0]!.bloom].map((v) => v.toFixed(6)).join());
      }
      return log.join('\n');
    };
    expect(run(true)).toBe(run(false));
  });
});

describe('a reload that goes wrong', () => {
  /** Reloads half a magazine with `stress` held up; returns how long it took and whether the hands slipped. */
  const reload = (f: ReturnType<typeof field>, stress: number, push = false): { sec: number; slip: boolean; r: number[] } => {
    const w = f.me.weapons[f.me.current]!, r: number[] = [];
    Object.assign(w, { mag: w.def.magSize - 1, reserve: 200, reloading: false });
    f.me.body.stress = stress;
    let slip = false, n = 0;
    for (let k = 0; k < 600; k++) {
      f.me.body.stress = stress;
      const inSlip = w.reloading && w.slipTo > 0 && f.m.time > w.slipFrom + 0.05;
      const ev = f.step({ reload: k === 0 || (push && inSlip) });
      for (const e of ev) if (e.t === 'reload') slip = !!e.slip;
      if (!w.reloading) break;
      n++;
      r.push(reloadPhase(w, f.m.time).r);
    }
    expect(w.mag, 'loaded in the end').toBe(w.def.magSize);
    return { sec: n * DT, slip, r };
  };

  it('never happens without heavy pressure', () => {
    for (let s = 0; s < SLIP_FROM; s += 0.05) expect(slipChance({ ...newBody(), stress: s }, 1000)).toBe(0);
    const f = field();
    for (let k = 0; k < 60; k++) {
      f.me.body.slipped = -99;
      const x = reload(f, 0.59);
      expect(x.slip).toBe(false);
      expect(x.sec).toBeCloseTo(WEAPONS.kv7!.reloadTime, 1);
    }
  });

  it('under the heaviest it is still the exception, costs half a second, and never comes twice in a row', () => {
    expect(slipChance({ ...newBody(), stress: 1 }, 1000)).toBeLessThanOrEqual(0.35);
    expect(slipChance({ ...newBody(), stress: 0.75 }, 1000)).toBeLessThan(0.15);
    const f = field();
    let slips = 0, last = -99;
    const n = 220;
    for (let k = 0; k < n; k++) {
      const at = f.m.time, x = reload(f, 1);
      if (x.slip) {
        slips++;
        expect(at - last).toBeGreaterThan(39);
        last = at;
        expect(x.sec).toBeCloseTo(WEAPONS.kv7!.reloadTime + SLIP_TIME, 1);
      } else expect(x.sec).toBeCloseTo(WEAPONS.kv7!.reloadTime, 1);
      // the movement stands still while the magazine will not go in; it never runs back or jumps
      x.r.forEach((v, i) => expect(v - (x.r[i - 1] ?? 0)).toBeGreaterThan(-1e-9));
      x.r.forEach((v, i) => expect(v - (x.r[i - 1] ?? 0)).toBeLessThan(0.02));
    }
    expect(slips).toBeGreaterThan(3);
    expect(slips / n).toBeLessThan(0.08);
  });

  it('another press drives the magazine home sooner', () => {
    const f = field(), slow: number[] = [], quick: number[] = [];
    for (let k = 0; k < 400 && (slow.length < 3 || quick.length < 3); k++) {
      f.me.body.slipped = -99;
      const push = slow.length > quick.length, x = reload(f, 1, push);
      if (x.slip) (push ? quick : slow).push(x.sec);
    }
    expect(Math.max(...quick)).toBeLessThan(Math.min(...slow) - 0.15);
    expect(Math.min(...quick)).toBeGreaterThan(WEAPONS.kv7!.reloadTime + 0.15);
  });

  it('a shell can miss as well, one of them', () => {
    const f = field('m12'), base = WEAPONS.m12!.perShellReload! + 0.25;
    let seen = 0;
    for (let k = 0; k < 200 && seen < 3; k++) {
      f.me.body.slipped = -99;
      const x = reload(f, 1);
      expect(x.sec).toBeCloseTo(base + (x.slip ? SLIP_SHELL : 0), 1);
      if (x.slip) seen++;
    }
    expect(seen).toBe(3);
  });

  it('a shotgun cut short comes back up before it fires, and a tap is enough for it', () => {
    const { me, step } = field('m12'), w = me.weapons[0]!;
    w.mag = 2;
    step({ reload: true });
    for (let i = 0; i < 12; i++) step();
    expect(w.reloading).toBe(true);
    // one step of the trigger, no more
    let shot = step({ fire: true }).some((e) => e.t === 'shot') ? 0 : -1;
    expect(w.reloading).toBe(false);
    for (let i = 1; i < 30 && shot < 0; i++) if (step().some((e) => e.t === 'shot')) shot = i;
    expect(shot * DT).toBeGreaterThanOrEqual(0.12);
    expect(shot * DT).toBeLessThan(0.15);
    expect(w.mag).toBe(1);
  });

  it('never where it is switched off, and only the one who has the say decides it', () => {
    const off = field('kv7', { slips: 0 }), guest = field();
    guest.m.authority = false;
    for (let k = 0; k < 80; k++) for (const f of [off, guest]) {
      f.me.body.slipped = -99;
      expect(reload(f, 1).slip).toBe(false);
    }
    // told by a server, the guest's own weapon does the same
    const w = guest.me.weapons[0]!;
    Object.assign(w, { mag: 3 });
    guest.step({ reload: true });
    const end = w.reloadEnd;
    fumble(w);
    fumble(w);
    expect(w.reloadEnd).toBeCloseTo(end + SLIP_TIME, 6);
    expect(reloadPhase(w, w.slipFrom + 0.1).r).toBeCloseTo(SEAT, 6);
    expect(reloadPhase(w, w.slipFrom + SLIP_TIME / 2).slip).toBeCloseTo(0.5, 6);
    expect(reloadPhase(w, w.reloadEnd).r).toBe(1);
  });

  it('a new life starts rested, calm and warm', () => {
    const { m, me, foe } = field();
    Object.assign(me.body, { effort: 1, stress: 1, cold: 1 });
    m.applyDamage(me, foe, 500, 'torso', 'kv7', 10, foe.move.pos, false, true);
    for (let k = 0; k < 60 * 6 && !me.alive; k++) m.step(DT);
    expect(me.alive).toBe(true);
    expect(me.body.effort + me.body.stress + me.body.cold).toBeLessThan(0.01);
  });
});

describe('online', () => {
  it('everybody hears about their own body only, and in time about a hand that will slip', () => {
    const { m, me, foe } = field();
    Object.assign(me.body, { effort: 0.5, stress: 0.255, cold: 1 });
    const there = field().me;
    unpackBody(there, packBody(me));
    expect(there.body.effort).toBeCloseTo(0.5, 2);
    expect(there.body.stress).toBeCloseTo(0.255, 2);
    expect(there.body.cold).toBe(1);
    const r = new RelevanceTracker(m), all = new Set(['me', 'mate', 'foe']);
    const plain: GameEvent = { t: 'reload', id: 'me' }, slip: GameEvent = { t: 'reload', id: 'me', slip: true };
    expect(r.filterEvents(me, [plain, slip], all)).toEqual([slip]);
    expect(r.filterEvents(foe, [plain, slip], all)).toEqual([plain, slip]);
    expect(r.filterEvents(foe, [plain, slip], new Set(['foe']))).toEqual([]);
  });
});

describe('opponents', () => {
  it('shoot worse when they are shot at', () => {
    const spread = (stress: number): number => {
      const { m, me } = field(), bot = m.addPlayer({ id: 'b', name: 'B', isBot: true, team: 1, difficulty: 'elite' });
      Object.assign(bot, { alive: true, protectUntil: 0 });
      bot.move = createMoveState({ x: 0, y: 0, z: 22 });
      bot.move.onGround = true;
      const brain = m.bots.get('b')!, off: number[] = [];
      brain.onSpawn(m, bot);
      bot.yaw = Math.PI;
      (brain as unknown as { aimYaw: number }).aimYaw = Math.PI;
      for (let k = 0; k < 60 * 40; k++) {
        (m as unknown as { time: number }).time += DT;
        me.hp = 100;
        bot.hp = 100;
        bot.body.stress = stress;
        brain.update(m, bot, DT);
        // it stands still, so only its hands are measured
        if (k > 300 && brain.state === 'engage') off.push((brain as unknown as { errYaw: number }).errYaw);
      }
      expect(off.length).toBeGreaterThan(1000);
      return Math.sqrt(off.reduce((a, v) => a + v * v, 0) / off.length);
    };
    expect(spread(1)).toBeGreaterThan(spread(0) + 0.001);
  });
});
