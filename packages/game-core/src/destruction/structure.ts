/**
 * What of a map can break, and how: worked out from the map definition alone, so every map,
 * including future ones, takes part without a line of its own. Walls, floors, panes, railings,
 * columns, crates, furniture, trees and cables become `Thing`s; whatever carries the map itself
 * (ground, hull, stairs, the floor under the main routes) stays out and never breaks.
 *
 * Everything here is fixed for a map and shared by all its matches; what has happened to a thing
 * in one match lives in system.ts.
 */
import type { Vec3 } from '../math.js';
import { BoxFlag, type Box } from '../world.js';
import { stairEnds, type MapBox, type MapDef, type PropPlacement, type VisualMat } from '../maps/types.js';
import { eachPlacement, type LibraryPiece } from '../maps/library.js';
import { BLASTS, MATERIALS, cellStrength, objectStrength, type BlastId, type MaterialId, type MaterialProfile } from './materials.js';

export type ThingKind =
  /** Stands on something and is held at its sides. */
  | 'wall'
  /** Floor, roof or ceiling: lies on walls and posts. */
  | 'slab'
  /** Boards, tiles or carpet on a slab: goes where the slab goes. */
  | 'cover'
  | 'pane'
  | 'rail'
  /** Column or beam: breaks as one piece. */
  | 'post'
  /** Crate, furniture, barrel: one piece that can also be thrown. */
  | 'object'
  | 'tree'
  /** Zipline cable. */
  | 'line';

export interface Thing {
  id: number;
  kind: ThingKind;
  mat: MaterialId;
  p: MaterialProfile;
  min: Vec3;
  max: Vec3;
  /** Axis it is thin in (0 x, 1 y, 2 z). Cells lie along the other two: u, then v (up, for walls). */
  thin: 0 | 1 | 2;
  nu: number;
  nv: number;
  /** Hit points of one cell. */
  hp: number;
  /** Weight in kilograms. */
  mass: number;
  /** Collision boxes (indices into MapDef.boxes). */
  boxes: number[];
  /** What it goes up like when it breaks. */
  explode?: BlastId;
  /** Stays where it is as a wreck (cars): burnt, but still cover. */
  wreck?: boolean;
  /** Cells that never break (1): floor under a main route or at a stair. */
  keep?: Uint8Array;
  /** Index of the library piece, prop or volume it stands for. */
  piece?: number;
  prop?: number;
  line?: number;
}

/**
 * A piece's place in the world: position of its foot, turn in degrees, and how it lies:
 * 0 upright; its top toppled towards its own −x (1), −z (2), +x (3) or +z (4).
 */
export interface Pose {
  x: number;
  y: number;
  z: number;
  rot: number;
  lay: 0 | 1 | 2 | 3 | 4;
}

export interface Aabb {
  min: Vec3;
  max: Vec3;
}

const AX = ['x', 'y', 'z'] as const;
/** In-plane axes of a thing by its thin axis: [u, v]. */
export const PLANE = [['z', 'y'], ['x', 'z'], ['x', 'y']] as const;

/** Things closer than this touch. */
export const TOUCH = 0.07;

// ---------------------------------------------------------------------------------- a flat index

/** Which boxes lie over which square of ground; built once, never changed. */
export class FlatIndex {
  private readonly start: Int32Array;
  private readonly list: Int32Array;
  private readonly nx: number;
  private readonly nz: number;
  private readonly x0: number;
  private readonly z0: number;
  private readonly seen: Uint32Array;
  private stamp = 0;

  constructor(readonly n: number, private readonly at: (i: number) => Aabb | null, private readonly cell = 4) {
    let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
    for (let i = 0; i < n; i++) {
      const b = at(i);
      if (!b) continue;
      x0 = Math.min(x0, b.min.x);
      z0 = Math.min(z0, b.min.z);
      x1 = Math.max(x1, b.max.x);
      z1 = Math.max(z1, b.max.z);
    }
    if (x0 > x1) x0 = z0 = x1 = z1 = 0;
    this.x0 = x0;
    this.z0 = z0;
    this.nx = Math.floor((x1 - x0) / cell) + 1;
    this.nz = Math.floor((z1 - z0) / cell) + 1;
    const count = new Int32Array(this.nx * this.nz + 1);
    this.each((c) => count[c + 1]!++);
    for (let i = 0; i < this.nx * this.nz; i++) count[i + 1]! += count[i]!;
    this.start = count;
    this.list = new Int32Array(count[this.nx * this.nz]!);
    const fill = count.slice();
    this.each((c, i) => {
      this.list[fill[c]!++] = i;
    });
    this.seen = new Uint32Array(n);
  }

  private each(f: (cell: number, i: number) => void): void {
    for (let i = 0; i < this.n; i++) {
      const b = this.at(i);
      if (!b) continue;
      const a0 = Math.floor((b.min.x - this.x0) / this.cell), a1 = Math.floor((b.max.x - this.x0) / this.cell), c0 = Math.floor((b.min.z - this.z0) / this.cell), c1 = Math.floor((b.max.z - this.z0) / this.cell);
      for (let x = a0; x <= a1; x++) for (let z = c0; z <= c1; z++) f(x * this.nz + z, i);
    }
  }

  /** Everything overlapping a box. */
  query(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, out: number[] = []): number[] {
    out.length = 0;
    const s = ++this.stamp;
    const a0 = Math.max(0, Math.floor((x0 - this.x0) / this.cell)), a1 = Math.min(this.nx - 1, Math.floor((x1 - this.x0) / this.cell));
    const c0 = Math.max(0, Math.floor((z0 - this.z0) / this.cell)), c1 = Math.min(this.nz - 1, Math.floor((z1 - this.z0) / this.cell));
    for (let x = a0; x <= a1; x++)
      for (let z = c0; z <= c1; z++) {
        const c = x * this.nz + z;
        for (let k = this.start[c]!; k < this.start[c + 1]!; k++) {
          const i = this.list[k]!;
          if (this.seen[i] === s) continue;
          this.seen[i] = s;
          const b = this.at(i)!;
          if (b.max.x > x0 && b.min.x < x1 && b.max.y > y0 && b.min.y < y1 && b.max.z > z0 && b.min.z < z1) out.push(i);
        }
      }
    return out;
  }
}

// ------------------------------------------------------------------------------------- contacts

/** Where a thing touches something that may hold it, as the map was built. */
export interface Contact {
  /** The other thing; -1 = something that never breaks (ground, hull, stairs, a container). */
  j: number;
  /** below: it stands on it. side: held at its edge or face, or hung from it. edge: a neighbouring slab. */
  where: 'below' | 'side' | 'edge';
  /** The other part's box. */
  box: Aabb;
  /** Own cells at the contact: [u0, v0, u1, v1]. */
  cells: [number, number, number, number];
  /** How much the other part can carry. */
  bearing: number;
}

// ------------------------------------------------------------------------------------ materials

/** Never breaks: ground, hull and the like. */
const SOLID: ReadonlySet<VisualMat> = new Set<VisualMat>(['deck', 'deck_wet', 'hull', 'hull_red', 'hatch', 'gravel', 'ballast', 'asphalt', 'rock', 'ice', 'crust', 'sand_steps']);

const BY_LOOK: Partial<Record<VisualMat, MaterialId>> = {
  glass: 'glass',
  crate: 'wood',
  sleeper: 'timber',
  plaster: 'plaster',
  brick: 'brick',
  corrugated: 'sheet',
  wagon: 'sheet',
  wagon_alt: 'sheet',
  chainlink: 'wire',
  rail: 'railing',
  grate: 'steel',
  steel_dark: 'steel',
  steel_yellow: 'steel',
  pipe: 'sheet',
  rubber: 'plastic',
  concrete: 'concrete',
  floor_wood: 'wood',
  floor_parquet: 'wood',
  floor_tile: 'ceramic',
  glazed: 'concrete',
  floor_checker: 'ceramic',
  floor_white: 'ceramic',
  floor_lino: 'plastic',
  floor_carpet: 'fabric',
  marble: 'ceramic',
  marble_floor: 'ceramic',
  marble_dark: 'ceramic',
  casino_carpet: 'fabric',
  damask: 'plaster',
  wood_panel: 'wood', pine_board: 'wood',
  veneer: 'wood',
  velvet: 'fabric',
  coffer: 'plaster',
  brass: 'railing',
  steel_fine: 'sheet',
  plank: 'wood',
  planking: 'wood',
  pile: 'timber',
  bamboo: 'wood',
  coral: 'brick',
  terrazzo: 'ceramic',
  panel: 'sheet',
  panel_a: 'sheet',
  panel_b: 'sheet',
  panel_c: 'sheet',
  vinyl_a: 'plastic',
  vinyl_b: 'plastic',
  slab_c: 'concrete',
  panel_frost: 'sheet',
  cladding: 'sheet',
  roofing: 'steel',
  vinyl: 'plastic',
  floor_steel: 'steel',
};

/** What a box is made of, from how it looks, sounds and how thick it is. */
export function materialOf(b: MapBox, thick: number): MaterialId | null {
  if (b.breaks) return b.breaks;
  if (SOLID.has(b.vis)) return null;
  const by = BY_LOOK[b.vis];
  if (by) return by;
  const masonry = b.mat === 'concrete' || b.mat === 'tile';
  switch (b.vis) {
    // painted steel on ships and signal boxes, rendered masonry on houses
    case 'superstructure':
      return masonry ? 'brick' : thick <= 0.21 ? 'sheet' : 'steel';
    case 'wall_inner':
      return masonry ? 'brick' : 'sheet';
    case 'ceiling':
      return masonry ? 'concrete' : 'sheet';
    case 'floor_inner':
      return b.mat === 'wood' ? 'wood' : masonry ? 'concrete' : 'steel';
    default:
      return null;
  }
}

// ----------------------------------------------------------------------------- loose map props

export interface PropBody {
  mat: MaterialId;
  /** Half extents and height of the centre above the foot. */
  half: [number, number, number];
  cy: number;
  mass: number;
  hp?: number;
  explode?: BlastId;
  /** Stands in the way: gets a collision box (addPropSolids). Small things are only shot, thrown and broken. */
  solid?: boolean;
  /** A vehicle: burns out where it stands. Its collision boxes belong to the map (MapBox.prop). */
  wreck?: boolean;
}

/** Props placed one by one (MapDef.props) that can be hit; everything else in that list is fixed plant. */
export const PROP_BODIES: Record<string, PropBody> = {
  barrel: { mat: 'sheet', half: [0.3, 0.44, 0.3], cy: 0.44, mass: 30, hp: 90, explode: 'barrel', solid: true },
  gascyl: { mat: 'sheet', half: [0.11, 0.72, 0.11], cy: 0.72, mass: 40, hp: 70, explode: 'cylinder', solid: true },
  bottle: { mat: 'glass', half: [0.04, 0.14, 0.04], cy: 0.14, mass: 0.6 },
  cup: { mat: 'ceramic', half: [0.045, 0.045, 0.045], cy: 0.045, mass: 0.3 },
  chair: { mat: 'wood', half: [0.22, 0.45, 0.22], cy: 0.45, mass: 6 },
  monitor: { mat: 'device', half: [0.26, 0.24, 0.08], cy: 0.24, mass: 4 },
  smallcrate: { mat: 'wood', half: [0.32, 0.3, 0.32], cy: 0.3, mass: 14, solid: true },
  extinguisher: { mat: 'sheet', half: [0.08, 0.31, 0.08], cy: 0.31, mass: 6, hp: 40 },
  toolbox: { mat: 'sheet', half: [0.25, 0.14, 0.11], cy: 0.14, mass: 5 },
  lifebuoy: { mat: 'plastic', half: [0.36, 0.36, 0.08], cy: 0.36, mass: 3 },
  rope: { mat: 'fabric', half: [0.3, 0.12, 0.3], cy: 0.12, mass: 8 },
  // pictures on a wall, back at the wall: they come down with it
  ...Object.fromEntries([0, 1, 2, 3].map((k) => [`painting${k}`, { mat: 'wood', half: [0.6, 0.6, 0.06], cy: 0.6, mass: 9 } as PropBody])),
  // the models drive along x
  van: { mat: 'vehicle', half: [2.65, 1.17, 1.18], cy: 1.17, mass: 2200, wreck: true },
  car_sedan: { mat: 'vehicle', half: [2.5, 0.75, 0.97], cy: 0.75, mass: 1500, wreck: true },
  car_suv: { mat: 'vehicle', half: [2.45, 0.92, 1.05], cy: 0.92, mass: 1900, wreck: true },
};

/** Where a loose prop stands. */
function propBounds(p: PropPlacement, body: PropBody): Aabb {
  const s = p.scale ?? 1, c = Math.abs(Math.cos(p.rotY)), k = Math.abs(Math.sin(p.rotY)), [hx, hy, hz] = body.half;
  const ex = (hx * c + hz * k) * s, ez = (hx * k + hz * c) * s, y = p.pos.y + (body.cy - hy) * s;
  return { min: { x: p.pos.x - ex, y, z: p.pos.z - ez }, max: { x: p.pos.x + ex, y: y + 2 * hy * s, z: p.pos.z + ez } };
}

/**
 * Barrels, gas cylinders and crates stand in the way: collision boxes for every one of them, on
 * every map. Invisible, like those of the model library.
 */
export function addPropSolids(map: MapDef): void {
  const taken = new Set(map.boxes.map((b) => b.prop));
  map.props.forEach((p, prop) => {
    const body = PROP_BODIES[p.type];
    if (!body?.solid || taken.has(prop)) return;
    const { min, max } = propBounds(p, body);
    map.boxes.push({ min, max, mat: body.mat === 'wood' ? 'wood' : 'metal', flags: body.mat === 'wood' ? BoxFlag.PENETRABLE : 0, vis: 'invisible', role: 'deco', prop });
  });
}

const TREES: Record<string, { height: number; hp: number }> = { tree_pine: { height: 11, hp: 560 }, tree_broad: { height: 8.5, hp: 640 } };

// ------------------------------------------------------------------------------------- the plan

/** Cells of a slab within this of a main route's middle line stay. */
const ROUTE_WIDTH = 1.25;
/** Bigger than this (m³ of bounding box): plant, aircraft, cranes; nothing a soldier carries moves it. */
const HUGE_PIECE = 34;

const plans = new WeakMap<MapDef, BreakPlan>();
export function breakPlan(map: MapDef): BreakPlan {
  let p = plans.get(map);
  if (!p) plans.set(map, (p = new BreakPlan(map)));
  return p;
}

export class BreakPlan {
  /** Ids: map boxes first, then library pieces, props and volumes. */
  readonly pieceBase: number;
  readonly propBase: number;
  readonly lineBase: number;
  readonly count: number;
  /** Every box of the map, decoration without collision included. */
  readonly boxes: FlatIndex;
  /** Library pieces and loose props: what shots and blasts can meet besides map boxes. */
  readonly loose: FlatIndex;
  readonly pieces: LibraryPiece[] = [];
  private readonly cache = new Map<number, Thing | null>();
  private readonly bounds: (Aabb | null)[] = [];
  private readonly solidOf = new Map<number, number[]>();
  private route: { pts: Float32Array; grid: Map<number, number[]> } | null = null;

  constructor(readonly map: MapDef) {
    const boxes = map.boxes;
    this.pieceBase = boxes.length;
    if (map.library) eachPlacement(map.library, (p) => this.pieces.push(p));
    this.propBase = this.pieceBase + this.pieces.length;
    this.lineBase = this.propBase + map.props.length;
    this.count = this.lineBase + (map.volumes?.length ?? 0);
    for (let i = 0; i < boxes.length; i++) {
      const b = boxes[i]!;
      b.idx = i;
      const own = b.piece !== undefined ? this.pieceBase + b.piece : b.prop !== undefined ? this.propBase + b.prop : -1;
      if (own < 0) continue;
      const l = this.solidOf.get(own);
      if (l) l.push(i);
      else this.solidOf.set(own, [i]);
    }
    this.boxes = new FlatIndex(boxes.length, (i) => (boxes[i]!.far ? null : boxes[i]!));
    for (let n = 0; n < this.pieces.length; n++) this.bounds.push(this.pieceBounds(n, this.pieces[n]!));
    for (const p of map.props) {
      const body = PROP_BODIES[p.type];
      this.bounds.push(body ? propBounds(p, body) : null);
    }
    this.loose = new FlatIndex(this.bounds.length, (i) => this.bounds[i]!);
  }

  /** The thing a collision box belongs to (its own id, or the piece it is part of). */
  idOf(b: MapBox): number {
    if (b.piece !== undefined) return this.pieceBase + b.piece;
    if (b.prop !== undefined) return this.propBase + b.prop;
    return b.idx ?? -1;
  }

  /** Entry of the `loose` index as a thing id. */
  looseId(i: number): number {
    return this.pieceBase + i;
  }

  thing(id: number): Thing | null {
    let t = this.cache.get(id);
    if (t === undefined) {
      t = id < this.pieceBase ? this.boxThing(id) : id < this.propBase ? this.pieceThing(id) : id < this.lineBase ? this.propThing(id) : this.lineThing(id);
      this.cache.set(id, t);
    }
    return t;
  }

  // -------------------------------------------------------------------------------- map boxes
  private boxThing(i: number): Thing | null {
    const b = this.map.boxes[i]!;
    if (b.noCollide || b.far || b.fixed || b.role === 'stairs' || b.flags & (BoxFlag.INVISIBLE | BoxFlag.DISABLED)) return null;
    if (b.piece !== undefined || b.prop !== undefined) return null; // see pieceThing / propThing
    const dx = b.max.x - b.min.x, dy = b.max.y - b.min.y, dz = b.max.z - b.min.z;
    const flat = Math.min(dx, dz), long = Math.max(dx, dz);
    if (b.vis === 'invisible') {
      if (b.role !== 'rail') return null; // containers and machines
      return this.panel(i, b, 'rail', 'railing', dx < dz ? 0 : 2, 0.1);
    }
    // the shell of the map: a hall's or ship's side in one piece
    if (long > 60) return null;
    const thick = Math.min(dx, dy, dz);
    const mat = materialOf(b, thick);
    if (!mat) return null;
    if (b.hp) return this.whole(i, b, 'object', mat, [i], b.hp);
    if (mat === 'glass') return thick > 0.7 ? null : this.panel(i, b, thick < 0.2 ? 'pane' : 'wall', mat, dx < dz ? 0 : 2, thick); // thicker: a closed tower
    // lying flat: a covering, a floor or a roof
    if (dy <= 0.55 && flat > 0.9) {
      if (dy <= 0.07) return this.panel(i, b, 'cover', mat, 1, dy);
      if (!this.roomBelow(b)) return null; // the lowest floor
      return this.panel(i, b, 'slab', mat, 1, dy);
    }
    // upright and thin: a wall
    if (flat <= 0.66 && long > 0.85 && dy >= 0.45) return this.panel(i, b, 'wall', mat, dx < dz ? 0 : 2, flat);
    // a column, or a beam
    if ((flat <= 0.8 && long <= 1.05 && dy >= 1.5) || (dy <= 0.6 && flat <= 0.6 && long > 0.9)) return this.whole(i, b, 'post', mat, [i], cellStrength(MATERIALS[mat], thick) * 2.2);
    if (Math.max(dy, long) <= 2.8 && dx * dy * dz <= 9) return this.whole(i, b, 'object', mat, [i]);
    return null;
  }

  private panel(i: number, b: Aabb, kind: ThingKind, mat: MaterialId, thin: 0 | 1 | 2, thick: number): Thing {
    const p = MATERIALS[mat], [u, v] = PLANE[thin];
    const U = b.max[u] - b.min[u], V = b.max[v] - b.min[v];
    const cell = kind === 'pane' ? 1.9 : p.cell;
    const nu = Math.max(1, Math.round(U / cell)), nv = kind === 'rail' ? 1 : Math.max(1, Math.round(V / cell));
    const t: Thing = { id: i, kind, mat, p, min: b.min, max: b.max, thin, nu, nv, hp: cellStrength(p, thick), mass: U * V * thick * p.density, boxes: [i] };
    if (kind === 'slab') this.keepRoutes(t);
    else if (kind === 'wall') this.keepLadders(t);
    return t;
  }

  /** The strip of wall a ladder hangs on stays: ladders are part of the routes. */
  private keepLadders(t: Thing): void {
    for (const v of this.map.volumes ?? []) {
      if (v.kind !== 'ladder' || v.max.x < t.min.x - 0.6 || v.min.x > t.max.x + 0.6 || v.max.z < t.min.z - 0.6 || v.min.z > t.max.z + 0.6) continue;
      const r = cellRange(t, v, 0.45);
      if (!r) continue;
      const keep = (t.keep ??= new Uint8Array(t.nu * t.nv));
      for (let c = r[1]; c <= r[3]; c++) for (let u = r[0]; u <= r[2]; u++) keep[c * t.nu + u] = 1;
    }
  }

  private whole(id: number, b: Aabb, kind: ThingKind, mat: MaterialId, boxes: number[], hp?: number): Thing {
    const p = MATERIALS[mat], dx = b.max.x - b.min.x, dy = b.max.y - b.min.y, dz = b.max.z - b.min.z, V = dx * dy * dz;
    const thin = dy <= dx && dy <= dz ? 1 : dx < dz ? 0 : 2;
    // furniture and crates are mostly air
    return { id, kind, mat, p, min: b.min, max: b.max, thin, nu: 1, nv: 1, hp: hp ?? objectStrength(p, V), mass: Math.max(0.2, V * p.density * (kind === 'post' ? 1 : 0.22)), boxes };
  }

  /** Whether people can be under a floor: only then can it be broken through. */
  private roomBelow(b: MapBox): boolean {
    const t = this.map.terrain ?? this.map.ground, y = b.min.y;
    let free = 0, n = 0;
    const out: number[] = [];
    for (const kx of [0.2, 0.5, 0.8])
      for (const kz of [0.2, 0.5, 0.8]) {
        n++;
        const x = b.min.x + (b.max.x - b.min.x) * kx, z = b.min.z + (b.max.z - b.min.z) * kz;
        if (t && t.heightAt(x, z) > y - 1.6) continue;
        let blocked = false, floor = !!t;
        for (const j of this.boxes.query(x - 0.05, y - 16, z - 0.05, x + 0.05, y - 0.03, z + 0.05, out)) {
          const o = this.map.boxes[j]!;
          if (o === b || o.noCollide || o.flags & BoxFlag.INVISIBLE) continue;
          if (o.max.y > y - 1.6 && o.piece === undefined) blocked = true;
          else floor = true;
        }
        if (!blocked && floor) free++;
      }
    return free >= n * 0.4;
  }

  /** Marks the cells of a floor that carry a main route, a stair landing or the foot of a ladder. */
  private keepRoutes(t: Thing): void {
    const r = (this.route ??= this.routePoints());
    const top = t.max.y, cx = (t.max.x - t.min.x) / t.nu, cz = (t.max.z - t.min.z) / t.nv;
    let keep: Uint8Array | null = null;
    const R = ROUTE_WIDTH + Math.max(cx, cz) * 0.5;
    for (let gx = Math.floor((t.min.x - R) / 8); gx <= Math.floor((t.max.x + R) / 8); gx++)
      for (let gz = Math.floor((t.min.z - R) / 8); gz <= Math.floor((t.max.z + R) / 8); gz++)
        for (const k of r.grid.get(gx * 100003 + gz) ?? []) {
          const x = r.pts[k * 3]!, y = r.pts[k * 3 + 1]!, z = r.pts[k * 3 + 2]!;
          if (Math.abs(y - top) > 0.75) continue;
          const u0 = Math.max(0, Math.floor((x - R - t.min.x) / cx)), u1 = Math.min(t.nu - 1, Math.floor((x + R - t.min.x) / cx));
          const v0 = Math.max(0, Math.floor((z - R - t.min.z) / cz)), v1 = Math.min(t.nv - 1, Math.floor((z + R - t.min.z) / cz));
          for (let v = v0; v <= v1; v++)
            for (let u = u0; u <= u1; u++) {
              const ex = Math.max(t.min.x + u * cx - x, 0, x - t.min.x - (u + 1) * cx), ez = Math.max(t.min.z + v * cz - z, 0, z - t.min.z - (v + 1) * cz);
              if (ex * ex + ez * ez < ROUTE_WIDTH * ROUTE_WIDTH) (keep ??= new Uint8Array(t.nu * t.nv))[v * t.nu + u] = 1;
            }
        }
    if (keep) t.keep = keep;
  }

  private routePoints(): { pts: Float32Array; grid: Map<number, number[]> } {
    const p: number[] = [];
    const small = !this.map.terrain;
    for (const r of this.map.routes ?? []) {
      if (r.tier === 'tertiary' || (!small && r.tier !== 'primary')) continue;
      for (let i = 1; i < r.pts.length; i++) {
        const a = r.pts[i - 1]!, b = r.pts[i]!, n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 0.8));
        for (let k = 0; k <= n; k++) p.push(a.x + ((b.x - a.x) * k) / n, a.y + ((b.y - a.y) * k) / n, a.z + ((b.z - a.z) * k) / n);
      }
    }
    for (const st of this.map.stairs ?? []) {
      const e = stairEnds(st);
      for (const q of [e.bottom, e.top]) p.push(q.x, q.y, q.z);
    }
    for (const v of this.map.volumes ?? []) {
      if (v.kind !== 'ladder' || !v.normal) continue;
      const x = (v.min.x + v.max.x) / 2, z = (v.min.z + v.max.z) / 2;
      p.push(x + v.normal.x * 0.5, v.min.y, z + v.normal.z * 0.5, x - v.normal.x * 1.1, v.max.y - 0.05, z - v.normal.z * 1.1);
    }
    const pts = Float32Array.from(p), grid = new Map<number, number[]>();
    for (let i = 0; i < pts.length / 3; i++) {
      const k = Math.floor(pts[i * 3]! / 8) * 100003 + Math.floor(pts[i * 3 + 2]! / 8);
      const l = grid.get(k);
      if (l) l.push(i);
      else grid.set(k, [i]);
    }
    return { pts, grid };
  }

  /** Whether a main route or a stair landing runs past a place (rubble stays low there). */
  onRoute(x: number, y: number, z: number, r = ROUTE_WIDTH): boolean {
    const g = (this.route ??= this.routePoints());
    for (let gx = Math.floor((x - r) / 8); gx <= Math.floor((x + r) / 8); gx++)
      for (let gz = Math.floor((z - r) / 8); gz <= Math.floor((z + r) / 8); gz++)
        for (const k of g.grid.get(gx * 100003 + gz) ?? []) if (Math.abs(g.pts[k * 3 + 1]! - y) < 1 && Math.hypot(g.pts[k * 3]! - x, g.pts[k * 3 + 2]! - z) < r) return true;
    return false;
  }

  // --------------------------------------------------------------------------- library pieces
  private pieceBounds(n: number, p: LibraryPiece): Aabb | null {
    const lib = this.map.library!;
    if (!lib.breaks?.[p.model]) return null;
    return poseBounds(this.dims(n), p);
  }

  /** Width, height and depth of a piece's model in metres. */
  dims(n: number): [number, number, number] {
    const p = this.pieces[n]!, d = this.map.library!.dims?.[p.model];
    const v = d?.[p.variant] ?? d?.[0];
    if (v) return [v[0]! / 100, v[1]! / 100, v[2]! / 100];
    const s = this.map.library!.size[p.model]! / 100;
    return [s, s, s];
  }

  private pieceThing(id: number): Thing | null {
    const n = id - this.pieceBase, p = this.pieces[n]!, lib = this.map.library!;
    const code = lib.breaks?.[p.model], b = this.bounds[n];
    if (!code || !b) return null;
    const [mat, boom] = code.split('!') as [MaterialId, BlastId | undefined];
    if (!MATERIALS[mat]) return null;
    const [w, h, d] = this.dims(n);
    if (w * h * d > HUGE_PIECE && mat !== 'vehicle') return null;
    const t = this.whole(id, b, 'object', mat, this.solidOf.get(id) ?? []);
    const V = w * h * d;
    t.hp = objectStrength(t.p, V);
    t.mass = Math.max(0.2, V * t.p.density * 0.22);
    t.piece = n;
    if (boom && BLASTS[boom]) t.explode = boom;
    if (mat === 'vehicle') this.vehicle(t, V);
    return t;
  }

  /** Goes up in flames and stays where it is. `V`: volume. */
  private vehicle(t: Thing, V: number): void {
    t.hp = t.p.strength * Math.min(2.2, Math.max(0.6, V / 9));
    t.wreck = true;
    t.explode = 'vehicle';
  }

  /** Collision boxes of a piece in a pose (see addLibrarySolids). */
  poseBoxes(n: number, pose: Pose): Aabb[] {
    const p = this.pieces[n]!, lib = this.map.library!;
    const boxes = p.solid ? lib.solids[p.model]?.[p.variant] : undefined;
    const [w, h, d] = this.dims(n);
    return poseBoxes(boxes ?? [[-w * 50, 0, -d * 50, w * 50, h * 100, d * 50]], [w, h, d], pose);
  }

  /** Size of a thing before it was turned or toppled. */
  sizeOf(t: Thing): [number, number, number] {
    if (t.piece !== undefined) return this.dims(t.piece);
    if (t.prop !== undefined) {
      const b = PROP_BODIES[this.map.props[t.prop]!.type], s = this.map.props[t.prop]!.scale ?? 1;
      if (b) return [b.half[0] * 2 * s, b.half[1] * 2 * s, b.half[2] * 2 * s];
    }
    return [t.max.x - t.min.x, t.max.y - t.min.y, t.max.z - t.min.z];
  }

  /** Where a thing stands as the map was built. */
  poseOf(t: Thing): Pose {
    if (t.piece !== undefined) {
      const p = this.pieces[t.piece]!;
      return { x: p.x, y: p.y, z: p.z, rot: p.rot, lay: p.lay };
    }
    const rot = t.prop !== undefined ? (this.map.props[t.prop]!.rotY * 180) / Math.PI : 0;
    return { x: (t.min.x + t.max.x) / 2, y: t.min.y, z: (t.min.z + t.max.z) / 2, rot, lay: 0 };
  }

  /** Collision boxes of any thrown thing in a pose. */
  boxesAt(t: Thing, pose: Pose): Aabb[] {
    if (t.piece !== undefined) return this.poseBoxes(t.piece, pose);
    if (t.kind === 'tree') return this.logBoxes(t, pose);
    const [w, h, d] = this.sizeOf(t);
    return poseBoxes([[-w * 50, 0, -d * 50, w * 50, h * 100, d * 50]], [w, h, d], pose);
  }

  /** A felled trunk: short boxes along the direction it fell in, low enough to step over, following the ground. */
  private logBoxes(t: Thing, pose: Pose): Aabb[] {
    const out: Aabb[] = [], a = (pose.rot * Math.PI) / 180, dx = Math.sin(a), dz = Math.cos(a);
    const r = Math.min(0.24, (t.max.x - t.min.x) / 2), len = (t.max.y - t.min.y) * 0.72, terrain = this.map.terrain ?? this.map.ground;
    for (let s = 1.1; s < len; s += 0.8) {
      const x = pose.x + dx * s, z = pose.z + dz * s, y = terrain ? terrain.heightAt(x, z) : pose.y, k = r * (1 - (0.45 * s) / len);
      out.push({ min: { x: x - 0.4 * Math.abs(dx) - k * Math.abs(dz), y: y - 0.1, z: z - 0.4 * Math.abs(dz) - k * Math.abs(dx) }, max: { x: x + 0.4 * Math.abs(dx) + k * Math.abs(dz), y: y + 2 * k, z: z + 0.4 * Math.abs(dz) + k * Math.abs(dx) } });
    }
    return out;
  }

  // --------------------------------------------------------------------------------- contacts
  private readonly links = new Map<number, Contact[]>();

  /** What holds a thing up, as built. Empty: it floats by design and never falls. */
  contacts(t: Thing): Contact[] {
    let l = this.links.get(t.id);
    if (l) return l;
    l = [];
    this.links.set(t.id, l);
    const T = TOUCH, flat = t.thin === 1 && t.kind !== 'object' && t.kind !== 'post';
    const terrain = this.map.terrain ?? this.map.ground;
    if (terrain && t.kind !== 'line') {
      // the ground, cell by cell along the foot
      const [u] = PLANE[t.thin], du = (t.max[u] - t.min[u]) / t.nu;
      if (!flat)
        for (let c = 0; c < t.nu; c++) {
          const at = { x: (t.min.x + t.max.x) / 2, y: 0, z: (t.min.z + t.max.z) / 2 };
          if (t.nu > 1) at[u] = t.min[u] + (c + 0.5) * du;
          if (terrain.heightAt(at.x, at.z) > t.min.y - 0.3) l.push({ j: -1, where: 'below', box: { min: { x: at.x, y: t.min.y - 1, z: at.z }, max: { x: at.x, y: t.min.y, z: at.z } }, cells: [c, 0, c, 0], bearing: 9 });
        }
    }
    const own = new Set(t.boxes);
    for (const i of this.boxes.query(t.min.x - T, t.min.y - T, t.min.z - T, t.max.x + T, t.max.y + T, t.max.z + T)) {
      const o = this.map.boxes[i]!;
      if (own.has(i) || o.noCollide || o.flags & (BoxFlag.INVISIBLE | BoxFlag.DISABLED)) continue;
      const id = this.idOf(o), other = this.thing(id), k = other?.kind;
      if (k === 'cover' || k === 'rail' || (k === 'pane' && t.kind !== 'pane')) continue;
      const cells = cellRange(t, o, T);
      if (!cells) continue;
      const bearing = other ? other.p.bearing : 9;
      const loose = k === 'object' || k === 'tree';
      let where: Contact['where'];
      if (flat) {
        // slabs lie on what reaches below them; slabs beside them pass their hold on
        if (o.min.y >= t.max.y - T) continue;
        if (loose || k === 'pane') continue;
        const level = other ? other.kind === 'slab' : o.max.y - o.min.y <= 0.6 && Math.min(o.max.x - o.min.x, o.max.z - o.min.z) > 0.9;
        where = level && o.max.y > t.min.y + T ? 'edge' : o.max.y <= t.min.y + T ? 'below' : 'side';
      } else {
        if (o.max.y <= t.min.y + T) where = 'below';
        else if (o.min.y >= t.max.y - T) {
          // from above: only light things hang
          if (t.kind !== 'object' && t.kind !== 'pane') continue;
          where = 'side';
        } else where = 'side';
        if (loose && t.kind !== 'object') continue;
      }
      l.push({ j: other ? id : -1, where, box: o, cells, bearing });
    }
    return l;
  }

  // ------------------------------------------------------------------------- props and cables
  private propThing(id: number): Thing | null {
    const n = id - this.propBase, p = this.map.props[n]!;
    const tree = TREES[p.type];
    if (tree) {
      const boxes = this.solidOf.get(id), s = p.scale ?? 1;
      if (!boxes) return null;
      const b = this.map.boxes[boxes[0]!]!;
      return { ...this.whole(id, { min: b.min, max: { x: b.max.x, y: b.min.y + tree.height * s, z: b.max.z } }, 'tree', 'timber', boxes, tree.hp * s), mass: 900 * s * s, prop: n };
    }
    const body = PROP_BODIES[p.type], b = this.bounds[this.pieces.length + n];
    if (!body || !b) return null;
    const t = this.whole(id, b, 'object', body.mat, this.solidOf.get(id) ?? [], body.hp);
    t.mass = body.mass;
    t.prop = n;
    if (body.explode) t.explode = body.explode;
    if (body.wreck) this.vehicle(t, 8 * body.half[0] * body.half[1] * body.half[2]);
    return t;
  }

  private lineThing(id: number): Thing | null {
    const n = id - this.lineBase, v = this.map.volumes[n]!;
    if (v.kind !== 'zipline' || !v.a || !v.b) return null;
    const lo = (k: 'x' | 'y' | 'z') => Math.min(v.a![k], v.b![k]), hi = (k: 'x' | 'y' | 'z') => Math.max(v.a![k], v.b![k]);
    return { ...this.whole(id, { min: { x: lo('x'), y: lo('y'), z: lo('z') }, max: { x: hi('x'), y: hi('y'), z: hi('z') } }, 'line', 'rope', [], MATERIALS.rope.strength), line: n, mass: 20 };
  }

  /** Every cable of the map. */
  lines(): Thing[] {
    const out: Thing[] = [];
    for (let i = this.lineBase; i < this.count; i++) {
      const t = this.thing(i);
      if (t) out.push(t);
    }
    return out;
  }
}

// ------------------------------------------------------------------------------- cells and poses

/** The cell a point lies in (points a little outside count for the nearest one). */
export function cellAt(t: Thing, p: Vec3): number {
  if (t.nu === 1 && t.nv === 1) return 0;
  const [u, v] = PLANE[t.thin];
  const cu = Math.floor(((p[u] - t.min[u]) / (t.max[u] - t.min[u])) * t.nu), cv = Math.floor(((p[v] - t.min[v]) / (t.max[v] - t.min[v])) * t.nv);
  return Math.max(0, Math.min(t.nv - 1, cv)) * t.nu + Math.max(0, Math.min(t.nu - 1, cu));
}

/** Box of a run of cells: columns u0..u1 and rows v0..v1, both ends included. */
export function cellBox(t: Thing, u0: number, v0: number, u1 = u0, v1 = v0): Aabb {
  const [u, v] = PLANE[t.thin], min = { ...t.min }, max = { ...t.max };
  const du = (t.max[u] - t.min[u]) / t.nu, dv = (t.max[v] - t.min[v]) / t.nv;
  min[u] = t.min[u] + u0 * du;
  min[v] = t.min[v] + v0 * dv;
  if (u1 < t.nu - 1) max[u] = t.min[u] + (u1 + 1) * du;
  if (v1 < t.nv - 1) max[v] = t.min[v] + (v1 + 1) * dv;
  return { min, max };
}

/** Range of cells a box overlaps: [u0, v0, u1, v1], or null. */
export function cellRange(t: Thing, b: Aabb, grow = 0): [number, number, number, number] | null {
  for (const k of AX) if (b.max[k] + grow < t.min[k] || b.min[k] - grow > t.max[k]) return null;
  const [u, v] = PLANE[t.thin], du = (t.max[u] - t.min[u]) / t.nu, dv = (t.max[v] - t.min[v]) / t.nv, e = 1e-4;
  const u0 = Math.max(0, Math.floor((b.min[u] - grow - t.min[u] + e) / du)), u1 = Math.min(t.nu - 1, Math.floor((b.max[u] + grow - t.min[u] - e) / du));
  const v0 = Math.max(0, Math.floor((b.min[v] - grow - t.min[v] + e) / dv)), v1 = Math.min(t.nv - 1, Math.floor((b.max[v] + grow - t.min[v] - e) / dv));
  return u1 < u0 || v1 < v0 ? null : [u0, v0, u1, v1];
}

/** Rectangles covering the unbroken cells: as [u0, v0, u1, v1]. The same on every machine. */
export function mergeCells(t: Thing, broken: Uint8Array): [number, number, number, number][] {
  const done = broken.slice(), out: [number, number, number, number][] = [];
  for (let v = 0; v < t.nv; v++)
    for (let u = 0; u < t.nu; u++) {
      if (done[v * t.nu + u]) continue;
      let u1 = u;
      while (u1 + 1 < t.nu && !done[v * t.nu + u1 + 1]) u1++;
      let v1 = v;
      grow: while (v1 + 1 < t.nv) {
        for (let k = u; k <= u1; k++) if (done[(v1 + 1) * t.nu + k]) break grow;
        v1++;
      }
      for (let y = v; y <= v1; y++) done.fill(1, y * t.nu + u, y * t.nu + u1 + 1);
      out.push([u, v, u1, v1]);
    }
  return out;
}

/** Model boxes (centimetres, foot at the origin) in the world: laid on their side, turned, moved. */
export function poseBoxes(boxes: readonly (readonly number[])[], [w, h, d]: readonly [number, number, number], p: Pose): Aabb[] {
  const c = Math.cos((p.rot * Math.PI) / 180), s = Math.sin((p.rot * Math.PI) / 180), square = p.rot % 90 === 0;
  const out: Aabb[] = [];
  for (const b of boxes) {
    let x0 = b[0]! / 100, y0 = b[1]! / 100, z0 = b[2]! / 100, x1 = b[3]! / 100, y1 = b[4]! / 100, z1 = b[5]! / 100;
    if (p.lay === 1) [x0, x1, y0, y1] = [h / 2 - y1, h / 2 - y0, x0 + w / 2, x1 + w / 2];
    else if (p.lay === 2) [z0, z1, y0, y1] = [h / 2 - y1, h / 2 - y0, z0 + d / 2, z1 + d / 2];
    else if (p.lay === 3) [x0, x1, y0, y1] = [y0 - h / 2, y1 - h / 2, w / 2 - x1, w / 2 - x0];
    else if (p.lay === 4) [z0, z1, y0, y1] = [y0 - h / 2, y1 - h / 2, d / 2 - z1, d / 2 - z0];
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, hx = (x1 - x0) / 2, hz = (z1 - z0) / 2;
    const x = p.x + cx * c + cz * s, z = p.z - cx * s + cz * c, k = square ? 1 : 0.86;
    const ex = (hx * Math.abs(c) + hz * Math.abs(s)) * k, ez = (hx * Math.abs(s) + hz * Math.abs(c)) * k;
    if (ex < 0.015 || ez < 0.015) continue;
    out.push({ min: { x: x - ex, y: p.y + y0, z: z - ez }, max: { x: x + ex, y: p.y + y1, z: z + ez } });
  }
  return out;
}

export function poseBounds(dims: readonly [number, number, number], p: Pose): Aabb {
  let [w, h, d] = dims;
  if (p.lay === 1 || p.lay === 3) [w, h] = [h, w];
  else if (p.lay) [h, d] = [d, h];
  const c = Math.abs(Math.cos((p.rot * Math.PI) / 180)), s = Math.abs(Math.sin((p.rot * Math.PI) / 180));
  const ex = (w * c + d * s) / 2, ez = (w * s + d * c) / 2;
  return { min: { x: p.x - ex, y: p.y, z: p.z - ez }, max: { x: p.x + ex, y: p.y + h, z: p.z + ez } };
}

export function boundsOf(list: readonly Aabb[]): Aabb {
  const min = { x: Infinity, y: Infinity, z: Infinity }, max = { x: -Infinity, y: -Infinity, z: -Infinity };
  for (const b of list)
    for (const k of AX) {
      min[k] = Math.min(min[k], b.min[k]);
      max[k] = Math.max(max[k], b.max[k]);
    }
  return { min, max };
}

/** Sorted cell numbers as runs [first, count, first, count …]: what goes over the network. */
export function packCells(cells: readonly number[]): number[] {
  const s = [...cells].sort((a, b) => a - b), out: number[] = [];
  for (const c of s) {
    const n = out.length;
    if (n && out[n - 2]! + out[n - 1]! === c) out[n - 1]!++;
    else if (!n || out[n - 2]! + out[n - 1]! < c) out.push(c, 1);
  }
  return out;
}
export function unpackCells(runs: readonly number[]): number[] {
  const out: number[] = [];
  for (let i = 0; i + 1 < runs.length; i += 2) for (let k = 0; k < runs[i + 1]!; k++) out.push(runs[i]! + k);
  return out;
}

export type { Box };
