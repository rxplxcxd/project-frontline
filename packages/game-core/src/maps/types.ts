import type { MachineDef } from '../machines.js';
import type { Vec3 } from '../math.js';
import { BoxFlag, CollisionWorld, makeBox, type Box, type SurfaceMaterial, type Volume } from '../world.js';
import type { CollisionProfile } from '../collisionProfiles.js';
import type { MapVariantId } from '../operations.js';
import type { Heightfield } from '../terrain.js';
import type { RoomDef } from './interiors.js';
import type { LibraryData } from './library.js';
import type { MaterialId } from '../destruction/materials.js';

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
  // land maps (Dead Freight)
  | 'gravel'
  | 'ballast'
  | 'sleeper'
  | 'asphalt'
  | 'brick'
  | 'corrugated'
  | 'wagon'
  | 'wagon_alt'
  | 'chainlink'
  // interiors (Meridian Island); plaster, lino and carpet take their colour from the box's tint
  | 'plaster'
  | 'floor_wood'
  | 'floor_parquet'
  | 'floor_tile'
  | 'floor_checker'
  | 'floor_white'
  | 'floor_lino'
  | 'floor_carpet'
  | 'invisible'
  // fine rooms (High Stakes)
  | 'marble'
  | 'marble_floor'
  | 'marble_dark'
  | 'casino_carpet'
  | 'damask'
  | 'wood_panel'
  | 'pine_board'
  | 'veneer'
  | 'velvet'
  | 'coffer'
  | 'brass'
  | 'steel_fine'
  // a resort on stilts (Sunfall)
  | 'plank'
  | 'planking'
  | 'pile'
  | 'bamboo'
  | 'coral'
  | 'terrazzo'
  | 'rock'
  // a polar station (Cold Storage)
  | 'panel'
  | 'panel_frost'
  // walls and floors of its three heating loops: a band in the loop's colour, rime and ice while it is cold
  | 'panel_a'
  | 'panel_b'
  | 'panel_c'
  | 'vinyl_a'
  | 'vinyl_b'
  | 'slab_c'
  | 'cladding'
  | 'roofing'
  | 'vinyl'
  | 'floor_steel'
  // a metro station (Last Train): small glazed tiles, in the colour of the box
  | 'glazed'
  | 'sand_steps'
  // a tower that is being built (Skyhook)
  | 'formwork'
  | 'crust'
  | 'ice';

/** Faces of a box, named by their outward direction. */
export type Face = '+x' | '-x' | '+y' | '-y' | '+z' | '-z';

export interface MapBox extends Box {
  vis: VisualMat;
  /** Visual-only geometry (no collision). */
  noCollide?: boolean;
  /** Distant scenery: no collision, no shadows, ignored by the minimap. */
  far?: boolean;
  /** Optional UV scale for textures. */
  uv?: number;
  /** Where in the stains and tones of its material it lies; boxes with the same number run on into each other. */
  seed?: number;
  /** Single faces in another material: the plastered inside of a brick wall, the ceiling under a slab. */
  faces?: Partial<Record<Face, VisualMat>>;
  /** Interior finish (partition, floor covering, door frame): only seen from close by, drawn that way. */
  finish?: boolean;
  /** Paint colour (#rrggbb) of the plaster, lino and carpet on this box. */
  tint?: string;
  /** Collision profile (default: 'static', or 'walkable' for slabs and stair treads). */
  profile?: CollisionProfile;
  /** Hit points for destructible boxes. */
  hp?: number;
  /**
   * Destruction (destruction/structure.ts) works out by itself what a box is made of and whether it
   * can break. These two overrule it: a material for a look that says something else, and a part
   * that must never break.
   */
  breaks?: MaterialId;
  fixed?: boolean;
  /** Part of a library piece or of a prop (index into the placements or MapDef.props). */
  piece?: number;
  prop?: number;
  /** A pane that frosts over while this loop of the station is cold (thermal.ts). */
  frost?: 0 | 1 | 2;
  /** Own index in MapDef.boxes, filled in by the destruction plan. */
  idx?: number;
  /**
   * What the object is for, read by the flow audit (documentation/MAP_FLOW_AUDIT.md). Cover is
   * placed on purpose; stairs and rails are added by their builders. Any other small obstacle
   * inside a primary route is reported as clutter.
   */
  role?: BoxRole;
}

export type BoxRole = 'cover' | 'stairs' | 'rail' | 'deco' | 'wall';

/** Route tiers of the flow audit: main lanes, flanks and connectors, optional shortcuts and secrets. */
export type RouteTier = 'primary' | 'secondary' | 'tertiary';

/**
 * A designed movement route: the level designer's intent, checked by the flow audit. Walkers
 * with the real movement code run it point to point; widths, snags and clutter are measured
 * along the path they actually took.
 */
export interface RouteDef {
  id: string;
  name: string;
  tier: RouteTier;
  pts: Vec3[];
  /** One line on the route's tactical purpose. */
  purpose: string;
}

/** A flight of stairs as authored (the audit walks every flight up and down). */
export interface StairDef {
  x: number;
  z: number;
  y0: number;
  y1: number;
  dir: '+x' | '-x' | '+z' | '-z';
  width: number;
  run: number;
  /**
   * Where a player steps on at the low end when that is not straight in line with the flight
   * (a flight that starts against a wall is entered from the side). Used by the flow audit.
   */
  entry?: { x: number; z: number };
  /** What the treads look like. */
  vis?: VisualMat;
}

export type ContainerColor = 'red' | 'blue' | 'teal' | 'grey' | 'orange' | 'yellow' | 'green' | 'white';

/**
 * Container archetypes: `closed` (solid block), `tunnel` (both ends open, walk-through),
 * `room` (doors open at the -x end, or +x when flipped; blind wall at the other end: an
 * interior you can hide in).
 */
export type ContainerKind = 'closed' | 'tunnel' | 'room';

export interface ContainerPlacement {
  x: number;
  y: number;
  z: number;
  /** length along x (6.06 or 12.19) */
  length: number;
  color: ContainerColor;
  kind: ContainerKind;
  /** open-ended tunnel container (kind === 'tunnel'; kept for older code paths) */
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

/** What a lamp on its battery gives: its colour, and its share of the lamp's strength. */
export const EMERGENCY = { color: '#ff3a24', share: 0.4 } as const;
/** The same of a lamp in a lockdown. */
export const ALARM = { color: '#ff2a18', share: 0.8 } as const;

export interface LightDef {
  kind: 'point' | 'spot';
  pos: Vec3;
  color: string;
  intensity: number;
  range: number;
  dir?: Vec3;
  angle?: number;
  flicker?: boolean;
  /** Goes on burning from a battery when the current is gone, weak and red (`EMERGENCY`). */
  battery?: boolean;
  /** Burns on when the place has closed for the day (`MapVariant.closed`); the others are out then. */
  work?: boolean;
  /** Turns red while the house is locked down (house.ts). */
  alarm?: boolean;
  /** visible fixture mesh ('opal' and 'sconce', a lamp on a wall turned to `dir`, come with the casino) */
  fixture?: 'flood' | 'bulkhead' | 'hanging' | 'tube' | 'nav' | 'opal' | 'sconce' | 'none';
  /** Tubes: turned to run along z instead of x. */
  along?: 'x' | 'z';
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
  /** Temperature of the air in it (°C), for rooms that are heated or cold on purpose; otherwise it follows from the weather. */
  air?: number;
  /** Heated by one of the station's loops, or the store itself: its air changes while one plays (thermal.ts). */
  loop?: 0 | 1 | 2 | 'store';
}

export interface CapturePoint {
  id: string;
  name: string;
  pos: Vec3;
  radius: number;
}

/** Where the flag of a side stands in Capture the Flag, and which way it looks. */
export interface FlagStand {
  team: 0 | 1;
  name: string;
  pos: Vec3;
}

/** A place the attackers of Search and Destroy want to blow up. */
export interface SiegeSite {
  id: string;
  name: string;
  pos: Vec3;
  /** The charge can be set within this radius (m). */
  radius: number;
}

/** What a map needs for attack and defence: whose places the attackers start from, and their two goals. */
export interface SiegeDef {
  attackFrom: 0 | 1;
  sites: SiegeSite[];
}

export interface MapVariant {
  id: MapVariantId;
  name: string;
  sky: { top: string; horizon: string; sun: string };
  fog: { color: string; density: number };
  ambient: number;
  moon: { dir: Vec3; color: string; intensity: number };
  rain: number;
  /** Snow in the air, 0..1; it only shows. */
  snow?: number;
  lightning: boolean;
  wind: number;
  waves: number;
  exposure: number;
  /** Cloud cover 0..1 (defaults from the variant id). */
  clouds?: number;
  /** Temperature of the air outside (°C). */
  air: number;
  /** A night: how much of what is to be seen by day is lost away from the lamps, 0..1. */
  dark?: number;
  /** The place has closed: only its work lamps burn. */
  closed?: boolean;
}

/** Points just off both ends of a flight, at floor height. */
export function stairEnds(st: StairDef, off = 0.9): { bottom: Vec3; top: Vec3 } {
  const ax = st.dir === '+x' ? 1 : st.dir === '-x' ? -1 : 0, az = st.dir === '+z' ? 1 : st.dir === '-z' ? -1 : 0;
  const start = { x: st.x - ax * off, y: st.y0, z: st.z - az * off };
  const end = { x: st.x + ax * (st.run + off), y: st.y1, z: st.z + az * (st.run + off) };
  const r = st.y1 > st.y0 ? { bottom: start, top: end } : { bottom: end, top: start };
  if (st.entry) r.bottom = { x: st.entry.x, y: Math.min(st.y0, st.y1), z: st.entry.z };
  return r;
}

/** A named place on a large map (Battle Royale drop targets, map labels, bot goals). */
export interface Poi {
  id: string;
  name: string;
  x: number;
  z: number;
  /** Rough radius of the place in metres. */
  r: number;
  kind: 'port' | 'town' | 'city' | 'airfield' | 'village' | 'industrial' | 'military' | 'landmark' | 'farm' | 'forest' | 'quarry' | 'volcano' | 'resort' | 'junction';
  /** Loot quality 1 (low) to 3 (high). */
  tier: 1 | 2 | 3;
  /** Small place (village, junction): smaller label on the map. */
  minor?: boolean;
  /** Extraction point or objective (map marker). */
  objective?: boolean;
}

/** A road, railway or river as a polyline (map screen, minimap, bots, vehicles). */
export interface MapLine {
  kind: 'highway' | 'road' | 'street' | 'dirt' | 'rail' | 'river';
  pts: [number, number][];
  /** Full width in metres (rivers: width at each point). */
  width: number | number[];
  /**
   * Roads and rail: the surface height every `step` metres of arc length from the first point.
   * The ground is blended to this, so where it differs (bridge decks, overpasses) a box carries it.
   */
  prof?: number[];
  step?: number;
}

/** A spot the renderer and audio dress up: waterfalls, lava, smoke plumes, beacons. */
export interface MapFeature {
  kind: 'waterfall' | 'lava' | 'smoke' | 'beacon' | 'spray';
  pos: Vec3;
  /** Size in metres (radius, or width of a waterfall). */
  size: number;
  /** Waterfall: drop height. */
  height?: number;
}

/** Where loot can appear (Battle Royale / Extraction). */
export interface LootSpot {
  pos: Vec3;
  tier: 1 | 2 | 3;
  /** Index into MapDef.pois, -1 in the open. */
  poi: number;
}

export interface MapDef {
  id: string;
  name: string;
  subtitle: string;
  lore: string;
  /** 'sea' renders the ocean around the map, 'land' a ground plane and a distant skyline,
   *  'island' the terrain heightfield with the sea around it. */
  env?: 'sea' | 'land' | 'island';
  /** What one hears there, where the surroundings alone do not say it: a lagoon, a street of a town. */
  around?: 'shore' | 'town' | 'snow' | 'desert' | 'heights';
  /** Where a house with a band has its loudspeakers and how loud each is, its slot machines and its alarm bells. */
  sound?: { band?: { at: Vec3; vol: number }[]; slots?: Vec3[]; bells?: Vec3[] };
  /** Heightfield ground (large outdoor maps). Shared, never mutated. */
  terrain?: Heightfield;
  /**
   * Natural ground of an arena: beach, rock, sea bed. Boxes stand on it as on `terrain`, but the map is small: fine
   * nodes for bots everywhere, a picture of its own (engine/shore.ts). Its `seaY` is low water; a tide lifts it.
   */
  ground?: Heightfield;
  /** Named places (large maps). */
  pois?: Poi[];
  /** Loot spawn spots (large maps). */
  /** NIGHT WATCH can be played here (horde.ts). */
  night?: import('../horde.js').NightDef;
  loot?: LootSpot[];
  /** Bays where a boat can put somebody ashore and take them off again (raid.ts). */
  coves?: { x: number; z: number }[];
  /** Roads, railways and rivers (large maps). */
  lines?: MapLine[];
  /** Waterfalls, lava, smoke and the like (large maps). */
  features?: MapFeature[];
  /** Where the main menu poses the operators when this map is loaded. */
  showcase?: { pos: Vec3; yaw: number };
  boxes: MapBox[];
  containers: ContainerPlacement[];
  props: PropPlacement[];
  lights: LightDef[];
  spawns: SpawnPoint[];
  zones: Zone[];
  /** Ladders, ziplines and named triggers (non-solid). */
  volumes: Volume[];
  capture: CapturePoint[];
  /** Attack and defence (Search and Destroy); maps without it do not offer the mode. */
  siege?: SiegeDef;
  /** King of the Hill: the places that count, in their order. */
  hills?: CapturePoint[];
  /** Capture the Flag. */
  flags?: FlagStand[];
  bounds: { min: Vec3; max: Vec3 };
  killY: number;
  waterY: number;
  /** Basins one can wade through: the floor of each and its water. */
  pools?: { min: Vec3; max: Vec3 }[];
  /** Rooms below the waterline, seen from above: the sea leaves this rectangle out (the inside of a ship's hull). */
  dry?: { x0: number; x1: number; z0: number; z1: number };
  variants: Partial<Record<MapVariantId, MapVariant>>;
  /** Floors that lie over each other, from the lowest up (m): the small map shows the one the player is on. */
  storeys?: number[];
  /** Ways too low to stand up in (along x): whoever is on their way through ducks. */
  low?: { min: Vec3; max: Vec3 }[];
  /** Square legs in the sea, for the foam round them: at ±(x ± dx), ±z, so many metres from the middle to the side. */
  legs?: { x: number; dx: number; z: number; half: number };
  /** Gas burns here in every weather that is not dark. */
  flame?: Vec3;
  /** Strategic points bots like to visit. */
  /** What moves in it (machines.ts). */
  machines?: MachineDef[];
  /** Strategic points bots like to visit. */
  hotspots: Vec3[];
  /** Nav grid cell size in metres (default 1; tight interiors want 0.5). */
  navCell?: number;
  /** Designed routes (flow audit). */
  routes?: RouteDef[];
  /** Every flight of stairs (flow audit). */
  stairs?: StairDef[];
  /** Doorways as the way through them, for grids whose cells are as wide as the door. */
  doors?: { a: Vec3; b: Vec3 }[];
  /** Rooms inside the buildings with what they are used for (Meridian Island). */
  rooms?: RoomDef[];
  /** Fires, stoves, warm machines: hands warm up within `r` metres. */
  heat?: { pos: Vec3; r: number }[];
  /** Placements of the model library; their collision boxes are already in `boxes`. */
  library?: LibraryData;
}

export const CONTAINER_H = 2.59;
export const CONTAINER_W = 2.44;

/** An opening one walks through, noted while a map is put together: which wall it is in, from where to where, on which floor. */
export interface Doorway { axis: 'x' | 'z'; at: number; a: number; b: number; y: number; thick: number }
/** Switched on by the check of all doorways (doors.test.ts); in the game nobody asks. */
export const doorways: { list: Doorway[] | null } = { list: null };

export class MapBuilder {
  boxes: MapBox[] = [];
  containers: ContainerPlacement[] = [];
  props: PropPlacement[] = [];
  lights: LightDef[] = [];
  spawns: SpawnPoint[] = [];
  zones: Zone[] = [];
  volumes: Volume[] = [];
  capture: CapturePoint[] = [];
  hotspots: Vec3[] = [];
  routes: RouteDef[] = [];
  stairList: StairDef[] = [];
  /** What railings are made of here. */
  railVis: VisualMat = 'rail';

  /** Declares a designed route (see RouteDef). Points are [x, y, z] floor positions. */
  route(id: string, name: string, tier: RouteTier, purpose: string, pts: [number, number, number][]): void {
    this.routes.push({ id, name, tier, purpose, pts: pts.map(([x, y, z]) => ({ x, y, z })) });
  }

  /** Intentional cover: a box placed for gameplay (the flow audit accepts it beside a lane). */
  cover(cx: number, cy: number, cz: number, sx: number, sy: number, sz: number, vis: VisualMat, mat: SurfaceMaterial = 'metal', flags = 0): MapBox {
    return this.cbox(cx, cy, cz, sx, sy, sz, vis, mat, flags, { role: 'cover' });
  }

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
  wallX(x0: number, x1: number, z: number, thick: number, y0: number, y1: number, vis: VisualMat, openings: { a: number; b: number; y0?: number; y1?: number }[] = [], mat: SurfaceMaterial = 'metal', flags = 0, extra: Partial<MapBox> = {}): void {
    this.wallGeneric('x', x0, x1, z, thick, y0, y1, vis, openings, mat, flags, extra);
  }
  /** Wall along Z (constant x band). */
  wallZ(z0: number, z1: number, x: number, thick: number, y0: number, y1: number, vis: VisualMat, openings: { a: number; b: number; y0?: number; y1?: number }[] = [], mat: SurfaceMaterial = 'metal', flags = 0, extra: Partial<MapBox> = {}): void {
    this.wallGeneric('z', z0, z1, x, thick, y0, y1, vis, openings, mat, flags, extra);
  }

  private wallGeneric(axis: 'x' | 'z', a0: number, a1: number, c: number, thick: number, y0: number, y1: number, vis: VisualMat, openings: { a: number; b: number; y0?: number; y1?: number }[], mat: SurfaceMaterial, flags: number, extra: Partial<MapBox>): void {
    const ops = [...openings].sort((p, q) => p.a - q.a);
    // a wall lined on one side has its window and door reveals lined as well
    const lining = extra.faces && Object.values(extra.faces)[0];
    const seg = (s0: number, s1: number, sy0: number, sy1: number, reveal: Face[] = []) => {
      if (s1 - s0 < 0.01 || sy1 - sy0 < 0.01) return;
      const faces = lining && reveal.length ? { faces: { ...extra.faces, ...Object.fromEntries(reveal.map((f) => [f, lining])) } } : {};
      if (axis === 'x') this.box(s0, sy0, c - thick / 2, s1, sy1, c + thick / 2, vis, mat, flags, { role: 'wall', ...extra, ...faces });
      else this.box(c - thick / 2, sy0, s0, c + thick / 2, sy1, s1, vis, mat, flags, { role: 'wall', ...extra, ...faces });
    };
    const low: Face = axis === 'x' ? '-x' : '-z', high: Face = axis === 'x' ? '+x' : '+z';
    let cur = a0;
    for (const o of ops) {
      seg(cur, o.a, y0, y1, cur > a0 ? [low, high] : [high]);
      const oy0 = o.y0 ?? y0;
      const oy1 = o.y1 ?? y0 + 2.3;
      if (oy0 - y0 < 0.3 && oy1 - oy0 > 1.2 && !(flags & BoxFlag.NO_WALK)) doorways.list?.push({ axis, at: c, a: o.a, b: o.b, y: oy0, thick });
      seg(o.a, o.b, y0, oy0, ['+y']); // below opening (windows)
      seg(o.a, o.b, oy1, y1, ['-y']); // lintel
      cur = o.b;
    }
    seg(cur, a1, y0, y1, ops.length ? [low] : []);
  }

  /**
   * Straight stairs. Steps along +x/-x/+z/-z from a start edge.
   */
  /**
   * Straight flight of stairs. Collision is a 0.35 m slab per step (only the top matters for
   * walking). The look depends on the material: open stairs (grating, painted steel) get thin
   * treads between two steel stringers, solid ones (concrete) are filled down to the floor.
   */
  stairs(x: number, z: number, y0: number, y1: number, dir: '+x' | '-x' | '+z' | '-z', width: number, run: number, vis: VisualMat = 'grate', mat: SurfaceMaterial = 'grate', opts: { under?: 'fill' | 'open'; entry?: { x: number; z: number } } = {}): void {
    this.stairList.push({ x, z, y0, y1, dir, width, run, vis, ...(opts.entry ? { entry: opts.entry } : {}) });
    // stains and tone run on over the whole flight instead of starting anew on every step
    const seed = (this.stairList.length * 137) % 990;
    // The space under a flight is closed by default: an open underside lets players walk in
    // until their head meets the steps and wedges them there (flow audit, Blackwater hold).
    // Open flights get a visible steel skirt, solid ones are filled; what you see is what blocks.
    const fill = (opts.under ?? 'fill') === 'fill';
    const rise = y1 - y0;
    const steps = Math.max(2, Math.round(Math.abs(rise) / 0.24));
    const stepRise = rise / steps;
    const stepRun = run / steps;
    const open = vis === 'grate' || vis === 'steel_yellow';
    const stringer: VisualMat = vis === 'grate' ? 'steel_dark' : vis;
    const hw = width / 2;
    // along = distance from the start in `dir`, side = offset across the flight
    const seg = (a0: number, a1: number, ya: number, yb: number, s0: number, s1: number, v: VisualMat, flags: number, extra: Partial<MapBox>) => {
      if (dir === '+x') this.box(x + a0, ya, z + s0, x + a1, yb, z + s1, v, mat, flags, extra);
      else if (dir === '-x') this.box(x - a1, ya, z + s0, x - a0, yb, z + s1, v, mat, flags, extra);
      else if (dir === '+z') this.box(x + s0, ya, z + a0, x + s1, yb, z + a1, v, mat, flags, extra);
      else this.box(x + s0, ya, z - a1, x + s1, yb, z - a0, v, mat, flags, extra);
    };
    const bottom = Math.min(y0, y1) - 0.05;
    for (let i = 0; i < steps; i++) {
      const top = y0 + stepRise * (i + 1);
      const a0 = stepRun * i;
      const a1 = stepRun * (i + 1);
      const lo = Math.min(top, bottom), hi = Math.max(top, bottom);
      const by0 = Math.max(lo, top - 0.35);
      // walkable slab; on open stairs it is invisible and bullets pass the grating
      seg(a0, a1, by0, hi, -hw, hw, open ? 'invisible' : vis, open && vis === 'grate' ? BoxFlag.SHOOT_THROUGH : 0, { uv: 0.5, role: 'stairs', seed });
      if (open) {
        // a tread flush with the lower floor would z-fight with it: the floor is the step
        if (Math.abs(top - Math.min(y0, y1)) > 0.02) seg(a0 - 0.01, a1 + 0.01, top - 0.045, top, -hw + 0.07, hw - 0.07, vis, 0, { uv: vis === 'grate' ? 2 : 0.5, noCollide: true, seed });
        for (const sd of [-1, 1]) {
          const s0 = sd < 0 ? -hw : hw - 0.07;
          seg(a0, a1 + 0.02, top - 0.42, top + 0.03, s0, s0 + 0.07, stringer, 0, { uv: 0.5, noCollide: true, seed });
        }
        // skirt: between the stringers, from the floor up to the step
        if (fill && by0 > lo + 0.4) seg(a0, a1, lo, by0 - 0.07, -hw + 0.07, hw - 0.07, 'steel_dark', 0, { uv: 0.5, role: 'stairs', seed });
      } else if (by0 > lo + 0.01) {
        // solid flight: filled under the step (it collides unless the flight is left open)
        seg(a0, a1, lo, by0, -hw, hw, vis, 0, fill ? { uv: 0.5, role: 'stairs', seed } : { uv: 0.5, noCollide: true, seed });
      }
    }
  }

  /** Railing (shoot-through, not walkable). */
  rail(x0: number, z0: number, x1: number, z1: number, y: number, h = 1.05): void {
    const t = 0.08;
    // collision: one shoot-through slab; look: posts, handrail, mid-rail and toe board, so what
    // you see matches what bullets do (the old solid slab read as a wall)
    this.box(Math.min(x0, x1) - t, y, Math.min(z0, z1) - t, Math.max(x0, x1) + t, y + h, Math.max(z0, z1) + t, 'invisible', 'metal', BoxFlag.SHOOT_THROUGH | BoxFlag.NO_WALK, { role: 'rail' });
    const len = Math.hypot(x1 - x0, z1 - z0);
    const alongX = Math.abs(x1 - x0) >= Math.abs(z1 - z0);
    const bar = (ya: number, yb: number, r: number) => {
      if (alongX) this.box(Math.min(x0, x1) - r, ya, z0 - r, Math.max(x0, x1) + r, yb, z0 + r, this.railVis, 'metal', 0, { noCollide: true });
      else this.box(x0 - r, ya, Math.min(z0, z1) - r, x0 + r, yb, Math.max(z0, z1) + r, this.railVis, 'metal', 0, { noCollide: true });
    };
    bar(y + h - 0.06, y + h, 0.03);
    bar(y + h * 0.5 - 0.025, y + h * 0.5 + 0.025, 0.02);
    bar(y, y + 0.1, 0.006);
    const posts = Math.max(1, Math.ceil(len / 1.4));
    for (let i = 0; i <= posts; i++) {
      const k = i / posts;
      const px = x0 + (x1 - x0) * k, pz = z0 + (z1 - z0) * k;
      this.box(px - 0.025, y, pz - 0.025, px + 0.025, y + h - 0.06, pz + 0.025, this.railVis, 'metal', 0, { noCollide: true });
    }
  }

  container(x: number, level: number, z: number, length: number, color: ContainerColor, baseY: number, opts: { open?: boolean; room?: boolean; brand?: number; flip?: boolean } = {}): ContainerPlacement {
    const y = baseY + level * CONTAINER_H;
    const kind: ContainerKind = opts.room ? 'room' : opts.open ? 'tunnel' : 'closed';
    const c: ContainerPlacement = { x, y, z, length, color, kind, brand: opts.brand ?? 0, open: kind === 'tunnel' || undefined, flip: opts.flip };
    this.containers.push(c);
    const hx = length / 2, hz = CONTAINER_W / 2;
    if (kind === 'closed') {
      this.box(x - hx, y, z - hz, x + hx, y + CONTAINER_H, z + hz, 'invisible', 'metal', BoxFlag.PENETRABLE);
      return c;
    }
    // shell: floor, roof, two long side walls (walls along x)
    const w = 0.12;
    this.box(x - hx, y, z - hz, x + hx, y + 0.12, z + hz, 'invisible', 'metal', 0, { profile: 'walkable' });
    this.box(x - hx, y + CONTAINER_H - 0.12, z - hz, x + hx, y + CONTAINER_H, z + hz, 'invisible', 'metal');
    this.box(x - hx, y, z - hz, x + hx, y + CONTAINER_H, z - hz + w, 'invisible', 'metal', BoxFlag.PENETRABLE);
    this.box(x - hx, y, z + hz - w, x + hx, y + CONTAINER_H, z + hz, 'invisible', 'metal', BoxFlag.PENETRABLE);
    // a small lamp under the roof every six metres: nobody fights in a black box
    for (let n = Math.max(1, Math.round(length / 6)), i = 0; i < n; i++)
      this.light({ kind: 'point', pos: { x: x - hx + ((i + 0.5) * length) / n, y: y + CONTAINER_H - 0.24, z }, color: '#ffe3b8', intensity: 0.34, range: 6, fixture: 'bulkhead' });
    if (kind === 'room') {
      // doors face -x in the world (+x when flipped, the model turned 180°); the blind end is
      // opposite. (Blender authors the doors at +X; the glTF import mirrors X into Babylon's
      // left-handed space, checked in a render: documentation/quality/container-room.jpg.)
      const ex = opts.flip ? x - hx : x + hx - w;
      this.box(ex, y, z - hz, ex + w, y + CONTAINER_H, z + hz, 'invisible', 'metal', BoxFlag.PENETRABLE);
    }
    return c;
  }

  /** A stack of containers on one footprint, bottom to top; `kinds` picks each level's archetype. */
  containerStack(x: number, z: number, length: number, colors: ContainerColor[], baseY: number, opts: { kinds?: ContainerKind[]; brand?: number; flip?: boolean } = {}): void {
    colors.forEach((color, level) => {
      const k = opts.kinds?.[level] ?? 'closed';
      this.container(x, level, z, length, color, baseY, { open: k === 'tunnel', room: k === 'room', brand: (opts.brand ?? 0) + level, flip: level % 2 === 1 ? !opts.flip : opts.flip });
    });
  }

  /**
   * Ladder against a wall: a climb volume from y0 (ground) to y1 (platform top). `facing` is the
   * direction a climber looks while on it (toward the wall). Adds the visual rails and rungs.
   */
  ladder(x: number, z: number, y0: number, y1: number, facing: '+x' | '-x' | '+z' | '-z', width = 0.6): Volume {
    const n = { x: facing === '+x' ? -1 : facing === '-x' ? 1 : 0, y: 0, z: facing === '+z' ? -1 : facing === '-z' ? 1 : 0 };
    const along = n.x !== 0 ? 'z' : 'x';
    const hw = width / 2;
    const depth = 0.7;
    // volume sits in front of the wall face at (x, z), extending `depth` toward the climber
    const vx0 = n.x !== 0 ? Math.min(x, x + n.x * depth) : x - hw, vx1 = n.x !== 0 ? Math.max(x, x + n.x * depth) : x + hw;
    const vz0 = n.z !== 0 ? Math.min(z, z + n.z * depth) : z - hw, vz1 = n.z !== 0 ? Math.max(z, z + n.z * depth) : z + hw;
    const v: Volume = { kind: 'ladder', min: { x: vx0, y: y0, z: vz0 }, max: { x: vx1, y: y1 + 0.05, z: vz1 }, normal: n };
    this.volumes.push(v);
    // visuals: two rails and rungs every 0.3 m, 6 cm off the wall (no collision)
    const off = 0.08;
    const cx = x + n.x * off, cz = z + n.z * off;
    for (const s of [-1, 1]) {
      const rx = along === 'x' ? cx + s * hw : cx, rz = along === 'z' ? cz + s * hw : cz;
      this.box(rx - 0.025, y0, rz - 0.025, rx + 0.025, y1 + 1.0, rz + 0.025, 'rail', 'metal', 0, { noCollide: true });
    }
    for (let y = y0 + 0.3; y < y1 + 0.01; y += 0.3) {
      if (along === 'x') this.box(cx - hw, y - 0.015, cz - 0.015, cx + hw, y + 0.015, cz + 0.015, 'rail', 'metal', 0, { noCollide: true });
      else this.box(cx - 0.015, y - 0.015, cz - hw, cx + 0.015, y + 0.015, cz + hw, 'rail', 'metal', 0, { noCollide: true });
    }
    return v;
  }

  /** Zipline cable between two anchors (cable height). Riders hang about 2 m below the cable. */
  zipline(a: Vec3, b: Vec3): Volume {
    const pad = 1.2;
    const v: Volume = {
      kind: 'zipline',
      min: { x: Math.min(a.x, b.x) - pad, y: Math.min(a.y, b.y) - 3, z: Math.min(a.z, b.z) - pad },
      max: { x: Math.max(a.x, b.x) + pad, y: Math.max(a.y, b.y) + 0.5, z: Math.max(a.z, b.z) + pad },
      a: { ...a },
      b: { ...b },
    };
    this.volumes.push(v);
    return v;
  }

  /** Named non-solid volume read by game modes (extraction points, loot rooms, zone edges). */
  trigger(id: string, minX: number, minY: number, minZ: number, maxX: number, maxY: number, maxZ: number): Volume {
    const v: Volume = { kind: 'trigger', id, min: { x: minX, y: minY, z: minZ }, max: { x: maxX, y: maxY, z: maxZ } };
    this.volumes.push(v);
    return v;
  }

  /** Destructible box (fence panel, door, plank wall): blocks until its hit points run out. */
  destructible(minX: number, minY: number, minZ: number, maxX: number, maxY: number, maxZ: number, vis: VisualMat, mat: SurfaceMaterial, hp: number): MapBox {
    return this.box(minX, minY, minZ, maxX, maxY, maxZ, vis, mat, BoxFlag.DESTRUCTIBLE | BoxFlag.PENETRABLE, { profile: 'destructible', hp });
  }

  /** Horizontal slab (x0..x1, z0..z1) minus rectangular holes. */
  slab(x0: number, x1: number, z0: number, z1: number, y0: number, y1: number, vis: VisualMat, mat: SurfaceMaterial, holes: { x0: number; x1: number; z0: number; z1: number }[] = [], flags = 0, extra: Partial<MapBox> = {}): void {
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
        if (h.z0 > cz) this.box(a, y0, cz, b, y1, Math.min(h.z0, z1), vis, mat, flags, { profile: 'walkable', ...extra });
        cz = Math.max(cz, h.z1);
      }
      if (cz < z1) this.box(a, y0, cz, b, y1, z1, vis, mat, flags, { profile: 'walkable', ...extra });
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

  zone(name: string, minX: number, minY: number, minZ: number, maxX: number, maxY: number, maxZ: number, reverb: ReverbKind, indoor: boolean, loop?: Zone['loop']): void {
    this.zones.push({ name, min: { x: minX, y: minY, z: minZ }, max: { x: maxX, y: maxY, z: maxZ }, reverb, indoor, ...(loop !== undefined ? { loop } : {}) });
  }
}

/** Build the collision world for a map (client and server share this). */
/** `whole`: with what machines hold in its place until somebody takes it away (a bridge); a match moves that itself. */
export function buildCollision(map: MapDef, whole = false): CollisionWorld {
  const w = new CollisionWorld();
  w.terrain = map.terrain ?? map.ground?.own() ?? null;
  for (const b of map.boxes) if (!b.noCollide) w.add(b);
  if (whole) for (const d of map.machines ?? []) if (d.kind === 'bridge') for (const h of d.halves) for (const b of h.boxes) if (!b.noCollide) w.add(b);
  for (const v of map.volumes ?? []) w.addVolume(v);
  return w;
}

/** How deep one stands in a basin here (m). */
export function poolAt(map: MapDef, p: Vec3): number {
  for (const q of map.pools ?? []) if (p.x > q.min.x && p.x < q.max.x && p.z > q.min.z && p.z < q.max.z && p.y < q.max.y && p.y > q.min.y - 0.5) return q.max.y - p.y;
  return 0;
}

/** How much of one's speed the water in a basin leaves. */
export const wade = (map: MapDef, p: Vec3): number => (map.pools ? 1 - 0.45 * Math.min(1, poolAt(map, p) / 0.7) : 1);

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

/**
 * What a map with a frame of its own says about a wall, a screen or a light roof that is none of it: it can be shot and blown to pieces like
 * everywhere else. Everything thicker carries the house and stays.
 */
export const partition = (t: number, vis: VisualMat, mat: SurfaceMaterial): Partial<MapBox> => (t < 0.235 ? { fixed: undefined, breaks: mat === 'wood' ? 'wood' : mat === 'metal' ? 'sheet' : vis === 'brick' ? 'brick' : 'plaster' } : {});
