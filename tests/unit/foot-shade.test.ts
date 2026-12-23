import { describe, expect, it } from 'vitest';
import { footShade, type FootShade } from '../../apps/game-client/src/engine/world/footShade';

/** Boxes as triangles, one after another: [x0, y0, z0, x1, y1, z1]. */
function model(...boxes: [number, number, number, number, number, number][]) {
  return boxes.map(([x0, y0, z0, x1, y1, z1]) => {
    const pos: number[] = [], idx: number[] = [];
    const quad = (...p: number[][]) => {
      const at = pos.length / 3;
      for (const v of p) pos.push(...v);
      idx.push(at, at + 1, at + 2, at, at + 2, at + 3);
    };
    quad([x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0]);
    quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]);
    quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]);
    quad([x1, y0, z0], [x1, y0, z1], [x1, y1, z1], [x1, y1, z0]);
    quad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]);
    quad([x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]);
    return { pos, idx };
  });
}

/** Strength at the grid point nearest to a place. */
function at(f: FootShade, x: number, z: number): number {
  const near = (l: Float32Array, v: number) => l.reduce((b, c, i) => (Math.abs(c - v) < Math.abs(l[b]! - v) ? i : b), 0);
  return f.a[near(f.zs, z) * f.xs.length + near(f.xs, x)]!;
}

const cupboard = footShade(model([-0.5, 0, -0.25, 0.5, 1.8, 0.25]))!;
const leg = (x: number, z: number): [number, number, number, number, number, number] => [x - 0.03, 0, z - 0.03, x + 0.03, 0.72, z + 0.03];
const table = footShade(model([-0.8, 0.72, -0.4, 0.8, 0.76, 0.4], leg(-0.76, -0.36), leg(0.76, -0.36), leg(-0.76, 0.36), leg(0.76, 0.36)))!;

describe('shade at the foot of furniture', () => {
  it('is nearly black under a closed cupboard and soft in front of it', () => {
    expect(at(cupboard, 0, 0)).toBeGreaterThan(0.8);
    const front = at(cupboard, 0, 0.3), out = at(cupboard, 0, cupboard.zs.at(-1)!);
    expect(front).toBeGreaterThan(0.2);
    expect(front).toBeLessThan(0.5);
    expect(out).toBe(0);
  });

  it('leaves light under an open table and is darker at its legs', () => {
    const middle = at(table, 0, 0);
    expect(middle).toBeGreaterThan(0.15);
    expect(middle).toBeLessThan(0.5);
    expect(at(table, 0.76, 0.36)).toBeGreaterThan(middle + 0.1);
  });

  it('ends at its rim on all sides and gets weaker towards it', () => {
    for (const f of [cupboard, table]) {
      const n = f.xs.length, rows = f.zs.length;
      for (let i = 0; i < n; i++) expect(Math.max(f.a[i]!, f.a[(rows - 1) * n + i]!)).toBe(0);
      for (let i = 0; i < rows; i++) expect(Math.max(f.a[i * n]!, f.a[i * n + n - 1]!)).toBe(0);
      const mid = Math.floor(rows / 2) * n;
      expect(f.a[mid + 1]!).toBeLessThan(f.a[mid + 2]! + 1e-6);
      expect([...f.xs].every((x, i) => !i || x > f.xs[i - 1]!)).toBe(true);
    }
  });

  it('knows things that hang on the wall or are tiny: they throw none', () => {
    expect(footShade(model([-0.4, 1.2, -0.05, 0.4, 1.8, 0.05]))).toBeNull();
    expect(footShade(model([-0.05, 0, -0.05, 0.05, 0.1, 0.05]))).toBeNull();
  });
});
