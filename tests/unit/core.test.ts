import { describe, expect, it } from 'vitest';
import {
  CollisionWorld, makeBox, createMoveState, stepMovement, emptyInput, Stance, MoveEvent,
  WEAPONS, damageAt, shotsToKill, ttkMs, applyAttachments,
  getMap, buildCollision, NavGrid, Match, selectScenario, newProfile, applyMatch, refreshChallenges,
  traceShot, rayPlayer, sanitizeInput, PLAYER_RADIUS, STAND_HEIGHT, OPERATIONS, FACTIONS, botName,
  buyCosmetic, xpForLevel, MODES, MAP_LIST,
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

describe('match simulation', () => {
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
      mode: 'tdm', map: 'blackwater', operation: 'low_tide', faction: 'mis', won: true, draw: false, duration: 600,
      stats: { kills: 20, deaths: 5, assists: 4, score: 4000, streak: 0, bestStreak: 6, headshots: 6, shots: 300, hits: 120, damage: 2600, deathsSinceKill: 0, longest: 45, slideKills: 2, medals: { headshot: 6, double: 2 }, xp: 4000, captures: 0, confirms: 0 },
      weaponKills: { kv7: 20 }, weaponXp: { kv7: 3000 },
    }, new Date('2026-12-18'));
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
    const i = sanitizeInput({ s: 3, f: 999, r: -999, y: 1, p: 99999, b: 255, w: 7 })!;
    expect(i.f).toBe(100);
    expect(i.r).toBe(-100);
    expect(i.p).toBe(14500);
    expect(i.b).toBe(63);
    expect(i.w).toBe(0);
  });
  it('mode table is complete', () => {
    expect(Object.keys(MODES)).toEqual(['tdm', 'ffa', 'kc', 'dom', 'training']);
  });
});
