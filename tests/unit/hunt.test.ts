import { writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { disguises, HUNT, Match, getMap, selectScenario, thingSize, type PlayerState } from '../../packages/game-core/src/index.js';

const IDS = ['blackwater', 'dead_freight', 'deepwater', 'high_stakes', 'sunfall', 'cold_storage', 'last_train', 'final_cut', 'paper_wings', 'skyhook'];

const DT = 1 / 60;
const match = (map: string, seed = 7, n = 12): Match => {
  const m = new Match(getMap(map), { mapId: map, mode: 'ph', botDifficulty: 'regular', seed, scenario: selectScenario(map, 'ph', seed) } as never);
  m.authority = true;
  for (let i = 0; i < n; i++) m.addPlayer({ id: `b${i}`, name: `b${i}`, isBot: true, difficulty: 'regular' });
  m.open();
  return m;
};
const out: string[] = [];
const say = (s: string): void => {
  out.push(s);
  if (process.env.LIST) writeFileSync(process.env.LIST, out.join('\n'));
};

describe('prop hunt', () => {
  it('every map has things to be', () => {
    for (const id of IDS) {
      const d = disguises(getMap(id));
      say(`${id} ${d.length}: ${d.map((x) => `${x.id.slice(3, 22)}x${x.n}/${x.gait[0]}${x.hp}`).join(' ')}`);
      expect(d.length, id).toBeGreaterThan(9);
    }
  });
  const wins = [0, 0];
  it.each(IDS.map((id, i) => [id, i + 1] as const))('bots play it to the end on %s', (map, seed) => {
    const m = match(map, seed), rounds: string[] = [];
    let found = 0, wrong = 0, whistles = 0;
    while (!m.ended && m.time < 900) {
      m.step(DT);
      for (const e of m.drainEvents()) {
        if (e.t === 'found' && !e.copy) found++;
        if (e.t === 'innocent') wrong++;
        // (finding is no fight: no headshot of a wardrobe, no first blood)
        if (e.t === 'kill') expect(e.hs || e.medals.length > 0).toBe(false);
        if (e.t === 'whistle') whistles++;
        if (e.t === 'hunt' && e.phase === 'over') wins[e.winner === m.hunt!.state.hide ? 0 : 1]!++, rounds.push(`${e.why} ${m.hunt!.state.left}/${m.hunt!.state.of}`);
      }
    }
    for (const p of m.players.values()) expect(p.move.pos.y, p.id).toBeGreaterThan(m.map.killY);
    say(`${map}: found ${found} wrong ${wrong} whistles ${whistles} ${m.time.toFixed(0)}s score ${m.teamScore}; ${rounds.join(', ')}`);
    expect(m.ended).toBe(true);
    expect(found).toBeGreaterThan(3);
  }, 240000);
  it('and neither side wins them all', () => {
    say(`hidden/hunters ${wins}`);
    expect(Math.min(...wins) / (wins[0]! + wins[1]!)).toBeGreaterThan(0.2);
  });
  it('a thing has the size it looks, and the hunter pays for a wrong shot', () => {
    const m = match('blackwater', 3, 2), h = m.hunt!, [a, b] = [...m.players.values()] as PlayerState[];
    const hid = h.hides(a!) ? a! : b!, seek = hid === a ? b! : a!, s = h.shape(hid.id)!;
    const t: never[] = [];
    (m as never as { hitTargets(p: unknown): never[] }).hitTargets(seek).forEach((x) => t.push(x));
    expect((t[0] as { thing: { y: number } }).thing.y).toBeCloseTo(thingSize(h.what(s)).y);
    h.state.phase = 'hunt';
    h.innocent(seek, seek.move.pos);
    expect(seek.hp).toBe(100 - HUNT.cost);
    // the hunters are told of nobody they cannot know of
    expect(h.known(seek, new Set()).shapes).toHaveLength(0);
    expect(h.known(hid, new Set()).shapes).toHaveLength(1);
  });
});
