/**
 * What flies, smokes and sparks when something breaks: dust in the colour of the material, pieces of
 * it, sparks from metal.
 */
import type { Aabb, BreakCause, CollisionWorld, Thing } from '@frontline/game-core';
import type { SoundFamily, SoundHow } from '../../audio/worldSounds';
import { Color3, Vector3 } from '../babylon';
import type { Debris, DebrisShape } from '../debris';
import { CELL, type PuffSystem } from '../puffs';
import type { QualityProfile } from '../quality';
import type { Sparks } from '../sparks';
import { SURFACES } from '../world/materialTable';
import { hexLin } from '../world/worldLight';
import { SHATTER } from './looks';

/** Mean colour of the scans (tools/materials/build.py), for pieces in one colour. */
const SCAN: Record<string, [number, number, number]> = {
  crate: [0.3, 0.21, 0.13], floor_wood: [0.25, 0.15, 0.08], floor_parquet: [0.24, 0.14, 0.075], sleeper: [0.1, 0.07, 0.05], brick: [0.26, 0.13, 0.09], corrugated: [0.34, 0.35, 0.34],
};
/** Colour of a surface, linear. */
export function visColor(vis: string, tint?: string): [number, number, number] {
  const s = SURFACES[vis];
  if (tint && (vis === 'plaster' || vis.startsWith('floor_'))) return hexLin(tint);
  if (s?.paint) return hexLin(s.paint);
  return SCAN[vis] ?? (s ? SCAN[s.tex] : undefined) ?? [0.35, 0.34, 0.32];
}

/** Brightness of the scans the textured pieces are made of: a wanted colour is divided by it. */
const BASE: Partial<Record<string, [number, number, number]>> = { plank: [0.3, 0.21, 0.13], plate: [0.36, 0.34, 0.3] };

const GLASS_TONE = new Color3(0.75, 0.86, 0.84);

export interface Hit {
  k: BreakCause;
  /** Where the force came from, and its direction. */
  p: Vector3;
  d: Vector3;
}

export class BreakFx {
  /** Told what broke or came down where; size 0 (a bottle) to 1 (a wall). */
  onSound: ((family: SoundFamily, at: Vector3, size: number, how?: SoundHow) => void) | null = null;
  private few: number;

  /** `world`: the match's own, with every hole that has been made. */
  world: CollisionWorld;

  constructor(private readonly debris: Debris, private readonly puffs: PuffSystem, private readonly hot: Sparks, q: QualityProfile, world: CollisionWorld) {
    this.world = world;
    this.few = q.particles < 8 ? 0.4 : q.particles < 12 ? 0.7 : 1;
  }

  /** Whether the open sky is above (then the sun lights the dust). */
  private open(p: Vector3): number {
    return this.puffs.sunOn(p, this.world);
  }

  /** Bits and dust out of a broken part. `area`: visible area (m²), `cam`: where the eye is. */
  shatter(th: Thing, vis: string, b: Aabb, area: number, hit: Hit, cam: Vector3, tint?: string, amount = 1): void {
    const s = SHATTER[th.mat], mid = new Vector3((b.min.x + b.max.x) / 2, (b.min.y + b.max.y) / 2, (b.min.z + b.max.z) / 2), far = Vector3.Distance(mid, cam);
    const detail = this.few * amount * (far < 25 ? 1 : far < 60 ? 0.55 : far < 120 ? 0.2 : 0);
    const blast = hit.k === 'blast', c = visColor(vis, tint);
    const push = blast ? { from: hit.p, spread: 0.7 } : hit.k === 'fall' ? { spread: 1 } : { dir: hit.d, spread: 1.1 };
    const speed: [number, number] = blast ? [2.5, 11] : hit.k === 'fall' ? [0.3, 2] : hit.k === 'shot' ? [0.8, 4.5] : [1, 4];
    if (detail > 0)
      for (const x of s.bits) {
        const want = Math.max(area, 0.12) * x.n * detail, n = Math.min(x.shape === 'chunk' || x.shape === 'splinter' ? 26 : 20, Math.floor(want) + (Math.random() < want % 1 ? 1 : 0));
        if (!n) continue;
        const base = BASE[x.shape], col = x.tone ?? (base ? [Math.min(2.4, c[0] / base[0]), Math.min(2.4, c[1] / base[1]), Math.min(2.4, c[2] / base[2])] : [1, 1, 1]);
        this.debris.scatter(b, { shape: x.shape, n, color: new Color3(col[0], col[1], col[2]), size: x.size, speed, life: x.size[1] > 0.15 ? 13 : 7 }, push);
      }
    this.dust(b, mid, s.dust, s.dusty * Math.min(1.6, 0.35 + area * 0.45) * (hit.k === 'shot' ? 0.55 : 1), hit, far);
    if (s.sparks && (blast || hit.k === 'shot')) this.sparks(mid, hit.d, Math.round(6 * s.sparks * this.few * (blast ? 1.6 : 1)));
    this.onSound?.(s.sound, mid, Math.min(1, area / 3));
  }

  /** A cloud where masonry breaks. */
  dust(b: Aabb, mid: Vector3, c: [number, number, number], amount: number, hit: Hit, far: number): void {
    const r = Math.random, n = Math.min(9, Math.round(amount * 5 * (this.few * 0.6 + 0.4) * (far > 70 ? 0.6 : 1)));
    if (!n || amount < 0.03) return;
    const sun = this.open(mid), size = 0.5 + Math.min(1.3, amount) * 0.9;
    for (let i = 0; i < n; i++) {
      const x = b.min.x + (b.max.x - b.min.x) * r(), y = b.min.y + (b.max.y - b.min.y) * r(), z = b.min.z + (b.max.z - b.min.z) * r();
      const d = hit.k === 'blast' ? new Vector3(x, y, z).subtract(hit.p).normalize() : hit.k === 'fall' ? new Vector3(0, -0.6, 0) : hit.d;
      const sp = hit.k === 'blast' ? 3 + r() * 5 : 0.6 + r() * 1.6;
      this.puffs.send({
        x, y, z, vx: d.x * sp + (r() - 0.5) * 1.2, vy: d.y * sp + (r() - 0.3) * 0.8, vz: d.z * sp + (r() - 0.5) * 1.2, drag: 2.8, rise: -0.12, t: -r() * 0.06,
        life: 1.1 + r() * 1.5 * Math.min(1.4, 0.5 + amount), s0: size * 0.5, s1: size * (1.3 + r() * 0.9), cell: [CELL.billow, CELL.ragged, CELL.cloud, CELL.wisp][i % 4]!, r: c[0], g: c[1], b: c[2], a: Math.min(0.58, 0.24 + amount * 0.27), sun, soft: 0.05, spin: (r() - 0.5) * 0.6,
      }, this.world);
    }
  }

  /** Dust rolling away over the floor where something heavy came down. */
  thud(at: Vector3, c: [number, number, number], size: number): void {
    const n = Math.round((4 + size * 7) * (this.few * 0.6 + 0.4)), sun = this.open(at.add(new Vector3(0, 0.4, 0))), r = Math.random;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * 6.283 + r() * 0.5, sp = 1.6 + r() * 2.6 * (0.6 + size);
      this.puffs.send({
        x: at.x + Math.cos(a) * 0.3, y: at.y + 0.18, z: at.z + Math.sin(a) * 0.3, vx: Math.cos(a) * sp, vy: 0.25 + r() * 0.5, vz: Math.sin(a) * sp, drag: 2.8, rise: 0.05,
        life: 1.3 + r() * 1.3, s0: 0.45 + size * 0.3, s1: 1.2 + size * 1.2 + r() * 0.5, cell: [CELL.billow, CELL.wisp, CELL.cloud][i % 3]!, r: c[0], g: c[1], b: c[2], a: 0.32 + size * 0.22, sun, ground: at.y, soft: 0.05,
      }, this.world);
    }
  }

  /** A lamp that comes down with its ceiling. */
  lamp(p: Vector3, far: number): void {
    if (far > 60) return;
    this.sparks(p, new Vector3(0, -0.4, 0), Math.round(9 * this.few));
    this.debris.burst(p, { shape: 'shard', n: Math.round(6 * this.few), color: GLASS_TONE, size: [0.015, 0.06], speed: [0.5, 2], dir: new Vector3(0, -1, 0), spread: 1, life: 6 });
    this.debris.burst(p, { shape: 'plate', n: 2, color: new Color3(1.1, 1.1, 1.05), size: [0.12, 0.3], speed: [0.3, 1.5], dir: new Vector3(0, -1, 0), spread: 1, life: 12 });
    this.onSound?.('glass', p, 0.2);
  }

  /** A handful of one kind of bits from a place. */
  chipsOf(shape: DebrisShape, p: Vector3, dir: Vector3, n: number, c: readonly [number, number, number]): void {
    const size: [number, number] = shape === 'leaf' ? [0.05, 0.13] : shape === 'plank' ? [0.2, 0.7] : [0.05, 0.24];
    this.debris.burst(p, { shape, n: Math.max(1, Math.round(n * this.few)), color: new Color3(c[0], c[1], c[2]), size, speed: [1, 5], dir, spread: 1, life: 9 });
  }

  /** Splinters and powder where a bullet goes through glass. */
  chips(p: Vector3, d: { x: number; y: number; z: number }, far: number): void {
    if (far > 60) return;
    const r = Math.random, dir = new Vector3(d.x, d.y, d.z);
    this.debris.burst(p, { shape: 'shard', n: Math.round(5 * this.few), color: GLASS_TONE, size: [0.012, 0.045], speed: [1.5, 5], dir, spread: 0.7, life: 4 });
    this.puffs.add({ x: p.x, y: p.y, z: p.z, vx: d.x * 1.6 + (r() - 0.5) * 0.3, vy: d.y * 1.6, vz: d.z * 1.6 + (r() - 0.5) * 0.3, drag: 3, rise: -0.3, life: 0.45, s0: 0.1, s1: 0.4, cell: CELL.wisp, r: 0.8, g: 0.86, b: 0.86, a: 0.4, soft: 0.02, sun: this.open(p) });
  }

  sparks(p: Vector3, d: Vector3, n: number): void {
    this.hot.burst(p, { x: d.x * 0.6, y: d.y * 0.6 + 0.35, z: d.z * 0.6 }, Math.round(n * 1.8), [2, 10], 1, 1.6, 1.3);
  }
}
