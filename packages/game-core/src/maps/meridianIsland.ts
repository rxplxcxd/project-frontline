import { rng, type Vec3 } from '../math.js';
import { BoxFlag, type SurfaceMaterial } from '../world.js';
import { fbm, hash2, Heightfield, ridged, TMAT, type TerrainData } from '../terrain.js';
import {
  FLOOR_FINISH, FLOOR_USES, PARTITION_DOOR_H, PARTITION_T, paintOf, trimOf, planFloor, SHED_THEMES, usesOf, windowSpans, type FloorFinish, type FloorPlan, type RoomDef,
} from './interiors.js';
import { addLibrarySolids, givenLibrary } from './library.js';
import { MapBuilder, type ContainerColor, type Face, type LootSpot, type MapBox, type MapDef, type MapFeature, type MapLine, type Poi, type VisualMat } from './types.js';

/**
 * MERIDIAN ISLAND – the Battle Royale / Extraction island (up to 50 players), laid out after the
 * project owner's top-down operational map: Vulcan Ridge in the north-east, Ridgelake Dam and the
 * river through Harborview City, the highways meeting at Highland Interchange, the railway from
 * Stonehill Quarry to Southbay Port, the airport on the east coast. North is +Z, east is +X.
 * See documentation/MERIDIAN_ISLAND_MAP_BIBLE.md.
 *
 * Built in passes: a heightfield (coast, hills, the volcano, lake basins, the quarry pit, flat
 * pads for every place, roads and the railway with smoothed profiles, the river carved last) and
 * boxes on top (buildings, cranes, tanks, bridges, the dam). Everything is deterministic from the
 * seed, so client and server build the same island without shipping data.
 */

export const ISLAND = { x0: -2000, z0: -1720, sx: 4000, sz: 3440, cell: 4, seaY: 0, seed: 7341 } as const;
const SEED = ISLAND.seed;

// ---------------------------------------------------------------------------------------------
// Places

export const ISLAND_POIS: Poi[] = [
  { id: 'northpoint', name: 'NORTHPOINT LIGHTHOUSE', x: -1390, z: 1150, r: 90, kind: 'landmark', tier: 2, objective: true },
  { id: 'radar', name: 'RADAR STATION', x: -600, z: 1130, r: 110, kind: 'military', tier: 3 },
  { id: 'comms', name: 'COMMS TOWER', x: -80, z: 995, r: 80, kind: 'military', tier: 2 },
  { id: 'dam', name: 'RIDGELAKE DAM', x: 190, z: 650, r: 170, kind: 'landmark', tier: 2 },
  { id: 'vulcan', name: 'VULCAN RIDGE', x: 1020, z: 860, r: 230, kind: 'volcano', tier: 3 },
  { id: 'quarry', name: 'STONEHILL QUARRY', x: 900, z: 520, r: 140, kind: 'quarry', tier: 2 },
  { id: 'pinecrest', name: 'PINECREST FOREST', x: -1040, z: 690, r: 300, kind: 'forest', tier: 1 },
  { id: 'riverdale', name: 'RIVERDALE VILLAGE', x: -1360, z: 300, r: 140, kind: 'village', tier: 1, minor: true },
  { id: 'freight', name: 'FREIGHT DEPOT', x: -720, z: 60, r: 200, kind: 'industrial', tier: 2 },
  { id: 'interchange', name: 'HIGHLAND INTERCHANGE', x: -230, z: 250, r: 140, kind: 'junction', tier: 1, minor: true },
  { id: 'farmlands', name: 'FARMLANDS', x: 520, z: 20, r: 260, kind: 'farm', tier: 1 },
  { id: 'checkpoint', name: 'MILITARY CHECKPOINT', x: 1170, z: 60, r: 110, kind: 'military', tier: 3 },
  { id: 'airport', name: 'ISLAND AIRPORT', x: 1320, z: -390, r: 360, kind: 'airfield', tier: 3, objective: true },
  { id: 'supply', name: 'SUPPLY DEPOT', x: -1270, z: -330, r: 120, kind: 'industrial', tier: 2 },
  { id: 'harborview', name: 'HARBORVIEW CITY', x: -20, z: -420, r: 300, kind: 'city', tier: 3 },
  { id: 'hillside', name: 'HILLSIDE VILLAGE', x: -950, z: -740, r: 150, kind: 'village', tier: 1, minor: true },
  { id: 'lakeside', name: 'LAKESIDE VILLAGE', x: 700, z: -620, r: 150, kind: 'village', tier: 1, minor: true },
  { id: 'fuel', name: 'FUEL TERMINAL', x: -300, z: -1150, r: 160, kind: 'industrial', tier: 2 },
  { id: 'southbay', name: 'SOUTHBAY PORT', x: 990, z: -1080, r: 230, kind: 'port', tier: 3, objective: true },
  { id: 'suncrest', name: 'SUNCREST RESORT', x: -1080, z: -1010, r: 180, kind: 'resort', tier: 2 },
  { id: 'bunker', name: 'BUNKER ENTRANCE', x: 540, z: -1075, r: 80, kind: 'military', tier: 3, minor: true, objective: true },
];
/** Flat bays all round the island, found by tools (land rises gently, water at once): where a boat can lie. */
const COVES = [
  [743, 1288], [1470, 564], [1657, 87], [1744, -517], [1323, -1015], [775, -1193], [349, -1301], [-289, -1361], [-760, -1241], [-1183, -1123], [-1433, -550], [-1491, -157], [-1521, 80], [-1568, 333],
].map(([x, z]) => ({ x: x!, z: z! }));
const POI_INDEX = new Map(ISLAND_POIS.map((p, i) => [p.id, i]));
const poiOf = (id: string) => POI_INDEX.get(id)!;

// ---------------------------------------------------------------------------------------------
// Shape helpers (sqrt and arithmetic only: identical on every JS engine)

function smooth(a: number, b: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}
const dist = (x: number, z: number, cx: number, cz: number) => Math.sqrt((x - cx) * (x - cx) + (z - cz) * (z - cz));
/** Smooth dome: 1 at the centre, 0 at radius r. */
function bump(x: number, z: number, cx: number, cz: number, r: number): number {
  const t = ((x - cx) * (x - cx) + (z - cz) * (z - cz)) / (r * r);
  return t < 1 ? (1 - t) * (1 - t) : 0;
}
/** Distance from p to segment ab and the position along it (0..1). */
function segDist(px: number, pz: number, ax: number, az: number, bx: number, bz: number): [number, number] {
  const vx = bx - ax, vz = bz - az;
  const l2 = vx * vx + vz * vz;
  let t = l2 > 0 ? ((px - ax) * vx + (pz - az) * vz) / l2 : 0;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  const dx = px - (ax + vx * t), dz = pz - (az + vz * t);
  return [Math.sqrt(dx * dx + dz * dz), t];
}

// ---------------------------------------------------------------------------------------------
// Coast, relief, water

/** Bays cut the coast, capes push it out: [x, z, radius, strength]. */
const BAYS: [number, number, number, number][] = [
  [1190, -1330, 300, 0.3], // Southbay
  [190, -1450, 170, 0.1], // river mouth
  [-1720, 180, 170, 0.1], // Riverdale creek mouth
  [-560, 1480, 260, 0.08], // north cove below the radar
];
const CAPES: [number, number, number, number][] = [
  [-1400, 1180, 330, 0.24], // Northpoint
  [1450, -400, 760, 0.16], // the flat east shore for the airport
  [1250, 1100, 500, 0.08], // Vulcan Ridge's sea cliffs
  [-1120, -1120, 260, 0.05], // Suncrest beach
];
/** Small rocky islets: [x, z, radius, height]. */
const ISLETS: [number, number, number, number][] = [
  [1800, 380, 70, 12], [1700, 600, 40, 8], [-1880, -560, 60, 9], [640, -1620, 80, 14], [-700, 1640, 55, 10], [1720, -1320, 50, 7], [-1760, 980, 45, 9],
];

/** Coast distance: < 0.965 is land, ~1 the shoreline. A blend of p=2 and p=4 superellipses (a
 * rounded rectangle) warped by noise, with bays and capes. */
function coastE(x: number, z: number): number {
  // large bays and headlands, then a ragged rocky edge
  const wx = x + fbm(x * 0.0012 + 3.1, z * 0.0012, SEED + 1, 3) * 120 + fbm(x * 0.0045, z * 0.0045, SEED + 21, 3) * 45;
  const wz = z + fbm(x * 0.0012, z * 0.0012 - 7.7, SEED + 2, 3) * 120 + fbm(x * 0.0045 + 5.5, z * 0.0045, SEED + 22, 3) * 45;
  const ax = wx / 1640, az = wz / 1400;
  const a2 = ax * ax, b2 = az * az;
  let e = 0.45 * Math.sqrt(a2 + b2) + 0.55 * Math.sqrt(Math.sqrt(a2 * a2 + b2 * b2));
  for (const [cx, cz, r, s] of BAYS) e += s * bump(x, z, cx, cz, r);
  for (const [cx, cz, r, s] of CAPES) e -= s * bump(x, z, cx, cz, r);
  return e;
}

/** Vulcan Ridge. */
const VX = 1020, VZ = 860, VR = 520, CRATER_R = 118;
/** Ridgelake: the dam lake on the northern plateau, held by the dam at its south end. */
const LAKE = { x: 190, z: 770, rx: 180, rz: 170, y: 58, damZ: 632 };
/** The small lake at Lakeside Village. */
const POND = { x: 890, z: -580, rx: 110, rz: 80, y: 8.6 };
const lakeE = (l: { x: number; z: number; rx: number; rz: number }, x: number, z: number) => {
  const ax = (x - l.x) / l.rx, az = (z - l.z) / l.rz;
  return 0.5 * Math.sqrt(ax * ax + az * az) + 0.5 * Math.sqrt(Math.sqrt(ax * ax * ax * ax + az * az * az * az));
};
const QUARRY = { x: 900, z: 520, r: 125, depth: 27 };
const GATE = { x: Math.sin(3.6), z: Math.cos(3.6) };

/** Natural ground before pads, roads and the river. */
function baseHeight(x: number, z: number): number {
  let h = naturalHeight(x, z);
  // the quarry: a terraced pit, its rim level with the ground at its centre
  const dq = dist(x, z, QUARRY.x, QUARRY.z);
  if (dq < QUARRY.r + 30) {
    quarryRim ??= naturalHeight(QUARRY.x, QUARRY.z);
    const rim = quarryRim;
    h = Math.min(h, h + (rim - h) * smooth(QUARRY.r + 30, QUARRY.r, dq));
    const depth = QUARRY.depth * smooth(QUARRY.r, QUARRY.r * 0.45, dq);
    const terraced = Math.floor(depth / 6.5) * 6.5 + smooth(0, 1, (depth % 6.5) / 6.5) * 1.4;
    if (dq < QUARRY.r) h = Math.min(h, rim - terraced);
    // the way out for the lorries: a cut through the low rim in the south-west, level with the floor, so that nobody is caught down there
    const r = (x - QUARRY.x) * GATE.x + (z - QUARRY.z) * GATE.z, l = Math.abs((x - QUARRY.x) * GATE.z - (z - QUARRY.z) * GATE.x);
    if (r > 40 && r < QUARRY.r && l < 13) h = Math.min(h, rim - 26 + smooth(4.5, 13, l) * 9 + Math.max(0, r - 105));
  }
  return h;
}
let quarryRim: number | null = null;

function naturalHeight(x: number, z: number): number {
  const e = coastE(x, z);
  const landMask = smooth(1.0, 0.95, e);
  let h = -16;
  if (landMask > 0) {
    let g = 2.6 + 9.5 * smooth(0.965, 0.72, e);
    g += fbm(x * 0.0042, z * 0.0042, SEED + 4, 4) * 4.5 * smooth(0.95, 0.8, e);
    // northern highlands, fading out toward the volcano in the east
    const hm = smooth(420, 950, z) * smooth(760, 420, x);
    if (hm > 0) g += hm * (10 + ridged(x * 0.0023 + 11, z * 0.0023 - 5, SEED + 3) * 44);
    g += 52 * bump(x, z, -600, 1130, 300); // radar hill
    g += 44 * bump(x, z, -80, 995, 250); // comms hill
    g += 30 * smooth(480, 240, dist(x, z, LAKE.x, LAKE.z)); // Ridgelake plateau
    g += 15 * bump(x, z, -1060, 660, 430) * (0.7 + 0.5 * fbm(x * 0.01, z * 0.01, SEED + 6, 2)); // Pinecrest hills
    g += 32 * bump(x, z, -1010, -690, 300); // Hillside
    g += 38 * bump(x, z, 540, -950, 230); // bunker hill
    g += 26 * bump(x, z, 900, 520, 270); // quarry hill
    g += 16 * bump(x, z, -1400, 1180, 260); // Northpoint cliffs
    // Vulcan Ridge: a cone with gullies, a crater on top
    const dv = dist(x, z, VX, VZ);
    if (dv < VR) {
      const t = dv / VR;
      g += 176 * (1 - t) * (1 - t) * (1 + 0.8 * t);
      g -= ridged(x * 0.012, z * 0.012, SEED + 9, 3) * 9 * (1 - t) * smooth(0.05, 0.4, t);
      // the ridge running south-west toward the quarry
      const [dr] = segDist(x, z, VX, VZ, 760, 560);
      g += 20 * smooth(140, 0, dr) * smooth(0, 0.3, t);
    }
    h = -16 + (g + 16) * landMask;
  }
  // crater: rim at CRATER_R, floor 34 m down
  const dv = dist(x, z, VX, VZ);
  if (dv < CRATER_R + 10) {
    const rim = CRATER_RIM;
    h = Math.min(h, h + (rim - 34 - h) * smooth(CRATER_R, CRATER_R * 0.5, dv));
  }
  // islets
  for (const [cx, cz, r, ih] of ISLETS) {
    const d = dist(x, z, cx, cz);
    if (d < r * 1.4) {
      const rough = ridged(x * 0.05, z * 0.05, SEED + 11, 2) * 3;
      h = Math.max(h, -16 + (16 + ih + rough) * smooth(r * 1.4, r * 0.5, d));
    }
  }
  // Ridgelake basin with a rim that holds the water (open at the dam)
  const el = lakeE(LAKE, x, z);
  if (el < 1.35) {
    if (el < 1) h = Math.min(h, LAKE.y - 0.6 - 11 * smooth(1, 0.3, el));
    else if (!(z < LAKE.damZ + 10 && Math.abs(x - LAKE.x) < 130)) h = Math.max(h, Math.min(LAKE.y + 1.4 + (el - 1) * 20, h + 6));
  }
  // Lakeside pond
  const ep = lakeE(POND, x, z);
  if (ep < 1.3) {
    if (ep < 1) h = Math.min(h, POND.y - 0.5 - 4 * smooth(1, 0.3, ep));
    else h = Math.max(h, POND.y + 0.7);
  }
  return h;
}

/** Height at the crater rim, fixed so the crater floor is level. */
const CRATER_RIM = 176 * (1 - CRATER_R / VR) * (1 - CRATER_R / VR) * (1 + (0.8 * CRATER_R) / VR) + 12;

// ---------------------------------------------------------------------------------------------
// Pads: flat ground for places

interface Pad { x: number; z: number; hw: number; hd: number; blend: number; y?: number; minY?: number; mat?: number }

const PADS: Pad[] = [
  { x: -20, z: -420, hw: 310, hd: 255, blend: 110, y: 6.5 }, // Harborview
  { x: 990, z: -1080, hw: 170, hd: 110, blend: 40, y: 3.4, mat: TMAT.pad }, // Southbay Port
  { x: 1320, z: -390, hw: 140, hd: 510, blend: 80, y: 8.5 }, // airport
  { x: 1170, z: 60, hw: 90, hd: 70, blend: 45 }, // checkpoint
  { x: -720, z: 60, hw: 210, hd: 70, blend: 60 }, // freight depot
  { x: -1270, z: -330, hw: 85, hd: 70, blend: 45, mat: TMAT.pad }, // supply depot
  { x: -300, z: -1150, hw: 140, hd: 100, blend: 60, minY: 4, mat: TMAT.pad }, // fuel terminal
  { x: 520, z: 20, hw: 260, hd: 200, blend: 140 }, // farmlands
  { x: -1070, z: -1000, hw: 120, hd: 60, blend: 40, minY: 5 }, // Suncrest hotels
  { x: -1390, z: 1150, hw: 40, hd: 40, blend: 40, minY: 20 }, // Northpoint
  { x: -600, z: 1130, hw: 70, hd: 60, blend: 50 }, // radar
  { x: -80, z: 995, hw: 45, hd: 45, blend: 40 }, // comms
  { x: 995, z: 735, hw: 16, hd: 14, blend: 18 }, // observatory below the crater rim
  { x: -230, z: 250, hw: 150, hd: 150, blend: 90 }, // interchange
  { x: 540, z: -1086, hw: 16, hd: 44, blend: 14, y: 17 }, // bunker cut
];

// ---------------------------------------------------------------------------------------------
// Roads, railway, river

type LineKind = 'highway' | 'road' | 'street' | 'dirt' | 'rail';
interface Line {
  kind: LineKind;
  /** Name for the designed routes that follow it. */
  id?: string;
  pts: [number, number][];
  /** Sample the profile from the ground before any road (pass under earlier embankments). */
  base?: boolean;
  /** Raise the profile near a point (overpass embankments). */
  lift?: { x: number; z: number; r: number; h: number; /** Exact level instead of ground + h (the road meets a structure). */ y?: number }[];
}
const SPEC: Record<LineKind, { hw: number; blend: number; win: number; mat: number; minY: number }> = {
  highway: { hw: 8, blend: 20, win: 70, mat: TMAT.road, minY: 2.8 },
  road: { hw: 4.5, blend: 13, win: 45, mat: TMAT.road, minY: 2.5 },
  street: { hw: 5.5, blend: 8, win: 16, mat: TMAT.road, minY: 2.5 },
  dirt: { hw: 2.8, blend: 9, win: 30, mat: TMAT.dirt, minY: 2.5 },
  rail: { hw: 3.4, blend: 12, win: 150, mat: TMAT.ballast, minY: 3 },
};

const IC = { x: -230, z: 250 }; // Highland Interchange
const petal = (sx: number, sz: number): [number, number][] => [
  [IC.x, IC.z + sz * 38], [IC.x + sx * 22, IC.z + sz * 74], [IC.x + sx * 58, IC.z + sz * 92], [IC.x + sx * 90, IC.z + sz * 62], [IC.x + sx * 74, IC.z + sz * 24], [IC.x + sx * 40, IC.z],
];

/** City streets: N-S at these x, E-W at these z (the river runs N-S at x = 0). */
const CITY_X = [-300, -210, -120, -30, 30, 120, 200, 280];
const CITY_Z = [-205, -300, -420, -540, -660];

const LINES: Line[] = [
  // H1, west to east; it rises over H2 at the interchange
  { id: 'h1', kind: 'highway', pts: [[-1450, 250], [-1250, 250], [-1000, 240], [-780, 215], [-560, 250], [-400, 250], [IC.x, IC.z], [-60, 250], [100, 250], [300, 250], [560, 205], [820, 110], [1040, 60], [1300, 60], [1230, -60], [1200, -210]], lift: [{ x: IC.x, z: IC.z, r: 70, h: 8.5 }] },
  // cloverleaf ramps
  { kind: 'road', pts: petal(1, 1) }, { kind: 'road', pts: petal(-1, 1) }, { kind: 'road', pts: petal(1, -1) }, { kind: 'road', pts: petal(-1, -1) },
  // H2, north to south at ground level, through Harborview to the Fuel Terminal
  { id: 'h2', kind: 'highway', base: true, pts: [[-130, 880], [-190, 700], [-230, 520], [IC.x, IC.z], [IC.x, 40], [-212, -120], [-210, -170], [-210, -670], [-230, -820], [-280, -960], [-300, -1060]] },
  // north-west: Riverdale – Pinecrest – Northpoint, and on to the radar
  { id: 'northwest', kind: 'road', pts: [[-1300, 250], [-1290, 330], [-1260, 520], [-1210, 720], [-1270, 930], [-1340, 1080], [-1385, 1120]] },
  { id: 'radar', kind: 'road', pts: [[-1210, 720], [-1020, 800], [-840, 930], [-700, 1060], [-619, 1064]] },
  // Comms Tower (switchback) and the dam road to the quarry
  { id: 'comms', kind: 'dirt', pts: [[-130, 880], [-30, 915], [-115, 958], [-82, 975]] },
  { id: 'dam-w', kind: 'road', pts: [[-130, 880], [-60, 760], [16, 676], [36, 632], [66, 632]], lift: [{ x: 58, z: 632, r: 26, h: 0, y: LAKE.y + 2.5 }] },
  { id: 'dam-e', kind: 'road', lift: [{ x: 322, z: 632, r: 26, h: 0, y: LAKE.y + 2.5 }], pts: [[314, 632], [344, 632], [460, 620], [620, 600], [790, 600]] },
  { id: 'observatory', kind: 'dirt', pts: [[790, 600], [850, 680], [960, 700], [980, 722]] },
  // farm roads
  { id: 'farm', kind: 'road', pts: [[300, 250], [400, 140], [500, 40], [560, -140], [610, -380], [640, -560]] },
  { id: 'crater', kind: 'dirt', pts: [[1300, 60], [1220, 280], [1130, 480], [1080, 620]] },
  // city east – Lakeside – Southbay Port; city west – Hillside – Suncrest
  { id: 'port', kind: 'road', pts: [[280, -420], [450, -470], [640, -560], [760, -700], [860, -880], [930, -980]] },
  { id: 'resort', kind: 'road', pts: [[-300, -420], [-520, -500], [-760, -640], [-940, -740], [-1040, -880], [-1070, -955]] },
  // Supply Depot links
  { id: 'supply', kind: 'road', pts: [[-1240, -330], [-1100, -380], [-860, -420], [-640, -470], [-520, -500]] },
  { id: 'depot', kind: 'road', pts: [[-700, 60], [-900, 0], [-1080, -140], [-1240, -300]] },
  { kind: 'road', pts: [[-720, 85], [-760, 210]] },
  // south coast: Fuel Terminal – river bridge – bunker – Southbay; port – airport
  { id: 'coast', kind: 'road', pts: [[-300, -1060], [-120, -1100], [300, -1100], [560, -1120], [700, -1100], [930, -1060]] },
  { id: 'bunker', kind: 'dirt', pts: [[540, -1116], [540, -1070]] },
  { id: 'airport', kind: 'road', pts: [[1100, -990], [1180, -940], [1220, -880]] },
  // Harborview streets
  ...CITY_X.filter((x) => x !== -210).map((x): Line => ({ kind: 'street', pts: [[x, -190], [x, -675]] })),
  ...CITY_Z.map((z): Line => ({ kind: 'street', pts: [[-315, z], [295, z]] })),
  // railway: quarry – river bridge – north of the interchange – Freight Depot – Supply – Fuel Terminal – Southbay
  { id: 'rail', kind: 'rail', pts: [[800, 420], [640, 425], [400, 420], [190, 420], [0, 420], [-232, 410], [-420, 330], [-500, 180], [-560, 70], [-640, 50], [-900, 50], [-1040, 10], [-1110, -150], [-1080, -420], [-900, -580], [-760, -760], [-600, -980], [-470, -1150], [-380, -1265], [-100, -1270], [170, -1262], [420, -1250], [700, -1215], [815, -1160]] },
];

/** The river from the foot of the dam through Harborview to the sea: [x, z, water level, half width]. */
const RIVER: [number, number, number, number][] = [
  [190, 624, 37, 7], [196, 520, 31, 8], [190, 420, 26, 9], [150, 300, 21, 10], [140, 250, 19.5, 10], [110, 140, 16, 11],
  [60, -60, 10, 12], [10, -170, 5.6, 15], [0, -195, 4.6, 16], [0, -680, 1.6, 16], [50, -760, 1.3, 17], [110, -880, 0.9, 18],
  [160, -1100, 0.4, 20], [170, -1185, 0.25, 22], [180, -1320, 0, 28], [190, -1600, 0, 34],
];
/** The creek through Riverdale. */
const CREEK: [number, number, number, number][] = [
  [-900, 760, 28, 4], [-1050, 560, 19, 5], [-1200, 390, 11, 6], [-1360, 270, 5, 7], [-1560, 160, 1.2, 8], [-1780, 140, 0, 10],
];
/** Canal reach through the city: quay walls instead of banks. */
const CANAL = { x: 0, z0: -680, z1: -195 };
const RIVERS = [RIVER, CREEK];

/** Nearest river point: distance, water level and half width there. */
function riverAt(x: number, z: number): { d: number; wl: number; hw: number } {
  let best = { d: Infinity, wl: 0, hw: 0 };
  for (const r of RIVERS)
    for (let i = 0; i < r.length - 1; i++) {
      const a = r[i]!, b = r[i + 1]!;
      const [d, t] = segDist(x, z, a[0], a[1], b[0], b[1]);
      if (d < best.d) best = { d, wl: a[2] + (b[2] - a[2]) * t, hw: a[3] + (b[3] - a[3]) * t };
    }
  return best;
}

// ---------------------------------------------------------------------------------------------
// Sites: buildings planned before the terrain so each gets level ground

type Door = '+x' | '-x' | '+z' | '-z';
interface Site {
  kind: 'house' | 'block' | 'tower' | 'shed' | 'hall';
  x: number; z: number; w: number; d: number;
  floors: number;
  door: Door;
  vis: VisualMat;
  poi: number;
  tier: 1 | 2 | 3;
  /** Tower: total height. Shed: wall height. */
  h?: number;
}

function nearLine(x: number, z: number, clear: number, kinds?: LineKind[]): boolean {
  for (const l of LINES) {
    if (kinds && !kinds.includes(l.kind)) continue;
    const hw = SPEC[l.kind].hw;
    for (let i = 0; i < l.pts.length - 1; i++) {
      const a = l.pts[i]!, b = l.pts[i + 1]!;
      if (segDist(x, z, a[0], a[1], b[0], b[1])[0] < hw + clear) return true;
    }
  }
  return false;
}

export function planSites(): Site[] {
  const s: Site[] = [];
  const r = rng(SEED + 31);
  const overlaps = (x: number, z: number, w: number, d: number, gap: number) =>
    s.some((o) => Math.abs(o.x - x) < (o.w + w) / 2 + gap && Math.abs(o.z - z) < (o.d + d) / 2 + gap);
  const styles: VisualMat[] = ['brick', 'concrete', 'superstructure', 'wall_inner'];
  const facing = (x: number, z: number): Door => {
    // door toward the nearest line
    let best = Infinity, door: Door = '-z';
    for (const l of LINES)
      for (let i = 0; i < l.pts.length - 1; i++) {
        const a = l.pts[i]!, b = l.pts[i + 1]!;
        const [d, t] = segDist(x, z, a[0], a[1], b[0], b[1]);
        if (d < best) {
          best = d;
          const px = a[0] + (b[0] - a[0]) * t - x, pz = a[1] + (b[1] - a[1]) * t - z;
          door = Math.abs(px) > Math.abs(pz) ? (px > 0 ? '+x' : '-x') : pz > 0 ? '+z' : '-z';
        }
      }
    return door;
  };
  /** Scatter houses around a place, off the roads and out of the water. */
  const village = (id: string, n: number, rad: number, cx: number, cz: number, vis: VisualMat[]) => {
    const pi = poiOf(id);
    for (let k = 0, tries = 0; k < n && tries < n * 40; tries++) {
      // a point on the disc: rejection in the square
      const ux = r() * 2 - 1, uz = r() * 2 - 1;
      if (ux * ux + uz * uz > 1) continue;
      const x = cx + ux * rad, z = cz + uz * rad;
      const w = 9 + Math.floor(r() * 3) * 2, d = 8 + Math.floor(r() * 3) * 2;
      if (nearLine(x, z, Math.max(w, d) / 2 + 4)) continue;
      const rv = riverAt(x, z);
      if (rv.d < rv.hw + Math.max(w, d) / 2 + 10) continue;
      if (lakeE(POND, x, z) < 1.45 || lakeE(LAKE, x, z) < 1.4) continue;
      if (overlaps(x, z, w, d, 7)) continue;
      if (!nearLine(x, z, 40)) continue; // stay near a road
      s.push({ kind: 'house', x, z, w, d, floors: r() < 0.4 ? 2 : 1, door: facing(x, z), vis: vis[Math.floor(r() * vis.length)]!, poi: pi, tier: 1 });
      k++;
    }
  };

  // ---- Harborview City: towers along the river, mid-rises, closed blocks to fill the skyline
  {
    const pi = poiOf('harborview');
    for (let ix = 0; ix < CITY_X.length - 1; ix++) {
      const xa = CITY_X[ix]! + 8, xb = CITY_X[ix + 1]! - 8;
      if (xa < 0 && xb > 0) continue; // the river between the riverside streets
      for (let iz = 0; iz < CITY_Z.length - 1; iz++) {
        const za = CITY_Z[iz + 1]! + 8, zb = CITY_Z[iz]! - 8;
        const core = Math.abs((xa + xb) / 2) < 170 && iz >= 1 && iz <= 2;
        const bw = xb - xa, bd = zb - za;
        if (core) {
          // a tower on a podium, and a mid-rise beside it
          const tw = 22 + Math.floor(r() * 3) * 2, td = 22 + Math.floor(r() * 3) * 2;
          const tx = xa + tw / 2 + 2, tz = za + td / 2 + 2;
          s.push({ kind: 'tower', x: tx, z: tz, w: tw, d: td, floors: 2, door: '-z', vis: 'glass', poi: pi, tier: 3, h: 40 + Math.floor(r() * 5) * 8 });
          s.push({ kind: 'house', x: xb - 10, z: zb - 11, w: 16, d: 18, floors: 4, door: '+z', vis: styles[Math.floor(r() * 2)]!, poi: pi, tier: 3 });
          s.push({ kind: 'block', x: xb - 10, z: za + 12, w: 16, d: 20, floors: 0, door: '-z', vis: 'concrete', poi: pi, tier: 2, h: 14 + Math.floor(r() * 3) * 4 });
        } else {
          // perimeter: two enterable houses and closed blocks
          const cols = bw > 70 ? 3 : 2;
          for (let k = 0; k < cols; k++) {
            const w = bw / cols - 6;
            const x = xa + (k + 0.5) * (bw / cols);
            const north = r() < 0.5;
            const enter = k !== 1;
            if (enter) s.push({ kind: 'house', x, z: north ? zb - 9 : za + 9, w: Math.min(w, 18), d: 14, floors: 2 + Math.floor(r() * 2), door: north ? '+z' : '-z', vis: styles[Math.floor(r() * 4)]!, poi: pi, tier: 2 });
            else s.push({ kind: 'block', x, z: north ? zb - 10 : za + 10, w: Math.min(w, 20), d: 16, floors: 0, door: '-z', vis: styles[Math.floor(r() * 2)]!, poi: pi, tier: 2, h: 10 + Math.floor(r() * 4) * 3 });
            const z2 = north ? za + 10 : zb - 10;
            if (bd > 60) s.push({ kind: 'block', x, z: z2, w: Math.min(w, 20), d: 16, floors: 0, door: '-z', vis: styles[Math.floor(r() * 4)]!, poi: pi, tier: 2, h: 8 + Math.floor(r() * 3) * 3 });
          }
        }
      }
    }
  }

  // ---- villages
  village('riverdale', 13, 130, -1360, 300, ['brick', 'wall_inner', 'superstructure']);
  village('hillside', 13, 140, -950, -740, ['brick', 'superstructure', 'wall_inner']);
  village('lakeside', 11, 140, 690, -620, ['wall_inner', 'brick', 'superstructure']);

  // ---- Pinecrest: ranger station and cabins
  {
    const pi = poiOf('pinecrest');
    s.push({ kind: 'house', x: -1180, z: 760, w: 14, d: 10, floors: 2, door: '+x', vis: 'brick', poi: pi, tier: 2 });
    for (const [x, z] of [[-960, 820], [-900, 600], [-1100, 560], [-1010, 700]] as const)
      s.push({ kind: 'house', x, z, w: 8, d: 7, floors: 1, door: facing(x, z), vis: 'brick', poi: pi, tier: 1 });
  }
  // ---- Northpoint keeper's house, radar and comms buildings, dam control house, observatory
  s.push({ kind: 'house', x: -1372, z: 1128, w: 10, d: 8, floors: 1, door: '-z', vis: 'brick', poi: poiOf('northpoint'), tier: 2 });
  s.push({ kind: 'house', x: -620, z: 1100, w: 18, d: 12, floors: 2, door: '-z', vis: 'concrete', poi: poiOf('radar'), tier: 3 });
  s.push({ kind: 'house', x: -100, z: 980, w: 12, d: 10, floors: 2, door: '-z', vis: 'concrete', poi: poiOf('comms'), tier: 2 });
  s.push({ kind: 'house', x: 345, z: 610, w: 12, d: 10, floors: 2, door: '+z', vis: 'concrete', poi: poiOf('dam'), tier: 2 });
  s.push({ kind: 'house', x: 995, z: 735, w: 14, d: 10, floors: 1, door: '-z', vis: 'concrete', poi: poiOf('vulcan'), tier: 3 });
  // ---- Freight Depot: warehouses north of the yard, station
  {
    const pi = poiOf('freight');
    s.push({ kind: 'shed', x: -820, z: 105, w: 60, d: 26, floors: 1, door: '-z', vis: 'corrugated', poi: pi, tier: 2, h: 10 });
    s.push({ kind: 'shed', x: -600, z: 105, w: 48, d: 24, floors: 1, door: '-z', vis: 'corrugated', poi: pi, tier: 2, h: 9 });
    s.push({ kind: 'house', x: -700, z: 104, w: 20, d: 12, floors: 2, door: '-z', vis: 'brick', poi: pi, tier: 2 });
  }
  // ---- Farmlands
  {
    const pi = poiOf('farmlands');
    s.push({ kind: 'house', x: 430, z: 40, w: 14, d: 11, floors: 2, door: '+x', vis: 'brick', poi: pi, tier: 1 });
    s.push({ kind: 'shed', x: 560, z: 100, w: 30, d: 18, floors: 1, door: '-z', vis: 'corrugated', poi: pi, tier: 1, h: 8 });
    s.push({ kind: 'shed', x: 430, z: -40, w: 24, d: 16, floors: 1, door: '+z', vis: 'corrugated', poi: pi, tier: 1, h: 7 });
  }
  // ---- Military Checkpoint
  {
    const pi = poiOf('checkpoint');
    s.push({ kind: 'house', x: 1130, z: 105, w: 26, d: 10, floors: 1, door: '-z', vis: 'concrete', poi: pi, tier: 3 });
    s.push({ kind: 'house', x: 1215, z: 105, w: 26, d: 10, floors: 1, door: '-z', vis: 'concrete', poi: pi, tier: 3 });
    s.push({ kind: 'house', x: 1175, z: 20, w: 14, d: 12, floors: 2, door: '+z', vis: 'concrete', poi: pi, tier: 3 });
  }
  // ---- Island Airport: terminal, hangars
  {
    const pi = poiOf('airport');
    s.push({ kind: 'hall', x: 1222, z: -390, w: 34, d: 90, floors: 2, door: '+x', vis: 'glass', poi: pi, tier: 3 });
    for (const z of [-560, -650, -740]) s.push({ kind: 'shed', x: 1232, z, w: 46, d: 50, floors: 1, door: '+x', vis: 'corrugated', poi: pi, tier: z === -650 ? 3 : 2, h: 12 });
  }
  // ---- Supply Depot
  {
    const pi = poiOf('supply');
    s.push({ kind: 'shed', x: -1300, z: -300, w: 40, d: 24, floors: 1, door: '-z', vis: 'corrugated', poi: pi, tier: 2, h: 9 });
    s.push({ kind: 'shed', x: -1240, z: -370, w: 40, d: 24, floors: 1, door: '+z', vis: 'corrugated', poi: pi, tier: 2, h: 9 });
    s.push({ kind: 'house', x: -1335, z: -372, w: 14, d: 10, floors: 2, door: '+x', vis: 'concrete', poi: pi, tier: 2 });
  }
  // ---- Fuel Terminal: control building and office
  {
    const pi = poiOf('fuel');
    s.push({ kind: 'house', x: -400, z: -1090, w: 18, d: 12, floors: 2, door: '+z', vis: 'concrete', poi: pi, tier: 2 });
    s.push({ kind: 'shed', x: -225, z: -1135, w: 30, d: 18, floors: 1, door: '+z', vis: 'corrugated', poi: pi, tier: 2, h: 8 });
  }
  // ---- Southbay Port
  {
    const pi = poiOf('southbay');
    s.push({ kind: 'shed', x: 880, z: -1010, w: 56, d: 30, floors: 1, door: '-z', vis: 'corrugated', poi: pi, tier: 3, h: 11 });
    s.push({ kind: 'shed', x: 960, z: -1010, w: 44, d: 30, floors: 1, door: '-z', vis: 'corrugated', poi: pi, tier: 2, h: 10 });
    s.push({ kind: 'house', x: 1120, z: -1040, w: 16, d: 14, floors: 3, door: '-z', vis: 'concrete', poi: pi, tier: 3 });
  }
  // ---- Suncrest Resort: three hotels and the beach bar
  {
    const pi = poiOf('suncrest');
    s.push({ kind: 'house', x: -1150, z: -985, w: 30, d: 14, floors: 5, door: '-z', vis: 'wall_inner', poi: pi, tier: 2 });
    s.push({ kind: 'house', x: -1070, z: -975, w: 24, d: 14, floors: 4, door: '-z', vis: 'superstructure', poi: pi, tier: 2 });
    s.push({ kind: 'house', x: -995, z: -985, w: 26, d: 14, floors: 5, door: '-z', vis: 'wall_inner', poi: pi, tier: 2 });
    s.push({ kind: 'house', x: -1030, z: -1045, w: 10, d: 8, floors: 1, door: '-z', vis: 'brick', poi: pi, tier: 1 });
  }
  // ---- quarry office, bunker guard post, gas station at the interchange
  s.push({ kind: 'house', x: 760, z: 480, w: 12, d: 8, floors: 1, door: '-x', vis: 'corrugated', poi: poiOf('quarry'), tier: 2 });
  s.push({ kind: 'house', x: 515, z: -1095, w: 8, d: 8, floors: 1, door: '+x', vis: 'concrete', poi: poiOf('bunker'), tier: 3 });
  s.push({ kind: 'house', x: -110, z: 330, w: 16, d: 10, floors: 1, door: '-z', vis: 'glass', poi: poiOf('interchange'), tier: 1 });
  return s;
}

// ---------------------------------------------------------------------------------------------
// Terrain build

interface Plan {
  sites: Site[];
  /** Profile per line: height every PROFILE_STEP metres along it. */
  profiles: number[][];
  /** Arc length at each point of each line. */
  arcs: number[][];
}
const PROFILE_STEP = 8;

let plan: Plan | null = null;

function profileAt(li: number, s: number, p: Plan): number {
  const prof = p.profiles[li]!;
  const f = s / PROFILE_STEP;
  const k = Math.max(0, Math.min(prof.length - 2, Math.floor(f)));
  return prof[k]! + (prof[k + 1]! - prof[k]!) * Math.max(0, Math.min(1, f - k));
}

export function buildIslandTerrain(): TerrainData {
  const { x0, z0, cell, sx, sz, seaY } = ISLAND;
  const nx = sx / cell + 1, nz = sz / cell + 1;
  const N = nx * nz;
  const h = new Float32Array(N);
  const m = new Uint8Array(N).fill(255);
  for (let iz = 0; iz < nz; iz++)
    for (let ix = 0; ix < nx; ix++) h[iz * nx + ix] = baseHeight(x0 + ix * cell, z0 + iz * cell);
  const at = (x: number, z: number) => {
    const ix = Math.max(0, Math.min(nx - 1, Math.round((x - x0) / cell)));
    const iz = Math.max(0, Math.min(nz - 1, Math.round((z - z0) / cell)));
    return h[iz * nx + ix]!;
  };
  /** Visit the grid samples inside a rectangle. */
  const each = (ax: number, az: number, bx: number, bz: number, f: (i: number, x: number, z: number) => void) => {
    const i0 = Math.max(0, Math.floor((ax - x0) / cell)), i1 = Math.min(nx - 1, Math.ceil((bx - x0) / cell));
    const j0 = Math.max(0, Math.floor((az - z0) / cell)), j1 = Math.min(nz - 1, Math.ceil((bz - z0) / cell));
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) f(j * nx + i, x0 + i * cell, z0 + j * cell);
  };

  // 1. pads for the places
  for (const p of PADS) {
    const y = Math.max(p.minY ?? -99, p.y ?? at(p.x, p.z));
    each(p.x - p.hw - p.blend, p.z - p.hd - p.blend, p.x + p.hw + p.blend, p.z + p.hd + p.blend, (i, x, z) => {
      const dx = Math.max(0, Math.abs(x - p.x) - p.hw), dz = Math.max(0, Math.abs(z - p.z) - p.hd);
      const d = Math.sqrt(dx * dx + dz * dz);
      if (d >= p.blend) return;
      h[i] = h[i]! + (y - h[i]!) * smooth(p.blend, 0, d);
      if (d === 0 && p.mat !== undefined) m[i] = p.mat;
    });
  }
  const hBase = h.slice();

  // 2. roads and the railway, one after the other (later lines win where they cross)
  const roadMask = new Uint16Array(N);
  const profiles: number[][] = [];
  const arcs: number[][] = [];
  LINES.forEach((l, li) => {
    const sp = SPEC[l.kind];
    const arc = [0];
    for (let i = 1; i < l.pts.length; i++) arc.push(arc[i - 1]! + dist(l.pts[i]![0], l.pts[i]![1], l.pts[i - 1]![0], l.pts[i - 1]![1]));
    const total = arc[arc.length - 1]!;
    const n = Math.max(2, Math.ceil(total / PROFILE_STEP) + 1);
    const raw: number[] = [];
    const floor: number[] = [];
    for (let k = 0; k < n; k++) {
      const s = Math.min(total, k * PROFILE_STEP);
      let seg = 0;
      while (seg < l.pts.length - 2 && arc[seg + 1]! < s) seg++;
      const a = l.pts[seg]!, b = l.pts[seg + 1]!;
      const t = (s - arc[seg]!) / Math.max(1e-6, arc[seg + 1]! - arc[seg]!);
      const x = a[0] + (b[0] - a[0]) * t, z = a[1] + (b[1] - a[1]) * t;
      const src = l.base ? hBase : h;
      const ix = Math.max(0, Math.min(nx - 1, Math.round((x - x0) / cell))), iz = Math.max(0, Math.min(nz - 1, Math.round((z - z0) / cell)));
      raw.push(Math.max(sp.minY, src[iz * nx + ix]!));
      // never below the river's banks: bridges need clearance
      let lo = sp.minY;
      const rv = riverAt(x, z);
      if (rv.d < rv.hw + 26) lo = Math.max(lo, rv.wl + (l.kind === 'rail' ? 5 : l.kind === 'street' ? 3 : 4.2));
      for (const lf of l.lift ?? []) {
        const d = dist(x, z, lf.x, lf.z);
        if (d < lf.r) lo = Math.max(lo, lf.y ?? hBase[Math.round((lf.z - z0) / cell) * nx + Math.round((lf.x - x0) / cell)]! + lf.h);
      }
      floor.push(lo);
    }
    // smooth (box filter), keep above the floor, repeat
    const win = Math.max(1, Math.round(sp.win / PROFILE_STEP / 2));
    let prof = raw.map((v, k) => Math.max(v, floor[k]!));
    for (let it = 0; it < 4; it++) {
      const sm = prof.map((_, k) => {
        let s = 0, c = 0;
        for (let j = -win; j <= win; j++) {
          const v = prof[Math.max(0, Math.min(n - 1, k + j))]!;
          s += v;
          c++;
        }
        return s / c;
      });
      prof = sm.map((v, k) => Math.max(v, floor[k]!));
    }
    profiles.push(prof);
    arcs.push(arc);
    // blend the ground to the profile
    const reach = sp.hw + sp.blend;
    for (let si = 0; si < l.pts.length - 1; si++) {
      const a = l.pts[si]!, b = l.pts[si + 1]!;
      const segLen = arc[si + 1]! - arc[si]!;
      each(Math.min(a[0], b[0]) - reach, Math.min(a[1], b[1]) - reach, Math.max(a[0], b[0]) + reach, Math.max(a[1], b[1]) + reach, (i, x, z) => {
        const [d, t] = segDist(x, z, a[0], a[1], b[0], b[1]);
        if (d >= reach) return;
        // the shoulders of a later line leave an earlier road alone (overpasses, junctions)
        if (d >= sp.hw && roadMask[i] && roadMask[i] !== li + 1) return;
        const s = arc[si]! + t * segLen;
        const f = s / PROFILE_STEP;
        const k = Math.max(0, Math.min(prof.length - 2, Math.floor(f)));
        const y = prof[k]! + (prof[k + 1]! - prof[k]!) * Math.max(0, Math.min(1, f - k));
        h[i] = h[i]! + (y - h[i]!) * smooth(reach, sp.hw + 1, d);
        if (d < sp.hw) m[i] = sp.mat;
        if (d < sp.hw + 3 && !roadMask[i]) roadMask[i] = li + 1;
      });
    }
  });

  // 3. rivers: carve the channel, a valley around it (except under roads), set the water level
  const w = new Float32Array(N).fill(seaY);
  const wet = new Uint8Array(N);
  const rD = new Float32Array(N).fill(Infinity), rWL = new Float32Array(N), rHW = new Float32Array(N);
  for (const r of RIVERS)
    for (let i = 0; i < r.length - 1; i++) {
      const a = r[i]!, b = r[i + 1]!;
      const reach = Math.max(a[3], b[3]) + 170;
      each(Math.min(a[0], b[0]) - reach, Math.min(a[1], b[1]) - reach, Math.max(a[0], b[0]) + reach, Math.max(a[1], b[1]) + reach, (k, x, z) => {
        const [d, t] = segDist(x, z, a[0], a[1], b[0], b[1]);
        if (d >= rD[k]!) return;
        rD[k] = d;
        rWL[k] = a[2] + (b[2] - a[2]) * t;
        rHW[k] = a[3] + (b[3] - a[3]) * t;
      });
    }
  for (let k = 0; k < N; k++) {
    const d = rD[k]!;
    if (d === Infinity) continue;
    const wl = rWL[k]!, hw = rHW[k]!;
    const x = x0 + (k % nx) * cell, z = z0 + Math.floor(k / nx) * cell;
    const canal = Math.abs(x - CANAL.x) < 60 && z > CANAL.z0 && z < CANAL.z1;
    if (d < hw) {
      h[k] = Math.min(h[k]!, wl - 0.8 - 1.8 * smooth(hw, 0, d));
      if (!roadMask[k]) m[k] = TMAT.mud;
    } else if (!canal && !roadMask[k]) {
      const v = wl + 0.9 + (d - hw) * 0.38;
      if (v < h[k]!) {
        h[k] = v;
        if (d < hw + 3 && m[k] === 255 && wl > seaY + 1.5) m[k] = TMAT.mud;
      }
    }
    if (d < hw + 2 && h[k]! < wl) {
      w[k] = wl;
      wet[k] = 1;
    }
  }
  // lakes
  each(LAKE.x - LAKE.rx - 8, LAKE.damZ, LAKE.x + LAKE.rx + 8, LAKE.z + LAKE.rz + 8, (k, x, z) => {
    if (lakeE(LAKE, x, z) < 1.05 && h[k]! < LAKE.y) {
      w[k] = LAKE.y;
      wet[k] = 1;
    }
  });
  each(POND.x - POND.rx - 8, POND.z - POND.rz - 8, POND.x + POND.rx + 8, POND.z + POND.rz + 8, (k, x, z) => {
    if (lakeE(POND, x, z) < 1.05 && h[k]! < POND.y) {
      w[k] = POND.y;
      wet[k] = 1;
    }
  });

  // Harborview: paved blocks inside the street grid, one block left as a lawn in the north-west
  each(CITY_X[0]! - 14, CITY_Z[CITY_Z.length - 1]! - 14, CITY_X[CITY_X.length - 1]! + 14, CITY_Z[0]! + 14, (k, x, z) => {
    if (m[k] !== 255 || wet[k]) return;
    if (x > -210 && x < -120 && z > -300 && z < -205) return; // the park
    m[k] = TMAT.pad;
  });

  // 4. level ground for every building (roads and water keep theirs)
  const p: Plan = { sites: planSites(), profiles, arcs };
  for (const st of p.sites) {
    const hw = st.w / 2 + 3, hd = st.d / 2 + 3, blend = 7;
    const y = Math.max(2.5, at(st.x, st.z));
    each(st.x - hw - blend, st.z - hd - blend, st.x + hw + blend, st.z + hd + blend, (i, x, z) => {
      if (roadMask[i] || wet[i]) return;
      const dx = Math.max(0, Math.abs(x - st.x) - hw), dz = Math.max(0, Math.abs(z - st.z) - hd);
      const d = Math.sqrt(dx * dx + dz * dz);
      if (d >= blend) return;
      h[i] = h[i]! + (y - h[i]!) * smooth(blend, 0, d);
    });
  }
  // the resort pool (3 m deep, water 0.3 m below the deck)
  {
    const y = at(POOL.x, POOL.z);
    POOL.y = y;
    each(POOL.x - POOL.hw, POOL.z - POOL.hd, POOL.x + POOL.hw, POOL.z + POOL.hd, (k) => {
      h[k] = y - 3;
      w[k] = y - 0.3;
      wet[k] = 1;
      m[k] = TMAT.pad;
    });
  }
  // the port: deep water along the quay
  each(800, -1420, 1180, PORT_QUAY - 1, (k) => {
    h[k] = Math.min(h[k]!, -9);
  });
  // let water levels run a little past the shore, so the surface interpolates cleanly to dry land
  for (let pass = 0; pass < 2; pass++) {
    const src = w.slice();
    const srcWet = wet.slice();
    for (let j = 1; j < nz - 1; j++)
      for (let i = 1; i < nx - 1; i++) {
        const k = j * nx + i;
        if (srcWet[k]) continue;
        let lvl = -Infinity;
        for (const o of [k - 1, k + 1, k - nx, k + nx]) if (srcWet[o] && src[o]! > lvl) lvl = src[o]!;
        if (lvl > w[k]! && h[k]! >= lvl - 0.05) {
          w[k] = lvl;
          wet[k] = 2;
        }
      }
  }

  // 5. surfaces from height, slope and place
  for (let iz = 0; iz < nz; iz++)
    for (let ix = 0; ix < nx; ix++) {
      const i = iz * nx + ix;
      if (m[i] !== 255) continue;
      const v = h[i]!;
      const gx = h[iz * nx + Math.min(nx - 1, ix + 1)]! - h[iz * nx + Math.max(0, ix - 1)]!;
      const gz = h[Math.min(nz - 1, iz + 1) * nx + ix]! - h[Math.max(0, iz - 1) * nx + ix]!;
      const slope = Math.sqrt(gx * gx + gz * gz) / (2 * cell);
      const x = x0 + ix * cell, z = z0 + iz * cell;
      const dv = dist(x, z, VX, VZ);
      if (dv < 72) m[i] = TMAT.lava;
      else if (dv < CRATER_R + 4) m[i] = TMAT.basalt;
      else if (v < seaY + 2.4 && v < w[i]! + 2.4 && !(rD[i]! < rHW[i]! + 40 && rWL[i]! > seaY + 0.6)) {
        // shores: sand in the south and west, stones under the cliffs and in the north
        const rocky = z > 520 || slope > 0.5 || dv < VR || dist(x, z, -1400, 1180) < 330;
        m[i] = rocky ? TMAT.rock : TMAT.sand;
      } else if (dist(x, z, QUARRY.x, QUARRY.z) < QUARRY.r + 4) m[i] = TMAT.rock;
      else if (slope > 0.8) m[i] = TMAT.rock;
      else if (dv < VR * 0.72) m[i] = slope > 0.35 || fbm(x * 0.02, z * 0.02, SEED + 16, 2) < 0.25 ? TMAT.basalt : TMAT.rock;
      else if (v > 78 && fbm(x * 0.012, z * 0.012, SEED + 17, 3) > 0.05) m[i] = TMAT.rock;
      else if (dist(x, z, -1040, 690) < 320 + fbm(x * 0.006, z * 0.006, SEED + 13, 2) * 70) m[i] = TMAT.forest;
      else if (Math.abs(x - 520) < 250 && Math.abs(z - 20) < 190) {
        // the patchwork of fields
        const fx = Math.floor((x - 270) / 62), fz = Math.floor((z + 170) / 48);
        const f = hash2(fx, fz, SEED + 14);
        m[i] = f < 0.38 ? TMAT.field : f < 0.8 ? TMAT.crop : TMAT.grass;
      } else if (fbm(x * 0.009, z * 0.009, SEED + 18, 3) > 0.56) m[i] = TMAT.mud;
      else m[i] = TMAT.grass;
    }
  // the lava flow down the north-east flank
  for (const [ax, az, bx, bz] of LAVA_FLOW) {
    each(Math.min(ax, bx) - 12, Math.min(az, bz) - 12, Math.max(ax, bx) + 12, Math.max(az, bz) + 12, (i, x, z) => {
      const [d] = segDist(x, z, ax, az, bx, bz);
      if (d < 6 + hash2(Math.floor(x / 9), Math.floor(z / 9), SEED + 15) * 5 && h[i]! > seaY + 1) m[i] = TMAT.lava;
    });
  }
  plan = p;
  return { x0, z0, cell, nx, nz, h, m, seaY, w };
}

const POOL = { x: -1070, z: -1032, hw: 14, hd: 6, y: 0 };
const PORT_QUAY = -1190;
const LAVA_FLOW: [number, number, number, number][] = [
  [1090, 950, 1170, 1050], [1170, 1050, 1260, 1110], [1260, 1110, 1350, 1220], [1350, 1220, 1420, 1300],
];

// ---------------------------------------------------------------------------------------------
// Structures

const FLOOR_H = 3.2;
const WALL_T = 0.3;

interface Ctx {
  m: MapBuilder;
  loot: LootSpot[];
  r: () => number;
  H: (x: number, z: number) => number;
  features: MapFeature[];
  rooms: RoomDef[];
  doors: { a: Vec3; b: Vec3 }[];
}

function addLoot(c: Ctx, x: number, y: number, z: number, tier: 1 | 2 | 3, poi: number): void {
  c.loot.push({ pos: { x, y, z }, tier, poi });
}

/** Thickness of a floor covering. */
const FLOOR_FINISH_H = 0.02;
/** How the coverings sound and splinter. */
const FINISH_SOUND: Record<FloorFinish, SurfaceMaterial> = {
  floor_wood: 'wood', floor_parquet: 'wood', floor_tile: 'tile', floor_checker: 'tile', floor_white: 'tile', floor_lino: 'tile', floor_carpet: 'carpet',
};

/** Frame around a doorway in a partition (look only, 2 cm proud of the wall). */
function doorFrame(m: MapBuilder, axis: 'x' | 'z', c: number, a: number, b: number, y: number, tint: string): void {
  const t = PARTITION_T / 2 + 0.02, w = 0.07, h = PARTITION_DOOR_H;
  const bar = (a0: number, a1: number, y0: number, y1: number) => {
    if (axis === 'x') m.box(a0, y0, c - t, a1, y1, c + t, 'plaster', 'wood', 0, { noCollide: true, role: 'deco', finish: true, tint });
    else m.box(c - t, y0, a0, c + t, y1, a1, 'plaster', 'wood', 0, { noCollide: true, role: 'deco', finish: true, tint });
  };
  bar(a - w, a + 0.015, y, y + h + w);
  bar(b - 0.015, b + w, y, y + h + w);
  bar(a + 0.015, b - 0.015, y + h - 0.015, y + h + w);
}

/** The nearest spot to (x, z) at least 0.45 m from every wall of its room, for loot. */
function clearOfWalls(plan: FloorPlan, x: number, z: number): { x: number; z: number; theme: string } {
  let best = { x, z, theme: '' }, bd = Infinity;
  for (const q of plan.rooms) {
    const px = Math.min(Math.max(x, q.x0 + 0.45), q.x1 - 0.45), pz = Math.min(Math.max(z, q.z0 + 0.45), q.z1 - 0.45);
    const d = (px - x) ** 2 + (pz - z) ** 2;
    if (d < bd) (bd = d), (best = { x: px, z: pz, theme: q.theme });
  }
  return best;
}

/**
 * A walk-in building: plinth, walls with a door and windows, floors joined by stairs, flat roof
 * with a parapet, a ladder to the roof from two storeys. Loot on every floor.
 */
function building(c: Ctx, x: number, z: number, y: number, w: number, d: number, floors: number, door: Door, vis: VisualMat, poi: number, tier: 1 | 2 | 3, winStep = 4.2, site = -1): void {
  const { m } = c;
  const uses = usesOf(site, floors);
  const x0 = x - w / 2, x1 = x + w / 2, z0 = z - d / 2, z1 = z + d / 2;
  m.box(x0 - 0.2, y - 2.5, z0 - 0.2, x1 + 0.2, y + 0.15, z1 + 0.2, 'concrete', 'concrete');
  const base = y + 0.15;
  // Stair core: a switchback in two lanes along the side wall away from the door. Flights
  // alternate lane and direction, each starts and ends on a free landing, and no flight runs
  // under the next one. (Flow audit: the old flights were stacked in one shaft, so from halfway
  // up the next flight's underside met the climber's head, and each began against a wall.)
  const run = Math.min(4.4, d - 3.5);
  const laneA = door === '-x' ? x1 - WALL_T - 0.75 : x0 + WALL_T + 0.75;
  const laneB = laneA + (door === '-x' ? -1.3 : 1.3);
  const zA = z0 + WALL_T + 1.3; // low (south) end of the flights, a landing in front of it
  const lane = (f: number) => (f % 2 === 0 ? laneA : laneB);
  const windows = (a0: number, a1: number, fy: number, doorAt?: number) => {
    const ops: { a: number; b: number; y0?: number; y1?: number }[] = [];
    if (doorAt !== undefined) ops.push({ a: doorAt - 0.65, b: doorAt + 0.65 });
    for (const s of windowSpans(a0, a1, winStep, doorAt)) ops.push({ ...s, y0: fy + 1.0, y1: fy + 2.2 });
    return ops;
  };
  if (floors > 1) {
    // spine wall between the two lanes, up to a parapet on the top floor: a climber going down
    // one flight cannot step sideways onto the next one going up
    const mid = (laneA + laneB) / 2;
    m.box(mid - 0.04, base, zA, mid + 0.04, base + (floors - 1) * FLOOR_H + 1.05, zA + run, 'wall_inner', 'concrete', BoxFlag.NO_WALK, { role: 'wall' });
  }
  for (let f = 0; f < floors; f++) {
    const fy = base + f * FLOOR_H;
    const ground = f === 0;
    const tint = paintOf(uses[f]!);
    // plastered inside; what shows from the street keeps the building's own material
    const inside = (face: Face): Partial<MapBox> => ({ faces: { [face]: 'plaster' }, tint });
    const at = (side: Door) => (ground && door === side ? (side === '-z' || side === '+z' ? x : z) : undefined);
    m.wallX(x0, x1, z0 + WALL_T / 2, WALL_T, fy, fy + FLOOR_H, vis, windows(x0, x1, fy, at('-z')), 'concrete', 0, inside('+z'));
    m.wallX(x0, x1, z1 - WALL_T / 2, WALL_T, fy, fy + FLOOR_H, vis, windows(x0, x1, fy, at('+z')), 'concrete', 0, inside('-z'));
    m.wallZ(z0 + WALL_T, z1 - WALL_T, x0 + WALL_T / 2, WALL_T, fy, fy + FLOOR_H, vis, windows(z0, z1, fy, at('-x')), 'concrete', 0, inside('+x'));
    m.wallZ(z0 + WALL_T, z1 - WALL_T, x1 - WALL_T / 2, WALL_T, fy, fy + FLOOR_H, vis, windows(z0, z1, fy, at('+x')), 'concrete', 0, inside('-x'));
    // rooms: partitions with doorways, floor coverings, and what each room is used for
    const span = (a0: number, a1: number, side: Door) => {
      const d = at(side);
      return [...windowSpans(a0, a1, winStep, d), ...(d === undefined ? [] : [{ a: d - 0.65, b: d + 0.65 }])];
    };
    const plan = planFloor({
      inner: { x0: x0 + WALL_T, z0: z0 + WALL_T, x1: x1 - WALL_T, z1: z1 - WALL_T },
      use: FLOOR_USES[uses[f]!]!,
      seed: SEED + 7919 * (site + 2) + 131 * f,
      blocked: { '-z': span(x0, x1, '-z'), '+z': span(x0, x1, '+z'), '-x': span(z0, z1, '-x'), '+x': span(z0, z1, '+x') },
      door: ground ? { side: door, at: door === '-z' || door === '+z' ? x : z } : undefined,
      stairs: floors > 1 ? { side: door === '-x' ? '+x' : '-x', width: 2.8, zA, zB: zA + run, low: f > 0 && f % 2 === 0 } : undefined,
    });
    const paint: Partial<MapBox> = { tint, finish: true };
    for (const w of plan.walls) {
      const ops = w.ops.map((o) => ({ ...o, y1: fy + PARTITION_DOOR_H }));
      if (w.axis === 'x') m.wallX(w.a0, w.a1, w.c, PARTITION_T, fy, fy + FLOOR_H - 0.2, 'plaster', ops, 'wood', BoxFlag.PENETRABLE, paint);
      else m.wallZ(w.a0, w.a1, w.c, PARTITION_T, fy, fy + FLOOR_H - 0.2, 'plaster', ops, 'wood', BoxFlag.PENETRABLE, paint);
      for (const o of w.ops) {
        doorFrame(m, w.axis, w.c, o.a, o.b, fy, trimOf(uses[f]!));
        const c0 = (o.a + o.b) / 2, at = (s: number) => (w.axis === 'x' ? { x: c0, y: fy, z: w.c + s } : { x: w.c + s, y: fy, z: c0 });
        c.doors.push({ a: at(-0.6), b: at(0.6) });
      }
    }
    for (const q of plan.rooms) {
      const fin = FLOOR_FINISH[q.theme];
      const e = PARTITION_T / 2;
      if (fin) m.box(q.x0 - e, fy, q.z0 - e, q.x1 + e, fy + FLOOR_FINISH_H, q.z1 + e, fin[0], FINISH_SOUND[fin[0]], 0, { profile: 'walkable', finish: true, ...(fin[1] ? { tint: fin[1] } : {}) });
      c.rooms.push({ ...q, y: fy + (fin ? FLOOR_FINISH_H : 0), h: FLOOR_H - 0.2, site, floor: f });
    }
    for (const q of plan.halls) c.rooms.push({ ...q, theme: 'hall', y: fy, h: FLOOR_H - 0.2, site, floor: f });
    // the opening above each flight spans its whole lane; lane A's opening runs to the side wall
    // so no sliver of floor is left between wall and hole for a climber to hang on
    const hole = (l: number) => {
      let h0 = l - 0.65, h1 = l + 0.65;
      if (l === laneA) {
        if (door === '-x') h1 = x1 - WALL_T;
        else h0 = x0 + WALL_T;
      }
      return { x0: h0, x1: h1, z0: zA, z1: zA + run };
    };
    if (f > 0) m.slab(x0 + WALL_T, x1 - WALL_T, z0 + WALL_T, z1 - WALL_T, fy - 0.2, fy, 'floor_inner', 'concrete', [hole(lane(f - 1))], 0, { faces: { '-y': 'plaster' }, tint: '#e4e1da' });
    if (f < floors - 1) {
      if (f % 2 === 0) m.stairs(laneA, zA, fy, fy + FLOOR_H, '+z', 1.2, run, 'concrete', 'concrete');
      else m.stairs(laneB, zA + run, fy, fy + FLOOR_H, '-z', 1.2, run, 'concrete', 'concrete');
    }
    for (let k = 0; k < 2; k++) {
      // loot clear of the stair core
      const lx = door === '-x' ? x0 + 1.2 + c.r() * (w - 4.6) : x0 + 3.4 + c.r() * (w - 4.6);
      const lz = z0 + 1.2 + c.r() * (d - 2.4);
      const p = clearOfWalls(plan, lx, lz);
      addLoot(c, p.x, fy + (FLOOR_FINISH[p.theme] ? FLOOR_FINISH_H : 0), p.z, tier, poi);
    }
  }
  {
    // the front door, from the ground outside to the floor behind it
    const ox = door === '-x' ? -1 : door === '+x' ? 1 : 0, oz = door === '-z' ? -1 : door === '+z' ? 1 : 0, ex = ox ? x + (ox * w) / 2 : x, ez = oz ? z + (oz * d) / 2 : z, out = { x: ex + ox * 0.75, z: ez + oz * 0.75 };
    c.doors.push({ a: { ...out, y: Math.max(y - 0.05, c.H(out.x, out.z)) }, b: { x: ex - ox * 0.9, y: base, z: ez - oz * 0.9 } });
  }
  const ry = base + floors * FLOOR_H;
  m.slab(x0 + WALL_T, x1 - WALL_T, z0 + WALL_T, z1 - WALL_T, ry - 0.2, ry, 'concrete', 'concrete', [], 0, { faces: { '-y': 'plaster' }, tint: '#e4e1da' });
  const hasLadder = floors >= 2;
  const lx = x + w / 4, lz = z + d / 4;
  // The roof ladder goes on the wall opposite the door, unless the ground there falls away (a
  // quay edge over the water, a cliff): then beside the door, which is always on reachable ground.
  // `facing` is the way the climber looks: toward the wall. The ladder stands on the plinth's
  // face (0.2 m proud of the wall) and starts at the ground the climber stands on: mounted on
  // the wall itself it put the climber inside the plinth (flow audit: 83 of 92 roof ladders).
  const P = 0.2;
  const opposite: Record<Door, Door> = { '-z': '+z', '+z': '-z', '-x': '+x', '+x': '-x' };
  const groundAt = (side: Door) =>
    side === '+z' ? c.H(lx, z1 + 0.7) : side === '-z' ? c.H(lx, z0 - 0.7) : side === '+x' ? c.H(x1 + 0.7, lz) : c.H(x0 - 0.7, lz);
  const fallsAway = (side: Door) => groundAt(side) < base - 2.4;
  let ls = opposite[door];
  if (fallsAway(ls) && !fallsAway(door)) ls = door;
  const gapX = (zSide: '-z' | '+z') => (hasLadder && ls === zSide ? [{ a: lx - 0.6, b: lx + 0.6, y0: ry, y1: ry + 0.9 }] : []);
  const gapZ = (xSide: '-x' | '+x') => (hasLadder && ls === xSide ? [{ a: lz - 0.6, b: lz + 0.6, y0: ry, y1: ry + 0.9 }] : []);
  m.wallX(x0, x1, z0 + 0.1, 0.2, ry, ry + 0.9, vis, gapX('-z'), 'concrete');
  m.wallX(x0, x1, z1 - 0.1, 0.2, ry, ry + 0.9, vis, gapX('+z'), 'concrete');
  m.wallZ(z0 + 0.2, z1 - 0.2, x0 + 0.1, 0.2, ry, ry + 0.9, vis, gapZ('-x'), 'concrete');
  m.wallZ(z0 + 0.2, z1 - 0.2, x1 - 0.1, 0.2, ry, ry + 0.9, vis, gapZ('+x'), 'concrete');
  if (hasLadder) {
    // on a deck or a pier (water or a drop on every side) the ladder starts on the plinth itself
    const foot = (side: Door) => (fallsAway(side) ? base : Math.min(base, groundAt(side)));
    if (ls === '+z') m.ladder(lx, z1 + P, foot(ls), ry, '-z', 0.6);
    else if (ls === '-z') m.ladder(lx, z0 - P, foot(ls), ry, '+z', 0.6);
    else if (ls === '+x') m.ladder(x1 + P, lz, foot(ls), ry, '-x', 0.6);
    else m.ladder(x0 - P, lz, foot(ls), ry, '+x', 0.6);
  }
  addLoot(c, x + (c.r() - 0.5) * (w - 3), ry, z + (c.r() - 0.5) * (d - 3), tier, poi);
}

/** A closed block or tower: solid, with a roof you can land on. */
function block(c: Ctx, x: number, z: number, y: number, w: number, d: number, h: number, vis: VisualMat): void {
  const { m } = c;
  m.box(x - w / 2 - 0.2, y - 2.5, z - d / 2 - 0.2, x + w / 2 + 0.2, y + 0.15, z + d / 2 + 0.2, 'concrete', 'concrete');
  m.box(x - w / 2, y + 0.15, z - d / 2, x + w / 2, y + h, z + d / 2, vis, 'concrete');
  // roof kerb and a plant room
  m.box(x - w / 2 + 0.1, y + h, z - d / 2 + 0.1, x + w / 2 - 0.1, y + h + 0.7, z - d / 2 + 0.3, 'concrete', 'concrete');
  m.box(x - w / 2 + 0.1, y + h, z + d / 2 - 0.3, x + w / 2 - 0.1, y + h + 0.7, z + d / 2 - 0.1, 'concrete', 'concrete');
  if (w > 10) m.box(x - 2.5, y + h, z - 2, x + 2.5, y + h + 3, z + 2, 'concrete', 'concrete');
}

/** Large open shed (hangar, warehouse): one big door, a mezzanine with loot, crates inside. */
function shed(c: Ctx, x: number, z: number, y: number, w: number, d: number, h: number, door: Door, poi: number, tier: 1 | 2 | 3): void {
  const { m } = c;
  // local frame: u runs along the door wall, v points out through the door
  const alongX = door === '-z' || door === '+z';
  const U = alongX ? w : d, V = alongX ? d : w;
  const sg = door === '+z' || door === '+x' ? 1 : -1;
  const P = (u: number, v: number): [number, number] => (alongX ? [x + u, z + v * sg] : [x + v * sg, z + u]);
  const B = (u0: number, v0: number, u1: number, v1: number, y0: number, y1: number, vis: VisualMat, mat: 'metal' | 'concrete' | 'grate' | 'wood', flags = 0, extra: Partial<MapBox> = {}) => {
    const [ax, az] = P(u0, v0), [bx, bz] = P(u1, v1);
    m.box(Math.min(ax, bx), y0, Math.min(az, bz), Math.max(ax, bx), y1, Math.max(az, bz), vis, mat, flags, extra);
  };
  // power-floated, sealed concrete
  B(-U / 2 - 0.2, -V / 2 - 0.2, U / 2 + 0.2, V / 2 + 0.2, y - 2.5, y + 0.15, 'concrete', 'concrete', 0, { faces: { '+y': 'floor_lino' }, tint: '#9da2a4' });
  const b = y + 0.15;
  // front wall with the big door, back wall with a small one
  const fv = V / 2 - 0.15, bv = -V / 2 + 0.15;
  B(-U / 2, fv - 0.15, -U * 0.36, fv + 0.15, b, b + h, 'corrugated', 'metal');
  B(U * 0.36, fv - 0.15, U / 2, fv + 0.15, b, b + h, 'corrugated', 'metal');
  B(-U * 0.36, fv - 0.15, U * 0.36, fv + 0.15, b + h * 0.72, b + h, 'corrugated', 'metal');
  B(-U / 2, bv - 0.15, -0.7, bv + 0.15, b, b + h, 'corrugated', 'metal');
  B(0.7, bv - 0.15, U / 2, bv + 0.15, b, b + h, 'corrugated', 'metal');
  B(-0.7, bv - 0.15, 0.7, bv + 0.15, b + 2.3, b + h, 'corrugated', 'metal');
  // side walls with a door each
  for (const su of [-1, 1]) {
    const u = su * (U / 2 - 0.15);
    B(u - 0.15, -V / 2 + 0.3, u + 0.15, -1, b, b + h, 'corrugated', 'metal');
    B(u - 0.15, 1, u + 0.15, V / 2 - 0.3, b, b + h, 'corrugated', 'metal');
    B(u - 0.15, -1, u + 0.15, 1, b + 2.3, b + h, 'corrugated', 'metal');
  }
  B(-U / 2, -V / 2, U / 2, V / 2, b + h, b + h + 0.3, 'corrugated', 'metal');
  // mezzanine along the back wall, stairs up to its front edge
  const mv0 = -V / 2 + 0.3, mv1 = -V / 2 + 4.3;
  B(-U / 2 + 0.3, mv0, U / 2 - 0.3, mv1, b + 3.8, b + 4.0, 'grate', 'grate');
  const [sx, sz] = P(-U / 2 + 1.6, mv1 + 5.2);
  const back: Door = alongX ? (sg > 0 ? '-z' : '+z') : sg > 0 ? '-x' : '+x';
  m.stairs(sx, sz, b, b + 4.0, back, 1.2, 5.2, 'grate', 'grate');
  for (let k = 0; k < 4; k++) {
    const [lx, lz] = P(-U / 2 + 4 + c.r() * (U - 8), mv1 + 7 + c.r() * Math.max(1, V - 14));
    addLoot(c, lx, b, lz, tier, poi);
  }
  for (let k = 0; k < 2; k++) {
    const [lx, lz] = P(-U / 2 + 4 + c.r() * (U - 8), (mv0 + mv1) / 2);
    addLoot(c, lx, b + 4.0, lz, tier, poi);
  }
  for (let k = 0; k < 4; k++) {
    const [cx, cz] = P(-U / 2 + 5 + c.r() * (U - 10), V * 0.1 + c.r() * V * 0.25);
    m.box(cx - 0.65, b, cz - 0.65, cx + 0.65, b + 1.3, cz + 0.65, 'crate', 'wood', BoxFlag.PENETRABLE);
  }
}

/** Round-ish storage tank (fuel, silo): three overlapping boxes, a ladder and a railed roof. */
function tank(c: Ctx, x: number, z: number, y0: number, r: number, h: number, vis: VisualMat, loot?: { poi: number; tier: 1 | 2 | 3 }): void {
  const { m } = c;
  const k = r * 0.42;
  // a concrete foundation a little wider than the tank, so the ladder starts on a floor
  let y = y0;
  m.box(x - r - 1.2, y - 2.5, z - r - 1.2, x + r + 1.2, y + 0.15, z + r + 1.2, 'concrete', 'concrete');
  y += 0.15;
  m.box(x - r, y, z - k, x + r, y + h, z + k, vis, 'metal');
  m.box(x - k, y, z - r, x + k, y + h - 0.02, z + r, vis, 'metal');
  m.box(x - r * 0.78, y, z - r * 0.78, x + r * 0.78, y + h - 0.04, z + r * 0.78, vis, 'metal');
  m.ladder(x, z - r, y, y + h, '+z', 0.6);
  if (loot) addLoot(c, x + r * 0.3, y + h, z, loot.tier, loot.poi);
}

/** Watchtower: legs, a railed platform with a roof, a ladder. */
function watchtower(c: Ctx, x: number, z: number, y: number, h: number, poi: number): void {
  const { m } = c;
  for (const [dx, dz] of [[-1.6, -1.6], [1.6, -1.6], [-1.6, 1.6], [1.6, 1.6]]) m.box(x + dx - 0.15, y, z + dz - 0.15, x + dx + 0.15, y + h + 2.6, z + dz + 0.15, 'steel_dark', 'metal');
  m.box(x - 1.9, y + h - 0.2, z - 1.9, x + 1.9, y + h, z + 1.9, 'grate', 'grate');
  m.box(x - 2.1, y + h + 2.6, z - 2.1, x + 2.1, y + h + 2.8, z + 2.1, 'corrugated', 'metal');
  m.rail(x - 1.9, z + 1.9, x + 1.9, z + 1.9, y + h);
  m.rail(x - 1.9, z - 1.9, x - 0.4, z - 1.9, y + h);
  m.rail(x - 1.9, z - 1.9, x - 1.9, z + 1.9, y + h);
  m.rail(x + 1.9, z - 1.9, x + 1.9, z + 1.9, y + h);
  m.ladder(x + 0.4, z - 1.9, y, y + h, '+z', 0.6);
  addLoot(c, x, y + h, z, 3, poi);
}

/** Chain-link fence between two points on one axis. */
function fence(c: Ctx, x0: number, z0: number, x1: number, z1: number, y: number, gaps: { a: number; b: number }[] = []): void {
  if (Math.abs(z1 - z0) < 0.01) c.m.wallX(Math.min(x0, x1), Math.max(x0, x1), z0, 0.1, y, y + 2.6, 'chainlink', gaps, 'metal', BoxFlag.SHOOT_THROUGH);
  else c.m.wallZ(Math.min(z0, z1), Math.max(z0, z1), x0, 0.1, y, y + 2.6, 'chainlink', gaps, 'metal', BoxFlag.SHOOT_THROUGH);
}

/** A ship-to-shore gantry crane straddling the quay, its boom over the water (-z). */
function crane(c: Ctx, x: number, z: number, y: number, poi: number): void {
  const { m } = c;
  for (const [dx, dz] of [[-8, -12], [8, -12], [-8, 12], [8, 12]]) m.box(x + dx - 0.7, y, z + dz - 0.7, x + dx + 0.7, y + 36, z + dz + 0.7, 'steel_yellow', 'metal');
  m.box(x - 8.7, y + 36, z - 12.7, x + 8.7, y + 38, z + 12.7, 'steel_yellow', 'metal');
  m.box(x - 1.6, y + 38, z - 52, x + 1.6, y + 40.5, z + 22, 'steel_yellow', 'metal');
  m.box(x - 2.2, y + 33, z - 14, x + 2.2, y + 36, z - 9, 'superstructure', 'metal');
  m.ladder(x - 8, z + 12.7, y, y + 38, '-z', 0.6);
  addLoot(c, x + 5, y + 38, z, 3, poi);
}

/** A cargo ship moored along the quay (along x), deck containers, bridge at the stern. */
function ship(c: Ctx, x: number, z: number, len: number, poi: number): void {
  const { m } = c;
  const hw = 11, deck = 8.5;
  m.box(x - len / 2, -6, z - hw, x + len / 2, deck, z + hw, 'hull', 'metal');
  m.box(x - len / 2 + 2, deck, z - hw, x + len / 2 - 2, deck + 1.1, z - hw + 0.3, 'hull', 'metal');
  m.box(x - len / 2 + 2, deck, z + hw - 0.3, x + len / 2 - 2, deck + 1.1, z + hw, 'hull', 'metal');
  // bow
  m.box(x + len / 2, -6, z - hw * 0.6, x + len / 2 + 8, deck + 2, z + hw * 0.6, 'hull_red', 'metal');
  // bridge at the stern: a stack you can climb inside
  building(c, x - len / 2 + 12, z, deck, 16, 18, 4, '+x', 'superstructure', poi, 3);
  // containers on deck
  const colors: ContainerColor[] = ['red', 'blue', 'teal', 'grey', 'orange', 'white'];
  for (let bay = 0; bay < Math.floor((len - 40) / 14); bay++)
    for (const row of [-5.5, -2.8, 0, 2.8, 5.5]) {
      if (c.r() < 0.25) continue;
      const n = 1 + Math.floor(c.r() * 3);
      const stack = Array.from({ length: n }, () => colors[Math.floor(c.r() * colors.length)]!);
      m.containerStack(x - len / 2 + 30 + bay * 14, z + row, 12.19, stack, deck, { kinds: stack.map((_, k) => (k === 0 && c.r() < 0.25 ? 'room' : 'closed')), brand: Math.floor(c.r() * 6) });
      if (n === 1) addLoot(c, x - len / 2 + 30 + bay * 14, deck + 2.6, z + row, 3, poi);
    }
  // gangway: stairs up along the quay, a short bridge across to the deck
  const gx = x + 42;
  m.stairs(gx, PORT_QUAY + 1.6, PORT_Y + 0.15, deck, '+x', 1.6, 13, 'grate', 'grate');
  m.box(gx + 12.6, deck - 0.2, z + hw - 0.6, gx + 15, deck, PORT_QUAY + 2.4, 'grate', 'grate', 0, { profile: 'walkable' });
}
const PORT_Y = 3.4;

// ---------------------------------------------------------------------------------------------

let cached: MapDef | null = null;

/** `bare` leaves the library's models out (for the tool that places them). */
export function buildMeridianIsland(o: { bare?: boolean } = {}): MapDef {
  if (cached && !o.bare) return cached;
  const td = buildIslandTerrain();
  const terrain = new Heightfield(td);
  const P = plan!;
  const m = new MapBuilder();
  const loot: LootSpot[] = [];
  const features: MapFeature[] = [];
  const H = (x: number, z: number) => terrain.heightAt(x, z);
  const rooms: RoomDef[] = [];
  const c: Ctx = { m, loot, r: rng(SEED + 99), H, features, rooms, doors: [] };

  // ---- planned buildings
  P.sites.forEach((s, si) => {
    const y = H(s.x, s.z);
    if (s.kind === 'house') building(c, s.x, s.z, y, s.w, s.d, s.floors, s.door, s.vis, s.poi, s.tier, 4.2, si);
    else if (s.kind === 'hall') building(c, s.x, s.z, y, s.w, s.d, s.floors, s.door, s.vis, s.poi, s.tier, 3.2, si);
    else if (s.kind === 'shed') {
      shed(c, s.x, s.z, y, s.w, s.d, s.h ?? 9, s.door, s.poi, s.tier);
      rooms.push({ x0: s.x - s.w / 2 + 0.3, z0: s.z - s.d / 2 + 0.3, x1: s.x + s.w / 2 - 0.3, z1: s.z + s.d / 2 - 0.3, theme: SHED_THEMES[si] ?? 'warehouse', y: y + 0.15, h: s.h ?? 9, site: si, floor: 0 });
    }
    else if (s.kind === 'block') block(c, s.x, s.z, y, s.w, s.d, s.h ?? 12, s.vis);
    else if (s.kind === 'tower') {
      // enterable podium, tower above, a helipad on top
      building(c, s.x, s.z, y, s.w, s.d, s.floors, s.door, 'concrete', s.poi, s.tier, 4.2, si);
      const top = y + 0.15 + s.floors * FLOOR_H + 0.9;
      const inset = 3;
      m.box(s.x - s.w / 2 + inset, top, s.z - s.d / 2 + inset, s.x + s.w / 2 - inset, y + (s.h ?? 40), s.z + s.d / 2 - inset, 'glass', 'glass');
      m.box(s.x - 5, y + (s.h ?? 40), s.z - 5, s.x + 5, y + (s.h ?? 40) + 0.4, s.z + 5, 'concrete', 'concrete');
      addLoot(c, s.x, y + (s.h ?? 40) + 0.4, s.z, 3, s.poi);
    }
  });

  // ---- bridges wherever a road or the railway crosses a river
  LINES.forEach((l, li) => {
    const sp = SPEC[l.kind];
    for (let si = 0; si < l.pts.length - 1; si++) {
      const a = l.pts[si]!, b = l.pts[si + 1]!;
      for (const r of RIVERS)
        for (let ri = 0; ri < r.length - 1; ri++) {
          const p = r[ri]!, q = r[ri + 1]!;
          const hit = segCross(a[0], a[1], b[0], b[1], p[0], p[1], q[0], q[1]);
          if (!hit) continue;
          const [t, u] = hit;
          const cx = a[0] + (b[0] - a[0]) * t, cz = a[1] + (b[1] - a[1]) * t;
          const hw = p[3] + (q[3] - p[3]) * u, wl = p[2] + (q[2] - p[2]) * u;
          const s = P.arcs[li]![si]! + t * dist(a[0], a[1], b[0], b[1]);
          const y = profileAt(li, s, P);
          // a river crossed at an angle is wider along the road
          const rl = dist(p[0], p[1], q[0], q[1]), sl = dist(a[0], a[1], b[0], b[1]);
          const skew = Math.max(0.45, Math.abs((b[0] - a[0]) * (q[1] - p[1]) - (b[1] - a[1]) * (q[0] - p[0])) / (rl * sl));
          bridge(c, cx, cz, (b[0] - a[0]) / dist(a[0], a[1], b[0], b[1]), (b[1] - a[1]) / dist(a[0], a[1], b[0], b[1]), hw / skew, sp.hw, y, wl, l.kind === 'rail');
        }
    }
  });
  // the overpass where H1 crosses H2
  {
    const s = P.arcs[0]![6]!;
    const y = profileAt(0, s, P);
    const g = H(IC.x, IC.z + 40);
    m.box(IC.x - 16, y - 1.4, IC.z - 8.5, IC.x + 16, y + 0.05, IC.z + 8.5, 'asphalt', 'asphalt', 0, { profile: 'walkable' });
    m.rail(IC.x - 16, IC.z - 8.5, IC.x + 16, IC.z - 8.5, y + 0.05);
    m.rail(IC.x - 16, IC.z + 8.5, IC.x + 16, IC.z + 8.5, y + 0.05);
    for (const sx of [-1, 1]) m.box(IC.x + sx * 10.6 - 2, g - 2, IC.z - 9, IC.x + sx * 10.6 + 2, y - 1.4, IC.z + 9, 'concrete', 'concrete');
  }

  // ---- Harborview: quay walls along the canal, a plaza fountain, street lamps
  {
    const pi = poiOf('harborview');
    for (const sx of [-1, 1]) {
      const qx = CANAL.x + sx * 16;
      for (let z = CANAL.z0; z < CANAL.z1; z += 50) {
        const za = z, zb = Math.min(CANAL.z1, z + 50);
        m.box(sx < 0 ? qx - 0.4 : qx - 4.2, -1, za, sx < 0 ? qx + 4.2 : qx + 0.4, 6.65, zb, 'concrete', 'concrete');
      }
      for (const z of [-360, -480]) m.rail(qx - sx * 0.3, z - 50, qx - sx * 0.3, z + 50, 6.65);
    }
    void pi;
    // the plaza: an open square with cover
    const py = H(-165, -360);
    for (const [dx, dz] of [[-14, -10], [14, -10], [-14, 10], [14, 10], [0, 0]] as const) m.box(-165 + dx - 1.5, py, -360 + dz - 0.6, -165 + dx + 1.5, py + 1.1, -360 + dz + 0.6, 'concrete', 'concrete');
  }

  // ---- Southbay Port: quay, piers, cranes, container yard, the ship
  {
    const pi = poiOf('southbay');
    const y = PORT_Y;
    m.box(820, -9, PORT_QUAY - 2, 1160, y + 0.15, PORT_QUAY + 2.5, 'concrete', 'concrete');
    for (const px of [840, 1140]) m.box(px - 6, -9, PORT_QUAY - 70, px + 6, y + 0.15, PORT_QUAY - 2, 'concrete', 'concrete', 0, { profile: 'walkable' });
    for (const px of [840, 1140]) for (let k = 1; k <= 3; k++) m.box(px - 6.4, y + 0.15, PORT_QUAY - k * 22 - 0.4, px - 6, y + 0.75, PORT_QUAY - k * 22 + 0.4, 'steel_dark', 'metal');
    for (const x of [900, 960, 1020, 1080]) crane(c, x, PORT_QUAY + 13, y + 0.15, pi);
    const colors: ContainerColor[] = ['red', 'blue', 'teal', 'grey', 'orange', 'yellow', 'green', 'white'];
    for (let row = 0; row < 8; row++)
      for (let col = 0; col < 9; col++) {
        if (c.r() < 0.22 || (col === 4 && row % 3 === 1)) continue;
        const x = 850 + col * 17, z = -1150 + row * 8.5;
        const n = 1 + Math.floor(c.r() * 3);
        const stack = Array.from({ length: n }, () => colors[Math.floor(c.r() * colors.length)]!);
        m.containerStack(x, z, 12.19, stack, y, { kinds: stack.map((_, k) => (k === 0 && c.r() < 0.3 ? 'room' : 'closed')), brand: Math.floor(c.r() * 6) });
        if (n === 1) addLoot(c, x, y + 2.59, z, 2, pi);
        else addLoot(c, x + 7, y, z, 2, pi);
      }
    ship(c, 990, PORT_QUAY - 13.5, 150, pi);
  }

  // ---- Island Airport: runway, taxiway, apron, control tower
  {
    const pi = poiOf('airport');
    const y = H(1320, -390);
    m.box(1397, y - 0.2, -880, 1443, y + 0.06, 100, 'asphalt', 'asphalt', 0, { uv: 0.2 });
    for (let z = -860; z < 80; z += 40) m.box(1419.5, y + 0.06, z, 1420.5, y + 0.075, z + 18, 'concrete', 'concrete', 0, { noCollide: true });
    m.box(1352, y - 0.2, -820, 1372, y + 0.06, 40, 'asphalt', 'asphalt', 0, { uv: 0.2 });
    for (const z of [-800, -390, 20]) m.box(1372, y - 0.2, z - 10, 1397, y + 0.06, z + 10, 'asphalt', 'asphalt', 0, { uv: 0.2 });
    m.box(1250, y - 0.2, -780, 1352, y + 0.05, -230, 'concrete', 'concrete', 0, { uv: 0.25 });
    // control tower: a shaft with a ladder, the cab on top
    const tx = 1225, tz = -260;
    m.box(tx - 3, y, tz - 3, tx + 3, y + 22, tz + 3, 'concrete', 'concrete');
    m.ladder(tx, tz - 3, y, y + 22.2, '+z', 0.6);
    // cab floor with a hatch where the ladder arrives
    m.box(tx - 5, y + 22, tz - 2.4, tx + 5, y + 22.2, tz + 5, 'concrete', 'concrete');
    m.box(tx - 5, y + 22, tz - 5, tx - 0.9, y + 22.2, tz - 2.4, 'concrete', 'concrete');
    m.box(tx + 0.9, y + 22, tz - 5, tx + 5, y + 22.2, tz - 2.4, 'concrete', 'concrete');
    m.wallX(tx - 5, tx + 5, tz + 4.9, 0.2, y + 22.2, y + 25, 'glass', [], 'glass');
    m.wallZ(tz - 4.8, tz + 4.8, tx - 4.9, 0.2, y + 22.2, y + 25, 'glass', [], 'glass');
    m.wallZ(tz - 4.8, tz + 4.8, tx + 4.9, 0.2, y + 22.2, y + 25, 'glass', [], 'glass');
    m.wallX(tx - 5, tx - 0.5, tz - 4.9, 0.2, y + 22.2, y + 25, 'glass', [], 'glass');
    m.wallX(tx + 0.5, tx + 5, tz - 4.9, 0.2, y + 22.2, y + 25, 'glass', [], 'glass');
    m.box(tx - 5.3, y + 25, tz - 5.3, tx + 5.3, y + 25.3, tz + 5.3, 'concrete', 'concrete');
    addLoot(c, tx + 2, y + 22.2, tz + 2, 3, pi);
    // the aircraft come from the model library (tools/world/outdoors.ts)
    features.push({ kind: 'beacon', pos: { x: tx, y: y + 25.6, z: tz }, size: 1 });
  }

  // ---- Military Checkpoint: walls, the gate across H1, watchtowers, sandbag nests
  {
    const pi = poiOf('checkpoint');
    const y = H(1170, 60);
    const gate = [{ a: 51, b: 69 }];
    m.wallZ(-10, 130, 1080, 0.8, y, y + 3.2, 'concrete', gate, 'concrete');
    m.wallZ(-10, 130, 1260, 0.8, y, y + 3.2, 'concrete', gate, 'concrete');
    m.wallX(1080, 1260, -10, 0.8, y, y + 3.2, 'concrete', [], 'concrete');
    m.wallX(1080, 1260, 130, 0.8, y, y + 3.2, 'concrete', [], 'concrete');
    // boom barriers and the guard booths at both gates
    for (const gx of [1086, 1254]) {
      m.box(gx - 0.2, y + 0.9, 51, gx + 0.2, y + 1.1, 60, 'steel_yellow', 'metal', BoxFlag.SHOOT_THROUGH);
      m.box(gx - 2, y, 70, gx + 2, y + 2.8, 74, 'concrete', 'concrete');
    }
    for (const [x, z] of [[1084, -6], [1256, -6], [1084, 126], [1256, 126]] as const) watchtower(c, x, z, y, 6, pi);
    for (const [x, z] of [[1120, 40], [1220, 40], [1170, 80]] as const) {
      m.box(x - 3, y, z - 0.5, x + 3, y + 1.2, z + 0.5, 'gravel', 'sand', BoxFlag.PENETRABLE);
      m.box(x - 3, y, z - 3, x - 2, y + 1.2, z + 0.5, 'gravel', 'sand', BoxFlag.PENETRABLE);
      addLoot(c, x, y, z - 1.5, 3, pi);
    }
    m.containerStack(1110, 0, 12.19, ['green', 'green'], y, { kinds: ['room', 'closed'] });
    m.containerStack(1230, 0, 12.19, ['green'], y, { kinds: ['room'] });
  }

  // ---- Freight Depot: the yard tracks, a water tower
  {
    const pi = poiOf('freight');
    const y = H(-720, 60);
    for (const z of [20, 35, 65, 80]) {
      m.box(-900, y - 0.1, z - 1.7, -540, y + 0.15, z + 1.7, 'ballast', 'gravel');
      for (const dz of [-0.75, 0.75]) m.box(-900, y + 0.15, z + dz - 0.04, -540, y + 0.3, z + dz + 0.04, 'rail', 'metal', 0, { noCollide: true });
    }
    for (const [z, x0, n] of [[20, -870, 5], [35, -780, 4], [65, -850, 3], [80, -700, 6]] as const)
      for (let k = 0; k < n; k++) {
        const x = x0 + k * 16;
        if (c.r() < 0.2) continue;
        // the trains on these tracks come from the model library (tools/world/outdoors.ts); the
        // draws stay, everything placed after them depends on their number
        if (c.r() < 0.35) continue;
        c.r();
        addLoot(c, x, H(x, z + 3), z + 3, 2, pi);
      }
    m.prop('p_watertower', -560, y, 0, 0, false, 1.4);
    m.box(-563, y, -3, -557, y + 14, 3, 'invisible', 'metal');
    for (const x of [-880, -740, -620]) m.prop('p_signal', x, H(x, 44), 44, 0);
  }

  // ---- Fuel Terminal: tanks in bunded yards, a tanker jetty
  {
    const pi = poiOf('fuel');
    const y = H(-300, -1150);
    let n = 0;
    for (const [x, z, r] of [[-390, -1170, 14], [-340, -1210, 12], [-280, -1180, 16], [-220, -1215, 12], [-170, -1170, 13], [-350, -1130, 9]] as const) {
      tank(c, x, z, y + 0.15, r, 10 + r * 0.5, n % 2 ? 'superstructure' : 'wall_inner', n % 2 === 0 ? { poi: pi, tier: 2 } : undefined);
      n++;
    }
    // bund walls
    m.wallX(-420, -140, -1240, 0.6, y, y + 1.2, 'concrete', [{ a: -290, b: -270 }], 'concrete');
    for (let k = 0; k < 6; k++) addLoot(c, -400 + k * 45, y + 0.15, -1112, 2, pi);
  }

  // ---- Supply Depot: fence, containers, loading bays
  {
    const pi = poiOf('supply');
    const y = H(-1270, -330);
    fence(c, -1350, -395, -1190, -395, y, [{ a: -1275, b: -1262 }]);
    fence(c, -1350, -265, -1190, -265, y, [{ a: -1216, b: -1194 }]);
    fence(c, -1350, -395, -1350, -265, y);
    fence(c, -1190, -395, -1190, -265, y, [{ a: -358, b: -336 }]);
    for (const [x, z, st] of [[-1320, -340, ['grey', 'blue']], [-1300, -335, ['orange']], [-1220, -320, ['green', 'grey']]] as const)
      m.containerStack(x, z, 12.19, [...st] as ContainerColor[], y, { kinds: st.map((_, k) => (k === 0 ? 'room' : 'closed')) });
    addLoot(c, -1270, y, -335, 2, pi);
  }

  // ---- Farmlands: silos, hay bales, fences along the fields
  {
    const pi = poiOf('farmlands');
    const y = H(520, 60);
    tank(c, 600, 70, y, 4, 16, 'concrete', { poi: pi, tier: 1 });
    tank(c, 612, 70, y, 4, 16, 'concrete');
    for (let k = 0; k < 14; k++) {
      const x = 300 + c.r() * 440, z = -150 + c.r() * 330;
      if (nearLine(x, z, 4) || nearSite(P.sites, x, z)) continue;
      const g = H(x, z);
      m.box(x - 1, g - 0.1, z - 0.75, x + 1, g + 1.4, z + 0.75, 'crate', 'wood', BoxFlag.PENETRABLE);
    }
    addLoot(c, 470, y, 40, 1, pi);
  }

  // ---- Stonehill Quarry: conveyor, rock piles, the loading silo at the railhead
  {
    const pi = poiOf('quarry');
    tank(c, 810, 432, H(810, 432), 5, 14, 'steel_dark', { poi: pi, tier: 2 });
    for (let k = 0; k < 9; k++) {
      const x = QUARRY.x + (c.r() - 0.5) * 140, z = QUARRY.z + (c.r() - 0.5) * 140;
      if (dist(x, z, QUARRY.x, QUARRY.z) > QUARRY.r - 10) continue;
      const g = H(x, z);
      const rot = c.r() * 6.28, s = 2 + c.r() * 1.5;
      m.prop('rock', x, g - 0.05, z, rot, false, s);
      m.box(x - 0.9 * s, g - 0.5, z - 0.9 * s, x + 0.9 * s, g + 1.45 * s, z + 0.9 * s, 'invisible', 'concrete');
      addLoot(c, x + 3.5, H(x + 3.5, z), z, 2, pi);
    }
  }

  // ---- Ridgelake Dam: the wall, its crest road, the spillway waterfall
  let damCrest = 0;
  {
    const pi = poiOf('dam');
    const yW = H(70, 642), yE = H(310, 642);
    const crest = (damCrest = Math.max(LAKE.y + 2.5, (yW + yE) / 2));
    const foot = H(190, 600) - 1;
    m.box(60, foot, LAKE.damZ - 4, 320, crest, LAKE.damZ + 4, 'concrete', 'concrete');
    m.box(60, foot, LAKE.damZ - 12, 320, foot + (crest - foot) * 0.45, LAKE.damZ - 4, 'concrete', 'concrete');
    m.rail(60, LAKE.damZ - 3.8, 320, LAKE.damZ - 3.8, crest);
    m.rail(60, LAKE.damZ + 3.8, 243.4, LAKE.damZ + 3.8, crest);
    m.rail(248.6, LAKE.damZ + 3.8, 320, LAKE.damZ + 3.8, crest);
    // the valve tower in the lake, with a walkway
    m.box(240, LAKE.y - 12, LAKE.damZ + 16, 252, crest + 6, LAKE.damZ + 28, 'concrete', 'concrete');
    m.box(244, crest - 0.3, LAKE.damZ + 4, 248, crest, LAKE.damZ + 16, 'grate', 'grate', 0, { profile: 'walkable' });
    addLoot(c, 246, crest + 6, LAKE.damZ + 22, 3, pi);
    addLoot(c, 120, crest, LAKE.damZ, 2, pi);
    features.push({ kind: 'waterfall', pos: { x: 190, y: crest - 1, z: LAKE.damZ - 4 }, size: 14, height: crest - 1 - 37 });
    features.push({ kind: 'spray', pos: { x: 190, y: 37, z: LAKE.damZ - 18 }, size: 16 });
  }

  // ---- Comms Tower: a lattice mast with a ladder and platforms
  {
    const pi = poiOf('comms');
    const x = -60, z = 1010, y = H(x, z);
    for (const [dx, dz] of [[-2, -2], [2, -2], [-2, 2], [2, 2]]) m.box(x + dx - 0.2, y, z + dz - 0.2, x + dx + 0.2, y + 48, z + dz + 0.2, 'steel_dark', 'metal');
    for (let k = 1; k <= 3; k++) {
      m.box(x - 2.4, y + k * 14 - 0.2, z - 1.7, x + 2.4, y + k * 14, z + 2.4, 'grate', 'grate');
      addLoot(c, x + 1, y + k * 14, z + 1, k === 3 ? 3 : 2, pi);
    }
    m.ladder(x, z - 1.7, y, y + 42, '+z', 0.6);
    for (const dz of [-6, 6]) m.box(x + 8 - 1.5, y, z + dz - 1.5, x + 8 + 1.5, y + 3, z + dz + 1.5, 'steel_dark', 'metal');
    features.push({ kind: 'beacon', pos: { x, y: y + 49, z }, size: 1 });
  }

  // ---- Radar Station: radomes on the hilltop, a fence
  {
    const pi = poiOf('radar');
    const y = H(-600, 1130);
    for (const [x, z, r] of [[-640, 1160, 9], [-560, 1150, 7], [-575, 1095, 6]] as const) {
      m.box(x - r, y, z - r, x + r, y + 3, z + r, 'concrete', 'concrete');
      // the drum stands back 1.4 m from the deck edge: a walkway around it that the ladder tops out on
      const q = r - 1.4;
      m.box(x - q, y + 3, z - q, x + q, y + 3 + r * 0.6, z + q, 'wall_inner', 'metal');
      m.box(x - r * 0.65, y + 3 + r * 0.6, z - r * 0.65, x + r * 0.65, y + 3 + r * 1.05, z + r * 0.65, 'wall_inner', 'metal');
      m.box(x - r * 0.35, y + 3 + r * 1.05, z - r * 0.35, x + r * 0.35, y + 3 + r * 1.25, z + r * 0.35, 'wall_inner', 'metal');
      m.ladder(x, z - r, y, y + 3, '+z', 0.6);
      addLoot(c, x + r - 0.7, y + 3, z, 3, pi);
    }
    fence(c, -670, 1070, -530, 1070, y, [{ a: -626, b: -612 }]);
    fence(c, -670, 1190, -530, 1190, y);
    fence(c, -670, 1070, -670, 1190, y);
    fence(c, -530, 1070, -530, 1190, y);
  }

  // ---- Northpoint Lighthouse
  {
    const pi = poiOf('northpoint');
    const x = -1400, z = 1165, y = H(x, z);
    m.box(x - 4, y, z - 1.7, x + 4, y + 26, z + 1.7, 'superstructure', 'concrete');
    m.box(x - 1.7, y, z - 4, x + 1.7, y + 25.98, z + 4, 'superstructure', 'concrete');
    m.box(x - 3.2, y, z - 3.2, x + 3.2, y + 25.96, z + 3.2, 'superstructure', 'concrete');
    m.ladder(x, z - 4, y, y + 26.3, '+z', 0.6);
    m.box(x - 5, y + 26, z - 3.4, x + 5, y + 26.3, z + 5, 'grate', 'grate');
    m.box(x - 5, y + 26, z - 5, x - 1, y + 26.3, z - 3.4, 'grate', 'grate');
    m.box(x + 1, y + 26, z - 5, x + 5, y + 26.3, z - 3.4, 'grate', 'grate');
    m.rail(x - 5, z + 5, x + 5, z + 5, y + 26.3);
    m.rail(x - 5, z - 5, x - 1, z - 5, y + 26.3);
    m.rail(x + 1, z - 5, x + 5, z - 5, y + 26.3);
    m.rail(x - 5, z - 5, x - 5, z + 5, y + 26.3);
    m.rail(x + 5, z - 5, x + 5, z + 5, y + 26.3);
    m.box(x - 2.2, y + 26.3, z - 2.2, x + 2.2, y + 29.5, z + 2.2, 'glass', 'glass');
    m.box(x - 2.6, y + 29.5, z - 2.6, x + 2.6, y + 30, z + 2.6, 'hull_red', 'metal');
    addLoot(c, x + 3.5, y + 26.3, z + 3.5, 3, pi);
    features.push({ kind: 'beacon', pos: { x, y: y + 28, z }, size: 3 });
  }

  // ---- Vulcan Ridge: lava, smoke, the hazard volume
  {
    const pi = poiOf('vulcan');
    const floorY = H(VX, VZ);
    features.push({ kind: 'lava', pos: { x: VX, y: floorY + 0.2, z: VZ }, size: 72 });
    features.push({ kind: 'smoke', pos: { x: VX, y: floorY + 4, z: VZ }, size: 60 });
    m.trigger('lava', VX - 66, floorY - 2, VZ - 66, VX + 66, floorY + 2.5, VZ + 66);
    for (const [ax, az, bx, bz] of LAVA_FLOW) features.push({ kind: 'lava', pos: { x: (ax + bx) / 2, y: H((ax + bx) / 2, (az + bz) / 2) + 0.2, z: (az + bz) / 2 }, size: 8 });
    for (let k = 0; k < 6; k++) {
      const x = VX + (c.r() - 0.5) * 300, z = VZ - 140 - c.r() * 120;
      addLoot(c, x, H(x, z), z, 3, pi);
    }
  }

  // ---- Bunker Entrance: a portal in the hillside cut, sealed blast doors, sandbags
  {
    const pi = poiOf('bunker');
    const x = 540, zf = -1050, y = H(540, -1090);
    m.box(x - 10, y, zf - 2, x - 6, y + 9, zf + 30, 'concrete', 'concrete');
    m.box(x + 6, y, zf - 2, x + 10, y + 9, zf + 30, 'concrete', 'concrete');
    m.box(x - 10, y + 7, zf - 2, x + 10, y + 9.5, zf + 30, 'concrete', 'concrete');
    m.box(x - 6, y, zf + 6, x + 6, y + 7, zf + 7.5, 'steel_dark', 'metal');
    // retaining walls along the cut
    m.box(x - 17, y - 1, zf - 45, x - 16, y + 6, zf - 2, 'concrete', 'concrete');
    m.box(x + 16, y - 1, zf - 45, x + 17, y + 6, zf - 2, 'concrete', 'concrete');
    for (const dx of [-8, 8]) {
      m.box(x + dx - 3, y, zf - 20, x + dx + 3, y + 1.1, zf - 19, 'gravel', 'sand', BoxFlag.PENETRABLE);
      addLoot(c, x + dx, y, zf - 17, 3, pi);
    }
    // the portal floor
    m.box(x - 6, y - 1, zf - 2, x + 6, y + 0.15, zf + 6, 'concrete', 'concrete');
    addLoot(c, x, y + 0.15, zf + 3, 3, pi);
    m.trigger('bunker_door', x - 6, y, zf + 5, x + 6, y + 7, zf + 8);
  }

  // ---- Suncrest Resort: pool deck, beach umbrellas, the pier
  {
    const pi = poiOf('suncrest');
    const py = POOL.y;
    for (const sx of [-1, 1]) m.box(POOL.x + sx * POOL.hw - 0.5, py - 3, POOL.z - POOL.hd, POOL.x + sx * POOL.hw + 0.5, py + 0.15, POOL.z + POOL.hd, 'concrete', 'tile');
    for (const sz of [-1, 1]) m.box(POOL.x - POOL.hw + 0.5, py - 3, POOL.z + sz * POOL.hd - 0.5, POOL.x + POOL.hw - 0.5, py + 0.15, POOL.z + sz * POOL.hd + 0.5, 'concrete', 'tile');
    m.stairs(POOL.x + POOL.hw - 0.5, POOL.z, py + 0.15, py - 2.9, '-x', 1.6, 4, 'concrete', 'concrete');
    for (let k = 0; k < 10; k++) {
      const x = -1180 + k * 22 + c.r() * 6, z = -1075 - c.r() * 18;
      const g = H(x, z);
      if (g < 0.4) continue;
      m.box(x - 0.06, g, z - 0.06, x + 0.06, g + 2.4, z + 0.06, 'steel_dark', 'metal', BoxFlag.NO_WALK);
      m.box(x - 1.4, g + 2.4, z - 1.4, x + 1.4, g + 2.55, z + 1.4, k % 2 ? 'hull_red' : 'steel_yellow', 'rubber', 0, { noCollide: true });
      if (k % 3 === 0) addLoot(c, x + 1.2, g, z, 1, pi);
    }
    // pier south into the bay
    const pz0 = -1110, pz1 = -1230, px = -1140;
    const pyy = Math.max(1.6, H(px, pz0));
    m.box(px - 2.5, pyy - 0.4, pz1, px + 2.5, pyy, pz0, 'deck', 'wood', 0, { profile: 'walkable' });
    for (let z = pz1 + 4; z < pz0; z += 12) for (const dx of [-2.2, 2.2]) m.box(px + dx - 0.2, -6, z - 0.2, px + dx + 0.2, pyy - 0.4, z + 0.2, 'sleeper', 'wood', BoxFlag.NO_WALK);
    m.box(px - 7, pyy - 0.4, pz1 - 8, px + 7, pyy, pz1, 'deck', 'wood', 0, { profile: 'walkable' });
    addLoot(c, px, pyy, pz1 - 4, 2, pi);
  }

  // ---- Lakeside: a jetty into the pond
  {
    const pi = poiOf('lakeside');
    const jx = POND.x - POND.rx, jz = POND.z;
    m.box(jx - 6, POND.y + 0.3, jz - 1.5, jx + 26, POND.y + 0.7, jz + 1.5, 'deck', 'wood', 0, { profile: 'walkable' });
    for (let k = 0; k < 3; k++) m.box(jx + 4 + k * 10 - 0.15, POND.y - 4, jz - 1.6, jx + 4 + k * 10 + 0.15, POND.y + 0.3, jz - 1.3, 'sleeper', 'wood', BoxFlag.NO_WALK);
    addLoot(c, jx + 24, POND.y + 0.7, jz, 1, pi);
  }

  // ---- Highland Interchange: the gas station canopy
  {
    const y = H(-110, 300);
    m.box(-122, y + 4.8, 290, -98, y + 5.3, 310, 'superstructure', 'metal');
    for (const [dx, dz] of [[-10, -8], [10, -8], [-10, 8], [10, 8]]) m.box(-110 + dx - 0.3, y, 300 + dz - 0.3, -110 + dx + 0.3, y + 4.8, 300 + dz + 0.3, 'concrete', 'concrete');
  }

  // ---- trees: dense pines in Pinecrest, pines on the high ground, broadleaf lower down;
  // never on roads, water, pads, the volcano or the beach
  {
    const tr = rng(SEED + 5);
    const sites = P.sites;
    const onSite = (x: number, z: number) => sites.some((s) => Math.abs(x - s.x) < s.w / 2 + 5 && Math.abs(z - s.z) < s.d / 2 + 5);
    for (let gz = ISLAND.z0 + 40; gz < ISLAND.z0 + ISLAND.sz - 40; gz += 12)
      for (let gx = ISLAND.x0 + 40; gx < ISLAND.x0 + ISLAND.sx - 40; gx += 12) {
        const x = gx + (tr() - 0.5) * 10, z = gz + (tr() - 0.5) * 10;
        const roll = tr(), kind = tr(), sc = tr(), rot = tr();
        const mat = terrain.m[Math.round((z - ISLAND.z0) / ISLAND.cell) * terrain.nx + Math.round((x - ISLAND.x0) / ISLAND.cell)]!;
        if (mat !== TMAT.grass && mat !== TMAT.forest) continue;
        const y = H(x, z);
        if (y < 3.5 || y < terrain.waterAt(x, z) + 1) continue;
        const inWood = mat === TMAT.forest;
        const dense = fbm(x * 0.004, z * 0.004, SEED + 8, 3);
        const pDensity = inWood ? 0.62 : dense > 0.3 ? 0.34 : dense > 0.12 ? 0.08 : 0.012;
        if (roll > pDensity) continue;
        if (nearPadOrLine(x, z, 6) || onSite(x, z)) continue;
        const pine = inWood || y > 34 || z > 450 || kind < 0.25;
        const s = 0.8 + sc * 0.5;
        m.prop(pine ? 'tree_pine' : 'tree_broad', x, y, z, rot * 6.28, false, s);
        m.box(x - 0.3, y, z - 0.3, x + 0.3, y + 6 * s, z + 0.3, 'invisible', 'wood', BoxFlag.NO_WALK | BoxFlag.PENETRABLE, { prop: m.props.length - 1 });
      }
    // rocks: on the volcano's flanks, the highlands and the rocky shores
    for (let k = 0; k < 2600; k++) {
      const x = ISLAND.x0 + 100 + tr() * (ISLAND.sx - 200), z = ISLAND.z0 + 100 + tr() * (ISLAND.sz - 200);
      const sc = tr(), rot = tr();
      const y = H(x, z);
      if (y < 1.2 || y < terrain.waterAt(x, z) + 0.3) continue;
      const mat = terrain.m[Math.round((z - ISLAND.z0) / ISLAND.cell) * terrain.nx + Math.round((x - ISLAND.x0) / ISLAND.cell)]!;
      const rocky = mat === TMAT.rock || mat === TMAT.basalt || (mat === TMAT.grass && y > 40);
      if (!rocky || nearPadOrLine(x, z, 8) || onSite(x, z)) continue;
      const s = 0.6 + sc * 1.8;
      m.prop('rock', x, y - 0.05, z, rot * 6.28, false, s);
      // the boulder model is 2.2 m across and 1.7 m tall at scale 1, rounded: a box a little inside it
      m.box(x - 0.9 * s, y - 0.5, z - 0.9 * s, x + 0.9 * s, y + 1.45 * s, z + 0.9 * s, 'invisible', 'concrete', 0);
    }
  }

  // ---- open-world loot along the roads and in the woods
  {
    const lr = rng(SEED + 7);
    for (let k = 0; k < 320; k++) {
      const x = -1600 + lr() * 3200, z = -1350 + lr() * 2700;
      const y = H(x, z);
      if (y < 2.5 || y < terrain.waterAt(x, z) + 0.2 || dist(x, z, VX, VZ) < CRATER_R) continue;
      addLoot(c, x, y, z, 1, -1);
    }
  }

  // ---- spawns for non-drop modes: Harborview's streets around the plaza
  for (let k = 0; k < 16; k++) {
    const team = k % 2, x = team ? 120 : -120, z = -240 - Math.floor(k / 2) * 52;
    m.spawn(x, H(x, z) + 0.05, z, team ? -Math.PI / 2 : Math.PI / 2, team);
  }
  const showcase = { x: -165, y: H(-165, -380), z: -380 };

  // ---- map edge: invisible walls out at sea
  const { x0, z0, sx, sz } = ISLAND;
  const B = 'invisible' as const;
  m.box(x0 - 2, -30, z0, x0, 400, z0 + sz, B, 'concrete', BoxFlag.INVISIBLE);
  m.box(x0 + sx, -30, z0, x0 + sx + 2, 400, z0 + sz, B, 'concrete', BoxFlag.INVISIBLE);
  m.box(x0, -30, z0 - 2, x0 + sx, 400, z0, B, 'concrete', BoxFlag.INVISIBLE);
  m.box(x0, -30, z0 + sz, x0 + sx, 400, z0 + sz + 2, B, 'concrete', BoxFlag.INVISIBLE);

  // the dam's place is its crest road, not the wall under it
  for (const p of ISLAND_POIS) m.hotspots.push(p.id === 'dam' ? { x: p.x, y: damCrest, z: LAKE.damZ } : { x: p.x, y: H(p.x, p.z), z: p.z });
  // Harborview, where team modes start: the crossings between the two spawn streets
  for (const z of [-300, -420, -540]) for (const x of [-120, -30, 30, 120]) m.hotspots.push({ x, y: H(x, z), z });

  // ---- designed routes (flow audit): the road net is the map's lanes. Points follow the road's
  // own surface, so bridges and overpasses are walked on the deck
  {
    const along = (id: string, skip = 0): [number, number, number][] => {
      const li = LINES.findIndex((l) => l.id === id), l = LINES[li]!, arcs = P.arcs[li]!;
      const out: [number, number, number][] = [];
      const total = arcs[arcs.length - 1]!, n = Math.max(1, Math.round((total - skip) / 70));
      for (let k = 0; k <= n; k++) {
        const s = skip + ((total - skip) * k) / n;
        let i = 0;
        while (i < l.pts.length - 2 && arcs[i + 1]! < s) i++;
        const t = Math.min(1, (s - arcs[i]!) / Math.max(1e-6, arcs[i + 1]! - arcs[i]!));
        const x = l.pts[i]![0] + (l.pts[i + 1]![0] - l.pts[i]![0]) * t, z = l.pts[i]![1] + (l.pts[i + 1]![1] - l.pts[i]![1]) * t, y = profileAt(li, s, P);
        // the profile where a deck carries the road; elsewhere the ground (a later road may have
        // reshaped it where two meet)
        const deck = m.boxes.some((b) => !b.noCollide && b.min.x < x && b.max.x > x && b.min.z < z && b.max.z > z && Math.abs(b.max.y - y) < 0.8);
        out.push([x, deck ? y : H(x, z), z]);
      }
      return out;
    };
    const g = (x: number, z: number): [number, number, number] => [x, H(x, z), z];
    m.route('h1', 'Highway 1', 'primary', 'west to east across the island: fast, open, over H2 at the interchange', along('h1'));
    m.route('h2', 'Highway 2', 'primary', 'north to south through Harborview: joins the heights, the city and the fuel terminal', along('h2'));
    m.route('coast', 'South coast road', 'primary', 'fuel terminal to the port behind the beaches, over the river mouth', along('coast'));
    m.route('port', 'Port road', 'primary', 'city east side through Lakeside to Southbay Port', along('port'));
    m.route('main-street', 'Harborview main street', 'primary', 'spawn street to spawn street over the canal bridge', [g(-120, -420), g(-60, -420), [0, H(-30, -420), -420], g(60, -420), g(120, -420)]);
    m.route('northwest', 'North-west road', 'secondary', 'Riverdale through Pinecrest to the lighthouse: wooded cover on both sides', along('northwest'));
    m.route('radar', 'Radar road', 'secondary', 'forest edge up to the radar station', along('radar'));
    m.route('dam', 'Dam road', 'secondary', 'the high crossing: over the dam crest to the quarry, one exposed kilometre', [...along('dam-w'), [120, damCrest, LAKE.damZ], [190, damCrest, LAKE.damZ], [260, damCrest, LAKE.damZ], ...along('dam-e')]);
    m.route('resort', 'Resort road', 'secondary', 'city west side through Hillside down to Suncrest', along('resort'));
    m.route('supply', 'Supply road', 'secondary', 'links the resort road and the supply depot', along('supply'));
    m.route('depot', 'Depot road', 'secondary', 'freight depot to supply depot, clear of the highway', along('depot'));
    m.route('farm', 'Farm road', 'secondary', 'highway to Lakeside through the fields: low cover, long views', along('farm'));
    m.route('airport', 'Airport link', 'secondary', 'port to the runway', along('airport'));
    m.route('rail', 'Railway line', 'tertiary', 'quiet flank round the whole west and south: cuttings, bridges, no traffic', along('rail'));
    m.route('comms', 'Comms switchback', 'tertiary', 'dirt track up to the mast', along('comms'));
    m.route('crater', 'Crater trail', 'tertiary', 'checkpoint to the foot of Vulcan Ridge', along('crater'));
    m.route('observatory', 'Observatory trail', 'tertiary', 'quarry rim to the observatory below the crater', along('observatory'));
  }
  m.zone('island', x0, -30, z0, x0 + sx, 400, z0 + sz, 'outdoor', false);

  // ---- furniture, vehicles, plant, boats: the model library's pieces (collision only)
  const library = o.bare ? null : givenLibrary('meridian_island');
  if (library) addLibrarySolids(m, library);

  const lines: MapLine[] = [
    ...LINES.map((l, li): MapLine => ({ kind: l.kind, pts: l.pts, width: SPEC[l.kind].hw * 2, prof: P.profiles[li]!.map((v) => Math.round(v * 100) / 100), step: PROFILE_STEP })),
    ...RIVERS.map((r): MapLine => ({ kind: 'river', pts: r.map((p) => [p[0], p[1]] as [number, number]), width: r.map((p) => p[3] * 2) })),
  ];

  let land = 0;
  for (let i = 0; i < td.h.length; i++) if (td.h[i]! > ISLAND.seaY) land++;
  const km2 = (land * ISLAND.cell * ISLAND.cell) / 1e6;

  const map: MapDef = {
    id: 'meridian_island',
    name: 'MERIDIAN ISLAND',
    subtitle: `Island · ${km2.toFixed(1)} km² of land`,
    lore: 'An island off Port Meridian, evacuated when Vulcan Ridge woke: Harborview City on the river, the dam above it, the airport and Southbay Port on the coast.',
    env: 'island',
    terrain,
    pois: ISLAND_POIS,
    loot,
    coves: COVES,
    doors: c.doors,
    lines,
    features,
    showcase: { pos: showcase as Vec3, yaw: 0 },
    boxes: m.boxes,
    containers: m.containers,
    props: m.props,
    lights: m.lights,
    spawns: m.spawns,
    zones: m.zones,
    volumes: m.volumes,
    stairs: m.stairList,
    rooms,
    ...(library ? { library } : {}),
    routes: m.routes,
    capture: m.capture,
    hotspots: m.hotspots,
    bounds: { min: { x: x0, y: -30, z: z0 }, max: { x: x0 + sx, y: 400, z: z0 + sz } },
    killY: -40,
    waterY: ISLAND.seaY,
    variants: {
      overcast_day: {
        id: 'overcast_day', name: 'Bright · Day',
        sky: { top: '#3f74b8', horizon: '#bcd3e6', sun: '#fff3dc' },
        fog: { color: '#adc2d4', density: 0.00085 },
        ambient: 1.0,
        moon: { dir: { x: 0.35, y: -0.82, z: 0.3 }, color: '#fff1d8', intensity: 2.3 },
        rain: 0, lightning: false, wind: 0.5, waves: 0.6, air: 17, exposure: 1.0, clouds: 0.3,
      },
      clear_dusk: {
        id: 'clear_dusk', name: 'Clear · Dusk',
        sky: { top: '#26395a', horizon: '#ff9c5e', sun: '#ffb070' },
        fog: { color: '#71646f', density: 0.0015 },
        ambient: 0.7,
        moon: { dir: { x: 0.8, y: -0.22, z: -0.25 }, color: '#ffb278', intensity: 2.2 },
        rain: 0, lightning: false, wind: 0.3, waves: 0.4, air: 21, exposure: 1.0,
      },
    },
  };
  if (!o.bare) cached = map;
  return map;
}

/** Bridge deck over a river at a crossing: one box along an axis, or short steps on a diagonal. */
function bridge(c: Ctx, cx: number, cz: number, dx: number, dz: number, riverHw: number, roadHw: number, y: number, wl: number, rail: boolean): void {
  const { m } = c;
  const half = riverHw + 8;
  const top = y + 0.05;
  const deckVis: VisualMat = rail ? 'ballast' : 'asphalt';
  const deckMat = rail ? 'gravel' : 'asphalt';
  const piece = (ax: number, az: number, bx: number, bz: number) => m.box(Math.min(ax, bx), top - 1.2, Math.min(az, bz), Math.max(ax, bx), top, Math.max(az, bz), deckVis, deckMat, 0, { profile: 'walkable' });
  if (Math.abs(dx) > 0.92 || Math.abs(dz) > 0.92) {
    const alongX = Math.abs(dx) > Math.abs(dz);
    const a = Math.max(Math.abs(alongX ? dx : dz), 0.5);
    const L = half / a;
    // abutments cover the cut where the channel goes through the embankment
    const ab0 = (riverHw - 4.5) / a, ab1 = (riverHw + 1.5) / a;
    if (alongX) {
      piece(cx - L, cz - roadHw, cx + L, cz + roadHw);
      m.rail(cx - L, cz - roadHw, cx + L, cz - roadHw, top);
      m.rail(cx - L, cz + roadHw, cx + L, cz + roadHw, top);
      if (L > 24) m.box(cx - 1.2, wl - 3, cz - roadHw + 1, cx + 1.2, top - 1.2, cz + roadHw - 1, 'concrete', 'concrete');
      for (const sx of [-1, 1]) m.box(cx + sx * (sx > 0 ? ab0 : ab1), wl - 3, cz - roadHw - 0.5, cx + sx * (sx > 0 ? ab1 : ab0), top - 1.2, cz + roadHw + 0.5, 'concrete', 'concrete');
    } else {
      piece(cx - roadHw, cz - L, cx + roadHw, cz + L);
      m.rail(cx - roadHw, cz - L, cx - roadHw, cz + L, top);
      m.rail(cx + roadHw, cz - L, cx + roadHw, cz + L, top);
      if (L > 24) m.box(cx - roadHw + 1, wl - 3, cz - 1.2, cx + roadHw - 1, top - 1.2, cz + 1.2, 'concrete', 'concrete');
      for (const sz of [-1, 1]) m.box(cx - roadHw - 0.5, wl - 3, cz + sz * (sz > 0 ? ab0 : ab1), cx + roadHw + 0.5, top - 1.2, cz + sz * (sz > 0 ? ab1 : ab0), 'concrete', 'concrete');
    }
    return;
  }
  // diagonal: overlapping square pieces along the road
  const L = half / 0.7;
  for (let s = -L; s <= L; s += roadHw) piece(cx + dx * s - roadHw, cz + dz * s - roadHw, cx + dx * s + roadHw, cz + dz * s + roadHw);
}

/** Do segments ab and pq cross? Returns the positions along both (0..1). */
function segCross(ax: number, az: number, bx: number, bz: number, px: number, pz: number, qx: number, qz: number): [number, number] | null {
  const rx = bx - ax, rz = bz - az, sx = qx - px, sz = qz - pz;
  const den = rx * sz - rz * sx;
  if (Math.abs(den) < 1e-9) return null;
  const t = ((px - ax) * sz - (pz - az) * sx) / den;
  const u = ((px - ax) * rz - (pz - az) * rx) / den;
  return t >= 0 && t <= 1 && u >= 0 && u <= 1 ? [t, u] : null;
}

function nearPadOrLine(x: number, z: number, margin: number): boolean {
  for (const p of PADS) if (Math.abs(x - p.x) < p.hw + margin && Math.abs(z - p.z) < p.hd + margin) return true;
  if (nearLine(x, z, margin)) return true;
  const rv = riverAt(x, z);
  return rv.d < rv.hw + margin;
}

function nearSite(sites: Site[], x: number, z: number): boolean {
  return sites.some((s) => Math.abs(x - s.x) < s.w / 2 + 2 && Math.abs(z - s.z) < s.d / 2 + 2);
}
