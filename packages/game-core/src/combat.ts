import { dirFromYawPitch, hash01, type Vec3 } from './math.js';
import { BoxFlag, raySlab, type Box, type CollisionWorld, type SurfaceMaterial } from './world.js';
import type { HitZone, WeaponDef } from './weapons.js';

export interface HitTarget {
  id: string;
  pos: Vec3;
  height: number;
  alive: boolean;
  /** body yaw while prone: the hitboxes then lie along the ground instead of standing up */
  prone?: number | null;
}

/**
 * Prone hitboxes in the body frame (+z = where the player faces, origin = the player's position).
 * The head sits just ahead of the position (where the prone camera is), torso and legs trail behind,
 * matching the lying rig on the client.
 */
export const PRONE_BOXES = {
  head: { x: 0, y: 0.3, z: 0.12, r: 0.15 },
  torso: { min: { x: -0.24, y: 0, z: -0.62 }, max: { x: 0.24, y: 0.36, z: 0.0 } },
  legs: { min: { x: -0.22, y: 0, z: -1.5 }, max: { x: 0.22, y: 0.24, z: -0.62 } },
} as const;

/** Where to aim at a player (bots, assists): head and chest centres, prone players lying along their yaw. */
export function targetPoints(pos: Vec3, height: number, prone: number | null): { head: Vec3; chest: Vec3 } {
  if (prone == null) {
    return { head: { x: pos.x, y: pos.y + height - 0.17, z: pos.z }, chest: { x: pos.x, y: pos.y + height * 0.62, z: pos.z } };
  }
  const fx = Math.sin(prone), fz = Math.cos(prone);
  const H = PRONE_BOXES.head;
  return {
    head: { x: pos.x + fx * H.z, y: pos.y + H.y, z: pos.z + fz * H.z },
    chest: { x: pos.x - fx * 0.3, y: pos.y + 0.2, z: pos.z - fz * 0.3 },
  };
}

/** Ray vs prone hitboxes: the ray goes into the body frame, then the same sphere / slab tests. */
export function rayProne(o: Vec3, d: Vec3, p: Vec3, yaw: number, maxT: number): PlayerHit | null {
  const c = Math.cos(yaw), s = Math.sin(yaw);
  // world -> body: x' = x cos - z sin, z' = x sin + z cos (forward (sin, cos) maps to +z)
  const rx = o.x - p.x, rz = o.z - p.z;
  const lo = { x: rx * c - rz * s, y: o.y - p.y, z: rx * s + rz * c };
  const ld = { x: d.x * c - d.z * s, y: d.y, z: d.x * s + d.z * c };
  // broad phase: 1.8 m around the body's middle
  const mx = lo.x, mz = lo.z + 0.6;
  const along = mx * ld.x + mz * ld.z;
  if (mx * mx + mz * mz - (along * along) / Math.max(1e-9, ld.x * ld.x + ld.z * ld.z) > 1.8 * 1.8 && Math.abs(ld.y) < 0.95) return null;
  let best: PlayerHit | null = null;
  const H = PRONE_BOXES.head;
  const ox = lo.x - H.x, oy = lo.y - H.y, oz = lo.z - H.z;
  const b = ox * ld.x + oy * ld.y + oz * ld.z;
  const disc = b * b - (ox * ox + oy * oy + oz * oz - H.r * H.r);
  if (disc >= 0) {
    const t = -b - Math.sqrt(disc);
    if (t > 0 && t < maxT) best = { id: '', zone: 'head', t };
  }
  const tr = raySlab(lo, ld, PRONE_BOXES.torso.min, PRONE_BOXES.torso.max, best ? best.t : maxT);
  if (tr && tr.t > 0) best = { id: '', zone: 'torso', t: tr.t };
  const lr = raySlab(lo, ld, PRONE_BOXES.legs.min, PRONE_BOXES.legs.max, best ? best.t : maxT);
  if (lr && lr.t > 0) best = { id: '', zone: 'legs', t: lr.t };
  return best;
}

export interface PlayerHit {
  id: string;
  zone: HitZone;
  t: number;
}

/** Ray vs player hitboxes (head sphere, torso box, legs box). */
export function rayPlayer(o: Vec3, d: Vec3, p: Vec3, h: number, maxT: number): PlayerHit | null {
  // broad phase: capsule-ish bound
  const cx = p.x - o.x, cz = p.z - o.z;
  const along = cx * d.x + cz * d.z;
  const perp2 = cx * cx + cz * cz - along * along / Math.max(1e-9, d.x * d.x + d.z * d.z);
  if (perp2 > 0.8 * 0.8 && Math.abs(d.y) < 0.95) return null;
  let best: PlayerHit | null = null;
  // head
  const hc = { x: p.x, y: p.y + h - 0.17, z: p.z };
  const hr = 0.155;
  const ox = o.x - hc.x, oy = o.y - hc.y, oz = o.z - hc.z;
  const b = ox * d.x + oy * d.y + oz * d.z;
  const c = ox * ox + oy * oy + oz * oz - hr * hr;
  const disc = b * b - c;
  if (disc >= 0) {
    const t = -b - Math.sqrt(disc);
    if (t > 0 && t < maxT) best = { id: '', zone: 'head', t };
  }
  const torsoBot = p.y + h * 0.47;
  const torsoTop = p.y + h - 0.31;
  const tr = raySlab(o, d, { x: p.x - 0.25, y: torsoBot, z: p.z - 0.25 }, { x: p.x + 0.25, y: torsoTop, z: p.z + 0.25 }, best ? best.t : maxT);
  if (tr && tr.t > 0) best = { id: '', zone: 'torso', t: tr.t };
  const lr = raySlab(o, d, { x: p.x - 0.21, y: p.y, z: p.z - 0.21 }, { x: p.x + 0.21, y: torsoBot, z: p.z + 0.21 }, best ? best.t : maxT);
  if (lr && lr.t > 0) best = { id: '', zone: 'legs', t: lr.t };
  return best;
}

export interface Impact {
  point: Vec3;
  normal: Vec3;
  mat: SurfaceMaterial;
  /** true if the bullet continued through */
  pen: boolean;
}

export interface TraceResult {
  end: Vec3;
  dist: number;
  hit: PlayerHit | null;
  impacts: Impact[];
  /** Damage multiplier from penetrated surfaces. */
  damageMult: number;
  /** World boxes the shot struck, in order, and where: what the destruction system damages. */
  struck: { box: Box; point: Vec3 }[];
  /** Glass and railings it went through on the way (`t`: distance from the muzzle). */
  passed: { t: number; box: Box }[];
}

/**
 * Hitscan trace with single-surface penetration through PENETRABLE boxes.
 */
export function traceShot(world: CollisionWorld, origin: Vec3, dir: Vec3, range: number, targets: HitTarget[], shooterId: string, penetration: number): TraceResult {
  const impacts: Impact[] = [];
  const struck: TraceResult['struck'] = [], passed: TraceResult['passed'] = [], seen: TraceResult['passed'] = [];
  /** Notes what the bullet passed up to `t` metres from here. */
  const pass = (t: number) => {
    for (const s of seen) if (s.t < t) passed.push({ t: travelled + s.t, box: s.box });
    seen.length = 0;
  };
  // (written out: an engine's vector keeps its numbers behind getters, which a copy with `...` loses)
  let o: Vec3 = { x: origin.x, y: origin.y, z: origin.z };
  let travelled = 0;
  let mult = 1;
  let pens = 0;
  for (let iter = 0; iter < 3; iter++) {
    const remaining = range - travelled;
    const wh = world.raycast(o, dir, remaining, BoxFlag.SHOOT_THROUGH | BoxFlag.INVISIBLE, seen);
    const wallT = wh ? wh.t : remaining;
    // players
    let best: PlayerHit | null = null;
    for (const tg of targets) {
      if (!tg.alive || tg.id === shooterId) continue;
      const ph: PlayerHit | null = tg.prone != null ? rayProne(o, dir, tg.pos, tg.prone, best ? best.t : wallT) : rayPlayer(o, dir, tg.pos, tg.height, best ? best.t : wallT);
      if (ph) best = { ...ph, id: tg.id };
    }
    if (best) {
      const end = { x: o.x + dir.x * best.t, y: o.y + dir.y * best.t, z: o.z + dir.z * best.t };
      pass(best.t);
      return { end, dist: travelled + best.t, hit: best, impacts, damageMult: mult, struck, passed };
    }
    pass(wallT);
    if (!wh) {
      const end = { x: o.x + dir.x * remaining, y: o.y + dir.y * remaining, z: o.z + dir.z * remaining };
      return { end, dist: range, hit: null, impacts, damageMult: mult, struck, passed };
    }
    const canPen = (wh.box.flags & BoxFlag.PENETRABLE) !== 0 && penetration > 0.25 && pens === 0;
    impacts.push({ point: wh.point, normal: wh.normal, mat: wh.box.mat, pen: canPen });
    struck.push({ box: wh.box, point: wh.point });
    if (!canPen) return { end: wh.point, dist: travelled + wh.t, hit: null, impacts, damageMult: mult, struck, passed };
    // find exit point through the box
    const far = { x: wh.point.x + dir.x * 8, y: wh.point.y + dir.y * 8, z: wh.point.z + dir.z * 8 };
    const back = { x: -dir.x, y: -dir.y, z: -dir.z };
    const ex = raySlab(far, back, wh.box.min, wh.box.max, 8);
    const thickness = ex ? Math.max(0, 8 - ex.t) : 1;
    if (thickness > 0.6 + penetration * 0.6) return { end: wh.point, dist: travelled + wh.t, hit: null, impacts, damageMult: mult, struck, passed };
    pens++;
    mult *= 0.45 + penetration * 0.35;
    const exitT = wh.t + thickness + 0.01;
    travelled += exitT;
    o = { x: o.x + dir.x * exitT, y: o.y + dir.y * exitT, z: o.z + dir.z * exitT };
  }
  return { end: o, dist: travelled, hit: null, impacts, damageMult: mult, struck, passed };
}

/**
 * Deterministic spread direction for a given shot (client and server agree).
 */
export function spreadDir(yaw: number, pitch: number, cone: number, seedA: number, seedB: number, pellet = 0): Vec3 {
  if (cone <= 0) return dirFromYawPitch(yaw, pitch);
  const r = Math.sqrt(hash01(seedA, seedB, pellet, 17)) * cone;
  const th = hash01(seedA, seedB, pellet, 91) * Math.PI * 2;
  return dirFromYawPitch(yaw + Math.cos(th) * r, pitch + Math.sin(th) * r);
}

export interface SpreadContext {
  ads: number; // 0..1
  moving: number; // 0..1
  airborne: boolean;
  bloom: number;
  crouch: boolean;
  /** Lying prone (steadier than crouching). */
  prone?: boolean;
  sliding: boolean;
}

export function currentSpread(w: WeaponDef, c: SpreadContext): number {
  const base = w.spread.hip + (w.spread.ads - w.spread.hip) * c.ads;
  let s = base + c.bloom;
  s += w.spread.moveAdd * c.moving * (1 - c.ads * 0.7);
  if (c.airborne) s += w.spread.airAdd;
  if (c.crouch) s *= 0.85;
  if (c.prone) s *= 0.7;
  if (c.sliding) s += w.spread.moveAdd * 0.5;
  return Math.max(0, s);
}
