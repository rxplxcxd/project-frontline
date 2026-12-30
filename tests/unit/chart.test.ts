import { describe, expect, it } from 'vitest';
import { getMap } from '../../packages/game-core/src/index';
import { Chart, ChartView, Waypoints } from '../../apps/game-client/src/ui/hud/chart';

const map = getMap('meridian_island'), chart = new Chart(map.terrain!);

describe('the map of the island', () => {
  it('leads from a place to the picture and back to the same place', () => {
    let hidden = 0, all = 0;
    for (const p of map.pois!) {
      const [u, v] = chart.to(p.x, p.z), q = chart.from(u, v);
      expect(u).toBeGreaterThan(0);
      expect(u).toBeLessThan(1);
      expect(v).toBeGreaterThan(0);
      expect(v).toBeLessThan(1);
      all++;
      // a mountain may hide it: then the place in front of it is meant, never one behind
      if (Math.hypot(q.x - p.x, q.z - p.z) > 1) hidden++, expect(q.z).toBeLessThan(p.z);
      const [a, b] = chart.to(q.x, q.z);
      expect(Math.hypot(a - u, b - v)).toBeLessThan(0.002);
    }
    expect(hidden).toBeLessThan(all / 3);
  });
  it('has the north above and the east to the right', () => {
    const [u, v] = chart.to(0, 0);
    expect(chart.to(500, 0)[0]).toBeGreaterThan(u);
    expect(chart.to(0, 1500)[1]).toBeLessThan(v);
  });
  it('keeps what lies under the fingers there while it grows, and never leaves the picture', () => {
    const w = new ChartView(chart.aspect);
    w.size(844, 390);
    const at = w.back(500, 120);
    w.zoomBy(3, 500, 120);
    const [x, y] = w.at(...at);
    expect(Math.hypot(x - 500, y - 120)).toBeLessThan(1);
    w.pan(9999, 9999);
    expect(w.at(0, 0)[0]).toBeLessThanOrEqual(0.01);
    expect(w.at(0, 0)[1]).toBeLessThanOrEqual(0.01);
    w.zoomBy(0.001, 0, 0);
    expect(w.zoom).toBe(1);
    expect([w.u, w.v]).toEqual([0.5, 0.5]);
  });
  it('holds four waypoints, each with a number of its own, and lets go of one that is reached', () => {
    const w = new Waypoints();
    for (let i = 0; i < 4; i++) w.add(i * 100, 0);
    expect(w.list.map((q) => q.n)).toEqual([1, 2, 3, 4]);
    w.remove(w.list[1]!);
    expect(w.add(900, 0).n).toBe(2);
    expect(w.add(1000, 0).n).toBe(1);
    expect(w.list).toHaveLength(4);
    expect(w.arrive(203, 4)).toBe(true);
    expect(w.arrive(203, 4)).toBe(false);
    expect(w.list).toHaveLength(3);
  });
});
