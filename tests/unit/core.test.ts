import { describe, expect, it } from 'vitest';
import {
  CollisionWorld, makeBox, createMoveState, stepMovement, emptyInput, Stance, MoveEvent,
  WEAPONS, damageAt, shotsToKill, ttkMs, applyAttachments,
  getMap, buildCollision, NavGrid, Match, selectScenario, newProfile, newStats, applyMatch, refreshChallenges,
  traceShot, rayPlayer, sanitizeInput, PLAYER_RADIUS, STAND_HEIGHT, OPERATIONS, FACTIONS, botName,
  buyCosmetic, xpForLevel, MODES, MAP_LIST, RelevanceTracker, BTN_MASK, spawnClearance, SPAWN_MIN_CLEAR, spawnWalk, SPAWN_MIN_WALK, stairEnds, type GameEvent,
} from '@frontline/game-core';

const DT = 1 / 60;

function flatWorld(): CollisionWorld {
  const w = new CollisionWorld();
  w.add(makeBox(-50, -1, -50, 50, 0, 50, 'concrete'));
  return w;
}

describe('collision world', () => {
  it('raycasts against boxes', () => {
    const w = flatWorld();
    w.add(makeBox(4, 0, -1, 5, 3, 1, 'metal'));
    const hit = w.raycast({ x: 0, y: 1, z: 0 }, { x: 1, y: 0, z: 0 }, 100);
    expect(hit).not.toBeNull();
    expect(hit!.t).toBeCloseTo(4, 3);
    expect(hit!.normal.x).toBe(-1);
    const miss = w.raycast({ x: 0, y: 5, z: 0 }, { x: 1, y: 0, z: 0 }, 100);
    expect(miss).toBeNull();
  });
  it('finds ground height', () => {
    const w = flatWorld();
    expect(w.groundHeight(0, 0, 5)).toBe(0);
  });
});

describe('movement', () => {
  it('falls onto the ground and walks forward', () => {
    const w = flatWorld();
    const s = createMoveState({ x: 0, y: 2, z: 0 });
    const inp = emptyInput();
    for (let i = 0; i < 120; i++) stepMovement(s, inp, DT, w);
    expect(s.onGround).toBe(true);
    expect(s.pos.y).toBeCloseTo(0, 2);
    inp.fwd = 1;
    for (let i = 0; i < 60; i++) stepMovement(s, inp, DT, w);
    expect(s.pos.z).toBeGreaterThan(4);
    expect(Math.hypot(s.vel.x, s.vel.z)).toBeGreaterThan(4.5);
  });
  it('sprint is faster than walking and slide boosts speed', () => {
    const w = flatWorld();
    const s = createMoveState({ x: 0, y: 0, z: 0 });
    s.onGround = true;
    const inp = { ...emptyInput(), fwd: 1, sprint: true };
    for (let i = 0; i < 90; i++) stepMovement(s, inp, DT, w);
    const sprintSpeed = Math.hypot(s.vel.x, s.vel.z);
    expect(sprintSpeed).toBeGreaterThan(7);
    inp.crouch = true;
    const ev = stepMovement(s, inp, DT, w);
    expect(ev & MoveEvent.SlideStart).toBeTruthy();
    expect(s.stance).toBe(Stance.Slide);
    expect(Math.hypot(s.vel.x, s.vel.z)).toBeGreaterThan(sprintSpeed);
  });
  it('jumps and lands', () => {
    const w = flatWorld();
    const s = createMoveState({ x: 0, y: 0, z: 0 });
    s.onGround = true;
    const inp = { ...emptyInput(), jump: true };
    let maxY = 0, landed = false;
    for (let i = 0; i < 90; i++) {
      const ev = stepMovement(s, inp, DT, w);
      maxY = Math.max(maxY, s.pos.y);
      if (ev & MoveEvent.Land) landed = true;
      inp.jump = false;
    }
    expect(maxY).toBeGreaterThan(1.0);
    expect(maxY).toBeLessThan(1.5);
    expect(landed).toBe(true);
  });
  it('steps up small ledges and is blocked by walls', () => {
    const w = flatWorld();
    w.add(makeBox(-2, 0, 2, 2, 0.3, 14, 'metal')); // step
    w.add(makeBox(-2, 0, 12, 2, 3, 13, 'metal')); // wall
    const s = createMoveState({ x: 0, y: 0, z: 0 });
    s.onGround = true;
    const inp = { ...emptyInput(), fwd: 1 };
    for (let i = 0; i < 240; i++) stepMovement(s, inp, DT, w);
    expect(s.pos.y).toBeCloseTo(0.3, 1);
    expect(s.pos.z).toBeLessThan(12 - PLAYER_RADIUS + 0.01);
  });
  it('mantles onto a chest-high ledge', () => {
    const w = flatWorld();
    w.add(makeBox(-3, 0, 1, 3, 1.6, 6, 'metal'));
    const s = createMoveState({ x: 0, y: 0, z: 0.4 });
    s.onGround = true;
    const inp = { ...emptyInput(), fwd: 1 };
    for (let i = 0; i < 10; i++) stepMovement(s, inp, DT, w);
    inp.jump = true;
    let mantled = false;
    for (let i = 0; i < 60; i++) {
      const ev = stepMovement(s, inp, DT, w);
      if (ev & (MoveEvent.Mantle | MoveEvent.Vault)) mantled = true;
    }
    expect(mantled).toBe(true);
    expect(s.pos.y).toBeGreaterThan(1.5);
  });
});

describe('weapons', () => {
  it('all weapons have sane time-to-kill (arcade band)', () => {
    for (const w of Object.values(WEAPONS)) {
      const close = ttkMs(w, 5);
      expect(close).toBeLessThan(1200);
      expect(shotsToKill(w, 5)).toBeGreaterThanOrEqual(1);
    }
    const ar = WEAPONS.kv7!;
    expect(shotsToKill(ar, 10)).toBe(4);
    expect(damageAt(ar, 100, 'torso')).toBe(ar.damage.min);
    expect(damageAt(ar, 0, 'head')).toBeGreaterThan(ar.damage.max);
  });
  it('attachments change stats and respect compatibility', () => {
    const base = WEAPONS.kv7!;
    const mod = applyAttachments(base, { magazine: 'extmag', muzzle: 'comp' });
    expect(mod.magSize).toBeGreaterThan(base.magSize);
    expect(mod.recoil.vertical).toBeLessThan(base.recoil.vertical);
    const sniper = applyAttachments(WEAPONS.lr50!, { underbarrel: 'vgrip' });
    expect(sniper.recoil.vertical).toBe(WEAPONS.lr50!.recoil.vertical);
  });
  it('hitboxes distinguish head and torso', () => {
    const p = { x: 0, y: 0, z: 10 };
    const head = rayPlayer({ x: 0, y: STAND_HEIGHT - 0.17, z: 0 }, { x: 0, y: 0, z: 1 }, p, STAND_HEIGHT, 100);
    const torso = rayPlayer({ x: 0, y: 1.2, z: 0 }, { x: 0, y: 0, z: 1 }, p, STAND_HEIGHT, 100);
    const legs = rayPlayer({ x: 0, y: 0.4, z: 0 }, { x: 0, y: 0, z: 1 }, p, STAND_HEIGHT, 100);
    expect(head?.zone).toBe('head');
    expect(torso?.zone).toBe('torso');
    expect(legs?.zone).toBe('legs');
  });
  it('bullets penetrate thin penetrable cover with reduced damage', () => {
    const w = flatWorld();
    w.add({ ...makeBox(4, 0, -1, 4.3, 3, 1, 'wood'), flags: 16 });
    const tr = traceShot(w, { x: 0, y: 1.2, z: 0 }, { x: 1, y: 0, z: 0 }, 100, [{ id: 't', pos: { x: 8, y: 0, z: 0 }, height: 1.8, alive: true }], 's', 0.6);
    expect(tr.hit?.id).toBe('t');
    expect(tr.damageMult).toBeLessThan(1);
  });
});

describe('blackwater map', () => {
  const map = getMap('blackwater');
  const world = buildCollision(map);
  it('every spawn point is free and has ground', () => {
    for (const s of map.spawns) {
      const r = PLAYER_RADIUS;
      const blocked = world.overlaps(s.pos.x - r, s.pos.y + 0.05, s.pos.z - r, s.pos.x + r, s.pos.y + STAND_HEIGHT, s.pos.z + r);
      expect(blocked, `spawn ${JSON.stringify(s.pos)} blocked`).toBe(false);
      const g = world.groundHeight(s.pos.x, s.pos.z, s.pos.y + 0.1, 0.5, 0.2);
      expect(g, `spawn ${JSON.stringify(s.pos)} has no ground`).not.toBeNull();
    }
  });
  it('generates a connected nav grid between both team spawns', () => {
    const nav = new NavGrid(world, map);
    expect(nav.size).toBeGreaterThan(2000);
    const a = nav.nearest(map.spawns.find((s) => s.team === 0)!.pos);
    const b = nav.nearest(map.spawns.find((s) => s.team === 1)!.pos);
    const path = nav.findPath(a, b);
    expect(path).not.toBeNull();
    // hold is reachable
    const hold = nav.nearest({ x: 0, y: -6, z: 7 });
    expect(nav.findPath(a, hold)).not.toBeNull();
    // bridge reachable
    const bridge = nav.nearest({ x: -62, y: 6.8, z: 3 });
    expect(nav.findPath(b, bridge)).not.toBeNull();
  });
});

describe('dead freight map', () => {
  const map = getMap('dead_freight');
  const world = buildCollision(map);
  it('is a land map with its own operations and every spawn free and grounded', () => {
    expect(map.id).toBe('dead_freight');
    expect(map.env).toBe('land');
    expect(selectScenario('dead_freight', 'tdm', 1).operation.map).toBe('dead_freight');
    for (const t of [0, 1, -1]) expect(map.spawns.filter((s) => s.team === t).length).toBeGreaterThanOrEqual(10);
    for (const s of map.spawns) {
      const r = PLAYER_RADIUS;
      const blocked = world.overlaps(s.pos.x - r, s.pos.y + 0.05, s.pos.z - r, s.pos.x + r, s.pos.y + STAND_HEIGHT, s.pos.z + r);
      expect(blocked, `spawn ${JSON.stringify(s.pos)} blocked`).toBe(false);
      const g = world.groundHeight(s.pos.x, s.pos.z, s.pos.y + 0.3, 0.6, 0.2);
      expect(g, `spawn ${JSON.stringify(s.pos)} has no ground`).not.toBeNull();
      expect(Math.abs(g! - s.pos.y), `spawn ${JSON.stringify(s.pos)} floats`).toBeLessThan(0.3);
    }
  });
  it('connects both bases, every capture point and the key positions for bots', () => {
    const nav = new NavGrid(world, map);
    expect(nav.size).toBeGreaterThan(3000);
    const a = nav.nearest(map.spawns.find((s) => s.team === 0)!.pos);
    const b = nav.nearest(map.spawns.find((s) => s.team === 1)!.pos);
    expect(nav.findPath(a, b)).not.toBeNull();
    for (const c of map.capture) expect(nav.findPath(a, nav.nearest(c.pos)), `capture ${c.name}`).not.toBeNull();
    const spots: [string, { x: number; y: number; z: number }][] = [
      ['shed gallery', { x: 0, y: 4.2, z: 28.2 }],
      ['inspection pit', { x: -5, y: -1.25, z: 19.5 }],
      ['signal box upstairs', { x: 2, y: 3.6, z: -12.8 }],
      ['boxcar interior', { x: -23.75, y: 1.25, z: 8 }],
      ['warehouse', { x: -20, y: 1.2, z: -24.6 }],
    ];
    for (const [name, p] of spots) {
      const n = nav.nearest(p);
      expect(Math.abs(nav.py[n]! - p.y), `${name} has a nav node at its height`).toBeLessThan(0.4);
      expect(nav.findPath(b, n), name).not.toBeNull();
    }
  });
  it('lets a player mantle into an open boxcar from the ballast', () => {
    // mantle into the open boxcar from the ballast
    const s = createMoveState({ x: -23.75, y: 0.15, z: 5.5 });
    const inp = { ...emptyInput(), yaw: 0, fwd: 1 };
    let entered = false;
    for (let i = 0; i < 240 && !entered; i++) {
      stepMovement(s, { ...inp, jump: i % 20 === 0 }, DT, world);
      if (s.pos.y > 1.2 && s.pos.z > 6.8) entered = true;
    }
    expect(entered, `ended at ${JSON.stringify(s.pos)}`).toBe(true);
  });
});

describe('spawn placement', () => {
  for (const info of MAP_LIST.filter((x) => x.available)) {
    it(`${info.id}: every spawn faces at least ${SPAWN_MIN_CLEAR} m of open space`, () => {
      const map = getMap(info.id);
      const world = buildCollision(map);
      const blocked = map.spawns.filter((s) => spawnClearance(world, s.pos, s.yaw) < SPAWN_MIN_CLEAR);
      expect(blocked.map((s) => `${s.pos.x},${s.pos.y},${s.pos.z}`)).toEqual([]);
    });
    it(`${info.id}: every spawn lets one walk off straight ahead`, () => {
      const map = getMap(info.id), world = buildCollision(map);
      const stuck = map.spawns.filter((s) => spawnWalk(world, s.pos, s.yaw) < SPAWN_MIN_WALK);
      expect(stuck.map((s) => `${s.pos.x},${s.pos.y},${s.pos.z}: ${spawnWalk(world, s.pos, s.yaw).toFixed(2)} m`)).toEqual([]);
    });
  }
});

describe('stairwells', () => {
  // every Blackwater flight into the hold, walked straight down and back up from its landings
  const map = getMap('blackwater');
  const w = buildCollision(map);
  const YAW = { '+x': Math.PI / 2, '-x': -Math.PI / 2, '+z': 0, '-z': Math.PI } as const;
  const holds = (map.stairs ?? []).filter((st) => st.y0 === 0 && st.y1 === -6);
  it('has six stairwells into the hold', () => expect(holds.length).toBe(6));
  holds.forEach((st, i) => {
    const { bottom, top } = stairEnds(st, 0.9);
    const down = YAW[st.dir];
    for (const [name, p, yaw, endY] of [[`S${i + 1} down`, top, down, -6], [`S${i + 1} up`, bottom, down + Math.PI, 0]] as const) {
      it(`Blackwater ${name}: walkable without jumping`, () => {
        const s = createMoveState({ ...p, y: p.y + 0.05 });
        const inp = { ...emptyInput(), yaw };
        for (let k = 0; k < 20; k++) stepMovement(s, inp, DT, w);
        expect(s.pos.y).toBeCloseTo(p.y, 1);
        inp.fwd = 1;
        // opposite flights share an axis, so stop once the far landing is reached
        for (let k = 0; k < 240 && Math.abs(s.pos.y - endY) > 0.05; k++) stepMovement(s, inp, DT, w);
        expect(s.pos.y).toBeCloseTo(endY, 0);
      });
    }
  });
});

describe('match simulation', () => {
  it('a landing event carries its impact speed, even when more ticks follow in the same frame', () => {
    const map = getMap('blackwater');
    const m = new Match(map, { mapId: 'blackwater', mode: 'ffa', botDifficulty: 'regular', seed: 3, scenario: selectScenario('blackwater', 'ffa', 1) });
    const p = m.addPlayer({ id: 'me', name: 'Me', isBot: false, primary: 'kv7' });
    for (let i = 0; i < 30; i++) m.step(DT);
    m.drainEvents();
    p.move.pos.y += 5;
    p.move.vel.y = 0;
    p.move.onGround = false;
    // one long frame: the landing tick is followed by more ticks before the events are read
    for (let i = 0; i < 90; i++) m.step(DT);
    const land = m.drainEvents().find((e) => e.t === 'move' && e.id === 'me' && e.ev & MoveEvent.Land) as Extract<GameEvent, { t: 'move' }> | undefined;
    expect(land).toBeTruthy();
    expect(p.move.landSpeed).toBe(0); // the state's own value is already gone...
    expect(land!.ls).toBeGreaterThan(10); // ...the event still has it
  });
  it('bots fight on Dead Freight too', () => {
    const map = getMap('dead_freight');
    const m = new Match(map, { mapId: 'dead_freight', mode: 'tdm', botDifficulty: 'veteran', seed: 5, scenario: selectScenario('dead_freight', 'tdm', 1) });
    for (let i = 0; i < 8; i++) m.addPlayer({ id: 'b' + i, name: botName(i, 1), isBot: true, team: i % 2, primary: ['kv7', 'vx9', 'm12', 'sr3'][i % 4] });
    let kills = 0, shots = 0;
    for (let i = 0; i < 60 * 120; i++) {
      m.step(DT);
      for (const e of m.drainEvents()) {
        if (e.t === 'kill') kills++;
        if (e.t === 'shot') shots++;
      }
    }
    expect(shots).toBeGreaterThan(20);
    expect(kills).toBeGreaterThan(1);
  }, 90000);
  it('bots fight, kill and respawn in a TDM', () => {
    const map = getMap('blackwater');
    const m = new Match(map, { mapId: 'blackwater', mode: 'tdm', botDifficulty: 'veteran', seed: 42, scenario: selectScenario('blackwater', 'tdm', 1) });
    for (let i = 0; i < 8; i++) m.addPlayer({ id: 'b' + i, name: botName(i, 1), isBot: true, team: i % 2, primary: ['kv7', 'vx9', 'm12', 'sr3'][i % 4] });
    let kills = 0, shots = 0, spawns = 0;
    for (let i = 0; i < 60 * 90; i++) {
      m.step(DT);
      for (const e of m.drainEvents()) {
        if (e.t === 'kill') kills++;
        if (e.t === 'shot') shots++;
        if (e.t === 'spawn') spawns++;
      }
    }
    expect(shots).toBeGreaterThan(20);
    expect(kills).toBeGreaterThan(2);
    expect(spawns).toBeGreaterThan(8);
    expect(m.teamScore[0]! + m.teamScore[1]!).toBe(kills);
  }, 60000);
  it('ends a FFA at the score limit', () => {
    const map = getMap('blackwater');
    const m = new Match(map, { mapId: 'blackwater', mode: 'ffa', botDifficulty: 'elite', seed: 7, scenario: selectScenario('blackwater', 'ffa', 1), scoreLimit: 3 });
    for (let i = 0; i < 6; i++) m.addPlayer({ id: 'b' + i, name: 'B' + i, isBot: true, primary: 'vx9' });
    let ended = false;
    for (let i = 0; i < 60 * 240 && !ended; i++) {
      m.step(DT);
      for (const e of m.drainEvents()) if (e.t === 'end') ended = true;
    }
    expect(ended).toBe(true);
    expect(m.ranking()[0]!.stats.kills).toBeGreaterThanOrEqual(3);
  }, 60000);
});

describe('scenario director', () => {
  it('picks an operation for the map with two different factions', () => {
    for (let seed = 0; seed < 20; seed++) {
      const s = selectScenario('blackwater', 'tdm', seed);
      expect(s.operation.map).toBe('blackwater');
      expect(s.teamFactions[0]).not.toBe(s.teamFactions[1]);
      expect(FACTIONS[s.teamFactions[0]]).toBeDefined();
    }
    expect(OPERATIONS.length).toBeGreaterThanOrEqual(4);
  });
  it('content references are consistent (factions, maps, variants, modes)', () => {
    const ids = new Set<string>();
    for (const o of OPERATIONS) {
      expect(ids.has(o.id), `duplicate operation ${o.id}`).toBe(false);
      ids.add(o.id);
      expect(o.factions[0]).not.toBe(o.factions[1]);
      for (const f of o.factions) expect(FACTIONS[f], `${o.id}: faction ${f}`).toBeDefined();
      const entry = MAP_LIST.find((m) => m.id === o.map);
      expect(entry, `${o.id}: map ${o.map}`).toBeDefined();
      if (entry!.available) expect(getMap(o.map).variants[o.variant], `${o.id}: variant ${o.variant}`).toBeDefined();
      for (const m of o.modes) expect(MODES[m as keyof typeof MODES], `${o.id}: mode ${m}`).toBeDefined();
    }
    for (const f of Object.values(FACTIONS)) {
      for (const k of ['spawn', 'kill', 'death', 'win', 'lose', 'reload'] as const) expect(f.lines[k].length, `${f.id} lines.${k}`).toBeGreaterThan(0);
    }
  });
  it('bot callsigns do not repeat within a full lobby', () => {
    for (let seed = 0; seed < 50; seed++) {
      const names = Array.from({ length: 11 }, (_, i) => botName(i, seed));
      expect(new Set(names).size).toBe(names.length);
    }
    const taken = new Set(['Holm']);
    for (let i = 0; i < 40; i++) expect(botName(i, 3, taken)).not.toBe('Holm');
  });
});

describe('progression', () => {
  it('applies a match and levels up', () => {
    const p = newProfile('Test');
    refreshChallenges(p, new Date('2026-12-18'));
    expect(p.challenges.filter((c) => c.kind === 'daily').length).toBe(3);
    const report = applyMatch(p, {
      mode: 'tdm', map: 'blackwater', operation: 'low_tide', faction: 'mis', outcome: 'win', duration: 600,
      stats: { ...newStats(), kills: 20, deaths: 5, assists: 4, score: 4000, bestStreak: 6, headshots: 6, shots: 300, hits: 120, damage: 2600, longest: 45, slideKills: 2, medals: { headshot: 6, double: 2 }, xp: 4000, xpBy: { combat: 2650, medals: 600, finish: 250, win: 500 }, weaponKills: { kv7: 20 }, weaponXp: { kv7: 3000 } },
    }, new Date('2026-12-18'))!;
    expect(report.levelAfter).toBeGreaterThan(1);
    expect(p.credits).toBeGreaterThan(500);
    expect(p.mastery.kv7!.level).toBeGreaterThan(1);
    expect(xpForLevel(1)).toBeGreaterThan(0);
  });
  it('shop rejects unaffordable or earn-only items', () => {
    const p = newProfile();
    expect(buyCosmetic(p, 'camo_gold').ok).toBe(false);
    p.credits = 99999;
    expect(buyCosmetic(p, 'camo_carbon').ok).toBe(true);
    expect(buyCosmetic(p, 'camo_carbon').ok).toBe(false);
  });
});

describe('net protocol', () => {
  it('sanitizes malicious input', () => {
    expect(sanitizeInput(null)).toBeNull();
    expect(sanitizeInput({ s: 1, f: 'x' })).toBeNull();
    const i = sanitizeInput({ s: 3, f: 999, r: -999, y: 1, p: 99999, b: 0xfffff, w: 7 })!;
    expect(i.f).toBe(100);
    expect(i.r).toBe(-100);
    expect(i.p).toBe(14500);
    expect(i.b).toBe(BTN_MASK); // unknown bits are dropped, every real button stays
    expect(i.w).toBe(0);
  });
  it('mode table is complete', () => {
    expect(Object.keys(MODES)).toEqual(['br', 'sv', 'nw', 'tdm', 'ffa', 'kc', 'dom', 'koth', 'ctf', 'sd', 'ph', 'training']);
  });
});

describe('network relevance (anti-ESP)', () => {
  const setup = () => {
    const m = new Match(getMap('blackwater'), { mapId: 'blackwater', mode: 'tdm', seed: 3, scenario: selectScenario('blackwater', 'tdm', 1) });
    const a = m.addPlayer({ id: 'A', name: 'A', team: 0 });
    const b = m.addPlayer({ id: 'B', name: 'B', team: 1 });
    const c = m.addPlayer({ id: 'C', name: 'C', team: 0 });
    for (const p of [a, b, c]) {
      p.alive = true;
      p.yaw = 0;
      p.move.vel.x = p.move.vel.y = p.move.vel.z = 0;
    }
    const place = (p: typeof a, x: number, y: number, z: number) => {
      p.move.pos.x = x;
      p.move.pos.y = y;
      p.move.pos.z = z;
    };
    return { m, a, b, c, place, rel: new RelevanceTracker(m) };
  };
  it('withholds an enemy behind the deck, sends one in the open', () => {
    const { m, a, b, place, rel } = setup();
    place(a, -30, -5.9, 0); // cargo hold
    place(b, -10, 0.05, 0); // main deck above
    expect(rel.visibleTo(a).has('B')).toBe(false);
    m.time += 1; // past the linger window
    place(a, -40, 0.05, 12); // port walkway, clear lane
    place(b, -22, 0.05, 12);
    expect(rel.visibleTo(a).has('B')).toBe(true);
  });
  it('always sends self, teammates and nearby players; relevance lingers briefly', () => {
    const { m, a, b, c, place, rel } = setup();
    place(a, -30, -5.9, 0);
    place(c, 40, 0.05, -12); // teammate far away
    place(b, -10, 0.05, 0);
    let vis = rel.visibleTo(a);
    expect(vis.has('A') && vis.has('C')).toBe(true);
    place(b, -34, -5.9, 3); // within 10 m in the hold
    expect(rel.visibleTo(a).has('B')).toBe(true);
    place(b, -10, 0.05, 0); // gone behind the deck again
    m.time += 0.3;
    expect(rel.visibleTo(a).has('B')).toBe(true); // linger
    m.time += 0.5;
    vis = rel.visibleTo(a);
    expect(vis.has('B')).toBe(false);
  });
  it('filters positional events for withheld players', () => {
    const { a, b, place, rel } = setup();
    place(a, -30, -5.9, 0);
    place(b, -10, 0.05, 0);
    const vis = rel.visibleTo(a);
    const origin = { x: -10, y: 1.6, z: 0 };
    const ev = rel.filterEvents(a, [
      { t: 'shot', id: 'B', w: 'kv7', o: origin, e: [], imp: [], sup: true },
      { t: 'shot', id: 'B', w: 'kv7', o: origin, e: [], imp: [], sup: false },
      { t: 'reload', id: 'B' },
      { t: 'hit', a: 'B', v: 'C', dmg: 20, zone: 'torso', hp: 80, from: origin },
      { t: 'xp', id: 'B', amount: 50, reason: 'x', src: 'combat' },
    ] as GameEvent[], vis);
    expect(ev.filter((e) => e.t === 'shot').length).toBe(1); // only the loud one
    expect(ev.some((e) => e.t === 'reload' || e.t === 'xp')).toBe(false);
    const hit = ev.find((e) => e.t === 'hit') as Extract<GameEvent, { t: 'hit' }>;
    expect(hit.from).not.toEqual(origin); // attacker position stripped
  });
});

describe('adaptive render resolution', () => {
  // quality.ts only touches browser globals inside detectDevice(), so it is safe to import here
  const load = () => import('../../apps/game-client/src/engine/quality');
  const iphone = { cssWidth: 844, cssHeight: 390, dpr: 3, software: false, userScale: 1 };

  it('never renders a phone below the sharpness floor and never above native', async () => {
    const { QUALITY, QUALITY_IDS, resolveDensity } = await load();
    for (const id of QUALITY_IDS) {
      const d = resolveDensity(QUALITY[id], iphone);
      expect(d.target).toBeGreaterThanOrEqual(QUALITY[id].minDensity - 1e-9);
      expect(d.target).toBeLessThanOrEqual(3);
      expect(d.floor).toBeGreaterThanOrEqual(QUALITY[id].minDensity - 1e-9);
    }
    // the old 'low' profile rendered this phone at 0.8 px per CSS px (27 % linear); every profile is now >= 1.25
    expect(resolveDensity(QUALITY['mobile-balanced'], iphone).target).toBeGreaterThanOrEqual(1.5);
    expect(resolveDensity(QUALITY['pc-performance'], iphone).target).toBeGreaterThan(1.6);
    expect(resolveDensity(QUALITY['mobile-high'], iphone).target).toBeGreaterThanOrEqual(2);
    expect(resolveDensity(QUALITY['pc-ultra'], iphone).target).toBe(3);
  });

  it('keeps standard-DPR desktops at native resolution and respects the pixel budget on big screens', async () => {
    const { QUALITY, resolveDensity } = await load();
    const desk = { cssWidth: 1920, cssHeight: 1080, dpr: 1, software: false, userScale: 1 };
    for (const q of Object.values(QUALITY)) expect(resolveDensity(q, desk).target).toBe(1);
    const retina = { cssWidth: 1512, cssHeight: 945, dpr: 2, software: false, userScale: 1 };
    const perf = resolveDensity(QUALITY['pc-performance'], retina);
    expect(perf.target).toBeGreaterThanOrEqual(1.25);
    expect(perf.target).toBeLessThanOrEqual(2);
  });

  it('only the software rasteriser may go below native, and old profile ids migrate', async () => {
    const { QUALITY, resolveDensity, migrateQualityId } = await load();
    const sw = resolveDensity(QUALITY['pc-high'], { cssWidth: 1280, cssHeight: 720, dpr: 1, software: true, userScale: 1 });
    expect(sw.target).toBeLessThan(1);
    expect(migrateQualityId('potato')).toBe('pc-performance');
    expect(migrateQualityId('performance', true)).toBe('mobile-balanced');
    expect(migrateQualityId('medium')).toBe('competitive');
    expect(migrateQualityId('high', true)).toBe('mobile-high');
    expect(migrateQualityId('ultra')).toBe('pc-ultra');
    expect(migrateQualityId('mobile-high')).toBe('mobile-high');
  });

  it('six profiles, each fallback chain ends without cycles, mobile profiles stay sharp', async () => {
    const { QUALITY, QUALITY_IDS } = await load();
    expect(QUALITY_IDS.length).toBe(6);
    for (const id of QUALITY_IDS) {
      expect(QUALITY[id].id).toBe(id);
      const seen = new Set<string>();
      for (let q: string | null = id; q; q = QUALITY[q as typeof id].fallback) {
        expect(seen.has(q)).toBe(false);
        seen.add(q);
      }
      if (QUALITY[id].family === 'mobile') expect(QUALITY[id].minDensity).toBeGreaterThanOrEqual(1.5);
    }
  });
});

describe('prone and melee', () => {
  it('goes prone, crawls slowly, and stands up on release or jump', () => {
    const w = flatWorld();
    const s = createMoveState({ x: 0, y: 0, z: 0 });
    s.onGround = true;
    const inp = { ...emptyInput(), fwd: 1, prone: true };
    for (let i = 0; i < 120; i++) stepMovement(s, inp, DT, w);
    expect(s.stance).toBe(Stance.Prone);
    expect(s.height).toBeLessThan(0.7);
    const crawl = Math.hypot(s.vel.x, s.vel.z);
    expect(crawl).toBeGreaterThan(0.8);
    expect(crawl).toBeLessThan(1.3);
    // sprint is ignored while prone, jump does not leave the ground but stands up
    inp.sprint = true;
    stepMovement(s, inp, DT, w);
    expect(s.sprinting).toBe(false);
    inp.jump = true;
    stepMovement(s, inp, DT, w);
    expect(s.stance).toBe(Stance.Stand);
    expect(s.vel.y).toBeLessThanOrEqual(0);
    // releasing prone with crouch held ends in a crouch
    inp.jump = false;
    inp.sprint = false;
    inp.prone = true;
    stepMovement(s, inp, DT, w);
    expect(s.stance).toBe(Stance.Prone);
    inp.prone = false;
    inp.crouch = true;
    stepMovement(s, inp, DT, w);
    expect(s.stance).toBe(Stance.Crouch);
  });
  it('stays prone under a low ceiling', () => {
    const w = flatWorld();
    w.add(makeBox(-2, 1.0, -2, 2, 2, 2, 'concrete'));
    const s = createMoveState({ x: 0, y: 0, z: 0 });
    s.onGround = true;
    s.stance = Stance.Prone;
    s.height = 0.62;
    stepMovement(s, { ...emptyInput(), prone: false }, DT, w);
    expect(s.stance).toBe(Stance.Prone);
  });
  it('melee strikes an enemy in front, kills from behind, misses through a wall', () => {
    const map = getMap('blackwater');
    const m = new Match(map, { mapId: 'blackwater', mode: 'tdm', botDifficulty: 'regular', seed: 3, scenario: selectScenario('blackwater', 'tdm', 1) });
    const a = m.addPlayer({ id: 'a', name: 'A', isBot: false, team: 0 });
    const v = m.addPlayer({ id: 'v', name: 'V', isBot: false, team: 1 });
    m.step(DT);
    for (const p of [a, v]) {
      p.alive = true;
      p.hp = 100;
      p.protectUntil = 0;
      p.equipEnd = 0;
    }
    const w = flatWorld();
    (m as unknown as { world: CollisionWorld }).world = w;
    a.move = createMoveState({ x: 0, y: 0, z: 0 });
    v.move = createMoveState({ x: 0, y: 0, z: 1.5 });
    a.move.onGround = v.move.onGround = true;
    v.yaw = Math.PI; // facing the attacker
    const strike = () => {
      m.stepPlayer(a, { ...emptyInput(), yaw: 0, fire: false, reload: false, slot: 0, seq: 1, melee: true }, DT);
      m.stepPlayer(a, { ...emptyInput(), yaw: 0, fire: false, reload: false, slot: 0, seq: 2, melee: false }, DT);
    };
    strike();
    expect(v.hp).toBe(45);
    // still on cooldown: a second press right away does nothing
    strike();
    expect(v.hp).toBe(45);
    // from behind: one strike kills
    (m as unknown as { time: number }).time += 1;
    v.hp = 100;
    v.yaw = 0; // looking away
    strike();
    expect(v.alive).toBe(false);
    const evs = m.drainEvents();
    expect(evs.some((e) => e.t === 'kill' && e.w === 'melee')).toBe(true);
    // a wall between them blocks the strike
    v.alive = true;
    v.hp = 100;
    v.yaw = Math.PI;
    w.add(makeBox(-1, 0, 0.7, 1, 3, 0.8, 'metal'));
    (m as unknown as { time: number }).time += 1;
    strike();
    expect(v.hp).toBe(100);
  });
});
