/** Every weapon against its own table, fired in a real match: damage by distance and zone, shots and time to kill, rate, magazine, what it goes through. */
import { describe, expect, it } from 'vitest';
import {
  ATTACHMENTS, applyAttachments, CollisionWorld, damageAt, emptyPlayerInput, fireInterval, getMap, makeBox, Match, selectScenario, shotsToKill, traceShot, ttkMs, WEAPONS,
  type HitZone, type Loadout, type PlayerState, type SurfaceMaterial, type WeaponDef,
} from '@frontline/game-core';

const STEP = 1 / 60, MAP = getMap('blackwater');
type Hit = { v: string; dmg: number; zone: HitZone; t: number };

/** Two or more people on an empty plain; the first fires at a point on the second. */
class Range {
  readonly m = new Match(MAP, { mapId: 'blackwater', mode: 'ffa', botDifficulty: 'regular', seed: 7, scenario: selectScenario('blackwater', 'ffa', 1) });
  readonly me: PlayerState;
  readonly others: PlayerState[] = [];
  readonly hits: Hit[] = [];
  readonly shots: number[] = [];
  aim = { x: 0, y: 1.2, z: 0 };

  constructor(id: string, dist: number[], loadout: Loadout = {}) {
    const w = new CollisionWorld();
    w.add(makeBox(-400, -1, -400, 400, 0, 400, 'concrete'));
    (this.m as { world: CollisionWorld }).world = w;
    this.me = this.m.addPlayer({ id: 'me', name: 'me', primary: id, secondary: 'p9', loadouts: { [id]: loadout } });
    dist.forEach((_, i) => this.others.push(this.m.addPlayer({ id: `t${i}`, name: `t${i}`, primary: 'kv7', secondary: 'p9' })));
    for (let i = 0; i < 60 * 4 && ![this.me, ...this.others].every((p) => p.alive); i++) this.m.step(STEP);
    this.set(this.me, 0);
    this.others.forEach((p, i) => this.set(p, dist[i]!));
    if (this.weapon.id !== id) this.me.current = this.me.weapons.findIndex((x) => x.id === id);
    this.me.input.ads = true;
    this.run(2);
    this.hits.length = this.shots.length = 0;
  }
  get weapon() { return this.me.weapons[this.me.current]!; }
  private set(p: PlayerState, z: number) {
    Object.assign(p.move.pos, { x: 0, y: 0.001, z });
    Object.assign(p.move.vel, { x: 0, y: 0, z: 0 });
    p.move.onGround = true;
    p.protectUntil = 0;
    p.input = { ...emptyPlayerInput() };
  }
  /** `fire(t)`: whether the trigger is held */
  run(secs: number, fire: (t: number) => boolean = () => false, stop: () => boolean = () => false) {
    for (let i = 0; i * STEP < secs && !stop(); i++) {
      const eye = this.me.move.pos.y + this.me.move.eye, d = this.aim;
      Object.assign(this.me.input, { fire: fire(i * STEP), at: { ...d }, yaw: Math.atan2(d.x, d.z), pitch: -Math.atan2(d.y - eye, Math.hypot(d.x, d.z)) });
      this.weapon.bloom = 0; // the tables are about the bullet, not about the hand
      this.m.step(STEP);
      for (const e of this.m.drainEvents()) {
        if (e.t === 'shot' && e.id === 'me') this.shots.push(this.m.time);
        if (e.t === 'hit' && e.a === 'me') this.hits.push({ v: e.v, dmg: e.dmg, zone: e.zone, t: this.m.time });
      }
    }
  }
}

const HEIGHT: Record<HitZone, number> = { head: 1.8 - 0.17, torso: 1.2, legs: 0.45 };
const pull = (d: WeaponDef) => (d.fireMode === 'auto' ? () => true : (t: number) => Math.floor(t * 30) % 2 === 0);

describe.each(Object.values(WEAPONS))('$name against its table', (def) => {
  const D = def.damage;
  const places = [5, D.rangeStart * 0.9, (D.rangeStart + D.rangeEnd) / 2, D.rangeEnd * 1.3];

  it('does the damage of the table at every distance and in every zone', () => {
    for (const zone of ['head', 'torso', 'legs'] as const) for (const z of places) {
      const r = new Range(def.id, [z]);
      r.aim = { x: 0, y: r.others[0]!.move.height - 1.8 + HEIGHT[zone], z };
      // a shotgun's cone is wider than a zone: close up only, and pellet by pellet through the trace below
      if (def.pellets > 1) {
        const eye = { x: 0, y: r.aim.y, z: 0 };
        const tr = traceShot(r.m.world, eye, { x: 0, y: 0, z: 1 }, def.range, [{ id: 'x', pos: { x: 0, y: 0, z }, height: 1.8, alive: true }], 'me', def.penetration);
        expect(tr.hit?.zone).toBe(zone);
        continue;
      }
      r.me.adsT = 1;
      r.weapon.def.spread.ads = 0;
      r.run(1, pull(def), () => r.hits.length > 0);
      const text = `${zone} at ${z.toFixed(1)} m`;
      expect(r.hits[0]?.zone, text).toBe(zone);
      const eyeY = r.me.move.pos.y + r.me.move.eye;
      const far = Math.hypot(z, r.aim.y - eyeY);
      expect(Math.abs(r.hits[0]!.dmg - damageAt(def, far, zone)), text).toBeLessThanOrEqual(1);
    }
  });

  it('kills in the shots and the time the table promises', () => {
    if (def.pellets > 1) {
      const r = new Range(def.id, [4]);
      r.aim.z = 4;
      r.run(4, pull(def), () => !r.others[0]!.alive);
      expect(r.others[0]!.alive).toBe(false);
      expect(r.shots.length).toBeLessThanOrEqual(shotsToKill(def, 4) + 1);
      return;
    }
    for (const z of places) {
      const r = new Range(def.id, [z]);
      r.aim.z = z;
      r.weapon.def.spread.ads = 0;
      r.run(8, pull(def), () => !r.others[0]!.alive);
      expect(r.shots.length, `at ${z} m`).toBe(shotsToKill(def, z));
      expect(Math.abs((r.shots.at(-1)! - r.shots[0]!) * 1000 - ttkMs(def, z)), `at ${z} m`).toBeLessThan(def.fireMode === 'auto' ? 20 : 70);
    }
  });

  it('fires at its rate until the magazine is empty, and loads what belongs into it', () => {
    const r = new Range(def.id, [300]);
    r.aim = { x: 0, y: 40, z: -100 };
    const full = r.weapon.mag;
    expect(full).toBe(def.magSize);
    r.run(def.magSize * fireInterval(def) * 1.4 + 2, pull(def), () => r.weapon.mag === 0);
    expect(r.shots.length).toBe(def.magSize);
    const each = (r.shots.at(-1)! - r.shots[0]!) / (def.magSize - 1);
    expect(each / fireInterval(def)).toBeGreaterThan(0.99);
    expect(each / fireInterval(def)).toBeLessThan(def.fireMode === 'auto' ? 1.01 : 1.4);
    const had = r.weapon.reserve;
    r.run(12, undefined, () => r.weapon.mag === def.magSize);
    expect(r.weapon.mag).toBe(def.magSize);
    expect(r.weapon.reserve).toBe(had - def.magSize);
  });
});

describe('attachments in a match', () => {
  it('every one changes the weapon in the hands exactly as its text says, and nothing it does not name', () => {
    for (const def of Object.values(WEAPONS)) for (const a of Object.values(ATTACHMENTS)) {
      if (!def.slots.includes(a.slot) || !a.classes.includes(def.class)) continue;
      const is = applyAttachments(def, { [a.slot]: a.id } as Loadout), m = a.mods, text = `${def.id} with ${a.id}`;
      expect(is.damage.rangeEnd, text).toBeCloseTo(def.damage.rangeEnd * (m.damageRange ?? 1));
      expect([is.damage.max, is.damage.min, is.rpm, is.pellets, is.penetration], text).toEqual([def.damage.max, def.damage.min, def.rpm, def.pellets, def.penetration]);
      expect(is.recoil.vertical, text).toBeCloseTo(def.recoil.vertical * (m.recoilV ?? 1));
      expect(is.recoil.horizontal, text).toBeCloseTo(def.recoil.horizontal * (m.recoilH ?? 1));
      expect(is.adsTime, text).toBeCloseTo(def.adsTime * (m.adsTime ?? 1));
      expect(is.magSize, text).toBe(Math.round(def.magSize * (m.magSize ?? 1)));
      expect(is.reloadTime, text).toBeCloseTo(def.reloadTime * (m.reloadTime ?? 1));
    }
  });
  it('the longer barrel carries the damage further in a real shot', () => {
    const z = WEAPONS.kv7!.damage.rangeEnd, dmg = (l: Loadout) => {
      const r = new Range('kv7', [z], l);
      r.aim.z = z;
      r.weapon.def.spread.ads = 0;
      r.run(1, () => true, () => r.hits.length > 0);
      return r.hits[0]!.dmg;
    };
    expect(dmg({ barrel: 'longbarrel' })).toBeGreaterThan(dmg({}));
  });
});

describe('what a bullet goes through', () => {
  const left = (id: string, mat: SurfaceMaterial, thick: number) => {
    const w = new CollisionWorld();
    w.add({ ...makeBox(-2, 0, 5, 2, 3, 5 + thick, mat), flags: 16 });
    const tr = traceShot(w, { x: 0, y: 1.2, z: 0 }, { x: 0, y: 0, z: 1 }, 100, [{ id: 'x', pos: { x: 0, y: 0, z: 9 }, height: 1.8, alive: true }], 'me', WEAPONS[id]!.penetration);
    return tr.hit ? tr.damageMult : 0;
  };
  it('metal takes more out of it than wood, concrete more than metal; a stronger weapon keeps more', () => {
    for (const id of ['kv7', 'vx9', 'sr3', 'lr50', 'p9']) {
      expect(left(id, 'wood', 0.1)).toBeGreaterThan(left(id, 'metal', 0.1));
      expect(left(id, 'metal', 0.1)).toBeGreaterThan(left(id, 'concrete', 0.1));
      expect(left(id, 'concrete', 0.1)).toBeGreaterThan(0);
    }
    const wood = ['p9', 'vx9', 'kv7', 'sr3', 'lr50'].map((id) => left(id, 'wood', 0.1));
    expect(wood).toEqual([...wood].sort((a, b) => a - b));
    expect(left('m12', 'wood', 0.1)).toBe(0);
    expect(left('lr50', 'concrete', 1.2)).toBe(0);
  });
  it('a rifle round goes on through one body with less behind it; a pistol round stays', () => {
    const r = new Range('lr50', [20, 24, 28]);
    r.aim.z = 20; r.aim.y = r.me.move.pos.y + r.me.move.eye - 0.35;
    r.weapon.def.spread.ads = 0;
    for (const p of r.others) p.hp = 60;
    r.run(1, pull(WEAPONS.lr50!), () => r.shots.length > 0);
    expect(r.hits.map((h) => h.v)).toEqual(['t0', 't1']);
    expect(r.hits[1]!.dmg).toBeLessThan(r.hits[0]!.dmg);
    expect(r.me.stats.medals.collateral).toBe(1);
    const p = new Range('kv7', [10, 12]);
    p.aim.z = 10;
    p.weapon.def.spread.ads = 0;
    p.run(1, () => true, () => p.shots.length > 0);
    expect(p.hits.map((h) => h.v)).toEqual(['t0']);
  });
});
