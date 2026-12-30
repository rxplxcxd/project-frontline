import { BoxFlag, type SurfaceMaterial } from '../world.js';
import type { ControlDef, MachineDef, PartDef } from '../machines.js';
import type { PlatformDef, PlatformStop } from '../facade.js';
import { SKYHOOK_LIBRARY } from './data/arenaLibrary.js';
import { addLibrarySolids } from './library.js';
import { partition, MapBuilder, type Face, type MapBox, type MapDef, type VisualMat } from './types.js';

/**
 * SKYHOOK — Meridian One, two towers that never got finished, 200 m above the street (documentation/maps/SKYHOOK.md).
 *
 * West tower raw concrete, east tower glazed and half furnished; four levels each, 41 (y = 0) to the open top, 16 m of nothing
 * between them. The plan is the same mirrored at x = 0: a core with two flights and a shaft, floors round it, a steel stair outside to
 * the south, a lift on a mast to the north, a gondola on the outer face. What joins the towers lies on another side on every level.
 */
export const TOWER = { gap: 8, out: 36, deep: 13, storey: 3.8, slab: 0.34, core: 22, half: 5, levels: [0, 3.8, 7.6, 11.4], net: -2.4 } as const;

type Opening = { a: number; b: number; y0?: number; y1?: number; open?: boolean };
type Hole = { x0: number; x1: number; z0: number; z1: number };

/** `bare` leaves the library's models out (for the tool that places them, tools/world/dress.ts). */
export function buildSkyhook(o: { bare?: boolean } = {}): MapDef {
  const m = new MapBuilder();
  const { gap: GX, out: OX, deep: Z, storey: FH, slab: T, core: CX, half: CH, levels: L, net: NET } = TOWER;
  const Q = Math.PI / 2, W = 0.24, TOP = L[3], ROOM = FH - T;
  const FIX: Partial<MapBox> = { fixed: true };
  const SKIN = BoxFlag.PENETRABLE;
  m.railVis = 'steel_yellow';
  const RAW = '#a9a69e', WHITE = '#e6e4dc', PETROL = '#38525a', WARMGREY = '#b9b0a2', OCHRE = '#c08a3e';

  // ------------------------------------------------------------------ helpers
  const door = (x: number, w = 1.5, h = 2.4): Opening => ({ a: x - w / 2, b: x + w / 2, y1: h });
  const span = (s: number, a: number, b: number): [number, number] => (s > 0 ? [a, b] : [-b, -a]);
  /** x told from the gap outwards, the same on both sides. */
  const sides = (f: (s: 1 | -1, raw: boolean) => void) => { f(-1, true); f(1, false); };
  const wallX = (s: number, a0: number, a1: number, z: number, y0: number, y1: number, open: Opening[], vis: VisualMat, t = W, mat: SurfaceMaterial = 'concrete', flags = 0, extra: Partial<MapBox> = {}) => {
    const [x0, x1] = span(s, a0, a1);
    m.wallX(x0, x1, z, t, y0, y1, vis, open.map((q) => { const [a, b] = span(s, q.a, q.b); return { a, b, y0: q.y0 === undefined ? undefined : q.y0 + y0, y1: (q.y1 ?? 2.4) + y0 }; }), mat, flags, { ...FIX, ...partition(flags & BoxFlag.PENETRABLE ? 0.1 : t, vis, mat), ...extra });
  };
  const wallZ = (s: number, z0: number, z1: number, x: number, y0: number, y1: number, open: Opening[], vis: VisualMat, t = W, mat: SurfaceMaterial = 'concrete', flags = 0, extra: Partial<MapBox> = {}) =>
    m.wallZ(z0, z1, s * x, t, y0, y1, vis, open.map((q) => ({ a: q.a, b: q.b, y0: q.y0 === undefined ? undefined : q.y0 + y0, y1: (q.y1 ?? 2.4) + y0 })), mat, flags, { ...FIX, ...partition(flags & BoxFlag.PENETRABLE ? 0.1 : t, vis, mat), ...extra });
  const floor = (s: number, a0: number, a1: number, z0: number, z1: number, y: number, vis: VisualMat, mat: SurfaceMaterial = 'concrete', t: number = T, holes: Hole[] = [], extra: Partial<MapBox> = {}) => {
    const [x0, x1] = span(s, a0, a1);
    m.slab(x0, x1, z0, z1, y - t, y, vis, mat, holes.map((h) => { const [p, q] = span(s, h.x0, h.x1); return { ...h, x0: p, x1: q }; }), 0, { ...FIX, ...extra });
  };
  /** What somebody cannot walk through but only a model shows. */
  const solid = (s: number, a0: number, y0: number, z0: number, a1: number, y1: number, z1: number, mat: SurfaceMaterial = 'metal', flags = 0) => {
    const [x0, x1] = span(s, a0, a1);
    return m.box(x0, y0, z0, x1, y1, z1, 'invisible', mat, flags, { ...FIX, role: 'cover' });
  };
  const block = (s: number, a0: number, y0: number, z0: number, a1: number, y1: number, z1: number, vis: VisualMat, mat: SurfaceMaterial = 'concrete', flags = 0, extra: Partial<MapBox> = {}) => {
    const [x0, x1] = span(s, a0, a1);
    return m.box(x0, y0, z0, x1, y1, z1, vis, mat, flags, { ...FIX, ...partition(flags & BoxFlag.PENETRABLE ? 0.1 : 1, vis, mat), ...extra });
  };
  const rail = (s: number, a0: number, z0: number, a1: number, z1: number, y: number) => m.rail(s * a0, z0, s * a1, z1, y);
  const prop = (s: number, name: string, a: number, y: number, z: number, yaw = 0) => m.prop(name, s * a, y, z, s > 0 ? yaw : -yaw);

  // ------------------------------------------------------------------ the two towers: slabs, columns, cores
  const IN = CX - CH, OUT = CX + CH;
  // two flights beside each other; every storey starts where the last one ended
  const LANE = [{ z0: 1.2, z1: 2.9 }, { z0: 3.06, z1: 4.76 }] as const, S0 = CX - 3, S1 = CX + 3;
  /** The hole over the flight that comes up to level `i`. */
  const stairHole = (i: number): Hole[] => (i ? [{ x0: S0, x1: S1, z0: LANE[(i - 1) % 2]!.z0, z1: LANE[(i - 1) % 2]!.z1 }] : []);
  /** Ladders of the shaft: one storey each, by turns left and right, so that nobody falls further than one. */
  const rung = (i: number): 1 | -1 => (i % 2 ? 1 : -1);
  const shaftHole = (i: number): Hole[] => { const g = i ? [CX + rung(i - 1) * 2.02, CX + rung(i - 1) * 0.86] : null; return g ? [{ x0: Math.min(g[0]!, g[1]!), x1: Math.max(g[0]!, g[1]!), z0: -3.3, z1: -2.1 }] : []; };
  sides((s, raw) => {
    for (const [i, y] of L.entries()) {
      const vis: VisualMat = raw ? 'concrete' : (['floor_lino', 'floor_carpet', 'floor_wood', 'plank'] as const)[i]!, mat: SurfaceMaterial = raw || !i ? 'concrete' : i === 1 ? 'carpet' : 'wood';
      const under: VisualMat = !i ? 'concrete' : raw ? 'formwork' : 'ceiling';
      floor(s, GX, OX, -Z, Z, y, vis, mat, T, [...stairHole(i), ...shaftHole(i)], { faces: { '-y': under, '+x': 'concrete', '-x': 'concrete', '+z': 'concrete', '-z': 'concrete' }, tint: raw ? RAW : i === 1 ? '#6d7a80' : i === 0 ? '#c9c6bd' : undefined });
    }
    // columns, all the way up; on the raw tower they go on over the top floor
    for (const a of [GX + 0.55, IN - 0.4, OUT + 0.4, OX - 0.55]) for (const z of [-Z + 0.55, -4.7, 4.7, Z - 0.55]) {
      if (Math.abs(z) < 5 && a > GX + 1 && a < OX - 1) continue;
      for (const [i, y] of L.entries()) if (i < 3 || raw) block(s, a - 0.3, y, z - 0.3, a + 0.3, i < 3 ? y + ROOM : y + 3.2, z + 0.3, raw ? 'concrete' : 'plaster', 'concrete', 0, raw ? { tint: RAW } : { tint: WHITE });
    }
    // the core: a stairwell to the north, a way through in the middle, a shaft to the south
    for (const [i, y] of L.entries()) {
      const h = i < 3 ? ROOM : 3.0, skin: VisualMat = raw ? 'concrete' : 'plaster', tint = { tint: raw ? RAW : i === 2 ? PETROL : WHITE };
      wallX(s, IN, OUT, CH - W / 2, y, y + h, [], skin, W, 'concrete', 0, tint);
      wallX(s, IN, OUT, 1.08, y, y + h, [], skin, W, 'concrete', 0, tint);
      const well = door(2.8, 1.7), pass = door(-0.35, 1.7);
      // (the stairs arrive at the inner end on even levels and at the outer end on odd ones)
      wallZ(s, -CH, CH, IN + W / 2, y, y + h, i % 2 ? [pass] : [pass, well], skin, W, 'concrete', 0, tint);
      wallZ(s, -CH, CH, OUT - W / 2, y, y + h, i % 2 ? [pass, well] : [pass], skin, W, 'concrete', 0, tint);
      wallX(s, IN, OUT, -1.5, y, y + h, [], skin, W, 'concrete', 0, tint);
      wallX(s, IN, OUT, -CH + W / 2, y, y + h, [door(CX, 1.7), door(IN + 1.5, 1.3), door(OUT - 1.5, 1.3)], skin, W, 'concrete', 0, tint);
      // (one gets off a ladder through a hatch into the room beside the shaft)
      for (const g of [-1, 1]) wallZ(s, -CH + W, -1.62, CX + g * 2.1, y, y + h, i && rung(i - 1) === g ? [{ a: -3.2, b: -2.2, y1: 2.2 }] : [], skin, 0.16, 'concrete', 0, tint);
      // flights
      if (i < 3) {
        const up = i % 2 === 0, z = (LANE[i % 2]!.z0 + LANE[i % 2]!.z1) / 2;
        m.stairs(s * (up ? S0 : S1), z, y, L[i + 1]!, (up ? s : -s) > 0 ? '+x' : '-x', 1.7, 6, 'concrete', 'concrete');
        m.ladder(s * (CX + rung(i) * 2.02), -2.7, y, L[i + 1]!, s * rung(i) > 0 ? '+x' : '-x', 0.6);
      }
      if (i) {
        const lane = LANE[(i - 1) % 2]!, from = (i - 1) % 2 === 0, foot = from ? S0 : S1;
        // round the mouth of the flight that comes up: open only at its head
        rail(s, S0, 2.98, S1, 2.98, y);
        rail(s, foot, lane.z0, foot, lane.z1, y);
        // and round the ladder: one steps off through the hatch
        const a = CX + rung(i - 1) * 0.82, b = CX + rung(i - 1) * 2.02;
        rail(s, a, -3.3, a, -2.1, y);
        rail(s, Math.min(a, b), -3.3, Math.max(a, b), -3.3, y);
        rail(s, Math.min(a, b), -2.1, Math.max(a, b), -2.1, y);
      }
    }
    // its head over the top level
    block(s, IN - 0.3, TOP + 3.0, -CH - 0.3, OUT + 0.3, TOP + 3.25, CH + 0.3, raw ? 'concrete' : 'roofing', 'concrete', 0, { profile: undefined, faces: { '-y': raw ? 'formwork' : 'ceiling' } });
  });

  // ------------------------------------------------------------------ outer edges
  /** What is open on each level towards the gap (z), towards the south (x from the gap) and the north, and on the outer face. */
  const DUCT = -9, DOCK = 9, LIFT = 12.6, STAIRS = [13, 30] as const;
  const NETS = [-6.1, 6.2] as const;
  // (and where a rope goes out or comes in there is no rail: one would hang on to it with both legs)
  const ROPES: [number, number][] = [[-6.25, -4.95], [4.95, 6.25]];
  const gapOpen = (i: number): [number, number][] => ([[[DUCT - 1.75, DUCT + 1.75], ...NETS.map((z) => [z - 0.6, z + 0.6])], [[-2.1, 2.1]], [[DOCK - 1, DOCK + 1], ...ROPES], ROPES] as [number, number][][])[i]!;
  /** What is left of a stretch between the places that are open. */
  const between = (a: number, b: number, open: readonly (readonly [number, number])[]): [number, number][] => {
    const out: [number, number][] = [];
    let at = a;
    for (const [x0, x1] of [...open].sort((p, q) => p[0] - q[0])) {
      if (x0 > at) out.push([at, x0]);
      at = Math.max(at, x1);
    }
    if (at < b) out.push([at, b]);
    return out;
  };
  const southOpen = STAIRS.map((a) => [a - 0.9, a + 0.9] as const), northOpen = [[LIFT - 1.35, LIFT + 1.35] as const], faceOpen = [[-1.7, 1.7] as const];
  // the raw tower: rails, and here and there none
  sides((s, raw) => {
    if (!raw) return;
    for (const [i, y] of L.entries()) {
      const bare: [number, number][] = i === 1 ? [[6.4, 9.4]] : i === 2 ? [[-7.6, -4.6]] : i === 3 ? [[-1.8, 1.8]] : [];
      if (i) for (const [a, b] of between(-Z, Z, [...gapOpen(i), ...bare])) rail(s, GX + 0.12, a, GX + 0.12, b, y);
      for (const [a, b] of between(GX, OX, southOpen)) rail(s, a, -Z + 0.12, b, -Z + 0.12, y);
      for (const [a, b] of between(GX, OX, [...northOpen, ...(i === 2 ? [[29, 32] as const] : [])])) rail(s, a, Z - 0.12, b, Z - 0.12, y);
      for (const [a, b] of between(-Z, Z, faceOpen)) rail(s, OX - 0.12, a, OX - 0.12, b, y);
    }
  });
  // the glass tower: panes from floor to ceiling, some still missing
  sides((s, raw) => {
    if (raw) return;
    const PANE = 2.6, G = 0.05;
    const glaze = (axis: 'x' | 'z', c: number, a: number, b: number, y: number, gone: (k: number) => boolean) => {
      const n = Math.max(1, Math.round((b - a) / PANE)), w = (b - a) / n;
      for (let k = 0; k < n; k++) {
        const p0 = a + k * w + 0.05, p1 = a + (k + 1) * w - 0.05;
        const [x0, z0, x1, z1] = axis === 'x' ? [p0, c - G / 2, p1, c + G / 2] : [c - G / 2, p0, c + G / 2, p1];
        if (gone(k)) {
          // not there yet: a rail of boards in its place
          if (axis === 'x') m.rail(p0, c, p1, c, y);
          else m.rail(c, p0, c, p1, y);
        } else m.box(x0, y + 0.12, z0, x1, y + ROOM - 0.12, z1, 'glass', 'glass', BoxFlag.SHOOT_THROUGH);
        const e = a + k * w;
        for (const [f0, f1] of k === n - 1 ? [[e - 0.05, e + 0.05], [b - 0.05, b + 0.05]] : [[e - 0.05, e + 0.05]]) {
          const [q0, r0, q1, r1] = axis === 'x' ? [f0!, c - 0.09, f1!, c + 0.09] : [c - 0.09, f0!, c + 0.09, f1!];
          m.box(q0, y, r0, q1, y + ROOM, r1, 'steel_dark', 'metal', BoxFlag.NO_WALK, FIX);
        }
      }
      for (const [y0, y1] of [[y, y + 0.12], [y + ROOM - 0.12, y + ROOM]] as const) {
        const [x0, z0, x1, z1] = axis === 'x' ? [a, c - 0.06, b, c + 0.06] : [c - 0.06, a, c + 0.06, b];
        m.box(x0, y0, z0, x1, y1, z1, 'steel_dark', 'metal', BoxFlag.NO_WALK, { ...FIX, noCollide: y1 - y < 0.2 ? true : undefined });
      }
    };
    for (const [i, y] of L.entries()) {
      if (i === 3) {
        // the roof garden: a parapet, open where one gets off
        for (const [a, b] of between(-Z, Z, gapOpen(3))) block(s, GX, y, a, GX + 0.22, y + 1.02, b, 'concrete', 'concrete', 0, { tint: WARMGREY });
        for (const [a, b] of between(GX, OX, southOpen)) block(s, a, y, -Z, b, y + 1.02, -Z + 0.22, 'concrete', 'concrete', 0, { tint: WARMGREY });
        for (const [a, b] of between(GX, OX, northOpen)) block(s, a, y, Z - 0.22, b, y + 1.02, Z, 'concrete', 'concrete', 0, { tint: WARMGREY });
        for (const [a, b] of between(-Z, Z, faceOpen)) block(s, OX - 0.22, y, a, OX, y + 1.02, b, 'concrete', 'concrete', 0, { tint: WARMGREY });
        continue;
      }
      const miss = [[5], [1, 6], [2]][i]!;
      let k0 = 0;
      const gone = (k: number): boolean => miss.includes(k0 + k);
      for (const [a, b] of between(-Z, Z, gapOpen(i))) (glaze('z', s * (GX + 0.12), a, b, y, gone), (k0 += Math.round((b - a) / PANE)));
      for (const [a, b] of between(GX, OX, southOpen)) glaze('x', -Z + 0.12, a, b, y, () => false);
      for (const [a, b] of between(GX, OX, northOpen)) glaze('x', Z - 0.12, a, b, y, (k) => i === 1 && a > 14 && k === 5);
      for (const [a, b] of between(-Z, Z, faceOpen)) glaze('z', s * (OX - 0.12), a, b, y, () => false);
    }
  });

  // ------------------------------------------------------------------ level 41 is closed towards the gap: hoardings, so that nobody looks from start to start
  sides((s, raw) => {
    if (raw) for (const [a, b] of between(-Z, Z, gapOpen(0))) wallZ(s, a, b, GX + 0.12, 0, ROOM, a < 4 ? [] : [{ a: 6.6, b: 9.4, y0: 1.0, y1: 2.1 }], 'planking', 0.08, 'wood', SKIN, { tint: OCHRE });
    // rooms at the far end, where a side starts
    wallX(s, OUT, OX, CH - W / 2, 0, ROOM, [door(31.6, 1.8)], raw ? 'concrete' : 'plaster', W, 'concrete', 0, { tint: raw ? RAW : WHITE });
    wallZ(s, CH, Z, OUT - W / 2, 0, ROOM, [door(9.6, 2.8, 2.7)], raw ? 'brick' : 'plaster', W, 'concrete', 0, { tint: raw ? undefined : WHITE });
    wallZ(s, -Z, -CH, OUT - W / 2, 0, ROOM, [door(-9.2, 2.8, 2.7)], raw ? 'brick' : 'plaster', W, 'concrete', 0, { tint: raw ? undefined : WHITE });
    // before the mouth of the duct
    wallZ(s, -11.2, -6.8, 11.6, 0, ROOM, [], raw ? 'planking' : 'plaster', 0.16, raw ? 'wood' : 'concrete', SKIN, { tint: raw ? OCHRE : PETROL });
    if (!raw) wallZ(s, -5.2, Z, 11.6, 0, ROOM, [door(-1.6, 2.6), door(6.6, 2.6)], 'plaster', 0.16, 'concrete', SKIN, { tint: PETROL });
  });

  // ------------------------------------------------------------------ rooms and cover inside
  sides((s, raw) => {
    if (raw) {
      // 42: formwork that stands ready, bundles of steel; 43: the scaffolders' corner behind boards
      for (const [a, z, w] of [[11.4, -7.6, 3.2], [12.2, 6.4, 2.8], [30.6, 7.8, 3.2], [31, -7.6, 2.8]] as const) block(s, a - w / 2, L[1], z - 0.1, a + w / 2, L[1] + 2.5, z + 0.1, 'formwork', 'wood', SKIN);
      wallX(s, 27.4, OX - 0.6, -5.6, L[2], L[2] + 2.4, [door(29, 1.6)], 'planking', 0.08, 'wood', SKIN, { tint: OCHRE });
      wallZ(s, -Z + 0.7, -5.6, 27.4, L[2], L[2] + 2.4, [door(-9.4, 1.6)], 'planking', 0.08, 'wood', SKIN, { tint: OCHRE });
      block(s, 10.2, L[2], -8.6, 13.8, L[2] + 1.2, -7.9, 'brick', 'concrete', 0, { role: 'cover' });
      block(s, 10.6, L[2], 3.2, 11.3, L[2] + 1.2, 6.4, 'brick', 'concrete', 0, { role: 'cover' });
      // 44: the penthouse that nobody was to know of
      const y = TOP;
      wallX(s, 28.2, OX - 0.9, -4.4, y, y + 2.9, [door(30, 1.5)], 'planking', 0.12, 'wood', SKIN, { faces: { '-z': 'damask' } as Partial<Record<Face, VisualMat>> });
      wallZ(s, -Z + 2.5, -4.4, 28.2, y, y + 2.9, [door(-8.8, 1.5)], 'planking', 0.12, 'wood', SKIN);
      wallX(s, 28.2, OX - 0.9, -Z + 2.5, y, y + 2.9, [{ a: 30, b: 34, y0: 0.9, y1: 2.3 }], 'planking', 0.12, 'wood', SKIN);
      wallZ(s, -Z + 2.5, -4.4, OX - 0.9, y, y + 2.9, [{ a: -9.6, b: -6.0, y0: 0.9, y1: 2.3 }], 'planking', 0.12, 'wood', SKIN);
      block(s, 28.1, y + 2.9, -Z + 2.4, OX - 0.8, y + 3.1, -4.3, 'roofing', 'concrete', 0, { profile: undefined, fixed: undefined, breaks: 'sheet', faces: { '-y': 'ceiling' } });
    } else {
      // 42: offices
      const t = { tint: PETROL };
      wallX(s, GX + 3, IN, 5.2, L[1], L[1] + ROOM, [door(12.4, 2.6), door(15.8, 1.4)], 'plaster', 0.14, 'concrete', SKIN, t);
      wallZ(s, -Z + 0.3, -6.4, IN - 0.4, L[1], L[1] + ROOM, [door(-9.6, 2.6)], 'plaster', 0.14, 'concrete', SKIN, t);
      wallX(s, OUT, OX - 3, 5.6, L[1], L[1] + ROOM, [door(29.6, 2.4)], 'plaster', 0.14, 'concrete', SKIN, { tint: WHITE });
      wallX(s, OUT + 3, OX - 0.3, -5.4, L[1], L[1] + ROOM, [door(32, 2.4)], 'plaster', 0.14, 'concrete', SKIN, { tint: WHITE });
      // 43: the show flat
      const u = { tint: WHITE };
      wallZ(s, -Z + 0.3, -3.2, 13.4, L[2], L[2] + ROOM, [door(-9.4, 2.4)], 'plaster', 0.14, 'concrete', SKIN, u);
      wallX(s, OUT, OX - 0.3, -5.6, L[2], L[2] + ROOM, [door(29.2, 1.6), door(33.4, 1.4)], 'plaster', 0.14, 'concrete', SKIN, u);
      wallX(s, OUT, OX - 0.3, 5.2, L[2], L[2] + ROOM, [door(31.4, 2.4)], 'plaster', 0.14, 'concrete', SKIN, u);
      block(s, 10.6, L[2], 4.2, 13.6, L[2] + 1.05, 5.0, 'marble_dark', 'concrete', 0, { role: 'cover' });
      // 44: beds of plants
      for (const [a, z, w, d] of [[11.8, -7.6, 3.2, 1.4], [11.8, 7.6, 3.2, 1.4], [30.8, -8.2, 3.4, 1.4], [30.8, 8.2, 3.4, 1.4], [22, 9.0, 5, 1.2], [22, -9.0, 5, 1.2]] as const) block(s, a - w / 2, TOP, z - d / 2, a + w / 2, TOP + 0.75, z + d / 2, 'concrete', 'concrete', 0, { tint: WARMGREY, role: 'cover' });
    }
  });

  // ------------------------------------------------------------------ outside to the south: a stair of steel, four decks
  sides((s, raw) => {
    const D0 = -Z - 1.7, S = -Z - 3.35, vis: VisualMat = raw ? 'planking' : 'grate', mat: SurfaceMaterial = raw ? 'wood' : 'grate';
    for (const [i, y] of L.entries()) {
      floor(s, 9.4, OX - 1.4, D0, -Z, y, vis, mat, 0.12);
      rail(s, 9.4, D0, 9.4, -Z, y);
      rail(s, OX - 1.4, D0, OX - 1.4, -Z, y);
      // the lane beside it: landings, and the flight up
      const f = [11.2, 18.4, 25.6][i], g = i ? [11.2, 18.4, 25.6][i - 1]! + 5.6 : null;
      const land: [number, number][] = [];
      if (g !== null) land.push([g, (f ?? g + 1.4)]);
      else land.push([9.4, f!]);
      for (const [a, b] of land) {
        floor(s, a, b, S, D0, y, vis, mat, 0.12);
        rail(s, a, S, b, S, y);
        if (a === 9.4 || f === undefined) rail(s, a === 9.4 ? 9.4 : b, S, a === 9.4 ? 9.4 : b, D0, y);
      }
      if (f !== undefined) m.stairs(s * f, (S + D0) / 2, y, L[i + 1]!, s > 0 ? '+x' : '-x', 1.65, 5.6, 'grate', 'grate', { under: 'open' });
      // (a net along the outside of the flight, as high as the storey: the model shows it)
      if (f !== undefined) block(s, f, y, S - 0.06, f + 5.6, L[i + 1]! + 1.05, S + 0.02, 'invisible', 'metal', BoxFlag.SHOOT_THROUGH | BoxFlag.NO_WALK);
      // between deck and lane: open at the landings only
      for (const [a, b] of between(9.4, OX - 1.4, land)) rail(s, a, D0, b, D0, y);
    }
    // standards and braces of it are a model a bay
    for (let k = 0; k < 6; k++) prop(s, raw ? 'scaffold_bay' : 'gallery_bay', 11.6 + k * 4.4, 0, (S - Z) / 2);
  });

  // ------------------------------------------------------------------ between the towers
  // 41: a duct for cables, closed
  floor(1, -GX, GX, DUCT - 1.7, DUCT + 1.7, 0, 'grate', 'grate', 0.14);
  for (const z of [DUCT - 1.75, DUCT + 1.75]) m.wallX(-GX, GX, z, 0.1, -0.1, 2.75, 'corrugated', z < DUCT ? [{ a: -3.2, b: 3.2, y0: 1.1, y1: 1.9 }] : [], 'metal', SKIN, { ...FIX, tint: '#77818a' });
  m.box(-GX, 2.75, DUCT - 1.8, GX, 2.85, DUCT + 1.8, 'corrugated', 'metal', 0, { ...FIX, tint: '#77818a', profile: undefined });
  for (const x of [-4, 4]) m.prop('duct_trays', x, 0, DUCT);
  // 42: the bridge of scaffolding, wide, with stacks on it to duck behind
  floor(1, -GX, GX, -2.1, 2.1, L[1], 'planking', 'wood', 0.14);
  for (const z of [-2.1, 2.1]) m.rail(-GX, z, GX, z, L[1]);
  for (const x of [-5.4, 0, 5.4]) m.prop('bridge_bay', x, L[1], 0);
  for (const s of [1, -1] as const) {
    solid(1, s * 3.6 - 0.75, L[1], s > 0 ? 0.8 : -2.0, s * 3.6 + 0.75, L[1] + 1.25, s > 0 ? 2.0 : -0.8, 'wood');
    m.prop('board_stack', s * 3.6, L[1], s * 1.4);
  }
  // 44: a rope each way, down to 43
  m.zipline({ x: -GX - 0.6, y: TOP + 2.3, z: -5.6 }, { x: GX + 1.6, y: L[2] + 2.3, z: -5.6 });
  m.zipline({ x: GX + 0.6, y: TOP + 2.3, z: 5.6 }, { x: -GX - 1.6, y: L[2] + 2.3, z: 5.6 });

  // (what they hang on: an arm at the column of the raw tower, a post on the roof, a hanger under the slab where they end)
  const iron = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number) => m.box(x0, y0, z0, x1, y1, z1, 'steel_dark', 'metal', BoxFlag.NO_WALK, FIX);
  iron(-GX - 0.66, TOP + 2.45, -5.66, -GX - 0.54, TOP + 2.57, -5.0);
  iron(GX + 0.53, TOP, 5.53, GX + 0.67, TOP + 2.6, 5.67);
  for (const [x, z] of [[GX + 1.6, -5.6], [-GX - 1.6, 5.6]] as const) iron(x - 0.05, L[2] + 2.4, z - 0.05, x + 0.05, TOP - T, z + 0.05);

  // nets under 41, along the gap: whoever goes over the edge there lands in them and climbs back
  sides((s) => {
    m.box(...(([x0, x1]) => [x0, NET - 0.1, -Z + 0.4, x1, NET, Z - 0.4] as const)(span(s, 3.6, GX)), 'invisible', 'grate', BoxFlag.SHOOT_THROUGH, { ...FIX, profile: 'walkable' });
    for (const z of NETS) m.ladder(s * (GX - 0.02), z, NET, 0, s > 0 ? '+x' : '-x', 0.6);
    for (const z of [-9.6, -3.2, 3.2, 9.6]) m.prop('safety_net', s * (3.6 + GX) / 2, NET, z, s > 0 ? 0 : Math.PI);
  });

  // ------------------------------------------------------------------ what stands about that no library has
  for (const a of [GX + 0.55, IN - 0.4, OUT + 0.4, OX - 0.55]) for (const z of [-Z + 0.55, -4.7, 4.7, Z - 0.55]) if (Math.abs(z) > 5 || a < GX + 1 || a > OX - 1) m.prop('rebar_head', -a, TOP + 3.2, z);
  m.prop('tower_crane', -OX - 6.5, 0, 24, 0.4);
  m.prop('banner_frame', OX + 0.08, -5.75, -8.6);
  // what was put by: a roulette wheel on a cable drum, a bar behind the boards of the penthouse, and a helmet full of money
  m.prop('reel_table', -31.9, L[2], -9.6, 0.3);
  m.box(-32.6, L[2], -10.3, -31.2, L[2] + 0.86, -8.9, 'invisible', 'wood', 0, { fixed: true, role: 'cover' });
  m.prop('helmet_cash', -34.4, L[2] + 0.02, -8.2, 0.5);
  m.prop('hidden_bar', -32.2, TOP, -9.5, 0);
  m.box(-33.5, TOP, -9.9, -30.9, TOP + 1.1, -9.1, 'invisible', 'wood', BoxFlag.PENETRABLE, { fixed: true, role: 'cover' });
  for (const [a, z, w] of [[11.8, -7.6, 3.2], [11.8, 7.6, 3.2], [30.8, -8.2, 3.4], [30.8, 8.2, 3.4], [22, 9, 5], [22, -9, 5]] as const) for (const k of w > 4 ? [-1.5, 0, 1.5] : [-0.8, 0.8]) m.prop('planter_green', a + k, TOP + 0.72, z, k * 2);

  // ------------------------------------------------------------------ what moves outside
  /** A cage or gondola told from its middle, on its floor. `along`: which way it is long; `ends`: the short sides are open. */
  const cage = (name: string, along: 'x' | 'z', long: number, wide: number, high: number, open: '+x' | '-x' | '+z' | '-z' | 'ends', yaw = 0, extra: MapBox[] = []): PartDef => {
    const part: PartDef = { boxes: [], props: [{ type: name, pos: { x: 0, y: 0, z: 0 }, rotY: yaw }] }, [hx, hz] = along === 'x' ? [long / 2, wide / 2] : [wide / 2, long / 2];
    const add = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, flags = 0, mat: SurfaceMaterial = 'metal') => part.boxes.push({ min: { x: x0, y: y0, z: z0 }, max: { x: x1, y: y1, z: z1 }, mat, vis: 'invisible', flags, fixed: true });
    add(-hx, -0.12, -hz, hx, 0, hz, 0, 'grate');
    const T2 = 0.05, F = BoxFlag.SHOOT_THROUGH | BoxFlag.NO_WALK;
    const ends = open === 'ends';
    if (open !== '+x' && !(ends && along === 'x')) add(hx - T2, 0, -hz, hx, high, hz, F);
    if (open !== '-x' && !(ends && along === 'x')) add(-hx, 0, -hz, -hx + T2, high, hz, F);
    if (open !== '+z' && !(ends && along === 'z')) add(-hx, 0, hz - T2, hx, high, hz, F);
    if (open !== '-z' && !(ends && along === 'z')) add(-hx, 0, -hz, hx, high, -hz + T2, F);
    part.boxes.push(...extra);
    return part;
  };
  const NAMES = ['41', '42', '43', '44'];
  /** A gate of mesh as high as a chest, told from the middle of its sill. */
  const gate = (stop: number, x: number, y: number, z: number, wide: number, thin: 'x' | 'z'): PlatformDef['gates'][number] => {
    const [hx, hz] = thin === 'z' ? [wide / 2, 0.05] : [0.05, wide / 2];
    return { stop, at: { x, y, z }, thin, part: { boxes: [{ min: { x: -hx, y: 0.06, z: -hz }, max: { x: hx, y: 1.15, z: hz }, mat: 'metal', vis: 'invisible', flags: BoxFlag.SHOOT_THROUGH | BoxFlag.NO_WALK, fixed: true }], props: [{ type: wide > 2.8 ? 'gate_wide' : wide > 2.2 ? 'gate_mid' : 'gate_small', pos: { x: 0, y: 0, z: 0 }, rotY: thin === 'z' ? 0 : Q }] } };
  };
  /** Up floor by floor and down again. */
  const floors = (x: number, z: number, gate: { x: number; z: number }, hold: number): PlatformStop[] => [0, 1, 2, 3, 2, 1].map((i) => ({ name: `Floor ${NAMES[i]}`, at: { x, y: L[i]!, z }, hold, gate: { x: gate.x, y: L[i]!, z: gate.z } }));
  /** The two buttons on a call box at (x, z), for whoever looks this way before it. */
  const button = (x: number, y: number, z: number, yaw: number): ControlDef => ({ at: { x: x - Math.sin(yaw) * 0.13, y: y + 1.2, z: z - Math.cos(yaw) * 0.13 }, secs: 0.6, reach: 1.4, as: 'pair', yaw });
  const aboard = (x: number, y: number, z: number, yaw: number): ControlDef => ({ at: { x, y, z }, secs: 0.6, reach: 1.3, aboard: true, as: 'pair', yaw });
  const machines: MachineDef[] = [];
  sides((s, raw) => {
    const x = s * LIFT, z = Z + 1.32;
    const lift: PlatformDef = {
      kind: 'platform', id: raw ? 'lift_west' : 'lift_east', name: raw ? 'West Hoist' : 'East Hoist', what: 'mast', part: cage('hoist_cage', 'x', 3, 2.4, 2.1, '-z'),
      stops: floors(x, z, { x, z: Z - 1 }, 5), speed: 1.9, first: raw ? 0 : 15, rest: 12, gates: L.map((y, i) => gate(i, x, y, Z - 0.12, 2.7, 'z')),
      controls: [...L.map((y) => button(s * (LIFT + 1.8), y, Z - 0.3, 0)), aboard(-1.325, 1.2, -0.7, -Q)],
    };
    m.prop('hoist_mast', x, 0, Z + 3.0, 0);
    for (const y of L) prop(s, 'hoist_gate', LIFT, y, Z - 0.1);
    const g = raw ? -OX - 0.72 : OX + 0.72, side = raw ? '+x' : '-x';
    // two people who clean the glass stand at the ends of the blue one: nobody gets a point for them
    const men: MapBox[] = raw ? [] : [-1.9, 1.9].map((q) => ({ min: { x: -0.24, y: 0, z: q - 0.24 }, max: { x: 0.24, y: 1.72, z: q + 0.24 }, mat: 'carpet' as SurfaceMaterial, vis: 'invisible' as VisualMat, flags: BoxFlag.NO_WALK, fixed: true }));
    const gondola: PlatformDef = {
      kind: 'platform', id: raw ? 'gondola_red' : 'gondola_blue', name: raw ? 'Red Gondola' : 'Blue Gondola', what: 'gondola', part: cage(raw ? 'gondola_red' : 'gondola_blue', 'z', 4.5, 1.2, 1.05, side, raw ? Math.PI : 0, men),
      stops: floors(g, 0, { x: s * (OX - 1.1), z: 0 }, 8), speed: 1.1, first: raw ? 20 : 44, rest: 14, gates: L.map((y, i) => gate(i, s * (OX - 0.12), y, 0, 3.4, 'x')), swing: { axis: 'z', by: 1.3 },
      controls: [...L.map((y) => button(s * (OX - 0.3), y, 2.1, s * Q)), aboard(s * 0.38, 0.96, 0, s * Q)],
    };
    machines.push(lift, gondola);
    for (const y of L) (prop(s, 'call_box', LIFT + 1.8, y, Z - 0.3, 0), prop(s, 'call_box', OX - 0.3, y, 2.1, Q));
    m.prop('gondola_davit', s * (OX - 0.6), TOP, 0, s > 0 ? Q : -Q);
  });
  machines.push({
    kind: 'platform', id: 'gondola_yellow', name: 'Yellow Gondola', what: 'gondola', part: cage('gondola_yellow', 'x', 4.5, 1.5, 1.05, 'ends'),
    stops: [
      { name: 'West Tower', at: { x: -GX + 2.28, y: L[2], z: DOCK }, hold: 8, gate: { x: -GX - 1.1, y: L[2], z: DOCK } },
      { name: 'East Tower', at: { x: GX - 2.28, y: L[2], z: DOCK }, hold: 8, gate: { x: GX + 1.1, y: L[2], z: DOCK } },
    ],
    speed: 1.9, first: 4, rest: 10, gates: [-1, 1].map((s, i) => gate(i, s * (GX + 0.12), L[2], DOCK, 2, 'x')), swing: { axis: 'z', by: 1.3 },
    controls: [button(-GX - 0.5, L[2], DOCK + 1.5, Q), button(GX + 0.5, L[2], DOCK + 1.5, -Q), aboard(0, 0.96, 0.53, 0)],
  });
  for (const s of [-1, 1]) m.prop('call_box', s * (GX + 0.5), L[2], DOCK + 1.5, s > 0 ? -Q : Q);
  const room = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number) => ({ min: { x: x0, y: y0, z: z0 }, max: { x: x1, y: y1, z: z1 } });
  machines.push({
    kind: 'gust', id: 'wind', name: 'Gusts', controls: [], every: 70, first: 38, warn: 6, lasts: 5, speed: 2.2, dirs: [[0, -1], [1, 0], [0, 1], [-1, 0]],
    open: [
      room(-OX - 3, L[1] - 0.3, -Z - 4, -GX, TOP + 4, Z + 4), room(-GX, NET - 1, -Z - 4, GX, TOP + 6, Z + 4),
      room(GX, TOP - 0.3, -Z - 4, OX + 3, TOP + 4, Z + 4), room(GX, -0.3, -Z - 4, OX + 3, TOP, -Z), room(GX, -0.3, Z, OX + 3, TOP, Z + 4),
    ],
  });

  // ------------------------------------------------------------------ lamps
  const WARM = '#ffd29a', COOL = '#eaf3ff', SODIUM = '#ffb765';
  const tube = (x: number, y: number, z: number, k = 1, range = 9, along: 'x' | 'z' = 'x', color = COOL) => m.light({ kind: 'point', pos: { x, y: y - 0.08, z }, color, intensity: k, range, fixture: 'tube', along });
  const hang = (x: number, y: number, z: number, k = 1, range = 9, color = WARM) => m.light({ kind: 'point', pos: { x, y, z }, color, intensity: k, range, fixture: 'hanging' });
  sides((s, raw) => {
    for (const [i, y] of L.entries()) {
      const h = y + (i < 3 ? ROOM : 3.0);
      tube(s * CX, h, 2.8, 0.7, 7);
      tube(s * CX, h, -0.2, 0.6, 7);
      m.light({ kind: 'point', pos: { x: s * CX, y: y + 2.7, z: -3.4 }, color: SODIUM, intensity: 0.45, range: 5, fixture: 'bulkhead' });
      if (i === 3) continue;
      if (raw) for (const [a, z] of [[12, -9], [12, 0.5], [12, 9], [22, 9], [22, -9], [31.5, -9], [31.5, 0], [31.5, 9]] as const) hang(s * a, y + 2.75, z, i ? 0.85 : 1.1, 9, SODIUM);
      else for (const [a, z] of [[11, -9], [13.6, 1.5], [11, 9], [22, 9], [22, -9], [31.5, -9], [31.5, 0], [31.5, 9]] as const) tube(s * a, h, z, i ? 0.8 : 1.05, 9, a > 20 && a < 24 ? 'x' : 'z', i === 2 ? WARM : COOL);
    }
    // the decks outside, and the top
    for (const y of L) for (const a of [12, 30]) m.light({ kind: 'point', pos: { x: s * a, y: y + 2.4, z: -Z - 0.2 }, color: raw ? SODIUM : COOL, intensity: 0.5, range: 6, fixture: 'bulkhead' });
    for (const [a, z] of [[11, 9.6], [32.4, 9.6], [11, -9.8]] as const) {
      m.prop('work_light', s * a, TOP, z, s > 0 ? -Q : Q);
      solid(s, a - 0.25, TOP, z - 0.25, a + 0.25, TOP + 1.9, z + 0.25);
      m.light({ kind: 'point', pos: { x: s * a, y: TOP + 2.1, z }, color: COOL, intensity: 1.3, range: 13, fixture: 'none' });
    }
    if (raw) hang(s * 31.6, TOP + 2.4, -8.4, 1.0, 8);
  });
  for (const x of [-4, 4]) tube(x, 2.75, DUCT, 0.6, 6);
  for (const x of [-5, 0, 5]) m.light({ kind: 'point', pos: { x, y: L[1] + 2.6, z: 0 }, color: SODIUM, intensity: 0.6, range: 7, fixture: 'hanging' });

  // ------------------------------------------------------------------ rooms
  const zone = (name: string, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, r: 'room' | 'hall' | 'corridor' | 'outdoor') => m.zone(name, x0, y0, z0, x1, y1, z1, r, r !== 'outdoor');
  zone('Cable Duct', -GX, 0, DUCT - 1.8, GX, 2.8, DUCT + 1.8, 'corridor');
  zone('Scaffold Bridge', -GX, L[1] - 0.2, -2.2, GX, L[2] - 0.5, 2.2, 'outdoor');
  sides((s, raw) => {
    const z3 = (name: string, a0: number, y0: number, z0: number, a1: number, y1: number, z1: number, r: 'room' | 'hall' | 'corridor' | 'outdoor') => { const [x0, x1] = span(s, a0, a1); zone(name, x0, y0, z0, x1, y1, z1, r); };
    for (const [i, y] of L.entries()) z3(`${raw ? 'West' : 'East'} Core`, IN, y, -CH, OUT, i < 3 ? L[i + 1]! : TOP + 3, CH, 'corridor');
    if (raw) {
      z3('Site Office', OUT, 0, -Z, OX, L[1] - 0.2, Z, 'room');
      z3('Hoist Landing', GX, 0, -Z, OUT, L[1] - 0.2, Z, 'hall');
      z3('Formwork', GX, L[1] - 0.2, -Z, OX, L[2] - 0.2, Z, 'hall');
      z3("Scaffolders' Casino", 27.4, L[2] - 0.2, -Z, OX, TOP - 0.3, -5.6, 'room');
      z3('Raw Floor', GX, L[2] - 0.2, -Z, OX, TOP - 0.2, Z, 'hall');
      z3('Penthouse', 28.2, TOP - 0.2, -Z + 2.5, OX - 0.9, TOP + 2.9, -4.4, 'room');
      z3('Top Floor', GX, TOP - 0.2, -Z, OX, 26, Z, 'outdoor');
    } else {
      z3('Lobby Lift', OUT, 0, -Z, OX, L[1] - 0.2, Z, 'room');
      z3('Reception', GX, 0, -Z, OUT, L[1] - 0.2, Z, 'room');
      z3('Offices', GX, L[1] - 0.2, -Z, OX, L[2] - 0.2, Z, 'room');
      z3('Show Flat', GX, L[2] - 0.2, -Z, OX, TOP - 0.2, Z, 'room');
      z3('Roof Garden', GX, TOP - 0.2, -Z, OX, 26, Z, 'outdoor');
    }
    z3(raw ? 'Scaffold' : 'Steel Gallery', 9, -0.2, -Z - 4, OX, 26, -Z, 'outdoor');
  });
  zone('Over the Street', -OX - 4, -20, -Z - 6, OX + 4, 26, Z + 6, 'outdoor');

  // ------------------------------------------------------------------ who starts where, and what is fought for
  // half of a side on 41 in the corners, half on 43 behind the core: they meet on more than one level
  for (const [a, i, z] of [[29.4, 0, 11.4], [32.4, 0, 11.6], [34.6, 0, 9.2], [29.4, 0, -11.4], [32.4, 0, -11.6], [34.6, 0, -9.2], [29.6, 2, 4.3], [31.8, 2, 2.2], [34, 2, 3.6], [29.6, 2, -3.6], [31.8, 2, -2.2], [34, 2, -3.6]] as const) {
    m.spawn(-a, L[i], z, i ? (z > 0 ? 0 : Math.PI) : Q, 0);
    m.spawn(a, L[i], z, i ? (z > 0 ? 0 : Math.PI) : -Q, 1);
  }
  for (const s of [-1, 1]) for (const [a, y, z, yaw] of [[11, L[1], 11.4, Math.PI], [33.4, L[1], -10.8, 0], [33.4, L[2], 8.4, Math.PI], [10.4, L[2], -11, 0], [33, TOP, 11, Math.PI], [14.1, 0, -11.4, 0]] as const) m.spawn(s * a, y, z, yaw, -1);
  const spot = (x: number, y: number, z: number) => ({ x, y, z });
  m.capture.push(
    { id: 'A', name: 'Raw Floor', pos: spot(-12.4, L[2], 0.4), radius: 4 },
    { id: 'B', name: 'Scaffold Bridge', pos: spot(0, L[1], 0), radius: 4.5 },
    { id: 'C', name: 'Show Flat', pos: spot(12.4, L[2], 0.4), radius: 4 },
  );
  for (const s of [-1, 1]) for (const [a, i, z] of [[12, 0, 1], [22, 0, 9], [12, 1, -9], [12, 1, 9], [31.4, 1, 0], [22, 1, -9], [12, 2, 9], [31.4, 2, 1], [22, 2, 9], [12, 3, 0], [31.4, 3, 1], [22, 3, -11.6]] as const) m.hotspots.push(spot(s * a, L[i]!, z));
  m.hotspots.push(spot(0, L[1], 0), spot(0, 0, DUCT));

  type Pt = [number, number, number];
  const way = (id: string, name: string, tier: 'primary' | 'secondary', what: string, pts: Pt[]) => m.route(id, name, tier, what, pts);
  way('duct', 'Cable Duct', 'primary', 'from tower to tower on 41', [[-13.6, 0, -9], [-9.9, 0, -5.6], [-8.8, 0, -8.6], [0, 0, DUCT], [8.8, 0, -8.6], [9.9, 0, -5.6], [13.6, 0, -9]]);
  way('bridge', 'Scaffold Bridge', 'primary', 'from tower to tower on 42', [[-12, L[1], 0.4], [-7.4, L[1], 0], [-3.6, L[1], 0.7], [0, L[1], 0], [3.6, L[1], -0.7], [7.4, L[1], 0], [12, L[1], 0.4]]);
  sides((s, raw) => {
    const t = raw ? 'West' : 'East', id = raw ? 'w' : 'e';
    const p = (a: number, i: number, z: number): Pt => [s * a, L[i]!, z];
    for (const i of [0, 1, 2, 3]) {
      way(`${id}north${41 + i}`, `${t} ${41 + i} North`, 'primary', 'round the core to the north', [p(30.4, i, 6.8), p(26, i, 9.4), p(18, i, 9.2), p(13.8, i, 6.8)]);
      way(`${id}south${41 + i}`, `${t} ${41 + i} South`, 'primary', 'round the core to the south', [p(30.4, i, -6.9), p(26, i, -9.4), p(18, i, -9.2), p(13.8, i, -6.8)]);
      way(`${id}core${41 + i}`, `${t} ${41 + i} Core`, 'secondary', 'straight through the core', [p(28.6, i, -0.3), p(22, i, -0.2), p(15.2, i, -0.3)]);
    }
    way(`${id}stairs`, `${t} Stairs`, 'secondary', 'up through the core', [p(17.4, 0, 2.5), p(18.2, 0, 2.05), p(25.8, 1, 2.05), p(25.8, 1, 3.9), p(18.2, 2, 3.9), p(18.2, 2, 2.05), p(25.8, 3, 2.05), p(28.6, 3, 2.8)]);
    way(`${id}outside`, raw ? 'Scaffold' : 'Steel Gallery', 'secondary', 'up outside to the south', [p(13, 0, -11), p(13, 0, -13.8), p(10.2, 0, -15.5), p(17.6, 1, -15.5), p(24.8, 2, -15.5), p(31.9, 3, -15.5), p(30, 3, -13.8), p(30, 3, -11.6)]);
  });

  if (!o.bare && SKYHOOK_LIBRARY) addLibrarySolids(m, SKYHOOK_LIBRARY);
  return {
    id: 'skyhook',
    name: 'SKYHOOK',
    subtitle: 'Meridian One · Port Meridian',
    lore: 'Fifty-eight storeys, fifty of them finished on paper. The money went missing somewhere between floors 41 and 44, and those who come to look for it are two hundred metres above the street.',
    machines,
    storeys: [...L],
    boxes: m.boxes, containers: m.containers, props: m.props, lights: m.lights, spawns: m.spawns, zones: m.zones, volumes: m.volumes, capture: m.capture,
    siege: { attackFrom: 0, sites: [
      { id: 'A', name: 'Offices', pos: spot(31, L[1], 9.2), radius: 2.8 },
      { id: 'B', name: 'Show Flat', pos: spot(22, L[2], -9.4), radius: 2.8 },
    ] },
    hills: [
      { id: '1', name: 'Scaffold Bridge', pos: spot(0, L[1], 0), radius: 4.5 },
      { id: '2', name: 'Raw Floor', pos: spot(-12.4, L[2], 0.4), radius: 4.5 },
      { id: '3', name: 'Cable Duct', pos: spot(0, 0, DUCT), radius: 4.5 },
      { id: '4', name: 'Show Flat', pos: spot(12.4, L[2], 0.4), radius: 4.5 },
    ],
    flags: [
      { team: 0, name: 'Site Office', pos: spot(-31.4, 0, 0) },
      { team: 1, name: 'Lobby Lift', pos: spot(31.4, 0, 0) },
    ],
    hotspots: m.hotspots,
    env: 'land',
    around: 'heights',
    waterY: -200,
    navCell: 0.4,
    routes: m.routes,
    stairs: m.stairList,
    bounds: { min: { x: -OX - 4, y: -6, z: -Z - 6 }, max: { x: OX + 4, y: 26, z: Z + 6 } },
    killY: -16,
    ...(o.bare || !SKYHOOK_LIBRARY ? {} : { library: SKYHOOK_LIBRARY }),
    variants: {
      fog_dawn: {
        id: 'fog_dawn', name: 'Meridian One · Morning Mist',
        sky: { top: '#7f9cc0', horizon: '#f3d9b8', sun: '#ffe2b8' },
        fog: { color: '#d9d3c8', density: 0.0022 },
        ambient: 0.95,
        moon: { dir: { x: 0.62, y: -0.42, z: 0.35 }, color: '#ffe0b4', intensity: 2.4 },
        rain: 0, lightning: false, wind: 0.5, waves: 0, clouds: 0.3, air: 7, exposure: 1.0,
      },
      clear_dusk: {
        id: 'clear_dusk', name: 'Meridian One · Blue Hour',
        sky: { top: '#16234a', horizon: '#c98a70', sun: '#ff9d68' },
        fog: { color: '#5a5f7a', density: 0.0022 },
        ambient: 0.6,
        moon: { dir: { x: -0.7, y: -0.2, z: -0.4 }, color: '#ff9d68', intensity: 0.7 },
        rain: 0, lightning: false, wind: 0.5, waves: 0, air: 12, exposure: 1.15, dark: 0.3,
      },
      storm_night: {
        id: 'storm_night', name: 'Meridian One · Thunderstorm',
        sky: { top: '#05080e', horizon: '#1b2430', sun: '#8fa6c8' },
        fog: { color: '#1a222c', density: 0.006 },
        ambient: 0.5,
        moon: { dir: { x: 0.3, y: -0.85, z: -0.3 }, color: '#9db4d6', intensity: 0.4 },
        rain: 0.85, lightning: true, wind: 1, waves: 0, air: 9, exposure: 1.2, dark: 0.6,
      },
    },
  };
}
