import { describe, expect, it } from 'vitest';
import { Match, NavGrid, buildCollision, getMap, hasNav, provideNav, selectScenario } from '../../packages/game-core/src/index.js';

describe('nav grid built outside the match', () => {
  it('a restored grid finds the same paths as the built one', () => {
    const map = getMap('dead_freight');
    const world = buildCollision(map);
    const a = new NavGrid(world, map);
    const b = new NavGrid(world, map, undefined, structuredClone(a.toData()));
    const s = map.spawns.filter((p) => p.team === 0), t = map.spawns.filter((p) => p.team === 1);
    for (let i = 0; i < Math.min(s.length, t.length); i++) {
      const pa = a.findPath(a.nearest(s[i]!.pos), a.nearest(t[i]!.pos));
      const pb = b.findPath(b.nearest(s[i]!.pos), b.nearest(t[i]!.pos));
      expect(pa).not.toBeNull();
      expect(pb).toEqual(pa);
      expect(b.smooth(pb!)).toEqual(a.smooth(pa!));
    }
  });

  it('bots wait without freezing the match, then move once the grid arrives', () => {
    const map = getMap('meridian_island');
    expect(hasNav(map.id)).toBe(false);
    provideNav(map.id, null);
    const m = new Match(map, { mapId: map.id, mode: 'tdm', botDifficulty: 'veteran', seed: 5, scenario: selectScenario(map.id, 'tdm', 1) });
    for (let i = 0; i < 4; i++) m.addPlayer({ id: 'b' + i, name: 'b' + i, isBot: true, team: i % 2 });
    const t0 = process.cpuUsage();
    for (let i = 0; i < 120; i++) m.step(1 / 60);
    expect(process.cpuUsage(t0).user / 1000).toBeLessThan(1500);
    expect(m.navReady).toBe(false);
    const at = [...m.players.values()].map((p) => ({ ...p.move.pos }));
    provideNav(map.id, new NavGrid(m.world, map).toData());
    expect(m.navReady).toBe(true);
    for (let i = 0; i < 600; i++) m.step(1 / 60);
    const moved = [...m.players.values()].filter((p, i) => Math.hypot(p.move.pos.x - at[i]!.x, p.move.pos.z - at[i]!.z) > 5);
    expect(moved.length).toBeGreaterThan(0);
  }, 60000);
});
