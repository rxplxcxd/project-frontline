import type { Vec3 } from './math.js';
import type { Heightfield } from './terrain.js';

export type SurfaceMaterial =
  | 'metal'
  | 'grate'
  | 'concrete'
  | 'asphalt'
  | 'wood'
  | 'water'
  | 'carpet'
  | 'tile'
  | 'sand'
  | 'grass'
  | 'gravel'
  | 'snow'
  | 'ice'
  | 'mud'
  | 'glass'
  | 'rubber';

/** Collision flags. */
export const BoxFlag = {
  NONE: 0,
  /** Bullets pass through (e.g. chain-link, railing gaps). */
  SHOOT_THROUGH: 1,
  /** Blocks movement only for players, invisible (e.g. map bounds). */
  INVISIBLE: 2,
  /** Slippery surface (wet metal / ice) – reduces friction. */
  SLIPPERY: 4,
  /** Not part of nav generation as walkable (e.g. railing tops). */
  NO_WALK: 8,
  /** Can be penetrated by bullets with damage reduction (thin wood, sheet metal). */
  PENETRABLE: 16,
  /** Can be destroyed (fences, doors, crates); see MapBox.hp. */
  DESTRUCTIBLE: 32,
  /** Switched off for good (authoring: a box kept for reference but not simulated). */
  DISABLED: 64,
  /** Mantle reaches higher on this surface (handholds, rungs, cargo nets): 3.2 m instead of 2.2 m. */
  CLIMBABLE: 128,
  /** Keeps people on foot out of a tunnel, not those who ride through on the train (metro.ts). */
  GATE: 256,
} as const;

/**
 * Non-solid volumes: they never block movement or bullets. Ladders and ziplines change how the
 * movement code moves a player inside them; triggers are read by game modes (zones, extraction).
 */
export type VolumeKind = 'trigger' | 'ladder' | 'zipline';

export interface Volume {
  kind: VolumeKind;
  min: Vec3;
  max: Vec3;
  /** Trigger name (e.g. 'extract_a'). */
  id?: string;
  /** Ladder: horizontal unit vector from the ladder toward the climber. */
  normal?: Vec3;
  /** Zipline: the two cable anchors (cable height, not feet). */
  a?: Vec3;
  b?: Vec3;
}

export interface Box {
  min: Vec3;
  max: Vec3;
  mat: SurfaceMaterial;
  flags: number;
  /** Part of something that moves: its number in `CollisionWorld.movers`. */
  mover?: number;
}

/** Something solid that moves as one (machines.ts puts it where it belongs). */
export interface Mover {
  readonly index: number;
  readonly id: string;
  /** Stands where it is until it is gone for good (a bridge): ways are planned over it like over anything that is built. */
  steady?: boolean;
  /** A sheet that stands in a wall: whoever it comes down on is put to one side of it, through this axis. */
  thin?: 'x' | 'z';
  /** Goes into a slot above here: nothing of it is solid higher up. */
  cap?: number;
  /** Can be somewhere else altogether the next moment, with everybody who is on it (metro.ts). */
  far?: boolean;
  /** Its boxes while the offset is nought, and where they are now. */
  readonly home: readonly Box[];
  readonly boxes: Box[];
  /** Is it there at all, and has it been put anywhere yet? */
  on: boolean;
  set: boolean;
  /** Where it is, which way round, and how far it came in the last step (m). */
  readonly at: Vec3;
  turn: 1 | -1;
  readonly d: Vec3;
  /** A turntable (stage.ts): how far it is turned round its middle, as a yaw is, and how far in the last step (rad). */
  angle: number;
  da: number;
  /** Is round itself: its boxes stay as they are while it turns. */
  round?: boolean;
  /** Stands between two quarters: its boxes only say roughly where it is (see `slices` and `slantRay`). */
  slant: boolean;
  /** Where it is in the picture, between two steps, and whether it is in it. */
  readonly show: Vec3;
  showAngle: number;
  shown: boolean;
  /** Around all of it. */
  readonly lo: Vec3;
  readonly hi: Vec3;
  /** Runs over whoever is in its way (a train); others wait. */
  readonly runs: boolean;
  move(to: Vec3, turn: 1 | -1, angle?: number): void;
}

export function emptyMover(index: number, id: string, home: readonly Box[], runs: boolean): Mover {
  const zero = (): Vec3 => ({ x: 0, y: 0, z: 0 });
  const m: Mover = {
    index, id, home, runs, on: false, set: false, at: zero(), turn: 1, d: zero(), angle: 0, da: 0, slant: false, show: zero(), showAngle: 0, shown: false, lo: zero(), hi: zero(),
    boxes: home.map((b) => ({ min: { ...b.min }, max: { ...b.max }, mat: b.mat, flags: b.flags, mover: index })),
    move(to, turn, angle = 0) {
      Object.assign(m.at, to);
      m.turn = turn;
      m.angle = angle;
      const q = angle / (Math.PI / 2), sin = Math.sin(angle), cos = Math.cos(angle);
      m.slant = !m.round && Math.abs(q - Math.round(q)) > 1e-6;
      m.set = true;
      m.lo.x = m.lo.y = m.lo.z = Infinity;
      m.hi.x = m.hi.y = m.hi.z = -Infinity;
      for (let i = 0; i < home.length; i++) {
        const h = home[i]!, b = m.boxes[i]!;
        b.min.x = to.x + (turn > 0 ? h.min.x : -h.max.x);
        b.max.x = to.x + (turn > 0 ? h.max.x : -h.min.x);
        b.min.z = to.z + (turn > 0 ? h.min.z : -h.max.z);
        b.max.z = to.z + (turn > 0 ? h.max.z : -h.min.z);
        if (angle && !m.round) {
          const x = (h.min.x + h.max.x) / 2, z = (h.min.z + h.max.z) / 2, a = (h.max.x - h.min.x) / 2, c = (h.max.z - h.min.z) / 2;
          const mx = to.x + x * cos + z * sin, mz = to.z - x * sin + z * cos, ex = Math.abs(a * cos) + Math.abs(c * sin), ez = Math.abs(a * sin) + Math.abs(c * cos);
          (b.min.x = mx - ex), (b.max.x = mx + ex), (b.min.z = mz - ez), (b.max.z = mz + ez);
        }
        b.min.y = to.y + h.min.y;
        b.max.y = Math.min(to.y + h.max.y, m.cap ?? Infinity);
        m.lo.x = Math.min(m.lo.x, b.min.x);
        m.lo.y = Math.min(m.lo.y, b.min.y);
        m.lo.z = Math.min(m.lo.z, b.min.z);
        m.hi.x = Math.max(m.hi.x, b.max.x);
        m.hi.y = Math.max(m.hi.y, b.max.y);
        m.hi.z = Math.max(m.hi.z, b.max.z);
      }
    },
  };
  return m;
}

/** From a place in the world to one on a turntable that stands at `angle`, and back. */
export function onto(m: Mover, p: Vec3, angle = m.angle, at: Vec3 = m.at): Vec3 {
  const x = p.x - at.x, z = p.z - at.z, y = p.y - at.y;
  if (!angle) return { x, y, z };
  const s = Math.sin(angle), c = Math.cos(angle);
  return { x: x * c - z * s, y, z: x * s + z * c };
}
export function off(m: Mover, p: Vec3, angle = m.angle, at: Vec3 = m.at): Vec3 {
  if (!angle) return { x: p.x + at.x, y: p.y + at.y, z: p.z + at.z };
  const s = Math.sin(angle), c = Math.cos(angle);
  return { x: at.x + p.x * c + p.z * s, y: at.y + p.y, z: at.z - p.x * s + p.z * c };
}
/** How far what is at this place on it came in the last step (m). */
export function went(m: Mover, p: Vec3): Vec3 {
  if (!m.da) return m.d;
  const s = Math.sin(m.da), c = Math.cos(m.da), x = p.x - m.at.x, z = p.z - m.at.z;
  return { x: m.d.x + x * c + z * s - x, y: m.d.y, z: m.d.z - x * s + z * c - z };
}

/** So wide are the strips a slanting thing is made of, for whoever stands or walks beside it (m). */
const STRIP = 0.08;
/**
 * What of a box that stands slanting lies between these corners, as upright strips that together have its shape to a few centimetres.
 * Only what is asked for is cut: that is a handful of strips for one person, and nothing at all while the stage stands.
 */
function slices(m: Mover, i: number, minX: number, minZ: number, maxX: number, maxZ: number, out: Box[]): void {
  const h = m.home[i]!, b = m.boxes[i]!, s = Math.sin(m.angle), c = Math.cos(m.angle);
  const from = Math.max(minX, b.min.x), to = Math.min(maxX, b.max.x), w = Math.max(STRIP, (to - from) / 40);
  for (let k = Math.floor(from / w); k * w < to; k++) {
    // the line x = k + ½ through it: where it goes in and out, in the box's own terms
    const x = (k + 0.5) * w - m.at.x;
    let a = -Infinity, e = Infinity;
    for (const [d, o, lo, hi] of [[-s, x * c, h.min.x, h.max.x], [c, x * s, h.min.z, h.max.z]] as const) {
      const p = (lo - o) / d, q = (hi - o) / d;
      a = Math.max(a, Math.min(p, q));
      e = Math.min(e, Math.max(p, q));
    }
    a += m.at.z;
    e += m.at.z;
    if (e - a < 1e-3 || e <= minZ || a >= maxZ) continue;
    out.push({ min: { x: k * w, y: b.min.y, z: a }, max: { x: (k + 1) * w, y: b.max.y, z: e }, mat: b.mat, flags: b.flags, mover: m.index });
  }
}

export interface RayHit {
  t: number;
  point: Vec3;
  normal: Vec3;
  box: Box;
}

const CELL = 4;
const NIL: Vec3 = { x: 0, y: 0, z: 0 };
/** Stands in `CollisionWorld.boxes` where a box was taken out: too small and far away to matter. */
const GONE: Box = { min: { x: 0, y: -1e9, z: 0 }, max: { x: 0, y: -1e9, z: 0 }, mat: 'metal', flags: 64 };

/**
 * Stand-in boxes for terrain hits (one per surface), so code that reads `hit.box.mat` or
 * `hit.box.flags` works unchanged. Never added to a world; `isTerrain()` tells them apart.
 */
const TERRAIN_BOXES = new Map<SurfaceMaterial, Box>();
export function terrainBox(mat: SurfaceMaterial): Box {
  let b = TERRAIN_BOXES.get(mat);
  if (!b) TERRAIN_BOXES.set(mat, (b = { min: { x: -Infinity, y: -Infinity, z: -Infinity }, max: { x: Infinity, y: -Infinity, z: Infinity }, mat, flags: BoxFlag.NO_WALK }));
  return b;
}
export function isTerrain(b: Box): boolean {
  return TERRAIN_BOXES.get(b.mat) === b;
}

/**
 * Static collision world made of axis-aligned boxes in a 2D (XZ) spatial hash.
 * Shared by client prediction, server authority, bots and nav generation,
 * so every system agrees on what is solid.
 */
export class CollisionWorld {
  readonly boxes: Box[] = [];
  /** Ladders, ziplines and triggers (few per map: a linear scan is fine). */
  readonly volumes: Volume[] = [];
  /** Moving solids (vehicles): checked linearly by every query, never hashed. */
  readonly dynamic: Box[] = [];
  /** Trains, lifts, loads of cranes: each is asked as a whole first, then its boxes. */
  movers: readonly Mover[] = [];
  /** Whoever is asked for sits in the train: what stops people at the mouth of the tunnel is not there for them. */
  riding = false;
  /** Where floors have iced over for the time being (thermal.ts). */
  ice: { min: Vec3; max: Vec3 }[] = [];
  /** How hard an engine blows at a place (0..1), towards -z (desert.ts). */
  gust: ((p: Vec3) => number) | null = null;

  /** The world without anything that moves: for what is worked out once and holds for the whole match. */
  still<T>(f: () => T): T {
    const { movers } = this;
    this.movers = movers.filter((m) => m.steady && m.on);
    try {
      return f();
    } finally {
      this.movers = movers;
    }
  }
  /** Heightfield ground under the boxes (large outdoor maps), or null. */
  terrain: Heightfield | null = null;
  private grid = new Map<number, number[]>();
  private stamp: Uint32Array = new Uint32Array(0);
  private stampId = 1;
  /** Places in `boxes` whose box was taken out. */
  private free: number[] = [];

  add(box: Box): Box {
    const idx = this.free.pop() ?? this.boxes.length;
    this.boxes[idx] = box;
    const x0 = Math.floor(box.min.x / CELL), x1 = Math.floor(box.max.x / CELL);
    const z0 = Math.floor(box.min.z / CELL), z1 = Math.floor(box.max.z / CELL);
    for (let x = x0; x <= x1; x++)
      for (let z = z0; z <= z1; z++) {
        const k = key(x, z);
        let arr = this.grid.get(k);
        if (!arr) this.grid.set(k, (arr = []));
        arr.push(idx);
      }
    return box;
  }

  addVolume(v: Volume): Volume {
    this.volumes.push(v);
    return v;
  }

  /** Takes a volume out (a cable that was shot through). */
  removeVolume(v: Volume): void {
    const i = this.volumes.indexOf(v);
    if (i >= 0) this.volumes.splice(i, 1);
  }

  /** First volume of a kind overlapping a player-sized column at (x, y..y+h, z). */
  volumeAt(kind: VolumeKind, x: number, y: number, z: number, r = 0, h = 0): Volume | null {
    for (const v of this.volumes) {
      if (v.kind !== kind) continue;
      if (x + r >= v.min.x && x - r <= v.max.x && z + r >= v.min.z && z - r <= v.max.z && y + h >= v.min.y && y <= v.max.y) return v;
    }
    return null;
  }

  /**
   * Boxes destroyed at runtime in this world. Kept here, not as a flag on the box, because map
   * definitions (and their boxes) are cached and shared by every match in the process.
   */
  private off = new Set<Box>();

  /** Marks a box destroyed: from now on nothing collides with it or hits it. */
  disable(box: Box): void {
    if (this.off.has(box)) return;
    this.off.add(box);
    this.unlist(box);
  }

  /** Does this box of the map still stand as it was built? */
  stands(box: Box): boolean {
    return !this.off.has(box);
  }

  /** Takes out a box that was added while playing (what is left of a broken wall, a heap of rubble). */
  take(box: Box): void {
    const i = this.unlist(box);
    if (i < 0) return;
    this.boxes[i] = GONE;
    this.free.push(i);
  }

  /** Removes a box from the squares it lies in, so searches no longer meet it. Returns its place, or -1. */
  private unlist(box: Box): number {
    let at = -1;
    const x0 = Math.floor(box.min.x / CELL), x1 = Math.floor(box.max.x / CELL), z0 = Math.floor(box.min.z / CELL), z1 = Math.floor(box.max.z / CELL);
    for (let x = x0; x <= x1; x++)
      for (let z = z0; z <= z1; z++) {
        const arr = this.grid.get(key(x, z));
        if (!arr) continue;
        const k = at < 0 ? arr.findIndex((i) => this.boxes[i] === box) : arr.indexOf(at);
        if (k < 0) continue;
        at = arr[k]!;
        arr.splice(k, 1);
      }
    return at;
  }

  isDisabled(box: Box): boolean {
    return (box.flags & BoxFlag.DISABLED) !== 0 || this.off.has(box);
  }

  private nextStamp(): number {
    if (this.stamp.length < this.boxes.length) this.stamp = new Uint32Array(this.boxes.length + 256);
    this.stampId = (this.stampId + 1) >>> 0;
    if (this.stampId === 0) {
      this.stamp.fill(0);
      this.stampId = 1;
    }
    return this.stampId;
  }

  /** All boxes overlapping the given AABB (strict overlap with epsilon). */
  query(minX: number, minY: number, minZ: number, maxX: number, maxY: number, maxZ: number, out: Box[] = []): Box[] {
    out.length = 0;
    const s = this.nextStamp();
    const x0 = Math.floor(minX / CELL), x1 = Math.floor(maxX / CELL);
    const z0 = Math.floor(minZ / CELL), z1 = Math.floor(maxZ / CELL);
    const e = 1e-6;
    for (let x = x0; x <= x1; x++)
      for (let z = z0; z <= z1; z++) {
        const arr = this.grid.get(key(x, z));
        if (!arr) continue;
        for (const i of arr) {
          if (this.stamp[i] === s) continue;
          this.stamp[i] = s;
          const b = this.boxes[i]!;
          if (b.flags & (this.riding ? BoxFlag.DISABLED | BoxFlag.GATE : BoxFlag.DISABLED) || (this.off.size && this.off.has(b))) continue;
          if (
            b.max.x > minX + e && b.min.x < maxX - e &&
            b.max.y > minY + e && b.min.y < maxY - e &&
            b.max.z > minZ + e && b.min.z < maxZ - e
          )
            out.push(b);
        }
      }
    for (const b of this.dynamic) {
      if (b.flags & BoxFlag.DISABLED || (this.off.size && this.off.has(b))) continue;
      if (b.max.x > minX + e && b.min.x < maxX - e && b.max.y > minY + e && b.min.y < maxY - e && b.max.z > minZ + e && b.min.z < maxZ - e) out.push(b);
    }
    for (const m of this.movers) {
      if (!m.on || m.hi.x <= minX || m.lo.x >= maxX || m.hi.z <= minZ || m.lo.z >= maxZ || m.hi.y <= minY || m.lo.y >= maxY) continue;
      for (let i = 0; i < m.boxes.length; i++) {
        const b = m.boxes[i]!;
        if (!(b.max.x > minX + e && b.min.x < maxX - e && b.max.y > minY + e && b.min.y < maxY - e && b.max.z > minZ + e && b.min.z < maxZ - e)) continue;
        if (m.slant) slices(m, i, minX + e, minZ + e, maxX - e, maxZ - e, out);
        else out.push(b);
      }
    }
    return out;
  }

  overlaps(minX: number, minY: number, minZ: number, maxX: number, maxY: number, maxZ: number, ignoreFlags = 0): boolean {
    const hits = this.query(minX, minY, minZ, maxX, maxY, maxZ, tmpBoxes);
    for (const b of hits) if ((b.flags & ignoreFlags) === 0) return true;
    return false;
  }

  /**
   * Ray cast using a DDA walk through the XZ grid and slab tests per box.
   * @param skipFlags boxes having any of these flags are ignored.
   * @param passed collects the shoot-through boxes (glass, railings) in front of the hit.
   * @param refine asked for every box in the way that would be hit first: null = the ray misses what the box
   *   stands for, undefined = the box is what it looks like. For pictures only; the rules of the game use the boxes.
   */
  raycast(origin: Vec3, dir: Vec3, maxDist: number, skipFlags = 0, passed?: { t: number; box: Box }[], refine?: Refine): RayHit | null {
    let best: RayHit | null = null;
    let bestT = maxDist;
    const s = this.nextStamp();
    // DDA over grid cells in XZ
    let cx = Math.floor(origin.x / CELL);
    let cz = Math.floor(origin.z / CELL);
    const stepX = dir.x > 0 ? 1 : -1;
    const stepZ = dir.z > 0 ? 1 : -1;
    const invX = Math.abs(dir.x) > 1e-9 ? 1 / Math.abs(dir.x) : Infinity;
    const invZ = Math.abs(dir.z) > 1e-9 ? 1 / Math.abs(dir.z) : Infinity;
    const nextBoundX = (stepX > 0 ? (cx + 1) * CELL - origin.x : origin.x - cx * CELL);
    const nextBoundZ = (stepZ > 0 ? (cz + 1) * CELL - origin.z : origin.z - cz * CELL);
    let tMaxX = invX === Infinity ? Infinity : nextBoundX * invX;
    let tMaxZ = invZ === Infinity ? Infinity : nextBoundZ * invZ;
    const tDeltaX = CELL * invX;
    const tDeltaZ = CELL * invZ;
    let tCell = 0;
    for (let iter = 0; iter < 512; iter++) {
      const arr = this.grid.get(key(cx, cz));
      if (arr) {
        for (const i of arr) {
          if (this.stamp[i] === s) continue;
          this.stamp[i] = s;
          const b = this.boxes[i]!;
          if (b.flags & (skipFlags | BoxFlag.DISABLED) || (this.off.size && this.off.has(b))) {
            if (passed && b.flags & BoxFlag.SHOOT_THROUGH && !(b.flags & (BoxFlag.DISABLED | BoxFlag.INVISIBLE)) && !this.off.has(b)) {
              const r = raySlab(origin, dir, b.min, b.max, bestT);
              if (r) passed.push({ t: r.t, box: b });
            }
            continue;
          }
          let r = raySlab(origin, dir, b.min, b.max, bestT);
          if (r && refine) {
            const exact = refine(b, origin, dir, bestT);
            if (exact !== undefined) r = exact;
          }
          if (r && r.t < bestT) {
            bestT = r.t;
            best = { t: r.t, normal: r.n, point: { x: origin.x + dir.x * r.t, y: origin.y + dir.y * r.t, z: origin.z + dir.z * r.t }, box: b };
          }
        }
      }
      // Early out: once the best hit is closer than the next cell boundary we are done.
      const tNext = Math.min(tMaxX, tMaxZ);
      if (best && best.t <= tNext) break;
      if (tNext > maxDist || tNext === Infinity) break;
      tCell = tNext;
      if (tMaxX < tMaxZ) {
        cx += stepX;
        tMaxX += tDeltaX;
      } else {
        cz += stepZ;
        tMaxZ += tDeltaZ;
      }
    }
    void tCell;
    for (const b of this.dynamic) {
      if (b.flags & (skipFlags | BoxFlag.DISABLED) || (this.off.size && this.off.has(b))) continue;
      const r = raySlab(origin, dir, b.min, b.max, bestT);
      if (r && r.t < bestT) {
        bestT = r.t;
        best = { t: r.t, normal: r.n, point: { x: origin.x + dir.x * r.t, y: origin.y + dir.y * r.t, z: origin.z + dir.z * r.t }, box: b };
      }
    }
    for (const m of this.movers) {
      if (!m.on || !raySlab(origin, dir, m.lo, m.hi, bestT)) continue;
      // (a turntable between two quarters is asked in its own terms)
      const o = m.slant ? onto(m, origin) : origin, v = m.slant ? onto(m, dir, m.angle, NIL) : dir;
      if (m.slant) (o.y = origin.y), (v.y = dir.y);
      for (let i = 0; i < m.boxes.length; i++) {
        const b = m.boxes[i]!, h = m.slant ? m.home[i]! : b, min = m.slant ? { x: h.min.x, y: b.min.y, z: h.min.z } : b.min, max = m.slant ? { x: h.max.x, y: b.max.y, z: h.max.z } : b.max;
        if (b.flags & skipFlags) {
          if (passed && b.flags & BoxFlag.SHOOT_THROUGH && !(b.flags & BoxFlag.INVISIBLE)) {
            const r = raySlab(o, v, min, max, bestT);
            if (r) passed.push({ t: r.t, box: b });
          }
          continue;
        }
        const r = raySlab(o, v, min, max, bestT);
        if (r && r.t < bestT) {
          bestT = r.t;
          best = { t: r.t, normal: m.slant ? off(m, r.n, m.angle, NIL) : r.n, point: { x: origin.x + dir.x * r.t, y: origin.y + dir.y * r.t, z: origin.z + dir.z * r.t }, box: b };
        }
      }
    }
    if (this.terrain) {
      const th = this.terrain.raycast(origin, dir, bestT);
      if (th && th.t < bestT) {
        best = { t: th.t, normal: th.normal, point: th.point, box: terrainBox(this.terrain.matAt(th.point.x, th.point.z)) };
        bestT = th.t;
      }
    }
    // squares are visited out of order: drop what lies behind the hit
    if (passed) for (let i = passed.length - 1; i >= 0; i--) if (passed[i]!.t > bestT) passed.splice(i, 1);
    return best;
  }

  /** Highest walkable surface below a point (feet), within maxDrop. */
  groundHeight(x: number, z: number, fromY: number, maxDrop = 50, radius = 0.004): number | null {
    const hits = this.query(x - radius, fromY - maxDrop, z - radius, x + radius, fromY + 0.01, z + radius, tmpBoxes);
    let best: number | null = null;
    for (const b of hits) {
      if (b.flags & BoxFlag.INVISIBLE) continue;
      if (b.max.y <= fromY + 0.01 && (best === null || b.max.y > best)) best = b.max.y;
    }
    if (this.terrain) {
      const th = this.terrain.floorAt(x, z);
      if (th <= fromY + 0.01 && th >= fromY - maxDrop && (best === null || th > best)) best = th;
    }
    return best;
  }

  /** What a player stands on at (x, z): terrain or the swimming floor; -Infinity without terrain. */
  terrainAt(x: number, z: number): number {
    return this.terrain ? this.terrain.floorAt(x, z) : -Infinity;
  }
}

/** Where a ray really meets what a box stands for, see CollisionWorld.raycast. */
export type Refine = (box: Box, origin: Vec3, dir: Vec3, maxDist: number) => { t: number; n: Vec3 } | null | undefined;

const tmpBoxes: Box[] = [];

function key(x: number, z: number): number {
  return ((x + 4096) << 13) | (z + 4096);
}

/** Ray vs AABB slab test. Returns entry distance and face normal. */
export function raySlab(o: Vec3, d: Vec3, min: Vec3, max: Vec3, maxT: number): { t: number; n: Vec3 } | null {
  let tmin = 0;
  let tmax = maxT;
  let nAxis = -1;
  let nSign = 0;
  const axes: ['x', 'y', 'z'] = ['x', 'y', 'z'];
  for (let a = 0; a < 3; a++) {
    const k = axes[a]!;
    const od = d[k];
    const oo = o[k];
    if (Math.abs(od) < 1e-12) {
      if (oo < min[k] || oo > max[k]) return null;
    } else {
      const inv = 1 / od;
      let t1 = (min[k] - oo) * inv;
      let t2 = (max[k] - oo) * inv;
      let sign = -1;
      if (t1 > t2) {
        const tt = t1;
        t1 = t2;
        t2 = tt;
        sign = 1;
      }
      if (t1 > tmin) {
        tmin = t1;
        nAxis = a;
        nSign = sign;
      }
      if (t2 < tmax) tmax = t2;
      if (tmin > tmax) return null;
    }
  }
  if (nAxis < 0) {
    // origin inside box
    return { t: 0, n: { x: -d.x, y: -d.y, z: -d.z } };
  }
  const n = { x: 0, y: 0, z: 0 };
  n[axes[nAxis]!] = nSign;
  return { t: tmin, n };
}

export function makeBox(
  minX: number, minY: number, minZ: number,
  maxX: number, maxY: number, maxZ: number,
  mat: SurfaceMaterial = 'metal', flags = 0,
): Box {
  return {
    min: { x: Math.min(minX, maxX), y: Math.min(minY, maxY), z: Math.min(minZ, maxZ) },
    max: { x: Math.max(minX, maxX), y: Math.max(minY, maxY), z: Math.max(minZ, maxZ) },
    mat,
    flags,
  };
}

/** Box from center + size. */
export function cbox(cx: number, cy: number, cz: number, sx: number, sy: number, sz: number, mat: SurfaceMaterial = 'metal', flags = 0): Box {
  return makeBox(cx - sx / 2, cy - sy / 2, cz - sz / 2, cx + sx / 2, cy + sy / 2, cz + sz / 2, mat, flags);
}
