/**
 * How bots fight: whole matches without a picture, one team with the bots of the source tree, the other with those of `--other <core/src/index.ts>`
 * (or the same). npx tsx tools/bots/measure.ts [--maps a,b] [--level veteran] [--other-level regular] [--secs 180] [--seeds 1,2] [--other path]
 */
import { getMap, Match, selectScenario, type DifficultyId, type PlayerState } from '@frontline/game-core';
import * as core from '@frontline/game-core';

const arg = (n: string, d: string) => { const i = process.argv.indexOf(`--${n}`); return i < 0 ? d : process.argv[i + 1]!; };
const maps = arg('maps', 'blackwater,dead_freight').split(','), secs = +arg('secs', '180'), level = arg('level', 'veteran') as DifficultyId;
const otherLevel = arg('other-level', level) as DifficultyId, path = arg('other', ''), other = path ? ((await import(path)) as typeof core) : core;

interface Sum { kills: number; dmg: number; shots: number; hits: number; openReload: number; reload: number; behind: number; lives: number; life: number; stuck: number; nades: number; heads: number; covered: number; near: number; samples: number; apart: number }
const zero = (): Sum => ({ kills: 0, dmg: 0, shots: 0, hits: 0, openReload: 0, reload: 0, behind: 0, lives: 0, life: 0, stuck: 0, nades: 0, heads: 0, covered: 0, near: 0, samples: 0, apart: 0 });
const total = [zero(), zero()], doing = [{}, {}] as Record<string, number>[];
let slowest = 0, cost = 0, ticks = 0;
for (const map of maps) for (const seed of arg('seeds', '1,2').split(',').map(Number)) {
  const m = new Match(getMap(map), { mapId: map, mode: 'tdm', botDifficulty: level, seed, scoreLimit: 9999, timeLimit: secs + 10, scenario: selectScenario(map, 'tdm', seed) });
  // (which side is which changes with the seed, so that neither has the better end of the map)
  const mine = seed % 2;
  for (let i = 0; i < 10; i++) {
    const id = `b${i}`, team = i % 2;
    const p = m.addPlayer({ id, name: id, team, isBot: true, primary: ['kv7', 'vx9', 'm12', 'sr3', 'kv7'][i >> 1]!, secondary: 'p9' } as Parameters<Match['addPlayer']>[0]);
    void p;
    if (team !== mine) m.bots.set(id, new other.BotBrain(id, otherLevel, seed * 100 + i) as never);
    else m.bots.set(id, new core.BotBrain(id, level, seed * 100 + i));
  }
  const side = (p: PlayerState) => total[p.team === mine ? 0 : 1]!, born = new Map<string, number>();
  let worst = 0;
  for (let i = 0; i < secs * 60; i++) {
    const t0 = performance.now();
    m.step(1 / 60);
    const took = performance.now() - t0;
    cost += took;
    if (i > 120) worst = Math.max(worst, took);
    ticks++;
    for (const e of m.drainEvents()) {
      if (e.t === 'hit') { const a = m.players.get(e.a); if (a) { side(a).dmg += e.dmg; side(a).hits++; if (e.zone === 'head') side(a).heads++; } }
      if (e.t === 'shot') side(m.players.get(e.id)!).shots++;
      if (e.t === 'kill') {
        const k = m.players.get(e.k), v = m.players.get(e.v)!;
        side(v).lives++;
        side(v).life += m.time - (born.get(e.v) ?? 0);
        if (k && k !== v) {
          side(k).kills++;
          const to = Math.atan2(k.move.pos.x - v.move.pos.x, k.move.pos.z - v.move.pos.z);
          if (Math.cos(to - v.yaw) < 0.35) side(k).behind++;
        }
      }
      if (e.t === 'spawn') born.set(e.id, m.time);
    }
    if (i % 15) continue;
    for (const p of m.players.values()) {
      if (!p.alive) continue;
      const s = side(p), foes = [...m.players.values()].filter((o) => o.alive && o.team !== p.team);
      const seen = foes.some((o) => m.los(m.eyePos(o), { x: p.move.pos.x, y: p.move.pos.y + p.move.height * 0.65, z: p.move.pos.z }));
      if (p.weapons[p.current]!.reloading) { s.reload++; if (seen) s.openReload++; }
      const mates = [...m.players.values()].filter((o) => o.alive && o.id !== p.id && o.team === p.team).map((o) => Math.hypot(o.move.pos.x - p.move.pos.x, o.move.pos.z - p.move.pos.z));
      s.samples++;
      const what = (m.bots.get(p.id) as core.BotBrain).doing;
      if (what) doing[s === total[0] ? 0 : 1]![what] = (doing[s === total[0] ? 0 : 1]![what] ?? 0) + 1;
      if (mates.length) s.apart += Math.min(...mates);
    }
  }
  slowest = Math.max(slowest, worst);
  for (const [id, b] of m.bots) side(m.players.get(id)!).stuck += b.stuckAt.length;
}
const pct = (a: number, b: number) => `${((a / Math.max(1, b)) * 100).toFixed(0)} %`;
for (const [i, s] of total.entries()) console.log([i ? `other (${otherLevel})` : `these (${level})`, `kills ${s.kills}`, `damage ${Math.round(s.dmg)}`, `hit rate ${pct(s.hits, s.shots)}`, `heads ${pct(s.heads, s.hits)}`,
  `from the side or behind ${pct(s.behind, s.kills)}`, `life ${(s.life / Math.max(1, s.lives)).toFixed(1)} s`, `loading in view ${pct(s.openReload, s.reload)}`, `nearest mate ${(s.apart / Math.max(1, s.samples)).toFixed(1)} m`, `stuck ${s.stuck}`].join(' · '));
for (const [i, d] of doing.entries()) if (Object.keys(d).length) console.log(i ? 'other' : 'these', Object.entries(d).sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k} ${pct(n, total[i]!.samples)}`).join(' · '));
console.log(`${(cost / ticks).toFixed(2)} ms a step, the slowest ${slowest.toFixed(1)} ms`);
