/**
 * The baked light at any place of a terrain map, as numbers.
 *
 * An arena keeps its light probes in one 3D texture. A map of two square kilometres cannot: there
 * the rooms have small grids of their own and the open air is read from the ground's light
 * picture. Whatever moves or stands around (furniture, people, weapons) asks here.
 *
 * A light is eight numbers from 0 to 1, the way the shader takes them (world/worldLight.ts):
 *   0-2 mean light, cube root of its share of `range`; 3 reach of the sun
 *   4-6 where it comes from, 0.5 = evenly; 7 open air (1) or a room (0)
 */
import type { MapDef } from '@frontline/game-core';
import { roomGrids, type RoomGrid } from './layout';

export type Light8 = Float32Array;

const CELL = 16;

export class PlaceLight {
  readonly range: number;
  private grids: RoomGrid[];
  private rooms = new Map<number, number[]>();
  private gw: number;
  private gh: number;
  private kGround: number;
  private kRoom: number;

  constructor(
    private map: MapDef,
    /** Probes of the rooms: three blocks of rows (mean, direction, sun), RGBA. */
    private probes: { data: Uint8ClampedArray; width: number; height: number },
    /** The ground's light and reach of the sun, reduced, RGBA, north at the top. */
    private ground: { data: Uint8ClampedArray; width: number; height: number },
    private sun: { data: Uint8ClampedArray; width: number; height: number },
    ranges: { probe: number; ground: number },
    /** Light on open ground under this sky without the sun, 0..1 per channel of `range` is up to us. */
    private open: [number, number, number],
  ) {
    this.range = Math.max(ranges.probe, ranges.ground);
    this.kGround = Math.cbrt(ranges.ground / this.range);
    this.kRoom = Math.cbrt(ranges.probe / this.range);
    this.grids = roomGrids(map).grids;
    this.gw = ground.width;
    this.gh = ground.height;
    this.block = (probes.height / 3) * probes.width;
    map.rooms!.forEach((r, i) => {
      for (let x = Math.floor(r.x0 / CELL); x <= Math.floor(r.x1 / CELL); x++)
        for (let z = Math.floor(r.z0 / CELL); z <= Math.floor(r.z1 / CELL); z++) {
          const k = x * 4096 + z, l = this.rooms.get(k);
          if (l) l.push(i);
          else this.rooms.set(k, [i]);
        }
    });
  }
  private block: number;

  /** The room a place is in, or -1. */
  roomAt(x: number, y: number, z: number): number {
    const l = this.rooms.get(Math.floor(x / CELL) * 4096 + Math.floor(z / CELL));
    if (l) for (const i of l) {
      const r = this.map.rooms![i]!;
      if (x > r.x0 - 0.06 && x < r.x1 + 0.06 && z > r.z0 - 0.06 && z < r.z1 + 0.06 && y > r.y - 0.4 && y < r.y + r.h + 0.25) return i;
    }
    return -1;
  }

  at(x: number, y: number, z: number, out: Light8): Light8 {
    const r = this.roomAt(x, y, z);
    return r >= 0 ? this.inRoom(r, x, y, z, out) : this.outside(x, y, z, 0, out);
  }

  inRoom(room: number, x: number, y: number, z: number, out: Light8): Light8 {
    const g = this.grids[room]!, d = this.probes.data, B = this.block;
    const fx = Math.min(g.nx - 1.001, Math.max(0, (x - g.x) / g.dx)), fz = Math.min(g.nz - 1.001, Math.max(0, (z - g.z) / g.dz)), fy = Math.min(1, Math.max(0, (y - g.y) / g.dy));
    const ix = Math.floor(fx), iz = Math.floor(fz);
    out.fill(0);
    for (let i = 0; i < 8; i++) {
      const a = i & 1, b = (i >> 1) & 1, c = i >> 2;
      const w = (a ? fx - ix : 1 - fx + ix) * (b ? fz - iz : 1 - fz + iz) * (c ? fy : 1 - fy);
      if (w <= 0) continue;
      const n = g.first + (c * g.nz + iz + b) * g.nx + ix + a;
      for (let k = 0; k < 3; k++) {
        out[k]! += (d[n * 4 + k]! / 255) * w;
        out[4 + k]! += (d[(B + n) * 4 + k]! / 255) * w;
      }
      out[3]! += (d[(2 * B + n) * 4]! / 255) * w;
    }
    for (let k = 0; k < 3; k++) out[k]! *= this.kRoom;
    return out;
  }

  private spot(p: { data: Uint8ClampedArray }, x: number, z: number, c: number): number {
    const T = this.map.terrain!;
    const u = Math.min(this.gw - 1.001, Math.max(0, ((x - T.x0) / T.sizeX) * this.gw - 0.5)), v = Math.min(this.gh - 1.001, Math.max(0, (1 - (z - T.z0) / T.sizeZ) * this.gh - 0.5));
    const i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, o = (j * this.gw + i) * 4 + c, w = this.gw * 4, d = p.data;
    return ((d[o]! * (1 - a) + d[o + 4]! * a) * (1 - b) + (d[o + w]! * (1 - a) + d[o + w + 4]! * a) * b) / 255;
  }

  /** Open air. A thing `size` across reads the ground around itself: under it lies its own shade. */
  outside(x: number, y: number, z: number, size: number, out: Light8): Light8 {
    const T = this.map.terrain!, r = size > 0.6 ? size * 0.5 + 1.6 : 0;
    out.fill(0);
    const n = r ? 4 : 1;
    for (let i = 0; i < n; i++) {
      const px = x + (r ? (i < 2 ? (i ? r : -r) : 0) : 0), pz = z + (r ? (i >= 2 ? (i > 2 ? r : -r) : 0) : 0);
      for (let k = 0; k < 3; k++) out[k]! += (this.spot(this.ground, px, pz, k) * this.kGround) / n;
      out[3]! += this.spot(this.sun, px, pz, 0) / n;
    }
    // high above the street (roofs, towers) the whole sky is in view again
    const up = Math.min(1, Math.max(0, (y - T.heightAt(x, z) - 2.5) / 4));
    if (up > 0) {
      for (let k = 0; k < 3; k++) out[k] = out[k]! + (Math.max(out[k]!, Math.cbrt(this.open[k]! / this.range)) - out[k]!) * up;
      out[3] = out[3]! + (1 - out[3]!) * up;
    }
    out[4] = out[5] = out[6] = 0.5;
    out[7] = 1;
    return out;
  }

  /** Mean light at a place in plain numbers. */
  mean(x: number, y: number, z: number): [number, number, number] {
    const l = this.at(x, y, z, SCRATCH), f = (v: number) => v * v * v * this.range;
    return [f(l[0]!), f(l[1]!), f(l[2]!)];
  }
}
const SCRATCH = new Float32Array(8);
