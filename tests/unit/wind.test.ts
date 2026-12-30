import { describe, expect, it } from 'vitest';
import { swayFor, Wind } from '../../apps/game-client/src/engine/world/wind.js';

const blow = (hz: number, secs: number, base: number, down: [number, number] = [0, 0], gust = 0) => {
  const w = new Wind(), out = { wind: [1, 0, 0] as [number, number, number], hang: [0, 0] as [number, number] }, seen: number[] = [], lean: number[] = [];
  for (let i = 1; i <= secs * hz; i++) w.update(1 / hz, i / hz, base, gust, [0, 1], down, out), seen.push(out.wind[2]), lean.push(out.hang[0]);
  return { out, seen, lean };
};

describe('wind', () => {
  it('is never quite still and never harder than a storm, and comes and goes', () => {
    const calm = blow(60, 60, 0).seen.slice(120), storm = blow(60, 60, 1).seen.slice(120);
    expect(Math.min(...calm)).toBeGreaterThan(0.02);
    expect(Math.max(...calm)).toBeLessThan(0.16);
    expect(Math.max(...storm)).toBeLessThanOrEqual(1.25);
    expect(Math.max(...storm) - Math.min(...storm)).toBeGreaterThan(0.2);
  });

  it('turns to where a gust of the rules blows, and back', () => {
    const { out } = blow(60, 6, 0.3, [0, 0], 1);
    expect(out.wind[1]).toBeGreaterThan(0.99);
    expect(out.wind[2]).toBeGreaterThan(0.9);
  });

  it('lets lamps swing past plumb once the ship leans, and brings them to rest there', () => {
    const { lean } = blow(60, 30, 0.3, [0.12, 0]);
    expect(Math.max(...lean)).toBeGreaterThan(0.15);
    expect(Math.max(...lean)).toBeLessThan(0.24);
    expect(lean.at(-1)!).toBeCloseTo(0.12, 3);
  });

  it('does so alike at 20, 60 and 120 pictures a second', () => {
    const at = [20, 60, 120].map((hz) => blow(hz, 1.5, 0.3, [0.12, 0]).lean.at(-1)!);
    expect(Math.max(...at) - Math.min(...at)).toBeLessThan(0.002);
  });

  it('moves leaves and trunks, but no pots and stones', () => {
    expect(swayFor('palm1', 'lgpalm')).toBeTruthy();
    expect(swayFor('tree_pine', 'wood')).toBeTruthy();
    expect(swayFor('planter_green', 'concrete')).toBeNull();
    expect(swayFor('crate', 'wood')).toBeNull();
  });
});
