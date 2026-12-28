/**
 * What a horde costs the server, measured before it is built (documentation/NIGHT_WATCH_HORDE_ARCHITECTURE.md, section H).
 *   npx tsx tools/bench/horde.ts [map] [seconds]
 * A prototype of the three dear parts, on the real walking nodes and with the real movement of the game: one field of ways to four players (planned
 * again twice a second), infected who are moved in full (collision, steps, gravity), and infected who only follow the field and keep apart.
 * No attacks, no senses, no network: what comes out is a lower bound.
 */
import { createMoveState, getMap, LinkType, Match, selectScenario, stepMovement } from '@frontline/game-core';

const mapId = process.argv[2] ?? 'blackwater', secs = +(process.argv[3] ?? 10), DT = 1 / 60;
const m = new Match(getMap(mapId), { mapId, mode: 'tdm', botDifficulty: 'regular', seed: 4, scenario: selectScenario(mapId, 'tdm', 4) }), nav = m.nav, n = nav.size;
const from: number[][] = Array.from({ length: n }, () => []);
// (who can go from a to b: asked from b)
for (let i = 0; i < n; i++) (nav as unknown as { eachLink(i: number, f: (n: number, t: LinkType) => void): void }).eachLink(i, (b, t) => t !== LinkType.Swim && from[b]!.push(i));
const start = new Int32Array(n + 1), list = new Int32Array(from.reduce((a, f) => a + f.length, 0));
from.forEach((f, i) => (list.set(f, start[i]!), (start[i + 1] = start[i]! + f.length)));

/** Steps to the nearest player from every node, and where to go: a flood in tenths of a metre through buckets. */
const dist = new Int32Array(n), next = new Int32Array(n);
function field(goals: number[]): number {
  dist.fill(1 << 30);
  const buckets: number[][] = [goals.slice()];
  let reached = 0;
  goals.forEach((g) => ((dist[g] = 0), (next[g] = g)));
  for (let d = 0; d < buckets.length; d++) for (const c of buckets[d] ?? []) {
    if (dist[c] !== d) continue;
    reached++;
    for (let k = start[c]!; k < start[c + 1]!; k++) {
      const a = list[k]!, w = d + Math.max(1, Math.round(10 * (Math.hypot(nav.px[a]! - nav.px[c]!, nav.pz[a]! - nav.pz[c]!) + Math.abs(nav.py[a]! - nav.py[c]!) * 0.5)));
      if (w < dist[a]!) (dist[a] = w), (next[a] = c), (buckets[w] ??= []).push(a);
    }
  }
  return reached;
}
const q = (a: number[], p: number) => a.sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(a.length * p))]!.toFixed(2);
const rnd = (() => { let s = 7; return () => ((s = (s * 16807) % 2147483647) / 2147483647); })();
const some = () => Math.floor(rnd() * n), goals = [some(), some(), some(), some()];

const t: number[] = [];
let reached = 0;
for (let i = 0; i < 40; i++) { const g = [some(), some(), some(), some()], a = performance.now(); reached = Math.max(reached, field(g)); t.push(performance.now() - a); }
console.log(`${mapId}: ${n} nodes, field of ways reaches ${reached}: median ${q(t, 0.5)} ms, worst twentieth ${q(t, 0.95)} ms`);

function run(full: number, crowd: number): void {
  field(goals);
  const ok = Array.from({ length: n }, (_, i) => i).filter((i) => dist[i]! < 1 << 29 && dist[i]! > 150);
  const put = () => ok[Math.floor(rnd() * ok.length)]!;
  const F = Array.from({ length: full }, () => { const at = put(); return { at, s: createMoveState(nav.pos(at)) }; });
  const X = new Float32Array(crowd), Y = new Float32Array(crowd), Z = new Float32Array(crowd), at = new Int32Array(crowd);
  for (let i = 0; i < crowd; i++) { at[i] = put(); const p = nav.pos(at[i]!); X[i] = p.x; Y[i] = p.y; Z[i] = p.z; }
  let way = 0, wayCrowd = 0, there = 0;
  const times: number[] = [], cells = new Map<number, number[]>(), inp = { fwd: 1, right: 0, yaw: 0, pitch: 0, jump: false, crouch: false, sprint: false, ads: false } as Parameters<typeof stepMovement>[1];
  for (let step = 0; step < secs * 60; step++) {
    const a = performance.now();
    if (step % 30 === 0) field(goals);
    for (const f of F) {
      let w = next[f.at]!, p = nav.pos(w);
      if (Math.hypot(p.x - f.s.pos.x, p.z - f.s.pos.z) < 0.4) { f.at = w; if (dist[w] === 0) { there++; f.at = put(); f.s = createMoveState(nav.pos(f.at)); } w = next[f.at]!; p = nav.pos(w); }
      inp.yaw = Math.atan2(p.x - f.s.pos.x, p.z - f.s.pos.z);
      const { x, z } = f.s.pos;
      stepMovement(f.s, inp, DT, m.world, 0.5);
      way += Math.hypot(f.s.pos.x - x, f.s.pos.z - z);
    }
    // the crowd: each a tenth of a second, a sixth of them in every step
    if (step % 6 === 0) { cells.clear(); for (let i = 0; i < crowd; i++) { const k = Math.floor(X[i]!) * 4096 + Math.floor(Z[i]!); const c = cells.get(k); c ? c.push(i) : cells.set(k, [i]); } }
    for (let i = step % 6; i < crowd; i += 6) {
      const w = next[at[i]!]!; let dx = nav.px[w]! - X[i]!, dz = nav.pz[w]! - Z[i]!; const d = Math.hypot(dx, dz) || 1;
      if (d < 0.4) { at[i] = dist[w] === 0 ? put() : w; if (dist[w] === 0) { const p = nav.pos(at[i]!); X[i] = p.x; Z[i] = p.z; } continue; }
      dx /= d; dz /= d;
      const cx = Math.floor(X[i]!), cz = Math.floor(Z[i]!);
      for (let u = -1; u <= 1; u++) for (let v = -1; v <= 1; v++) for (const o of cells.get((cx + u) * 4096 + cz + v) ?? []) {
        const ex = X[i]! - X[o]!, ez = Z[i]! - Z[o]!, e = Math.hypot(ex, ez);
        if (o !== i && e < 0.7 && e > 1e-3) (dx += (ex / e) * (0.7 - e) * 1.5), (dz += (ez / e) * (0.7 - e) * 1.5);
      }
      X[i]! += dx * 1.6 * 0.1; Z[i]! += dz * 1.6 * 0.1; wayCrowd += Math.hypot(dx, dz) * 0.16; Y[i]! += (nav.py[w]! - Y[i]!) * 0.3;
    }
    times.push(performance.now() - a);
  }
  const mean = times.reduce((a, b) => a + b, 0) / times.length;
  console.log(`  ${String(full).padStart(3)} in full + ${String(crowd).padStart(3)} in the crowd: mean ${mean.toFixed(2)} ms, median ${q(times, 0.5)}, worst hundredth ${q(times, 0.99)} of ${(1000 / 60).toFixed(1)} ms a step; walked at ${full ? (way / full / secs).toFixed(2) : '-'} and ${crowd ? (wayCrowd / crowd / secs).toFixed(2) : '-'} m/s, ${there} arrived`);
}
run(24, 0);
for (const [f, c] of [[24, 0], [32, 0], [100, 0], [24, 76], [32, 168], [32, 368], [0, 400], [200, 0]] as const) run(f, c);
