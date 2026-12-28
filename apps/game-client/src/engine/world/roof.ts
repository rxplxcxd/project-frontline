/**
 * Where rain reaches: the height of whatever lies on top at every place of a map, as a small picture
 * seen from above. Surfaces with something over them stay dry (world/worldLight.ts, WL_ROOF), and
 * drops end there (world/rain.ts).
 */
import { CONTAINER_H, CONTAINER_W, type Aabb, type CollisionWorld, type MapBox, type MapDef } from '@frontline/game-core';

/** Rain falls through these; `invisible` boxes are stand-ins for models. */
const LEAKY = new Set(['grate', 'chainlink', 'rail', 'invisible']);

export class RoofMap {
  /** Height at every place (-1e4 where nothing lies), and the same in 256 steps for the shaders of surfaces. */
  readonly top: Float32Array;
  readonly data: Uint8Array;
  readonly width: number;
  readonly height: number;
  /** Corner of the picture and texels per metre over its size: uv = (xz - corner) * scale. */
  readonly rect: [number, number, number, number];
  readonly low: number;
  readonly span: number;
  private readonly whole: Float32Array;
  private harmed = false;

  constructor(private readonly map: MapDef, private readonly cell = 0.25) {
    const b = map.bounds;
    this.width = Math.max(4, Math.ceil((b.max.x - b.min.x) / cell / 4) * 4);
    this.height = Math.max(4, Math.ceil((b.max.z - b.min.z) / cell));
    this.rect = [b.min.x, b.min.z, 1 / (this.width * cell), 1 / (this.height * cell)];
    this.top = new Float32Array(this.width * this.height).fill(-1e4);
    let low = Infinity, high = -Infinity;
    for (const m of map.boxes) {
      if (m.far || LEAKY.has(m.vis)) continue;
      this.cover(m.min.x, m.min.z, m.max.x, m.max.z, m.max.y);
      low = Math.min(low, m.max.y);
      high = Math.max(high, m.max.y);
    }
    for (const c of map.containers) {
      this.cover(c.x - c.length / 2, c.z - CONTAINER_W / 2, c.x + c.length / 2, c.z + CONTAINER_W / 2, c.y + CONTAINER_H);
      low = Math.min(low, c.y + CONTAINER_H);
      high = Math.max(high, c.y + CONTAINER_H);
    }
    // high masts are thin and matter to nobody below: more steps for the heights people walk on
    this.low = Math.max(Number.isFinite(low) ? low : 0, b.min.y - 1);
    this.span = Math.max(1, Math.min(Number.isFinite(high) ? high : 1, this.low + 26) - this.low);
    this.data = new Uint8Array(this.top.length);
    for (let i = 0; i < this.data.length; i++) this.step(i);
    this.whole = this.top.slice();
  }

  private step(i: number): void {
    this.data[i] = Math.round(Math.min(1, Math.max(0, (this.top[i]! - this.low) / this.span)) * 255);
  }

  /** Places whose middle lies in an area: first and last column, first and last row. */
  private places(ax: number, az: number, bx: number, bz: number): [number, number, number, number] {
    const { min } = this.map.bounds, c = this.cell;
    return [
      Math.max(0, Math.ceil((ax - min.x) / c - 0.5)), Math.min(this.width - 1, Math.floor((bx - min.x) / c - 0.5)),
      Math.max(0, Math.ceil((az - min.z) / c - 0.5)), Math.min(this.height - 1, Math.floor((bz - min.z) / c - 0.5)),
    ];
  }

  /** Height of what lies on top at a place. */
  over(x: number, z: number): number {
    const { min } = this.map.bounds, i = Math.floor((x - min.x) / this.cell), j = Math.floor((z - min.z) / this.cell);
    return i < 0 || j < 0 || i >= this.width || j >= this.height ? -1e4 : this.top[j * this.width + i]!;
  }

  private cover(ax: number, az: number, bx: number, bz: number, y: number): void {
    const [i0, i1, j0, j1] = this.places(ax, az, bx, bz), { top, width } = this;
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) if (top[j * width + i]! < y) top[j * width + i] = y;
  }

  /** Something broke or came to lie in `a`: works out the places there from what stands now. */
  refit(world: CollisionWorld, a: Aabb): void {
    const c = this.cell, ax = a.min.x - c, az = a.min.z - c, bx = a.max.x + c, bz = a.max.z + c, [i0, i1, j0, j1] = this.places(ax, az, bx, bz);
    if (i1 < i0 || j1 < j0) return;
    for (let j = j0; j <= j1; j++) this.top.fill(-1e4, j * this.width + i0, j * this.width + i1 + 1);
    const part = (x0: number, z0: number, x1: number, z1: number, y: number) => this.cover(Math.max(ax, x0), Math.max(az, z0), Math.min(bx, x1), Math.min(bz, z1), y);
    for (const b of world.query(ax, -1e3, az, bx, 1e3, bz) as Partial<MapBox>[] as MapBox[]) if (b.vis && !b.far && !LEAKY.has(b.vis)) part(b.min.x, b.min.z, b.max.x, b.max.z, b.max.y);
    for (const k of this.map.containers) part(k.x - k.length / 2, k.z - CONTAINER_W / 2, k.x + k.length / 2, k.z + CONTAINER_W / 2, k.y + CONTAINER_H);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) this.step(j * this.width + i);
    this.harmed = true;
  }

  /** Everything stands again. Returns whether that changed anything. */
  restore(): boolean {
    if (!this.harmed) return false;
    this.harmed = false;
    this.top.set(this.whole);
    for (let i = 0; i < this.data.length; i++) this.step(i);
    return true;
  }
}
