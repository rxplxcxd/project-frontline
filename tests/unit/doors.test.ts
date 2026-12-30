import { coldGround, HOUSES } from '../../packages/game-core/src/maps/coldGround.js';
import { describe, expect, it } from 'vitest';
import { buildCollision, doorways, MAP_LIST, Match, selectScenario, type Doorway } from '@frontline/game-core';

/**
 * Whoever walks through a door stands on something, over its whole width, and runs into no railing that ends in it.
 * (Reported by the owner on 2026-12-29: on Deepwater half of a door led onto open water.)
 */
const side = (d: Doorway, s: 1 | -1, out: number, k: number) => {
  const o = d.at + s * (d.thick / 2 + out), p = d.a + k;
  return d.axis === 'x' ? { x: p, z: o } : { x: o, z: p };
};
/** Doors that are meant to be as they are: where, and why. */
const MEANT: [map: string, at: RegExp, why: string][] = [
  ['dead_freight', / 1\.3 -?[\d.]+ towards .*no floor/, 'boxcars: one jumps down from them'],
  ['dead_freight', / at 46\.\d 0\.0 1\.5 /, 'the engine stands in the gate of its shed; one walks round it'],
  ['deepwater', / at -?(49\.0|47\.8) 0\.0 .*no floor on 5 of 5/, 'top of the ladder in a leg'],
  ['deepwater', / at -?1[56]\.\d -4\.8 .*no floor on 5 of 5/, 'top of the ladder in a leg'],
  ['final_cut', / at -45\.3 0\.0 18\.0 /, 'the shut gate of the studio stands in it'],
  ['skyhook', / at -?2[04]\.0 [\d.]+ -2\.7 .*no floor on 4 of 4/, 'ladders between the floors'],
];
const WAY = 0.45, STEP = 0.75;

export function faults(id: string): string[] {
  doorways.list = [];
  const map = MAP_LIST.find((m) => m.id === id)!.build!(), world = buildCollision(map), list = doorways.list;
  doorways.list = null;
  const bad: string[] = [];
  for (const d of list) {
    const w = d.b - d.a;
    if (w < 0.7) continue;
    // one body wide in the middle must be free, the floor must reach from post to post
    const ks: number[] = [];
    for (let k = 0.12; k <= w - 0.12 + 1e-6; k += Math.min(0.2, (w - 0.24) / 3)) ks.push(k);
    for (const s of [1, -1] as const) {
      const holes: number[] = [], rails: number[] = [], what = new Set<string>();
      for (const k of ks) {
        const p = side(d, s, WAY, k), from = { x: p.x, y: d.y + 1.0, z: p.z };
        const t = world.raycast(from, { x: 0, y: -1, z: 0 }, 1.0 + STEP)?.t ?? -1;
        if (t < 0) holes.push(k);
        // straight on through the door at the height of a railing, a step past the wall
        const a = side(d, s, -d.thick, k), n = d.axis === 'x' ? { x: 0, y: 0, z: s } : { x: s, y: 0, z: 0 };
        const h = world.raycast({ x: a.x, y: d.y + 0.9, z: a.z }, n, d.thick * 2 + 0.5);
        if (h) rails.push(k), what.add(`${(h.box as { role?: string }).role ?? '?'} ${(['x', 'y', 'z'] as const).map((c) => ((h.box.min[c] + h.box.max[c]) / 2).toFixed(1)).join(' ')}`);
      }
      const at = side(d, s, 0, w / 2), where = `${id} door ${w.toFixed(1)} m at ${at.x.toFixed(1)} ${d.y.toFixed(1)} ${at.z.toFixed(1)} towards ${s > 0 ? '+' : '-'}${d.axis === 'x' ? 'z' : 'x'}`;
      if (holes.length) bad.push(`${where}: no floor on ${holes.length} of ${ks.length}`);
      // what is left to walk through
      const step = ks[1]! - ks[0]!;
      let free = 0, run = 0;
      for (const k of ks) free = Math.max(free, (run = rails.includes(k) ? 0 : run + step));
      const rail = [...what].some((x) => x.startsWith('rail')) && w < 2;
      if (rails.length && rails.length < ks.length && (free < 0.8 || rail)) bad.push(`${where}: something stands in ${rails.length} of ${ks.length} (${[...what]}), ${free.toFixed(1)} m left`);
    }
  }
  return bad.filter((b) => !MEANT.some(([map, at]) => map === id && at.test(b)));
}

describe('doors', () => {
  for (const m of MAP_LIST.filter((m) => m.build && !m.large)) it(`${m.id}: every door leads somewhere, over its whole width`, () => {
    const bad = faults(m.id);
    expect(bad).toEqual([]);
  });
});

/** Doors one of whose sides the net of ways cannot be reached from the other: people walk through, bots stand before them for good. */
export function barred(id: string): string[] {
  doorways.list = [];
  const map = MAP_LIST.find((m) => m.id === id)!.build!(), list = [...doorways.list], m = new Match(map, { mapId: id, mode: 'tdm', botDifficulty: 'regular', seed: 11, scenario: selectScenario(id, 'tdm', 11) });
  m.addPlayer({ id: 'b', name: 'B', team: 0, isBot: true, difficulty: 'regular', primary: 'kv7', secondary: 'p9' });
  for (let i = 0; i < 5 && !m.navReady; i++) m.step(1 / 60);
  const nav = m.nav, bad: string[] = [];
  for (const d of list) {
    if (d.b - d.a < 0.8) continue;
    const mid = (d.a + d.b) / 2 - d.a, [p, q] = ([1, -1] as const).map((s) => {
      const at = side(d, s, 0.55, mid), n = nav.nearest({ x: at.x, y: d.y + 0.1, z: at.z }, 1);
      return n >= 0 && Math.abs(nav.pos(n).y - d.y) < 0.5 && Math.hypot(nav.pos(n).x - at.x, nav.pos(n).z - at.z) < 0.6 ? n : -1;
    });
    if (p! < 0 || q! < 0) continue;
    if (!nav.findPath(p!, q!) || !nav.findPath(q!, p!)) bad.push(`${id}: ${d.axis} at ${d.at.toFixed(1)} ${d.y.toFixed(1)} ${((d.a + d.b) / 2).toFixed(2)}`);
  }
  return bad;
}

describe('doors for bots', () => {
  for (const m of MAP_LIST.filter((m) => m.build && !m.large)) it(`${m.id}: a way leads through every door`, () => expect(barred(m.id)).toEqual([]), 60000);
});

describe('Cold Storage', () => {
  it('has no open pit in the snow: the ways under the ice go down inside the buildings only', () => {
    const open: string[] = [];
    for (let x = -44; x <= 44; x += 0.5) for (let z = -36; z <= 36; z += 0.5) {
      const out = Math.min(...HOUSES.map((r) => Math.max(r.x0 - x, x - r.x1, r.z0 - z, z - r.z1)));
      if (out > 0.2 && coldGround(x, z).h < -0.5) open.push(`${x} ${z}`);
    }
    expect(open).toEqual([]);
  });
});
