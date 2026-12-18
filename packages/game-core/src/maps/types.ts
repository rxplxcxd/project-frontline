import type { Vec3 } from '../math.js';
import { BoxFlag, CollisionWorld, makeBox, type Box, type SurfaceMaterial } from '../world.js';
import type { MapVariantId } from '../operations.js';

/** Visual material keys understood by the client's material library. */
export type VisualMat =
  | 'deck'
  | 'deck_wet'
  | 'hull'
  | 'hull_red'
  | 'superstructure'
  | 'wall_inner'
  | 'floor_inner'
  | 'steel_dark'
  | 'steel_yellow'
  | 'rail'
  | 'glass'
  | 'crate'
  | 'hatch'
  | 'concrete'
  | 'rubber'
  | 'grate'
  | 'pipe'
  | 'ceiling'
  | 'invisible';

export interface MapBox extends Box {
  vis: VisualMat;
  /** Visual-only geometry (no collision). */
  noCollide?: boolean;
  /** Optional UV scale for textures. */
  uv?: number;
}

export type ContainerColor = 'red' | 'blue' | 'teal' | 'grey' | 'orange' | 'yellow' | 'green' | 'white';

export interface ContainerPlacement {
  x: number;
  y: number;
  z: number;
  /** length along x (6.06 or 12.19) */
  length: number;
  color: ContainerColor;
  /** open-ended tunnel container */
  open?: boolean;
  brand: number;
  /** rotate 180° for visual variety */
  flip?: boolean;
}

export interface PropPlacement {
  type: string;
  pos: Vec3;
  rotY: number;
  scale?: number;
  /** Simulated locally with Havok (cosmetic). */
  dynamic?: boolean;
}

export interface LightDef {
  kind: 'point' | 'spot';
  pos: Vec3;
  color: string;
  intensity: number;
  range: number;
  dir?: Vec3;
  angle?: number;
  flicker?: boolean;
  /** visible fixture mesh */
  fixture?: 'flood' | 'bulkhead' | 'hanging' | 'nav' | 'none';
}

export interface SpawnPoint {
  pos: Vec3;
  yaw: number;
  team: number;
}

export type ReverbKind = 'outdoor' | 'room' | 'hall' | 'corridor';

export interface Zone {
  name: string;
  min: Vec3;
  max: Vec3;
  reverb: ReverbKind;
  indoor: boolean;
}

export interface CapturePoint {
  id: string;
  name: string;
  pos: Vec3;
  radius: number;
}

export interface MapVariant {
  id: MapVariantId;
  name: string;
  sky: { top: string; horizon: string; sun: string };
  fog: { color: string; density: number };
  ambient: number;
  moon: { dir: Vec3; color: string; intensity: number };
  rain: number;
  lightning: boolean;
  wind: number;
  waves: number;
  exposure: number;
}

export interface MapDef {
  id: string;
  name: string;
  subtitle: string;
  lore: string;
  boxes: MapBox[];
  containers: ContainerPlacement[];
  props: PropPlacement[];
  lights: LightDef[];
  spawns: SpawnPoint[];
  zones: Zone[];
  capture: CapturePoint[];
  bounds: { min: Vec3; max: Vec3 };
  killY: number;
  waterY: number;
  variants: Partial<Record<MapVariantId, MapVariant>>;
  /** Strategic points bots like to visit. */
  hotspots: Vec3[];
}

export const CONTAINER_H = 2.59;
export const CONTAINER_W = 2.44;

export class MapBuilder {
  boxes: MapBox[] = [];
  containers: ContainerPlacement[] = [];
  props: PropPlacement[] = [];
  lights: LightDef[] = [];
  spawns: SpawnPoint[] = [];
  zones: Zone[] = [];
  capture: CapturePoint[] = [];
  hotspots: Vec3[] = [];

  box(minX: number, minY: number, minZ: number, maxX: number, maxY: number, maxZ: number, vis: VisualMat, mat: SurfaceMaterial = 'metal', flags = 0, extra: Partial<MapBox> = {}): MapBox {
    const b: MapBox = { ...makeBox(minX, minY, minZ, maxX, maxY, maxZ, mat, flags), vis, ...extra };
    this.boxes.push(b);
    return b;
  }

  /** Center/size helper */
  cbox(cx: number, cy: number, cz: number, sx: number, sy: number, sz: number, vis: VisualMat, mat: SurfaceMaterial = 'metal', flags = 0, extra: Partial<MapBox> = {}): MapBox {
    return this.box(cx - sx / 2, cy - sy / 2, cz - sz / 2, cx + sx / 2, cy + sy / 2, cz + sz / 2, vis, mat, flags, extra);
  }

  /**
   * Wall along X (constant z band) from x0..x1, y0..y1 with rectangular openings.
   */
  wallX(x0: number, x1: number, z: number, thick: number, y0: number, y1: number, vis: VisualMat, openings: { a: number; b: number; y0?: number; y1?: number }[] = [], mat: SurfaceMaterial = 'metal'): void {
    this.wallGeneric('x', x0, x1, z, thick, y0, y1, vis, openings, mat);
  }
  /** Wall along Z (constant x band). */
  wallZ(z0: number, z1: number, x: number, thick: number, y0: number, y1: number, vis: VisualMat, openings: { a: number; b: number; y0?: number; y1?: number }[] = [], mat: SurfaceMaterial = 'metal'): void {
    this.wallGeneric('z', z0, z1, x, thick, y0, y1, vis, openings, mat);
  }

  private wallGeneric(axis: 'x' | 'z', a0: number, a1: number, c: number, thick: number, y0: number, y1: number, vis: VisualMat, openings: { a: number; b: number; y0?: number; y1?: number }[], mat: SurfaceMaterial): void {
    const ops = [...openings].sort((p, q) => p.a - q.a);
    const seg = (s0: number, s1: number, sy0: number, sy1: number) => {
      if (s1 - s0 < 0.01 || sy1 - sy0 < 0.01) return;
      if (axis === 'x') this.box(s0, sy0, c - thick / 2, s1, sy1, c + thick / 2, vis, mat);
      else this.box(c - thick / 2, sy0, s0, c + thick / 2, sy1, s1, vis, mat);
    };
    let cur = a0;
    for (const o of ops) {
      seg(cur, o.a, y0, y1);
      const oy0 = o.y0 ?? y0;
      const oy1 = o.y1 ?? y0 + 2.3;
      seg(o.a, o.b, y0, oy0); // below opening (windows)
      seg(o.a, o.b, oy1, y1); // lintel
      cur = o.b;
    }
    seg(cur, a1, y0, y1);
  }

  /**
   * Straight stairs. Steps along +x/-x/+z/-z from a start edge.
   */
  stairs(x: number, z: number, y0: number, y1: number, dir: '+x' | '-x' | '+z' | '-z', width: number, run: number, vis: VisualMat = 'grate', mat: SurfaceMaterial = 'grate'): void {
    const rise = y1 - y0;
    const steps = Math.max(2, Math.round(Math.abs(rise) / 0.24));
    const stepRise = rise / steps;
    const stepRun = run / steps;
    for (let i = 0; i < steps; i++) {
      const top = y0 + stepRise * (i + 1);
      const bottom = Math.min(y0, y1) - 0.05;
      const along0 = stepRun * i;
      const along1 = stepRun * (i + 1);
      const lo = Math.min(top, bottom), hi = Math.max(top, bottom);
      // only the top 0.35 of each step is collision-relevant – the solid block below fills it
      const by0 = Math.max(lo, top - 0.35);
      if (dir === '+x') this.box(x + along0, by0, z - width / 2, x + along1, hi, z + width / 2, vis, mat, 0, { uv: 0.5 });
      else if (dir === '-x') this.box(x - along1, by0, z - width / 2, x - along0, hi, z + width / 2, vis, mat, 0, { uv: 0.5 });
      else if (dir === '+z') this.box(x - width / 2, by0, z + along0, x + width / 2, hi, z + along1, vis, mat, 0, { uv: 0.5 });
      else this.box(x - width / 2, by0, z - along1, x + width / 2, hi, z - along0, vis, mat, 0, { uv: 0.5 });
    }
  }

  /** Railing (shoot-through, not walkable). */
  rail(x0: number, z0: number, x1: number, z1: number, y: number, h = 1.05): void {
    const t = 0.08;
    this.box(Math.min(x0, x1) - t, y, Math.min(z0, z1) - t, Math.max(x0, x1) + t, y + h, Math.max(z0, z1) + t, 'rail', 'metal', BoxFlag.SHOOT_THROUGH | BoxFlag.NO_WALK);
  }

  container(x: number, level: number, z: number, length: number, color: ContainerColor, baseY: number, opts: { open?: boolean; brand?: number; flip?: boolean } = {}): void {
    const y = baseY + level * CONTAINER_H;
    const c: ContainerPlacement = { x, y, z, length, color, brand: opts.brand ?? 0, open: opts.open, flip: opts.flip };
    this.containers.push(c);
    const hx = length / 2, hz = CONTAINER_W / 2;
    if (opts.open) {
      // tunnel: floor, roof, two side walls (walls along x)
      const w = 0.12;
      this.box(x - hx, y, z - hz, x + hx, y + 0.12, z + hz, 'invisible', 'metal', 0, { noCollide: false });
      this.box(x - hx, y + CONTAINER_H - 0.12, z - hz, x + hx, y + CONTAINER_H, z + hz, 'invisible', 'metal');
      this.box(x - hx, y, z - hz, x + hx, y + CONTAINER_H, z - hz + w, 'invisible', 'metal', BoxFlag.PENETRABLE);
      this.box(x - hx, y, z + hz - w, x + hx, y + CONTAINER_H, z + hz, 'invisible', 'metal', BoxFlag.PENETRABLE);
    } else {
      this.box(x - hx, y, z - hz, x + hx, y + CONTAINER_H, z + hz, 'invisible', 'metal', BoxFlag.PENETRABLE);
    }
  }

  /** Horizontal slab (x0..x1, z0..z1) minus rectangular holes. */
  slab(x0: number, x1: number, z0: number, z1: number, y0: number, y1: number, vis: VisualMat, mat: SurfaceMaterial, holes: { x0: number; x1: number; z0: number; z1: number }[] = [], flags = 0): void {
    const xs = new Set<number>([x0, x1]);
    for (const h of holes) {
      if (h.x0 > x0 && h.x0 < x1) xs.add(h.x0);
      if (h.x1 > x0 && h.x1 < x1) xs.add(h.x1);
    }
    const sorted = [...xs].sort((a, b) => a - b);
    for (let i = 0; i < sorted.length - 1; i++) {
      const a = sorted[i]!, b = sorted[i + 1]!;
      const mid = (a + b) / 2;
      const cuts = holes.filter((h) => h.x0 <= mid && h.x1 >= mid).sort((p, q) => p.z0 - q.z0);
      let cz = z0;
      for (const h of cuts) {
        if (h.z0 > cz) this.box(a, y0, cz, b, y1, Math.min(h.z0, z1), vis, mat, flags);
        cz = Math.max(cz, h.z1);
      }
      if (cz < z1) this.box(a, y0, cz, b, y1, z1, vis, mat, flags);
    }
  }

  prop(type: string, x: number, y: number, z: number, rotY = 0, dynamic = false, scale?: number): void {
    this.props.push({ type, pos: { x, y, z }, rotY, dynamic, scale });
  }

  light(l: LightDef): void {
    this.lights.push(l);
  }

  spawn(x: number, y: number, z: number, yaw: number, team: number): void {
    this.spawns.push({ pos: { x, y, z }, yaw, team });
  }

  zone(name: string, minX: number, minY: number, minZ: number, maxX: number, maxY: number, maxZ: number, reverb: ReverbKind, indoor: boolean): void {
    this.zones.push({ name, min: { x: minX, y: minY, z: minZ }, max: { x: maxX, y: maxY, z: maxZ }, reverb, indoor });
  }
}

/** Build the collision world for a map (client and server share this). */
export function buildCollision(map: MapDef): CollisionWorld {
  const w = new CollisionWorld();
  for (const b of map.boxes) if (!b.noCollide) w.add(b);
  return w;
}

export function zoneAt(map: MapDef, p: Vec3): Zone | null {
  let best: Zone | null = null;
  let bestVol = Infinity;
  for (const z of map.zones) {
    if (p.x >= z.min.x && p.x <= z.max.x && p.y >= z.min.y && p.y <= z.max.y && p.z >= z.min.z && p.z <= z.max.z) {
      const vol = (z.max.x - z.min.x) * (z.max.y - z.min.y) * (z.max.z - z.min.z);
      if (vol < bestVol) {
        bestVol = vol;
        best = z;
      }
    }
  }
  return best;
}
