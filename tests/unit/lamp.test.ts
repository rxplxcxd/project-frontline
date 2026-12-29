/** The light on the weapon: whom it shows, whom it dazzles, that it comes over the line, and that to have it on is a choice and not the answer. */
import { appendFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { beamOn, Btn, dazzles, emptyPlayerInput, getMap, inputButtons, LAMP, Match, selectScenario, type ModeId, type PlayerState } from '@frontline/game-core';

const STEP = 1 / 60;
/** A match in the weather `variant`, whatever the week has. */
function night(mapId: string, variant: string, mode: ModeId, seed: number): Match {
  const map = getMap(mapId), m = new Match({ ...map, variants: { [variant]: map.variants[variant as never] } } as never, { mapId, mode, botDifficulty: 'regular', seed, scenario: selectScenario(mapId, mode, seed) });
  expect(m.weather?.id ?? variant).toBeTruthy();
  return m;
}
const man = (m: Match, id: string, team: number, bot = false): PlayerState => m.addPlayer({ id, name: id, team, isBot: bot, difficulty: 'regular', primary: 'kv7', secondary: 'p9' } as never) as PlayerState;

describe('the light on the weapon', () => {
  it('shows whoever stands in the middle of it, hardly anybody at its rim, nobody beside or behind', () => {
    const o = { x: 0, y: 1.6, z: 0 }, at = (a: number, d: number) => ({ x: Math.sin(a) * d, y: 1.6, z: Math.cos(a) * d });
    expect(beamOn(o, 0, 0, at(0, 10))).toBe(1);
    expect(beamOn(o, 0, 0, at(0.25, 10))).toBeGreaterThan(0);
    expect(beamOn(o, 0, 0, at(0.25, 10))).toBeLessThan(0.3);
    for (const p of [at(0.5, 10), at(Math.PI, 5), at(0, LAMP.range + 1)]) expect(beamOn(o, 0, 0, p)).toBe(0);
    expect(beamOn(o, 0, 0, at(0, 40))).toBeLessThan(beamOn(o, 0, 0, at(0, 20)));
  });

  it('is to be had where it is dark, and by day nobody has one', () => {
    for (const [v, on] of [['clear_night', true], ['overcast_day', false]] as const) {
      const m = night('blackwater', v, 'tdm', 3), p = man(m, 'a', 0);
      for (let i = 0; i < 90; i++) {
        p.input = { ...emptyPlayerInput(), lamp: true, seq: i + 1, slot: p.current } as never;
        m.step(STEP);
      }
      expect(p.alive).toBe(true);
      expect(p.lamp, v).toBe(on);
    }
  });

  it('gives away whoever has it on and whoever it meets, but not through a wall', () => {
    const m = night('deepwater', 'clear_night', 'tdm', 3), a = man(m, 'a', 0), b = man(m, 'b', 1);
    // high above everything, with nothing between them; then with the platform between them
    const put = (p: PlayerState, y: number, z: number, yaw: number, pitch = 0) => (Object.assign(p.move.pos, { x: -30, y, z }), Object.assign(p, { alive: true, yaw, pitch }));
    put(a, 60, 0, 0);
    put(b, 60, 12, Math.PI);
    a.lamp = true;
    expect(m.beams.on(a, m.players.values(), 1)).toBe(1);
    expect(m.beams.on(b, m.players.values(), 1)).toBeGreaterThan(0.9);
    a.yaw = Math.PI;
    expect(m.beams.on(b, m.players.values(), 2)).toBe(0);
    put(a, 14, 3, 0, 1.4);
    put(b, -7, 6, 0);
    expect(beamOn(m.eyePos(a), a.yaw, a.pitch, b.move.pos)).toBeGreaterThan(0.5);
    expect(m.beams.on(b, m.players.values(), 3)).toBe(0);
  });

  it('dazzles from close by and full in the face only', () => {
    const p = { lamp: true, alive: true, yaw: 0, pitch: 0 } as PlayerState, o = { x: 0, y: 1.6, z: 0 };
    expect(dazzles(p, o, { x: 0, y: 1.6, z: 8 })).toBe(true);
    expect(dazzles(p, o, { x: 2, y: 1.6, z: 8 })).toBe(false);
    expect(dazzles(p, o, { x: 0, y: 1.6, z: LAMP.dazzle + 1 })).toBe(false);
    expect(dazzles({ ...p, lamp: false } as PlayerState, o, { x: 0, y: 1.6, z: 8 })).toBe(false);
  });

  it('goes over the line as one bit', () => {
    const b = inputButtons({ ...emptyPlayerInput(), lamp: true } as never);
    expect(b & Btn.LAMP).toBeTruthy();
    expect(inputButtons(emptyPlayerInput() as never) & Btn.LAMP).toBe(0);
  });

  // one side has theirs on whenever they are in the dark, the other never: neither may win by it alone
  it('is a choice: with it and without it one wins about as often', () => {
    const kills = [0, 0];
    for (const [map, seed] of [['deepwater', 1], ['deepwater', 2], ['blackwater', 3], ['blackwater', 4], ['deepwater', 5], ['blackwater', 6]] as const) {
      const m = night(map, 'clear_night', 'tdm', seed);
      for (let i = 0; i < 12; i++) man(m, `b${i}`, i % 2, true);
      const lit = seed % 2;
      while (!m.ended && m.time < 400) {
        for (const [id, b] of m.bots) Object.assign(b, { lampAt: Infinity, lampOn: m.players.get(id)!.team === lit && m.dark.at(m.players.get(id)!.move.pos) < 0.45 });
        m.step(STEP);
        for (const e of m.drainEvents()) if (e.t === 'kill' && e.k && e.v && m.players.get(e.k) && m.players.get(e.k)!.team !== m.players.get(e.v)?.team) kills[m.players.get(e.k)!.team === lit ? 0 : 1]!++;
      }
    }
    if (process.env.OUT) appendFileSync(process.env.OUT, `lamp ${kills}\n`);
    const share = kills[0]! / (kills[0]! + kills[1]!);
    expect(share, `${kills}`).toBeGreaterThan(0.4);
    expect(share, `${kills}`).toBeLessThan(0.6);
  }, 120000);
});
