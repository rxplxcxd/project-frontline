/** The lamp in the hand, and what can happen to lamps where there are batteries: Night Watch and nowhere else. */
import { describe, expect, it } from 'vitest';
import { beamOn, Btn, emptyPlayerInput, getMap, EMPTY_PACE, HAND_LAMP, inputButtons, LAMP, loosen, Match, MODES, PROTOCOL_VERSION, selectScenario, stowed, TORCH, TORCH_CELLS, WEAPONS, type ModeId, type PlayerInput, type PlayerState } from '@frontline/game-core';

const STEP = 1 / 60;
function start(mode: ModeId, mapId = mode === 'nw' ? 'dead_freight' : 'blackwater'): { m: Match; p: PlayerState; go: (secs: number, inp?: Partial<PlayerInput>) => void; seen: string[] } {
  const map = getMap(mapId), v = Object.entries(map.variants).find(([, d]) => (d as { dark?: number } | undefined)?.dark)![0];
  const m = new Match({ ...map, variants: { [v]: map.variants[v as never] } } as never, { mapId, mode, botDifficulty: 'regular', seed: 5, scenario: { ...selectScenario(mapId, 'tdm', 5), variant: v }, scoreLimit: 9, timeLimitSec: 900 } as never);
  const p = m.addPlayer({ id: 'a', name: 'a', team: 0, isBot: false, difficulty: 'regular', primary: 'kv7', secondary: 'p9' } as never), seen: string[] = [];
  let seq = 0;
  const go = (secs: number, inp: Partial<PlayerInput> = {}) => {
    for (let t = 0; t < secs - 1e-6; t += STEP) {
      // (nobody disturbs it)
      if (m.horde) (m.horde.left = 1), m.horde.all.splice(0);
      p.input = { ...emptyPlayerInput(), lamp: true, slot: p.current, seq: ++seq, ...inp } as never;
      m.step(STEP);
      for (const e of m.drainEvents()) if (e.t === 'torch' || e.t === 'used') seen.push(e.t === 'torch' ? e.k : `used ${e.item}`);
    }
  };
  go(1.5);
  expect(p.alive).toBe(true);
  expect(p.lamp).toBe(true);
  return { m, p, go, seen };
}

describe('the lamp in the hand', () => {
  it('is wider than the one on the weapon and does not reach as far', () => {
    const o = { x: 0, y: 1.6, z: 0 }, at = (a: number, d: number) => ({ x: Math.sin(a) * d, y: 1.6, z: Math.cos(a) * d });
    expect(beamOn(o, 0, 0, at(0.2, 8), HAND_LAMP)).toBeGreaterThan(0.9);
    expect(beamOn(o, 0, 0, at(0.2, 8), LAMP)).toBeLessThan(0.4);
    expect(beamOn(o, 0, 0, at(0, HAND_LAMP.range + 1), HAND_LAMP)).toBe(0);
    expect(beamOn(o, 0, 0, at(0, HAND_LAMP.range + 1), LAMP)).toBeGreaterThan(0);
  });

  it('is there only with nothing else in the hands: whoever puts the weapon away has it, whoever wants the weapon has the light on that', () => {
    const { p, go } = start('tdm');
    go(0.5, { empty: true });
    expect([p.empty, p.lamp, stowed(p)]).toEqual([true, true, false]);
    for (const needs of [{ ads: true }, { reload: true }]) {
      go(1, { empty: true });
      expect(p.empty).toBe(true);
      go(0.05, { empty: true, ...needs });
      expect(p.empty, JSON.stringify(needs)).toBe(false);
    }
  });

  it('goes over the line', () => {
    const b = inputButtons({ ...emptyPlayerInput(), lamp: true, empty: true, lampFix: true } as never);
    expect([b & Btn.EMPTY, b & Btn.LAMP_FIX].every(Boolean)).toBe(true);
    expect(b).toBeLessThan(65536);
    expect(PROTOCOL_VERSION).toBeGreaterThanOrEqual(12);
  });

  // (whoever hides in Prop Hunt is a thing and carries no lamp)
  it('never runs down and never fails in any mode but Night Watch', () => {
    for (const mode of (Object.keys(MODES) as ModeId[]).filter((x) => !['nw', 'br', 'sv', 'ph'].includes(x))) {
      const { m, p, go } = start(mode);
      m.rand = () => 0;
      for (let i = 0; i < 5; i++) loosen(m, p, 40);
      go(3);
      expect([p.torch.fault, p.torch.gun, p.torch.glow, p.lamp], mode).toEqual([false, 1, 1, true]);
    }
  });
});

describe('batteries and contacts in Night Watch', () => {
  it('lasts four and six minutes, fades at the end, and never goes out altogether', () => {
    const { p, go } = start('nw');
    const was = p.torch.gun;
    go(12);
    expect((was - p.torch.gun) * TORCH.lasts.gun).toBeCloseTo(12, 0);
    p.torch.gun = TORCH.low / 2;
    go(0.05);
    expect(p.torch.glow).toBeGreaterThan(TORCH.weak);
    expect(p.torch.glow).toBeLessThan(1);
    p.torch.gun = 0;
    go(1);
    expect([p.lamp, p.torch.glow]).toEqual([true, TORCH.rest]);
    // out, it comes back a little by itself
    go(20, { lamp: false });
    expect(p.torch.gun).toBeCloseTo(20 * TORCH.recover, 2);
  });

  it('takes a fresh battery when one asks for it, and one that is broken off loses nothing', () => {
    const { m, p, go, seen } = start('nw');
    p.torch.gun = 0.1;
    go(0.05, { lampFix: true });
    expect(p.gear.use?.item).toBe('cell');
    go(0.5);
    loosen(m, p, 5);
    expect(p.gear.use).toBe(null);
    expect(p.torch.cells).toBe(1);
    expect(p.equipEnd - m.time).toBeLessThan(0.21);
    go(0.4);
    go(0.05, { lampFix: true });
    go(TORCH.cell.gun + 0.3);
    expect(seen).toContain('fresh');
    expect([p.torch.cells, p.gear.use]).toEqual([0, null]);
    expect(p.torch.gun).toBeGreaterThan(0.98);
    // without one there is nothing to do; the supplies in the shed fill them up
    p.torch.gun = 0.1;
    go(0.05, { lampFix: true });
    expect(p.gear.use).toBe(null);
    expect(TORCH_CELLS).toBe(2);
  });

  it('goes out by a hard blow only, never twice within three minutes, and comes on again by a hand on the housing', () => {
    const { m, p, go, seen } = start('nw');
    m.rand = () => 0;
    loosen(m, p, TORCH.blow - 1);
    expect(p.torch.fault).toBe(false);
    loosen(m, p, TORCH.blow + 5);
    go(0.1);
    expect([p.torch.fault, p.lamp]).toEqual([true, false]);
    // the first time it does not help, the second time it always does
    m.rand = () => 0.99;
    go(0.05, { lampFix: true });
    expect(p.gear.use?.item).toBe('knock');
    go(TORCH.knock.gun + 0.3);
    expect(p.torch.fault).toBe(true);
    go(0.05, { lampFix: true });
    go(TORCH.meets.gun - 0.1);
    expect(p.lamp).toBe(false);
    go(0.1);
    expect([p.torch.fault, p.lamp]).toEqual([false, true]);
    go(0.6);
    m.rand = () => 0;
    loosen(m, p, 60);
    expect(p.torch.fault).toBe(false);
    m.time += TORCH.calm;
    // and not in the moment in which one goes down
    p.hp = 50;
    loosen(m, p, 40);
    expect(p.torch.fault).toBe(false);
    expect(seen.filter((x) => x === 'fault' || x === 'back')).toEqual(['fault', 'back']);
  });

  it('is full again beside a generator that runs', () => {
    const { m, p, go } = start('nw'), at = m.horde!.def.power.at;
    m.horde!.power = true;
    p.torch.gun = 0.2;
    Object.assign(p.move.pos, { x: at.x + 0.9, z: at.z });
    for (let i = 0; i < 40; i++) {
      Object.assign(p.move.pos, { x: at.x + 0.9, z: at.z + 0.6 });
      go(0.25);
    }
    expect(p.torch.gun).toBeGreaterThan(0.6);
  });
});

describe('a weapon put away', () => {
  /** How far one gets in two seconds, straight on, from a start in full run. */
  const pace = (inp: Partial<PlayerInput>): number => {
    const { p, go, m } = start('tdm');
    const at = p.move.pos;
    const best = [...Array(24)].map((_, i) => (i / 24) * Math.PI * 2).map((a) => [m.world.raycast({ x: at.x, y: at.y + 0.5, z: at.z }, { x: Math.sin(a), y: 0, z: Math.cos(a) }, 60)?.t ?? 60, a] as const).sort((a, b) => b[0] - a[0])[0]!;
    go(0.7, { yaw: best[1], fwd: 1, sprint: true, ...inp });
    return Math.hypot(p.move.vel.x, p.move.vel.z);
  };

  it('makes one faster than any weapon does', () => {
    expect(pace({ empty: true }) / pace({})).toBeCloseTo(EMPTY_PACE / WEAPONS.kv7!.moveSpeedMult, 1);
    expect(EMPTY_PACE).toBeGreaterThan(Math.max(...Object.values(WEAPONS).map((w) => w.moveSpeedMult)));
  });

  it('fires nothing, and only after it has come up again', () => {
    const { p, go, m } = start('tdm');
    const mag = p.weapons[0]!.mag;
    go(0.6, { empty: true });
    go(p.weapons[0]!.def.equipTime - 0.05, { fire: true });
    expect(p.weapons[0]!.mag).toBe(mag);
    expect(p.empty).toBe(false);
    expect(p.equipEnd).toBeGreaterThan(m.time);
    go(0.3, { fire: true });
    expect(p.weapons[0]!.mag).toBeLessThan(mag);
  });

  it('goes on loading where it was, once it is back', () => {
    const { p, go } = start('tdm');
    p.weapons[0]!.mag = 0;
    go(0.3, { reload: true });
    expect(p.weapons[0]!.reloading).toBe(true);
    go(1.5, { empty: true });
    expect([p.weapons[0]!.reloading, p.weapons[0]!.mag]).toEqual([false, 0]);
    go(6);
    expect(p.weapons[0]!.mag).toBe(p.weapons[0]!.def.magSize);
  });
});
