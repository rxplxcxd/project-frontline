import { BoxFlag, type SurfaceMaterial } from '../world.js';
import type { MachineDef, PartDef } from '../machines.js';
import { LAST_TRAIN_LIBRARY } from './data/arenaLibrary.js';
import { addLibrarySolids } from './library.js';
import { MapBuilder, type Face, type MapBox, type MapDef, type VisualMat } from './types.js';

/**
 * LAST TRAIN — Kronplatz, the deepest station of the Port Meridian metro (documentation/maps/LAST_TRAIN.md).
 *
 * Two platforms over each other, the track in the middle of both, along x. Upper: tiled hall, arcade north of it, signal room and
 * staff rooms south, ticket hall over its west end. Lower: vaulted hall, siding with an old coach north, substation south, depot east.
 * Two escalators, two stairwells and the train itself lead from one to the other. The lower one is the upper one turned round by half,
 * so that both sides have the same way to go.
 */
export const KRON = { low: -7.2, pit: 1.1, hall: 30, end: 44, upTop: 6.2, lowTop: -2.0, edge: 1.55, half: 19, wide: 1.45, mouth: 30.6, reach: 95, tunnel: 122 } as const;
/** The middles of the train's doors, six on each side (m from its middle). */
export const TRAIN_DOORS = [-15.4, -9.8, -2.8, 2.8, 9.8, 15.4] as const;
/** How wide a door is, and how high the coach is inside. */
export const DOOR_W = 1.6, COACH_H = 2.2, COACH = 12.6;

type Opening = { a: number; b: number; y0?: number; y1?: number; open?: boolean };

/** `bare` leaves the library's models out (for the tool that places them, tools/world/dress.ts). */
export function buildLastTrain(o: { bare?: boolean } = {}): MapDef {
  const m = new MapBuilder();
  const { low: L, pit: PIT, hall: HX, end: EX, upTop: UT, lowTop: LT, edge: E, mouth: MO, tunnel: TX } = KRON;
  const W = 0.3;
  const FENCE = BoxFlag.INVISIBLE | BoxFlag.NO_WALK | BoxFlag.SHOOT_THROUGH;
  m.railVis = 'steel_fine';
  const CREAM = '#e6e0cf', GREEN = '#3f6a58', WHITE = '#dedfd8';

  // ------------------------------------------------------------------ helpers
  const FIX: Partial<MapBox> = { fixed: true };
  const door = (x: number, w = 1.4, h = 2.3): Opening => ({ a: x - w / 2, b: x + w / 2, y1: h });
  const arch = (a: number, b: number, h: number): Opening => ({ a, b, y1: h });
  // (what has rock behind it stays; the thin walls between the shops and round the signal room do not)
  const wall = (axis: 'x' | 'z', a0: number, a1: number, c: number, y0: number, y1: number, open: Opening[] = [], low: VisualMat = 'glazed', high: VisualMat = 'glazed', t = W, extra: Partial<MapBox> = {}) => {
    const f: Partial<Record<Face, VisualMat>> = axis === 'x' ? { '-z': low, '+z': high } : { '-x': low, '+x': high };
    // openings are told from the floor they stand on
    const ops = open.map((q) => ({ a: q.a, b: q.b, y0: q.y0 === undefined ? undefined : q.y0 + y0, y1: (q.y1 ?? 2.3) + y0 }));
    const go = axis === 'x' ? m.wallX.bind(m) : m.wallZ.bind(m);
    go(a0, a1, c, t, y0, y1, low, ops as Opening[], 'concrete', 0, { faces: f, ...(t > 0.2 || t < 0.15 ? FIX : {}), ...extra });
    for (const [i, q] of open.entries()) if (q.y0 !== undefined && q.y0 > 0.5 && !q.open) {
      const p = ops[i]!, [x0, z0, x1, z1] = axis === 'x' ? [p.a, c - 0.02, p.b, c + 0.02] : [c - 0.02, p.a, c + 0.02, p.b];
      m.box(x0, p.y0!, z0, x1, p.y1!, z1, 'glass', 'glass', BoxFlag.SHOOT_THROUGH);
    }
  };
  const floor = (x0: number, x1: number, z0: number, z1: number, y: number, vis: VisualMat, t = 0.4, holes: { x0: number; x1: number; z0: number; z1: number }[] = [], under: VisualMat = 'concrete', mat: SurfaceMaterial = 'concrete') =>
    m.slab(x0, x1, z0, z1, y - t, y, vis, mat, holes, 0, { ...FIX, faces: { '-y': under } });
  const lid = (x0: number, x1: number, z0: number, z1: number, y: number, vis: VisualMat = 'ceiling', t = 0.3, holes: { x0: number; x1: number; z0: number; z1: number }[] = []) =>
    m.slab(x0, x1, z0, z1, y, y + t, vis, 'concrete', holes, 0, { ...FIX, profile: undefined, tint: WHITE });

  // The escalators' wells: north one from the upper arcade down to the east, south one down to the west.
  const RUN = 12.6, WELL = { a: 4, b: 4 + RUN, z0: 11.2, z1: 14.4 };
  const wellN = { x0: WELL.a, x1: WELL.b, z0: WELL.z0, z1: WELL.z1 }, wellS = { x0: -WELL.b, x1: -WELL.a, z0: -WELL.z1, z1: -WELL.z0 };
  // The stairwells for the staff, at both ends.
  const SW = { x0: -36, x1: -33.6, z0: 4.4, z1: 15.2 };
  const stairW = SW, stairE = { x0: -SW.x1, x1: -SW.x0, z0: -SW.z1, z1: -SW.z0 };

  // ------------------------------------------------------------------ both levels: the track, its edges, the tunnels
  for (const [y, top] of [[0, UT], [L, LT]] as const) {
    const bed = y - PIT;
    m.box(-TX, bed - 0.4, -2, TX, bed, 2, 'ballast', 'gravel', 0, { ...FIX, profile: 'walkable' });
    for (let x = -69; x <= 69; x += 6) m.prop('metro_track', x, bed, 0);
    for (const s of [-1, 1]) {
      // the platform's edge, with the nook under it into which nobody fits
      const [a, b] = s > 0 ? [E, E + 0.25] : [-E - 0.25, -E];
      m.box(-HX, bed, a, HX, y - 0.001, b, 'concrete', 'concrete', 0, { ...FIX, tint: '#d8c79a' });
      // the tunnels: a wall on each side, from the hall on
      for (const e of [-1, 1]) {
        const [x0, x1] = e > 0 ? [HX, TX] : [-TX, -HX];
        m.box(x0, bed, s > 0 ? 1.95 : -2.35, x1, y + 3.2, s > 0 ? 2.35 : -1.95, 'concrete', 'concrete', 0, { ...FIX, seed: 7 });
      }
    }
    for (const e of [-1, 1]) {
      const [x0, x1] = e > 0 ? [HX, TX] : [-TX, -HX];
      m.box(x0, y + 3.2, -2.35, x1, y + 3.5, 2.35, 'concrete', 'concrete', 0, { ...FIX, seed: 7 });
      m.box(e > 0 ? TX : -TX - 0.4, bed, -2.35, e > 0 ? TX + 0.4 : -TX, y + 3.2, 2.35, 'concrete', 'concrete', 0, FIX);
      // nobody walks into them
      m.box(e > 0 ? MO : -MO - 0.3, bed, -1.95, e > 0 ? MO + 0.3 : -MO, y + 3.2, 1.95, 'invisible', 'concrete', FENCE | BoxFlag.GATE, { role: 'wall' });
      // the wall over the mouth
      if (y || e > 0) m.box(e > 0 ? HX : -HX - W, y + 3.5, -2.35, e > 0 ? HX + W : -HX, top, 2.35, 'glazed', 'concrete', 0, { ...FIX, tint: CREAM });
    }
  }

  // ------------------------------------------------------------------ upper level
  // floors: the hall and its arcade, staff rooms; holes for the wells
  floor(-HX, HX, E + 0.25, 20, 0, 'terrazzo', 0.4, [wellN], 'ceiling');
  floor(-HX, HX, -20, -E - 0.25, 0, 'terrazzo', 0.4, [wellS], 'ceiling');
  floor(-EX, -HX, 2.35, 16, 0, 'floor_tile', 0.4, [stairW], 'ceiling');
  floor(HX, EX, -16, -2.35, 0, 'floor_tile', 0.4, [stairE], 'ceiling');
  // the hall's walls: wide arches to the arcade, and to the south passage
  const arches = (s: number, h: number) => (s > 0 ? [-24, -16, -8, 0, 8, 16, 24] : [-24, -16, -8.2, -1.2, 17.2, 24.4]).map((x) => arch(x - 2.6, x + 2.6, h));
  wall('x', -HX, HX, 9, 0, UT, arches(1, 3.4), 'glazed', 'glazed', 0.5, { tint: CREAM });
  // south: the signal room looks out over the platform
  wall('x', -HX, HX, -9, 0, UT, [...arches(-1, 3.4), { a: 3.6, b: 12.4, y0: 0.95, y1: 2.5 }], 'glazed', 'glazed', 0.5, { tint: CREAM });
  // its ends: towards the ticket hall windows high up, below the doors of the staff
  wall('z', 2.35, 9, -HX - W / 2, 0, 3.5, [door(3.7, 1.5)], 'plaster', 'glazed', W, { tint: CREAM });
  wall('z', -9, -2.35, -HX - W / 2, 0, 3.5, [], 'plaster', 'glazed', W, { tint: CREAM });
  wall('z', -9, -2.35, HX + W / 2, 0, UT, [door(-3.7, 1.5)], 'glazed', 'plaster', W, { tint: CREAM });
  wall('z', 2.35, 9, HX + W / 2, 0, UT, [], 'glazed', 'plaster', W, { tint: CREAM });
  // arcade: three shops in the north wall
  const SHOP = 15.6;
  wall('x', -HX, HX, SHOP, 0, 3.6, [arch(-27, -19.4, 2.7), arch(-16.4, -7.6, 2.7), arch(-3.4, 1.4, 2.7), arch(18.6, 27, 2.7)], 'glazed', 'plaster', 0.24, { tint: CREAM });
  wall('x', -HX, HX, 20 + W / 2, 0, 3.6, [], 'plaster', 'concrete', W, { tint: WHITE });
  for (const x of [-18, -5.4, 3.2, 17]) wall('z', SHOP + 0.12, 20, x, 0, 3.6, x === -5.4 ? [door(18.8)] : [], 'plaster', 'plaster', 0.2, { tint: WHITE });
  for (const s of [-1, 1]) wall('z', s > 0 ? 9.25 : -20, s > 0 ? 20 : -9.25, s * (HX + W / 2) * 1, 0, 3.6, [], 'glazed', 'glazed', W, { tint: CREAM });
  for (const s of [-1, 1]) wall('z', s > 0 ? 9.25 : -20, s > 0 ? 20 : -9.25, -s * (HX + W / 2), 0, 3.6, [], 'glazed', 'glazed', W, { tint: CREAM });
  // south: signal room, passage behind it, switch room, store
  wall('x', -HX, HX, -20 - W / 2, 0, 3.6, [], 'concrete', 'plaster', W, { tint: WHITE });
  wall('x', 2, 14, -15, 0, 3.6, [door(4), door(12)], 'plaster', 'plaster', 0.2, { tint: GREEN });
  for (const s of [-1, 1]) wall('z', -15, -9.25, 8 + s * 6, 0, 3.6, [door(-13)], 'plaster', 'plaster', 0.2, { tint: GREEN });
  wall('z', -20, -9.25, 20.7, 0, 3.6, [door(-11.8, 2.8), door(-17.8)], 'plaster', 'plaster', 0.2, { tint: WHITE });
  wall('z', -20, -14.4, -20.8, 0, 3.6, [door(-17.4, 1.6)], 'plaster', 'plaster', 0.2, { tint: WHITE });
  // ceilings
  lid(-HX - W, HX + W, -9.25, 9.25, UT, 'coffer');
  lid(-HX - W, HX + W, 9.25, 20 + W, 3.6);
  lid(-HX - W, HX + W, -20 - W, -9.25, 3.6);
  // pillars along both platforms
  for (const x of [-22, -16.5, -11, -5.5, 0, 5.5, 11, 16.5, 28]) for (const s of [-1, 1]) if (x || s > 0) m.box(x - 0.32, 0, s * 5.6 - 0.32, x + 0.32, UT, s * 5.6 + 0.32, 'glazed', 'concrete', 0, { ...FIX, role: 'cover', tint: GREEN });

  // the ticket hall, over the mouth of the tunnel
  const TH = 3.8, TT = 7.6;
  floor(-EX, -HX - W, -13, 13, TH, 'terrazzo', 0.3, [], 'concrete');
  wall('z', -13, 13, -EX - W / 2, TH, TT, [], 'plaster', 'glazed', W, { tint: CREAM });
  wall('z', -13, 13, -HX - W / 2, TH, TT, [arch(-8.7, -5.1, 2.35), arch(5.1, 8.7, 2.35), { a: -4.2, b: 4.2, y0: 1.0, y1: 2.3 }], 'glazed', 'glazed', W + 0.01, { tint: CREAM });
  for (const s of [-1, 1]) wall('x', -EX, -HX, s * (13 + W / 2), TH, TT, [], 'glazed', 'glazed', W, { tint: CREAM });
  lid(-EX - W, -HX + 0.01, -13 - W, 13 + W, TT, 'coffer');
  floor(-HX - W, -HX, -13, 13, TH, 'terrazzo', 0.3);
  for (const s of [-1, 1]) {
    m.stairs(-HX, s * 6.9, TH, 0, '+x', 3.4, 6.8, 'terrazzo', 'concrete');
    for (const e of [-1, 1]) m.rail(-HX + 0.1, s * 6.9 + e * 1.78, -HX + 6.8, s * 6.9 + e * 1.78, 0, 1.0);
  }
  // the gates one goes through with a ticket
  for (const z of [-10.3, -7.5, -4.7, 4.7, 7.5, 10.3]) m.box(-35.6, TH, z - 0.14, -34.2, TH + 1.0, z + 0.14, 'invisible', 'metal', 0, { role: 'cover', ...FIX });
  m.box(-35.6, TH, -3.4, -34.2, TH + 2.4, 3.4, 'glazed', 'concrete', 0, { role: 'cover', ...FIX, tint: GREEN });

  // the bridge over the track at the east end
  const BY = 3.0;
  floor(23.4, 25.8, -7.4, 7.4, BY, 'grate', 0.12, [], 'grate', 'grate');
  for (const s of [-1, 1]) {
    m.stairs(17.6, s * 7.6, 0, BY, '+x', 1.7, 5.8, 'grate', 'grate');
    floor(23.4, 25.8, s > 0 ? 7.4 : -8.45, s > 0 ? 8.45 : -7.4, BY, 'grate', 0.12, [], 'grate', 'grate');
  }
  m.rail(25.8, -8.45, 25.8, 8.45, BY);
  m.rail(23.4, -6.7, 23.4, 6.7, BY);

  // ------------------------------------------------------------------ the wells
  const well = (s: number) => {
    const q = s > 0 ? wellN : wellS;
    for (const e of [-1, 1]) {
      const z = e > 0 ? q.z1 : q.z0;
      // walls down to the lower floor, a parapet above
      m.box(q.x0, L, e > 0 ? z : z - 0.2, q.x1, 0, e > 0 ? z + 0.2 : z, 'glazed', 'concrete', 0, { ...FIX, tint: CREAM });
      m.box(q.x0, 0, e > 0 ? z : z - 0.2, q.x1 + (s > 0 ? 0.2 : 0), 1.0, e > 0 ? z + 0.2 : z, 'glazed', 'concrete', 0, { ...FIX, role: 'rail', tint: GREEN });
    }
    const x = s > 0 ? q.x1 : q.x0 - 0.2;
    m.box(x, 0, q.z0 - 0.2, x + 0.2, 1.0, q.z1 + 0.2, 'glazed', 'concrete', 0, { ...FIX, role: 'rail', tint: GREEN });
    // two escalators that stand still, a low wall between them
    const mid = (q.z0 + q.z1) / 2;
    for (const e of [-1, 1]) {
      m.stairs(s > 0 ? q.x0 : q.x1, mid + e * 0.86, 0, L, s > 0 ? '+x' : '-x', 1.4, RUN, 'floor_steel', 'metal');
      m.prop('metro_escalator', s > 0 ? q.x0 : q.x1, 0, mid + e * 0.86, s > 0 ? 0 : Math.PI);
    }
    // the handrails between them, in steps
    const N = 12;
    for (let i = 0; i < N; i++) {
      const a = (s > 0 ? q.x0 : q.x1) + (s * RUN * i) / N, b = a + (s * RUN) / N, top = (L * i) / N + 0.93;
      m.box(Math.min(a, b), top - 1.7, mid - 0.13, Math.max(a, b), top, mid + 0.13, 'invisible', 'metal', BoxFlag.NO_WALK, { ...FIX, role: 'rail' });
    }
  };
  well(1);
  well(-1);
  // the staff's stairs
  for (const s of [-1, 1]) {
    const q = s > 0 ? stairW : stairE;
    m.stairs((q.x0 + q.x1) / 2, s > 0 ? q.z0 : q.z1, 0, L, s > 0 ? '+z' : '-z', q.x1 - q.x0, SW.z1 - SW.z0, 'concrete', 'concrete');
    const inner = s > 0 ? q.x1 : q.x0, outer = s > 0 ? q.x0 : q.x1;
    m.rail(inner + s * 0.09, Math.min(q.z0, q.z1) + 0.1, inner + s * 0.09, Math.max(q.z0, q.z1), 0);
    m.rail(outer - s * 0.09, Math.min(q.z0, q.z1) + 0.1, outer - s * 0.09, Math.max(q.z0, q.z1), 0);
    m.rail(q.x0, s * (SW.z1 + 0.09), q.x1, s * (SW.z1 + 0.09), 0);
  }

  // ------------------------------------------------------------------ staff rooms at the ends: west above, east above; the lower ones under them
  for (const s of [-1, 1]) {
    // above: west (north side) and east (south side)
    const X0 = s > 0 ? -EX : HX + W, X1 = s > 0 ? -HX - W : EX, z0 = s > 0 ? 2.35 : -16, z1 = s > 0 ? 16 : -2.35, out = s > 0 ? -EX - W / 2 : EX + W / 2;
    wall('z', z0, z1, out, 0, 3.4, [], 'plaster', 'plaster', W, { tint: WHITE });
    wall('x', X0, X1, s * (16 + W / 2), 0, 3.4, [], 'plaster', 'plaster', W, { tint: WHITE });
    wall('z', s > 0 ? 9 : -16, s > 0 ? 16 : -9, -s * (HX + W + 0.05), 0, 3.4, [], 'plaster', 'plaster', 0.1, { tint: WHITE });
    m.box(X0, 3.4, z0, X1, 3.5, z1, 'ceiling', 'concrete', 0, { ...FIX, tint: WHITE });
  }

  // ------------------------------------------------------------------ lower level
  floor(-EX, HX + W, E + 0.25, 17, L, 'concrete', 0.4);
  floor(HX + W, EX, 2.35, 17, L, 'concrete', 0.4);
  floor(-HX - W, EX, -17, -E - 0.25, L, 'concrete', 0.4);
  floor(-EX, -HX - W, -17, -2.35, L, 'concrete', 0.4);
  const lowArches = (from: number, to: number) => [-24, -16, -8, 0, 8, 16, 24].filter((x) => x > from && x < to).map((x) => arch(x - 2.2, x + 2.2, 3.0));
  wall('x', -HX, HX, 8, L, LT, [...lowArches(-14, 30), arch(-27.4, -25.4, 2.4), arch(-19, -17, 2.4)], 'brick', 'brick', 0.6);
  wall('x', -HX, HX, -8, L, LT, [...lowArches(-30, 14), arch(25.4, 27.4, 2.4), arch(17, 19, 2.4)], 'brick', 'brick', 0.6);
  for (const e of [-1, 1]) {
    wall('z', 2.35, 17, e * (HX + W / 2), L, LT, e > 0 ? [door(4.4, 2.8, 2.5), door(13, 2.8, 2.5)] : [door(15.9, 1.6)], 'glazed', 'glazed', W, { tint: CREAM });
    wall('z', -17, -2.35, e * (HX + W / 2), L, LT, e > 0 ? [door(-15.9, 1.6)] : [door(-4.4, 2.8, 2.5), door(-13, 2.8, 2.5)], 'glazed', 'glazed', W, { tint: CREAM });
  }
  for (const s of [-1, 1]) wall('x', -EX, EX, s * (17 + W / 2), L, LT, [], 'concrete', 'concrete');
  for (const e of [-1, 1]) for (const s of [-1, 1]) wall('z', s > 0 ? 2.35 : -17, s > 0 ? 17 : -2.35, e * (EX + W / 2), L, LT, [], 'concrete', 'concrete');
  // the vault over the hall, flat ceilings beside it
  lid(-EX - W, EX + W, 8.3, 17 + W, LT, 'ceiling', 0.3, [wellN, stairW]);
  lid(-EX - W, EX + W, -17 - W, -8.3, LT, 'ceiling', 0.3, [wellS, stairE]);
  lid(-HX, HX, -8.3, 8.3, LT);
  for (const e of [-1, 1]) for (const s of [-1, 1]) lid(e > 0 ? HX : -EX - W, e > 0 ? EX + W : -HX, s > 0 ? 2.35 : -8.3, s > 0 ? 8.3 : -2.35, LT, 'ceiling', 0.3, [stairW, stairE]);
  // round the head of the staff's stairs
  for (const s of [-1, 1]) {
    const q = s > 0 ? stairW : stairE;
    for (const [a, b] of [[q.x0 - 0.2, q.x0 + 0.006], [q.x1 - 0.006, q.x1 + 0.2]] as const) m.box(a, LT, q.z0, b, -0.4, q.z1, 'plaster', 'concrete', 0, { ...FIX, tint: WHITE });
    m.box(q.x0 - 0.2, LT, s > 0 ? q.z1 - 0.006 : q.z0 - 0.1, q.x1 + 0.2, -0.4, s > 0 ? q.z1 + 0.1 : q.z0 + 0.006, 'plaster', 'concrete', 0, { ...FIX, tint: WHITE });
  }
  // siding hall, north-west: the closed end of the old line; substation, south-east
  wall('z', 8.3, 17, 1.6, L, LT, [door(9.6, 1.6)], 'brick', 'brick', 0.3);
  wall('z', -17, -8.3, -1.6, L, LT, [door(-9.6, 1.6)], 'brick', 'brick', 0.3);
  // pillars
  for (const x of [-20, -12, -4, 4, 12, 20]) for (const s of [-1, 1]) m.box(x - 0.45, L, s * 5 - 0.45, x + 0.45, LT, s * 5 + 0.45, 'concrete', 'concrete', 0, { ...FIX, role: 'cover' });
  // the bridge at the west end
  const LB = L + 2.95;
  floor(-25.8, -23.4, -6.6, 6.6, LB, 'grate', 0.12, [], 'grate', 'grate');
  for (const s of [-1, 1]) m.stairs(-17.6, s * 6.75, L, LB, '-x', 1.6, 5.8, 'grate', 'grate');
  for (const s of [-1, 1]) floor(-25.8, -23.4, s > 0 ? 6.6 : -7.55, s > 0 ? 7.55 : -6.6, LB, 'grate', 0.12, [], 'grate', 'grate');
  m.rail(-25.8, -7.55, -25.8, 7.55, LB);
  m.rail(-23.4, -5.9, -23.4, 5.9, LB);

  // the old coach on the siding: one walks through it
  const coach = (x0: number, x1: number, z: number) => {
    const y = L + 0.45, hw = 1.35;
    m.box(x0, L, z - hw, x1, y, z + hw, 'steel_dark', 'metal', 0, { ...FIX, profile: 'walkable' });
    m.box(x0, y + 2.15, z - hw, x1, y + 2.4, z + hw, 'pine_board', 'wood', 0, FIX);
    for (const s of [-1, 1]) {
      const c = z + s * (hw - 0.05);
      m.wallX(x0, x1, c, 0.1, y, y + 2.15, 'wood_panel', [arch(x0 + 1, x0 + 2.2, y + 1.95), { a: x0 + 3, b: x1 - 3, y0: y + 0.95, y1: y + 1.8 }, arch(x1 - 2.2, x1 - 1, y + 1.95)] as Opening[], 'wood', BoxFlag.PENETRABLE, { ...FIX });
    }
    for (const x of [x0 + 0.05, x1 - 0.05]) m.wallZ(z - hw, z + hw, x, 0.1, y, y + 2.15, 'wood_panel', [arch(z - 0.5, z + 0.5, y + 1.95)] as Opening[], 'wood', BoxFlag.PENETRABLE, FIX);
    for (const s of [-1, 1]) m.box(x0 + 3.2, y, z + s * (hw - 0.55) - 0.3, x1 - 3.2, y + 0.45, z + s * (hw - 0.55) + 0.3, 'veneer', 'wood', 0, { ...FIX, role: 'cover' });
  };
  coach(-23, -7, 13.2);

  // ------------------------------------------------------------------ what no library has (blender/generators/metro.py)
  const solid = (x: number, y: number, z: number, hx: number, hz: number, h: number, y0 = 0, mat: SurfaceMaterial = 'metal') => m.box(x - hx, y + y0, z - hz, x + hx, y + h, z + hz, 'invisible', mat, 0, { ...FIX, role: 'cover' });
  solid(8, 0, -9.68, 1.62, 0.42, 0.92);
  for (const z of [-10.3, -7.5, -4.7, 4.7, 7.5, 10.3]) m.prop('metro_gate', -34.9, TH, z);
  m.prop('metro_desk', 8, 0, -9.75);
  for (const [x, z, t] of [[13.6, -9.75, 0], [22.2, -9.75, 0], [5.2, -15.7, 1], [10.4, -15.7, 1], [18.2, -15.7, 1], [23.4, -15.7, 1]] as const) (solid(x, L, z, 1.3, 0.85, 1.85), m.prop('metro_transformer', x, L, z, t ? Math.PI : 0));
  // the vault over the lower hall, a rib of brick at every pillar
  for (const x of [-24, -16, -8, 0, 8, 16, 24]) m.prop('metro_vault', x, LT, 0);
  for (const e of [-1, 1]) m.prop('metro_vault_end', e * 29, LT, 0);
  // told along the train: boards across the platform, names on the walls, maps, machines, clocks
  for (const [i, x] of [-18, 0, 18].entries()) for (const s of [-1, 1]) (m.prop(`metro_board_${i === 0 ? 'c' : s > 0 ? 'a' : 'd'}`, x, UT, s * 3.8, Math.PI / 2), m.prop(`metro_board_${i === 2 ? 'c' : s > 0 ? 'd' : 'b'}`, -x, LT, s * 3.6, Math.PI / 2));
  for (const x of [-9, 9]) m.prop('metro_clock', x, UT, 3.4), m.prop('metro_clock', x, UT, -3.4);
  for (const x of [-20, -4, 4, 12]) m.prop('metro_name', x, 4.3, 8.75, Math.PI);
  for (const x of [-20, -12, 8, 20.8]) m.prop('metro_name', x, 4.3, -8.75);
  for (const x of [-12, 4, 20]) m.prop('metro_name', x, L + 3.38, 7.7, Math.PI);
  for (const x of [-20, -4, 12]) m.prop('metro_name', x, L + 3.38, -7.7);
  for (const [x, y, z, t] of [[-4, 1.75, 8.75, 1], [13.5, 1.75, -8.75, 0], [-37.2, TH + 1.8, 12.98, 1], [-37.2, TH + 1.8, -12.98, 0]] as const) m.prop('metro_map', x, y, z, t ? Math.PI : 0);
  for (const s of [-1, 1]) for (const x of [-39.8, -41, -42.2]) (solid(x, TH, s * 12.68, 0.46, 0.3, 1.92), m.prop('metro_ticket', x, TH, s * 12.68, s > 0 ? Math.PI : 0));
  // the siding: its rails, its end, the old coach on them
  for (const x of [-26, -20, -14, -8, -2]) m.prop('metro_track', x, L - 0.1, 13.2);
  solid(-26.6, L, 13.2, 0.4, 1.05, 1.1);
  m.prop('metro_buffer', -26.6, L, 13.2, 0);
  m.prop('metro_old', -15, L, 13.2);

  // ------------------------------------------------------------------ lamps
  const WARM = '#ffe9c4', COOL = '#eaf3ff', SODIUM = '#ffb45e';
  const tube = (x: number, y: number, z: number, k = 0.75, range = 8, along: 'x' | 'z' = 'x', color = WARM) => m.light({ kind: 'point', pos: { x, y: y - 0.08, z }, color, intensity: k, range, fixture: 'tube', along });
  for (const x of [-27, -21, -15, -9, -3, 3, 9, 15, 21, 27]) for (const s of [-1, 1]) tube(x, 4.6, s * 3.4, 0.8, 9);
  for (const x of [-27, -21, -15, -9, -3, 3, 9, 15, 21, 27]) tube(x, 3.6, 12.4, 0.6, 7.5);
  for (const x of [-27, -21, -15, -9, -1, 17, 24]) tube(x, 3.6, -12.4, 0.55, 7.5, 'x', COOL);
  for (const x of [-26, -12, -1, 10, 23]) tube(x, 3.6, 18, 0.6, 7);
  for (const x of [5, 11]) tube(x, 3.6, -12, 0.6, 7, 'x', COOL);
  for (const x of [-24, -12, 0, 12, 24]) tube(x, 3.6, -17.6, 0.5, 7, 'x', COOL);
  for (const z of [-10, -4, 4, 10]) tube(-37.5, TT, z, 0.8, 9, 'z');
  for (const x of [-27, -20, -12, -4, 4, 12, 20, 27]) for (const s of [-1, 1]) m.light({ kind: 'point', pos: { x, y: LT - 0.5, z: s * 3.2 }, color: SODIUM, intensity: 1.05, range: 9, fixture: 'hanging' });
  for (const x of [-26, -16, -6, 8, 18, 27]) tube(x, LT, 12.4, 1.15, 9, 'x', x > 0 ? WARM : SODIUM);
  for (const x of [26, 16, 6, -8, -18, -27]) tube(x, LT, -12.4, 1.15, 9, 'x', x < 0 ? WARM : COOL);
  for (const e of [-1, 1]) for (const z of [-12, -5.5, 5.5, 12]) tube(e * 38, LT, z, 1.25, 9.5, 'z', COOL);
  for (const z of [5, 12]) (tube(-38.5, 3.4, z, 0.55, 7, 'z', COOL), tube(38.5, 3.4, -z, 0.55, 7, 'z', COOL));
  for (const y of [0, L]) for (const e of [-1, 1]) for (let x = 38; x < TX; x += 14) m.light({ kind: 'point', pos: { x: e * x, y: y + 2.5, z: -1.88 }, color: '#dfe9ff', intensity: 0.5, range: 7, fixture: 'bulkhead', work: true });
  const lampAt = (x: number, z: number, up: boolean) => {
    const l = m.lights.find((q) => q.pos.y > -0.6 === up && Math.abs(q.pos.x - x) < 0.3 && Math.abs(q.pos.z - z) < 0.3);
    if (!l) throw new Error(`last_train: no lamp at ${x}, ${z}`);
    l.work = true;
  };
  // after closing a lamp here and there is left on: over stairs, in the signal room, where somebody was still at work
  for (const w of [[-27, 3.4], [-3, 3.4], [21, 3.4], [-15, -3.4], [9, -3.4], [-21, 12.4], [3, 12.4], [27, 12.4], [-21, -12.4], [24, -12.4], [11, -12], [-12, 18], [23, 18], [-24, -17.6], [12, -17.6], [-37.5, -10], [-37.5, 4], [-38.5, 5], [38.5, -12]] as const) lampAt(w[0], w[1], true);
  for (const w of [[-20, 3.2], [4, 3.2], [27, 3.2], [-12, -3.2], [12, -3.2], [-26, 12.4], [8, 12.4], [16, -12.4], [-18, -12.4], [38, 5.5], [38, -12], [-38, 12], [-38, -5.5]] as const) lampAt(w[0], w[1], false);


  // ------------------------------------------------------------------ rooms
  const z3 = (name: string, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, r: 'room' | 'hall' | 'corridor') => m.zone(name, x0, y0, z0, x1, y1, z1, r, true);
  z3('North Platform', -HX, -PIT, 0, HX, UT, 9, 'hall');
  z3('South Edge', -HX, -PIT, -9, HX, UT, 0, 'hall');
  z3('Arcade', -HX, 0, 9, HX, 3.6, SHOP, 'corridor');
  z3('Kiosks', -HX, 0, SHOP, HX, 3.6, 20, 'room');
  z3('Signal Room', 2, 0, -15, 14, 3.6, -9, 'room');
  z3('Service Passage', -HX, 0, -20, HX, 3.6, -9, 'corridor');
  z3('Ticket Hall', -EX, TH, -13, -HX, TT, 13, 'hall');
  z3('West Staff Rooms', -EX, 0, 2.35, -HX, 3.4, 16, 'room');
  z3('East Staff Rooms', HX, 0, -16, EX, 3.4, -2.35, 'room');
  z3('Lower Platform', -HX, L - PIT, -8, HX, LT, 8, 'hall');
  z3('Siding', -HX, L, 8, 1.6, LT, 17, 'hall');
  z3('East Landing', 1.6, L, 8, HX, LT, 17, 'corridor');
  z3('Substation', -1.6, L, -17, HX, LT, -8, 'hall');
  z3('West Landing', -HX, L, -17, -1.6, LT, -8, 'corridor');
  z3('Depot', HX, L, 2.35, EX, LT, 17, 'room');
  z3('Pump Room', HX, L, -17, EX, LT, -2.35, 'room');
  z3('Old Depot', -EX, L, -17, -HX, LT, -2.35, 'room');
  z3('Cable Room', -EX, L, 2.35, -HX, LT, 17, 'room');
  z3('Tunnel', -TX, L - PIT, -2, TX, 3.4, 2, 'corridor');

  // ------------------------------------------------------------------ who starts where, and what is fought for
  const S = Math.PI / 2;
  for (const [x, z] of [[-42, -10], [-42, -6], [-42, -2], [-42, 2], [-42, 6], [-42, 10], [-39, -8], [-39, -3], [-39, 3], [-39, 8], [-37, -11], [-37, 11]] as const) m.spawn(x, TH, z, S, 0);
  for (const [x, z] of [[42, 4], [42, 7], [42, 10], [42, 13], [42, 15.6], [39, 5], [39, 8.6], [39, 12], [39, 15.4], [36, 6.6], [36, 10.4], [36, 14.4]] as const) m.spawn(x, L, z, -S, 1);
  for (const [x, y, z, yaw] of [[-20.6, 0, 18, -S], [23.4, 0, 18.4, -S], [12, 0, -18, -S], [-26, 0, -18, S], [40, 0, -8, -S], [-40, 0, 8, S], [-40, L, -8, S], [37.6, L, -5, -S], [14, L, -14, S], [-4, L, 10, -S]] as const) m.spawn(x, y, z, yaw, -1);
  m.capture.push(
    { id: 'A', name: 'Arcade', pos: { x: -12, y: 0, z: 12.4 }, radius: 4 },
    { id: 'B', name: 'Lower Platform', pos: { x: -4, y: L, z: -4.4 }, radius: 4 },
    { id: 'C', name: 'Substation', pos: { x: 14, y: L, z: -12.4 }, radius: 4 },
  );
  const spot = (x: number, y: number, z: number) => ({ x, y, z });
  m.hotspots.push(spot(0, 0, 4), spot(0, 0, -4), spot(-20, 0, 4), spot(22, 0, 4), spot(-20, 0, -4), spot(22, 0, -4), spot(-12, 0, 12.4), spot(20, 0, 12), spot(8, 0, -12), spot(-24, 0, -12), spot(17, 0, -12.4), spot(24.6, BY, 0), spot(-32, TH, 0),
    spot(0, L, 4), spot(0, L, -4), spot(-20, L, 4), spot(22, L, 4), spot(-20, L, -4), spot(22, L, -4), spot(-15, L + 0.45, 13.2), spot(20, L, 12.4), spot(12, L, -12.4), spot(-20, L, -12.4), spot(-24.6, LB, 0));

  type Pt = [number, number, number];
  m.route('north', 'North Platform', 'primary', 'from the ticket stairs along the tiled hall to the bridge', [[-36, TH, 8], [-31, TH, 6.9], [-22.6, 0, 6.9], [-20, 0, 3.6], [0, 0, 3.6], [16, 0, 3.6], [28.4, 0, 3.6]]);
  m.route('south', 'South Edge', 'primary', 'the other side of the track, past the signal room', [[-36, TH, -8], [-31, TH, -6.9], [-22.6, 0, -6.9], [-20, 0, -3.6], [0, 0, -3.6], [16, 0, -3.6], [28.4, 0, -3.6]]);
  m.route('arcade', 'Arcade', 'primary', 'past the kiosks to the head of the north escalator', [[-24, 0, 7], [-24, 0, 11.4], [-20, 0, 10.6], [-8, 0, 10.6], [-1, 0, 13], [2.4, 0, 12.8]]);
  // two abreast, each for one at a time: not a way for a whole team
  m.route('northwell', 'North Escalator', 'secondary', 'down to the depot', [[1, 0, 12.8], [18, L, 12.8], [21, L, 11.4], [26, L, 11], [31, L, 13], [36, L, 12.4]]);
  m.route('lower', 'Lower Platform', 'primary', 'under the vault from the depot to the west landing', [[36, L, 4.2], [28, L, 4.2], [20, L, 2.8], [0, L, 2.8], [-14, L, 2.8], [-28, L, 3.4]]);
  m.route('lowersouth', 'Lower South Edge', 'primary', 'past the substation', [[28, L, -3.4], [14, L, -2.8], [0, L, -2.8], [-20, L, -2.8], [-29, L, -4.2], [-36, L, -4.2]]);
  m.route('south2', 'Signal Passage', 'primary', 'behind the signal room to the head of the south escalator', [[24.4, 0, -7], [24.4, 0, -11.8], [17, 0, -12.4], [16.8, 0, -17.4], [0, 0, -17.4], [-1.4, 0, -12.8]]);
  m.route('southwell', 'South Escalator', 'secondary', 'down to the west landing', [[-1.4, 0, -12.8], [-18, L, -12.8], [-21, L, -11.4], [-26, L, -11], [-31, L, -13], [-36, L, -12.4]]);
  m.route('siding', 'Siding', 'secondary', 'through the old coach', [[4, L, 9.6], [0, L, 9.6], [-5.4, L, 11], [-6.4, L, 13.2], [-8, L + 0.45, 13.2], [-22, L + 0.45, 13.2], [-26, L, 12], [-29, L, 15.9], [-33, L, 16.2]]);
  m.route('substation', 'Substation', 'secondary', 'between the transformers', [[-4, L, -9.6], [0, L, -9.6], [8, L, -12.4], [22, L, -12.4], [29, L, -15.9], [33, L, -16.2]]);
  m.route('weststairs', 'West Staff Stairs', 'secondary', 'from the upper hall down to the siding', [[-28, 0, 3.7], [-32, 0, 3.7], [-34.8, 0, 3.6], [-34.8, L, 16.2], [-31, L, 15.9], [-28, L, 14]]);
  m.route('eaststairs', 'East Staff Stairs', 'secondary', 'from the substation up to the bridge', [[28, 0, -3.7], [32, 0, -3.7], [34.8, 0, -3.6], [34.8, L, -16.2], [31, L, -15.9], [28, L, -14]]);
  m.route('bridge', 'Bridge', 'secondary', 'over the track', [[17, 0, 7.6], [24.6, BY, 7.8], [24.6, BY, 0], [24.6, BY, -7.8], [17, 0, -7.6]]);
  m.route('lowbridge', 'Lower Bridge', 'secondary', 'over the lower track', [[-17, L, 6.75], [-24.6, LB, 6.9], [-24.6, LB, 0], [-24.6, LB, -6.9], [-17, L, -6.75]]);

  // ------------------------------------------------------------------ the train
  const part = (f: (p: MapBuilder) => void): PartDef => {
    const p = new MapBuilder();
    f(p);
    return { boxes: p.boxes, props: p.props };
  };
  const H = KRON.half, hw = KRON.wide - 0.05, dw = DOOR_W / 2;
  const body = part((p) => {
    const X: Partial<MapBox> = { fixed: true };
    p.box(-H, -PIT + 0.18, -hw, H, 0, hw, 'invisible', 'metal', 0, { ...X, profile: 'walkable' });
    p.box(-H, COACH_H, -hw, H, COACH_H + 0.3, hw, 'invisible', 'metal', BoxFlag.NO_WALK, X);
    for (const s of [-1, 1]) {
      const z0 = s > 0 ? hw - 0.1 : -hw, z1 = z0 + 0.1;
      const cuts = [-H, ...TRAIN_DOORS.flatMap((x) => [x - dw, x + dw]), H];
      for (let i = 0; i < cuts.length; i += 2) {
        const a = cuts[i]!, b = cuts[i + 1]!;
        // under and over the windows
        p.box(a, 0, z0, b, 0.95, z1, 'invisible', 'metal', BoxFlag.PENETRABLE, X);
        p.box(a, 1.85, z0, b, COACH_H, z1, 'invisible', 'metal', BoxFlag.PENETRABLE, X);
        if (b - a > 1.4) {
          for (const x of [a, b - 0.25]) p.box(x, 0.95, z0, x + 0.25, 1.85, z1, 'invisible', 'metal', BoxFlag.PENETRABLE, X);
          p.box(a + 0.25, 0.95, z0 + 0.04, b - 0.25, 1.85, z1 - 0.04, 'glass', 'glass', BoxFlag.SHOOT_THROUGH, X);
          // benches under them
          p.box(a + 0.15, 0, s > 0 ? hw - 0.6 : -hw + 0.1, b - 0.15, 0.46, s > 0 ? hw - 0.1 : -hw + 0.6, 'invisible', 'wood', 0, { ...X, role: 'cover' });
        } else p.box(a, 0.95, z0, b, 1.85, z1, 'invisible', 'metal', BoxFlag.PENETRABLE, X);
      }
      for (const x of TRAIN_DOORS) p.box(x - dw, 2.1, z0, x + dw, COACH_H, z1, 'invisible', 'metal', 0, X);
    }
    // the ends are the drivers' cabs: shut
    for (const e of [-1, 1]) {
      p.box(e > 0 ? H - 0.15 : -H, 0, -hw, e > 0 ? H : -H + 0.15, COACH_H, hw, 'invisible', 'metal', 0, X);
      p.box(e > 0 ? H - 1.7 : -H + 1.6, 0, -hw + 0.1, e > 0 ? H - 1.6 : -H + 1.7, COACH_H, hw - 0.1, 'invisible', 'metal', 0, X);
    }
    // between the coaches: a frame one walks through
    for (const x of [-6.3, 6.3]) for (const s of [-1, 1]) p.box(x - 0.3, 0, s > 0 ? 0.5 : -hw + 0.1, x + 0.3, COACH_H, s > 0 ? hw - 0.1 : -0.5, 'invisible', 'rubber', 0, X);
    // the ends are the same coach turned round
    p.prop('metro_mid', 0, 0, 0);
    p.prop('metro_end', COACH, 0, 0);
    p.prop('metro_end', -COACH, 0, 0, Math.PI);
    // poles by the doors
    for (const x of TRAIN_DOORS) p.box(x - 0.02, 0, -0.02, x + 0.02, COACH_H, 0.02, 'invisible', 'metal', BoxFlag.SHOOT_THROUGH, { ...X, noCollide: true });
  });
  const leaf = (dir: 1 | -1) => ({
    dir,
    part: part((p) => {
      for (const x of TRAIN_DOORS) for (const s of [-1, 1]) {
        const z0 = s > 0 ? hw - 0.07 : -hw + 0.03, a = Math.min(x, x + dir * dw), b = Math.max(x, x + dir * dw);
        p.box(a, 0, z0, b, 0.95, z0 + 0.04, 'invisible', 'metal', BoxFlag.PENETRABLE, FIX);
        p.prop('metro_leaf', x, 0, z0 + 0.02, dir > 0 ? 0 : Math.PI);
        p.box(a + 0.15, 0.95, z0 + 0.015, b - 0.15, 1.82, z0 + 0.025, 'glass', 'glass', BoxFlag.SHOOT_THROUGH, FIX);
      }
    }),
  });
  const machines: MachineDef[] = [
    {
      kind: 'metro', id: 'metro', name: 'Signal', controls: [{ at: { x: 8, y: 1.16, z: -10.05 }, secs: 2, reach: 1.5, as: 'desk', on: 'case', yaw: 0 }, { at: { x: 8.46, y: 1.14, z: -10.02 }, secs: 1, reach: 1.4, as: 'push', on: 'mast', yaw: 0 }], body, leaves: [leaf(1), leaf(-1)], doors: TRAIN_DOORS, slide: dw - 0.02, half: H, wide: KRON.wide, floor: PIT,
      stops: [{ name: 'North Platform', at: { x: 0, y: 0, z: 0 } }, { name: 'Lower Platform', at: { x: 0, y: L, z: 0 } }], reach: KRON.reach, open: 14, close: 3, ride: 24, start: 5, brake: 6, first: 14, hold: 20, rest: 60,
    },
  ];

  if (!o.bare && LAST_TRAIN_LIBRARY) addLibrarySolids(m, LAST_TRAIN_LIBRARY);
  return {
    id: 'last_train',
    name: 'LAST TRAIN',
    subtitle: 'Kronplatz · Port Meridian metro',
    lore: 'The deepest station of the network, two platforms over each other. It has been shut since midnight, and still the last train runs, on time, with nobody at the controls.',
    machines,
    storeys: [L, 0, BY],
    boxes: m.boxes, containers: m.containers, props: m.props, lights: m.lights, spawns: m.spawns, zones: m.zones, volumes: m.volumes, capture: m.capture,
    siege: { attackFrom: 0, sites: [
      { id: 'A', name: 'Signal Room', pos: { x: 8, y: 0, z: -13 }, radius: 3 },
      { id: 'B', name: 'Siding', pos: { x: -4, y: L, z: 14 }, radius: 3 },
    ] },
    hills: [
      { id: '1', name: 'Lower Platform', pos: { x: -10, y: L, z: 4.2 }, radius: 4.5 },
      { id: '2', name: 'Arcade', pos: { x: -4, y: 0, z: 12.4 }, radius: 4 },
      { id: '3', name: 'Substation', pos: { x: 1, y: L, z: -12.4 }, radius: 4 },
      { id: '4', name: 'South Edge', pos: { x: -10, y: 0, z: -5 }, radius: 4 },
    ],
    flags: [
      { team: 0, name: 'West Staff Rooms', pos: { x: -40, y: 0, z: 8 } },
      { team: 1, name: 'Pump Room', pos: { x: 37.6, y: L, z: -5 } },
    ],
    hotspots: m.hotspots,
    env: 'land',
    around: 'town',
    waterY: -40,
    navCell: 0.5,
    routes: m.routes,
    stairs: m.stairList,
    bounds: { min: { x: -EX - 1, y: L - 3, z: -21 }, max: { x: EX + 1, y: 10, z: 21 } },
    killY: L - 6,
    ...(o.bare || !LAST_TRAIN_LIBRARY ? {} : { library: LAST_TRAIN_LIBRARY }),
    variants: {
      clear_night: {
        id: 'clear_night', name: 'Last Service',
        sky: { top: '#05070c', horizon: '#0d1016', sun: '#c8d2e0' },
        fog: { color: '#1a1c1e', density: 0.006 },
        ambient: 0.7,
        moon: { dir: { x: -0.4, y: -0.8, z: 0.45 }, color: '#a9c4dc', intensity: 0.0 },
        rain: 0, lightning: false, wind: 0.1, waves: 0, air: 16, exposure: 1.1,
      },
      closed_night: {
        id: 'closed_night', name: 'After Closing',
        sky: { top: '#05070c', horizon: '#0d1016', sun: '#c8d2e0' },
        fog: { color: '#121416', density: 0.007 },
        ambient: 0.5,
        moon: { dir: { x: -0.4, y: -0.8, z: 0.45 }, color: '#a9c4dc', intensity: 0.0 },
        rain: 0, lightning: false, wind: 0.1, waves: 0, air: 14, exposure: 1.1, dark: 0.6, closed: true,
      },
    },
  };
}
