import { BoxFlag, type SurfaceMaterial } from '../world.js';
import type { MachineDef, PartDef } from '../machines.js';
import type { DriftDef } from '../desert.js';
import { PAPER_WINGS_LIBRARY } from './data/arenaLibrary.js';
import { desertField, desertGround, FIELD9 } from './desertGround.js';
import { addLibrarySolids } from './library.js';
import { partition, MapBuilder, type Face, type MapBox, type MapDef, type VisualMat } from './types.js';

/**
 * PAPER WINGS — Field 9, forty airliners in the desert that nobody fetched (documentation/maps/PAPER_WINGS.md).
 *
 * In the middle an engine on its stand that blows south along a lane; west a widebody's hull one walks through on two floors, east
 * the wing field: three cut hulls round an open place, a wall of wings, a wing as a bridge. North the hangar with the desk of the
 * stand, south the tower, a section of hull and the hut of whoever stayed. North and south mirror each other in what they offer.
 */
type Opening = { a: number; b: number; y0?: number; y1?: number; open?: boolean };

/** `bare` leaves the library's models out (for the tool that places them, tools/world/dress.ts). */
export function buildPaperWings(o: { bare?: boolean } = {}): MapDef {
  const m = new MapBuilder();
  const F = FIELD9, W = 0.3;
  const FIX: Partial<MapBox> = { fixed: true };
  m.railVis = 'steel_dark';
  const DARK = '#4b4f52', SKYBLUE = '#8fa6ad', RUST = '#8a6a52', LINEN = '#cfc3a6';
  const land = (x: number, z: number): number => desertGround(x, z).h;

  // ------------------------------------------------------------------ helpers
  const door = (x: number, w = 1.5, h = 2.4): Opening => ({ a: x - w / 2, b: x + w / 2, y1: h });
  const pane = (a: number, b: number, y0 = 1.0, y1 = 2.2): Opening => ({ a, b, y0, y1 });
  /** Along x at z = c, or the other way; `low`: what one sees from the side of -z or -x. Openings are told from the wall's foot. */
  const wall = (axis: 'x' | 'z', a0: number, a1: number, c: number, y0: number, y1: number, open: Opening[] = [], low: VisualMat = 'plaster', high: VisualMat = low, t = W, mat: SurfaceMaterial = 'concrete', flags = 0, extra: Partial<MapBox> = {}) => {
    const f: Partial<Record<Face, VisualMat>> = axis === 'x' ? { '-z': low, '+z': high } : { '-x': low, '+x': high };
    const ops = open.map((q) => ({ a: q.a, b: q.b, y0: q.y0 === undefined ? undefined : q.y0 + y0, y1: (q.y1 ?? 2.4) + y0 }));
    (axis === 'x' ? m.wallX.bind(m) : m.wallZ.bind(m))(a0, a1, c, t, y0, y1, low, ops as Opening[], mat, flags, { faces: f, ...FIX, ...partition(flags & BoxFlag.PENETRABLE ? 0.1 : t, low, mat), ...extra });
    for (const [i, q] of open.entries()) if (q.y0 !== undefined && q.y0 > 0.5 && !q.open) {
      const p = ops[i]!, [x0, z0, x1, z1] = axis === 'x' ? [p.a, c - 0.02, p.b, c + 0.02] : [c - 0.02, p.a, c + 0.02, p.b];
      m.box(x0, p.y0!, z0, x1, p.y1!, z1, 'glass', 'glass', BoxFlag.SHOOT_THROUGH);
    }
  };
  const floor = (x0: number, x1: number, z0: number, z1: number, y: number, vis: VisualMat, mat: SurfaceMaterial = 'concrete', t = 0.4, extra: Partial<MapBox> = {}, holes: { x0: number; x1: number; z0: number; z1: number }[] = []) =>
    m.slab(x0, x1, z0, z1, y - t, y, vis, mat, holes, 0, { ...FIX, ...extra });
  /** What only a model shows. Skin of an aircraft lets shots through. */
  const SKIN: number = BoxFlag.PENETRABLE;
  const solid = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, mat: SurfaceMaterial = 'metal', flags = 0) => m.box(Math.min(x0, x1), y0, Math.min(z0, z1), Math.max(x0, x1), y1, Math.max(z0, z1), 'invisible', mat, flags, { ...FIX, role: 'cover' });
  const both = (f: (s: 1 | -1) => void) => { f(1); f(-1); };
  const Q = Math.PI / 2;

  // ------------------------------------------------------------------ the end of the field: dunes nobody climbs
  const { edgeX: EX, edgeZ: EZ } = F;
  for (const s of [-1, 1]) {
    m.box(s > 0 ? EX : -EX - 1, -3, -EZ - 1, s > 0 ? EX + 1 : -EX, 16, EZ + 1, 'invisible', 'concrete', BoxFlag.INVISIBLE | BoxFlag.NO_WALK, FIX);
    m.box(-EX - 1, -3, s > 0 ? EZ : -EZ - 1, EX + 1, 16, s > 0 ? EZ + 1 : -EZ, 'invisible', 'concrete', BoxFlag.INVISIBLE | BoxFlag.NO_WALK, FIX);
  }

  // ------------------------------------------------------------------ west: the big hull, twelve sections of four metres
  const HX = F.hullX, HZ = F.hullZ, HOLD = F.hold, CAB = F.cabin, SKY = F.sky, SEC = 4;
  /** Sections from the north; `east`/`west`: a door there, down in the hold or up in the cabin. */
  const plan: { kind: string; east?: 'hold' | 'cabin'; west?: 'hold' | 'cabin' }[] = [
    { kind: 'open' }, { kind: 'plain' }, { kind: 'door', east: 'cabin' }, { kind: 'cargo', west: 'hold' }, { kind: 'plain' }, { kind: 'torn', east: 'hold' },
    { kind: 'torn', east: 'hold' }, { kind: 'plain' }, { kind: 'cargo', west: 'hold' }, { kind: 'door', east: 'cabin' }, { kind: 'plain' }, { kind: 'open' },
  ];
  // the stair between both floors, one towards either end
  const UPS = [{ z0: 2.5, z1: 8.5 }, { z0: -8.5, z1: -2.5 }];
  const upX = { x0: HX - 1.72, x1: HX - 0.62 };
  floor(HX - 1.9, HX + 1.9, -HZ, HZ, HOLD, 'steel_dark', 'metal', 0.3, { tint: '#6d7470' });
  floor(HX - 2.86, HX + 2.86, -HZ, HZ, CAB, 'floor_carpet', 'carpet', 0.16, { tint: '#54606b', faces: { '-y': 'steel_dark' } }, UPS.map((u) => ({ ...upX, ...u })));
  m.stairs((upX.x0 + upX.x1) / 2, 7.6, HOLD, CAB, '-z', 1.1, 5.0, 'grate', 'grate');
  m.stairs((upX.x0 + upX.x1) / 2, -7.6, HOLD, CAB, '+z', 1.1, 5.0, 'grate', 'grate');
  both((s) => {
    m.rail(upX.x1 + 0.08, s * 2.5, upX.x1 + 0.08, s * 8.5, CAB);
    m.rail(HX - 2.7, s * 8.55, upX.x1 + 0.08, s * 8.55, CAB);
  });
  for (const [k, p] of plan.entries()) {
    const z1 = HZ - k * SEC, z0 = z1 - SEC, c = (z0 + z1) / 2, turned = k >= 6;
    m.prop(`wide_${p.kind}`, HX, 0, c, p.west ? (p.kind === 'cargo' ? Math.PI : 0) : turned && p.kind === 'open' ? Math.PI : 0);
    for (const s of [-1, 1] as const) {
      const at = s > 0 ? p.east : p.west, gap = at === 'cabin' ? 1.3 : at === 'hold' ? 2.4 : 0, sheet = (r: number, y0: number, y1: number, cut: boolean) => {
        const a = HX + s * r, b = HX + s * (r + 0.07);
        if (!cut) return void solid(a, y0, z0, b, y1, z1, 'metal', SKIN);
        solid(a, y0, z0, b, y1, c - gap / 2, 'metal', SKIN);
        solid(a, y0, c + gap / 2, b, y1, z1, 'metal', SKIN);
      };
      // inside and outside of the round wall, below and above the cabin's floor
      sheet(1.9, 0, CAB - 0.16, at === 'hold');
      sheet(2.86, 0.5, CAB, at === 'hold');
      sheet(2.8, CAB, SKY, at === 'cabin');
      solid(HX + s * 2.2, SKY, z0, HX + s * 2.8, SKY + 0.5, z1);
    }
    solid(HX - 2.8, SKY, z0, HX + 2.8, SKY + 0.12, z1);
    solid(HX - 2.2, SKY + 0.5, z0, HX + 2.2, SKY + 0.95, z1);
  }
  // sills of the openings below
  for (const [s, z] of [[1, 2], [1, -2], [-1, 10], [-1, -10]] as const) floor(HX + Math.min(s * 1.9, s * 2.95), HX + Math.max(s * 1.9, s * 2.95), z - 1.2, z + 1.2, HOLD, 'steel_dark', 'metal', 0.3, { tint: '#6d7470' });
  // out of the hold a slope of sand, out of the cabin steps
  both((s) => {
    m.stairs(HX, s * (HZ + 1.6), land(HX, s * (HZ + 1.6)), HOLD, s > 0 ? '-z' : '+z', 3.4, 1.6, 'sand_steps', 'sand');
    for (const z of [2, -2] as const) if (Math.sign(z) === s) m.stairs(HX + 4.6, z, land(HX + 4.6, z), HOLD, '-x', 2.2, 1.75, 'sand_steps', 'sand');
    m.stairs(HX - 4.6, s * 10, land(HX - 4.6, s * 10), HOLD, '+x', 2.2, 1.75, 'sand_steps', 'sand');
    // the steps an airport pushes up to a door
    const z = s * 14, y = land(HX + 8.6, z);
    m.stairs(HX + 8.7, z, y, CAB, '-x', 1.5, 4.5, 'grate', 'grate');
    floor(HX + 2.86, HX + 4.2, z - 0.85, z + 0.85, CAB, 'grate', 'grate', 0.1);
    m.rail(HX + 3, z + 0.85, HX + 4.2, z + 0.85, CAB);
    m.rail(HX + 3, z - 0.85, HX + 4.2, z - 0.85, CAB);
    // its ends upstairs are torn open: one falls into the sand, but nobody comes up that way
    m.rail(HX - 2.7, s * (HZ - 0.12), HX + 2.7, s * (HZ - 0.12), CAB);
  });
  // rows of seats, and the walls between the classes
  for (const z of [21.4, 18.6, 5.6, 2.8, 0, -2.8, -5.6, -18.6, -21.4]) for (const s of [-1, 1]) {
    // (west of the aisle the stairs come up there)
    if (s < 0 && (Math.abs(z) === 5.6 || Math.abs(z) === 2.8)) continue;
    m.prop('wide_seats', HX + s * 1.75, CAB, z, z > 0 ? 0 : Math.PI);
    solid(HX + s * 0.95, CAB, z - 0.42, HX + s * 2.6, CAB + 1.12, z + 0.42, 'carpet', SKIN);
  }
  both((s) => {
    for (const q of [-1, 1]) m.box(Math.min(HX + q * 0.75, HX + q * 2.75), CAB, s * 9.4 - 0.05, Math.max(HX + q * 0.75, HX + q * 2.75), SKY, s * 9.4 + 0.05, 'plaster', 'wood', SKIN, { tint: LINEN });
    m.prop('wide_galley', HX + 1.9, CAB, s * 16.6, s > 0 ? Math.PI : 0);
    solid(HX + 1.1, CAB, s * 16.6 - 0.6, HX + 2.7, CAB + 2.05, s * 16.6 + 0.6);
  });
  // nose and tail lie apart, further out
  m.prop('wide_nose', HX - 1, 0, 34.6, 0);
  solid(HX - 3.6, 0, 32.2, HX + 1.6, 5.4, 36.4);

  // ------------------------------------------------------------------ the middle: the engine on its stand
  const LANE = F.lane, NZ = F.nozzle;
  m.prop('jet_stand', 0, 0, 17);
  solid(-1.5, 0, 14.6, 1.5, 0.5, 19.4);
  solid(-1.55, 0.5, 14.4, 1.55, 4.6, 19.6);
  // a grid keeps everybody from the inlet
  m.prop('jet_grid', 0, 0, 20.6);
  solid(-1.8, 0, 19.6, 1.8, 3.6, 21.0, 'metal', BoxFlag.SHOOT_THROUGH);
  // lamps that flash before it runs, and walls that hold what flies about
  both((s) => {
    m.prop('jet_beacon', s * 4.4, 0, 13.2);
    solid(s * 4.4 - 0.16, 0, 13.04, s * 4.4 + 0.16, 2.4, 13.36);
    m.prop('blast_wall', s * 4.9, 0, 9.4, Q);
    solid(s * 4.9 - 0.32, 0, 7.2, s * 4.9 + 0.32, 1.35, 11.6, 'concrete');
    m.prop('blast_wall', s * 4.9, 0, -14, Q);
    solid(s * 4.9 - 0.32, 0, -16.2, s * 4.9 + 0.32, 1.35, -11.8, 'concrete');
  });
  // walls against the noise, before both gates and before the tower: nobody looks from one end of the field to the other
  for (const [x, z, w] of [[-13.4, 19.4, 7.6], [13.4, 19.4, 7.6], [-9, -24.4, 7.6], [9, -24.4, 7.6], [-23.6, 20.2, 5.2], [-23.6, -20.2, 5.2]] as const) {
    m.prop(w > 6 ? 'noise_wall' : 'noise_wall_short', x, 0, z);
    solid(x - w / 2, 0, z - 0.14, x + w / 2, 3.2, z + 0.14, 'concrete');
  }
  // two loads of ballast in the lane itself, anchored: who hides behind them is not blown away
  for (const [x, z] of [[-1.5, 3.4], [1.5, -8.6]] as const) {
    m.prop('ballast_block', x, 0, z);
    solid(x - 0.75, 0, z - 0.5, x + 0.75, 1.4, z + 0.5, 'concrete');
  }

  // ------------------------------------------------------------------ small hulls
  const T = F.tube, R = F.tubeR;
  /** A cut hull of `n` sections of four metres along an axis; `doors`: which section has one, on which side (+1: +z or +x). */
  const tube = (axis: 'x' | 'z', cx: number, cz: number, n: number, doors: { k: number; side: 1 | -1 }[], bones: number[] = []) => {
    const len = n * SEC, a0 = (axis === 'x' ? cx : cz) - len / 2, c = axis === 'x' ? cz : cx;
    const put = (u0: number, y0: number, v0: number, u1: number, y1: number, v1: number, f = SKIN) => (axis === 'x' ? solid(u0, y0, c + v0, u1, y1, c + v1, 'metal', f) : solid(c + v0, y0, u0, c + v1, y1, u1, 'metal', f));
    const [x0, x1, z0, z1] = axis === 'x' ? [a0, a0 + len, c - 1.5, c + 1.5] : [c - 1.5, c + 1.5, a0, a0 + len];
    floor(x0, x1, z0, z1, T, 'steel_dark', 'metal', 0.14, { tint: '#7d8078' });
    for (let k = 0; k < n; k++) {
      const u0 = a0 + k * SEC, u1 = u0 + SEC, u = (u0 + u1) / 2, d = doors.filter((q) => q.k === k), bare = bones.includes(k);
      const yaw = (axis === 'x' ? Q : 0) + (d[0]?.side === -1 ? Math.PI : 0) + (axis === 'x' ? Math.PI : 0);
      m.prop(bare ? 'tube_bones' : d.length > 1 ? 'tube_doors' : d.length ? 'tube_door' : 'tube_plain', axis === 'x' ? u : c, 0, axis === 'x' ? c : u, yaw);
      for (const s of [-1, 1] as const) {
        const cut = d.some((q) => q.side === s), r0 = s * 1.72, r1 = s * 1.8;
        if (bare) {
          // only ribs are left: one sees and shoots through, but does not get through
          put(u0, T, r0, u1, T + 1.0, r1);
          put(u0, T + 1.0, r0, u1, 3.5, r1, BoxFlag.SHOOT_THROUGH | BoxFlag.PENETRABLE);
        } else if (!cut) put(u0, T - 0.3, r0, u1, 3.5, r1);
        else put(u0, T - 0.3, r0, u - 0.7, 3.5, r1), put(u + 0.7, T - 0.3, r0, u1, 3.5, r1);
        if (!cut) put(u0, 0, s * 1.3, u1, T, s * 1.75);
      }
      put(u0, 3.05, -1.8, u1, 3.25, 1.8, bare ? BoxFlag.SHOOT_THROUGH : 0);
      put(u0, 3.25, -1.2, u1, R + F.tubeY, 1.2, bare ? BoxFlag.SHOOT_THROUGH : 0);
    }
    // sand has run into its open ends; steps of crates at the doors
    for (const e of [-1, 1] as const) {
      const u = (axis === 'x' ? cx : cz) + e * (len / 2 + 1.7);
      if (axis === 'x') m.stairs(u, c, land(u, c), T, e > 0 ? '-x' : '+x', 2.8, 1.7, 'sand_steps', 'sand');
      else m.stairs(c, u, land(c, u), T, e > 0 ? '-z' : '+z', 2.8, 1.7, 'sand_steps', 'sand');
    }
    for (const q of doors) {
      const u = a0 + q.k * SEC + SEC / 2, v = c + q.side * 3.35;
      if (axis === 'x') m.stairs(u, v, land(u, v), T, q.side > 0 ? '-z' : '+z', 1.4, 1.6, 'crate', 'wood');
      else m.stairs(v, u, land(v, u), T, q.side > 0 ? '-x' : '+x', 1.4, 1.6, 'crate', 'wood');
    }
  };
  // south of the lane: what stops the blast. Its mouth lies under sand until the engine has blown it free
  tube('z', 0, -31.4, 2, [{ k: 0, side: 1 }, { k: 0, side: -1 }]);
  // the wing field
  both((s) => tube('x', 28, s * 15, 4, [{ k: 1, side: s > 0 ? -1 : 1 }, { k: 2, side: s }], [3]));
  tube('z', 45.2, 0, 4, [{ k: 1, side: -1 }, { k: 2, side: -1 }], [0]);

  // ------------------------------------------------------------------ a wall of wings on edge, with two gaps that sand closes by turns
  const WX = 16.4, gap = [3.2, 5.8] as const;
  for (const [z0, z1] of [[-gap[0], gap[0]], [gap[1], 11], [-11, -gap[1]]] as const) {
    m.prop(z1 - z0 > 6 ? 'wing_wall' : 'wing_wall_short', WX, 0, (z0 + z1) / 2);
    solid(WX - 0.55, 0, z0, WX + 0.55, 2.9, z1);
  }
  // ------------------------------------------------------------------ a wing as a bridge from one hull to the other
  const BY = F.wing, BX = 34.4;
  floor(BX - 0.75, BX + 0.75, -10.4, 10.4, BY, 'steel_dark', 'metal', 0.22, { vis: 'invisible' });
  m.prop('wing_bridge', BX, 0, 0);
  both((s) => {
    m.stairs(BX - 1.6, s * 4.2, land(BX - 1.6, s * 4.2), BY, s > 0 ? '+z' : '-z', 1.5, 5.2, 'grate', 'grate', { under: 'open' });
    floor(BX - 2.35, BX - 0.75, Math.min(s * 9.4, s * 10.8), Math.max(s * 9.4, s * 10.8), BY, 'grate', 'grate', 0.12);
    floor(BX - 0.75, BX + 0.75, Math.min(s * 10.4, s * 10.8), Math.max(s * 10.4, s * 10.8), BY, 'grate', 'grate', 0.12);
    m.rail(BX - 2.35, s * 10.8, BX + 0.75, s * 10.8, BY);
    m.rail(BX - 2.35, s * 9.4, BX - 2.35, s * 10.8, BY);
    for (const x of [-0.55, 0.55]) solid(BX + x - 0.07, 0, s * 1.6 - 0.07, BX + x + 0.07, BY - 0.2, s * 1.6 + 0.07);
  });

  // ------------------------------------------------------------------ two high posts: a cockpit that was cut off, a tail with a walkway
  const PY = F.post;
  both((s) => {
    const z = s * 26, x0 = 38, x1 = 43.4;
    floor(x0, x1, z - 2, z + 2, PY, 'grate', 'grate', 0.14);
    for (const x of [x0 + 0.1, x1 - 0.1]) for (const q of [-1.9, 1.9]) m.box(x - 0.08, land(x, z + q) - 0.3, z + q - 0.08, x + 0.08, PY - 0.14, z + q + 0.08, 'steel_dark', 'metal', BoxFlag.NO_WALK, FIX);
    // up from the field, and down behind
    m.stairs(x0 - 4.9, z, land(x0 - 4.9, z), PY, '+x', 1.5, 4.9, 'grate', 'grate');
    m.stairs(x1 - 1.0, z + s * 6.9, land(x1 - 1, z + s * 6.9), PY, s > 0 ? '-z' : '+z', 1.4, 4.9, 'grate', 'grate');
    m.rail(x0, z - 2, x0, z - 0.8, PY);
    m.rail(x0, z + 0.8, x0, z + 2, PY);
    m.rail(x0, z - s * 2, x1, z - s * 2, PY);
    m.rail(x1, z - 2, x1, z + 2, PY);
    m.rail(x0, z + s * 2, x1 - 1.8, z + s * 2, PY);
    if (s > 0) {
      m.prop('cockpit', x0 + 2.1, PY, z - 0.3, 0);
      solid(x0 + 0.5, PY, z - 1.9, x0 + 3.7, PY + 1.0, z - 1.7, 'metal', SKIN);
      solid(x0 + 3.62, PY, z - 1.9, x0 + 3.7, PY + 1.9, z + 0.6, 'metal', SKIN);
    } else {
      m.prop('tail_fin', x0 + 2.4, 0, z + 1.1, 0);
      solid(x0 + 0.4, 0, z + 0.95, x0 + 4.6, PY + 1.1, z + 1.25, 'metal', SKIN);
    }
  });

  // ------------------------------------------------------------------ what lies about: engines, gear, seats, a bus, a wing on its cradles
  const lies = (name: string, x: number, z: number, yaw: number, w: number, h: number, d: number, mat: SurfaceMaterial = 'metal', flags = 0) => {
    m.prop(name, x, land(x, z), z, yaw);
    const across = Math.abs(Math.sin(yaw)) > 0.7, [hx, hz] = across ? [d / 2, w / 2] : [w / 2, d / 2];
    solid(x - hx, 0, z - hz, x + hx, h, z + hz, mat, flags);
  };
  lies('field_bus', -42.6, -1.6, Q, 8.6, 2.05, 2.6);
  lies('wing_flat', 27.4, 7.0, 0, 7.2, 1.1, 2.0, 'metal', SKIN);
  lies('wing_flat', 27.0, -7.0, 0, 7.2, 1.1, 2.0, 'metal', SKIN);
  lies('dead_engine', -17.6, 15.0, 0, 2.5, 1.5, 1.4);
  lies('dead_engine', 20.2, -0.4, Q, 2.5, 1.5, 1.4);
  lies('dead_engine', 0, 31.4, 0, 2.5, 1.5, 1.4);
  lies('gear_leg', -8.0, -19.8, 0.0, 1.1, 1.4, 1.1, 'rubber');
  lies('gear_leg', 11.4, 14.4, 0.0, 1.1, 1.4, 1.1, 'rubber');
  lies('gear_leg', -37.6, 18.6, 0.0, 1.1, 1.4, 1.1, 'rubber');
  lies('seat_stack', -22.6, -16.6, 0, 2.2, 1.3, 1.3, 'carpet', SKIN);
  lies('seat_stack', 37.6, 20.0, 0, 2.2, 1.3, 1.3, 'carpet', SKIN);
  lies('seat_stack', 13.6, -28.2 + 3.4, 0, 2.2, 1.3, 1.3, 'carpet', SKIN);
  m.prop('field_sign', -26.6, land(-26.6, 30), 30, Math.PI * 0.75);

  // ------------------------------------------------------------------ north: the hangar
  const NX = 20, N0 = 23.4, N1 = 37.4, NH = 8.6, G = 0.08;
  floor(-NX, NX, N0, N1, G, 'concrete', 'concrete', 0.5, { tint: '#9b9a94' });
  const gate = [{ a: -16.4, b: -9.6, y1: 5.2 }, { a: 9.6, b: 16.4, y1: 5.2 }, pane(-3.2, 3.2, 1.0, 2.5)];
  wall('x', -NX - W, NX + W, N0 - W / 2, 0, NH, gate, 'corrugated', 'corrugated', W, 'metal', 0, { tint: SKYBLUE });
  wall('x', -NX - W, NX + W, N1 + W / 2, 0, NH, [door(-13, 2.4, 2.6), door(13, 2.4, 2.6)], 'corrugated', 'corrugated', W, 'metal', 0, { tint: SKYBLUE });
  both((s) => wall('z', N0 - W, N1 + W, s * (NX + W / 2), 0, NH, [door(30.4, 3, 3)], 'corrugated', 'corrugated', W, 'metal', 0, { tint: SKYBLUE }));
  m.slab(-NX - 0.6, NX + 0.6, N0 - 0.6, N1 + 0.6, NH, NH + 0.25, 'corrugated', 'metal', [], 0, { breaks: 'sheet', tint: DARK });
  for (const x of [-13.4, -4.6, 4.6, 13.4]) m.prop('studio_truss', x, NH - 0.05, (N0 + N1) / 2, Q, false, 0.35);
  // the desk of the stand, behind glass
  wall('x', -4.2, 4.2, 27.4, G, 3.1, [door(0, 1.4), pane(-3.6, -1.4), pane(1.4, 3.6)], 'plaster', 'plaster', 0.2, 'concrete', SKIN, { tint: LINEN });
  both((s) => wall('z', N0, 27.5, s * 4.2, G, 3.1, [door(25.6, 1.4)], 'plaster', 'plaster', 0.2, 'concrete', SKIN, { tint: LINEN }));
  m.slab(-4.3, 4.3, N0, 27.5, 3.1, 3.25, 'ceiling', 'concrete', [], 0, { breaks: 'plaster', profile: undefined });
  m.prop('jet_desk', 0, G, 24.1, Math.PI);
  solid(-1.7, G, 23.7, 1.7, G + 0.85, 24.5);

  // ------------------------------------------------------------------ south: the tower, and the hut of whoever stayed
  const S0 = -37, S1 = -29;
  floor(-21, -12, S0, S1, G, 'floor_lino', 'concrete', 0.5, { tint: '#a8a28f' });
  const tower = { tint: LINEN };
  wall('x', -21, -12, S1 - W / 2 + 0.3, 0, 3.4, [door(-14.2, 1.6), pane(-20, -16.6)], 'plaster', 'plaster', W, 'concrete', 0, tower);
  wall('x', -21, -12, S0 + W / 2 - 0.3, 0, 3.4, [door(-18.6, 1.6)], 'plaster', 'plaster', W, 'concrete', 0, tower);
  wall('z', S0 - 0.3, S1 + 0.3, -12 + W / 2, 0, 3.4, [door(-33.4, 1.6), pane(-31.6, -30)], 'plaster', 'plaster', W, 'concrete', 0, tower);
  wall('z', S0 - 0.3, S1 + 0.3, -21 - W / 2, 0, 3.4, [pane(-35, -31)], 'plaster', 'plaster', W, 'concrete', 0, tower);
  const flight = { x0: -20.9, x1: -19.5, z0: -35.6, z1: -30.4 };
  floor(-21.3, -11.7, S0 - 0.3, S1 + 0.3, 3.7, 'floor_lino', 'concrete', 0.3, { tint: '#a8a28f', faces: { '-y': 'ceiling' } }, [flight]);
  m.stairs(-20.2, -30.4, G, 3.7, '-z', 1.4, 5.2, 'concrete', 'concrete');
  // the room above looks out to three sides; a flight of steel outside is its second way
  const glassy = [pane(-19.6, -13.4, 0.95, 2.3)];
  wall('x', -21.3, -11.7, S1 + 0.15, 3.7, 6.4, glassy, 'plaster', 'plaster', W, 'concrete', 0, tower);
  wall('x', -21.3, -11.7, S0 - 0.15, 3.7, 6.4, [pane(-18, -14, 0.95, 2.3)], 'plaster', 'plaster', W, 'concrete', 0, tower);
  wall('z', S0, S1, -11.85, 3.7, 6.4, [door(-35.6, 1.3, 2.2), pane(-33.8, -30, 0.95, 2.3)], 'plaster', 'plaster', W, 'concrete', 0, tower);
  wall('z', S0, S1, -21.15, 3.7, 6.4, [pane(-35, -31, 0.95, 2.3)], 'plaster', 'plaster', W, 'concrete', 0, tower);
  m.slab(-21.8, -11.2, S0 - 0.8, S1 + 0.8, 6.4, 6.65, 'concrete', 'concrete', [], 0, { ...FIX, tint: DARK });
  m.rail(-19.4, -35.7, -19.4, -30.3, 3.7);
  floor(-11.7, -10.3, -36.4, -34.8, 3.7, 'grate', 'grate', 0.1);
  m.stairs(-11, -28.6, land(-11, -28.6), 3.7, '-z', 1.4, 6.2, 'grate', 'grate', { under: 'open' });
  m.rail(-11.7, -36.4, -10.3, -36.4, 3.7);
  m.rail(-10.3, -36.4, -10.3, -34.8, 3.7);
  m.prop('tower_mast', -16.5, 6.65, -33);
  // the hut: two rooms, a stove, a garden of seat cushions behind it
  floor(12, 22, S0, -30, G, 'floor_wood', 'wood', 0.5);
  wall('x', 12, 22, -30 + W / 2, 0, 2.8, [door(14.4, 1.5), pane(17, 20)], 'planking', 'planking', W, 'wood', SKIN, { tint: RUST });
  wall('x', 12, 22, S0 - W / 2, 0, 2.8, [door(19.6, 1.5)], 'planking', 'planking', W, 'wood', SKIN, { tint: RUST });
  wall('z', S0 - W, -30 + W, 12 - W / 2, 0, 2.8, [door(-33.4, 1.5)], 'planking', 'planking', W, 'wood', SKIN, { tint: RUST });
  wall('z', S0 - W, -30 + W, 22 + W / 2, 0, 2.8, [pane(-35, -32)], 'planking', 'planking', W, 'wood', SKIN, { tint: RUST });
  wall('z', S0, -30, 17, 0, 2.8, [door(-34.6, 1.4)], 'planking', 'planking', 0.16, 'wood', SKIN, { tint: LINEN });
  m.slab(11.4, 22.6, S0 - 0.6, -29.2, 2.8, 3.0, 'corrugated', 'metal', [], 0, { breaks: 'sheet', tint: RUST });

  // ------------------------------------------------------------------ what moves: dust, sand, the engine
  const sand = (x: number, z: number, w: number, axis: 'x' | 'z', turn: 0 | 1 | 2, h = 1.9, deep = 1.7): DriftDef => {
    // steps of invisible boxes under one heap, so that nobody walks over it
    const y = land(x, z) - 0.05, part: PartDef = { boxes: [], props: [{ type: turn === 2 ? 'drift_hatch' : 'drift', pos: { x, y, z }, rotY: axis === 'x' ? 0 : Q }] };
    const add = (a: number, d: number, top: number) => {
      const [hx, hz] = axis === 'x' ? [a, d] : [d, a];
      part.boxes.push({ min: { x: x - hx, y, z: z - hz }, max: { x: x + hx, y: y + top, z: z + hz }, mat: 'sand', vis: 'invisible', flags: BoxFlag.NO_WALK, fixed: true });
    };
    add(w / 2, deep / 2, h * 0.55);
    add(w / 2, deep / 4, h);
    return { part, at: { x, y, z }, w, axis, turn };
  };
  const machines: MachineDef[] = [
    {
      kind: 'jet', id: 'engine', name: 'Engine', controls: [{ at: { x: 0.38, y: G + 1.14, z: 24.483 }, secs: 2, reach: 1.5, as: 'desk', on: 'case', yaw: Math.PI }],
      lane: { min: { x: -LANE, y: -0.2, z: F.end }, max: { x: LANE, y: 4.2, z: NZ } }, secs: { warn: 6, light: 3, thrust: 12, down: 7, rest: 90 }, speed: 7,
    },
    {
      kind: 'front', id: 'dust', name: 'Dust front', controls: [], every: 240, first: 75, secs: { seen: 40, rise: 15, inside: 35, leave: 12 }, sight: { out: 9, in: 20 }, low: 2.1,
      drifts: [sand(WX, 4.5, 2.6, 'z', 0), sand(WX, -4.5, 2.6, 'z', 1), sand(0, -26.5, 3.4, 'x', 2, 2.1, 1.6)],
    },
  ];

  // ------------------------------------------------------------------ lamps
  const WARM = '#ffd9a0', COOL = '#eaf3ff';
  const tubeLamp = (x: number, y: number, z: number, k = 1, range = 9, along: 'x' | 'z' = 'x', color = COOL) => m.light({ kind: 'point', pos: { x, y: y - 0.08, z }, color, intensity: k, range, fixture: 'tube', along });
  const hang = (x: number, y: number, z: number, k = 1, range = 9, color = WARM) => m.light({ kind: 'point', pos: { x, y, z }, color, intensity: k, range, fixture: 'hanging' });
  for (const x of [-15, -5, 5, 15]) for (const z of [27, 34]) hang(x, 7.4, z, 1.35, 12, COOL);
  for (const x of [-2, 2]) tubeLamp(x, 3.1, 25.4, 0.9, 6);
  for (const z of [20, 14, 6, 0, -6, -14, -20]) tubeLamp(HX + 0.6, CAB - 0.18, z, 0.8, 6.5, 'z');
  for (const z of [18, 8, -8, -18]) tubeLamp(HX, SKY, z, 0.7, 6.5, 'z', WARM);
  for (const [x, z] of [[-14.6, -31.4], [-14.6, -35], [-19, -36]] as const) tubeLamp(x, 3.4, z, 0.85, 7);
  tubeLamp(-15, 6.4, -33, 0.7, 8);
  for (const x of [14.4, 19.6]) hang(x, 2.3, -33.6, 0.85, 7);
  both((s) => {
    for (const x of [22.6, 29]) m.light({ kind: 'point', pos: { x, y: 2.95, z: s * 15 }, color: WARM, intensity: 0.6, range: 6, fixture: 'bulkhead' });
    // masts over the open ground
    for (const [x, z] of [[-20.4, s * 20], [10.4, s * 21], [34, s * 8.6]] as const) {
      m.prop('lamp_mast', x, land(x, z), z, x > 20 ? (s > 0 ? Math.PI : 0) : 0);
      solid(x - 0.12, 0, z - 0.12, x + 0.12, 7.4, z + 0.12);
      m.light({ kind: 'point', pos: { x, y: 7.2, z: z - s * 0.6 }, color: '#ffe2b8', intensity: 2.1, range: 19, fixture: 'none' });
    }
  });
  for (const z of [4, -4]) m.light({ kind: 'point', pos: { x: 45.2, y: 2.95, z }, color: WARM, intensity: 0.6, range: 6, fixture: 'bulkhead' });
  tubeLamp(0, 3.0, -31.4, 0.5, 6, 'z', WARM);

  // ------------------------------------------------------------------ rooms
  const zone = (name: string, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, r: 'room' | 'hall' | 'corridor' | 'outdoor') => m.zone(name, x0, y0, z0, x1, y1, z1, r, r !== 'outdoor');
  zone('Test Stand Control', -4.2, 0, N0, 4.2, 3.1, 27.5, 'room');
  zone('Hangar', -NX, 0, N0, NX, NH, N1, 'hall');
  zone('Tower', -21.3, 0, S0, -11.7, 6.4, S1, 'room');
  zone('The Hut', 12, 0, S0, 22, 2.8, -30, 'room');
  zone('Cargo Hold', HX - 1.9, 0, -HZ, HX + 1.9, CAB - 0.2, HZ, 'corridor');
  zone('Cabin', HX - 2.8, CAB - 0.2, -HZ, HX + 2.8, SKY, HZ, 'corridor');
  both((s) => zone(s > 0 ? 'North Hull' : 'South Hull', 20, 0.3, s * 15 - 1.7, 36, 3.1, s * 15 + 1.7, 'corridor'));
  zone('East Hull', 43.5, 0.3, -8, 46.9, 3.1, 8, 'corridor');
  zone('Last Section', -1.7, 0.3, -35.4, 1.7, 3.1, -27.4, 'corridor');
  zone('Blast Lane', -LANE, 0, F.end, LANE, 12, NZ, 'outdoor');
  zone('Wing Field', 17, 0, -13, 43, 12, 13, 'outdoor');
  zone('Tail Yard', -EX, 0, -EZ, HX - 3, 12, EZ, 'outdoor');
  zone('Apron', HX + 3, 0, -28, 16, 12, 23, 'outdoor');
  zone('Boneyard', 16, 0, -EZ, EX, 12, EZ, 'outdoor');

  // ------------------------------------------------------------------ who starts where, and what is fought for
  const at = (x: number, z: number): number => (Math.abs(x) < NX && z > N0 && z < N1 ? G : land(x, z));
  for (const [x, z] of [[-17, 35.6], [-10, 35.4], [-6, 32], [-3, 35.6], [-0.6, 35.6], [6, 32], [10, 35.4], [17, 35.6], [-22.6, 35.6], [-22.6, 32], [23, 36], [23, 32]] as const) m.spawn(x, at(x, z), z, Math.PI, 0);
  for (const [x, z] of [[-24, -36], [-24.6, -31], [-8.6, -37], [-6, -33.4], [-4.4, -37], [3.4, -37], [6, -33.4], [9, -37], [9, -31.6], [25, -37], [25.4, -33], [-22.8, -37.4]] as const) m.spawn(x, at(x, z), z, 0, 1);
  for (const [x, y, z, yaw] of [[-46, 0, 20, Q], [-46, 0, -20, Q], [-40, 0, 1, Q], [-14, 0, 12, -Q], [-14, 0, -14, -Q], [10, 0, 16, Q], [10, 0, -20, Q], [47.6, 0, 18, -Q], [47.6, 0, -18, -Q], [30, 0, 0, -Q], [30, 0, 33, Math.PI], [36, 0, -34, 0]] as const) m.spawn(x, y + at(x, z), z, yaw, -1);
  const spot = (x: number, y: number, z: number) => ({ x, y, z }), low = (x: number, z: number) => spot(x, at(x, z), z);
  m.capture.push(
    { id: 'A', name: 'Cargo Hold', pos: spot(HX, HOLD, 0), radius: 4 },
    { id: 'B', name: 'Blast Lane', pos: low(0, -2), radius: 4.5 },
    { id: 'C', name: 'Wing Field', pos: low(27, 0), radius: 4.5 },
  );
  m.hotspots.push(spot(HX, HOLD, 12), spot(HX, HOLD, -12), spot(HX, CAB, 4), spot(HX, CAB, -4), low(-40, 8), low(-40, -8), low(-16, 8), low(-16, -8), low(13.4, 7), low(8, -8), low(26, 6), low(26, -6), spot(28, T, 15), spot(28, T, -15), spot(45.2, T, 0), low(-13, 27), low(13, 27),
    spot(-15, 3.7, -33), spot(41, PY, 26), spot(41, PY, -26), low(6, -30), low(18, -26));

  type Pt = [number, number, number];
  const way = (id: string, name: string, tier: 'primary' | 'secondary', what: string, pts: Pt[]) => m.route(id, name, tier, what, pts);
  const g = (x: number, z: number): Pt => [x, at(x, z), z];
  way('hold', 'Cargo Hold', 'primary', 'through the big hull from end to end', [g(HX, 27.4), [HX, HOLD, 22], [HX + 0.5, HOLD, 12], [HX + 0.5, HOLD, 0], [HX + 0.5, HOLD, -12], [HX, HOLD, -22], g(HX, -27.4)]);
  way('apron', 'Apron', 'primary', 'west of the lane', [g(-13, 22), g(-18.6, 20), g(-14, 9), g(-18.4, 0), g(-18, -9), g(-14.6, -24), g(-9, -27)]);
  way('eastapron', 'East Apron', 'primary', 'between lane and wings', [g(13, 22), g(18.6, 20), g(14, 12), g(13.4, 4), g(11, -2), g(9.6, -14), g(14.4, -24), g(9, -27)]);
  way('field', 'Wing Field', 'primary', 'between the cut hulls', [g(18.4, 20), g(18.4, 12.4), g(22, 9), g(26, 0), g(22, -9), g(18.4, -12.4), g(18.4, -20)]);
  way('tail', 'Tail Yard', 'primary', 'behind the big hull', [g(-32, 30), g(-41, 26), g(-41, 8), g(-41, -8), g(-41, -26), g(-32, -30)]);
  way('cross', 'Across the Lane', 'primary', 'from the hold over the lane to the wing field', [[HX + 0.5, HOLD, 2], g(HX + 6, 2), g(-14, 2.6), g(0, 0), g(11, -1), g(13.6, 12.4), g(19.4, 11.6), g(20.6, 5), g(26, 1)]);
  way('cabin', 'Cabin', 'secondary', 'up the steps and through between the seats', [g(HX + 9.6, 14), [HX + 3.6, CAB, 14], [HX, CAB, 14.8], [HX, CAB, 0], [HX, CAB, -14.8], [HX + 3.6, CAB, -14], g(HX + 9.6, -14)]);
  way('bridge', 'Wing Bridge', 'secondary', 'over the wing from one hull to the other', [g(BX - 1.6, 3), [BX - 1.6, BY, 10.1], [BX, BY, 9.8], [BX, BY, -9.8], [BX - 1.6, BY, -10.1], g(BX - 1.6, -3)]);
  way('north', 'North Hull', 'secondary', 'through the cut hull', [g(38.6, 15), [35, T, 15], [28, T, 15], [21, T, 15], g(17.4, 15)]);
  way('south', 'South Hull', 'secondary', 'through the cut hull', [g(38.6, -15), [35, T, -15], [28, T, -15], [21, T, -15], g(17.4, -15)]);
  way('east', 'East Hull', 'secondary', 'behind the wing field', [g(45.2, 10.6), [45.2, T, 7], [45.2, T, 0], [45.2, T, -7], g(45.2, -10.6)]);
  way('control', 'Test Stand Control', 'secondary', 'past the desk', [[-7, G, 27], [-5, G, 25.6], [0, G, 26], [5, G, 25.6], [7, G, 27]]);
  way('tower', 'Tower', 'secondary', 'up inside and down outside', [g(-14.2, -27.6), [-14.4, G, -31], [-20.2, G, -29.9], [-20.2, 3.7, -36], [-13, 3.7, -35.6], [-11, 3.7, -35.6], g(-11, -27.8)]);
  way('cockpit', 'Cockpit', 'secondary', 'up to the cockpit and down behind', [g(32.4, 26), [38.6, PY, 26], [42.4, PY, 26.6], g(42.4, 33.6)]);
  way('fin', 'Tail Fin', 'secondary', 'up to the fin and down behind', [g(32.4, -26), [38.6, PY, -26], [42.4, PY, -26.6], g(42.4, -33.6)]);

  if (!o.bare && PAPER_WINGS_LIBRARY) addLibrarySolids(m, PAPER_WINGS_LIBRARY);
  return {
    id: 'paper_wings',
    name: 'PAPER WINGS',
    subtitle: 'Field 9 · Port Meridian',
    lore: 'Forty airliners were parked in the desert for a crisis, and nobody ever fetched them. A crew of four still starts one engine a day, to prove to an insurance that it works.',
    machines,
    storeys: [0, CAB],
    boxes: m.boxes, containers: m.containers, props: m.props, lights: m.lights, spawns: m.spawns, zones: m.zones, volumes: m.volumes, capture: m.capture,
    siege: { attackFrom: 0, sites: [
      { id: 'A', name: 'Cargo Hold', pos: spot(HX + 0.6, HOLD, -16.4), radius: 2.6 },
      { id: 'B', name: 'South Hull', pos: spot(26, T, -15), radius: 2.8 },
    ] },
    hills: [
      { id: '1', name: 'Blast Lane', pos: low(0, -2), radius: 4.5 },
      { id: '2', name: 'Cargo Hold', pos: spot(HX, HOLD, 0), radius: 4.5 },
      { id: '3', name: 'Wing Field', pos: low(26, 0), radius: 4.5 },
      { id: '4', name: 'Apron', pos: low(-17, 1.4), radius: 4.5 },
    ],
    flags: [
      { team: 0, name: 'Hangar', pos: spot(-13, G, 30) },
      { team: 1, name: 'The Hut', pos: low(10, -30) },
    ],
    hotspots: m.hotspots,
    env: 'land',
    around: 'desert',
    ground: desertField(),
    waterY: -40,
    navCell: 0.5,
    routes: m.routes,
    stairs: m.stairList,
    bounds: { min: { x: -EX - 1, y: -4, z: -EZ - 1 }, max: { x: EX + 1, y: 16, z: EZ + 1 } },
    killY: -8,
    ...(o.bare || !PAPER_WINGS_LIBRARY ? {} : { library: PAPER_WINGS_LIBRARY }),
    variants: {
      overcast_day: {
        id: 'overcast_day', name: 'Field 9 · High Noon',
        sky: { top: '#4f7fb8', horizon: '#e6d6b8', sun: '#fff4dc' },
        fog: { color: '#d9c8a6', density: 0.002 },
        ambient: 1.0,
        moon: { dir: { x: 0.35, y: -0.88, z: 0.32 }, color: '#fff2d8', intensity: 3 },
        rain: 0, lightning: false, wind: 0.35, waves: 0, clouds: 0.15, air: 41, exposure: 1.0,
      },
      clear_dusk: {
        id: 'clear_dusk', name: 'Field 9 · Golden Evening',
        sky: { top: '#3c4a78', horizon: '#f0a870', sun: '#ffb070' },
        fog: { color: '#c09070', density: 0.0026 },
        ambient: 0.75,
        moon: { dir: { x: 0.8, y: -0.28, z: -0.2 }, color: '#ffb070', intensity: 1.8 },
        rain: 0, lightning: false, wind: 0.3, waves: 0, air: 31, exposure: 1.0,
      },
      clear_night: {
        id: 'clear_night', name: 'Field 9 · Full Moon',
        sky: { top: '#050914', horizon: '#1c2438', sun: '#b9cbe8' },
        fog: { color: '#141a28', density: 0.0024 },
        ambient: 0.55,
        moon: { dir: { x: -0.45, y: -0.8, z: 0.35 }, color: '#b9cbe8', intensity: 0.7 },
        rain: 0, lightning: false, wind: 0.3, waves: 0, air: 9, exposure: 1.2, dark: 0.55,
      },
    },
  };
}
