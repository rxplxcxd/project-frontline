/** Fires that burn on where something went up: flames, sparks, their light and a leaning column of black smoke. */
import type { Aabb, CollisionWorld } from '@frontline/game-core';
import { Vector3 } from '../babylon';
import type { Pool } from '../blasts';
import { CELL, FLAT, MIRROR, type Puff, type PuffSystem } from '../puffs';

interface Fire {
  b: Aabb;
  t: number;
  life: number;
  /** Puffs owed: flames, smoke. */
  flame: number;
  smoke: number;
  open: number;
  wind: [number, number];
  /** Its glow on the ground. */
  pool: Puff | null;
  /** Places on it that burn: across, along, up (0..1) and how strongly. */
  spots: [number, number, number, number][];
}

/** Fires beyond this are not drawn; only the nearest few are. */
const FAR = 110;
const SHOWN = 3;

export class Fires {
  private readonly list: Fire[] = [];
  private readonly at = new Vector3();
  private time = 0;
  /** Told every frame where something burns and how strongly (0..1). */
  onBurn: ((id: object, at: Vector3, power: number) => void) | null = null;

  /** `few`: share of the sprites this device can take. `glow`: light on the surroundings, asked for every frame. */
  constructor(private readonly puffs: PuffSystem, private readonly few: number, public world: CollisionWorld, private readonly glow: (p: Vector3, power: number) => void, private readonly spread: (p: { x: number; y: number; z: number }, size: number) => Pool | null) {}

  start(b: Aabb, life: number): void {
    const at = { x: (b.min.x + b.max.x) / 2, y: b.max.y + 0.2, z: (b.min.z + b.max.z) / 2 }, r = Math.random;
    if (this.list.length > 11) this.drop(this.list[0]!);
    const g = this.spread({ x: at.x, y: b.min.y, z: at.z }, Math.max(b.max.x - b.min.x, b.max.z - b.min.z) * 1.1 + 2.2);
    const n = Math.max(2, Math.min(5, Math.round((b.max.x - b.min.x + b.max.z - b.min.z) * 0.9)));
    this.list.push({
      b: { min: { ...b.min }, max: { ...b.max } }, t: 0, life, flame: 0, smoke: 0, open: this.puffs.sunOn(at, this.world), wind: [(r() - 0.3) * 0.5, (r() - 0.5) * 0.5],
      pool: g && this.puffs.add({ x: g.x, y: g.y, z: g.z, life: 1e9, s0: g.size, held: true, rot: FLAT, spin: 0, cell: CELL.glow, heat: 0.62, cool: 0, add: 1, a: 0, lit: 0, sun: g.sx, ceil: g.sz }),
      spots: Array.from({ length: n }, (_, i) => [0.16 + 0.68 * ((i + 0.2 + r() * 0.6) / n), 0.2 + r() * 0.6, r() * 0.75, 0.6 + r() * 0.5]),
    });
  }

  /** Burning fuel spurting out of a hole. */
  jet(p: Vector3, d: Vector3): void {
    const r = Math.random;
    for (let i = 0; i < Math.round(7 * this.few) + 2; i++) {
      const s = 2.5 + r() * 3;
      this.puffs.send({
        x: p.x, y: p.y, z: p.z, vx: d.x * s + (r() - 0.5), vy: d.y * s + 0.8 + r(), vz: d.z * s + (r() - 0.5), drag: 3, rise: 1.5, t: -i * 0.02,
        life: 0.25 + r() * 0.2, s0: 0.12, s1: 0.5 + r() * 0.3, cell: CELL.fire + (i & 1), heat: 1.5, cool: 2.5, r: 0.05, g: 0.045, b: 0.04, a: 0.8, add: 0.5, sun: 0, soft: 0.01, spin: (r() - 0.5) * 3,
      }, this.world);
    }
  }

  update(dt: number, cam: Vector3): void {
    this.time += dt;
    if (!this.list.length) return;
    const near = this.list.map((f) => ({ f, d: Math.hypot((f.b.min.x + f.b.max.x) / 2 - cam.x, (f.b.min.z + f.b.max.z) / 2 - cam.z) })).sort((a, b) => a.d - b.d), r = Math.random;
    near.forEach(({ f, d }, rank) => {
      f.t += dt;
      if (f.t > f.life + 14) {
        this.drop(f);
        return;
      }
      if (f.pool) f.pool.a = 0;
      if (rank >= SHOWN || d > FAR) return;
      const w = f.b.max.x - f.b.min.x, l = f.b.max.z - f.b.min.z, h = f.b.max.y - f.b.min.y, big = Math.min(1.7, Math.sqrt(w * l) * 0.42 + 0.3);
      // it flares up, burns, and dies down over the second half of its life
      const k = Math.max(0, 1 - Math.max(0, f.t - f.life * 0.5) / (f.life * 0.5)), far = d > 45 ? 0.55 : 1;
      const t = this.time + rank * 3.7, flick = 0.78 + 0.14 * Math.sin(t * 11.3) + 0.1 * Math.sin(t * 23.7 + 1.3) + 0.06 * Math.sin(t * 5.1 + 0.4);
      if (f.pool) f.pool.a = 0.5 * Math.min(1, f.t * 2) * k * flick;
      if (k > 0.02) this.onBurn?.(f, this.at.set((f.b.min.x + f.b.max.x) / 2, (f.b.min.y + f.b.max.y) / 2, (f.b.min.z + f.b.max.z) / 2), k * Math.min(1, 0.4 + big * 0.4));
      if (rank === 0 && k > 0.02 && d < 40) {
        this.glow(this.at.set((f.b.min.x + f.b.max.x) / 2, f.b.min.y + h * 0.5 + 0.7 * big, (f.b.min.z + f.b.max.z) / 2), 2.6 * big * (0.25 + 0.75 * k) * flick);
      }
      f.flame += dt * (k > 0 ? 0.25 + 0.75 * k : 0) * f.spots.length * 7.5 * this.few * far;
      f.smoke += dt * (2 + big * 2.6) * this.few * far * (0.3 + 0.7 * k);
      while (f.flame >= 1) {
        f.flame--;
        const [u, v, y0, s0] = f.spots[Math.floor(r() * f.spots.length)]!, x = f.b.min.x + w * u + (r() - 0.5) * 0.35 * big, z = f.b.min.z + l * v + (r() - 0.5) * 0.35 * big, y = f.b.min.y + h * y0;
        // a tongue stands on its foot and grows out of it
        const s = big * s0 * (0.75 + r() * 0.7) * (0.35 + 0.65 * k), end = s * (1.35 + r() * 0.4), life = 0.42 + r() * 0.4, turn = (r() - 0.5) * 0.35 + f.wind[0] * 0.2;
        this.puffs.add({ x, y: y + s * 0.44, z, vx: f.wind[0] * 0.5, vy: ((end - s) * 0.44) / life + 0.12, vz: f.wind[1] * 0.5, drag: 0.01, life, s0: s, s1: end, rot: (r() < 0.5 ? 0 : MIRROR) + turn, spin: (r() - 0.5) * 0.3, cell: CELL.flame + (r() < 0.5 ? 0 : 1), heat: 0.92 + r() * 0.3, cool: 0.55, r: 0.05, g: 0.045, b: 0.04, a: 0.9, add: 0.7, sun: 0, soft: 0.1 });
        if (r() < 0.16) this.puffs.add({ x, y: y + s * 0.5, z, vx: (r() - 0.5) * 1.6, vy: 2 + r() * 2.5, vz: (r() - 0.5) * 1.6, drag: 0.8, rise: 0.8, life: 0.8 + r(), s0: 0.035, s1: 0.02, cell: CELL.glow, heat: 1.8, cool: 0.9, add: 1, a: 1, soft: 0.001, lit: 0 });
      }
      while (f.smoke >= 1) {
        f.smoke--;
        const c = 0.022 + r() * 0.025 + (1 - k) * 0.08, [u, v] = f.spots[Math.floor(r() * f.spots.length)]!;
        this.puffs.send({
          x: f.b.min.x + w * u, y: f.b.min.y + h * 0.75 + big * 0.55 * k, z: f.b.min.z + l * v, vx: f.wind[0], vy: 1.5 + r() * 0.8, vz: f.wind[1], drag: 0.22, rise: 0.3,
          life: 3.4 + r() * 1.8, s0: big * 0.7, s1: big * (2.8 + r() * 1.2), cell: [CELL.billow, CELL.cloud, CELL.lumps, CELL.ragged][Math.floor(r() * 4)]!, r: c, g: c * 0.97, b: c * 0.95, a: 0.42 + 0.38 * k, sun: f.open, soft: 0.45, spin: (r() - 0.5) * 0.5,
        }, this.world);
      }
    });
  }

  private drop(f: Fire): void {
    if (f.pool) this.puffs.remove(f.pool);
    this.list.splice(this.list.indexOf(f), 1);
  }

  clear(): void {
    for (const f of this.list) if (f.pool) this.puffs.remove(f.pool);
    this.list.length = 0;
  }

  get count(): number {
    return this.list.length;
  }
}
