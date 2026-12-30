import type { MapDef } from '@frontline/game-core';

/** How the picture of the island is taken (tools/look/chart.py, same numbers): looked down on at `TILT` from the south, heights drawn `HIGH` times as high. */
export const TILT = (48 * Math.PI) / 180;
export const HIGH = 1.9;
const SIN = Math.sin(TILT), COS = Math.cos(TILT) * HIGH;

/** From a place in the world to its place in the picture and back. Picture places run from 0 to 1, from the upper left corner. */
export class Chart {
  readonly w: number;
  readonly h: number;
  /** Width over height. */
  readonly aspect: number;
  private readonly x0: number;
  private readonly z0: number;

  constructor(private readonly t: NonNullable<MapDef['terrain']>) {
    this.x0 = t.x0;
    this.z0 = t.z0;
    this.w = (t.nx - 1) * t.cell;
    this.h = (t.nz - 1) * t.cell;
    this.aspect = this.w / (this.h * SIN);
  }

  private ground(x: number, z: number): number {
    return Math.max(this.t.heightAt(x, z), this.t.waterAt(x, z));
  }

  to(x: number, z: number): [number, number] {
    return [(x - this.x0) / this.w, 1 - ((z - this.z0) * SIN + this.ground(x, z) * COS) / (this.h * SIN)];
  }

  /** What one sees there: behind a mountain lies what the mountain hides, so the nearest place counts. */
  from(u: number, v: number): { x: number; z: number } {
    const x = this.x0 + Math.max(0, Math.min(1, u)) * this.w, want = (1 - v) * this.h * SIN;
    const up = (d: number): number => d * SIN + this.ground(x, this.z0 + d) * COS;
    let a = 0;
    for (let d = 0; d <= this.h; d += 6) {
      if (up(d) < want) {
        a = d;
        continue;
      }
      let lo = a, hi = d;
      for (let i = 0; i < 12; i++) {
        const m = (lo + hi) / 2;
        if (up(m) < want) lo = m;
        else hi = m;
      }
      return { x, z: this.z0 + hi };
    }
    return { x, z: this.z0 + this.h };
  }
}

/** The part of the picture that is on the screen. */
export class ChartView {
  /** Middle of the screen, as a place in the picture. */
  u = 0.5;
  v = 0.5;
  zoom = 1;
  W = 1;
  H = 1;
  constructor(readonly aspect: number, public most = 8) {}

  size(W: number, H: number): void {
    this.W = W;
    this.H = H;
    this.keep();
  }
  /** Width of the whole picture on the screen; at zoom 1 it is just all there. */
  get wide(): number {
    return Math.min(this.W, this.H * this.aspect) * this.zoom;
  }
  get tall(): number {
    return this.wide / this.aspect;
  }
  at(u: number, v: number): [number, number] {
    return [this.W / 2 + (u - this.u) * this.wide, this.H / 2 + (v - this.v) * this.tall];
  }
  back(x: number, y: number): [number, number] {
    return [this.u + (x - this.W / 2) / this.wide, this.v + (y - this.H / 2) / this.tall];
  }
  pan(dx: number, dy: number): void {
    this.u -= dx / this.wide;
    this.v -= dy / this.tall;
    this.keep();
  }
  /** What lies under (x, y) stays there. */
  zoomBy(k: number, x: number, y: number): void {
    const [u, v] = this.back(x, y);
    this.zoom = Math.max(1, Math.min(this.most, this.zoom * k));
    this.u = u - (x - this.W / 2) / this.wide;
    this.v = v - (y - this.H / 2) / this.tall;
    this.keep();
  }
  /** The place (u, v) of the picture under (x, y), as far as its edges let it. */
  put([u, v]: readonly [number, number], x: number, y: number): void {
    this.u = u - (x - this.W / 2) / this.wide;
    this.v = v - (y - this.H / 2) / this.tall;
    this.keep();
  }
  private keep(): void {
    const mu = Math.min(0.5, this.W / 2 / this.wide), mv = Math.min(0.5, this.H / 2 / this.tall);
    this.u = Math.max(mu, Math.min(1 - mu, this.u));
    this.v = Math.max(mv, Math.min(1 - mv, this.v));
  }
}

export interface Waypoint {
  /** 1 to 4: what is written on it. */
  n: number;
  x: number;
  z: number;
}

export const WAY_COLORS = ['#ffd23f', '#45d6ff', '#ff86d0', '#a6f26b'] as const;
export const wayColor = (w: Waypoint): string => WAY_COLORS[(w.n - 1) % WAY_COLORS.length]!;

/** The places somebody has marked for themselves. Nobody else sees them. */
export class Waypoints {
  readonly list: Waypoint[] = [];

  /** A fifth takes the place of the oldest. */
  add(x: number, z: number): Waypoint {
    if (this.list.length >= WAY_COLORS.length) this.list.shift();
    let n = 1;
    while (this.list.some((w) => w.n === n)) n++;
    const w = { n, x, z };
    this.list.push(w);
    return w;
  }
  remove(w: Waypoint): void {
    const i = this.list.indexOf(w);
    if (i >= 0) this.list.splice(i, 1);
  }
  clear(): void {
    this.list.length = 0;
  }
  /** Who has got there needs it no longer. Returns whether that was so. */
  arrive(x: number, z: number, near = 8): boolean {
    const w = this.list.find((q) => Math.hypot(q.x - x, q.z - z) < near);
    if (w) this.remove(w);
    return !!w;
  }
}
