/** Night: a bot sees far only who stands in the light, or who fires. */
import { describe, expect, it } from 'vitest';
import { getMap, Match, OPERATIONS, yawTo } from '@frontline/game-core';

function meet(place: 'light' | 'dark', fire = false, op = 'dead_reckoning') {
  const map = getMap('blackwater'), operation = OPERATIONS.find((o) => o.id === op)!;
  const m = new Match(map, { mapId: 'blackwater', mode: 'tdm', botDifficulty: 'regular', seed: 3, scenario: { operation, teamFactions: operation.factions } });
  // every spot on the deck, the brightest and the darkest of those one can stand on with room to look from
  const spots: { x: number; z: number; y: number; lit: number; from: { x: number; z: number } }[] = [];
  for (let x = -60; x <= 60; x += 3) for (const z of [-11, -6, 0, 6, 11]) for (const far of [24, -24]) {
    const at = { x, y: 0, z }, eye = { x: x + far, y: 1.6, z };
    if (m.los(eye, { x, y: 1.3, z }) && m.los({ x, y: 1, z }, { x, y: 2.2, z })) spots.push({ ...at, lit: m.dark.at(at), from: { x: x + far, z } });
  }
  spots.sort((a, b) => a.lit - b.lit);
  const s = place === 'dark' ? spots[0]! : spots[spots.length - 1]!;
  const bot = m.addPlayer({ id: 'bot', name: 'bot', team: 0, isBot: true, difficulty: 'regular', primary: 'kv7', secondary: 'p9' });
  const man = m.addPlayer({ id: 'man', name: 'man', team: 1, isBot: false, primary: 'kv7', secondary: 'p9' });
  for (let i = 0; i < 300 && !(bot.alive && man.alive); i++) m.step(1 / 60);
  const put = () => {
    Object.assign(bot.move.pos, { x: s.from.x, y: 0.001, z: s.from.z });
    Object.assign(man.move.pos, { x: s.x, y: 0.001, z: s.z });
    bot.yaw = bot.input.yaw = yawTo(bot.move.pos, man.move.pos);
  };
  let seen = 0;
  for (let i = 0; i < 90; i++) {
    put();
    if (fire) man.flashUntil = m.time + 0.5;
    m.step(1 / 60);
    if (m.bots.get('bot')!.target === 'man') seen++;
  }
  return { seen, lit: s.lit, spots: spots.length };
}

describe('night', () => {
  it('24 m away, a bot sees who stands under a lamp, not who stands in the dark, unless he fires', () => {
    const light = meet('light'), dark = meet('dark'), fires = meet('dark', true), text = JSON.stringify({ light, dark, fires });
    expect(light.lit, text).toBeGreaterThan(0.8);
    expect(dark.lit, text).toBeLessThan(0.35);
    expect(light.seen, text).toBeGreaterThan(20);
    expect(dark.seen, text).toBe(0);
    expect(fires.seen, text).toBeGreaterThan(20);
  });
  it('by day nobody is hidden by the dark', () => {
    const day = meet('dark', false, 'grey_ledger');
    expect(day.lit).toBe(1);
    expect(day.seen).toBeGreaterThan(20);
  });
});
