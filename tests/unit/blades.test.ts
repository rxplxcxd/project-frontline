/** Fists and blades: what a blow does, whom it reaches, and that Night Watch begins with nothing else. */
import { describe, expect, it } from 'vitest';
import { ARMS, BLADE_IDS, BLADES, emptyPlayerInput, FIST, getMap, isWeaponUnlocked, Match, newProfile, SECOND_IDS, selectScenario, strikeOf, type PlayerInput, type PlayerState } from '@frontline/game-core';

const STEP = 1 / 60;
function duel(second: string, apart: number): { m: Match; a: PlayerState; b: PlayerState; go: (secs: number, inp?: Partial<PlayerInput>) => { hit: string[]; by: (string | undefined)[]; shots: number } } {
  const m = new Match(getMap('blackwater'), { mapId: 'blackwater', mode: 'ffa', botDifficulty: 'regular', seed: 3, scenario: selectScenario('blackwater', 'ffa', 3) } as never);
  const add = (id: string) => m.addPlayer({ id, name: id, team: 0, isBot: false, difficulty: 'regular', primary: 'kv7', secondary: second } as never);
  const a = add('a'), b = add('b');
  let seq = 0;
  const go = (secs: number, inp: Partial<PlayerInput> = {}) => {
    const out = { hit: [] as string[], by: [] as (string | undefined)[], shots: 0 };
    for (let t = 0; t < secs - 1e-6; t += STEP) {
      b.protectedUntil = 0;
      b.move.pos.x = a.move.pos.x;
      b.move.pos.y = a.move.pos.y;
      b.move.pos.z = a.move.pos.z + apart;
      a.input = { ...emptyPlayerInput(), yaw: 0, pitch: 0, slot: 1, seq: ++seq, ...inp } as never;
      b.input = { ...emptyPlayerInput(), yaw: Math.PI, slot: 0, seq } as never;
      m.step(STEP);
      for (const e of m.drainEvents()) {
        if (e.t === 'melee' && e.id === 'a') out.hit.push(e.v), out.by.push(e.by);
        if (e.t === 'fire') out.shots++;
      }
    }
    return out;
  };
  go(3);
  b.gear.armor = 0;
  b.hp = 100;
  return { m, a, b, go };
}

describe('fists', () => {
  it('strike with the weapon away, one after the other while the button is down, and bring nothing back', () => {
    const { a, b, go } = duel('p9', 1.2);
    go(1, { empty: true });
    const r = go(FIST.rest * 2 + 0.05, { empty: true, fire: true });
    expect(a.empty).toBe(true);
    expect([r.shots, r.hit.length]).toEqual([0, 3]);
    expect(r.by.every((x) => x === 'fists')).toBe(true);
    expect(b.alive).toBe(false);
  });
  it('do not reach further than an arm', () => {
    const { b, go } = duel('p9', 3);
    go(1, { empty: true });
    expect(go(0.3, { empty: true, fire: true }).hit).toEqual(['']);
    expect(b.hp).toBe(100);
  });
});

describe('blades', () => {
  it('are weapons for the second place, each with its own damage, reach and pace', () => {
    expect(SECOND_IDS).toEqual(['p9', ...BLADE_IDS]);
    const s = BLADE_IDS.map((id) => BLADES[id]!.strike);
    expect(new Set(s.map((x) => x.damage)).size).toBe(3);
    // the harder it hits and the further it reaches, the longer one waits for the next
    const by = [...s].sort((x, y) => x.damage - y.damage);
    for (const k of ['range', 'rest', 'lands'] as const) expect(by.map((x) => x[k])).toEqual(by.map((x) => x[k]).sort((x, y) => x - y));
    const p = newProfile();
    expect(isWeaponUnlocked(p, 'field')).toBe(true);
    expect(isWeaponUnlocked(p, 'cane')).toBe(false);
  });
  for (const id of BLADE_IDS) it(`${id} strikes with fire, and never fires`, () => {
    const { a, b, go } = duel(id, 1.2), S = strikeOf(id, false)!;
    expect(a.weapons[a.current]!.id).toBe(id);
    const r = go(0.05, { fire: true });
    expect([r.shots, r.hit, r.by]).toEqual([0, ['b'], [id]]);
    expect(b.alive ? 100 - Math.round(b.hp) : 100).toBe(Math.min(100, S.damage));
    expect(ARMS[id]!.magSize).toBe(0);
  });
  it('kill from behind at one blow', () => {
    for (const id of BLADE_IDS) expect(BLADES[id]!.strike.back).toBeGreaterThanOrEqual(100);
  });
});

describe('Night Watch', () => {
  const watch = () => {
    const m = new Match(getMap('dead_freight'), { mapId: 'dead_freight', mode: 'nw', botDifficulty: 'regular', seed: 4, scenario: selectScenario('dead_freight', 'tdm', 4) } as never);
    const p = m.addPlayer({ id: 'a', name: 'a', team: 0, isBot: false, difficulty: 'regular', primary: 'kv7', secondary: 'p9' } as never);
    let seq = 0;
    const go = (secs: number, inp: Partial<PlayerInput> = {}) => {
      for (let t = 0; t < secs - 1e-6; t += STEP) {
        p.input = { ...emptyPlayerInput(), slot: p.current, seq: ++seq, ...inp } as never;
        m.step(STEP);
        m.drainEvents();
      }
    };
    go(1.5);
    return { m, p, go };
  };
  it('begins with a blade and no gun, and the first gun is a matter of the first round', () => {
    const { m, p } = watch(), h = m.horde!, w = h.of.get('a')!;
    expect(p.weapons.map((x) => x.id)).toEqual(['field']);
    const cheapest = Math.min(...h.stations.filter((s) => s.k === 'gun').map((s) => (s as unknown as { cost: number }).cost ?? 1000));
    // six of the first round, one blow each
    expect(w.marks).toBeLessThan(cheapest);
    expect(w.marks + 6 * 110).toBeGreaterThanOrEqual(cheapest);
  });
  for (const id of BLADE_IDS) it(`a walker of the first round falls at one blow of ${id}`, () => {
    const { m, p, go } = watch(), h = m.horde!;
    (h as unknown as { give: (p: PlayerState, id: string, step: number, fit: object) => void }).give(p, id, 0, {});
    go(0.6);
    h.all.splice(0);
    const z = h.add('walker', { x: p.move.pos.x, y: p.move.pos.y, z: p.move.pos.z + 1.3 }), marks = h.of.get('a')!.marks;
    // (it stands up first)
    for (let i = 0; i < 150; i++) {
      Object.assign(z.move.pos, { x: p.move.pos.x, y: p.move.pos.y, z: p.move.pos.z + 1.3 });
      p.hp = 100;
      go(STEP, { yaw: 0 });
    }
    expect(z.hp).toBe(90);
    go(0.05, { yaw: 0, fire: true });
    expect(z.hp).toBeLessThanOrEqual(0);
    expect(h.of.get('a')!.marks - marks).toBe(110);
  });
});
