/**
 * Where bullets hit: the mark they leave, and what the surface gives off. What was hit is asked
 * from the destruction system, so a wall answers as the brick or plasterboard it breaks into. The
 * place is worked out on the visible model, not on the boxes the rules of the game use.
 */
import { raySlab, type Aabb, type Box, type CollisionWorld, type Impact, type MapBox, type MaterialId, type Refine, type SurfaceMaterial, type Thing, type Vec3 } from '@frontline/game-core';
import { Color3, Vector3, type Scene } from './babylon';
import { BulletMarks, type MarkKind } from './bulletMarks';
import type { Debris, DebrisShape } from './debris';
import type { FxPictures } from './fxPictures';
import { CELL, FLAT, type PuffSystem } from './puffs';
import type { QualityProfile } from './quality';
import { WaterRings } from './rings';
import type { Sparks } from './sparks';
import { surfaceFx } from './surfaces';

/** What a hit sounds like. */
export type HitSound = 'stone' | 'metal' | 'sheet' | 'wood' | 'plaster' | 'ceramic' | 'glass' | 'plastic' | 'soft' | 'earth' | 'water' | 'plant';
type V3 = readonly [number, number, number];

interface Kick {
  mark: MarkKind | null;
  sound: HitSound;
  /** Dust: how much (1 = concrete); smaller pieces; sparks (1 = bare metal). */
  dust: number;
  bits: readonly (readonly [shape: DebrisShape, n: number, min: number, max: number])[];
  sparks?: number;
  /** Loose ground thrown up. */
  clod?: boolean;
}

/** Ground that goes up under a foot: its colour, and how much of it. */
const LOOSE: Partial<Record<SurfaceMaterial, readonly [readonly [number, number, number], number]>> = {
  sand: [[0.62, 0.5, 0.35], 1.3],
  gravel: [[0.5, 0.48, 0.44], 0.8],
  snow: [[0.86, 0.89, 0.93], 1.2],
};

const KICKS = {
  stone: { mark: 'stone', sound: 'stone', dust: 1, bits: [['chunk', 5, 0.007, 0.028]], sparks: 0.16 },
  metal: { mark: 'metal', sound: 'metal', dust: 0.16, bits: [], sparks: 1 },
  sheet: { mark: 'sheet', sound: 'sheet', dust: 0.12, bits: [['chunk', 1, 0.005, 0.014]], sparks: 0.7 },
  grate: { mark: null, sound: 'metal', dust: 0.1, bits: [], sparks: 1 },
  wood: { mark: 'wood', sound: 'wood', dust: 0.45, bits: [['splinter', 5, 0.018, 0.085]] },
  plaster: { mark: 'plaster', sound: 'plaster', dust: 1.15, bits: [['flake', 1, 0.02, 0.05], ['chunk', 4, 0.005, 0.016]] },
  ceramic: { mark: 'ceramic', sound: 'ceramic', dust: 0.5, bits: [['flake', 3, 0.012, 0.045], ['chunk', 3, 0.004, 0.012]] },
  earth: { mark: 'earth', sound: 'earth', dust: 0.8, bits: [['chunk', 6, 0.01, 0.04]], clod: true },
  plastic: { mark: 'plastic', sound: 'plastic', dust: 0.1, bits: [['flake', 2, 0.01, 0.032]] },
  fabric: { mark: 'fabric', sound: 'soft', dust: 0.35, bits: [] },
  paper: { mark: 'fabric', sound: 'soft', dust: 0.25, bits: [['flake', 1, 0.012, 0.04]] },
  plant: { mark: null, sound: 'plant', dust: 0.05, bits: [['leaf', 3, 0.03, 0.08]] },
  wire: { mark: null, sound: 'sheet', dust: 0, bits: [], sparks: 0.6 },
  glass: { mark: null, sound: 'glass', dust: 0.12, bits: [['shard', 4, 0.008, 0.035]] },
  water: { mark: null, sound: 'water', dust: 0, bits: [] },
} satisfies Record<string, Kick>;
type KickId = keyof typeof KICKS;

/** By what it is made of: the kick, the colour under the surface and of its dust (linear). */
const OF: Record<MaterialId, [KickId, V3, V3]> = {
  glass: ['glass', [0.62, 0.76, 0.78], [0.62, 0.68, 0.7]],
  ceramic: ['ceramic', [0.74, 0.7, 0.64], [0.6, 0.58, 0.55]],
  device: ['plastic', [0.2, 0.2, 0.21], [0.25, 0.25, 0.25]],
  wood: ['wood', [0.62, 0.58, 0.54], [0.42, 0.32, 0.21]],
  timber: ['wood', [0.5, 0.46, 0.42], [0.36, 0.27, 0.18]],
  plaster: ['plaster', [0.74, 0.72, 0.68], [0.72, 0.7, 0.66]],
  brick: ['stone', [0.46, 0.2, 0.13], [0.4, 0.275, 0.215]],
  concrete: ['stone', [0.62, 0.6, 0.56], [0.46, 0.44, 0.41]],
  stone: ['stone', [0.56, 0.54, 0.5], [0.45, 0.43, 0.4]],
  plastic: ['plastic', [0.42, 0.42, 0.42], [0.32, 0.32, 0.32]],
  cardboard: ['paper', [0.42, 0.31, 0.2], [0.42, 0.34, 0.25]],
  fabric: ['fabric', [0.46, 0.43, 0.38], [0.5, 0.48, 0.45]],
  plant: ['plant', [0.12, 0.2, 0.05], [0.2, 0.24, 0.12]],
  wire: ['wire', [0.4, 0.4, 0.4], [0.3, 0.3, 0.3]],
  railing: ['metal', [0.55, 0.54, 0.52], [0.3, 0.3, 0.3]],
  sheet: ['sheet', [0.58, 0.57, 0.54], [0.32, 0.31, 0.3]],
  steel: ['metal', [0.56, 0.55, 0.53], [0.32, 0.31, 0.3]],
  vehicle: ['sheet', [0.58, 0.57, 0.55], [0.25, 0.25, 0.25]],
  rope: ['fabric', [0.4, 0.36, 0.3], [0.4, 0.36, 0.3]],
};
/** What cannot break answers by its surface alone. */
const GROUND: Record<string, KickId> = {
  metal: 'metal', grate: 'grate', concrete: 'stone', asphalt: 'stone', tile: 'ceramic', wood: 'wood', carpet: 'fabric', glass: 'glass', water: 'water', sand: 'earth', grass: 'earth', mud: 'earth', gravel: 'earth', snow: 'earth', rubber: 'plastic',
};
/** Dark woods. */
const DARK = new Set(['sleeper', 'floor_wood', 'floor_parquet']);
/** Boards standing upright. */
const UPRIGHT = new Set(['sleeper']);

const SKIP = 3; // panes, railings and invisible walls
const EVEN: V3 = [1, 1, 1], WOOD: V3 = [0.72, 0.58, 0.44];
const UP = new Vector3(0, 1, 0);

export interface Surface {
  kick: Kick;
  tone: V3;
  dust: V3;
  /** Which way the fibres run. */
  grain?: Vector3;
}

export class Impacts {
  readonly marks: BulletMarks;
  private readonly rings: WaterRings;
  /** The true form of furniture, and what a box belongs to (set by the stage). */
  exact: Refine | undefined;
  what: ((b: Box) => Thing | null) | undefined;
  /** A loose thing may rock when it is hit. */
  onHit: ((p: Vector3, dir: Vector3, cal: number) => void) | null = null;
  private readonly few: number;
  private readonly cam = new Vector3();

  constructor(scene: Scene, fx: FxPictures, q: QualityProfile, private world: CollisionWorld, private readonly boxes: readonly MapBox[], private readonly puffs: PuffSystem, private readonly debris: Debris, private readonly sparks: Sparks) {
    this.marks = new BulletMarks(scene, fx, q.decals);
    this.rings = new WaterRings(scene);
    this.few = q.particles < 8 ? 0.45 : q.particles < 12 ? 0.8 : 1;
  }

  setWorld(w: CollisionWorld): void {
    this.world = w;
    this.marks.clear();
  }

  dispose(): void {
    this.marks.dispose();
    this.rings.dispose();
  }

  update(cam: Vector3, dt = 0): void {
    this.cam.copyFrom(cam);
    this.rings.update(dt);
    this.marks.update();
  }

  /** What a box is made of to a bullet. */
  surface(b: Box, n: Vec3): Surface {
    const th = this.what?.(b) ?? null, i = th?.boxes[0], own = b as MapBox, vis = (i !== undefined && th!.piece === undefined && th!.prop === undefined ? this.boxes[i]?.vis : own.vis) ?? '';
    let kick: Kick, tone: V3, dust: V3;
    if (th) {
      const [k, t, d] = OF[th.mat];
      kick = KICKS[k];
      tone = t;
      dust = d;
    } else {
      const s = surfaceFx(b.mat);
      kick = KICKS[GROUND[b.mat] ?? 'stone'];
      dust = [s.dust.r, s.dust.g, s.dust.b];
      tone = kick.mark === 'stone' ? (b.mat === 'asphalt' ? [0.19, 0.185, 0.18] : OF.concrete[1]) : kick.mark === 'metal' ? OF.steel[1] : kick.mark === 'wood' ? OF.wood[1] : kick.mark === 'ceramic' ? OF.ceramic[1] : kick.mark === 'earth' ? [s.color.r * 1.7, s.color.g * 1.7, s.color.b * 1.7] : [s.color.r, s.color.g, s.color.b];
    }
    if (kick.mark !== 'wood') return { kick, tone, dust };
    if (DARK.has(vis)) tone = [tone[0] * 0.6, tone[1] * 0.5, tone[2] * 0.42];
    // boards run along the wall, on floors along its length; posts and sleepers stand
    const flat = Math.abs(n.y) > 0.6, upright = !flat && (UPRIGHT.has(vis) || th?.kind === 'post' || th?.kind === 'tree');
    return { kick, tone, dust, grain: upright ? UP : flat ? new Vector3(1, 0, 0) : new Vector3(-n.z, 0, n.x) };
  }

  /**
   * One bullet struck something. `o`: where it came from, `cal`: how heavy it is (1 = assault rifle).
   * Returns where it really hit, what it sounded like and how flat it came in (0 square, 1 along it).
   */
  bullet(o: Vec3, imp: Impact, cal: number): { at: Vector3; sound: HitSound; flat: number } | null {
    const d = new Vector3(imp.point.x - o.x, imp.point.y - o.y, imp.point.z - o.z), len = d.length();
    if (len < 1e-3) d.set(-imp.normal.x, -imp.normal.y, -imp.normal.z);
    else d.scaleInPlace(1 / len);
    if (d.lengthSquared() < 0.5) return null;
    const from = new Vector3(imp.point.x, imp.point.y, imp.point.z).addInPlace(d.scale(-Math.min(0.05, len)));
    // past what the rules hit but the eye does not: between the legs of a table, through a fresh hole
    const h = this.world.raycast(from, d, 90, SKIP, undefined, this.exact);
    if (!h || !(h.normal.x || h.normal.y || h.normal.z)) return null;
    const p = new Vector3(h.point.x, h.point.y, h.point.z), n = new Vector3(h.normal.x, h.normal.y, h.normal.z), s = this.surface(h.box, n), far = Vector3.Distance(p, this.cam);
    const heard = { at: p, sound: s.kick.sound, flat: 1 - Math.abs(Vector3.Dot(d, n)) };
    if (far > 160) return heard;
    this.leave(p, n, s, cal);
    this.kick(p, n, d, s, cal, far);
    this.onHit?.(p, d, cal);
    if (imp.pen) this.through(p, d, h.box, s, cal, far);
    return heard;
  }

  /** The hole on the other side, where most of the splinters come out. */
  private through(p: Vector3, d: Vector3, b: Box, s: Surface, cal: number, far: number): void {
    if (s.kick.mark === 'stone' || s.kick.mark === 'earth' || !s.kick.mark || far > 60) return;
    const back = d.scale(-1), ex = raySlab(p.add(d.scale(6)), back, b.min, b.max, 6);
    if (!ex || !(ex.n.x || ex.n.y || ex.n.z)) return;
    let at = p.add(d.scale(6 - ex.t)), n = new Vector3(ex.n.x, ex.n.y, ex.n.z);
    const fine = this.exact?.(b, at.add(d.scale(0.02)), back, 6.02 - ex.t);
    if (fine === null) return;
    if (fine) {
      at = at.add(d.scale(0.02 - fine.t));
      n = new Vector3(fine.n.x, fine.n.y, fine.n.z);
    }
    if (Vector3.DistanceSquared(at, p) < 1e-6) return;
    this.leave(at, n, s, cal * 1.3);
    this.kick(at, n, back, s, cal * 1.1, far);
  }

  /** The mark, no bigger than what it is on. */
  private leave(p: Vector3, n: Vector3, s: Surface, cal: number): void {
    const kind = s.kick.mark;
    if (!kind) return;
    let size = BulletMarks.size(kind, cal);
    const x = Vector3.Cross(Math.abs(n.y) > 0.9 ? new Vector3(1, 0, 0) : UP, n).normalize(), y = Vector3.Cross(n, x), back = n.scale(-1);
    const on = (r: number) => {
      for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        const h = this.world.raycast({ x: p.x + (x.x * a + y.x * b) * r + n.x * 0.05, y: p.y + (x.y * a + y.y * b) * r + n.y * 0.05, z: p.z + (x.z * a + y.z * b) * r + n.z * 0.05 }, back, 0.066, SKIP, undefined, this.exact);
        if (!h || h.t < 0.034) return false;
      }
      return true;
    };
    for (let i = 0; !on(size * 0.34); i++) {
      if (i === 3) return;
      size *= 0.62;
    }
    this.marks.add(p, n, kind, size, s.tone, s.grain);
  }

  private open(p: Vector3): number {
    return this.puffs.sunOn(p, this.world);
  }

  /** Dust, splinters and sparks. `d`: the way the bullet flew. */
  private kick(p: Vector3, n: Vector3, d: Vector3, s: Surface, cal: number, far: number): void {
    const { kick: k, dust: c } = s, r = Math.random, P = this.puffs, few = this.few * (far < 30 ? 1 : far < 70 ? 0.6 : 0.35), at = p.add(n.scale(0.03)), air = p.add(n.scale(0.45));
    // most comes straight off the surface, some the way a ball would bounce
    const dn = Vector3.Dot(d, n), out = n.scale(0.8).addInPlace(d.subtract(n.scale(2 * dn)).scaleInPlace(0.4)).normalize(), chance = (v: number) => Math.floor(v) + (r() < v % 1 ? 1 : 0);
    if (k === KICKS.water) {
      this.splash(p, cal);
      return;
    }
    const sun = this.open(at), q = Math.sqrt(cal), ground = n.y > 0.7 ? p.y : -1e4;
    if (k.dust > 0.02) {
      const amount = k.dust * q;
      // a quick jet, the further out the wider; its clouds overlap from the start
      for (let i = 0, m = chance((1.4 + amount * 2.4) * few); i < m; i++) {
        const f = (i + r()) / m, v = (0.8 + 2.3 * f) * (0.75 + r() * 0.5), off = 0.1 * f * q;
        P.add({
          x: at.x + out.x * off, y: at.y + out.y * off, z: at.z + out.z * off, vx: out.x * v + (r() - 0.5) * 0.28 * v, vy: out.y * v + (r() - 0.45) * 0.28 * v, vz: out.z * v + (r() - 0.5) * 0.28 * v, drag: 8.5, rise: -0.5,
          life: 0.22 + r() * 0.32, s0: 0.06 + 0.09 * f, s1: (0.2 + 0.24 * f) * (0.55 + 0.55 * amount), cell: r() < 0.65 ? CELL.fire + (r() < 0.5 ? 0 : 1) : CELL.wisp, r: c[0], g: c[1], b: c[2], a: Math.min(0.8, 0.34 + amount * 0.34) * (1 - f * 0.45), sun, ground, soft: 0.004, spin: (r() - 0.5) * 1.5,
        }, air);
      }
      // grit in it, that falls again
      if (k.mark === 'stone' || k.mark === 'plaster')
        P.add({ x: at.x, y: at.y, z: at.z, vx: out.x * 1.7, vy: out.y * 1.7 + 0.5, vz: out.z * 1.7, drag: 2.2, rise: -8, life: 0.26 + r() * 0.12, s0: 0.05, s1: (0.24 + r() * 0.14) * q, cell: CELL.dirt, r: (c[0] + s.tone[0]) * 0.55, g: (c[1] + s.tone[1]) * 0.55, b: (c[2] + s.tone[2]) * 0.55, a: 0.6, sun, ground, soft: 0.02, spin: (r() - 0.5) * 2 }, air);
      // and a veil that hangs about
      for (let i = 0, m = chance(amount * 1.5 * few); i < m; i++) {
        const v = 0.35 + r() * 0.75;
        P.add({
          x: at.x, y: at.y, z: at.z, vx: out.x * v + (r() - 0.5) * 0.22, vy: out.y * v + (r() - 0.4) * 0.22, vz: out.z * v + (r() - 0.5) * 0.22, drag: 2.4, rise: -0.05, t: -0.03,
          life: 0.9 + r() * 1.2, s0: 0.1, s1: (0.46 + r() * 0.42) * (0.55 + 0.5 * amount), cell: r() < 0.6 ? CELL.wisp : CELL.fire + (r() < 0.5 ? 0 : 1), r: c[0], g: c[1], b: c[2], a: Math.min(0.34, 0.12 + amount * 0.16), sun, ground, soft: 0.06,
        }, air);
      }
    }
    if (k.clod)
      for (let i = 0, m = chance(1.5 * few + 0.5); i < m; i++)
        P.add({
          x: at.x, y: at.y, z: at.z, vx: out.x * 1.2 + (r() - 0.5) * 0.7, vy: 2.4 + r() * 1.7, vz: out.z * 1.2 + (r() - 0.5) * 0.7, drag: 1.4, rise: -11,
          life: 0.4 + r() * 0.22, s0: 0.1, s1: (0.42 + r() * 0.25) * q, cell: r() < 0.6 ? CELL.dirt : CELL.clods, r: s.tone[0] * 0.8, g: s.tone[1] * 0.8, b: s.tone[2] * 0.8, a: 1, sun, soft: 0.004, spin: (r() - 0.5) * 2,
        }, air);
    if (far < 32)
      for (const [shape, m, lo, hi] of k.bits) {
        const count = chance(m * this.few * q * (0.6 + r() * 0.7));
        // fresh wood is pale only where the light falls on it: thin splinters look browner than the hole
        const w = k.mark === 'wood' ? WOOD : EVEN;
        if (count) this.debris.burst(at, { shape, n: count, color: new Color3(s.tone[0] * w[0], s.tone[1] * w[1], s.tone[2] * w[2]), size: [lo, hi * q], speed: [1, 5], dir: out, spread: 0.7, life: 3.5 });
      }
    if (k.sparks && far < 90 && r() < k.sparks + 0.2) this.sparks.burst(at, out, chance((3 + r() * 7) * k.sparks * few * q), [2, 11], 0.75, 1.6, q);
  }

  /** A shot into water: a thin column and the ring round it. */
  private splash(p: Vector3, cal: number): void {
    const r = Math.random, P = this.puffs, q = Math.sqrt(cal), sun = this.open(p.add(new Vector3(0, 0.1, 0)));
    for (let i = 0; i < Math.round(3 * this.few) + 1; i++)
      P.add({ x: p.x + (r() - 0.5) * 0.06, y: p.y + 0.05, z: p.z + (r() - 0.5) * 0.06, vx: (r() - 0.5) * 0.7, vy: (2.6 + r() * 2.6) * q, vz: (r() - 0.5) * 0.7, drag: 0.8, rise: -11, life: 0.42 + r() * 0.25, s0: 0.08, s1: (0.4 + r() * 0.3) * q, cell: r() < 0.5 ? CELL.dirt : CELL.clods, r: 0.62, g: 0.7, b: 0.74, a: 0.85, sun, soft: 0.004, spin: r() - 0.5, ground: p.y });
    this.ring(p, 0.75 + 0.35 * q, sun);
  }

  /**
   * A foot that comes down: loose ground goes up as dust, snow as powder, water splashes and carries a ring outwards.
   * Hard and wet ground gives nothing. `hard`: 1 for a step at a run, less for a walk, more for a landing.
   */
  tread(p: Vec3, mat: SurfaceMaterial, wet: number, hard: number): void {
    const far = Math.hypot(p.x - this.cam.x, p.y - this.cam.y, p.z - this.cam.z), r = Math.random, P = this.puffs, loose = LOOSE[mat];
    if (far > 32) return;
    if (mat === 'water' || wet > 0.55) {
      const deep = mat === 'water' || wet >= 1, sun = this.open(new Vector3(p.x, p.y + 0.15, p.z)), k = hard * (deep ? 1 : 0.5) * wet ** 0.5 || hard;
      for (let i = 0, m = Math.ceil((deep ? 5 : 3) * this.few); i < m; i++) {
        const a = r() * 6.283, v = (0.5 + r() * 0.9) * k;
        P.add({ x: p.x + Math.cos(a) * 0.07, y: p.y + 0.03, z: p.z + Math.sin(a) * 0.07, vx: Math.cos(a) * v, vy: (0.7 + r() * 1.1) * k, vz: Math.sin(a) * v, drag: 0.9, rise: -9, life: 0.24 + r() * 0.16, s0: 0.03, s1: 0.09 + 0.11 * k, cell: CELL.dirt, r: 0.62, g: 0.69, b: 0.73, a: 0.34, sun, soft: 0.01, ground: p.y - 0.05 });
      }
      if (deep) this.ring(new Vector3(p.x, p.y, p.z), 0.5 + 0.5 * k, sun);
      return;
    }
    if (!loose || wet > 0.3 || hard < 0.45) return;
    const [c, much] = loose, sun = this.open(new Vector3(p.x, p.y + 0.15, p.z));
    for (let i = 0, m = Math.ceil(2.4 * much * hard * this.few * 1.3 * (far < 12 ? 1 : 0.6)); i < m; i++) {
      const a = r() * 6.283, v = 0.25 + r() * 0.5;
      P.add({ x: p.x + Math.cos(a) * 0.08, y: p.y + 0.05, z: p.z + Math.sin(a) * 0.08, vx: Math.cos(a) * v, vy: 0.2 + r() * 0.35 * hard, vz: Math.sin(a) * v, drag: 3.2, rise: 0.02, life: 0.5 + r() * 0.6, s0: 0.14, s1: (0.45 + 0.35 * r()) * (0.6 + 0.5 * hard), cell: r() < 0.75 ? CELL.wisp : CELL.cloud, r: c[0], g: c[1], b: c[2], a: Math.min(0.34, 0.25 * much * hard), sun, soft: 0.06, ground: p.y - 0.05, spin: (r() - 0.5) * 0.8 });
    }
  }

  /** A ring that runs outwards on water. */
  private ring(p: Vector3, k: number, sun: number): void {
    this.rings.add(p.x, p.y, p.z, 0.75 * k, Math.min(1.2, this.puffs.brightness(sun)));
  }

  /** A hit on a person: a short dark mist; off a plate dust and a few sparks. */
  flesh(p: Vector3, n: Vector3, plated: boolean): void {
    const r = Math.random, far = Vector3.Distance(p, this.cam);
    if (far > 90) return;
    const sun = this.open(p.add(new Vector3(0, 1, 0))), c: V3 = plated ? [0.3, 0.29, 0.27] : [0.17, 0.012, 0.01];
    for (let i = 0; i < (this.few < 0.6 ? 2 : 3); i++) {
      const v = 0.5 + r() * 1.5;
      this.puffs.add({ x: p.x + n.x * 0.12, y: p.y + n.y * 0.12, z: p.z + n.z * 0.12, vx: n.x * v + (r() - 0.5) * 0.8, vy: n.y * v + (r() - 0.3) * 0.7, vz: n.z * v + (r() - 0.5) * 0.8, drag: 5, rise: -1.6, life: 0.2 + r() * 0.22, s0: 0.05, s1: 0.2 + r() * 0.16, cell: r() < 0.5 ? CELL.ragged : CELL.lumps, r: c[0], g: c[1], b: c[2], a: plated ? 0.5 : 0.8, sun, soft: 0.004, spin: (r() - 0.5) * 3 });
    }
    if (plated) this.sparks.burst(p.add(n.scale(0.15)), n, 2, [2, 6], 0.8, 1.3);
  }

  clearMarks(a?: Aabb): void {
    this.marks.clear(a);
  }
}
