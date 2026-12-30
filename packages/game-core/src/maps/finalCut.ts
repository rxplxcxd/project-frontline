import { BoxFlag, type SurfaceMaterial } from '../world.js';
import type { MachineDef, PartDef } from '../machines.js';
import { FINAL_CUT_LIBRARY } from './data/arenaLibrary.js';
import { addLibrarySolids } from './library.js';
import { partition, MapBuilder, type Face, type MapBox, type MapDef, type VisualMat } from './types.js';

/**
 * FINAL CUT — Varden Pictures, the last film studio of the coast (documentation/maps/FINAL_CUT.md).
 *
 * In the middle the big hall with the revolving stage: four sets of a western round an open crossing, a way through every wall. Gate
 * yard and canteen west, workshop and tank stage east, the backlot street north, the prop store south; a gallery round the hall, a
 * room behind glass over either side, the machine room under the stage. The plan is the same turned round by half, so that both
 * sides have the same ways.
 */
export const VARDEN = { hallX: 22, hallZ: 20, hall: 12.5, gallery: 5.4, under: -3.4, r: 13, deck: 0.12, room: 8, open: 2.7, edgeX: 45, edgeZ: 36 } as const;

type Opening = { a: number; b: number; y0?: number; y1?: number; open?: boolean };

/** `bare` leaves the library's models out (for the tool that places them, tools/world/dress.ts). */
export function buildFinalCut(o: { bare?: boolean } = {}): MapDef {
  const m = new MapBuilder();
  const { hallX: HX, hallZ: HZ, hall: HT, gallery: G, under: M, r: R, deck: D, room: S, open: O, edgeX: EX, edgeZ: EZ } = VARDEN;
  const W = 0.3;
  const FIX: Partial<MapBox> = { fixed: true };
  m.railVis = 'steel_dark';
  const CREAM = '#e4d8bd', TEAL = '#5f8078', GREY = '#8d9092', DARK = '#4b4f52', BRICKRED = '#8a5a46', SAND = '#cdb48a';

  // ------------------------------------------------------------------ helpers
  const door = (x: number, w = 1.5, h = 2.4): Opening => ({ a: x - w / 2, b: x + w / 2, y1: h });
  const pane = (a: number, b: number, y0 = 1.0, y1 = 2.2): Opening => ({ a, b, y0, y1 });
  /** Along x at z = c, or the other way; `low`: what one sees from the side of -z or -x. Openings are told from the wall's foot. */
  const wall = (b: MapBuilder, axis: 'x' | 'z', a0: number, a1: number, c: number, y0: number, y1: number, open: Opening[] = [], low: VisualMat = 'plaster', high: VisualMat = low, t = W, mat: SurfaceMaterial = 'concrete', flags = 0, extra: Partial<MapBox> = {}) => {
    const f: Partial<Record<Face, VisualMat>> = axis === 'x' ? { '-z': low, '+z': high } : { '-x': low, '+x': high };
    const ops = open.map((q) => ({ a: q.a, b: q.b, y0: q.y0 === undefined ? undefined : q.y0 + y0, y1: (q.y1 ?? 2.4) + y0 }));
    (axis === 'x' ? b.wallX.bind(b) : b.wallZ.bind(b))(a0, a1, c, t, y0, y1, low, ops as Opening[], mat, flags, { faces: f, ...FIX, ...(b === m ? partition(t, low, mat) : {}), ...extra });
    for (const [i, q] of open.entries()) if (q.y0 !== undefined && q.y0 > 0.5 && !q.open) {
      const p = ops[i]!, [x0, z0, x1, z1] = axis === 'x' ? [p.a, c - 0.02, p.b, c + 0.02] : [c - 0.02, p.a, c + 0.02, p.b];
      b.box(x0, p.y0!, z0, x1, p.y1!, z1, 'glass', 'glass', BoxFlag.SHOOT_THROUGH);
    }
  };
  type Hole = { x0: number; x1: number; z0: number; z1: number };
  const floor = (x0: number, x1: number, z0: number, z1: number, y: number, vis: VisualMat, holes: Hole[] = [], mat: SurfaceMaterial = 'concrete', t = 0.4, under: VisualMat = 'concrete', extra: Partial<MapBox> = {}) =>
    m.slab(x0, x1, z0, z1, y - t, y, vis, mat, holes, 0, { ...FIX, faces: { '-y': under }, ...extra });
  const lid = (x0: number, x1: number, z0: number, z1: number, y: number, vis: VisualMat = 'ceiling', holes: Hole[] = [], t = 0.3, extra: Partial<MapBox> = {}) =>
    m.slab(x0, x1, z0, z1, y, y + t, vis, 'concrete', holes, 0, { ...FIX, ...(t < 0.235 ? { fixed: undefined, breaks: 'sheet' as const } : {}), profile: undefined, ...extra });
  /** What somebody cannot walk through but only a model shows. */
  const solid = (b: MapBuilder, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, mat: SurfaceMaterial = 'metal', flags = 0) => b.box(x0, y0, z0, x1, y1, z1, 'invisible', mat, flags, { ...FIX, role: 'cover' });
  /** The same thing here and where it lies turned round by half. */
  const both = (f: (s: 1 | -1) => void) => { f(1); f(-1); };
  /** a span told for s = 1, the same way round for s = -1 */
  const span = (s: number, a: number, b: number): [number, number] => (s > 0 ? [a, b] : [-b, -a]);
  const turned = (s: number, list: Opening[]): Opening[] => list.map((q) => { const [a, b] = span(s, q.a, q.b); return { ...q, a, b }; });

  // ------------------------------------------------------------------ the ground of it all
  const wellS: Hole = { x0: -19.4, x1: -11.6, z0: -17.1, z1: -15.1 }, wellN: Hole = { x0: 11.6, x1: 19.4, z0: 15.1, z1: 17.1 };
  floor(-HX - W, HX + W, -HZ - W, HZ + W, 0, 'concrete', [wellS, wellN], 'concrete', 0.4, 'ceiling', { tint: GREY });
  floor(-EX, -HX - W, 4, EZ, 0, 'asphalt');
  floor(-HX - W, HX + W, HZ + W, 30.4, 0, 'asphalt');
  floor(HX + W, EX, 22, EZ, 0, 'asphalt');
  floor(-HX - W, HX + W, 30.4, EZ, 0, 'floor_wood', [], 'wood');
  floor(-EX, -HX - W, -20, 4, 0, 'floor_checker');
  floor(-EX, -HX - W, -EZ, -20, 0, 'floor_lino', [], 'concrete', 0.4, 'concrete', { tint: '#9a8f7c' });
  floor(-HX - W, HX + W, -EZ, -HZ - W, 0, 'concrete', [], 'concrete', 0.4, 'concrete', { tint: '#a39a8a' });
  floor(HX + W, EX, -EZ, -4, 0, 'floor_wood', [], 'wood');
  const tank: Hole = { x0: 33.4, x1: 43.4, z0: 4.4, z1: 16.6 };
  floor(HX + W, EX, -4, 22, 0, 'concrete', [tank], 'concrete', 0.4, 'concrete', { tint: DARK });
  floor(tank.x0 - 0.2, tank.x1 + 0.2, tank.z0 - 0.2, tank.z1 + 0.2, -1, 'floor_tile', [], 'concrete', 0.3);

  // ------------------------------------------------------------------ the big hall
  const N = [door(-4.6, 3, 3.2), door(13.6, 2.4, 2.6)], big = door(9, 3.6, 3.4), small = door(-9, 2.4, 2.6);
  const skin: Partial<MapBox> = { tint: TEAL };
  // above its neighbours the hall shows its corrugated coat
  wall(m, 'x', -HX, HX, HZ + W / 2, 0, HT, N, 'plaster', 'brick', W, 'concrete', 0, skin);
  wall(m, 'x', -HX, HX, -HZ - W / 2, 0, HT, turned(-1, N), 'corrugated', 'plaster', W, 'concrete', 0, skin);
  // west: the yard's big door, the canteen's, and the director's window; east the same turned round
  both((s) => {
    const c = -s * (HX + W / 2), lookOut = [span(s, -12.6, -7.4)].map(([a, b]) => ({ a, b, y0: G + 0.95, y1: G + 2.4 }));
    const top = turned(s, [door(-4.6, 1.4, 2.3)])[0]!;
    wall(m, 'z', -HZ - W, HZ + W, c, 0, 4.6, turned(s, [big, small]), s > 0 ? 'brick' : 'plaster', s > 0 ? 'plaster' : 'corrugated', W, 'concrete', 0, skin);
    wall(m, 'z', -HZ - W, HZ + W, c, 4.6, HT, [{ ...lookOut[0]!, y0: G + 0.95 - 4.6, y1: G + 2.4 - 4.6 }, { a: top.a, b: top.b, y0: G - 4.6, y1: G + 2.3 - 4.6, open: true }], s > 0 ? 'corrugated' : 'plaster', s > 0 ? 'plaster' : 'corrugated', W, 'concrete', 0, skin);
  });
  lid(-HX - W, HX + W, -HZ - W, HZ + W, HT, 'corrugated', [], 0.3, { tint: DARK });
  // steel over it: what the lamps hang on
  for (const x of [-16.5, -5.5, 5.5, 16.5]) m.prop('studio_truss', x, HT - 0.3, 0);

  // the gallery round it, and its two flights
  const DEEP = 1.9;
  floor(-HX, HX, HZ - DEEP, HZ, G, 'grate', [], 'grate', 0.12, 'grate');
  floor(-HX, HX, -HZ, -HZ + DEEP, G, 'grate', [], 'grate', 0.12, 'grate');
  both((s) => {
    const [x0, x1] = span(s, -HX, -HX + 2.4);
    floor(x0, x1, -HZ + DEEP, HZ - DEEP, G, 'grate', [], 'grate', 0.12, 'grate');
    // up along the wall: its foot by the middle, its head at the corner
    m.stairs(-s * 9.9, s * 17.0, 0, G, s > 0 ? '-x' : '+x', 1.6, 9.7, 'grate', 'grate');
    m.rail(-s * (HX - 2.4), s * (HZ - DEEP), s * HX, s * (HZ - DEEP), G);
    m.rail(-s * (HX - 2.4), -s * (HZ - DEEP), -s * (HX - 2.4), s * 16.15, G);
    // hangers up to the roof
    for (const x of [-14, -4.6, 4.6, 14]) m.box(x - 0.04, G, s * (HZ - DEEP) - 0.04, x + 0.04, HT, s * (HZ - DEEP) + 0.04, 'steel_dark', 'metal', BoxFlag.NO_WALK, { ...FIX, noCollide: true });
  });

  // ------------------------------------------------------------------ under the stage
  const UP = -0.4;
  const PIT = 6.4;
  floor(-PIT, PIT, -PIT, PIT, M, 'concrete', [], 'concrete', 0.3);
  both((s) => {
    const [a0, a1] = span(s, -11.6, -3.2), [b0, b1] = span(s, -5.6, -3.2), [c0, c1] = span(s, -17.4, -14.8), [d0, d1] = span(s, -14.8, -PIT);
    floor(a0, a1, c0, c1, M, 'concrete', [], 'concrete', 0.3);
    floor(b0, b1, d0, d1, M, 'concrete', [], 'concrete', 0.3);
    const [w0, w1] = span(s, -19.4, -11.6);
    // the flight down and its shaft
    m.stairs(-s * 19.4, -s * 16.1, 0, M, s > 0 ? '+x' : '-x', 2.0, 7.8, 'concrete', 'concrete');
    for (const [z, len0, len1] of [[-17.1 - 0.15, w0, w1], [-15.1 + 0.15, w0, w1]] as const) m.box(len0, M - 0.3, s * z - 0.15, len1, UP, s * z + 0.15, 'brick', 'concrete', 0, FIX);
    m.box(s > 0 ? -19.7 : 19.4, M - 0.3, Math.min(-s * 17.4, -s * 14.8), s > 0 ? -19.4 : 19.7, UP, Math.max(-s * 17.4, -s * 14.8), 'brick', 'concrete', 0, FIX);
    // the way to the middle
    wall(m, 'x', a0, a1, -s * 17.55, M, UP, [], 'brick', 'brick', W);
    wall(m, 'x', ...span(s, -11.6, -5.6), -s * 14.65, M, UP, [], 'brick', 'brick', W);
    wall(m, 'z', ...span(s, -17.7, -PIT), -s * 3.05, M, UP, [], 'brick', 'brick', W);
    wall(m, 'z', ...span(s, -14.8, -PIT), -s * 5.75, M, UP, [], 'brick', 'brick', W);
    // the room of the machine
    wall(m, 'x', -PIT - W, PIT + W, -s * (PIT + W / 2), M, UP, [{ ...span(s, -5.6, -3.2) && { a: b0, b: b1 }, y1: 3.0 }], 'brick', 'brick', W);
    wall(m, 'z', -PIT, PIT, s * (PIT + W / 2), M, UP, [], 'brick', 'brick', W);
    // round the mouths of the wells up in the hall
    m.rail(-s * 19.4, -s * 15.05, -s * 11.5, -s * 15.05, 0);
    m.rail(-s * 19.4, -s * 17.15, -s * 11.5, -s * 17.15, 0);
    m.rail(-s * 11.5, -s * 17.15, -s * 11.5, -s * 15.05, 0);
  });
  m.prop('studio_drive', 0, M, 0);
  solid(m, -1.3, M, -1.3, 1.3, UP, 1.3);
  both((s) => {
    solid(m, Math.min(s * 3.2, s * 5.2), M, Math.min(s * 2.2, s * 4.2), Math.max(s * 3.2, s * 5.2), M + 1.25, Math.max(s * 2.2, s * 4.2));
    m.prop('studio_motor', s * 4.2, M, s * 3.2, s > 0 ? 0 : Math.PI);
  });

  // ------------------------------------------------------------------ west: the canteen, and the director over it
  const box8 = (s: 1 | -1) => {
    const [x0, x1] = span(s, -32, -HX - W), [z0, z1] = span(s, -17, -3), c = (v: number) => s * v;
    const well: Hole = { x0: span(s, -31.8, -30.2)[0], x1: span(s, -31.8, -30.2)[1], z0: span(s, -14.8, -6.8)[0], z1: span(s, -14.8, -6.8)[1] };
    floor(x0, x1, z0, z1, G, 'floor_carpet', [well], 'carpet', 0.35, 'plaster', { tint: s > 0 ? '#5c2f2c' : '#3c4650' });
    m.stairs(c(-31), c(-6.8), 0, G, s > 0 ? '-z' : '+z', 1.6, 8.0, 'floor_wood', 'wood');
    lid(x0 - W, x1, z0 - W, z1 + W, G + 2.9, 'ceiling');
    wall(m, 'z', z0 - W, z1 + W, c(-32 - W / 2), G - 0.35, G + 2.9, turned(s, [{ a: -14, b: -6, y0: 1.3, y1: 2.6 }]), 'wood_panel', 'wood_panel', W, 'wood');
    for (const z of [-17 - W / 2, -3 + W / 2]) wall(m, 'x', x0, x1, c(z), G - 0.35, G + 2.9, [], 'wood_panel', 'wood_panel', W, 'wood');
    m.rail(c(-30.1), c(-14.7), c(-30.1), c(-6.7), G);
    m.rail(c(-31.9), c(-6.7), c(-30.1), c(-6.7), G);
  };
  box8(1);
  box8(-1);
  const CT = 4.8;
  const stairHole: Hole = { x0: -32, x1: -HX - W, z0: -17, z1: -3 };
  lid(-EX, -HX - W, -20, 4, CT, 'ceiling', [stairHole]);
  wall(m, 'x', -EX, -HX - W, 4 - W / 2, 0, CT + 0.6, [door(-36, 2.6, 2.6), pane(-43, -39), pane(-33, -27)], 'plaster', 'brick', W, 'concrete', 0, { tint: CREAM });
  wall(m, 'x', -EX, -HX - W, -20 - W / 2, 0, CT, [door(-40, 2, 2.5), door(-26, 2.8, 2.6)], 'plaster', 'plaster', W, 'concrete', 0, { tint: CREAM });
  wall(m, 'z', -EZ, 4, -EX - W / 2, 0, CT + 0.6, [], 'brick', 'plaster', W, 'concrete', 0, { tint: CREAM });
  // the counter where the food comes from
  wall(m, 'z', -13, -1, -39.4, 0, CT, [door(-11.8, 1.5), { a: -10, b: -3.4, y0: 1.05, y1: 2.3, open: true }], 'floor_white', 'floor_white', 0.2);
  wall(m, 'x', -EX, -39.4, -1, 0, CT, [door(-42, 1.5)], 'floor_white', 'plaster', 0.2, 'concrete', 0, { tint: CREAM });
  wall(m, 'x', -EX, -39.4, -13, 0, CT, [], 'plaster', 'floor_white', 0.2, 'concrete', 0, { tint: CREAM });

  // ------------------------------------------------------------------ south-west: make-up and dressing rooms
  lid(-EX, -HX - W, -EZ, -20, 3.4);
  wall(m, 'x', -EX, -HX - W, -EZ - W / 2, 0, 4, [], 'brick', 'plaster', W, 'concrete', 0, { tint: CREAM });
  wall(m, 'z', -EZ, -HZ - W, -HX - W / 2, 0, 5.6, [door(-28, 2.6, 2.6), door(-33.4, 1.6)], 'plaster', 'plaster', W, 'concrete', 0, { tint: CREAM });
  // a corridor between two rows of rooms
  wall(m, 'x', -EX, -29, -26.4, 0, 3.4, [door(-41), door(-33)], 'plaster', 'plaster', 0.2, 'concrete', BoxFlag.PENETRABLE, { tint: '#a8b8ac' });
  wall(m, 'x', -EX, -29, -29.6, 0, 3.4, [door(-37)], 'plaster', 'plaster', 0.2, 'concrete', BoxFlag.PENETRABLE, { tint: '#a8b8ac' });
  wall(m, 'z', -26.4, -20.3, -37, 0, 3.4, [door(-23.4)], 'plaster', 'plaster', 0.2, 'concrete', BoxFlag.PENETRABLE, { tint: '#d9c1a8' });
  wall(m, 'z', -26.4, -20.3, -29, 0, 3.4, [door(-24.6)], 'plaster', 'plaster', 0.2, 'concrete', BoxFlag.PENETRABLE, { tint: '#d9c1a8' });
  wall(m, 'z', -EZ, -29.6, -29, 0, 3.4, [door(-33.4)], 'plaster', 'plaster', 0.2, 'concrete', BoxFlag.PENETRABLE, { tint: '#d9c1a8' });

  // ------------------------------------------------------------------ south: the prop store
  const PT = 5.4;
  lid(-HX - W, HX + W, -EZ, -HZ - W, PT, 'corrugated', [], 0.3, { tint: DARK });
  wall(m, 'x', -HX - W, HX + W, -EZ - W / 2, 0, PT + 0.6, [], 'brick', 'brick');
  // high shelves: two rows with ways between them
  for (const [x0, x1] of [[-19, -12.4], [-9.6, -3], [6.6, 11.6], [14.2, 19]] as const) for (const z of [-24.2, -31.8]) {
    solid(m, x0, 0, z - 0.45, x1, 2.9, z + 0.45, 'wood');
    for (let x = x0 + 1.1; x < x1; x += 2.2) m.prop('studio_shelf', x, 0, z, z > -28 ? 0 : Math.PI);
  }

  // ------------------------------------------------------------------ south-east: the workshop
  const WT = 5.4;
  lid(HX + W, EX, -EZ, -4, WT, 'corrugated', [], 0.3, { tint: DARK });
  wall(m, 'x', HX + W, EX, -EZ - W / 2, 0, WT + 0.6, [pane(26, 32, 2.6, 4.2), pane(35, 41, 2.6, 4.2)], 'brick', 'brick');
  wall(m, 'z', -EZ, 22, EX + W / 2, 0, 9.4, [pane(-32, -26, 2.6, 4.2), pane(-20, -14, 2.6, 4.2)], 'brick', 'brick');
  wall(m, 'x', HX + W, EX, -4 + W / 2, 0, 9.4, [door(36, 3, 3), door(26, 1.6)], 'brick', 'plaster', W, 'concrete', 0, { tint: DARK });
  wall(m, 'z', -EZ, -HZ - W, HX + W / 2, 0, 5.6, [door(-28, 3, 3), door(-22.4, 1.6)], 'plaster', 'brick', W, 'concrete', 0, { tint: CREAM });

  // ------------------------------------------------------------------ east: the small hall with its tank
  lid(HX + W, EX, -4, 22, 9.4, 'corrugated', [], 0.3, { tint: DARK });
  wall(m, 'x', HX + W, EX, 22 - W / 2, 0, 9.4, [door(27, 3, 3), door(41, 2)], 'plaster', 'corrugated', W, 'concrete', 0, { tint: DARK });
  // the basin, dry: its rim, steps down into it at two corners
  for (const [x0, x1, z0, z1] of [[tank.x0 - 0.2, tank.x0, tank.z0, tank.z1], [tank.x1, tank.x1 + 0.2, tank.z0, tank.z1], [tank.x0, tank.x1, tank.z0 - 0.2, tank.z0], [tank.x0, tank.x1, tank.z1, tank.z1 + 0.2]] as const) m.box(x0, -1.3, z0, x1, -0.401, z1, 'floor_tile', 'concrete', 0, FIX);
  m.stairs(tank.x0, 6.2, 0, -1, '+x', 2.4, 1.6, 'floor_tile', 'concrete');
  m.stairs(41.6, tank.z1, 0, -1, '-z', 2.4, 1.6, 'floor_tile', 'concrete');
  // a ship's bow for a sea that is not there, and the green behind it
  m.prop('studio_ship', 38.6, -1, 10.4, 0);
  solid(m, 36.4, -1, 9.0, 41.4, 1.5, 11.8, 'wood');
  m.box(EX - 0.5, 0, -1, EX - 0.42, 7.5, 21, 'plaster', 'wood', 0, { ...FIX, tint: '#2f9a3c' });

  // ------------------------------------------------------------------ north: a street of nothing but fronts
  const FZ = 30.4, FH = 7.2;
  type Front = [number, number, VisualMat, string, Opening[]];
  const fronts: Front[] = [
    [-22.3, -19, 'brick', '#7d6a5c', []],
    [-19, -9, 'plaster', '#c9a86f', [door(-10.6, 1.5), pane(-18.2, -12.2, 0.9, 2.5)]],
    [-9, -3.6, 'brick', BRICKRED, []],
    [-3.6, 5.6, 'plaster', '#9fb3b0', [door(4.4, 1.5), pane(-2.8, 2.8, 0.9, 2.5)]],
    [5.6, 11, 'brick', '#6f5a50', []],
    [11, 21, 'plaster', '#c98f78', [door(12.4, 1.5), pane(14.2, 20.2, 0.9, 2.5)]],
    [21, 22.3, 'brick', '#7d6a5c', []],
  ];
  for (const [i, [a, b, v, tint, open]] of fronts.entries()) {
    wall(m, 'x', a, b, FZ, 0, FH + (i % 3) * 0.7, open, v, 'pine_board', 0.24, 'wood', open.length ? 0 : BoxFlag.PENETRABLE, { tint });
    m.box(a, FH + (i % 3) * 0.7, FZ - 0.4, b, FH + (i % 3) * 0.7 + 0.3, FZ + 0.12, 'plaster', 'wood', BoxFlag.NO_WALK, { ...FIX, tint: CREAM });
  }
  // three doors lead somewhere: the rooms behind them have a roof and a way from one to the next
  for (const [a, b] of [[-19, -9], [-3.6, 5.6], [11, 21]] as const) {
    lid(a, b, FZ + 0.12, EZ, 3.1, 'ceiling', [], 0.3, { fixed: undefined, breaks: 'wood' });
    for (const x of [a, b]) wall(m, 'z', FZ + 0.12, EZ, x, 0, 3.1, [door(34.4, 1.4)], 'pine_board', 'pine_board', 0.16, 'wood', BoxFlag.PENETRABLE);
  }
  wall(m, 'x', -EX, EX, EZ + W / 2, 0, 4.6, [], 'brick', 'brick');
  for (const [a, b] of [[-22.3, -19], [-9, -3.6], [5.6, 11], [21, 22.3]] as const) lid(a, b, FZ + 0.12, EZ, 4.2, 'corrugated', [], 0.2);
  for (const x of [-22.3 + 0.08, 22.3 - 0.08]) wall(m, 'z', FZ + 0.12, EZ, x, 0, 4.6, [door(34.4, 1.4)], 'brick', 'pine_board', 0.16, 'wood');
  // kerbs, lamps, windows that are painted wood
  for (const [z0, z1] of [[28.6, FZ - 0.12], [HZ + W, 21.8]] as const) m.box(-HX, 0, z0, HX, 0.14, z1, 'concrete', 'concrete', 0, { ...FIX, profile: 'walkable' });
  for (const [i, x] of [-20.6, -7.6, -5, 7, 9.6].entries()) for (const y of i % 2 ? [1.0, 4.2] : [1.0, 4.3]) m.prop('front_window', x, y, FZ - 0.12, Math.PI);
  for (const x of [-17.2, -14, -10.8, -2, 1, 4, 12.8, 16, 19.2]) m.prop('front_window', x, 4.3, FZ - 0.12, Math.PI);
  for (const x of [-6.3, 8.3]) m.prop('front_door', x, 0.14, FZ - 0.12, Math.PI);
  for (const x of [-16, 0, 16]) for (const z of [28.9, 21.5]) (m.prop('street_lamp', x, 0.14, z), m.box(x - 0.09, 0.14, z - 0.09, x + 0.09, 4, z + 0.09, 'invisible', 'metal', BoxFlag.NO_WALK, FIX));
  m.prop('sign_varden', -HX + 9, 8.2, HZ + W + 0.02);

  // ------------------------------------------------------------------ north-west: the gate yard; north-east: where old sets end up
  wall(m, 'z', 4, EZ, -EX - W / 2, 0, 4.6, [{ a: 15, b: 21, y1: 4.0 }], 'brick', 'brick');
  m.prop('studio_gate', -EX, 0, 18, Math.PI / 2);
  m.box(-EX - 0.2, 0, 15, -EX - 0.05, 4, 21, 'invisible', 'metal', BoxFlag.SHOOT_THROUGH | BoxFlag.NO_WALK | BoxFlag.GATE, FIX);
  // the porter's lodge
  for (const x of [-EX + 0.3, -41.2]) wall(m, 'z', 22.4, 26.4, x, 0, 2.8, x > -43 ? [pane(23, 25.8)] : [], 'plaster', 'plaster', 0.16, 'concrete', 0, { tint: CREAM });
  wall(m, 'x', -EX + 0.3, -41.2, 22.4, 0, 2.8, [door(-42.6, 1.4)], 'plaster', 'plaster', 0.16, 'concrete', 0, { tint: CREAM });
  wall(m, 'x', -EX + 0.3, -41.2, 26.4, 0, 2.8, [pane(-44.2, -42)], 'plaster', 'plaster', 0.16, 'concrete', 0, { tint: CREAM });
  lid(-EX + 0.2, -40.8, 22, 26.8, 2.8, 'plaster', [], 0.2, { tint: TEAL });
  // the star's caravan: one walks through it
  const van = (x: number, z: number) => {
    const y = 0.5, L = 3.7, w = 1.25;
    m.box(x - w, y - 0.12, z - L, x + w, y, z + L, 'floor_wood', 'wood', 0, { ...FIX, profile: 'walkable' });
    m.box(x - w, y + 2.2, z - L, x + w, y + 2.35, z + L, 'plaster', 'metal', 0, { ...FIX, tint: CREAM });
    for (const s of [-1, 1]) {
      wall(m, 'z', z - L, z + L, x + s * w, y, y + 2.2, s > 0 ? [door(z - 2.2, 1.3, 2.05), pane(z + 0.4, z + 2.8, 0.9, 1.7)] : [pane(z - 2.8, z - 0.4, 0.9, 1.7), door(z + 2.2, 1.3, 2.05)], 'plaster', 'plaster', 0.1, 'metal', BoxFlag.PENETRABLE, { tint: '#b9c4c0' });
      wall(m, 'x', x - w, x + w, z + s * L, y, y + 2.2, [pane(x - 0.7, x + 0.7, 0.9, 1.7)], 'plaster', 'plaster', 0.1, 'metal', BoxFlag.PENETRABLE, { tint: '#b9c4c0' });
      m.box(x + s * (w + 0.05) + (s > 0 ? 0 : -0.7), 0, z - s * 2.2 - 0.6, x + s * (w + 0.05) + (s > 0 ? 0.7 : 0), 0.25, z - s * 2.2 + 0.6, 'steel_dark', 'metal', 0, { ...FIX, profile: 'walkable' });
    }
    m.box(x - w + 0.15, 0, z - L + 0.2, x + w - 0.15, y - 0.12, z + L - 0.2, 'steel_dark', 'metal', 0, FIX);
    m.prop('studio_caravan', x, 0, z);
  };
  van(-30.4, 11.6);
  // in the workshop the same length of flats stands in its rack
  solid(m, 29.2, 0, -15.3, 31.6, 2.8, -7.9, 'wood');
  m.prop('studio_flats', 30.4, 0, -11.6);
  // east: the fronts of films long over lean there
  wall(m, 'z', 22, EZ, EX + W / 2, 0, 4.6, [], 'brick', 'brick');
  for (const [x, z, w, t] of [[29, 28.4, 5, '#b4553c'], [38, 31.6, 6, '#4f7a92'], [40.6, 25.6, 4, '#c9a24a']] as const) {
    m.box(x - w / 2, 0, z - 0.06, x + w / 2, 3.6, z + 0.06, 'pine_board', 'wood', BoxFlag.PENETRABLE, { ...FIX, faces: { '-z': 'plaster' }, tint: t });
    for (const e of [-1, 1]) m.prop('studio_brace', x + e * (w / 2 - 0.5), 0, z + 0.06);
  }

  // ------------------------------------------------------------------ round the stage: what is needed to shoot
  both((s) => {
    const t = s > 0 ? 0 : Math.PI;
    // the assistant director's desk
    solid(m, Math.min(-s * 18.1, -s * 17.2), 0, -1, Math.max(-s * 18.1, -s * 17.2), 1.05, 1);
    m.prop('studio_desk', -s * 17.65, 0, 0, t + Math.PI / 2);
    // the camera on its crane; flight cases; the wind machine
    solid(m, -s * 16.4 - 0.9, 0, s * 10.6 - 0.9, -s * 16.4 + 0.9, 1.3, s * 10.6 + 0.9);
    m.prop('studio_crane', -s * 16.4, 0, s * 10.6, t + 0.9);
    solid(m, s * 15.8 - 0.65, 0, s * 9.6 - 1.2, s * 15.8 + 0.65, 1.15, s * 9.6 + 1.2, 'wood');
    m.prop('studio_cases', s * 15.8, 0, s * 9.6, t);
    solid(m, s * 6.6 - 0.8, 0, s * 15.1 - 0.6, s * 6.6 + 0.8, 1.9, s * 15.1 + 0.6);
    m.prop('studio_wind', s * 6.6, 0, s * 15.1, t + Math.PI);
    solid(m, -s * 5.4 - 1.1, 0, s * 14.9 - 0.35, -s * 5.4 + 1.1, 1.1, s * 14.9 + 0.35, 'wood');
    m.prop('studio_video', -s * 5.4, 0, s * 14.9, t);
    solid(m, s * 17.4 - 0.4, 0, -s * 5.4 - 0.4, s * 17.4 + 0.4, 0.75, -s * 5.4 + 0.4);
    m.prop('studio_fogger', s * 17.4, 0, -s * 5.4, t);
    for (const [x, z, a] of [[-14.2, 5.4, 1.9], [-13.9, -7.2, 1.2], [2.8, 15.6, 3.1]] as const) (m.prop('studio_fresnel', s * x, 0, s * z, t + a), m.box(s * x - 0.12, 0, s * z - 0.12, s * x + 0.12, 2, s * z + 0.12, 'invisible', 'metal', BoxFlag.NO_WALK | BoxFlag.SHOOT_THROUGH, FIX));
    for (const x of [-15.4, -14.5]) m.prop('studio_chair', s * x, 0, s * 1.9 + (x < -15 ? 0.2 : 0), t + Math.PI / 2);
    // red lamps over the doors
    m.prop('studio_redlamp', -s * (HX - 0.02), 3.8, s * 9, t + Math.PI / 2);
  });

  // ------------------------------------------------------------------ the revolving stage
  const part = (f: (p: MapBuilder) => void): PartDef => {
    const p = new MapBuilder();
    p.railVis = m.railVis;
    f(p);
    return { boxes: p.boxes, props: p.props };
  };
  const base = part((p) => {
    const chord = (x0: number, x1: number, r: number, far: boolean) => Math.sqrt(Math.max(0, r * r - (far ? Math.max(x0 * x0, x1 * x1) : ((x0 + x1) / 2) ** 2)));
    // walked on: strips up to its edge. Seen: boards a little less far, the steel band round them is a model
    for (let x = -R; x < R; x += 0.5) {
      const z = chord(x, x + 0.5, R, false);
      if (z > 0.4) p.box(x, 0, -z, x + 0.5, D, z, 'invisible', 'wood', 0, { ...FIX, profile: 'walkable' });
    }
    for (let x = -12; x < 12; x++) {
      const z = chord(x, x + 1, 12.7, true);
      p.box(x, D - 0.02, -z, x + 1, D + 0.004, z, 'planking', 'wood', 0, { ...FIX, noCollide: true, seed: 5 });
    }
    p.prop('studio_ring', 0, 0, 0);
    // the well in the middle, with its windlass: no line of sight goes through the crossing
    solid(p, -0.9, D, -0.9, 0.9, D + 2.3, 0.9, 'wood');
    p.prop('west_well', 0, D, 0);
  });
  /**
   * Everything of a set is told for the quarter that stands in front at first, x -13..0 and z 0..13; set `k` stands so far back that
   * it is there after `k` quarters.
   */
  const spinBox = (b: MapBox, k: number) => {
    for (let i = 0; i < k; i++) {
      const { min: a, max: c } = b;
      [a.x, a.z, c.x, c.z] = [-c.z, a.x, -a.z, c.x];
      if (b.faces) { const f = b.faces, g: Partial<Record<Face, VisualMat>> = { ...f }; delete g['+x']; delete g['-x']; delete g['+z']; delete g['-z']; if (f['+x']) g['+z'] = f['+x']; if (f['-x']) g['-z'] = f['-x']; if (f['+z']) g['-x'] = f['+z']; if (f['-z']) g['+x'] = f['-z']; b.faces = g; }
    }
  };
  const spunProp = (q: { pos: { x: number; z: number }; rotY: number }, k: number) => {
    for (let i = 0; i < k; i++) { [q.pos.x, q.pos.z] = [-q.pos.z, q.pos.x]; q.rotY -= Math.PI / 2; }
  };
  const H = 3.4, T = 0.16, P = BoxFlag.PENETRABLE;
  interface SetPlan { out: VisualMat; in: VisualMat; tint?: string; west: Opening[]; north: Opening[]; toNext: Opening[]; floor: VisualMat; floorTint?: string; inside: (p: MapBuilder) => void }
  const plans: SetPlan[] = [
    { // the saloon
      out: 'plank', in: 'wood_panel', tint: '#a8705a', west: [door(4.6, 1.8, 2.5), pane(1, 3, 0.9, 2.2)], north: [pane(-6.8, -4.8, 0.9, 2.2), door(-2, 1.5)], toNext: [door(-5.2, 1.5)], floor: 'floor_wood',
      inside: (p) => {
        solid(p, -4.6, D, 5.4, -3.9, D + 1.12, 7.0, 'wood');
        solid(p, -7.4, D, 6.3, -4.6, D + 1.12, 7.0, 'wood');
        p.prop('west_bar', -6.0, D, 6.65);
        p.prop('west_bar_end', -4.25, D, 6.2);
        for (const [x, z] of [[-6.2, 2.4], [-2.6, 3.4]] as const) (solid(p, x - 0.55, D, z - 0.55, x + 0.55, D + 0.8, z + 0.55, 'wood', P), p.prop('west_table', x, D, z, x));
        solid(p, -1.0, D, 5.0, -0.3, D + 1.35, 6.6, 'wood');
        p.prop('west_piano', -0.6, D, 5.8, -Math.PI / 2);
        p.prop('west_doors', -S, D, 4.6, Math.PI / 2);
      },
    },
    { // the jail
      out: 'plaster', in: 'plaster', tint: SAND, west: [door(2.4, 1.5), pane(5, 6.4, 1.4, 2.2)], north: [door(-5.6, 1.5), pane(-3.2, -1.8, 1.4, 2.2)], toNext: [door(-6.4, 1.5)], floor: 'planking',
      inside: (p) => {
        // two cells, their doors open
        for (const z of [4.0]) for (const [a, b] of [[-3.6, -2.7], [-1.2, 0]] as const) (p.box(a, D, z - 0.03, b, D + 2.6, z + 0.03, 'invisible', 'metal', BoxFlag.SHOOT_THROUGH, FIX), p.prop('west_bars', (a + b) / 2, D, z, 0, false, b - a));
        p.box(-3.63, D, 4.0, -3.57, D + 2.6, 8, 'invisible', 'metal', BoxFlag.SHOOT_THROUGH, FIX);
        for (const z of [4.67, 6, 7.33]) p.prop('west_bars', -3.6, D, z, Math.PI / 2, false, 1.33);
        solid(p, -2.9, D, 7.1, -0.9, D + 0.5, 7.9, 'wood');
        p.prop('west_bunk', -1.9, D, 7.5);
        solid(p, -7.2, D, 5.4, -6.2, D + 0.8, 7.2, 'wood', P);
        p.prop('west_desk', -6.7, D, 6.3, Math.PI / 2);
        p.prop('west_rack', -3.4, D + 1.2, 0.1);
      },
    },
    { // the bank
      out: 'brick', in: 'plaster', tint: '#9db3a2', west: [door(5.4, 1.6), pane(1.4, 3.8, 0.9, 2.3)], north: [pane(-7, -4.8, 0.9, 2.3), door(-2.6, 1.6)], toNext: [door(-4.4, 1.6)], floor: 'floor_tile',
      inside: (p) => {
        solid(p, -5.4, D, 3.0, -1.6, D + 1.15, 3.6, 'wood');
        p.box(-5.4, D + 1.15, 3.27, -1.6, D + 2.1, 3.33, 'invisible', 'metal', BoxFlag.SHOOT_THROUGH, FIX);
        for (const x of [-4.45, -2.55]) p.prop('west_teller', x, D, 3.3);
        solid(p, -1.3, D, 6.4, -0.2, D + 1.6, 7.7);
        p.prop('west_safe', -0.75, D, 7.05, -Math.PI / 2);
        solid(p, -7.4, D, 0.4, -5.6, D + 0.8, 1.2, 'wood', P);
        p.prop('west_desk', -6.5, D, 0.8);
      },
    },
    { // the stable
      out: 'pine_board', in: 'pine_board', tint: undefined, west: [{ a: 3, b: 6, y1: 2.7 }], north: [door(-5, 2.4, 2.7), pane(-2.4, -0.8, 1.3, 2.1)], toNext: [door(-3.6, 1.5)], floor: 'cladding',
      inside: (p) => {
        for (const x of [-2.6]) p.box(x - 0.06, D, 4.8, x + 0.06, D + 1.4, 8, 'plank', 'wood', P, FIX);
        p.box(-1.5, D, 4.74, 0, D + 1.4, 4.86, 'plank', 'wood', P, FIX);
        for (const [x, z, y, a] of [[-0.8, 7.2, 0, 0.1], [-0.8, 7.25, 0.55, -0.06], [-3.5, 7.4, 0, 0.05], [-7.2, 1.0, 0, 1.6]] as const) (solid(p, x - 0.6, D + y, z - 0.4, x + 0.6, D + y + 0.55, z + 0.4, 'wood', P), p.prop('west_hay', x, D + y, z, a));
        solid(p, -7.5, D, 6.7, -6.3, D + 0.55, 7.3, 'wood');
        p.prop('west_trough', -6.9, D, 7.0);
        for (const z of [1.3, 2.1]) (solid(p, -0.7, D, z - 0.36, 0.0 - 0.1, D + 0.95, z + 0.36, 'wood', P), p.prop('west_barrel', -0.42, D, z));
      },
    },
  ];
  const sets = part((all) => {
    for (const [k, w] of plans.entries()) {
      const p = part((q) => {
        const E: Partial<MapBox> = { ...FIX, tint: w.tint };
        // two fronts to the street; the one to the west carries the name
        wall(q, 'z', 0, S, -S, D, D + H, w.west, w.out, w.in, T, 'wood', P, E);
        wall(q, 'x', -S, 0, S, D, D + H, w.north, w.in, w.out, T, 'wood', P, E);
        q.box(-S - 0.12, D + H, -0.08, -S + 0.12, D + H + 1.2, S + 0.08, w.out, 'wood', P | BoxFlag.NO_WALK, E);
        q.prop(['sign_saloon', 'sign_jail', 'sign_bank', 'sign_stable'][k]!, -S - 0.14, D + H + 0.6, S / 2, -Math.PI / 2);
        // to the quarter that comes after it; the crossing in the middle stays open
        wall(q, 'x', -S, -O, 0, D, D + H, w.toNext, plans[(k + 1) % 4]!.in, w.in, T, 'wood', P, FIX);
        q.box(-S + 0.08, D, 0.08, -0.08, D + 0.01, S - 0.08, w.floor, 'wood', 0, { ...FIX, noCollide: true, finish: true });
        // the porch: a roof on posts along the west front
        q.box(-S - 1.5, D + 2.75, 0.6, -S - 0.08, D + 2.85, S - 0.4, 'plank', 'wood', P | BoxFlag.NO_WALK, FIX);
        for (const z of [0.9, 3.4, S - 0.7]) q.box(-S - 1.45, D, z - 0.06, -S - 1.33, D + 2.75, z + 0.06, 'pine_board', 'wood', P, FIX);
        // out on the street
        const wagon = k % 2 === 0;
        if (wagon) (solid(q, -6.4, D, 9.1, -3.4, D + 1.3, 10.5, 'wood'), q.prop('west_wagon', -4.9, D, 9.8));
        else for (const [x, z] of [[-3.2, 9.0], [-4.0, 9.1], [-3.6, 9.8]] as const) (solid(q, x - 0.36, D, z - 0.36, x + 0.36, D + 0.95, z + 0.36, 'wood', P), q.prop('west_barrel', x, D, z, x));
        solid(q, -8.9, D, 8.6, -8.1, D + 0.9, 9.4, 'wood', P);
        q.prop('west_crate', -8.5, D, 9.0, 0.2);
        q.prop('studio_brace', -O - 0.5, D, 0.08);
      });
      const inner = part(w.inside);
      for (const b of [...p.boxes, ...inner.boxes]) (spinBox(b, k), all.boxes.push(b));
      for (const q of [...(p.props ?? []), ...(inner.props ?? [])]) (spunProp(q, k), all.props.push(q));
    }
  });
  const machines: MachineDef[] = [
    {
      kind: 'stage', id: 'stage', name: 'Next take', controls: [-1, 1].map((k) => ({ at: { x: k * 17.367, y: 1.25, z: k * -0.3 }, secs: 2, reach: 1.6, as: 'desk' as const, on: 'case' as const, yaw: (k * Math.PI) / 2 })),
      at: { x: 0, y: 0, z: 0 }, r: R, high: 5, floor: base, sets, names: ['Saloon', 'Jail', 'Bank', 'Stable'], bell: 8, turn: 12, every: 110, first: 60, rest: 20,
    },
    { kind: 'vent', id: 'fog', name: 'Fog machine', what: 'mist', at: [{ x: 14.6, y: 0, z: -4 }, { x: 9.6, y: 0, z: -13.6 }, { x: 16.4, y: 0, z: -10 }], lasts: 14, rest: 45, controls: [{ at: { x: 17.55, y: 1.07, z: -5.3 }, secs: 1.5, reach: 1.6, as: 'push', on: 'mast', yaw: Math.PI }] },
    { kind: 'vent', id: 'snow', name: 'Snow machine', what: 'mist', at: [{ x: -14.6, y: 0, z: 4 }, { x: -9.6, y: 0, z: 13.6 }, { x: -16.4, y: 0, z: 10 }], lasts: 14, rest: 45, controls: [{ at: { x: -17.55, y: 1.07, z: 5.3 }, secs: 1.5, reach: 1.6, as: 'push', on: 'mast', yaw: 0 }] },
  ];

  // ------------------------------------------------------------------ lamps
  const WARM = '#ffd9a0', COOL = '#eaf3ff', TUNG = '#ffc988';
  const tube = (x: number, y: number, z: number, k = 1, range = 9, along: 'x' | 'z' = 'x', color = COOL) => m.light({ kind: 'point', pos: { x, y: y - 0.08, z }, color, intensity: k, range, fixture: 'tube', along });
  const hang = (x: number, y: number, z: number, k = 1, range = 9, color = WARM) => m.light({ kind: 'point', pos: { x, y, z }, color, intensity: k, range, fixture: 'hanging' });
  // over the sets: the big lamps of the film
  for (const x of [-9, 0, 9]) for (const z of [-9, 0, 9]) m.light({ kind: 'point', pos: { x, y: 9.2, z }, color: TUNG, intensity: x || z ? 1.5 : 1.9, range: 15, fixture: 'hanging' });
  for (const s of [-1, 1]) for (const x of [-16, -5.5, 5.5, 16]) tube(x, G - 0.14, s * 18.9, 0.7, 7.5);
  for (const s of [-1, 1]) for (const z of [-10, 0, 10]) tube(s * 20.8, G - 0.14, z, 0.65, 7.5, 'z');
  for (const s of [-1, 1]) (tube(s * 7.6, UP, s * 16.1, 0.8, 7, 'x', WARM), tube(s * 4.4, UP, s * 10.6, 0.8, 7, 'z', WARM));
  for (const x of [-3.8, 3.8]) for (const z of [-3.8, 3.8]) m.light({ kind: 'point', pos: { x, y: UP - 0.12, z }, color: WARM, intensity: 0.7, range: 6.5, fixture: 'bulkhead' });
  for (const x of [-35.6, -27]) for (const z of [-0.5]) hang(x, 3.4, z, 1, 8);
  for (const z of [-10, -17.6]) hang(-36, 3.4, z, 1, 8);
  tube(-42.2, CT, -6.5, 1, 8, 'z');
  hang(-26.4, 3.6, -11, 0.9, 7.5);
  for (const s of [-1, 1]) for (const z of [-13.6, -6.2]) m.light({ kind: 'point', pos: { x: s * 26.6, y: G + 2.6, z: -s * z }, color: WARM, intensity: 0.85, range: 7, fixture: 'opal' });
  for (const [x, z] of [[-41, -23.4], [-33, -23.4], [-26, -24], [-41, -33], [-33, -33], [-26, -33], [-41, -28], [-32, -28]] as const) tube(x, 3.4, z, 0.85, 7, 'x', WARM);
  for (const x of [-20.6, -11, -1, 9, 20.6]) for (const z of [-28]) tube(x, PT, z, 1.15, 10, 'x', WARM);
  for (const x of [-11, 9]) for (const z of [-34, -22]) tube(x, PT, z, 0.8, 8, 'x', WARM);
  for (const x of [28, 39]) for (const z of [-31, -20, -9]) tube(x, WT, z, 1.25, 11, 'x');
  for (const [x, z] of [[27, 18.6], [37, 19.6], [38, 1], [27, 0]] as const) hang(x, 7.4, z, 1.9, 14, COOL);
  m.light({ kind: 'point', pos: { x: 38.4, y: 7.4, z: 10.4 }, color: COOL, intensity: 2.2, range: 15, fixture: 'hanging' });
  for (const x of [-16, 0, 16]) for (const z of [28.9, 21.5]) m.light({ kind: 'point', pos: { x, y: 3.9, z }, color: '#ffd08a', intensity: 1.1, range: 11, fixture: 'none' });
  for (const [a, b] of [[-19, -9], [-3.6, 5.6], [11, 21]] as const) hang((a + b) / 2, 2.6, 33.2, 0.9, 7);
  for (const [x, y, z] of [[-34, 4.2, 4.3], [-22.6, 4.8, 14], [22.6, 4.8, 28], [36, 5, 22.3]] as const) m.light({ kind: 'point', pos: { x, y, z }, color: '#ffd9a0', intensity: 1.1, range: 11, fixture: 'bulkhead' });
  hang(-43, 2.4, 24.4, 0.6, 5);
  m.light({ kind: 'point', pos: { x: -30.4, y: 2.5, z: 11.6 }, color: WARM, intensity: 0.6, range: 5, fixture: 'opal' });

  // ------------------------------------------------------------------ rooms
  const zone = (name: string, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, r: 'room' | 'hall' | 'corridor' | 'outdoor') => m.zone(name, x0, y0, z0, x1, y1, z1, r, r !== 'outdoor');
  zone('Revolving Stage', -10, 0, -10, 10, G, 10, 'hall');
  zone("Director's Box", -32, G, -17, -HX - W, G + 3, -3, 'room');
  zone('Lighting Control', HX + W, G, 3, 32, G + 3, 17, 'room');
  zone('Gallery', -HX, G - 0.5, -HZ, HX, HT, HZ, 'hall');
  zone('Stage One', -HX, 0, -HZ, HX, HT, HZ, 'hall');
  zone('Machine Room', -20, M - 0.5, -18, 20, -0.41, 18, 'corridor');
  zone('Canteen', -EX, 0, -20, -HX, CT, 4, 'room');
  zone('Dressing Rooms', -EX, 0, -EZ, -HX, 3.4, -20, 'corridor');
  zone('Prop Store', -HX, 0, -EZ, HX, PT, -HZ, 'hall');
  zone('Workshop', HX, 0, -EZ, EX, WT, -4, 'hall');
  zone('Tank Stage', HX, -1.4, -4, EX, 9.4, 22, 'hall');
  for (const [n, a, b] of [['Café', -19, -9], ['Cutting Room', -3.6, 5.6], ['Wardrobe', 11, 21]] as const) zone(n, a, 0, FZ, b, 3.1, EZ, 'room');
  zone('Backlot', -HX, 0, HZ, HX, 12, EZ, 'outdoor');
  zone('Gate Yard', -EX, 0, 4, -HX, 12, EZ, 'outdoor');
  zone('Old Sets', HX, 0, 22, EX, 12, EZ, 'outdoor');

  // ------------------------------------------------------------------ who starts where, and what is fought for
  const Q = Math.PI / 2;
  for (const [x, z] of [[-43, 10], [-43, 13.4], [-42.4, 17], [-42.4, 20], [-39.4, 9], [-39.4, 13.7], [-39, 17], [-39, 21], [-39, 28.6], [-42.6, 29], [-36, 32.2], [-41, 33]] as const) (m.spawn(x, 0, z, Q, 0), m.spawn(-x, 0, -z, -Q, 1));
  for (const [x, y, z, yaw] of [[-25, 0, 1.6, -Q], [-42, 0, -17, Q], [-43, 0, -33.6, Q], [26, 0, -2, Q], [43, 0, 19.6, -Q], [41, 0, 28.4, -Q], [-20.6, 0, -34, 0], [20.6, 0, -22, Q], [-17.6, 0, 34.4, Q], [15.7, 0, 33.4, -Q], [-25, G, -12, 0], [25, G, 12, Math.PI], [20.6, 0, 18.6, Math.PI], [-20.6, 0, -18.6, 0]] as const) m.spawn(x, y, z, yaw, -1);
  const spot = (x: number, y: number, z: number) => ({ x, y, z });
  m.capture.push(
    { id: 'A', name: 'Backlot', pos: spot(-1, 0, 25.4), radius: 4.5 },
    { id: 'B', name: 'Revolving Stage', pos: spot(0, D, 0), radius: 4 },
    { id: 'C', name: 'Prop Store', pos: spot(1, 0, -28), radius: 4.5 },
  );
  m.hotspots.push(spot(-15, 0, 0), spot(15, 0, 0), spot(0, 0, 16), spot(0, 0, -16), spot(-19.6, 0, 9), spot(19.6, 0, -9), spot(-12, 0, 25.4), spot(12, 0, 25.4), spot(-12, 0, -28), spot(13, 0, -28), spot(-30, 0, -9), spot(28, 0, 9), spot(38, -1, 7), spot(33, 0, -20), spot(-34, 0, 20),
    spot(-34, 0, -28), spot(-26, G, -8), spot(26, G, 8), spot(0, G, 19), spot(0, G, -19), spot(4.6, M, 0), spot(34, 0, 28));

  type Pt = [number, number, number];
  const way = (id: string, name: string, tier: 'primary' | 'secondary', what: string, pts: Pt[]) => m.route(id, name, tier, what, pts);
  way('ringnorth', 'North Aisle', 'primary', 'from the yard door round the stage', [[-24, 0, 9], [-20, 0, 9], [-18.6, 0, 13.4], [-9.4, 0, 13.6], [0, 0, 14.6], [9, 0, 13.4], [18.6, 0, 13.2], [20, 0, 9], [24, 0, 9]]);
  way('ringsouth', 'South Aisle', 'primary', 'from the workshop door round the stage', [[24, 0, -9], [20, 0, -9], [18.6, 0, -13.4], [9.4, 0, -13.6], [0, 0, -14.6], [-9, 0, -13.4], [-18.6, 0, -13.2], [-20, 0, -9], [-24, 0, -9]]);
  way('street', 'Backlot', 'primary', 'along the painted fronts', [[-26, 0, 25.4], [-12, 0, 25.4], [0, 0, 25.4], [12, 0, 25.4], [26, 0, 25.4]]);
  way('store', 'Prop Store', 'primary', 'between the high shelves', [[26, 0, -28], [12, 0, -28], [0, 0, -28], [-12, 0, -28], [-26, 0, -28]]);
  way('northdoor', 'North Door', 'primary', 'from the backlot to the stage', [[-4.6, 0, 24], [-4.6, 0, 18.6], [-3, 0, 14.4]]);
  way('southdoor', 'South Door', 'primary', 'from the prop store to the stage', [[4.6, 0, -24], [4.6, 0, -18.6], [3, 0, -14.4]]);
  way('northeast', 'Side Door', 'secondary', 'from the backlot past the well', [[13.6, 0, 23], [13.6, 0, 18.7], [20.8, 0, 18], [20.4, 0, 12]]);
  way('southwest', 'Side Door', 'secondary', 'from the prop store past the well', [[-13.6, 0, -23], [-13.6, 0, -18.7], [-20.8, 0, -18], [-20.4, 0, -12]]);
  way('canteen', 'Canteen', 'primary', 'from the yard through the canteen to the dressing rooms', [[-36, 0, 6], [-36, 0, 1], [-34.4, 0, -4], [-34.4, 0, -17.6], [-26, 0, -18.6], [-26, 0, -22], [-26, 0, -27]]);
  way('tank', 'Tank Stage', 'primary', 'from the workshop past the tank to the old sets', [[36, 0, -6], [36, 0, -1], [31.4, 0, 2], [31.4, 0, 18.4], [27, 0, 20], [27, 0, 24], [26, 0, 27]]);
  way('gallerywest', 'Gallery', 'secondary', 'up from the north aisle round to the director', [[-8.6, 0, 17], [-19.8, G, 17], [-20.8, G, 10], [-20.8, G, -4.6], [-24, G, -4.6], [-26, G, -9]]);
  way('galleryeast', 'Gallery', 'secondary', 'up from the south aisle round to the lighting control', [[8.6, 0, -17], [19.8, G, -17], [20.8, G, -10], [20.8, G, 4.6], [24, G, 4.6], [26, G, 9]]);
  way('director', "Director's Stairs", 'secondary', 'from the canteen up to the box', [[-33, 0, -5.4], [-31, 0, -5.8], [-31, G, -15.8], [-27, G, -15.8], [-26, G, -9]]);
  way('lighting', 'Lighting Stairs', 'secondary', 'from the tank stage up to the control', [[32.6, 0, 4], [31, 0, 5.8], [31, G, 15.8], [27, G, 15.8], [26, G, 9]]);
  way('under', 'Machine Room', 'secondary', 'under the stage from one corner to the other', [[-20.4, 0, -16.1], [-11, M, -16.1], [-4.4, M, -16.1], [-4.4, M, -5], [-3, M, 0], [-2.4, M, 3], [4.4, M, 5.4], [4.4, M, 16.1], [11, M, 16.1], [20.4, 0, 16.1]]);
  way('fronts', 'Behind the Fronts', 'secondary', 'through the rooms that are real', [[-24, 0, 34.4], [-14, 0, 34.4], [1, 0, 34.4], [16, 0, 34.4], [24, 0, 34.4]]);

  if (!o.bare && FINAL_CUT_LIBRARY) addLibrarySolids(m, FINAL_CUT_LIBRARY);
  return {
    id: 'final_cut',
    name: 'FINAL CUT',
    subtitle: 'Varden Pictures · Port Meridian',
    lore: 'The last film studio of the coast, bankrupt twice and still shooting. The director finishes the picture whatever happens on the set, and takes a firefight for good improvisation.',
    machines,
    storeys: [M, 0, G],
    boxes: m.boxes, containers: m.containers, props: m.props, lights: m.lights, spawns: m.spawns, zones: m.zones, volumes: m.volumes, capture: m.capture,
    siege: { attackFrom: 0, sites: [
      { id: 'A', name: 'Tank Stage', pos: spot(31.6, 0, 1.6), radius: 3 },
      { id: 'B', name: 'Prop Store', pos: spot(1, 0, -28), radius: 3 },
    ] },
    hills: [
      { id: '1', name: 'Revolving Stage', pos: spot(0, D, 0), radius: 4.5 },
      { id: '2', name: 'Backlot', pos: spot(4, 0, 25.4), radius: 4.5 },
      { id: '3', name: 'Prop Store', pos: spot(-4, 0, -28), radius: 4.5 },
      { id: '4', name: 'Machine Room', pos: spot(-3, M, 1), radius: 4.5 },
    ],
    flags: [
      { team: 0, name: 'Gate Yard', pos: spot(-40, 0, 17) },
      { team: 1, name: 'Workshop', pos: spot(40, 0, -17) },
    ],
    hotspots: m.hotspots,
    env: 'land',
    around: 'town',
    waterY: -40,
    navCell: 0.5,
    routes: m.routes,
    stairs: m.stairList,
    bounds: { min: { x: -EX - 1, y: M - 1, z: -EZ - 1 }, max: { x: EX + 1, y: 16, z: EZ + 1 } },
    killY: M - 4,
    ...(o.bare || !FINAL_CUT_LIBRARY ? {} : { library: FINAL_CUT_LIBRARY }),
    variants: {
      clear_dusk: {
        id: 'clear_dusk', name: 'Dust over Varden · Golden Hour',
        sky: { top: '#3c4a78', horizon: '#f0a870', sun: '#ffb070' },
        fog: { color: '#a98a86', density: 0.003 },
        ambient: 0.75,
        moon: { dir: { x: 0.7, y: -0.32, z: 0.3 }, color: '#ffb070', intensity: 1.7 },
        rain: 0, lightning: false, wind: 0.25, waves: 0, air: 22, exposure: 1.0,
      },
      clear_night: {
        id: 'clear_night', name: 'Dust over Varden · Night Shoot',
        sky: { top: '#03050b', horizon: '#1a1a2c', sun: '#a9bfdc' },
        fog: { color: '#0d0f18', density: 0.003 },
        ambient: 0.5,
        moon: { dir: { x: 0.45, y: -0.8, z: 0.35 }, color: '#a9bfdc', intensity: 0.4 },
        rain: 0, lightning: false, wind: 0.2, waves: 0, air: 12, exposure: 1.2, dark: 0.5,
      },
    },
  };
}
