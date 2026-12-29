/**
 * Whole matches, from the first second to the result: every mode on every arena, fought out by bots as the game fills it up. A match has to end,
 * by points or by time, with a winner that fits the points; nobody falls out of the world, hangs somewhere for long, or stays dead.
 */
import { describe, expect, it } from 'vitest';
import { getMap, Match, MODES, outcomeOf, selectScenario, type ModeId } from '@frontline/game-core';

const STEP = 1 / 60, MAPS = ['blackwater', 'dead_freight', 'deepwater', 'high_stakes', 'sunfall', 'cold_storage', 'last_train', 'final_cut', 'paper_wings', 'skyhook'] as const, PLAYED: ModeId[] = ['tdm', 'ffa', 'kc', 'dom', 'koth', 'ctf'];

/** One match, and everything that must not happen in it. */
function whole(mapId: string, mode: ModeId, seed: number, turn = 0) {
  const map = getMap(mapId), def = MODES[mode], count = def.defaultBots + 1;
  const m = new Match(map, { mapId, mode, botDifficulty: 'regular', seed, scenario: selectScenario(mapId, mode, seed) });
  for (let i = 0; i < count; i++) m.addPlayer({ id: `b${i}`, name: `B${i}`, team: def.teams ? i % 2 : i, isBot: true, difficulty: 'regular', primary: ['kv7', 'vx9', 'm12', 'sr3', 'lr50'][(i + seed * turn) % 5]!, secondary: 'p9' });
  const bad: string[] = [], seen = new Map([...m.players.values()].map((p) => [p.id, { x: 0, y: 0, z: 0, since: 0, dead: 0 }]));
  const took = [0, 0];
  let quiet = 0, last = 0, stuck = 0, ends = 0, steps = 0;
  const { min, max } = map.bounds;
  while (!m.ended && m.time < def.timeLimit + 5) {
    m.step(STEP);
    steps++;
    for (const e of m.drainEvents()) {
      if (e.t === 'end') ends++;
      if (e.t === 'flag' && e.how === 'taken') took[1 - e.team]!++;
      if (e.t === 'kill') (quiet = Math.max(quiet, m.time - last)), (last = m.time);
    }
    if (steps % 30) continue;
    for (const p of m.players.values()) {
      const s = seen.get(p.id)!, q = p.move.pos;
      if (![q.x, q.y, q.z, p.yaw, p.pitch, p.hp].every(Number.isFinite)) bad.push(`${p.id}: not a number at ${m.time.toFixed(0)} s`);
      if (!p.alive) {
        s.dead += 0.5;
        if (s.dead > def.respawnDelay + 6) (bad.push(`${p.id} stays dead at ${m.time.toFixed(0)} s`), (s.dead = 0));
        s.since = m.time;
        continue;
      }
      s.dead = 0;
      // (whoever rides through the tunnel is where the train is)
      if (m.machines?.aboard(q)) {
        Object.assign(s, { x: q.x, y: q.y, z: q.z, since: m.time });
        continue;
      }
      if (q.x < min.x || q.x > max.x || q.z < min.z || q.z > max.z || q.y < Math.min(min.y - 1, map.killY)) bad.push(`${p.id} outside at ${q.x.toFixed(1)}, ${q.y.toFixed(1)}, ${q.z.toFixed(1)}`);
      // (up and down in a hoist is on the way too)
      if (Math.hypot(q.x - s.x, q.y - s.y, q.z - s.z) > 1.5) Object.assign(s, { x: q.x, y: q.y, z: q.z, since: m.time });
      // (whoever holds a hill stands in it as long as it counts)
      else if (m.time - s.since > (mode === 'koth' ? 62 : 30)) (stuck++, bad.push(`${p.id} in one place for 30 s at ${q.x.toFixed(1)}, ${q.y.toFixed(1)}, ${q.z.toFixed(1)}`), (s.since = m.time));
    }
  }
  return { m, def, bad, quiet: Math.max(quiet, m.time - last), stuck, ends, took };
}

describe('whole matches', () => {
  for (const mapId of MAPS) for (const mode of PLAYED) it(`${mapId}, ${mode}: ends with a result that fits, and nobody is lost on the way`, () => {
    const { m, def, bad, quiet, ends, took } = whole(mapId, mode, 11), rank = m.ranking(), score = m.teamScore, text = `${m.time.toFixed(0)} s, ${def.teams ? score.join(':') : rank[0]!.stats.kills}, longest quiet ${quiet.toFixed(0)} s`;
    if (process.env.SAY) console.log(mapId, mode, text, bad.slice(0, 4));
    expect(bad, text).toEqual([]);
    expect(m.ended, text).toBe(true);
    expect(ends, 'said once').toBe(1);
    expect(quiet, text).toBeLessThan(75);
    if (def.teams) {
      expect(m.winner, text).toBe(score[0] === score[1] ? -1 : score[0]! > score[1]! ? 0 : 1);
      // both sides have a hand in it
      // (three captures end a match: it may be over before the others have got to a flag, but not twice)
      const hand = mode === 'ctf' ? took : score;
      if (mode === 'ctf' && Math.min(...hand) === 0) whole(mapId, mode, 12).took.forEach((n, i) => (hand[i]! += n));
      expect(Math.min(...hand), text).toBeGreaterThan(0);
    } else expect(m.winnerId, text).toBe(rank[0]!.id);
    // everybody gets a result, and it is the right one
    rank.forEach((p, i) => {
      const r = m.result(p.id)!;
      expect(r.outcome).toBe(outcomeOf(def.teams, m.winner, p.team, i + 1, rank.length));
      expect(r.stats.xp).toBeGreaterThan(0);
    });
    // and after it nothing counts any more
    const was = JSON.stringify([score, rank.map((p) => p.stats.kills)]);
    for (let i = 0; i < 120; i++) m.step(STEP);
    expect(JSON.stringify([m.teamScore, rank.map((p) => p.stats.kills)])).toBe(was);
  }, 120000);

  // Each of these hung once for as long as the match went on: past a ladder within reach of it, and on the deck above the next step of the way.
  for (const [mapId, mode, seed, what] of [['dead_freight', 'tdm', 10, 'the ladder of a mast beside the way'], ['blackwater', 'dom', 1, 'a deck above the way']] as const)
    it(`${mapId}, ${mode}, seed ${seed}: ${what} holds nobody`, () => expect(whole(mapId, mode, seed, 1).bad).toEqual([]), 120000);
});
