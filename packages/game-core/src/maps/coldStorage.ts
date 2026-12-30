import { BoxFlag, type SurfaceMaterial } from '../world.js';
import type { MachineDef, PartDef } from '../machines.js';
import type { GateDef, Loop, Room3 } from '../thermal.js';
import { COLD_STORAGE_LIBRARY } from './data/arenaLibrary.js';
import { addLibrarySolids } from './library.js';
import { MapBuilder, type Face, type MapBox, type MapDef, type VisualMat } from './types.js';
import { coldField, coldGround, DUG, HALVARD, HOUSES, type Rect } from './coldGround.js';

/**
 * COLD STORAGE — Station Halvard above the polar circle (documentation/maps/COLD_STORAGE.md).
 *
 * +z is north. The deep store in the middle, a corridor round it, laboratories west, energy centre east, living module north, vehicle
 * bay south; an ice tunnel below, a second way round over the roofs. What the heating, the store and its doors do stands in thermal.ts.
 */
type Opening = { a: number; b: number; y0?: number; y1?: number };
type Hole = Rect;

/** `bare` leaves the library's models out (for the tool that places them, tools/world/dress.ts). */
export function buildColdStorage(o: { bare?: boolean } = {}): MapDef {
  const m = new MapBuilder();
  const { TUNNEL: T, CAVE, LID, ROOF: R, HALL, STORE: S } = HALVARD;
  const W = 0.3, P = 0.14, DEEP = -1;
  const FENCE = BoxFlag.INVISIBLE | BoxFlag.NO_WALK | BoxFlag.SHOOT_THROUGH;
  const land = (x: number, z: number) => coldGround(x, z).h;
  m.railVis = 'steel_yellow';

  // ------------------------------------------------------------------ walls
  const RED = '#a8402c', WHITE = '#e9ebe8';
  const at = (x: number, w = 1.3, h = 2.25): Opening => ({ a: x - w / 2, b: x + w / 2, y1: h });
  /** A door onto the roofs; its sill lies a hair under them, so that the two do not flicker. */
  const SILL = R - 0.012;
  const up = (x: number, w = 1.3): Opening => ({ a: x - w / 2, b: x + w / 2, y0: SILL, y1: R + 2.25 });
  const win = (a: number, b: number, y0 = 1.05, y1 = 2.25): Opening => ({ a, b, y0, y1 });
  const panes: (Room3 & { loop: Loop })[] = [];
  /** A pane in an opening; it frosts with its loop. */
  const pane = (axis: 'x' | 'z', c: number, q: Opening, loop?: Loop) => {
    const [x0, z0, x1, z1] = axis === 'x' ? [q.a, c - 0.025, q.b, c + 0.025] : [c - 0.025, q.a, c + 0.025, q.b];
    m.box(x0, q.y0!, z0, x1, q.y1!, z1, 'glass', 'glass', BoxFlag.SHOOT_THROUGH, loop === undefined ? {} : { frost: loop });
    if (loop !== undefined) panes.push({ min: { x: x0, y: q.y0!, z: z0 }, max: { x: x1, y: q.y1!, z: z1 }, loop });
  };
  type Side = VisualMat;
  /** Which loop the room behind a wall's face hangs on: its walls carry that colour, and its rime. */
  const lined = (x: number, z: number): VisualMat => {
    if (Math.abs(x) < 14.2 && Math.abs(z) < 12.2) return 'panel_b';
    return x < -14.2 || z > 12.2 ? 'panel_a' : z < -12.2 && Math.abs(x) < 14.2 ? 'panel_c' : 'panel';
  };
  const wall = (axis: 'x' | 'z', a0: number, a1: number, c: number, y0: number, y1: number, low: Side, high: Side, open: Opening[], t: number, extra: Partial<MapBox>, loop?: Loop) => {
    const mid = (a0 + a1) / 2, own = (v: Side, by: number): Side => (v !== 'panel' ? v : axis === 'x' ? lined(mid, c + by) : lined(c + by, mid));
    low = own(low, -0.2);
    high = own(high, 0.2);
    const f: Partial<Record<Face, VisualMat>> = axis === 'x' ? { '-z': low, '+z': high } : { '-x': low, '+x': high };
    const ops = [...open].sort((p, q) => p.a - q.a);
    if (axis === 'x') m.wallX(a0, a1, c, t, y0, y1, 'panel', ops, 'metal', 0, { faces: f, tint: WHITE, ...extra });
    else m.wallZ(a0, a1, c, t, y0, y1, 'panel', ops, 'metal', 0, { faces: f, tint: WHITE, ...extra });
    for (const q of ops) if (q.y0 !== undefined && q.y0 !== SILL && q.y0 > 0.5) pane(axis, c, q, loop);
  };
  /** The living quarters are lined with boards: the only warm colour of the station. */
  const BOARDS: Partial<MapBox> = { breaks: 'wood', mat: 'wood' };
  /** Outside: nobody shoots through it. Under a low roof the wall ends where that begins. */
  const shell = { fixed: true, tint: RED } as Partial<MapBox>;
  const outX = (x0: number, x1: number, z: number, y1: number, south: boolean, open: Opening[], loop?: Loop) => wall('x', x0, x1, z, DEEP, y1 === R ? LID : y1, south ? 'cladding' : 'panel', south ? 'panel' : 'cladding', open, W, shell, loop);
  const outZ = (z0: number, z1: number, x: number, y1: number, west: boolean, open: Opening[], loop?: Loop) => wall('z', z0, z1, x, DEEP, y1 === R ? LID : y1, west ? 'cladding' : 'panel', west ? 'panel' : 'cladding', open, W, shell, loop);
  const inX = (x0: number, x1: number, z: number, open: Opening[], loop?: Loop, y0 = 0, y1: number = LID, wood = false) => wall('x', x0, x1, z, y0, y1, wood ? 'pine_board' : 'panel', wood ? 'pine_board' : 'panel', open, P, wood ? BOARDS : { breaks: 'sheet' }, loop);
  const inZ = (z0: number, z1: number, x: number, open: Opening[], loop?: Loop, y0 = 0, y1: number = LID, wood = false) => wall('z', z0, z1, x, y0, y1, wood ? 'pine_board' : 'panel', wood ? 'pine_board' : 'panel', open, P, wood ? BOARDS : { breaks: 'sheet' }, loop);

  // the deep store: insulated walls a hand's breadth thick, nobody gets through
  const cold = { fixed: true, tint: '#dfe6ea' } as Partial<MapBox>;
  const DN = 4, DS = -4, DW = -4, DE = 4, UW = 5.6, UE = -5.6, GW = 2.6, GH = 2.45;
  wall('x', -11, 11, -9, DEEP, S, 'panel', 'panel_frost', [at(DS, GW, GH)], W, cold);
  wall('x', -11, 11, 9, DEEP, S, 'panel_frost', 'panel', [at(DN, GW, GH)], W, cold);
  wall('z', -9, 9, -11, DEEP, S, 'panel', 'panel_frost', [at(DW, GW, GH), up(UW, 1.8)], W, cold);
  wall('z', -9, 9, 11, DEEP, S, 'panel_frost', 'panel', [at(DE, GW, GH), up(UE, 1.8)], W, cold);

  // the corridor round it
  const AX = 14.2, AZ = 12.2;
  inZ(-AZ, AZ, -AX, [at(2, 2), at(-9), at(9), win(-4.6, -1.8), win(4.4, 6.6)], 0);
  inZ(-AZ, AZ, AX, [at(-2, 2), at(10), at(-10), win(1.4, 4.4)]);
  inX(-AX, AX, AZ, [at(-2.5, 2), at(-10), at(9), win(0.4, 3.4)], 0);
  inX(-AX, AX, -AZ, [at(2.5, 2.2), at(-9), at(12, 1.3), win(-2.8, 0.2)], 2);

  // laboratories
  const LX = -34, LZ = 13;
  outX(LX, -AX, LZ, R, false, [at(-29.6), win(-23.4, -21), win(-18.6, -16.2)], 0);
  outX(LX, -AX, -LZ, R, true, [at(-31.6), at(-16.8), win(-24, -22.2)], 0);
  outZ(-LZ, LZ, LX, R, true, [at(0, 1.5), win(7.6, 10.4), win(-10.4, -7.6), win(2.4, 4.2)], 0);
  inZ(-5, 5, -26, [at(-2.2, 1.6), win(0.6, 3.6)], 0);
  inX(LX, -AX, 5, [at(-29.6), at(-19.4, 1.5), win(-24.4, -21.4)], 0);
  inX(LX, -AX, -5, [at(-17.6, 1.5), win(-32.4, -28.2, 0.9, 2.3), win(-23.8, -21.8)], 0);
  inZ(5, LZ, -25, [at(8.6)], 0);
  const DUCT = { z0: -12.4, z1: -11.2, h: 1.35 };
  inZ(-LZ, -5, -25, [{ a: DUCT.z0, b: DUCT.z1, y1: DUCT.h }], 0);
  // the test room's door has been locked from outside
  m.prop('polar_door_locked', -26.6, 0, -5.09, Math.PI);

  // energy centre
  const EX = 34, BX = 27.5, BZ = 7;
  outX(AX, EX, LZ, R, false, [at(31.2), win(23, 26)]);
  outX(AX, EX, -LZ, R, true, [at(28.4), win(17, 19.6)]);
  outZ(-LZ, LZ, EX, R, false, [at(-3, 1.5), win(-0.6, 3.6), win(8.6, 10.6)]);
  const hall = { fixed: true, tint: '#cfd3d2' } as Partial<MapBox>;
  wall('x', AX, BX, BZ, 0, HALL, 'panel', 'panel', [at(15.7, 1.3), at(24.6, 1.5)], P * 1.4, hall);
  wall('x', AX, BX, -BZ, 0, HALL, 'panel', 'panel', [at(25.6, 1.5)], P * 1.4, hall);
  inX(BX, EX, BZ, [at(30.6)]);
  inX(BX, EX, -BZ, [at(30.6)]);
  wall('z', -BZ, BZ, BX, 0, HALL, 'panel', 'panel', [at(-3.4, 1.6), win(-1.4, 3.6)], P * 1.4, hall);
  wall('z', -BZ, BZ, AX, LID, HALL, 'cladding', 'panel', [up(3, 1.4)], W, { ...shell });
  inZ(BZ, LZ, 21, [at(8.7)]);
  inZ(-LZ, -BZ, 23.4, [at(-10)]);

  // living module
  const NZ = 26;
  outX(-AX, AX, NZ, R, false, [at(2, 1.8), at(10.2), win(-3.8, -1.4), win(-11.6, -8.4)], 0);
  outZ(AZ + 0.8, NZ, -AX, R, true, [at(23.4), win(15, 18)], 0);
  outZ(AZ + 0.8, NZ, AX, R, false, [win(14.4, 17.4), win(20.8, 23.6)], 0);
  outZ(AZ, AZ + 0.8, -AX, R, true, []);
  outZ(AZ, AZ + 0.8, AX, R, false, []);
  const MX = 6, MZ = 20.5;
  inZ(AZ, NZ, -MX, [at(15.2, 1.4), at(23.4)], 0, 0, LID, true);
  inZ(AZ, NZ, MX, [at(14, 1.4), at(23.4), win(16, 18.6)], 0, 0, LID, true);
  inX(-AX, AX, MZ, [at(-10), at(-2.6, 1.8), at(9.2), win(0.6, 4)], 0, 0, LID, true);

  // vehicle bay: a high hall, a workshop with the foreman's office over it
  const SZ = -29.5, WX = -7;
  const GATE = { a: 1.4, b: 7.6, y1: 4.4 };
  outX(-AX, AX, SZ, HALL, true, [at(-10.6), GATE, win(9.4, 12.4)], 2);
  outZ(SZ, -AZ - 0.8, -AX, HALL, true, [at(-24.4), win(-20.6, -17.8), { a: -25.4, b: -21.4, y0: R + 1, y1: R + 2.4 }], 2);
  outZ(SZ, -AZ - 0.8, AX, HALL, false, [at(-19.4, 1.5), win(-27, -23.6)], 2);
  outZ(-AZ - 0.8, -AZ, -AX, HALL, true, []);
  outZ(-AZ - 0.8, -AZ, AX, HALL, false, []);
  wall('x', -AX, AX, -AZ, LID, HALL, 'panel', 'cladding', [up(-10.4, 1.4)], W, { ...shell });
  inZ(SZ, -AZ, WX, [at(-15.2, 1.5), at(-25.4, 1.5), win(-22.8, -20)], 2);
  inZ(SZ, -AZ, WX, [up(-15.4, 1.4), { a: -24.6, b: -18, y0: R + 0.95, y1: R + 2.4 }], 2, LID, HALL - W);

  // ------------------------------------------------------------------ floors, ceilings, roofs
  const stairs = DUG.filter((r) => r.stair);
  const SHAFT: Hole = { x0: 29, x1: 30, z0: 7.6, z1: 8.6 }; // from the generator hall down to the first station
  const floor = (r: Rect, vis: VisualMat, mat: SurfaceMaterial, tint?: string) => m.slab(r.x0, r.x1, r.z0, r.z1, -W, 0, vis, mat, [...stairs, SHAFT].filter((h) => h.x0 < r.x1 && h.x1 > r.x0 && h.z0 < r.z1 && h.z1 > r.z0), 0, { fixed: true, ...(tint ? { tint } : {}) });
  floor({ x0: -11, x1: 11, z0: -9, z1: 9 }, 'floor_steel', 'metal');
  for (const r of [{ x0: -AX, x1: AX, z0: 9, z1: AZ }, { x0: -AX, x1: AX, z0: -AZ, z1: -9 }, { x0: -AX, x1: -11, z0: -9, z1: 9 }, { x0: 11, x1: AX, z0: -9, z1: 9 }]) floor(r, 'vinyl_b', 'tile', '#8fa3ad');
  floor({ x0: LX, x1: -AX, z0: -LZ, z1: LZ }, 'vinyl_a', 'tile', '#b9c0b6');
  floor({ x0: AX, x1: EX, z0: -LZ, z1: LZ }, 'concrete', 'concrete');
  floor({ x0: -AX, x1: AX, z0: AZ, z1: NZ }, 'floor_wood', 'wood');
  floor({ x0: -AX, x1: AX, z0: SZ, z1: -AZ }, 'slab_c', 'concrete');

  const lid = (r: Rect, y0: number, y1: number, holes: Hole[] = []) => m.slab(r.x0, r.x1, r.z0, r.z1, y0, y1, 'roofing', 'metal', holes, 0, { faces: { '-y': lined((r.x0 + r.x1) / 2, r.x0 < -14 && r.x1 > 14 && r.z0 === -AZ ? 0 : (r.z0 + r.z1) / 2) }, tint: WHITE });
  lid({ x0: -AX, x1: AX, z0: -AZ, z1: AZ }, LID, R, [{ x0: -11, x1: 11, z0: -9, z1: 9 }]);
  lid({ x0: LX - 0.2, x1: -AX, z0: -LZ - 0.2, z1: LZ + 0.2 }, LID, R);
  lid({ x0: AX, x1: EX + 0.2, z0: BZ, z1: LZ + 0.2 }, LID, R);
  lid({ x0: AX, x1: EX + 0.2, z0: -LZ - 0.2, z1: -BZ }, LID, R);
  lid({ x0: BX, x1: EX + 0.2, z0: -BZ, z1: BZ }, LID, R);
  lid({ x0: -AX - 0.2, x1: AX + 0.2, z0: AZ, z1: NZ + 0.2 }, LID, R);
  lid({ x0: AX - 0.15, x1: BX + 0.15, z0: -BZ - 0.15, z1: BZ + 0.15 }, HALL - 0.02, HALL + 0.28);
  lid({ x0: -AX - 0.2, x1: AX + 0.2, z0: SZ - 0.2, z1: -AZ + 0.15 }, HALL - 0.02, HALL + 0.28);
  lid({ x0: -11.2, x1: 11.2, z0: -9.2, z1: 9.2 }, S - 0.02, S + 0.3);
  m.slab(-AX, WX, SZ, -AZ, LID, R, 'floor_steel', 'metal', [], 0, { fixed: true, faces: { '-y': 'panel' }, tint: WHITE }); // the office's floor

  // ------------------------------------------------------------------ the ice below: walls along the edge of everything dug
  {
    const cut = (v: number[]) => [...new Set(v)].sort((a, b) => a - b);
    const xs = cut(DUG.flatMap((r) => [r.x0, r.x1])), zs = cut(DUG.flatMap((r) => [r.z0, r.z1]));
    const room = (x: number, z: number) => DUG.find((r) => x > r.x0 && x < r.x1 && z > r.z0 && z < r.z1);
    const mid = (v: number[], i: number) => (v[i]! + v[i + 1]!) / 2;
    const TH = 0.35, look = { fixed: true } as const;
    const side = (axis: 'x' | 'z', c: number, sign: number, a: number, b: number, top: number) => {
      const [p, q] = sign > 0 ? [c, c + TH] : [c - TH, c];
      if (axis === 'x') m.box(a - TH, T - 0.3, p, b + TH, top, q, 'ice', 'glass', 0, look);
      else m.box(p, T - 0.3, a, q, top, b, 'ice', 'glass', 0, look);
    };
    // runs of cells whose neighbour is solid become one wall
    for (const [axis, us, vs] of [['x', xs, zs], ['z', zs, xs]] as const)
      for (let j = 0; j < vs.length - 1; j++)
        for (const sign of [-1, 1]) {
          let from: number | null = null, top = CAVE + 0.02;
          const flush = (to: number) => (from !== null && side(axis, sign > 0 ? vs[j + 1]! : vs[j]!, sign, from, to, top), (from = null));
          for (let i = 0; i < us.length - 1; i++) {
            const pt = (k: number): [number, number] => (axis === 'x' ? [mid(us, i), k] : [k, mid(us, i)]);
            const here = room(...pt(mid(vs, j))), next = vs[j + 1 * sign] !== undefined && j + sign >= 0 && j + sign < vs.length - 1 ? room(...pt(mid(vs, j + sign))) : undefined;
            const high = here?.stair ? -W + 0.01 : CAVE + 0.02;
            if (here && !next) {
              if (from !== null && high !== top) flush(us[i]!);
              if (from === null) (from = us[i]!), (top = high);
            } else flush(us[i]!);
          }
          flush(us[us.length - 1]!);
        }
    for (const r of DUG) {
      m.box(r.x0 - (r.stair ? 0 : 0.01), T - 0.4, r.z0, r.x1, T, r.z1, 'crust', 'snow', 0, { fixed: true, profile: 'walkable' });
      if (!r.stair) m.slab(r.x0, r.x1, r.z0, r.z1, CAVE, -W, 'ice', 'glass', [SHAFT].filter((h) => h.x0 < r.x1 && h.x1 > r.x0 && h.z0 < r.z1 && h.z1 > r.z0), 0, { fixed: true });
    }
    // the end of a passage under its stairs' head: ice from the ceiling up to the floor
  }
  m.stairs(-20.5, -6.2, T, 0, '-z', 2, 5.2, 'steel_dark', 'metal');
  m.stairs(17.5, 6.4, T, 0, '+z', 2, 5.2, 'steel_dark', 'metal');
  m.stairs(12.7, 13.2, T, 0, '+z', 2, 5.2, 'steel_dark', 'metal');
  m.stairs(-12.7, -13.2, T, 0, '-z', 2, 5.2, 'steel_dark', 'metal');
  /** Rails round a hole in the floor, open at the stairs' head. */
  const around = (h: Hole, open: 'x0' | 'x1' | 'z0' | 'z1') => {
    const e = 0.07;
    if (open !== 'x0') m.rail(h.x0 - e, h.z0, h.x0 - e, h.z1, 0);
    if (open !== 'x1') m.rail(h.x1 + e, h.z0, h.x1 + e, h.z1, 0);
    if (open !== 'z0') m.rail(h.x0, h.z0 - e, h.x1, h.z0 - e, 0);
    if (open !== 'z1') m.rail(h.x0, h.z1 + e, h.x1, h.z1 + e, 0);
  };
  around(stairs[0]!, 'z0');
  around(stairs[1]!, 'z1');
  around(stairs[2]!, 'z1');
  around(stairs[3]!, 'z0');
  m.ladder(29.5, 8.6, T, 0, '+z');

  // ------------------------------------------------------------------ the store: racks, a gallery, a bridge over its middle
  const GI = 1.7, gx = 10.85, gz = 8.85;
  const deck = (x0: number, x1: number, z0: number, z1: number) => m.slab(x0, x1, z0, z1, R - 0.12, R, 'grate', 'grate', [], 0, { fixed: true });
  deck(-gx, gx, gz - GI, gz);
  deck(-gx, gx, -gz, -gz + GI);
  deck(-gx, -gx + GI, -gz + GI, gz - GI);
  deck(gx - GI, gx, -gz + GI, gz - GI);
  deck(-1, 1, -gz + GI, gz - GI);
  const ix = gx - GI, iz = gz - GI;
  // (the flights come up inside the ring, at its west and its east side)
  m.stairs(-4.95, 6.2, 0, R, '-x', 1.5, 4.2, 'grate', 'grate');
  m.stairs(4.95, -6.2, 0, R, '+x', 1.5, 4.2, 'grate', 'grate');
  for (const s of [-1, 1]) {
    m.rail(1, s * iz, ix, s * iz, R);
    m.rail(-ix, s * iz, -1, s * iz, R);
    m.rail(s, -iz, s, iz, R);
    m.rail(s * ix, -s * 5.4, s * ix, s * iz, R);
  }
  m.rail(-ix, 7.02, -ix, iz, R);
  m.rail(ix, -iz, ix, -7.02, R);
  for (const x of [-ix, ix]) for (const z of [-iz, 0, iz]) m.box(x - 0.08, 0, z - 0.08, x + 0.08, R - 0.12, z + 0.08, 'steel_dark', 'metal', 0, { role: 'cover', fixed: true });
  for (const z of [-iz, -2.6, 2.6, iz]) for (const x of [-0.95, 0.95]) m.box(x - 0.07, 0, z - 0.07, x + 0.07, R - 0.12, z + 0.07, 'steel_dark', 'metal', 0, { role: 'cover', fixed: true });
  /** Shelves full of boxes and tubes; bullets lose half their force in them. */
  const rack = (x: number, z0: number, z1: number) => {
    m.box(x - 0.55, 0, z0, x + 0.55, 2.7, z1, 'invisible', 'metal', BoxFlag.PENETRABLE | BoxFlag.NO_WALK, { role: 'cover', fixed: true });
    const n = Math.round((z1 - z0) / 1.2), L = (z1 - z0) / n;
    for (let i = 0; i < n; i++) m.prop(`polar_rack${(i + Math.round(Math.abs(x))) % 3}`, x, 0, z0 + L * (i + 0.5), i % 2 ? Math.PI : 0, false, 1);
  };
  rack(-7.4, -7.2, 3.6);
  rack(7.4, -3.6, 7.2);
  rack(-4.2, -6.2, -2.4);
  rack(4.2, 2.4, 6.2);
  for (const [x, z] of [[-2.2, -2.6], [2.2, 2.6]] as const) m.box(x - 0.45, 0, z - 0.9, x + 0.45, 1.05, z + 0.9, 'steel_fine', 'metal', 0, { role: 'cover' });

  // ------------------------------------------------------------------ boiler house: a gantry on the store's side
  deck(AX + 0.15, 17, -BZ + 0.1, BZ - 0.1);
  deck(17, 18.6, -BZ + 0.1, -4.9);
  m.stairs(22.8, -5.95, 0, R, '-x', 1.6, 4.2, 'grate', 'grate');
  m.rail(17, -4.9, 17, BZ - 0.1, R);
  m.rail(17, -4.9, 18.6, -4.9, R);
  m.box(20, 0, -1.7, 24.8, 3.6, 1.7, 'invisible', 'metal', 0, { fixed: true, role: 'cover' });
  m.prop('polar_boiler', 22.4, 0, 0);

  // ------------------------------------------------------------------ vehicle bay: stairs to the office, the roller gate half up
  m.stairs(-6.15, -22.6, 0, R, '+z', 1.5, 4.2, 'grate', 'grate');
  deck(WX + 0.1, -5.4, -18.4, -14.4);
  m.rail(-5.4, -18.4, -5.4, -14.4, R);
  m.rail(WX + 0.1, -14.4, -5.4, -14.4, R);
  m.box(GATE.a, 2.6, SZ - 0.05, GATE.b, GATE.y1, SZ + 0.05, 'corrugated', 'metal', 0, { fixed: true });

  // ------------------------------------------------------------------ over the roofs
  /** Snow blown up against the edge, ankle high, and a thin rail where one would fall far. */
  m.stairs(15.15, 25.6, 0, R, '-z', 1.5, 4.4, 'grate', 'grate');
  m.stairs(-27.6, -14, 0, R, '+x', 1.5, 4.4, 'grate', 'grate');
  // (each ends on a landing beside the roof)
  deck(AX + 0.2, 15.92, 19.4, 21.2);
  deck(-23.2, -21.4, -14.77, -LZ - 0.2);
  m.rail(15.88, 19.4, 15.88, 21.2, R);
  m.rail(AX + 0.2, 19.42, 15.88, 19.42, R);
  m.rail(-23.2, -14.74, -21.42, -14.74, R);
  m.rail(-21.42, -14.74, -21.42, -LZ - 0.2, R);
  for (const [x, z] of [[15.8, 19.5], [15.8, 21.1], [-23.1, -14.66], [-21.5, -14.66]] as const) m.box(x - 0.06, land(x, z) - 0.3, z - 0.06, x + 0.06, R - 0.12, z + 0.06, 'steel_dark', 'metal', 0, { role: 'cover', fixed: true });
  m.ladder(EX + 0.21, 9.6, land(EX + 0.6, 9.6), R, '-x');
  m.ladder(LX - 0.21, 10.9, land(LX - 0.6, 10.9), R, '+x');
  m.ladder(-6.5, NZ + 0.21, land(-6.5, NZ + 0.6), R, '-z');
  // machines up there, waist high and more: cover
  const unit = (x: number, z: number, kind: 0 | 1, turn = 0) => {
    const [hx, hz, h] = kind ? [0.8, 0.8, 1.0] : [1.3, 0.75, 1.35], [a, b] = turn ? [hz, hx] : [hx, hz];
    m.box(x - a, R, z - b, x + a, R + h, z + b, 'invisible', 'metal', 0, { role: 'cover', fixed: true });
    m.prop(kind ? 'polar_vent' : 'polar_unit', x, R, z, turn ? Math.PI / 2 : 0);
  };
  for (const [x, z, k, t] of [[-20, 8.6, 0, 0], [-17.6, -3, 1, 0], [-23.6, -9.4, 0, 1], [-19, -10.6, 1, 0], [-32, 9.4, 1, 0], [-9, 21, 0, 0], [3.4, 17, 0, 1], [9.6, 22.6, 1, 0], [-3, 24, 1, 0], [18.6, 10, 0, 0], [26.6, 9.4, 1, 0], [30.6, 2, 0, 1], [30.8, -5.4, 1, 0], [25.6, -10, 0, 0], [18, -9.6, 1, 0]] as const) unit(x, z, k, t);
  // the radome: one walks in on one side and out on the other
  const DX = -28.4, DZ = -0.4, DR = 3.1;
  for (let i = 0; i < 12; i++) {
    if (i === 0 || i === 1 || i === 6 || i === 7) continue;
    const a = ((i + 0.5) / 12) * Math.PI * 2 - Math.PI / 6, x = DX + Math.cos(a) * DR, z = DZ + Math.sin(a) * DR;
    m.box(x - 0.62, R, z - 0.62, x + 0.62, R + 2.6, z + 0.62, 'invisible', 'wood', BoxFlag.PENETRABLE | BoxFlag.NO_WALK, { fixed: true, role: 'wall' });
  }
  m.box(DX - 2.6, R + 2.6, DZ - 2.6, DX + 2.6, R + 4.6, DZ + 2.6, 'invisible', 'wood', BoxFlag.PENETRABLE | BoxFlag.NO_WALK, { fixed: true });
  m.prop('polar_radome', DX, R, DZ);
  m.box(DX - 0.5, R, DZ - 0.5, DX + 0.5, R + 1.1, DZ + 0.5, 'invisible', 'metal', 0, { fixed: true, role: 'cover' });

  // ------------------------------------------------------------------ outside
  const solid = (x: number, z: number, hx: number, hz: number, h: number, mat: SurfaceMaterial = 'metal', flags = 0) => m.box(x - hx, land(x, z) - 0.6, z - hz, x + hx, land(x, z) + h, z + hz, 'invisible', mat, flags, { role: 'cover', fixed: true });
  // fuel tanks and their pipe, north-east
  for (const [x, z] of [[21.4, 24.2], [27.4, 24.2]] as const) (solid(x, z, 2.3, 1.15, 2.5), m.prop('polar_tank', x, land(x, z) - 0.05, z));
  // containers, south-east and west
  m.container(27.2, 0, -26.4, 6.06, 'red', land(27.2, -26.4) - 0.08, { brand: 1 });
  m.container(33.6, 0, -22.4, 6.06, 'white', land(33.6, -22.4) - 0.08, { open: true, brand: 2 });
  m.container(-41.4, 0, 0.6, 6.06, 'blue', land(-41.4, 0.6) - 0.08, { brand: 3 });
  m.container(-27.4, 0, 26.8, 6.06, 'orange', land(-27.4, 26.8) - 0.08, { open: true, brand: 0 });
  // the drill camp, south-west: a tent one walks through, the rig, a sledge of cores
  const TX = -32.6, TZ = -27;
  for (const s of [-1, 1]) m.box(TX - 2.7, land(TX, TZ) - 0.4, TZ + s * 1.55 - 0.12, TX + 2.7, land(TX, TZ) + 1.7, TZ + s * 1.55 + 0.12, 'invisible', 'carpet', BoxFlag.PENETRABLE | BoxFlag.NO_WALK, { fixed: true, role: 'wall' });
  m.box(TX - 2.7, land(TX, TZ) + 2.15, TZ - 1.3, TX + 2.7, land(TX, TZ) + 2.6, TZ + 1.3, 'invisible', 'carpet', BoxFlag.PENETRABLE | BoxFlag.NO_WALK, { fixed: true });
  m.prop('polar_tent', TX, land(TX, TZ), TZ);
  solid(-37.4, -24, 0.9, 0.9, 2.4);
  m.prop('polar_rig', -37.4, land(-37.4, -24), -24);
  solid(-31, -18.6, 1.6, 0.6, 0.95, 'wood');
  m.prop('polar_sledge', -31, land(-31, -18.6), -18.6);
  // the mast and its hut, north-west
  solid(-39.6, 22.4, 1.5, 1.2, 2.5);
  m.prop('polar_hut', -39.6, land(-39.6, 22.4), 22.4);
  solid(-36.6, 26, 0.35, 0.35, 9);
  m.prop('polar_mast', -36.6, land(-36.6, 26), 26);
  // sledges and drums elsewhere
  for (const [x, z, t] of [[38.4, 20.4, 1], [41.4, -1, 0], [16.6, 30.4, 0], [-17, -33.6, 0]] as const) (solid(x, z, t ? 0.6 : 1.6, t ? 1.6 : 0.6, 0.95, 'wood'), m.prop('polar_sledge', x, land(x, z), z, t ? Math.PI / 2 : 0));
  for (const [x, z] of [[34.95, 6.4], [34.95, -10.6], [-34.95, 5.4], [15.6, -24.6], [-16, -20.6], [-16.2, 19.4], [6.4, 26.95], [-20.6, 15]] as const) (solid(x, z, 0.62, 0.62, 0.92), m.prop('polar_drums', x, land(x, z), z));
  // ropes from door to door: in a white-out one follows them
  const posts: [number, number][][] = [[[2, 27.6], [8, 28.8], [15, 29], [22, 28.6], [29, 25.6], [34.6, 18.6], [36.4, 12]], [[-29.6, 14.4], [-31, 19], [-33, 23], [-36, 20], [-37, 12], [-36.4, 1.6]], [[36.4, -4.4], [37, -12], [33, -17], [28.6, -15.4]], [[-31.6, -14.8], [-36.8, -14], [-37, -6], [-36.4, -1.4]], [[-10.6, -31], [-18, -30.4], [-24.4, -29], [-29, -28.4]]];
  for (const line of posts) line.forEach(([x, z], i) => {
    const y = land(x, z);
    m.box(x - 0.04, y - 0.3, z - 0.04, x + 0.04, y + 1.5, z + 0.04, 'invisible', 'wood', BoxFlag.SHOOT_THROUGH | BoxFlag.NO_WALK, { role: 'deco', noCollide: true });
    const next = line[i + 1];
    m.prop('polar_post', x, y, z);
    if (next) m.prop('polar_rope', x, y + 1.3, z, Math.atan2(next[0] - x, next[1] - z), false, Math.hypot(next[0] - x, next[1] - z) / 6);
  });
  // where the hollow ends
  m.box(-46.6, -3, -38, -46.2, 20, 36.8, 'invisible', 'concrete', FENCE, { role: 'wall' });
  m.box(46.2, -3, -38, 46.6, 20, 36.8, 'invisible', 'concrete', FENCE, { role: 'wall' });
  m.box(-46.6, -3, 36.4, 46.6, 20, 36.8, 'invisible', 'concrete', FENCE, { role: 'wall' });
  m.box(-46.6, -3, -38.4, 46.6, 20, -38, 'invisible', 'concrete', FENCE, { role: 'wall' });

  // ------------------------------------------------------------------ lamps
  const COOL = '#e8f1ff', MILD = '#fff0d8', SODIUM = '#ffb45e';
  const tube = (x: number, y: number, z: number, k = 0.75, range = 8, along: 'x' | 'z' = 'x', color = COOL, battery = false) => m.light({ kind: 'point', pos: { x, y: y - 0.08, z }, color, intensity: k, range, fixture: 'tube', along, ...(battery ? { battery } : {}) });
  for (const x of [-12.6, -4.6, 4.6, 12.6]) for (const z of [-10.6, 10.6]) tube(x, LID, z, 0.6, 7, 'x', COOL, x * z > 0);
  for (const z of [-5, 0, 5]) for (const x of [-12.6, 12.6]) tube(x, LID, z, 0.55, 7, 'z', COOL, z === 0);
  for (const [x, z] of [[-29.8, 0], [-23, 0], [-17.4, 0], [-29.6, 9], [-21.6, 9], [-17, 9], [-29.6, -9], [-23, -9], [-17, -9]] as const) tube(x, LID, z, 0.8, 8, 'x', COOL, x === -23);
  for (const [x, z] of [[-3, 14.6], [3, 14.6], [0, 18.4], [-10, 16.4], [9.4, 16.4], [-10, 23.2], [0, 23.2], [10, 23.2]] as const) tube(x, LID, z, 0.7, 8, 'x', MILD, x === 0);
  for (const [x, z] of [[17.4, 10], [24.4, 10], [30.4, 10], [18.6, -10], [28.6, -10], [30.8, 3.6], [30.8, -3.6]] as const) tube(x, LID, z, 0.75, 8, 'x', MILD, x === 30.8);
  const lamp = (x: number, y: number, z: number, color: string, intensity: number, range: number, fixture: 'hanging' | 'bulkhead' | 'none' = 'hanging', battery = false) => m.light({ kind: 'point', pos: { x, y, z }, color, intensity, range, fixture, ...(battery ? { battery } : {}) });
  for (const [x, z] of [[18.6, -3.4], [18.6, 3.4], [24, -4.4], [24, 4.4]] as const) lamp(x, HALL - 1.1, z, SODIUM, 0.95, 10, 'hanging', x === 24 && z > 0);
  for (const [x, z] of [[-2, -17], [6, -17], [-2, -25], [6, -25], [12, -21]] as const) lamp(x, HALL - 1, z, MILD, 1.0, 11, 'hanging', x === 6 && z === -17);
  for (const [x, z] of [[-10.6, -15.4], [-10.6, -20.6], [-10.6, -26.4]] as const) (tube(x, LID, z, 0.75, 8, 'x', MILD), tube(x, HALL - W, z, 0.65, 8, 'x', MILD));
  for (const [x, z] of [[-6.2, 0], [6.2, 0], [0, 5], [0, -5]] as const) lamp(x, S - 1, z, '#cfe4ff', 1.1, 12, 'hanging', z === 5);
  for (const [x, z] of [[-16, 0], [-9, 0], [9, 0], [-20.5, -4], [17.5, 4], [12.7, 9], [-12.7, -9.6]] as const) lamp(x, CAVE - 0.14, z, '#ffd9a0', 0.6, 7, 'bulkhead', x === -9 || x === 9);
  for (const [x, z] of [[-3, -2], [3, 2]] as const) lamp(x, CAVE - 0.16, z, '#d8ecff', 0.7, 8, 'bulkhead');
  lamp(27, CAVE - 0.3, 5.4, '#ffbe6e', 0.5, 7, 'none');
  m.prop('polar_oil_lamp', 27, CAVE - 0.3, 5.4);
  // over the doors outside, and on posts along the ways
  const wallLamp = (x: number, y: number, z: number) => lamp(x, y, z, SODIUM, 0.9, 10, 'bulkhead');
  for (const [x, z] of [[2, NZ + 0.25], [10.2, NZ + 0.25], [-29.6, LZ + 0.25], [31.2, LZ + 0.25], [-31.6, -LZ - 0.25], [-16.8, -LZ - 0.25], [28.4, -LZ - 0.25], [-10.6, SZ - 0.25]] as const) wallLamp(x, 2.65, z);
  for (const [x, z] of [[LX - 0.25, 0], [EX + 0.25, -3], [-AX - 0.25, 23.4], [-AX - 0.25, -24.4], [AX + 0.25, -19.4]] as const) wallLamp(x, 2.65, z);
  wallLamp(4.5, 4.9, SZ - 0.25);
  // stakes beside the doors, so that one finds them when nothing else is to be seen
  for (const [x, z] of [[-12.2, -31], [-9, -31], [0.6, -30.9], [8.4, -30.9], [-35.4, 1.7], [-35.4, -1.7], [35.4, -1.2], [35.4, -4.8], [0.3, 27.4], [3.7, 27.4]] as const) m.box(x - 0.045, land(x, z) - 0.3, z - 0.045, x + 0.045, land(x, z) + 2.5, z + 0.045, 'planking', 'wood', BoxFlag.PENETRABLE);
  for (const [x, z] of [[-37.6, 15], [37.6, 16], [37.6, -15.4], [-37.8, -16.6], [22, -31], [-22, -30.6]] as const) {
    const y = land(x, z);
    m.box(x - 0.07, y - 0.4, z - 0.07, x + 0.07, y + 4.2, z + 0.07, 'steel_dark', 'metal', 0, { role: 'cover', fixed: true });
    m.prop('polar_lamp', x, y + 4.1, z);
    lamp(x, y + 3.95, z, SODIUM, 1.1, 13, 'none');
  }

  // ------------------------------------------------------------------ rooms
  const z3 = (name: string, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, r: 'outdoor' | 'room' | 'hall' | 'corridor', inside: boolean, loop?: 0 | 1 | 2 | 'store') => m.zone(name, x0, y0, z0, x1, y1, z1, r, inside, loop);
  z3('Deep Store', -11, 0, -9, 11, S, 9, 'hall', true, 'store');
  z3('Ring', -AX, 0, 9, AX, LID, AZ, 'corridor', true, 1);
  z3('Ring', -AX, 0, -AZ, AX, LID, -9, 'corridor', true, 1);
  z3('Ring', -AX, 0, -9, -11, LID, 9, 'corridor', true, 1);
  z3('Ring', 11, 0, -9, AX, LID, 9, 'corridor', true, 1);
  z3('Gear Room', LX, 0, -5, -26, LID, 5, 'room', true, 0);
  z3('Main Lab', -26, 0, -5, -AX, LID, 5, 'room', true, 0);
  z3('Microscopy', -25, 0, 5, -AX, LID, LZ, 'room', true, 0);
  z3('Cold Prep', LX, 0, 5, -25, LID, LZ, 'room', true, 0);
  z3('Sample Prep', -25, 0, -LZ, -AX, LID, -5, 'room', true, 0);
  z3('Test Room', LX, 0, -LZ, -25, LID, -5, 'room', true, 0);
  z3('Mess', -MX, 0, AZ, MX, LID, MZ, 'room', true, 0);
  z3('Bunks', -AX, 0, AZ, -MX, LID, MZ, 'room', true, 0);
  z3('Kitchen', MX, 0, AZ, AX, LID, MZ, 'room', true, 0);
  z3('Common Room', -AX, 0, MZ, -MX, LID, NZ, 'room', true, 0);
  z3('Coat Hall', -MX, 0, MZ, MX, LID, NZ, 'room', true, 0);
  z3('Radio Room', MX, 0, MZ, AX, LID, NZ, 'room', true, 0);
  z3('Boiler House', AX, 0, -BZ, BX, HALL, BZ, 'hall', true);
  z3('Control Room', BX, 0, -BZ, EX, LID, BZ, 'room', true);
  z3('Pump Room', AX, 0, BZ, 21, LID, LZ, 'room', true);
  z3('Generator Hall', 21, 0, BZ, EX, LID, LZ, 'room', true);
  z3('Switch Room', AX, 0, -LZ, 23.4, LID, -BZ, 'room', true);
  z3('Fuel Store', 23.4, 0, -LZ, EX, LID, -BZ, 'room', true);
  z3('Workshop', -AX, 0, SZ, WX, LID, -AZ, 'room', true, 2);
  z3('Bay Office', -AX, R, SZ, WX, HALL, -AZ, 'room', true, 2);
  z3('Vehicle Bay', WX, 0, SZ, AX, HALL, -AZ, 'hall', true, 2);
  z3('Core Archive', -6, T - 0.2, -5, 6, CAVE, 5, 'room', true, 2);
  z3('First Station', 18.5, T - 0.2, 2.2, 31, CAVE, 8.6, 'room', true, 2);
  z3('Ice Tunnel', -22, T - 0.2, -18.4, 19, -W, 18.4, 'corridor', true, 2);
  z3('Radome', DX - DR, R, DZ - DR, DX + DR, R + 5, DZ + DR, 'room', true);
  z3('Roof', LX, R, -LZ, EX, 14, NZ, 'outdoor', false);
  z3('Drill Camp', -46, -2, -38, -14.4, 12, -13, 'outdoor', false);
  z3('Weather Station', -46, -2, 13, -14.4, 12, 36, 'outdoor', false);
  z3('Tank Farm', 14.4, -2, 13, 46, 12, 36, 'outdoor', false);
  z3('Loading Yard', 14.4, -2, -38, 46, 12, -13, 'outdoor', false);
  z3('Snow Field', -46, -2, -38, 46, 12, 36, 'outdoor', false);
  for (const z of m.zones) if (z.name === 'Radome') z.air = -14;
  for (const z of m.zones) if (['Boiler House', 'Control Room', 'Pump Room', 'Generator Hall', 'Switch Room', 'Fuel Store'].includes(z.name)) z.air = z.name === 'Boiler House' ? 24 : 17;
  // which floors ice over: the lanes people walk, not the carpets
  const floors = m.zones.filter((z) => typeof z.loop === 'number' && z.min.y >= 0 && ['Ring', 'Main Lab', 'Gear Room', 'Mess', 'Coat Hall', 'Vehicle Bay', 'Workshop'].includes(z.name)).map((z) => ({ min: { x: z.min.x, y: z.min.y - 0.1, z: z.min.z }, max: { x: z.max.x, y: z.min.y + 0.12, z: z.max.z }, loop: z.loop as Loop }));

  // ------------------------------------------------------------------ who starts where, and what is fought for
  for (const [x, z] of [[-13, -33.4], [-9.6, -34.8], [-5.6, -33.4], [-2, -34.6], [3, -33.6], [6.4, -34.8], [-11.6, -36.6], [-7.4, -36.8], [-3.8, -36.8], [0.4, -36.8], [4.6, -36.8], [-15.4, -34.6]] as const) m.spawn(x, Math.max(0, x > -14 && x < 14 && z > SZ ? 0 : land(x, z)), z, 0, 0);
  for (const [x, z] of [[4.4, 35.2], [0.4, 33.4], [6, 33], [9.8, 34.9], [13, 33], [17, 33], [15.4, 35.2], [20.4, 33.8], [-3.4, 33.6], [2, 35.2], [12.2, 35.2], [19, 35.3]] as const) m.spawn(x, x > -14 && x < 14 && z < NZ ? 0 : land(x, z), z, Math.PI, 1);
  for (const [x, y, z] of [[-31, 0, 3], [-20, 0, -11.8], [-26.4, 0, 9.4], [31, 0, -11], [32, 0, 11.4], [16.4, 0, -11.4], [-40, land(-40, 14), 14], [40.6, land(40.6, 12), 12], [-41, land(-41, -14), -14], [41, land(41, -16), -16], [-9, 0, -26], [3, 0, 20], [-11, 0, 17.6], [-20.5, T, -1], [17.5, T, 3], [-31, R, -9], [32, R, -10]] as const) m.spawn(x, y, z, Math.atan2(-x, -z), -1);
  m.capture.push(
    { id: 'A', name: 'Main Lab', pos: { x: -20, y: 0, z: 0 }, radius: 4.5 },
    { id: 'B', name: 'Deep Store', pos: { x: 0, y: 0, z: 0 }, radius: 4.5 },
    { id: 'C', name: 'Boiler House', pos: { x: 19.2, y: 0, z: 2.6 }, radius: 4.5 },
  );
  const spot = (x: number, y: number, z: number) => ({ x, y, z });
  m.hotspots.push(spot(0, 0, 0), spot(-9.6, 0, 0), spot(9.6, 0, 0), spot(0, R, 8), spot(0, R, -8), spot(-12.6, 0, 4), spot(12.6, 0, -4), spot(2, 0, 10.6), spot(-2, 0, -10.6), spot(-20, 0, 1), spot(-30, 0, 1), spot(-20, 0, 9), spot(-29, 0, 9), spot(-17, 0, -8), spot(-29, 0, -9), spot(19, 0, 4), spot(31, 0, 0), spot(28, 0, 10), spot(19, 0, -10), spot(28, 0, -10), spot(0, 0, 16), spot(-10, 0, 16), spot(9, 0, 15), spot(0, 0, 23), spot(-10, 0, 23), spot(10, 0, 23), spot(3, 0, -17), spot(8, 0, -22), spot(-10.6, 0, -21), spot(-10.6, R, -21), spot(15.6, R, 5.6), spot(0, T, 0), spot(-15, T, 0), spot(15, T, 0), spot(-20, R, 2), spot(-28.4, R, 4), spot(12.6, R, 0), spot(-2, R, 14), spot(31, R, -9), ...([[-36.8, 0], [36.8, 0], [-26, 26], [26, 28], [28, -29], [-26, -29], [-40, 20], [38, -18]] as const).map(([x, z]) => spot(x, land(x, z), z)));

  type Pt = [number, number, number];
  const g = (x: number, z: number): Pt => [x, land(x, z), z];
  m.route('through', 'Through the Store', 'primary', 'bay, ring, store, ring, mess: shortest, and shut for 25 s in every 170', [[3.6, 0, -24], [2.5, 0, -14], [2.5, 0, -10.6], [-4, 0, -10.6], [-4, 0, -8], [-2.6, 0, -5.6], [0, 0, 0], [2.6, 0, 5.4], [4, 0, 8], [4, 0, 10.6], [-2.5, 0, 10.8], [-2.5, 0, 14], [-2.6, 0, 18], [-2.6, 0, 22], [2, 0, 24.4]]);
  m.route('ring', 'Ring Corridor', 'primary', 'round the store, always open', [[2.5, 0, -10.6], [12.6, 0, -10.6], [12.6, 0, 0], [12.6, 0, 10.6], [0, 0, 10.6], [-12.6, 0, 10.6], [-12.6, 0, 0], [-12.6, 0, -10.6], [2.5, 0, -10.6]]);
  m.route('west', 'Outside West', 'primary', 'snow and wind, long sights between the drifts', [g(-10, -31.6), g(-20, -31.4), g(-34, -20), g(-36.8, -14), g(-36.8, 0), g(-36.6, 15), g(-27, 23.6), g(-14, 28.4), g(-2, 28.4)]);
  m.route('east', 'Outside East', 'primary', 'containers, tank farm', [g(4.6, -32.6), g(22, -32), g(35, -19), g(36.8, -12), g(36.6, 0), g(36.6, 14), g(30, 21.4), g(24, 28.2), g(10, 28.4), g(2, 28.4)]);
  m.route('labs', 'Laboratories', 'secondary', 'three rooms deep, through glass', [[-12.6, 0, -9], [-16.4, 0, -9], [-17.6, 0, -6.4], [-17.6, 0, -3.6], [-18, 0, 1], [-19.4, 0, 6.4], [-18, 0, 9], [-12.6, 0, 9]]);
  m.route('gear', 'Gear Room', 'secondary', 'from the snow into the main lab', [g(-36.4, 0), [-33, 0, 0], [-29, 0, -2.2], [-24.6, 0, -2.2], [-18, 0, 2], [-12.6, 0, 2]]);
  m.route('energy', 'Energy Centre', 'secondary', 'generator, control room, fuel, switches', [[19.7, 0, 11.4], [19.7, 0, 8.7], [22.4, 0, 8.6], [27, 0, 9.4], [30.6, 0, 8.4], [30.9, 0, 6], [32.9, 0, 5.6], [32.6, 0, 3.4], [30, 0, -5], [30.6, 0, -8.6], [25, 0, -10], [20, 0, -10], [12.6, 0, -10]]);
  m.route('boiler', 'Boiler House', 'secondary', 'round the boiler', [[12.6, 0, -2], [17.6, 0, -2.6], [18.4, 0, 3], [24.6, 0, 4.4], [26.2, 0, 0], [26.2, 0, -3.4], [30, 0, -3.4], [33, 0, -3], g(36.4, -3)]);
  m.route('pumps', 'Pump Room', 'tertiary', 'round the head of the stairs, one at a time', [[12.6, 0, 10], [15.4, 0, 10], [15.6, 0, 12.3], [17.5, 0, 12.3]]);
  m.route('tunnel', 'Ice Tunnel', 'secondary', 'under everything, from the laboratories to the pumps', [[-20.5, 0, -12.2], [-20.5, T, -5.4], [-20.5, T, 0], [-8, T, 0], [0, T, 2.4], [8, T, 0], [17.5, T, 0], [17.5, T, 5.4], [17.5, 0, 12.3]]);
  m.route('roof', 'Roofs', 'secondary', 'over the ring, from the bay office to the living module', [[-10.4, R, -14], [-10.4, R, -10.6], [-12.6, R, -4], [-12.6, R, 10.6], [-6, R, 14], [0, R, 14.6], [12.4, R, 18.4], [13.4, R, 20.4], [15.15, R, 20.6], g(15.15, 27)]);
  m.route('gallery', 'Gallery', 'tertiary', 'roof door, gallery, bridge, roof door', [[-12.6, R, 5.6], [-10, R, 5.6], [-10, R, 8], [0, R, 8], [0, R, -8], [10, R, -8], [10, R, -5.6], [12.6, R, -5.6]]);
  m.route('office', 'Bay Office', 'secondary', 'up through the workshop side to the roofs', [[2, 0, -24.6], [-6.15, 0, -23.6], [-6.15, R, -17], [-6.15, R, -15.4], [-10.4, R, -15.4], [-10.4, R, -10.8]]);
  m.route('living', 'Living Module', 'secondary', 'kitchen, radio room, coat hall, common room, bunks', [[9, 0, 10.6], [9, 0, 14], [9.2, 0, 19.6], [9.2, 0, 23.4], [0, 0, 23.4], [-10, 0, 23.4], [-10, 0, 18], [-10, 0, 10.8]]);
  m.route('duct', 'Duct', 'tertiary', 'from the locked test room to the sample prep, on one\'s knees', [g(-31.6, -14.6), [-31.6, 0, -11.8], [-26.2, 0, -11.8], [-23.6, 0, -11.8]]);

  // ------------------------------------------------------------------ what moves
  const part = (f: (p: MapBuilder) => void): PartDef => {
    const p = new MapBuilder();
    f(p);
    return { boxes: p.boxes, props: p.props };
  };
  const gate = (id: string, name: string, axis: 'x' | 'z', x: number, y: number, z: number, w: number, by: number): GateDef => {
    const h = y ? 2.3 : GH + 0.03, inn = axis === 'x' ? { x: x + Math.sign(by) * -(w / 2 + 0.35), y: y + 1.2, z: z - Math.sign(z) * 0.32 } : { x: x - Math.sign(x) * 0.32, y: y + 1.2, z: z + Math.sign(by) * -(w / 2 + 0.35) };
    m.prop('polar_lever', inn.x, inn.y, inn.z, axis === 'x' ? (z > 0 ? Math.PI : 0) : x > 0 ? -Math.PI / 2 : Math.PI / 2);
    return {
      kind: 'gate', id, name, axis, w, by, at: { x, y, z }, controls: [{ at: inn, secs: 1.5, reach: 1.15 }],
      part: part((p) => {
        const hw = w / 2 + 0.08;
        if (axis === 'x') p.box(x - hw, y, z - 0.1, x + hw, y + h, z + 0.1, 'invisible', 'metal', BoxFlag.NO_WALK, { fixed: true });
        else p.box(x - 0.1, y, z - hw, x + 0.1, y + h, z + hw, 'invisible', 'metal', BoxFlag.NO_WALK, { fixed: true });
        p.prop(w > 2 ? 'polar_gate' : 'polar_gate_small', x, y, z, axis === 'x' ? 0 : Math.PI / 2);
      }),
    };
  };
  const ice = (name: string, axis: 'x' | 'z', x: number, z: number, w: number) => ({
    name, axis, w, at: { x, y: T, z },
    part: part((p) => {
      const a = w / 2, t = 0.6;
      if (axis === 'x') p.box(x - a, T, z - t, x + a, CAVE, z + t, 'ice', 'glass', BoxFlag.NO_WALK, { fixed: true });
      else p.box(x - t, T, z - a, x + t, CAVE, z + a, 'ice', 'glass', BoxFlag.NO_WALK, { fixed: true });
    }),
  });
  const slide = (id: string, name: string, x: number, z0: number, z1: number, cz: number): MachineDef => ({
    kind: 'shuttle', id, name, what: 'rack', speed: 0.8, stops: [{ name: 'to the south', at: { x, y: 0, z: z0 } }, { name: 'to the north', at: { x, y: 0, z: z1 } }],
    part: part((p) => {
      p.box(-0.55, 0, -1.2, 0.55, 2.7, 1.2, 'invisible', 'metal', BoxFlag.PENETRABLE | BoxFlag.NO_WALK, { role: 'cover', fixed: true });
      p.prop('polar_rack0', 0, 0, -0.6);
      p.prop('polar_rack1', 0, 0, 0.6, Math.PI);
    }),
    controls: [{ at: { x: x + (x < 0 ? 0.62 : -0.62), y: 1.1, z: cz }, secs: 1, reach: 1.3 }],
  });
  const machines: MachineDef[] = [
    { kind: 'thermal', id: 'heat', name: 'Valve board', loops: ['Laboratories and living module', 'Ring corridor', 'Vehicle bay and tunnel'], warm: 16, cold: -25, heats: 25, cools: 40, start: 2, rest: 60, floors, panes,
      plugs: [{ ...ice('Ice in the north arm', 'x', 12.7, 7, 2.02), loop: 2 }, { ...ice('Ice in the south arm', 'x', -12.7, -6.4, 2.02), loop: 2 }],
      controls: [29, 30.1, 31.2].map((x) => ({ at: { x, y: 1.18, z: 4.34 }, secs: 2, reach: 1.25, as: 'wheel' as const, yaw: 0 })) },
    { kind: 'freeze', id: 'freeze', name: 'Freeze cycle', controls: [], room: { min: { x: -10.85, y: -0.2, z: -8.85 }, max: { x: 10.85, y: S, z: 8.85 } }, first: 75, every: 170, warn: 20, shut: 25, vent: 10, hurt: 6, after: 5, sight: 3, air: -18, frozen: -50 },
    gate('gate_n', 'North door', 'x', DN, 0, 9, GW, 2.8), gate('gate_s', 'South door', 'x', DS, 0, -9, GW, -2.8),
    gate('gate_w', 'West door', 'z', -11, 0, DW, GW, -2.8), gate('gate_e', 'East door', 'z', 11, 0, DE, GW, 2.8),
    gate('gate_wu', 'Roof door west', 'z', -11, R, UW, 1.8, -2.1), gate('gate_eu', 'Roof door east', 'z', 11, R, UE, 1.8, 2.1),
    { kind: 'drill', id: 'drill', ...ice('Ice wall', 'z', 20.4, 4.4, 2.02), controls: [{ at: { x: 19.55, y: T + 1.1, z: 4.4 }, secs: 5, reach: 1.4 }] },
    slide('rack_w', 'Sample racks', -4.2, -1.2, 1.4, -2.3), slide('rack_e', 'Sample racks', 4.2, 1.2, -1.4, 2.3),
    { kind: 'power', id: 'power', name: 'Generator', again: 6, back: 75, controls: [{ at: { x: 24.32, y: 0.72, z: 12.24 }, secs: 3, reach: 1.7, as: 'knife', yaw: 0 }] },
  ];
  // the valve board stands off the north wall of the control room, with its back to it
  m.prop('polar_board', 30.1, 0, 4.7, 0);
  m.box(28.3, 0, 4.4, 31.9, 1.9, 5, 'invisible', 'metal', 0, { role: 'cover', fixed: true });
  m.prop('polar_drill', 19.4, T, 4.9);
  m.box(24, 0, 12.3, 28, 1.7, 12.85, 'invisible', 'metal', 0, { role: 'cover', fixed: true });
  m.prop('polar_generator', 26, 0, 12.55);

  if (!o.bare && COLD_STORAGE_LIBRARY) addLibrarySolids(m, COLD_STORAGE_LIBRARY);
  return {
    id: 'cold_storage',
    name: 'COLD STORAGE',
    subtitle: 'Station Halvard · above the polar circle',
    lore: 'Sixty years of ice cores and samples at fifty below, and one old boiler that can no longer heat everything at once. Whoever stands at the valve board decides who freezes.',
    machines,
    ground: coldField(),
    storeys: [T, 0, R],
    low: [{ min: { x: -25.4, y: 0, z: DUCT.z0 }, max: { x: -24.6, y: DUCT.h, z: DUCT.z1 } }],
    boxes: m.boxes, containers: m.containers, props: m.props, lights: m.lights, spawns: m.spawns, zones: m.zones, volumes: m.volumes, capture: m.capture,
    siege: { attackFrom: 0, sites: [
      { id: 'A', name: 'Microscopy', pos: { x: -20, y: 0, z: 9 }, radius: 3 },
      { id: 'B', name: 'Generator Hall', pos: { x: 26.4, y: 0, z: 9.6 }, radius: 3 },
    ] },
    hills: [
      { id: '1', name: 'Deep Store', pos: { x: 0, y: 0, z: 0 }, radius: 4.5 },
      { id: '2', name: 'Main Lab', pos: { x: -20, y: 0, z: 0 }, radius: 4.5 },
      { id: '3', name: 'Boiler House', pos: { x: 19.2, y: 0, z: 2.6 }, radius: 4.5 },
      { id: '4', name: 'Core Archive', pos: { x: 0, y: T, z: 0 }, radius: 4.5 },
      { id: '5', name: 'Control Room', pos: { x: 30.2, y: 0, z: -1.2 }, radius: 4 },
    ],
    flags: [
      { team: 0, name: 'Vehicle Bay', pos: { x: 4.4, y: 0, z: -26.8 } },
      { team: 1, name: 'Coat Hall', pos: { x: 0, y: 0, z: 23.6 } },
    ],
    hotspots: m.hotspots,
    env: 'land',
    around: 'snow',
    waterY: -40,
    navCell: 0.5,
    routes: m.routes,
    stairs: m.stairList,
    bounds: { min: { x: -47, y: -6, z: -39 }, max: { x: 47, y: 16, z: 37 } },
    killY: -12,
    ...(o.bare || !COLD_STORAGE_LIBRARY ? {} : { library: COLD_STORAGE_LIBRARY }),
    variants: {
      overcast_day: {
        id: 'overcast_day', name: 'Polar Day',
        sky: { top: '#6f9cc4', horizon: '#dfe9f0', sun: '#fff2dc' },
        fog: { color: '#d5e1ea', density: 0.002 },
        ambient: 1.05,
        moon: { dir: { x: 0.72, y: -0.42, z: 0.5 }, color: '#fff0d6', intensity: 2.6 },
        rain: 0, snow: 0.12, lightning: false, wind: 0.35, waves: 0, air: -28, exposure: 1.0,
      },
      clear_night: {
        id: 'clear_night', name: 'Aurora Night',
        sky: { top: '#03060c', horizon: '#0a1a1c', sun: '#a9c4dc' },
        fog: { color: '#0a1418', density: 0.004 },
        ambient: 0.4,
        moon: { dir: { x: -0.4, y: -0.8, z: 0.45 }, color: '#a9c4dc', intensity: 0.3 },
        rain: 0, lightning: false, wind: 0.2, waves: 0, air: -36, exposure: 1.4, dark: 0.75,
      },
      storm_night: {
        id: 'storm_night', name: 'White-out',
        sky: { top: '#8e9aa5', horizon: '#c4ccd2', sun: '#e6eaee' },
        fog: { color: '#c0c9d0', density: 0.09 },
        ambient: 0.8,
        moon: { dir: { x: 0.3, y: -0.9, z: 0.2 }, color: '#dfe6ec', intensity: 0.5 },
        rain: 0, snow: 1, lightning: false, wind: 1, waves: 0, air: -32, exposure: 1.1,
      },
    },
  };
}
