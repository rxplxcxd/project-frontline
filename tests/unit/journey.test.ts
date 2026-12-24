import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { across, Flight, glide, poseOf, STATIONS, turn, type Places, type Pose, type V3 } from '../../apps/game-client/src/game/hall/journey.js';

const file = JSON.parse(readFileSync(fileURLToPath(new URL('../../blender/hall/views.json', import.meta.url)), 'utf8')) as Places & { note?: string };
delete file.note;
const P: Places = file;
const pairs = STATIONS.flatMap((a) => STATIONS.filter((b) => b !== a).map((b) => [a, b] as const));
const apart = (a: V3, b: V3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const same = (a: Pose, b: Pose, eps = 1e-9) => {
  expect(apart(a.at, b.at)).toBeLessThan(eps);
  expect(Math.abs(turn(a.yaw, b.yaw))).toBeLessThan(eps);
  expect(Math.abs(a.pitch - b.pitch)).toBeLessThan(eps);
  expect(Math.abs(a.fov - b.fov)).toBeLessThan(eps);
};
/** How fast everything changes just after `t`, per second. */
const speed = (f: Flight, t: number, h = 1e-6): Pose => {
  const a = f.at(t), b = f.at(t + h), k = 1 / (h * f.seconds);
  return { at: [(b.at[0] - a.at[0]) * k, (b.at[1] - a.at[1]) * k, (b.at[2] - a.at[2]) * k], yaw: (b.yaw - a.yaw) * k, pitch: (b.pitch - a.pitch) * k, fov: (b.fov - a.fov) * k };
};

describe('menu camera', () => {
  it('goes from every place to every other one, starting and ending at rest', () => {
    for (const tall of [false, true])
      for (const [a, b] of pairs) {
        const f = Flight.between(P, a, b, tall);
        same(f.at(0), poseOf(P[a], tall));
        same(f.at(1), poseOf(P[b], tall));
        for (const t of [0, 1]) {
          const v = speed(f, t ? t - 1e-5 : 0, 1e-5);
          expect(Math.hypot(...v.at) + Math.abs(v.yaw) + Math.abs(v.pitch) + Math.abs(v.fov)).toBeLessThan(1e-4);
        }
        expect(f.seconds).toBeGreaterThanOrEqual(1.2);
        expect(f.seconds).toBeLessThanOrEqual(3);
      }
  });

  it('flies the curves that blender/hall/journeys.py has checked', () => {
    for (const [a, b] of pairs) {
      const f = Flight.between(P, a, b), A = P[a], B = P[b], p1 = A.bend?.[b] ?? A.way, p2 = B.bend?.[a] ?? B.way;
      for (let k = 0; k <= 20; k++) {
        const u = glide(k / 20, 0, 1), s = 1 - u, at = f.at(k / 20).at;
        for (let i = 0; i < 3; i++) expect(at[i]).toBeCloseTo(s ** 3 * A.at[i]! + 3 * s * s * u * p1[i]! + 3 * s * u * u * p2[i]! + u ** 3 * B.at[i]!, 9);
      }
    }
  });

  it('turns the shorter way, and right about over the side of the aisle', () => {
    expect(turn(170, -170)).toBeCloseTo(20);
    expect(turn(-90, 90)).toBeCloseTo(-180);
    for (const [a, b] of pairs) {
      const f = Flight.between(P, a, b), d = f.to.yaw - f.at(0).yaw;
      expect(Math.abs(d)).toBeLessThanOrEqual(180 + 1e-9);
    }
    expect(Flight.between(P, 'play', 'weapons').to.yaw - Flight.between(P, 'play', 'weapons').at(0).yaw).toBeCloseTo(180);
    expect(Flight.between(P, 'weapons', 'play').to.yaw - Flight.between(P, 'weapons', 'play').at(0).yaw).toBeCloseTo(-180);
  });

  it('changes its mind on the way without a jolt, and stays inside the hall', () => {
    for (const tall of [false, true])
      for (const [a, b] of pairs)
        for (const c of STATIONS)
          for (const t of [0.05, 0.3, 0.5, 0.7, 0.95]) {
            if (c === b) continue;
            const f = Flight.between(P, a, b, tall), g = f.divert(P, t, c, tall), v = speed(f, t), w = speed(g, 0);
            same(g.at(0), f.at(t), 1e-6);
            same(g.at(1), poseOf(P[c], tall), 1e-6);
            expect(apart(v.at, w.at)).toBeLessThan(0.01);
            expect(Math.abs(v.yaw - w.yaw) + Math.abs(v.pitch - w.pitch) + Math.abs(v.fov - w.fov)).toBeLessThan(0.02);
            // and once more, before it has got over the first change
            const again = g.divert(P, 0.1, a, tall);
            expect(apart(speed(g, 0.1).at, speed(again, 0).at)).toBeLessThan(0.01);
            same(again.at(1), poseOf(P[a], tall), 1e-6);
            for (let k = 0; k <= 24; k++) {
              const p = g.at(k / 24).at;
              expect(Math.abs(p[0])).toBeLessThan(13.5);
              expect(p[1]).toBeGreaterThan(0.6);
              expect(p[1]).toBeLessThan(9.5);
              expect(p[2]).toBeGreaterThan(-29);
              expect(p[2]).toBeLessThan(40);
            }
          }
  });

  it('speeds up and slows down gently, also when it is called elsewhere in full flight', () => {
    // from one picture to the next at 16 pictures a second: how much longer or shorter a step is than the one before
    const jolt = (list: Pose[]) => {
      const d = list.slice(1).map((p, i) => [p.at[0] - list[i]!.at[0], p.at[1] - list[i]!.at[1], p.at[2] - list[i]!.at[2], (p.yaw - list[i]!.yaw) / 8]);
      return Math.max(...d.slice(1).map((v, i) => Math.hypot(...v.map((x, k) => x - d[i]![k]!))));
    };
    const film = (f: Flight, from = 0) => Array.from({ length: Math.ceil((f.seconds * (1 - from)) / 0.06) + 1 }, (_, i) => f.at(Math.min(1, from + (i * 0.06) / f.seconds)));
    for (const tall of [false, true])
      for (const [a, b] of pairs) {
        const f = Flight.between(P, a, b, tall);
        expect(jolt(film(f))).toBeLessThan(0.5);
        for (const c of STATIONS)
          for (const t of [0.05, 0.2, 0.4, 0.5, 0.6, 0.8, 0.95]) {
            if (c === b) continue;
            const g = f.divert(P, t, c, tall), before = [2, 1].map((n) => f.at(Math.max(0, t - (n * 0.06) / f.seconds)));
            expect(jolt([...before, ...film(g)]), `${a} > ${b} at ${t} > ${c}`).toBeLessThan(0.6);
          }
      }
  });

  it('shows as much from top to bottom in the widest windows', () => {
    const upright = (fov: number, aspect: number) => Math.atan(Math.tan((fov * Math.PI) / 360) / aspect);
    for (const id of STATIONS)
      for (const aspect of [2.05, 2.39, 3.56]) expect(upright(across(P[id].fov, aspect, false), aspect)).toBeCloseTo(upright(P[id].fov, 2.05), 9);
    expect(across(60, 1.78, false)).toBe(60);
    expect(across(40, 0.46, true)).toBe(40);
  });
});
