import { describe, expect, it } from 'vitest';
import { auditFlow, getMap } from '@frontline/game-core';

// The walkability audit drives the real movement code along every designed route, over every
// staircase and ladder, and checks every spawn (documentation/MAP_FLOW_AUDIT.md). These maps
// must stay clean: a change that blocks a route, a stair or a spawn fails here.
describe('map flow (simulated player movement)', () => {
  for (const id of ['blackwater', 'dead_freight', 'deepwater', 'high_stakes', 'sunfall', 'cold_storage', 'last_train', 'final_cut', 'paper_wings', 'skyhook']) {
    it(`${id}: every route, stair, ladder and spawn passes`, () => {
      const r = auditFlow(getMap(id));
      expect(r.errors).toEqual([]);
      expect(r.warnings).toEqual([]);
      expect(r.routes.length).toBeGreaterThanOrEqual(13);
      expect(r.routes.filter((x) => x.route.tier === 'primary').every((x) => x.ok)).toBe(true);
      expect(r.spawns.filter((s) => s.seenByEnemySpawns > 0)).toEqual([]);
      expect(r.firstContact).toBeGreaterThan(5);
    });
  }
  it('meridian_island: stairs and ladders work for a walking player', () => {
    const r = auditFlow(getMap('meridian_island'));
    expect(r.stairs.filter((s) => s.issue).map((s) => `${s.stair.x},${s.stair.z}: ${s.issue}`)).toEqual([]);
    expect(r.ladders.filter((l) => !l.up || !l.down).map((l) => `${l.at.x},${l.at.z}`)).toEqual([]);
  });
});
