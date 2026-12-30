import { BoxFlag, type SurfaceMaterial } from '../world.js';
import { HIGH_STAKES_LIBRARY } from './data/arenaLibrary.js';
import { addLibrarySolids } from './library.js';
import type { DoorDef, EyeDef } from '../house.js';
import type { MachineDef } from '../machines.js';
import { MapBuilder, type Face, type LightDef, type MapBox, type MapDef, type VisualMat } from './types.js';

/**
 * HIGH STAKES — the Meridian Crown, a casino on the Strip (documentation/maps/HIGH_STAKES.md).
 *
 * +z is north, the street with the drive-up; −z the delivery yard behind the kitchen. Three levels:
 *  - UP    (+4.8): gallery round the hall, VIP floor over the bar, suites over the hotel wing, security office over the kitchen
 *  - GROUND (0):   lobby, gaming hall under the dome, bar, pool court, hotel wing, kitchen, count room
 *  - VAULT (−4.8): wine cellar, vault, strongroom
 * What the house does (shutters, staff doors, vault door) stands in house.ts.
 */
export const CROWN = { UP: 4.8, GROUND: 0, VAULT: -4.8, TOP: 9.2, DOME: 13.6 } as const;

type Hole = { x0: number; x1: number; z0: number; z1: number };
type Opening = { a: number; b: number; y0?: number; y1?: number };

/** `bare` leaves the library's models out (for the tool that places them, tools/world/dress.ts). */
export function buildHighStakes(o: { bare?: boolean } = {}): MapDef {
  const m = new MapBuilder();
  const { UP, GROUND: G, VAULT, TOP, DOME } = CROWN;
  const SLAB = 0.4, W = 0.3, P = 0.2, LOW = UP - SLAB;
  m.railVis = 'brass';

  const CREAM = '#e4d8c0', STONE = '#d9cdb4';
  /** What is on the faces of a wall. */
  const on = (f: Partial<Record<Face, VisualMat>>, tint?: string): Partial<MapBox> => ({ faces: f, breaks: 'plaster', ...(tint ? { tint } : {}) });
  /** Every wall as it was built: `trim` below puts frames, panelling and skirting on it. */
  const walls: { axis: 'x' | 'z'; a0: number; a1: number; at: number; t: number; y0: number; y1: number; faces: [VisualMat, VisualMat]; open: Opening[]; outer: boolean }[] = [];
  const wx = (x0: number, x1: number, z: number, y0: number, y1: number, south: VisualMat, north: VisualMat, open: Opening[] = [], t = P, extra: Partial<MapBox> = {}) => {
    walls.push({ axis: 'x', a0: x0, a1: x1, at: z, t, y0, y1, faces: [south, north], open, outer: extra.tint === STONE });
    m.wallX(x0, x1, z, t, y0, y1, 'plaster', open, 'concrete', 0, { ...on({ '-z': south, '+z': north }), tint: CREAM, ...extra });
  };
  const wz = (z0: number, z1: number, x: number, y0: number, y1: number, west: VisualMat, east: VisualMat, open: Opening[] = [], t = P, extra: Partial<MapBox> = {}) => {
    walls.push({ axis: 'z', a0: z0, a1: z1, at: x, t, y0, y1, faces: [west, east], open, outer: extra.tint === STONE });
    m.wallZ(z0, z1, x, t, y0, y1, 'plaster', open, 'concrete', 0, { ...on({ '-x': west, '+x': east }), tint: CREAM, ...extra });
  };
  /** The outside of the house: stone nobody gets through, lined inside. */
  const shell = { breaks: undefined, fixed: true } as Partial<MapBox>;
  const door = (at: number, w = 1.3, h = 2.3): Opening => ({ a: at - w / 2, b: at + w / 2, y1: h });
  const upDoor = (at: number, w = 1.3): Opening => ({ a: at - w / 2, b: at + w / 2, y1: UP + 2.3 });
  const win = (a: number, b: number, y0: number, y1: number): Opening => ({ a, b, y0, y1 });

  // ------------------------------------------------------------------ stairs
  type Flight = { x: number; z: number; y: number; dir: '+x' | '-x' | '+z' | '-z'; w: number; vis: VisualMat; mat: SurfaceMaterial };
  const RUN = 5.4;
  const flights: Flight[] = [
    { x: -9, z: -1.4, y: G, dir: '-z', w: 2.8, vis: 'marble', mat: 'tile' }, { x: 9, z: -1.4, y: G, dir: '-z', w: 2.8, vis: 'marble', mat: 'tile' }, // the hall, up to the south gallery
    { x: -38, z: 15, y: G, dir: '-z', w: 2.8, vis: 'marble', mat: 'tile' }, // lobby
    { x: -20.5, z: -6.2, y: G, dir: '-z', w: 2.2, vis: 'concrete', mat: 'concrete' }, // hotel, behind the lifts
    { x: 41.6, z: 14.4, y: G, dir: '-z', w: 2.4, vis: 'veneer', mat: 'wood' }, // bar
    { x: 14, z: -17.6, y: VAULT, dir: '+z', w: 2.2, vis: 'concrete', mat: 'concrete' }, // count room, down to the strongroom
    { x: -14, z: -20.6, y: VAULT, dir: '+z', w: 2.2, vis: 'concrete', mat: 'concrete' }, // kitchen, down to the wine cellar
    { x: 19, z: -4.6, y: G, dir: '+z', w: 2.2, vis: 'marble', mat: 'tile' }, // pool court, up to the balcony
    { x: 3, z: -23.4, y: G, dir: '+x', w: 2, vis: 'grate', mat: 'grate' }, // yard, staff stairs outside
  ];
  const foot = (f: Flight): Hole => {
    const h = f.w / 2, s = f.dir[0] === '+' ? 1 : -1;
    return f.dir[1] === 'x' ? { x0: Math.min(f.x, f.x + s * RUN), x1: Math.max(f.x, f.x + s * RUN), z0: f.z - h, z1: f.z + h } : { x0: f.x - h, x1: f.x + h, z0: Math.min(f.z, f.z + s * RUN), z1: Math.max(f.z, f.z + s * RUN) };
  };
  for (const f of flights) m.stairs(f.x, f.z, f.y, f.y + 4.8, f.dir, f.w, RUN, f.vis, f.mat);
  const [, , lobbyStair, hotelStair, barStair, countStair, cellarStair] = flights.map(foot) as Hole[];
  /** Rails round a hole in the floor, open on one side. */
  const around = (h: Hole, y: number, open: 'x0' | 'x1' | 'z0' | 'z1') => {
    const e = 0.07;
    if (open !== 'x0') m.rail(h.x0 - e, h.z0, h.x0 - e, h.z1, y);
    if (open !== 'x1') m.rail(h.x1 + e, h.z0, h.x1 + e, h.z1, y);
    if (open !== 'z0') m.rail(h.x0, h.z0 - e, h.x1, h.z0 - e, y);
    if (open !== 'z1') m.rail(h.x0, h.z1 + e, h.x1, h.z1 + e, y);
  };

  // ------------------------------------------------------------------ floors
  const ground = (x0: number, x1: number, z0: number, z1: number, vis: VisualMat, mat: SurfaceMaterial, holes: Hole[] = [], extra: Partial<MapBox> = {}) => m.slab(x0, x1, z0, z1, G - SLAB, G, vis, mat, holes, 0, { fixed: true, ...extra });
  const POOL = { x0: 24, x1: 37, z0: -15, z1: -7 };
  ground(-46, 46, 22, 35.4, 'asphalt', 'asphalt');
  ground(-46, 46, -35.4, -22, 'asphalt', 'asphalt');
  ground(-44, -16, 4, 22, 'marble_floor', 'tile'); // lobby
  ground(-16, 16, 17, 22, 'marble_floor', 'tile'); // vestibule, cloakroom, shop
  ground(-16, 16, -10, 17, 'casino_carpet', 'carpet'); // the hall
  ground(16, 44, 4, 22, 'floor_parquet', 'wood'); // bar
  ground(-28.4, -16, -4, 4, 'marble_dark', 'tile'); // lifts
  ground(-28.4, -16, -13.2, -4, 'floor_lino', 'tile', [], { tint: '#8d8a80' });
  ground(-28.4, -16, -22, -13.2, 'floor_white', 'tile'); // laundry
  ground(-31.6, -28.4, -22, 4, 'casino_carpet', 'carpet');
  ground(-44, -31.6, -22, 4, 'floor_carpet', 'carpet', [], { tint: '#9a8a72' });
  ground(-16, 2, -12.8, -10, 'floor_lino', 'tile', [], { tint: '#8d8a80' }); // staff corridor
  ground(-16, 2, -22, -12.8, 'floor_white', 'tile', [cellarStair!]); // kitchen
  ground(2, 16, -22, -10, 'floor_lino', 'tile', [countStair!], { tint: '#6f7a80' }); // count room
  ground(16, 44, -22, 4, 'marble_floor', 'tile', [POOL]); // pool court
  // the pool: waist-deep, one wades
  m.box(POOL.x0, G - 1.4, POOL.z0, POOL.x1, G - 1.05, POOL.z1, 'floor_white', 'tile', 0, { fixed: true, profile: 'walkable' });
  for (const [a, b, c, d] of [[POOL.x0 - 0.3, POOL.x0, POOL.z0, POOL.z1], [POOL.x1, POOL.x1 + 0.3, POOL.z0, POOL.z1], [POOL.x0, POOL.x1, POOL.z0 - 0.3, POOL.z0], [POOL.x0, POOL.x1, POOL.z1, POOL.z1 + 0.3]] as const) m.box(a, G - 1.4, c, b, G - 0.4, d, 'floor_white', 'tile', 0, { fixed: true });
  // steps out of it on two sides
  for (const [x, s] of [[POOL.x0, 1], [POOL.x1, -1]] as const) for (let k = 0; k < 4; k++) m.box(Math.min(x + s * k * 0.4, x + s * (k + 1) * 0.4), G - 1.05, -12.6, Math.max(x + s * k * 0.4, x + s * (k + 1) * 0.4), G - 0.21 * (k + 1), -9.4, 'floor_white', 'tile', 0, { fixed: true, role: 'stairs' });

  // upper floor: carpet above, coffers below
  const upper = (x0: number, x1: number, z0: number, z1: number, vis: VisualMat, mat: SurfaceMaterial, under: VisualMat, holes: Hole[] = [], extra: Partial<MapBox> = {}) => m.slab(x0, x1, z0, z1, LOW, UP, vis, mat, holes, 0, { breaks: 'concrete', faces: { '-y': under }, ...extra });
  const CHUTE: Hole = { x0: -18.2, x1: -16.8, z0: -21.4, z1: -20 };
  upper(-44, -16, 4, 9.6, 'casino_carpet', 'carpet', 'coffer', [lobbyStair!]); // mezzanine over the lobby
  upper(-44, -31.6, -22, 4, 'floor_carpet', 'carpet', 'plaster', [], { tint: '#a08f78' });
  upper(-31.6, -28.4, -22, 4, 'casino_carpet', 'carpet', 'plaster');
  upper(-28.4, -16, -22, 4, 'floor_carpet', 'carpet', 'plaster', [hotelStair!, CHUTE], { tint: '#7d7466' });
  upper(-16, -13, -10, 17, 'casino_carpet', 'carpet', 'coffer');
  upper(13, 16, -10, 17, 'casino_carpet', 'carpet', 'coffer');
  upper(-13, 13, 14, 17, 'casino_carpet', 'carpet', 'coffer');
  upper(-13, 13, -10, -6.8, 'casino_carpet', 'carpet', 'coffer');
  upper(-16, 16, 17, 22, 'casino_carpet', 'carpet', 'coffer'); // salon over the entrance
  upper(16, 44, 4, 22, 'casino_carpet', 'carpet', 'coffer', [barStair!]); // VIP
  upper(16, 44, 0.8, 4, 'marble_floor', 'tile', 'plaster'); // balcony over the pool
  upper(-16, 16, -22, -10, 'floor_lino', 'tile', 'plaster', [], { tint: '#7c8084' }); // security and staff
  m.box(8.4, UP - 0.1, -24.4, 11.8, UP, -22, 'grate', 'grate', BoxFlag.SHOOT_THROUGH, { profile: 'walkable' }); // landing of the outside stairs

  // roof, with the dome over the middle of the hall
  const R = 6.4, CZ = 3.6;
  const lid = (x0: number, x1: number, z0: number, z1: number, under: VisualMat, holes: Hole[] = []) => m.slab(x0, x1, z0, z1, TOP, TOP + SLAB, 'concrete', 'concrete', holes, 0, { fixed: true, faces: { '-y': under } });
  lid(-44, -16, -22, 4, 'plaster');
  lid(-44, -16, 4, 22, 'coffer');
  lid(-16, 16, -10, 22, 'coffer', [{ x0: -R, x1: R, z0: CZ - R, z1: CZ + R }]);
  lid(-16, 16, -22, -10, 'plaster');
  lid(16, 44, 4, 22, 'coffer');
  for (const s of [-1, 1]) {
    m.box(-R - 0.3, TOP + SLAB, CZ + s * (R + 0.15) - 0.15, R + 0.3, DOME - 1.6, CZ + s * (R + 0.15) + 0.15, 'plaster', 'concrete', 0, { fixed: true, tint: CREAM });
    m.box(s * (R + 0.15) - 0.15, TOP + SLAB, CZ - R, s * (R + 0.15) + 0.15, DOME - 1.6, CZ + R, 'plaster', 'concrete', 0, { fixed: true, tint: CREAM });
  }
  // twelve panes that can be shot out one by one
  for (let i = 0; i < 4; i++) for (let k = 0; k < 3; k++) m.box(-R + (i * 2 * R) / 4 + 0.06, DOME - 1.6, CZ - R + (k * 2 * R) / 3 + 0.06, -R + ((i + 1) * 2 * R) / 4 - 0.06, DOME - 1.52, CZ - R + ((k + 1) * 2 * R) / 3 - 0.06, 'glass', 'glass', BoxFlag.SHOOT_THROUGH);
  for (let i = 0; i <= 4; i++) m.box(-R + (i * 2 * R) / 4 - 0.08, DOME - 1.7, CZ - R, -R + (i * 2 * R) / 4 + 0.08, DOME - 1.45, CZ + R, 'brass', 'metal', 0, { fixed: true });
  for (let k = 1; k < 3; k++) m.box(-R, DOME - 1.69, CZ - R + (k * 2 * R) / 3 - 0.08, R, DOME - 1.46, CZ - R + (k * 2 * R) / 3 + 0.08, 'brass', 'metal', 0, { fixed: true });

  // ------------------------------------------------------------------ outer walls (x −44…44, north block to z 22, wing and kitchen to z −22, the court in the south-east open)
  const FRONT: Opening[] = [
    { a: -34.5, b: -27.5, y1: 3.2 }, // lobby
    win(-42, -37, 0.6, 3.4), win(-25, -19, 0.6, 3.4),
    win(-41, -36, UP + 0.6, UP + 3.4), win(-33.5, -28.5, UP + 0.6, UP + 3.4), win(-26, -21, UP + 0.6, UP + 3.4),
  ];
  const sills = (list: Opening[]) => list; // (named for reading: the windows are glazed further down)
  wx(-44, -16, 22, G, TOP, 'marble', 'plaster', sills(FRONT).filter((q) => (q.y0 ?? 0) < UP), W, { ...shell, tint: STONE });
  wx(-16, 16, 22, G, LOW, 'marble', 'plaster', [{ a: -4.2, b: 4.2, y1: 3.3 }, win(-13.6, -8.4, 1, 3), win(8.4, 13.6, 0.8, 3)], W, { ...shell, tint: STONE });
  wx(-16, 16, 22, UP, TOP, 'damask', 'plaster', [win(-12, -7, UP + 0.9, UP + 3.4), win(-3.5, 3.5, UP + 0.9, UP + 3.4), win(7, 12, UP + 0.9, UP + 3.4)], W, { ...shell, tint: STONE });
  wx(16, 44, 22, G, LOW, 'wood_panel', 'plaster', [win(18.4, 23.6, 1, 3), door(29, 2.4, 2.6), win(34, 40, 1, 3)], W, { ...shell, tint: STONE });
  wx(16, 44, 22, UP, TOP, 'damask', 'plaster', [win(19, 24, UP + 0.9, UP + 3.4), win(27, 32, UP + 0.9, UP + 3.4), win(35, 40, UP + 0.9, UP + 3.4)], W, { ...shell, tint: STONE });
  wz(4, 22, -44, G, TOP, 'plaster', 'marble', [], W, { ...shell, tint: STONE });
  wz(-22, 4, -44, G, LOW, 'plaster', 'plaster', [], W, { ...shell, tint: STONE });
  wz(-22, 4, -44, UP, TOP, 'plaster', 'damask', [], W, { ...shell, tint: STONE });
  wz(0.8, 22, 44, G, LOW, 'wood_panel', 'plaster', [], W, { ...shell, tint: STONE });
  wz(4, 22, 44, UP, TOP, 'damask', 'plaster', [], W, { ...shell, tint: STONE });
  // south
  wx(-44, -16, -22, G, LOW, 'plaster', 'plaster', [door(-30, 2.6, 2.5), win(-41, -38, 1, 2.8), win(-36, -33, 1, 2.8), win(-26, -22, 1.4, 2.8)], W, { ...shell, tint: STONE });
  wx(-44, -16, -22, UP, TOP, 'plaster', 'damask', [win(-41, -37, UP + 0.9, UP + 3), win(-31, -29, UP + 0.9, UP + 3), win(-26, -22, UP + 1, UP + 3)], W, { ...shell, tint: STONE });
  wx(-16, 2, -22, G, LOW, 'brick', 'floor_white', [door(-9, 2.6, 2.4), door(-1.4, 1.5), win(-6, -3, 1.3, 2.6)], W, shell);
  wx(2, 16, -22, G, LOW, 'brick', 'plaster', [], W, shell);
  wx(-16, 16, -22, UP, TOP, 'brick', 'plaster', [win(-14, -10, UP + 1, UP + 2.8), win(-5, 1, UP + 1, UP + 2.8), upDoor(10.2)], W, shell);
  // to the court
  wz(-22, -10, 16, G, LOW, 'plaster', 'plaster', [door(-19.6)], W, { ...shell, tint: STONE });
  wz(-10, 4, 16, G, LOW, 'damask', 'plaster', [], W, { ...shell, tint: STONE });
  wz(-22, 4, 16, UP, TOP, 'damask', 'plaster', [win(-20.4, -17, UP + 1, UP + 3), upDoor(2.4, 1.4)], W, { ...shell, tint: STONE });
  wx(16, 44, 4, G, LOW, 'plaster', 'wood_panel', [door(24, 2.6, 2.7), win(27.5, 32.5, 0.6, 3.2), door(36, 2.6, 2.7)], W, { ...shell, tint: STONE });
  wx(16, 44, 4, UP, TOP, 'plaster', 'damask', [upDoor(21, 1.8), win(23.4, 27, UP + 0.5, UP + 3.2), upDoor(29.4, 1.8), win(31.8, 35.4, UP + 0.5, UP + 3.2), upDoor(38, 1.8)], W, { ...shell, tint: STONE });

  // ------------------------------------------------------------------ inner walls, ground floor
  const LOBBY_HALL = [6.4, 12.4], HALL_BAR = [6.4, 12.4], GATE = 3.4, HIGH = 3;
  // hall
  wz(-10, 17, -16, G, LOW, 'marble', 'damask', [door(-1.2, 2.8, 2.8), ...LOBBY_HALL.map((z) => door(z, GATE, HIGH))], W);
  wz(4, 17, 16, G, LOW, 'damask', 'wood_panel', HALL_BAR.map((z) => door(z, GATE, HIGH)), W);
  wx(-16, 16, 17, G, LOW, 'damask', 'marble', [door(0, 6.2, HIGH)], W);
  wx(-16, 2, -10, G, LOW, 'plaster', 'damask', [door(-12.4, 1.5), door(-3.4, 2.6, 2.5)], W);
  wx(2, 16, -10, G, LOW, 'plaster', 'damask', [win(4, 9.4, 1.05, 2.5)], W);
  // entrance: cloakroom, shop
  wz(17, 22, -16, G, LOW, 'marble', 'wood_panel', [door(19.6, 1.5)]);
  wz(17, 22, -6, G, LOW, 'wood_panel', 'marble', [door(19.6, 1.6)]);
  wz(17, 22, 6, G, LOW, 'marble', 'wood_panel', [door(19.6, 1.6)]);
  wz(17, 22, 16, G, LOW, 'wood_panel', 'wood_panel', [door(19.6, 1.5)]);
  // hotel wing
  wx(-44, -16, 4, G, LOW, 'plaster', 'marble', [door(-30, 2.6, 2.6), door(-22.4, 2.8, 2.8)], W);
  wz(-22, 4, -31.6, G, LOW, 'plaster', 'plaster', [door(1.6, 1.1), door(-6.4, 1.1), door(-20.4, 1.1)]);
  wz(-22, 4, -28.4, G, LOW, 'plaster', 'plaster', [door(-0.6, 2.4, 2.6), door(-9, 1.2), door(-15.4, 1.2)]);
  for (const z of [-4.6, -13.2]) wx(-44, -31.6, z, G, LOW, 'plaster', 'plaster', z > -10 ? [door(-42.6, 1.1)] : [{ a: -39, b: -36.6, y1: 2.5 }]);
  wx(-28.4, -16, -4, G, LOW, 'plaster', 'marble_dark', [door(-26.6, 1.2)]);
  wx(-28.4, -16, -13.2, G, LOW, 'plaster', 'plaster', [door(-27, 1.2)]);
  wz(-22, -10, -16, G, LOW, 'plaster', 'plaster', [door(-14, 1.2), door(-11.2, 1.2)], W);
  // bathrooms of the rooms
  const bath = (x: number, z0: number, z1: number, y: number, top: number, side: -1 | 1) => {
    wz(z0, z1, x, y, top, 'plaster', 'floor_white', []);
    wx(x, -31.6, side > 0 ? z0 : z1, y, top, side > 0 ? 'plaster' : 'floor_white', side > 0 ? 'floor_white' : 'plaster', [{ a: x + 0.5, b: x + 1.5, y1: y + 2.2 }], 0.14);
  };
  bath(-35.4, -4.5, -1.6, G, LOW, -1);
  bath(-35.4, -13.1, -10, G, LOW, -1);
  // kitchen, corridor, stores
  wx(-16, 2, -12.8, G, LOW, 'floor_white', 'plaster', [door(-14, 1.3), door(-7, 2.6), door(0.2, 1.4)]);
  wz(-22, -12.8, -12, G, LOW, 'plaster', 'floor_white', [door(-14.4, 1.3)]);
  // count room: a cage of its own; the way in from the corridor is a door for staff
  wz(-22, -10, 2, G, LOW, 'plaster', 'plaster', [door(-11.2, 1.4)], W, { breaks: 'concrete' });

  // ------------------------------------------------------------------ inner walls, upper floor
  wz(4, 17, -16, UP, TOP, 'marble', 'damask', [upDoor(6.8, 2.2)], W);
  wz(-22, 4, -16, UP, TOP, 'plaster', 'damask', [upDoor(-1.2, 1.8), upDoor(-18.6, 1.2)], W);
  wz(17, 22, -16, UP, TOP, 'marble', 'damask', [], W);
  wz(4, 22, 16, UP, TOP, 'damask', 'damask', [upDoor(6.6, 2.2), upDoor(13.4, 2.2)], W);
  wx(-16, 16, 17, UP, TOP, 'damask', 'damask', [upDoor(-9, 2), { a: -4.4, b: 4.4, y1: UP + 2.9 }, upDoor(9, 2)]);
  wx(-16, 16, -10, UP, TOP, 'plaster', 'damask', [upDoor(-12.4), win(-5.6, 5.6, UP + 0.95, UP + 2.8), upDoor(12.4)], W);
  wx(-44, -16, 4, UP, TOP, 'damask', 'marble', [upDoor(-30, 2), upDoor(-20, 1.6)], W);
  // suites
  wz(-22, 4, -31.6, UP, TOP, 'damask', 'damask', [upDoor(1.6, 1.4), upDoor(-6.4, 1.6), upDoor(-20.4, 1.4)]);
  wz(-22, 4, -28.4, UP, TOP, 'damask', 'plaster', [upDoor(-1.2, 1.8), upDoor(-12, 1.2), upDoor(-15.4, 1.2)]);
  wx(-44, -31.6, -4.6, UP, TOP, 'damask', 'damask', [upDoor(-42.6, 1.1)]);
  wx(-44, -31.6, -13.2, UP, TOP, 'damask', 'damask', [{ a: -40.6, b: -37.4, y1: UP + 2.6 }]); // the two rooms somebody joined
  bath(-35.4, -4.5, -1.6, UP, TOP, -1);
  bath(-35.4, -13.1, -10, UP, TOP, -1);
  wx(-28.4, -16, -4, UP, TOP, 'plaster', 'plaster', [upDoor(-26.6, 1.2)]);
  wx(-28.4, -16, -13.2, UP, TOP, 'plaster', 'plaster', [upDoor(-27, 1.2)]);
  // security, staff
  wx(-16, 16, -16.4, UP, TOP, 'plaster', 'plaster', [upDoor(-11.6), upDoor(11.6)]);
  wz(-16.4, -10, -7, UP, TOP, 'plaster', 'steel_fine', [upDoor(-12.8)]);
  wz(-16.4, -10, 7, UP, TOP, 'steel_fine', 'plaster', [upDoor(-12.8)]);
  // VIP: salon and cigar lounge
  wz(4, 22, 33.6, UP, TOP, 'damask', 'wood_panel', [upDoor(8, 1.8), upDoor(18, 1.8)]);

  // ------------------------------------------------------------------ vault level
  const CEIL = G - SLAB;
  m.box(-16.4, VAULT - SLAB, -22.4, 16.4, VAULT, -9.6, 'concrete', 'concrete', 0, { fixed: true, profile: 'walkable' });
  wx(-16.4, 16.4, -22.2, VAULT, CEIL, 'concrete', 'concrete', [], 0.4, { ...shell, vis: 'concrete' });
  wx(-16.4, 16.4, -9.8, VAULT, CEIL, 'concrete', 'concrete', [], 0.4, { ...shell, vis: 'concrete' });
  wz(-22, -10, -16.2, VAULT, CEIL, 'concrete', 'concrete', [], 0.4, { ...shell, vis: 'concrete' });
  wz(-22, -10, 16.2, VAULT, CEIL, 'concrete', 'concrete', [], 0.4, { ...shell, vis: 'concrete' });
  wz(-22, -10, -8, VAULT, CEIL, 'brick', 'steel_fine', [{ a: -13.6, b: -11.6, y1: VAULT + 2.1 }], 0.5, { ...shell, vis: 'brick' }); // the hole somebody dug
  const VAULT_DOOR = -15.6;
  wz(-22, -10, 3, VAULT, CEIL, 'steel_fine', 'steel_fine', [door(VAULT_DOOR, 2, VAULT + 2.3), { a: -21.3, b: -20.1, y1: VAULT + 1.4 }], 0.5, { ...shell, vis: 'steel_fine' });

  // ------------------------------------------------------------------ glass
  const pane = (axis: 'x' | 'z', at: number, q: Opening) => (axis === 'x' ? m.box(q.a, q.y0!, at - 0.03, q.b, q.y1!, at + 0.03, 'glass', 'glass', BoxFlag.SHOOT_THROUGH) : m.box(at - 0.03, q.y0!, q.a, at + 0.03, q.y1!, q.b, 'glass', 'glass', BoxFlag.SHOOT_THROUGH));
  for (const q of FRONT.filter((q) => q.y0 !== undefined && q.y0 < UP)) pane('x', 22, q);
  for (const q of [win(-13.6, -8.4, 1, 3), win(8.4, 13.6, 0.8, 3), win(-12, -7, UP + 0.9, UP + 3.4), win(-3.5, 3.5, UP + 0.9, UP + 3.4), win(7, 12, UP + 0.9, UP + 3.4), win(18.4, 23.6, 1, 3), win(34, 40, 1, 3), win(19, 24, UP + 0.9, UP + 3.4), win(27, 32, UP + 0.9, UP + 3.4), win(35, 40, UP + 0.9, UP + 3.4)]) pane('x', 22, q);
  for (const q of [win(-41, -38, 1, 2.8), win(-36, -33, 1, 2.8), win(-26, -22, 1.4, 2.8), win(-41, -37, UP + 0.9, UP + 3), win(-31, -29, UP + 0.9, UP + 3), win(-26, -22, UP + 1, UP + 3), win(-6, -3, 1.3, 2.6), win(-14, -10, UP + 1, UP + 2.8), win(-5, 1, UP + 1, UP + 2.8)]) pane('x', -22, q);
  for (const q of [win(27.5, 32.5, 0.6, 3.2), win(23.4, 27, UP + 0.5, UP + 3.2), win(31.8, 35.4, UP + 0.5, UP + 3.2)]) pane('x', 4, q);
  pane('z', 16, win(-20.4, -17, UP + 1, UP + 3));
  pane('x', -10, win(-5.6, 5.6, UP + 0.95, UP + 2.8));
  // the cashier's window: bars of brass
  for (let x = 4.12; x < 9.4; x += 0.24) m.box(x - 0.015, 1.05, -10.02, x + 0.015, 2.5, -9.98, 'brass', 'metal', 0, { noCollide: true });
  m.box(4, 1.05, -10.05, 9.4, 2.5, -9.95, 'invisible', 'metal', BoxFlag.SHOOT_THROUGH | BoxFlag.NO_WALK);

  // ------------------------------------------------------------------ rails: gallery, mezzanine, stairs, balcony
  m.rail(-12.9, -1.4 + 0, -12.9, 13.9, UP);
  m.rail(-12.9, -6.7, -12.9, -1.4, UP);
  m.rail(12.9, -6.7, 12.9, 13.9, UP);
  m.rail(-12.9, 13.9, 12.9, 13.9, UP);
  m.rail(-12.9, -6.7, -10.4, -6.7, UP);
  m.rail(-7.6, -6.7, 7.6, -6.7, UP);
  m.rail(10.4, -6.7, 12.9, -6.7, UP);
  m.rail(-44, 9.7, -39.4, 9.7, UP);
  m.rail(-36.6, 9.7, -16.2, 9.7, UP);
  m.rail(16, 0.9, 17.9, 0.9, UP);
  m.rail(20.1, 0.9, 43.8, 0.9, UP);
  m.rail(43.9, 0.9, 43.9, 3.9, UP);
  around(hotelStair!, UP, 'z0');
  around(barStair!, UP, 'z0');
  around(countStair!, G, 'z1');
  around(cellarStair!, G, 'z1');
  m.rail(8.5, -24.3, 11.7, -24.3, UP);
  m.rail(11.7, -24.3, 11.7, -22.1, UP);
  // the linen chute: a hatch in a low parapet, a heap of linen below
  m.box(CHUTE.x0 - 0.1, UP, CHUTE.z0, CHUTE.x0, UP + 0.5, CHUTE.z1, 'steel_fine', 'metal');
  m.box(CHUTE.x0, UP, CHUTE.z1, CHUTE.x1, UP + 0.5, CHUTE.z1 + 0.1, 'steel_fine', 'metal');
  m.box(CHUTE.x0 - 0.6, G, CHUTE.z0 - 0.2, CHUTE.x1 + 0.4, G + 0.8, CHUTE.z1 + 0.7, 'floor_carpet', 'carpet', 0, { tint: '#e8e4da', breaks: 'fabric', role: 'cover' });

  // ------------------------------------------------------------------ the street and the yard
  for (const s of [-1, 1]) {
    m.box(-46.4, G, s * 35.2 - 0.2, 46.4, G + 1.1, s * 35.2 + 0.2, s > 0 ? 'marble' : 'brick', 'concrete', 0, { fixed: true });
    m.box(-46.4, G + 1.1, s * 35.2 - 0.2, 46.4, G + 8, s * 35.2 + 0.2, 'invisible', 'concrete', BoxFlag.INVISIBLE);
    for (const x of [-1, 1]) {
      const z0 = s > 0 ? 22 : -35.4, z1 = s > 0 ? 35.4 : -22;
      m.box(x * 46.2 - 0.2, G, z0, x * 46.2 + 0.2, G + 4, z1, s > 0 ? 'plaster' : 'brick', 'concrete', 0, { fixed: true, tint: STONE });
      m.box(Math.min(x * 44, x * 46.2), G, s * 22 - 0.15, Math.max(x * 44, x * 46.2), G + 4, s * 22 + 0.15, s > 0 ? 'plaster' : 'brick', 'concrete', 0, { fixed: true, tint: STONE });
    }
  }
  // walls of the court
  wx(16, 44.2, -22, G, 3.6, 'brick', 'plaster', [door(39.4, 2.6, 2.6)], W, { ...shell, tint: STONE });
  wz(-22, 0.8, 44, G, 3.6, 'plaster', 'plaster', [], W, { ...shell, tint: STONE });
  // the canopy over the drive-up
  for (const x of [-9.4, -3.6, 3.6, 9.4]) m.box(x - 0.35, G, 29.6, x + 0.35, 4.6, 30.3, 'marble', 'concrete', 0, { fixed: true });
  m.box(-10.6, 4.6, 22.15, 10.6, 5.1, 31, 'marble', 'concrete', 0, { fixed: true, faces: { '-y': 'coffer' } });
  // columns: lobby, hall under the gallery
  const column = (x: number, z: number, y0: number, y1: number, r = 0.32) => {
    m.box(x - r, y0, z - r, x + r, y1, z + r, 'marble', 'concrete', 0, { fixed: true });
    m.box(x - r - 0.08, y0, z - r - 0.08, x + r + 0.08, y0 + 0.22, z + r + 0.08, 'marble_dark', 'concrete', 0, { noCollide: true });
    m.box(x - r - 0.06, y1 - 0.18, z - r - 0.06, x + r + 0.06, y1, z + r + 0.06, 'brass', 'metal', 0, { noCollide: true });
  };
  for (const x of [-12.6, 12.6]) for (const z of [-6.4, 0.2, 9.4, 13.6]) column(x, z, G, LOW);
  for (const x of [-4.4, 4.4]) column(x, 13.6, G, LOW);
  for (const x of [-32.4, -25.6, -19.2]) column(x, 9.3, G, LOW);
  for (const x of [-36, -25]) column(x, 17, G, TOP, 0.42);

  // ------------------------------------------------------------------ what a wall wears: frames round its openings, panelling with a rail of brass under the wallpaper, skirting, a moulding under the ceiling.
  // Thin and without collision; it goes with the wall when that breaks.
  const F = 0.13, OUT = 0.03;
  for (const w of walls) {
    // which side of an outer wall looks at the street, the yard or the court
    const outside = w.axis === 'x' ? (w.at === 22 ? 1 : w.at === -22 || w.a0 === 16 ? 0 : -1) : w.at === -44 ? 0 : w.at === 44 || w.at === 16 ? 1 : -1;
    for (const s of [0, 1] as const) {
      const face = w.faces[s], street = w.outer && (s === outside || w.y1 === 3.6);
      const staff = w.axis === 'x' ? w.a0 >= -16 && w.a1 <= 16 && w.at <= -10 : w.at > -28 && w.at < 16 && w.a1 <= -10;
      const fine = face === 'damask' || face === 'marble' || face === 'wood_panel' || (face === 'plaster' && !staff);
      if (!fine && face !== 'plaster' && face !== 'floor_white') continue;
      const near = w.at + (s ? 1 : -1) * (w.t / 2), put = (a0: number, y0: number, a1: number, y1: number, vis: VisualMat, out = OUT) => {
        if (a1 - a0 < 0.02 || y1 - y0 < 0.02) return;
        const d0 = Math.min(near, near + (s ? out : -out)), d1 = Math.max(near, near + (s ? out : -out));
        if (w.axis === 'x') m.box(a0, y0, d0, a1, y1, d1, vis, 'wood', 0, { noCollide: true, role: 'deco' });
        else m.box(d0, y0, a0, d1, y1, a1, vis, 'wood', 0, { noCollide: true, role: 'deco' });
      };
      const frame: VisualMat = staff || face === 'floor_white' ? 'steel_dark' : street ? 'marble' : face === 'marble' ? 'marble_dark' : face === 'wood_panel' ? 'brass' : 'veneer';
      const width = face === 'wood_panel' ? 0.07 : F, floor = w.y0;
      // where a shutter runs there is a box of its own
      const list = w.open.map((q) => ({ a: q.a, b: q.b, y0: q.y0 ?? floor, y1: q.y1 ?? floor + 2.3, gate: q.y1 === HIGH })).sort((p, q) => p.a - q.a);
      for (const q of list) {
        if (q.gate) continue;
        const sill = q.y0 > floor + 0.01;
        put(q.a - width, sill ? q.y0 : floor, q.a, q.y1, frame, OUT + 0.012);
        put(q.b, sill ? q.y0 : floor, q.b + width, q.y1, frame, OUT + 0.012);
        put(q.a - width, q.y1, q.b + width, q.y1 + width, frame, OUT + 0.012);
        if (sill) put(q.a - width - 0.04, q.y0 - 0.06, q.b + width + 0.04, q.y0, frame, OUT + 0.05);
      }
      if (street || staff || face === 'floor_white') continue;
      /** A strip along the wall, cut where something opens. */
      const strip = (y0: number, y1: number, vis: VisualMat, out = OUT) => {
        let from = w.a0;
        for (const q of [...list.filter((q) => q.y0 - 0.06 < y1 && q.y1 + width > y0), null]) {
          put(from, y0, q ? q.a - (q.gate ? 0.16 : width) : w.a1, y1, vis, out);
          if (q && q.y0 - 0.06 > y0 + 0.05) put(q.a - width, y0, q.b + width, q.y0 - 0.06, vis, out);
          if (q) from = q.b + (q.gate ? 0.16 : width);
        }
      };
      if (face === 'damask') {
        strip(floor, floor + 0.14, 'marble_dark', OUT + 0.01);
        strip(floor + 0.14, floor + 0.98, 'veneer');
        strip(floor + 0.98, floor + 1.03, 'brass', OUT + 0.02);
        strip(w.y1 - 0.16, w.y1, 'veneer', 0.06);
        strip(w.y1 - 0.2, w.y1 - 0.16, 'brass', 0.04);
      } else strip(floor, floor + (face === 'marble' ? 0.22 : 0.14), face === 'plaster' ? 'veneer' : 'marble_dark');
    }
  }
  // velvet beside the tall windows, on a pole of brass
  const drapes = (axis: 'x' | 'z', at: number, into: 1 | -1, a: number, b: number, y: number, top: number) => {
    const turn = axis === 'x' ? (into > 0 ? 0 : Math.PI) : into * (Math.PI / 2), k = (top - y) / 3.5;
    for (const e of [a - 0.2, b + 0.2]) axis === 'x' ? m.prop('drape', e, y, at + into * 0.03, turn, false, k) : m.prop('drape', at + into * 0.03, y, e, turn, false, k);
    const d = at + into * 0.14;
    if (axis === 'x') m.box(a - 0.75, top - 0.02, d - 0.02, b + 0.75, top + 0.02, d + 0.02, 'brass', 'metal', 0, { noCollide: true });
    else m.box(d - 0.02, top - 0.02, a - 0.75, d + 0.02, top + 0.02, b + 0.75, 'brass', 'metal', 0, { noCollide: true });
  };
  for (const [a, b] of [[-42, -37], [-25, -19]] as const) drapes('x', 21.85, -1, a, b, G, 3.75);
  for (const [a, b] of [[18.4, 23.6], [34, 40]] as const) drapes('x', 21.85, -1, a, b, G, 3.4);
  for (const [a, b] of [[-12, -7], [-3.5, 3.5], [7, 12], [19, 24], [27, 32], [35, 40]] as const) drapes('x', 21.85, -1, a, b, UP, UP + 3.75);
  for (const [a, b] of [[-41, -37]] as const) drapes('x', -21.85, 1, a, b, UP, UP + 3.4);
  for (const [a, b] of [[-41, -38], [-36, -33]] as const) drapes('x', -21.85, 1, a, b, G, 3.1);
  // pictures: [which, x, z, turn, scale], foot 1.15 m over the floor
  const E = Math.PI / 2;
  for (const [y, list] of [
    [G, [[0, 1, -9.84, 0, 1.15], [2, -26.3, 4.16, 0, 1.3], [1, -43.84, 9.6, E, 1.5], [3, -43.84, 16.8, E, 1.5], [0, 43.84, 19, -E, 1.1], [3, 16.16, 9.4, E, 0.95], [2, -31.49, -2.6, E, 0.8], [3, -31.49, -12.4, E, 0.8], [0, -31.49, -16.6, E, 0.8], [1, -28.51, -4.6, -E, 0.8], [2, -28.51, -12.2, -E, 0.8], [0, -43.84, -9, E, 0.9], [2, -43.84, -17.4, E, 0.9], [1, -43.84, 1, E, 0.9]]],
    [UP, [[1, -15.84, 1, E, 1], [2, -15.84, 12, E, 1], [3, 15.84, 10, -E, 1], [0, 15.84, -3.6, -E, 1], [0, -8.6, -9.84, 0, 1], [2, 8.6, -9.84, 0, 1], [3, -25, 4.16, 0, 1.2], [0, -36.6, 4.16, 0, 1.2], [1, 6.4, 17.11, 0, 1], [3, -6.4, 17.11, 0, 1], [2, -15.84, 19.5, E, 1], [0, 15.84, 19.5, -E, 1], [2, 43.84, 9, -E, 1.1], [3, 43.84, 16.4, -E, 1.1], [1, 33.49, 13, -E, 1.2], [0, 33.71, 13, E, 1.2], [1, 16.16, 10, E, 1],
      [2, -43.84, -0.6, E, 1], [3, -43.84, -9, E, 1], [1, -43.84, -17.4, E, 1.1], [0, -31.49, -2.8, E, 0.8], [2, -31.49, -12.4, E, 0.8], [1, -28.51, -6.6, -E, 0.8], [3, -28.51, -18.6, -E, 0.8]]],
  ] as const) for (const [n, x, z, turn, k] of list) m.prop(`painting${n}`, x, y + 1.15, z, turn, false, k);
  // across from the way into the hall; flat, because nothing may narrow the staff passage
  m.prop('painting3', -3.4, 1.05, -12.69, 0, false, 1.4);
  // the tall walls of the lobby carry large ones
  for (const [n, x, z, turn] of [[2, -43.84, 7, E], [0, -43.84, 15.2, E], [1, -31, 21.84, Math.PI], [3, -16.16, 14.8, -E], [1, -16.16, 20, -E]] as const) m.prop(`painting${n}`, x, UP + 0.7, z, turn, false, 2.2);

  // ------------------------------------------------------------------ cover: machines, tables, desks. Our own models (casino.glb) stand in boxes; what a library has comes with the furniture (tools/world/dress.ts)
  const piece = (type: string, x: number, y: number, z: number, turn: number, w: number, h: number, d: number, mat: SurfaceMaterial = 'wood', scale?: number): void => {
    m.prop(type, x, y, z, turn, false, scale);
    m.box(x - w / 2, y, z - d / 2, x + w / 2, y + h, z + d / 2, 'invisible', mat, BoxFlag.PENETRABLE, { role: 'cover', prop: m.props.length - 1 });
  };
  const Q = Math.PI / 2;
  for (const x of [-9.6, 9.6]) for (const z of [3.5, 10.3]) piece('slots5', x, G, z, 0, 1.46, 1.88, 3.84);
  for (const x of [-5.6, 5.6]) piece('slots4', x, G, 9.2, 0, 1.46, 1.88, 2.84);
  // stools: before some of the machines, turned as they were left
  for (const [x, z, t] of [[-10.72, 1.98, 0.3], [-10.7, 4.2, -0.5], [-10.75, 8.8, 0.1], [-10.7, 11.9, 0.9], [-8.48, 1.98, 3.3], [-8.45, 10.3, 2.8], [-8.5, 11.1, 3.6], [10.7, 2.74, 3.4], [10.74, 5, 2.6], [10.7, 9.5, 3.2], [10.72, 11.1, 3.9], [8.5, 1.95, 0.2], [8.46, 3.5, -0.4], [8.5, 8.8, 0.5], [-6.7, 8.5, 0.2], [-4.5, 9.9, 3], [6.72, 8.1, 3.1], [4.5, 8.2, -0.2]] as const) piece('slotstool', x, G, z, t, 0.36, 0.64, 0.36, 'metal');
  piece('roulette', -4.6, G, -3, 0, 2.46, 0.94, 1.36);
  piece('roulette', 5.4, G, 2.6, Math.PI, 2.46, 0.94, 1.36);
  piece('cards', 4.6, G, -3, 0, 2.4, 0.94, 1.3);
  piece('cards', -5.4, G, 2.6, Math.PI, 2.4, 0.94, 1.3);
  // under the chandelier: a round bed of flowers in marble, the bronze whale of the house in its middle
  m.cover(0, 0.27, CZ, 2.9, 0.54, 2.9, 'marble_dark', 'tile');
  m.box(-1.55, 0.54, CZ - 1.55, 1.55, 0.62, CZ + 1.55, 'brass', 'metal', 0, { noCollide: true });
  m.box(-1.3, 0.62, CZ - 1.3, 1.3, 0.64, CZ + 1.3, 'ballast', 'gravel', 0, { noCollide: true, tint: '#4a3828' });
  // (the chandelier over it hangs on a winch: see the machines below)
  m.prop('winch', -15.88, UP + 1.05, 3.6, Q);
  for (const [x, z, t] of [[-9.36, 3.5, Q], [9.36, 10.3, -Q], [5.84, 9.55, Q]] as const) m.prop('jackpot', x, G + 1.88, z, t);
  // ropes: at the way in, before the cashier
  for (const [x, z, t] of [[-3.3, 20.9, Q], [3.3, 20.9, Q], [-3.3, 19.3, Q], [3.3, 19.3, Q]] as const) m.prop('ropepost', x, G, z, t);
  for (const [x, z] of [[4.4, -8.3], [6, -8.3]] as const) m.prop('ropepost', x, G, z, 0);
  // lobby: the back of the reception
  m.box(-16.5, G, 12.9, -16.18, 2.7, 17.4, 'wood_panel', 'wood', 0, { fixed: true });
  m.box(-16.56, 2.7, 12.8, -16.18, 2.8, 17.5, 'brass', 'metal', 0, { noCollide: true });
  // bar: a counter of wood under dark marble with a rail for the feet, a stage
  const counter = (x0: number, z0: number, x1: number, z1: number, y = G) => {
    m.box(x0, y, z0, x1, y + 1.06, z1, 'veneer', 'wood', 0, { role: 'cover' });
    m.box(x0 - 0.1, y + 1.06, z0 - 0.1, x1 + 0.1, y + 1.12, z1 + 0.1, 'marble_dark', 'tile', 0, { role: 'cover' });
  };
  counter(29.6, 9.3, 30.4, 17.1);
  counter(30.6, 9.3, 36.7, 9.9);
  m.box(29.46, 0.16, 9.4, 29.5, 0.2, 17, 'brass', 'metal', 0, { noCollide: true });
  m.box(17, G, 18, 22.4, 0.36, 21.7, 'veneer', 'wood', 0, { fixed: true, profile: 'walkable' });
  piece('piano', 19.6, 0.36, 20, -Q, 2.1, 1, 1.5);
  // count room: the cashiers' desk behind the bars
  counter(4, -10.95, 9.4, -10.25);
  // the vault: the frame of its door, gold
  m.prop('vaultframe', 2.72, VAULT, VAULT_DOOR);
  // pool: the bar, cabins, two beds of plants
  for (const z of [-19, -14.4, -9.8, -5.2]) {
    m.box(40.6, G, z - 0.08, 43.8, 2.3, z + 0.08, 'velvet', 'carpet', 0, { role: 'cover', breaks: 'fabric' });
  }
  counter(26.2, -20.4, 29.8, -19.6);
  const bed = (x: number, z: number, w: number, d: number, h: number) => {
    m.cover(x, h / 2, z, w, h, d, 'marble', 'tile');
    m.box(x - w / 2 + 0.12, h, z - d / 2 + 0.12, x + w / 2 - 0.12, h + 0.02, z + d / 2 - 0.12, 'ballast', 'gravel', 0, { noCollide: true, tint: '#4a3828' });
  };
  bed(21, -13, 1.4, 1.4, 0.8);
  bed(30.6, -3.4, 1.4, 1.4, 0.8);
  // VIP and salon
  piece('roulette', 24.4, UP, 13, 0, 2.46, 0.94, 1.36);
  piece('cards', 28.6, UP, 8.6, Q, 1.3, 0.94, 2.4);
  piece('cards', 0, UP, 19.8, Math.PI, 2.4, 0.94, 1.3);
  piece('cards', 19.4, UP, 16.4, Q, 1.3, 0.94, 2.4);
  piece('roulette', 29.2, UP, 16.8, Q, 1.36, 0.94, 2.46);
  piece('slots4', 32.2, UP, 10.6, 0, 1.46, 1.88, 2.84);
  // security: the wall of screens, the desk under the window
  m.prop('monitors', 0, UP, -16.2, Math.PI);
  m.box(-1.7, UP, -10.8, 1.7, UP + 0.86, -10.2, 'steel_dark', 'metal', 0, { role: 'cover' });
  m.box(-1.8, UP + 0.86, -10.86, 1.8, UP + 0.92, -10.16, 'veneer', 'wood', 0, { role: 'cover' });
  // boxes and rails of the shutters
  const box = (axis: 'x' | 'z', at: number, mid: number, w: number) => {
    const put = (a0: number, y0: number, b0: number, a1: number, y1: number, b1: number, vis: VisualMat) => (axis === 'x' ? m.box(a0, y0, b0, a1, y1, b1, vis, 'metal', 0, { noCollide: true }) : m.box(b0, y0, a0, b1, y1, a1, vis, 'metal', 0, { noCollide: true }));
    for (const s of [-1, 1]) {
      const near = at + s * W / 2, far = at + s * (W / 2 + 0.14);
      put(mid - w / 2 - 0.16, HIGH, Math.min(near, far), mid + w / 2 + 0.16, HIGH + 0.42, Math.max(near, far), 'brass');
      put(mid - w / 2 + (s < 0 ? 0 : w - 0.05), 0, at - 0.09, mid - w / 2 + (s < 0 ? 0.05 : w), HIGH, at + 0.09, 'steel_dark');
    }
  };
  for (const z of LOBBY_HALL) box('z', -16, z, GATE);
  for (const z of HALL_BAR) box('z', 16, z, GATE);
  box('x', 17, 0, 6.2);
  // the hotel's own tower over the wing; the Strip on all sides
  m.prop('far_crown', -30, TOP + SLAB, -9, 0);
  for (const [t, x, z, turn, k] of [['far_strip_a', -70, 108, Math.PI, 1], ['far_strip_b', 22, 116, Math.PI, 1.1], ['far_strip_c', 92, 96, Math.PI + 0.5, 1], ['far_strip_wheel', -14, 150, 0.5, 1.15], ['far_strip_b', -132, 30, Q + 0.3, 1], ['far_strip_c', -108, -40, Q, 0.9], ['far_strip_a', 118, 22, -Q, 1.1], ['far_strip_wheel', 128, -60, -Q + 0.3, 0.8],
    ['far_strip_a', 46, -120, 0, 1.2], ['far_strip_b', -34, -128, 0.1, 1.15], ['far_flats', -88, -92, 0.3, 1], ['far_block_a', 4, -96, 0, 1], ['far_block_c', 92, -98, -0.2, 1], ['far_flats', 60, 160, Math.PI, 1.1], ['far_block_a', -130, 130, 2.4, 1.2]] as const) m.prop(t, x, 0, z, turn, false, k);
  for (const x of [-60, -44, -28, -12, 4, 20, 36, 52]) for (const z of [41.5, 56]) m.prop('far_palm', x + (z > 50 ? 7 : 0), 0, z, x * 1.7 + z, false, 0.9 + ((x * 7 + z) % 5) * 0.05);
  for (const z of [-26, -12, 6, 24]) for (const x of [-56, 57]) m.prop('far_palm', x, 0, z, z, false, 1);
  // the house's name over the canopy
  m.prop('crownsign', 0, 6.4, 30.4);
  // the front of the lifts
  m.box(-23.75, G, -3.85, -23.45, 2.6, -2.3, 'marble_dark', 'tile', 0, { fixed: true });
  m.box(-21.65, G, -3.85, -21.35, 2.6, -2.3, 'marble_dark', 'tile', 0, { fixed: true });
  m.box(-19.55, G, -3.85, -19.25, 2.6, -2.3, 'marble_dark', 'tile', 0, { fixed: true });
  m.box(-23.75, 2.6, -3.85, -19.25, LOW, -2.3, 'marble_dark', 'tile', 0, { fixed: true });
  // street: beds with trees; the cars and what stands in the yard come with the furniture
  bed(-36, 27, 1.6, 5, 0.9);
  bed(33, 32, 5, 1.6, 0.9);
  bed(-3, 26, 1.4, 1.4, 1);
  bed(3, 26, 1.4, 1.4, 1);

  // ------------------------------------------------------------------ lamps
  const gold = '#ffcf8f', amber = '#ffb765', white = '#fff1dc', cold = '#dfeaff', green = '#8fd6a0', rose = '#ff8f86';
  const lamp = (y: number, list: readonly (readonly [number, number])[], color: string, intensity: number, range: number, fixture: LightDef['fixture'] = 'opal') => {
    for (const [x, z] of list) m.light({ kind: 'point', pos: { x, y, z }, color, intensity, range, fixture });
  };
  // hall: under the gallery, over the gallery, the chandelier
  lamp(LOW - 0.15, [[-14.5, -4], [-14.5, 3], [-14.5, 10], [14.5, -4], [14.5, 3], [14.5, 10], [-8, 15.4], [0, 15.4], [8, 15.4], [-7, -8.6], [0, -8.6], [7, -8.6]], gold, 0.6, 9);
  lamp(TOP - 0.2, [[-14.5, -6], [-14.5, 3], [-14.5, 12], [14.5, -6], [14.5, 3], [14.5, 12], [-9.6, 3.4], [9.6, 3.4], [-6, 12.4], [6, 12.4], [-6, -4.8], [6, -4.8]], gold, 0.75, 13);
  lamp(7.4, [[0, CZ]], '#ffdca6', 1.6, 22, 'none');
  /** Lamps on walls: [x, z, the way they look]. */
  const sconces = (y: number, list: readonly (readonly [number, number, 'n' | 's' | 'e' | 'w'])[], color: string, intensity: number, range = 6) => {
    for (const [x, z, to] of list) {
      const dx = to === 'e' ? 1 : to === 'w' ? -1 : 0, dz = to === 'n' ? 1 : to === 's' ? -1 : 0;
      m.light({ kind: 'point', pos: { x: x + dx * 0.115, y, z: z + dz * 0.115 }, dir: { x: dx, y: 0, z: dz }, color, intensity, range, fixture: 'sconce' });
    }
  };
  sconces(2.05, [[-15.85, 2.6, 'e'], [-15.85, 9.4, 'e'], [-15.85, 15.3, 'e'], [-15.85, -6, 'e'], [15.85, 2.6, 'w'], [15.85, 9.4, 'w'], [15.85, 15.3, 'w'], [15.85, -6, 'w'], [-1.2, -9.85, 'n'], [3.2, -9.85, 'n'], [-5.6, 16.85, 's'], [5.6, 16.85, 's']], gold, 0.22);
  sconces(UP + 2.05, [[-15.85, 9.6, 'e'], [-15.85, 15, 'e'], [-15.85, -4, 'e'], [15.85, 4.4, 'w'], [15.85, 16, 'w'], [15.85, -7, 'w'], [-7.2, -9.85, 'n'], [7.2, -9.85, 'n'], [-6.9, 16.9, 's'], [6.9, 16.9, 's']], gold, 0.22);
  sconces(2.15, [[-43.85, 7.6, 'e'], [-43.85, 13.2, 'e'], [-43.85, 20, 'e'], [-28, 4.15, 'n'], [-24.6, 4.15, 'n'], [-33, 4.15, 'n']], gold, 0.24);
  sconces(2.05, [[16.15, 8.6, 'e'], [16.15, 15.6, 'e'], [43.85, 16.6, 'w'], [43.85, 21.3, 'w'], [26, 4.15, 'n'], [34, 4.15, 'n'], [32.6, 21.85, 's'], [25.4, 21.85, 's']], amber, 0.24);
  sconces(UP + 2.05, [[16.15, 8.6, 'e'], [16.15, 11.6, 'e'], [16.15, 17.6, 'e'], [33.5, 11.4, 'w'], [33.5, 15, 'w'], [33.7, 11.4, 'e'], [33.7, 15, 'e'], [43.85, 6.4, 'w'], [43.85, 12.6, 'w'], [25.6, 21.85, 's'], [33.4, 21.85, 's']], amber, 0.22);
  sconces(UP + 2.05, [[-15.85, 18.2, 'e'], [-15.85, 20.8, 'e'], [15.85, 18.2, 'w'], [15.85, 20.8, 'w'], [-5.2, 17.1, 'n'], [5.2, 17.1, 'n']], amber, 0.22);
  for (const y of [2, UP + 2]) sconces(y, [[-31.5, -4.2, 'e'], [-31.5, -10.4, 'e'], [-31.5, -14.6, 'e'], [-28.5, -3, 'w'], [-28.5, -10.6, 'w'], [-28.5, -17.6, 'w']], gold, 0.13, 5);
  // lobby
  lamp(TOP - 0.2, [[-40, 13], [-40, 19], [-31, 13.6], [-31, 19.4], [-22, 13.6], [-22, 19]], white, 0.68, 14);
  lamp(LOW - 0.15, [[-41, 6.6], [-33, 6.6], [-26, 6.6], [-19, 6.6]], gold, 0.55, 9);
  lamp(TOP - 0.2, [[-41, 6.6], [-33, 6.6], [-26, 6.6], [-19, 6.6]], gold, 0.6, 10);
  // entrance
  lamp(LOW - 0.15, [[-11, 19.5], [-3, 19.6], [3, 19.6], [11, 19.5]], gold, 0.6, 8);
  lamp(TOP - 0.2, [[-10, 19.5], [0, 19.5], [10, 19.5]], amber, 0.6, 9);
  // bar
  lamp(2.9, [[30, 10.6], [30, 13.2], [30, 15.8], [33.4, 9.6]], green, 0.4, 7, 'hanging');
  lamp(LOW - 0.15, [[19, 7], [19, 13], [19.6, 19.6], [25, 8], [25, 14], [25, 19.6], [36, 6.4], [36, 14], [35, 19.6], [41.6, 19]], amber, 0.42, 9);
  // VIP
  lamp(TOP - 0.2, [[20, 8], [20, 14], [20, 19.4], [26.6, 8], [26.6, 13.4], [26.6, 19.4], [31.6, 13.4]], amber, 0.55, 10);
  lamp(TOP - 0.2, [[37, 7], [37, 13], [37, 19], [41.6, 17.6]], rose, 0.45, 9);
  // hotel
  for (const y of [LOW - 0.15, TOP - 0.2]) {
    lamp(y, [[-30, 1], [-30, -5], [-30, -11], [-30, -17], [-30, -20.8]], gold, 0.28, 7);
    lamp(y, [[-39.6, 0], [-39.6, -9], [-39.6, -17.6], [-33.4, -17.6]], gold, 0.45, 9);
    lamp(y, [[-33.2, -3.2], [-33.2, -11.6]], white, 0.4, 5);
  }
  lamp(LOW - 0.15, [[-25.4, -0.4], [-19, -0.4]], white, 0.6, 9);
  lamp(LOW - 0.15, [[-25.4, -9], [-18.4, -12], [-25, -17.6], [-19.6, -16]], cold, 0.55, 9, 'tube');
  lamp(TOP - 0.2, [[-25.4, -0.4], [-19, -0.4], [-25.4, -9], [-18.4, -12], [-25, -17.6], [-19.6, -16]], white, 0.5, 9);
  // kitchen and staff
  lamp(LOW - 0.2, [[-9.4, -14.4], [-3.4, -14.4], [-9.4, -17.6], [-3.4, -17.6], [-7, -20.6], [-14, -14], [-1, -20.4]], cold, 0.6, 9, 'tube');
  lamp(LOW - 0.2, [[-13, -11.2], [-7, -11.2], [-1, -11.2]], cold, 0.3, 8, 'tube');
  lamp(LOW - 0.2, [[5, -12.6], [10.6, -12.6], [5, -18.6], [10.6, -18.6], [14, -11.2]], cold, 0.6, 9, 'tube');
  lamp(TOP - 0.2, [[-12, -13], [12, -13], [-12, -19.2], [-4, -19.2], [4, -19.2], [12, -19.2]], cold, 0.5, 9, 'tube');
  lamp(TOP - 0.2, [[-3.4, -13], [3.4, -13]], '#a8c8ff', 0.35, 8, 'tube');
  // vault
  lamp(CEIL - 0.2, [[-12, -13], [-12, -18], [-14.6, -21]], amber, 0.42, 8, 'bulkhead');
  lamp(CEIL - 0.2, [[-4.8, -13], [0.4, -13], [-4.8, -19], [0.4, -19], [6, -12.6], [6, -18], [11, -15]], cold, 0.6, 9, 'tube');
  // outside
  lamp(4.4, [[-7, 24.6], [0, 24.6], [7, 24.6], [-7, 28.6], [0, 28.6], [7, 28.6]], white, 0.75, 11);
  for (const [x, z] of [[-40, 30], [-28, 24.4], [-20, 33.4], [20, 24.4], [30, 33.4], [42, 25]] as const) m.light({ kind: 'point', pos: { x, y: 3.6, z }, color: amber, intensity: 0.7, range: 13, fixture: 'bulkhead' });
  for (const [x, z] of [[-41, -22.6], [-30, -22.6], [-18, -22.6], [-9, -22.6], [-1.4, -22.6], [14, -22.6], [30, -22.6], [39.4, -22.6]] as const) m.light({ kind: 'point', pos: { x, y: 3.1, z }, color: amber, intensity: 0.65, range: 12, fixture: 'bulkhead' });
  for (const [x, z] of [[17, -20], [17, -12], [17, -6], [43.4, -17], [43.4, -7.4], [24, 3.4], [36, 3.4], [28, -21.4]] as const) m.light({ kind: 'point', pos: { x, y: 2.9, z }, color: gold, intensity: 0.5, range: 10, fixture: 'bulkhead' });
  for (const [x, z] of [[27, -11], [34, -11]] as const) m.light({ kind: 'point', pos: { x, y: -0.6, z }, color: '#7fe3ff', intensity: 0.8, range: 9, fixture: 'none' });
  lamp(UP + 2.8, [[18.6, 3.6], [25, 3.6], [33.6, 3.6], [41.6, 3.6]], gold, 0.4, 7);
  // what the machines throw on the carpet, the screens of the security office, the neon of the Strip on the asphalt
  const shine = (x: number, y: number, z: number, color: string, intensity: number, range: number) => m.light({ kind: 'point', pos: { x, y, z }, color, intensity, range, fixture: 'none' });
  for (const [x, z, a, b] of [[-9.6, 3.5, '#5f9dff', '#ff9a4a'], [-9.6, 10.3, '#ff5a8c', '#59d8c0'], [9.6, 3.5, '#ff9a4a', '#5f9dff'], [9.6, 10.3, '#59d8c0', '#ff5a8c'], [-5.6, 9.2, '#ffc45a', '#a77bff'], [5.6, 9.2, '#a77bff', '#ffc45a']] as const) (shine(x - 1.05, 1.35, z, a, 0.3, 5), shine(x + 1.05, 1.35, z, b, 0.3, 5));
  shine(0, UP + 1.6, -15.6, '#8fc0ff', 0.4, 6);
  for (const [x, z, c] of [[-37, 34.4, '#ff4fa8'], [-16, 34.6, '#58b8ff'], [14, 34.6, '#ffae4a'], [35, 34.4, '#5affa8']] as const) shine(x, 5, z, c, 0.9, 15);
  shine(0, 7, 31.6, '#ffb84a', 0.8, 14);

  // in a lockdown the light of the hall, its galleries, the staff and the vault turns red
  for (const l of m.lights) if (Math.abs(l.pos.x) < 16.3 && l.pos.z < 21.9 && l.pos.z > -22.2) l.alarm = true;
  // ------------------------------------------------------------------ names of places
  const zone = (name: string, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, r: 'outdoor' | 'room' | 'hall' | 'corridor', inside: boolean) => m.zone(name, x0, y0 - 0.5, z0, x1, y1, z1, r, inside);
  zone('Wine Cellar', -16.4, VAULT, -22.4, -8, CEIL, -9.6, 'room', true);
  zone('Vault', -8, VAULT, -22.4, 3, CEIL, -9.6, 'hall', true);
  zone('Strongroom', 3, VAULT, -22.4, 16.4, CEIL, -9.6, 'room', true);
  zone('Gaming Hall', -16, G, -10, 16, LOW, 17, 'hall', true);
  zone('Lobby', -44, G, 4, -16, TOP, 22, 'hall', true);
  zone('Cloakroom', -16, G, 17, -6, LOW, 22, 'room', true);
  zone('Entrance', -6, G, 17, 6, LOW, 22, 'room', true);
  zone('Gift Shop', 6, G, 17, 16, LOW, 22, 'room', true);
  zone('Crown Bar', 16, G, 4, 44, LOW, 22, 'room', true);
  zone('Lifts', -28.4, G, -4, -16, LOW, 4, 'room', true);
  zone('Back Stairs', -28.4, G, -13.2, -16, LOW, -4, 'room', true);
  zone('Laundry', -28.4, G, -22, -16, LOW, -13.2, 'room', true);
  zone('Hotel Corridor', -31.6, G, -22, -28.4, LOW, 4, 'corridor', true);
  zone('Rooms', -44, G, -22, -31.6, LOW, 4, 'room', true);
  zone('Staff Corridor', -16, G, -12.8, 2, LOW, -10, 'corridor', true);
  zone('Kitchen', -16, G, -22, 2, LOW, -12.8, 'room', true);
  zone('Count Room', 2, G, -22, 16, LOW, -10, 'room', true);
  zone('Pool Court', 16, G - 1.2, -22, 44, 3.9, 4, 'outdoor', false);
  zone('Mezzanine', -44, UP, 4, -16, TOP, 9.7, 'hall', true);
  zone('Gallery', -16, UP, -10, 16, TOP, 17, 'hall', true);
  zone('Baccarat Salon', -16, UP, 17, 16, TOP, 22, 'room', true);
  zone('VIP Salon', 16, UP, 4, 33.6, TOP, 22, 'room', true);
  zone('Cigar Lounge', 33.6, UP, 4, 44, TOP, 22, 'room', true);
  zone('Balcony', 16, UP, 0.8, 44, TOP, 4, 'outdoor', false);
  zone('Suites', -44, UP, -22, -28.4, TOP, 4, 'corridor', true);
  zone('Upper Lifts', -28.4, UP, -22, -16, TOP, 4, 'room', true);
  zone('Security Office', -7, UP, -16.4, 7, TOP, -10, 'room', true);
  zone('Staff Floor', -16, UP, -22, 16, TOP, -10, 'room', true);
  zone('Drive-Up', -46, G, 22, 46, 9, 35.4, 'outdoor', false);
  zone('Delivery Yard', -46, G, -35.4, 46, 9, -22, 'outdoor', false);

  // ------------------------------------------------------------------ who starts where, and what is fought for
  // cornerwise: the ones from the canopy to the east end of the street, the others in the west of the yard; straight through the hotel wing they would meet after four seconds
  for (const [x, z] of [[0, 33.4], [-11.4, 34], [-6, 33.6], [8, 33], [12, 33.4], [16, 30.2], [28, 24.6], [30, 27.6], [26.4, 34], [36.6, 24.6], [40, 31], [43.6, 29]] as const) m.spawn(x, G, z, Math.PI, 0);
  for (const [x, z] of [[-14, -30], [-43, -32], [-34, -31], [-38.6, -33.6], [-31.4, -34], [-28, -33], [-23.8, -27], [-10, -33.4], [-3.4, -30], [-1, -33], [2, -28.6], [11, -31.6]] as const) m.spawn(x, G, z, 0, 1);
  const H = Math.PI / 2;
  for (const [x, y, z, w] of [[-42, G, 7, H], [-13, G, -1, H], [-40.6, G, -10.4, H], [-18, G, -7, -H], [-14.9, G, -13.8, 0], [4, G, -20.6, 0], [43, G, 8, -H], [34, G, 1.8, -H], [39.6, G, -3.6, -H], [18.4, G, 11.4, H], [-14.6, UP, 15.6, H], [9, UP, 20, -H], [40.6, UP, 17.4, Math.PI], [-39.4, UP, -10.6, H], [14.4, UP, -11.6, -H], [-12.6, VAULT, -13.4, Math.PI], [-26, UP, -11.4, 0], [17, UP, 15.8, 0]] as const) m.spawn(x, y, z, w, 2);
  m.capture.push(
    { id: 'A', name: 'Lobby', pos: { x: -30, y: G, z: 15.8 }, radius: 4.5 },
    { id: 'B', name: 'Gaming Hall', pos: { x: 0, y: G, z: -0.6 }, radius: 4.5 },
    // (as far for the ones as for the others, like the lobby: the kitchen is right in front of the yard)
    { id: 'C', name: 'Pool Court', pos: { x: 26, y: G, z: -18 }, radius: 4.5 },
  );
  m.hotspots.push({ x: 0, y: G, z: 7.4 }, { x: 0, y: G, z: -4 }, { x: -30, y: G, z: 10.4 }, { x: 24, y: G, z: 12 }, { x: 36, y: G, z: 12 }, { x: 21, y: G, z: -8 }, { x: 31, y: G, z: -17 }, { x: -7, y: G, z: -14 }, { x: 8, y: G, z: -13 }, { x: -3, y: VAULT, z: -16.4 },
    { x: 0, y: UP, z: -8.4 }, { x: 0, y: UP, z: 15.4 }, { x: 24, y: UP, z: 10 }, { x: -30, y: UP, z: -4 }, { x: 0, y: UP, z: -13 }, { x: -24, y: G, z: 0 }, { x: -38, y: UP, z: -10 }, { x: 0, y: G, z: 26 }, { x: 0, y: G, z: -27 });

  m.route('axis', 'Grand Entrance', 'primary', 'from the canopy down the carpet to the kitchen; cut in a lockdown', [[0, G, 32], [0, G, 24], [0, G, 19.6], [0, G, 14], [2.6, G, 7], [2.4, G, 0], [0, G, -5], [-3.4, G, -9], [-3.4, G, -11.2], [-7, G, -13], [-9, G, -21], [-9, G, -25]]);
  m.route('west', 'Hotel Wing', 'primary', 'lobby, corridor with rooms on both sides, yard', [[-31, G, 30], [-31, G, 20], [-33.6, G, 13], [-30, G, 6], [-30, G, 0], [-30, G, -10], [-30, G, -20], [-30, G, -24.6]]);
  m.route('east', 'Bar and Pool', 'primary', 'through the bar and round the pool to the gate', [[29, G, 29], [29, G, 20], [26, G, 14], [24, G, 6], [24, G, 1], [22, G, -8], [22, G, -16.8], [30, G, -17], [37.4, G, -17.6], [39.4, G, -20.4], [39.4, G, -25]]);
  m.route('gallery', 'Gallery', 'secondary', 'round the hall, over everything, seen by everybody', [[-14.5, UP, -8.4], [-14.5, UP, 15.4], [0, UP, 15.4], [14.5, UP, 15.4], [14.5, UP, -8.4], [0, UP, -8.4], [-14.5, UP, -8.4]]);
  m.route('grand', 'Grand Stairs', 'secondary', 'from the hall to the south gallery', [[-9, G, 0.2], [-9, UP, -8], [0, UP, -8.4], [9, UP, -8], [9, G, 0.2]]);
  m.route('mezzanine', 'Mezzanine', 'secondary', 'lobby stairs to the gallery: the way into the hall when the shutters are down', [[-38, G, 17], [-38, UP, 8.4], [-30, UP, 7], [-18, UP, 6.8], [-14.5, UP, 6.8]]);
  m.route('vip', 'VIP Floor', 'secondary', 'bar stairs, lounge, salon, gallery', [[41.6, G, 16.4], [41.6, UP, 7.6], [36, UP, 8], [31, UP, 8], [31, UP, 11], [22, UP, 10.4], [18, UP, 6.6], [14.5, UP, 6.6]]);
  m.route('balcony', 'Balcony', 'secondary', 'from the pool to the VIP floor', [[19, G, -6], [19, UP, 2], [21, UP, 2.4], [21, UP, 5.6]]);
  m.route('suites', 'Suites', 'secondary', 'corridor of the upper hotel floor, through the joined rooms', [[-30, UP, 6], [-30, UP, 0], [-30, UP, -6.4], [-33, UP, -6.4], [-39, UP, -8], [-39, UP, -16], [-33, UP, -20.4], [-30, UP, -20.4]]);
  m.route('staff', 'Staff Corridor', 'secondary', 'behind the hall from the hotel to the count room', [[-20, G, -11.4], [-14, G, -11.2], [-6, G, -11.2], [0, G, -11.2]]);
  m.route('dig', 'The Hole', 'secondary', 'kitchen, wine cellar, vault', [[-14, G, -13.8], [-14, VAULT, -21.4], [-11.4, VAULT, -20], [-11, VAULT, -12.6], [-6, VAULT, -12.6], [-1, VAULT, -16]]);
  m.route('duct', 'Air Duct', 'tertiary', 'low, between strongroom and vault while the door is shut', [[10, VAULT, -19.6], [5, VAULT, -20.7], [1, VAULT, -20.7], [-1, VAULT, -16.4]]);
  m.route('strong', 'Strongroom', 'secondary', 'court, count room, strongroom', [[18, G, -19.6], [14, G, -20.6], [11.6, G, -16], [11.6, G, -11.4], [14, G, -11], [14, VAULT, -19], [10, VAULT, -19.6], [5, VAULT, -15.6]]);
  m.route('security', 'Security Office', 'secondary', 'staff stairs outside, office, gallery', [[1.4, G, -25], [9.6, UP, -23.4], [10.2, UP, -20], [11.6, UP, -17.4], [11.6, UP, -14], [6, UP, -12.8], [-6, UP, -12.8], [-11.6, UP, -13], [-12.4, UP, -8.4]]);
  m.route('backstairs', 'Back Stairs', 'tertiary', 'hotel stairs behind the lifts', [[-26, G, -9], [-20.5, G, -4.9], [-20.5, UP, -12], [-27, UP, -12]]);
  m.route('front', 'Cloakroom and Shop', 'tertiary', 'lobby, entrance and bar, past the shutters', [[-18, G, 19.6], [-11, G, 19.6], [0, G, 19.6], [11, G, 19.6], [18, G, 17]]);

  // ------------------------------------------------------------------ what the house does
  const shutter = (axis: 'x' | 'z', at: number, mid: number, w: number, h: number, order: number, name: string): DoorDef => {
    const b = new MapBuilder(), t = 0.06;
    if (axis === 'z') b.box(at - t, 0, mid - w / 2 + 0.02, at + t, h, mid + w / 2 - 0.02, 'invisible', 'metal', 0, { fixed: true });
    else b.box(mid - w / 2 + 0.02, 0, at - t, mid + w / 2 - 0.02, h, at + t, 'invisible', 'metal', 0, { fixed: true });
    return { name, kind: 'shutter', part: { boxes: b.boxes }, at: axis === 'z' ? { x: at, y: 0, z: mid } : { x: mid, y: 0, z: at }, axis, w, h, order };
  };
  const slide = (x: number, y: number, z: number, w: number, h: number, thick: number, by: number, name: string, vis: VisualMat, from: DoorDef['from']): DoorDef => {
    const b = new MapBuilder();
    b.box(x - thick / 2, y, z - w / 2 - 0.05, x + thick / 2, y + h, z + w / 2 + 0.05, vis, 'metal', 0, { fixed: true });
    return { name, kind: 'slide', part: { boxes: b.boxes }, at: { x, y, z }, axis: 'z', w, h, by, order: 0, from, round: vis === 'invisible' };
  };
  // the chandelier: solid in its middle, the crystals round it stop a look but no more than that
  const HOOK = DOME - 1.72, SINKS = 4.3, lustre = new MapBuilder();
  lustre.prop('chandelier', 0, HOOK, 0, 0, false, 1.15);
  lustre.box(-1.5, HOOK - 5.5, -1.5, 1.5, HOOK - 3.9, 1.5, 'invisible', 'metal');
  lustre.box(-0.25, HOOK - 3.9, -0.25, 0.25, HOOK, 0.25, 'invisible', 'metal');
  // what the security office sees: each camera in a corner or on a wall under the ceiling, its lens a pane of its own
  const eyes: EyeDef[] = [];
  const eye = (name: string, x: number, y: number, z: number, tx: number, ty: number, tz: number, off = 0.44) => {
    const l = Math.hypot(tx - x, tz - z), at = { x: x + ((tx - x) / l) * off, y, z: z + ((tz - z) / l) * off };
    eyes.push({ name, at, to: { x: tx, y: ty, z: tz }, lens: m.boxes.length });
    m.box(at.x - 0.05, y - 0.05, at.z - 0.05, at.x + 0.05, y + 0.05, at.z + 0.05, 'glass', 'glass', BoxFlag.SHOOT_THROUGH);
  };
  const HI = TOP - 0.75, LO = UP - 1.05;
  eye('Gaming hall', -15.85, HI, 16.9, 5, 0, -1);
  eye('Bar', 16.15, LO, 4.15, 33, 0.6, 16);
  eye('Lobby', -43.85, LO, 21.85, -28, 0.6, 9);
  eye('Pool court', 24, UP - 0.7, 3.85, 32, 0, -13, 0.4);
  eye('Count room', 15.85, LO, -10.15, 6, 0.4, -19);
  eye('Strongroom', 3.25, VAULT + 3.7, -22, 12, VAULT + 0.2, -13);
  eye('Vault', -7.75, VAULT + 3.7, -22, 2.4, VAULT + 0.6, -15);
  eye('Entrance', -14, UP - 0.6, 22.15, 8, 0, 34, 0.4);
  eye('Rooms', -30, HI, 3.85, -30, UP + 0.2, -12, 0.4);
  eye('VIP lounge', 16.15, HI, 21.85, 34, UP + 0.2, 9);
  eye('Lifts', -28.3, LO, 3.85, -17.6, 0.6, -3);
  eye('Delivery yard', -12, UP - 0.6, -22.15, 8, 0, -32, 0.4);
  const machines: MachineDef[] = [
    { kind: 'house', id: 'house', name: 'Security desk', open: 95, suspect: 20, lock: 45, clear: 25, rest: 90,
      doors: [
        ...LOBBY_HALL.map((z, i) => shutter('z', -16, z, GATE, HIGH, i, 'Lobby')),
        ...HALL_BAR.map((z, i) => shutter('z', 16, z, GATE, HIGH, 2 + i, 'Bar')),
        shutter('x', 17, 0, 6.2, HIGH, 4, 'Entrance'),
        slide(2, G, -11.2, 1.4, 2.3, 0.1, -1.6, 'Count room', 'steel_dark', 'suspicion'),
        slide(2.55, VAULT, VAULT_DOOR, 2, 2.3, 0.34, -2.9, 'Vault', 'invisible', 'lockdown'),
      ],
      eyes, screens: { at: { x: 0, y: UP + 1.45, z: -16.2 }, yaw: 0 },
      controls: [{ at: { x: 0, y: UP + 1.01, z: -10.7 }, reach: 1.7, secs: 2, as: 'push', yaw: 0 }] },
    { kind: 'shuttle', id: 'chandelier', name: 'Chandelier', what: 'lift', part: { boxes: lustre.boxes, props: lustre.props }, stops: [{ name: 'up under the dome', at: { x: 0, y: 0, z: CZ } }, { name: 'down into the hall', at: { x: 0, y: -SINKS, z: CZ } }],
      ropes: { at: [-0.05, 0.05].map((x) => ({ x, y: HOOK - 0.05, z: 0 })), top: HOOK + 0.02 }, speed: SINKS / 4, back: 40, controls: [{ at: { x: -15.52, y: UP + 1.05, z: 3.6 }, secs: 1.5, as: 'wheel', on: 'stem', yaw: -Math.PI / 2 }] },
    ...([[-8.9, 3.5], [8.9, 10.3], [6.3, 9.55]] as const).map(([x, z], i): MachineDef => ({ kind: 'vent', id: `jackpot${i + 1}`, name: 'Jackpot', what: 'jackpot', at: [{ x, y: 1.4, z }], lasts: 6, rest: 60, controls: [{ at: { x, y: 1.1, z }, secs: 1.5, reach: 1.4 }] })),
  ];

  if (!o.bare && HIGH_STAKES_LIBRARY) addLibrarySolids(m, HIGH_STAKES_LIBRARY);
  return {
    id: 'high_stakes',
    name: 'HIGH STAKES',
    subtitle: 'The Meridian Crown · The Strip, Port Meridian',
    lore: 'Twelve storeys of hotel over the largest gaming hall of the coast. The vault holds less money than the count room writes down, and the book that proves it. The house watches everybody, and it has learned to close its doors.',
    machines,
    pools: [{ min: { x: POOL.x0, y: G - 1.05, z: POOL.z0 }, max: { x: POOL.x1, y: G - 0.12, z: POOL.z1 } }],
    // the air duct between strongroom and vault, its bars sawn through
    storeys: [VAULT, G, UP],
    low: [{ min: { x: 2.7, y: VAULT, z: -21.3 }, max: { x: 3.3, y: VAULT + 1.4, z: -20.1 } }],
    boxes: m.boxes, containers: m.containers, props: m.props, lights: m.lights, spawns: m.spawns, zones: m.zones, volumes: m.volumes, capture: m.capture,
    siege: { attackFrom: 0, sites: [
      { id: 'A', name: 'Security Office', pos: { x: 0, y: UP, z: -13.4 }, radius: 3 },
      { id: 'B', name: 'Vault', pos: { x: -1, y: VAULT, z: -16.4 }, radius: 3 },
    ] },
    hills: [
      { id: '1', name: 'Gaming Hall', pos: { x: 0, y: G, z: -0.6 }, radius: 5 },
      { id: '2', name: 'Crown Bar', pos: { x: 24.4, y: G, z: 10.6 }, radius: 4.5 },
      { id: '3', name: 'Lobby', pos: { x: -29, y: G, z: 10.4 }, radius: 4.5 },
      { id: '4', name: 'Pool Court', pos: { x: 30, y: G, z: -18 }, radius: 4.5 },
      { id: '5', name: 'Kitchen', pos: { x: -4, y: G, z: -14.4 }, radius: 4 },
    ],
    flags: [
      { team: 0, name: 'Drive-Up', pos: { x: 0, y: G, z: 28 } },
      { team: 1, name: 'Delivery Yard', pos: { x: -11, y: G, z: -27.4 } },
    ],
    hotspots: m.hotspots,
    env: 'land',
    around: 'town',
    sound: {
      band: [{ at: { x: 19.6, y: 1.6, z: 19.6 }, vol: 0.85 }, { at: { x: 0, y: 3.6, z: 0 }, vol: 0.3 }, { at: { x: -30, y: 3.4, z: 14 }, vol: 0.28 }, { at: { x: 30, y: 2.6, z: -8 }, vol: 0.22 }],
      slots: [{ x: -9.6, y: 1.2, z: 7 }, { x: 9.6, y: 1.2, z: 7 }],
      bells: [{ x: 0, y: 4.6, z: -9.6 }, { x: 16, y: 3.6, z: 6 }, { x: -16, y: 3.6, z: 6 }, { x: -1, y: VAULT + 2.6, z: -12 }],
    },
    navCell: 0.5,
    routes: m.routes,
    stairs: m.stairList,
    bounds: { min: { x: -47, y: -6, z: -36 }, max: { x: 47, y: 16, z: 36 } },
    killY: -9,
    waterY: -60,
    ...(o.bare || !HIGH_STAKES_LIBRARY ? {} : { library: HIGH_STAKES_LIBRARY }),
    variants: {
      clear_night: {
        id: 'clear_night', name: 'Gala · Night',
        sky: { top: '#03050b', horizon: '#1a1a2c', sun: '#a9bfdc' },
        fog: { color: '#0d0f18', density: 0.003 },
        ambient: 0.5,
        moon: { dir: { x: 0.45, y: -0.8, z: 0.35 }, color: '#a9bfdc', intensity: 0.4 },
        rain: 0, lightning: false, wind: 0.2, waves: 0, air: 21, exposure: 1.2, dark: 0.5,
      },
      clear_dusk: {
        id: 'clear_dusk', name: 'Golden Hour · Dusk',
        sky: { top: '#3c4a78', horizon: '#f0a870', sun: '#ffb070' },
        fog: { color: '#a98a86', density: 0.003 },
        ambient: 0.75,
        moon: { dir: { x: 0.7, y: -0.32, z: 0.3 }, color: '#ffb070', intensity: 1.7 },
        rain: 0, lightning: false, wind: 0.25, waves: 0, air: 24, exposure: 1.0,
      },
      storm_night: {
        id: 'storm_night', name: 'Neon Rain · Night',
        sky: { top: '#05060a', horizon: '#1c1a26', sun: '#8fa3c0' },
        fog: { color: '#12121c', density: 0.007 },
        ambient: 0.5,
        moon: { dir: { x: -0.3, y: -0.9, z: 0.3 }, color: '#8fa3c0', intensity: 0.25 },
        rain: 0.8, lightning: true, wind: 0.5, waves: 0, air: 16, exposure: 1.2, dark: 0.5,
      },
    },
  };
}
