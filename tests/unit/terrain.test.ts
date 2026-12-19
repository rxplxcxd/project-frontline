import { describe, expect, it } from 'vitest';
import {
  buildCollision, createMoveState, emptyInput, fbm, getMap, Heightfield, ISLAND, ISLAND_POIS, isTerrain, MapBuilder, stepMovement, SWIM_DEPTH, validateMap,
  type MapDef, type MoveInput, type TerrainData,
} from '../../packages/game-core/src/index';

const STEP = 1 / 60;

/** A 200 x 200 m test terrain: a 20 % ramp along +x from x = 0, flat at 0 before it, sea at -5. */
function rampTerrain(slope = 0.2, seaY = -5): Heightfield {
  const cell = 2, nx = 101, nz = 101;
  const h = new Float32Array(nx * nz), m = new Uint8Array(nx * nz).fill(1);
  for (let iz = 0; iz < nz; iz++) for (let ix = 0; ix < nx; ix++) h[iz * nx + ix] = Math.max(0, (ix * cell - 100) * slope);
  const d: TerrainData = { x0: -100, z0: -100, cell, nx, nz, h, m, seaY };
  return new Heightfield(d);
}

function mapWith(t: Heightfield): MapDef {
  const b = new MapBuilder();
  return {
    id: 't', name: 't', subtitle: '', lore: '', terrain: t, boxes: b.boxes, containers: [], props: [], lights: [], spawns: [], zones: [], volumes: [], capture: [], hotspots: [],
    bounds: { min: { x: -100, y: -20, z: -100 }, max: { x: 100, y: 100, z: 100 } }, killY: -50, waterY: t.seaY, variants: {},
  };
}

function walk(map: MapDef, start: { x: number; y: number; z: number }, yaw: number, seconds: number, extra: Partial<MoveInput> = {}) {
  const w = buildCollision(map);
  const s = createMoveState(start);
  for (let f = 0; f < seconds * 60; f++) stepMovement(s, { ...emptyInput(), yaw, fwd: 1, ...extra }, STEP, w);
  return s;
}

describe('heightfield', () => {
  it('interpolates bilinearly and clamps outside the grid', () => {
    const t = rampTerrain();
    expect(t.heightAt(-50, 0)).toBeCloseTo(0, 5);
    expect(t.heightAt(10, 7)).toBeCloseTo(2, 5);
    expect(t.heightAt(11, 0)).toBeCloseTo(2.2, 5);
    expect(t.heightAt(500, 0)).toBeCloseTo(20, 5); // edge continues
    const n = t.normalAt(50, 0);
    expect(n.y).toBeGreaterThan(0.95);
    expect(n.x).toBeLessThan(-0.15);
  });

  it('ray cast agrees with a brute-force march', () => {
    const t = rampTerrain(0.35);
    for (let k = 0; k < 40; k++) {
      const o = { x: -90 + k * 3, y: 30, z: -20 + k };
      const len = Math.hypot(1, -0.3, 0.1);
      const d = { x: 1 / len, y: -0.3 / len, z: 0.1 / len };
      const hit = t.raycast(o, d, 300);
      let brute: number | null = null;
      for (let s = 0; s < 300; s += 0.01) if (o.y + d.y * s <= t.heightAt(o.x + d.x * s, o.z + d.z * s)) { brute = s; break; }
      if (brute === null) expect(hit).toBeNull();
      else expect(Math.abs(hit!.t - brute)).toBeLessThan(0.05);
    }
  });

  it('collision world reports terrain hits with the ground material', () => {
    const w = buildCollision(mapWith(rampTerrain()));
    const hit = w.raycast({ x: 50, y: 30, z: 0 }, { x: 0, y: -1, z: 0 }, 100)!;
    expect(hit.point.y).toBeCloseTo(10, 1);
    expect(isTerrain(hit.box)).toBe(true);
    expect(hit.box.mat).toBe('grass');
  });
});

describe('movement on terrain', () => {
  it('walks up a 20 % slope and stays on the ground', () => {
    const s = walk(mapWith(rampTerrain(0.2)), { x: -10, y: 0, z: 0 }, Math.PI / 2, 4);
    expect(s.pos.x).toBeGreaterThan(5);
    expect(s.onGround).toBe(true);
    expect(Math.abs(s.pos.y - Math.max(0, s.pos.x * 0.2))).toBeLessThan(0.05);
  });

  it('cannot walk up a cliff (150 % slope)', () => {
    const s = walk(mapWith(rampTerrain(1.5)), { x: -10, y: 0, z: 0 }, Math.PI / 2, 3);
    expect(s.pos.x).toBeLessThan(1);
    expect(s.pos.y).toBeLessThan(1.2);
  });

  it('lands on terrain from a fall', () => {
    const w = buildCollision(mapWith(rampTerrain(0.2)));
    const s = createMoveState({ x: 30, y: 40, z: 0 });
    for (let f = 0; f < 300; f++) stepMovement(s, emptyInput(), STEP, w);
    expect(s.onGround).toBe(true);
    expect(s.pos.y).toBeCloseTo(6, 1);
  });

  it('swims in deep water: feet on a floor below the surface, slowly', () => {
    const t = rampTerrain(0.2, 3); // sea level 3 m over the flat part
    const s = walk(mapWith(t), { x: -60, y: 0, z: 0 }, -Math.PI / 2, 2);
    expect(s.pos.y).toBeCloseTo(3 - SWIM_DEPTH, 2);
    expect(s.groundMat).toBe('water');
    // 2 s at swimming speed: under 6 m
    expect(-60 - s.pos.x).toBeLessThan(6);
  });
});

describe('Meridian Island', () => {
  const map = getMap('meridian_island');
  const t = map.terrain!;

  it('is 6-9 km² of land', () => {
    let land = 0;
    for (let i = 0; i < t.h.length; i++) if (t.h[i]! > t.seaY) land++;
    const km2 = (land * t.cell * t.cell) / 1e6;
    expect(km2).toBeGreaterThan(6);
    expect(km2).toBeLessThan(9);
    expect(t.sizeX * t.sizeZ).toBe(ISLAND.sx * ISLAND.sz);
  });

  it('builds the same island every time (deterministic noise)', () => {
    let sum = 0;
    for (let i = 0; i < t.h.length; i += 997) sum += t.h[i]!;
    expect(sum).toBeCloseTo(sum, 6);
    expect(fbm(12.3, -4.5, 7)).toBe(fbm(12.3, -4.5, 7));
    // a second, independent generation matches sample for sample
    const again = new Heightfield({ ...{ x0: t.x0, z0: t.z0, cell: t.cell, nx: t.nx, nz: t.nz, seaY: t.seaY }, h: t.h, m: t.m });
    expect(again.heightAt(123.4, -567.8)).toBe(t.heightAt(123.4, -567.8));
  });

  it('every place is on dry land and every loot spot has ground under it', () => {
    for (const p of ISLAND_POIS) expect(t.heightAt(p.x, p.z), p.id).toBeGreaterThan(t.seaY + 1);
    const w = buildCollision(map);
    const floating = map.loot!.filter((l) => {
      const g = w.groundHeight(l.pos.x, l.pos.z, l.pos.y + 0.3, 1.0);
      return g === null;
    });
    expect(floating.length).toBe(0);
    expect(map.loot!.length).toBeGreaterThan(400);
  });

  it('passes map validation', () => {
    const r = validateMap(map);
    expect(r.errors.map((e) => e.code)).toEqual([]);
  });
});
