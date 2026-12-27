/** How bots fight: cover, parts in a team, aim with a delay like eyes and hands, and the ladder of difficulties. */
import { describe, expect, it } from 'vitest';
import { CollisionWorld, getMap, makeBox, Match, NavGrid, selectScenario, yawTo, type DifficultyId, type MapDef, type PlayerState } from '@frontline/game-core';

const STEP = 1 / 60;

/** A plain of 60 × 60 m with what is put on it; the people stand where they are told. */
function field(boxes: ReturnType<typeof makeBox>[], people: { id: string; team: number; x: number; z: number; bot?: DifficultyId }[]) {
  const base = getMap('blackwater'), floor = makeBox(-30, -1, -30, 30, 0, 30, 'concrete');
  const map = { ...base, id: `field${Math.random()}`, boxes: [floor, ...boxes], bounds: { min: { x: -30, y: -5, z: -30 }, max: { x: 30, y: 20, z: 30 } } } as unknown as MapDef;
  const m = new Match(base, { mapId: 'blackwater', mode: 'tdm', botDifficulty: 'elite', seed: 5, scenario: selectScenario('blackwater', 'tdm', 1) });
  const w = new CollisionWorld();
  for (const b of [floor, ...boxes]) w.add(b);
  Object.assign(m, { world: w, navGrid: new NavGrid(w, map) });
  const by = new Map<string, PlayerState>();
  for (const q of people) by.set(q.id, m.addPlayer({ id: q.id, name: q.id, team: q.team, isBot: !!q.bot, difficulty: q.bot, primary: 'kv7', secondary: 'p9' }));
  for (let i = 0; i < 300 && ![...by.values()].every((p) => p.alive); i++) m.step(STEP);
  for (const q of people) {
    const p = by.get(q.id)!;
    Object.assign(p.move.pos, { x: q.x, y: 0.001, z: q.z });
    Object.assign(p.move.vel, { x: 0, y: 0, z: 0 });
    p.move.onGround = true;
    p.protectUntil = 0;
    p.hp = 100;
    const foe = people.find((o) => o.team !== q.team)!;
    p.yaw = p.input.yaw = yawTo({ x: q.x, y: 0, z: q.z }, { x: foe.x, y: 0, z: foe.z });
    m.bots.get(q.id)?.onSpawn(m, p);
  }
  m.drainEvents();
  return { m, by, brain: (id: string) => m.bots.get(id)! };
}
const look = (p: PlayerState, at: PlayerState) => { p.yaw = p.input.yaw = yawTo(p.move.pos, at.move.pos); };

describe('bots', () => {
  it('an empty weapon is loaded out of sight, and then they look out again; a recruit does not think of it', () => {
    const run = (level: DifficultyId) => {
      let hidden = 0, loading = 0, peeked = 0;
      for (let r = 0; r < 8; r++) {
        const walls = [makeBox(-4, 0, -0.3, -1, 2.4, 0.3, 'concrete'), makeBox(2, 0, 1, 5, 2.4, 1.6, 'concrete')];
        const { m, by, brain } = field(walls, [{ id: `bot${r}`, team: 0, x: 0.5, z: -3, bot: level }, { id: 'man', team: 1, x: 0, z: 20 }]);
        const bot = by.get(`bot${r}`)!, man = by.get('man')!;
        bot.weapons[0]!.mag = 2;
        for (let i = 0; i < 60 * 10; i++) {
          man.hp = 100;
          look(man, bot);
          m.step(STEP);
          if (bot.weapons[0]!.reloading) {
            loading++;
            if (!m.los(m.eyePos(man), { x: bot.move.pos.x, y: bot.move.pos.y + bot.move.height * 0.6, z: bot.move.pos.z })) hidden++;
          }
          if (brain(bot.id).doing === 'peek') peeked++;
        }
      }
      return { share: hidden / Math.max(1, loading), loading, peeked };
    };
    const elite = run('elite'), recruit = run('recruit'), text = JSON.stringify({ elite, recruit });
    expect(elite.loading, text).toBeGreaterThan(200);
    // (the way there is part of the loading, so it is never all of it)
    expect(elite.share, text).toBeGreaterThan(0.45);
    expect(elite.share, text).toBeGreaterThan(recruit.share + 0.25);
    expect(elite.peeked, text).toBeGreaterThan(100);
  });

  it('three who know of the same enemy do three different things', () => {
    const { m, by, brain } = field([makeBox(-3, 0, 9.5, 3, 2.6, 10, 'concrete')], [
      { id: 'a', team: 0, x: -2, z: -8, bot: 'specialist' }, { id: 'b', team: 0, x: 1, z: -9, bot: 'specialist' }, { id: 'c', team: 0, x: 4, z: -10, bot: 'specialist' },
      { id: 'man', team: 1, x: 0, z: 13 },
    ]);
    for (const id of ['a', 'b', 'c']) { brain(id).hear('man', by.get('man')!.move.pos, m.time); brain(id).target = 'man'; }
    const parts = new Set<string>();
    for (let i = 0; i < 20; i++) {
      m.step(STEP);
      for (const id of ['a', 'b', 'c']) parts.add(brain(id).doing);
    }
    expect(parts.has('hold')).toBe(true);
    expect(parts.has('left')).toBe(true);
    expect(parts.has('right')).toBe(true);
  });

  it('nobody shoots a mate in the back', () => {
    const { m, by } = field([], [{ id: 'a', team: 0, x: 0, z: -10, bot: 'veteran' }, { id: 'mate', team: 0, x: 0, z: -6 }, { id: 'man', team: 1, x: 0, z: 12 }]);
    const a = by.get('a')!, mate = by.get('mate')!, man = by.get('man')!;
    let near = 0;
    for (let i = 0; i < 240; i++) {
      // the mate stays exactly in between, whatever the other does
      Object.assign(mate.move.pos, { x: a.move.pos.x + (man.move.pos.x - a.move.pos.x) * 0.15, y: 0.001, z: a.move.pos.z + (man.move.pos.z - a.move.pos.z) * 0.15 });
      m.step(STEP);
      for (const e of m.drainEvents()) if (e.t === 'shot' && e.id === 'a' && Math.hypot(e.e[0]!.x - mate.move.pos.x, e.e[0]!.z - mate.move.pos.z) < 0.6) near++;
    }
    expect(near).toBe(0);
  });

  it('whoever turns on their heel is lost for a moment, and found again', () => {
    const { m, by } = field([], [{ id: 'a', team: 0, x: 0, z: -12, bot: 'veteran' }, { id: 'man', team: 1, x: 0, z: 12 }]);
    const a = by.get('a')!, man = by.get('man')!;
    // (held in place and without rounds: only the aim is looked at)
    const off = (dir: number) => {
      Object.assign(a.move.pos, { x: 0, y: 0.001, z: -12 });
      a.weapons[0]!.nextFire = Infinity;
      man.hp = a.hp = 100;
      man.move.vel.x = dir * 5;
      man.move.pos.x += dir * 5 * STEP;
      m.step(STEP);
      return Math.abs(Math.sin(a.yaw - yawTo(m.eyePos(a), man.move.pos))) * 24;
    };
    let steady = 0, turned = 0, later = 0;
    for (let r = 0; r < 6; r++) {
      for (let i = 0; i < 90; i++) { const o = off(1); if (i > 60) steady += o / (29 * 6); }
      for (let i = 0; i < 90; i++) { const o = off(-1); if (i > 5 && i < 25) turned += o / (19 * 6); else if (i > 60) later += o / (29 * 6); }
    }
    const text = `on track ${steady.toFixed(2)} m, after the turn ${turned.toFixed(2)} m, then ${later.toFixed(2)} m`;
    expect(turned, text).toBeGreaterThan(steady * 1.5);
    expect(turned, text).toBeGreaterThan(later * 1.5);
    expect(steady, text).toBeLessThan(1);
  });

  it('every difficulty beats the one below it', () => {
    const LEVELS: DifficultyId[] = ['recruit', 'regular', 'veteran', 'elite', 'specialist'];
    for (let l = 1; l < LEVELS.length; l++) {
      const kills = [0, 0];
      for (const seed of [1, 2]) {
        const m = new Match(getMap('dead_freight'), { mapId: 'dead_freight', mode: 'tdm', botDifficulty: 'regular', seed, scoreLimit: 9999, timeLimit: 999, scenario: selectScenario('dead_freight', 'tdm', seed) });
        for (let i = 0; i < 10; i++) m.addPlayer({ id: `b${i}`, name: `b${i}`, team: i % 2, isBot: true, difficulty: LEVELS[l - ((i + seed) % 2)]!, primary: 'kv7', secondary: 'p9' });
        for (let i = 0; i < 60 * 60; i++) m.step(STEP);
        for (const p of m.players.values()) kills[p.difficulty === LEVELS[l] ? 0 : 1]! += p.stats.kills;
      }
      expect(kills[0], `${LEVELS[l]} against ${LEVELS[l - 1]}: ${kills}`).toBeGreaterThan(kills[1]!);
    }
  }, 60_000);
});
