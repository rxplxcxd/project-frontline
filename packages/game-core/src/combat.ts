import { dirFromYawPitch, hash01, type Vec3 } from './math.js';
import { BoxFlag, raySlab, type Box, type CollisionWorld, type SurfaceMaterial } from './world.js';
import type { HitZone, WeaponDef } from './weapons.js';

export interface HitTarget {
  id: string;
  pos: Vec3;
  height: number;
  alive: boolean;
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
  /** World boxes the shot struck, in order (destructibles take damage from these). */
  struck: Box[];
}

/**
 * Hitscan trace with single-surface penetration through PENETRABLE boxes.
 */
export function traceShot(world: CollisionWorld, origin: Vec3, dir: Vec3, range: number, targets: HitTarget[], shooterId: string, penetration: number): TraceResult {
  const impacts: Impact[] = [];
  const struck: Box[] = [];
  let o = { ...origin };
  let travelled = 0;
  let mult = 1;
  let pens = 0;
  for (let iter = 0; iter < 3; iter++) {
    const remaining = range - travelled;
    const wh = world.raycast(o, dir, remaining, BoxFlag.SHOOT_THROUGH | BoxFlag.INVISIBLE);
    const wallT = wh ? wh.t : remaining;
    // players
    let best: PlayerHit | null = null;
    for (const tg of targets) {
      if (!tg.alive || tg.id === shooterId) continue;
      const ph = rayPlayer(o, dir, tg.pos, tg.height, best ? best.t : wallT);
      if (ph) best = { ...ph, id: tg.id };
    }
    if (best) {
      const end = { x: o.x + dir.x * best.t, y: o.y + dir.y * best.t, z: o.z + dir.z * best.t };
      return { end, dist: travelled + best.t, hit: best, impacts, damageMult: mult, struck };
    }
    if (!wh) {
      const end = { x: o.x + dir.x * remaining, y: o.y + dir.y * remaining, z: o.z + dir.z * remaining };
      return { end, dist: range, hit: null, impacts, damageMult: mult, struck };
    }
    const canPen = (wh.box.flags & BoxFlag.PENETRABLE) !== 0 && penetration > 0.25 && pens === 0;
    impacts.push({ point: wh.point, normal: wh.normal, mat: wh.box.mat, pen: canPen });
    struck.push(wh.box);
    if (!canPen) return { end: wh.point, dist: travelled + wh.t, hit: null, impacts, damageMult: mult, struck };
    // find exit point through the box
    const far = { x: wh.point.x + dir.x * 8, y: wh.point.y + dir.y * 8, z: wh.point.z + dir.z * 8 };
    const back = { x: -dir.x, y: -dir.y, z: -dir.z };
    const ex = raySlab(far, back, wh.box.min, wh.box.max, 8);
    const thickness = ex ? Math.max(0, 8 - ex.t) : 1;
    if (thickness > 0.6 + penetration * 0.6) return { end: wh.point, dist: travelled + wh.t, hit: null, impacts, damageMult: mult, struck };
    pens++;
    mult *= 0.45 + penetration * 0.35;
    const exitT = wh.t + thickness + 0.01;
    travelled += exitT;
    o = { x: o.x + dir.x * exitT, y: o.y + dir.y * exitT, z: o.z + dir.z * exitT };
  }
  return { end: o, dist: travelled, hit: null, impacts, damageMult: mult, struck };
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
  sliding: boolean;
}

export function currentSpread(w: WeaponDef, c: SpreadContext): number {
  const base = w.spread.hip + (w.spread.ads - w.spread.hip) * c.ads;
  let s = base + c.bloom;
  s += w.spread.moveAdd * c.moving * (1 - c.ads * 0.7);
  if (c.airborne) s += w.spread.airAdd;
  if (c.crouch) s *= 0.85;
  if (c.sliding) s += w.spread.moveAdd * 0.5;
  return Math.max(0, s);
}
