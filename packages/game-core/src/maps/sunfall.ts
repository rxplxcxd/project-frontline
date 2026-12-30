import { BoxFlag } from '../world.js';
import type { MachineDef } from '../machines.js';
import type { FloatDef } from '../tide.js';
import { SUNFALL_LIBRARY } from './data/arenaLibrary.js';
import { addLibrarySolids } from './library.js';
import { MapBuilder, type Face, type MapBox, type MapDef, type VisualMat } from './types.js';
import { bankX, pathX, SHORE, sunfallField, sunfallGround } from './sunfallGround.js';

/**
 * SUNFALL — The Sunfall Lagoon, a resort on stilts whose way back is under water twice in ten minutes (documentation/maps/SUNFALL.md).
 *
 * x runs from the sandbank (west) to the mangroves (east), z from the hotel (south) to the marina (north). The jetties, the hotel,
 * the pool and the marina stand at DECK and never flood; below them, at low water, there is a second storey.
 */
type Hole = { x0: number; x1: number; z0: number; z1: number };
type Opening = { a: number; b: number; y0?: number; y1?: number };
type Dir = '+x' | '-x' | '+z' | '-z';

/** `bare` leaves the library's models out (for the tool that places them, tools/world/dress.ts). */
export function buildSunfall(o: { bare?: boolean } = {}): MapDef {
  const m = new MapBuilder();
  const { DECK: D, UP, TOP, ROCK, LOW, HIGH } = SHORE;
  const W = 0.2, T = 0.2;
  const FENCE = BoxFlag.INVISIBLE | BoxFlag.NO_WALK | BoxFlag.SHOOT_THROUGH;
  const LOOK = { noCollide: true } as const;
  const SAND = '#efe6d3', WARM = '#e6d6bb';
  m.railVis = 'plank';
  const land = (x: number, z: number) => sunfallGround(x, z).h;
  const PILE = 0.13;

  // ------------------------------------------------------------------ planks on posts
  const pile = (x: number, z: number, top: number) => m.box(x - PILE, land(x, z) - 0.6, z - PILE, x + PILE, top, z + PILE, 'pile', 'wood', 0, { fixed: true, role: 'cover' });
  /** A jetty: planks, a beam under each edge, posts in pairs. */
  const deck = (x0: number, x1: number, z0: number, z1: number, along: 'x' | 'z', posts = true, holes: Hole[] = []) => {
    m.slab(x0, x1, z0, z1, D - T, D, 'plank', 'wood', holes, 0, { fixed: true, ...(along === 'x' ? { uv: 1 } : {}) });
    const e = 0.09;
    if (along === 'x') for (const z of [z0 + e, z1 - e]) m.box(x0, D, z - e, x1, D + 0.09, z + e, 'pile', 'wood', 0, LOOK);
    else for (const x of [x0 + e, x1 - e]) m.box(x - e, D, z0, x + e, D + 0.09, z1, 'pile', 'wood', 0, LOOK);
    if (!posts) return;
    const L = along === 'x' ? x1 - x0 : z1 - z0, n = Math.max(1, Math.round(L / 3.4));
    for (let i = 0; i <= n; i++) {
      const k = (along === 'x' ? x0 : z0) + 0.3 + ((L - 0.6) * i) / n;
      for (const s of [0.25, -0.25]) {
        const q = along === 'x' ? (s > 0 ? z0 + s : z1 + s) : s > 0 ? x0 + s : x1 + s;
        const [x, z] = along === 'x' ? [k, q] : [q, k];
        if (land(x, z) < D - 0.5) pile(x, z, D - T);
      }
    }
  };
  /** From the sand up onto a deck, at its edge. */
  const climb = (x: number, z: number, face: Dir) => m.ladder(x, z, land(x + (face === '+x' ? -0.4 : face === '-x' ? 0.4 : 0), z + (face === '+z' ? -0.4 : face === '-z' ? 0.4 : 0)), D, face, 0.6);

  // ------------------------------------------------------------------ the ring, 36 by 22 m, and what leads to it
  const RX = 18, RZ = 11, H = 1.3;
  deck(-RX - H, RX + H, -RZ - H, -RZ + H, 'x');
  deck(-RX - H, RX + H, RZ - H, RZ + H, 'x');
  deck(-RX - H, -RX + H, -RZ + H, RZ - H, 'z');
  deck(RX - H, RX + H, -RZ + H, RZ - H, 'z');
  // (set off against each other: nobody looks from one end of the map to the other along a jetty)
  const SW = -12.6, SE = 11.6, NE = 14.4;
  for (const x of [SW, 0, SE]) deck(x - H, x + H, -18.6, -RZ - H, 'z'); // to the island
  deck(-H, H, RZ + H, 31, 'z'); // to the marina
  deck(NE - H, NE + H, RZ + H, 31, 'z');
  const CAVE_X = -11.4;
  deck(CAVE_X - 1.2, CAVE_X + 1.2, RZ + H, 34.5, 'z'); // into the cave
  deck(CAVE_X + 1.2, -H, 26.2, 28.6, 'x'); // through the rock to the marina's jetty

  // ------------------------------------------------------------------ the round platform
  const R = 7.4, STEP = 0.5;
  for (let z = -R; z < R - 0.01; z += STEP) {
    const mid = Math.min(Math.abs(z), Math.abs(z + STEP)) + 0.12, x = Math.sqrt(Math.max(0, R * R - mid * mid));
    m.box(-x, D - T, z, x, D, z + STEP, 'invisible', 'wood', 0, { fixed: true, profile: 'walkable' });
  }
  m.prop('lagoon_disc', 0, D, 0);
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2 + 0.31;
    pile(Math.round(Math.cos(a) * 62) / 10, Math.round(Math.sin(a) * 62) / 10, D - T);
  }
  deck(R - 0.5, RX - H, -H, H, 'x');
  deck(-RX + H, -R + 0.5, -H, H, 'x');
  deck(-H, H, R - 0.4, RZ - H, 'z', false);
  deck(-H, H, -RZ + H, -R + 0.4, 'z', false);
  // the bar in its middle, a ring of eight counters under a round roof of palm leaves
  for (const [x0, z0, x1, z1] of [[-2.1, -2.1, 2.1, -1.5], [-2.1, 1.5, -0.7, 2.1], [0.7, 1.5, 2.1, 2.1], [-2.1, -1.5, -1.5, 1.5], [1.5, -1.5, 2.1, 1.5]] as const) counter(x0, z0, x1, z1);
  m.box(-1.0, D, -1.1, 1.0, D + 2.7, 0.1, 'bamboo', 'wood', BoxFlag.PENETRABLE, { role: 'wall' }); // store of the bar
  for (let i = 0; i < 8; i++) {
    const a = ((i + 0.5) / 8) * Math.PI * 2, x = Math.round(Math.cos(a) * 52) / 10, z = Math.round(Math.sin(a) * 52) / 10;
    m.box(x - 0.11, D, z - 0.11, x + 0.11, D + 2.7, z + 0.11, 'pile', 'wood', 0, { fixed: true, role: 'cover' });
  }
  m.prop('lagoon_roof_round', 0, D + 2.7, 0);
  m.box(-5.4, D + 2.75, -2.6, 5.4, D + 3.1, 2.6, 'invisible', 'wood', BoxFlag.PENETRABLE | BoxFlag.NO_WALK, { fixed: true });
  m.box(-2.6, D + 2.75, -5.4, 2.6, D + 3.1, 5.4, 'invisible', 'wood', BoxFlag.PENETRABLE | BoxFlag.NO_WALK, { fixed: true });
  m.box(-4, D + 2.75, -4, 4, D + 3.4, 4, 'invisible', 'wood', BoxFlag.PENETRABLE | BoxFlag.NO_WALK, { fixed: true });

  function counter(x0: number, z0: number, x1: number, z1: number, y = D, h = 1.08): void {
    m.box(x0, y, z0, x1, y + h - 0.06, z1, 'bamboo', 'wood', BoxFlag.PENETRABLE, { role: 'cover' });
    m.box(x0 - 0.06, y + h - 0.06, z0 - 0.06, x1 + 0.06, y + h, z1 + 0.06, 'plank', 'wood', BoxFlag.PENETRABLE, { role: 'cover', noCollide: true });
  }

  // ------------------------------------------------------------------ bungalows
  /**
   * One room of 5.6 m, a veranda towards the jetty (front, `f`), a landing with a ladder behind; bamboo walls that give way, a pane in the
   * floor over the water. (x, z) is the middle of the room.
   */
  const bungalow = (x: number, z: number, f: Dir, name: string, opts: { y?: number; stilts?: boolean; front?: boolean } = {}) => {
    const y = opts.y ?? D, q = 2.8, t = 0.12, wall = 2.5;
    // u runs along the front, v from the front (−) to the back (+)
    const at = (u: number, v: number): [number, number] => (f === '+x' ? [x - v, z + u] : f === '-x' ? [x + v, z - u] : f === '+z' ? [x - u, z - v] : [x + u, z + v]);
    const box = (u0: number, v0: number, u1: number, v1: number, y0: number, y1: number, vis: VisualMat, flags = 0, extra: Partial<MapBox> = {}) => {
      const [ax, az] = at(u0, v0), [bx, bz] = at(u1, v1);
      return m.box(Math.min(ax, bx), y0, Math.min(az, bz), Math.max(ax, bx), y1, Math.max(az, bz), vis, 'wood', flags, extra);
    };
    const span = (u0: number, v0: number, u1: number, v1: number, hole?: [number, number, number, number]) => {
      const [ax, az] = at(u0, v0), [bx, bz] = at(u1, v1), hs: Hole[] = [];
      if (hole) {
        const [cx, cz] = at(hole[0], hole[1]), [dx, dz] = at(hole[2], hole[3]);
        hs.push({ x0: Math.min(cx, dx), x1: Math.max(cx, dx), z0: Math.min(cz, dz), z1: Math.max(cz, dz) });
      }
      m.slab(Math.min(ax, bx), Math.max(ax, bx), Math.min(az, bz), Math.max(az, bz), y - T, y, 'plank', 'wood', hs, 0, { fixed: true });
    };
    const over = opts.stilts !== false;
    span(-q, -q, q, q, over ? [0.4, -0.6, 1.8, 0.8] : undefined);
    if (over) box(0.4, -0.6, 1.8, 0.8, y - 0.1, y - 0.02, 'glass', 0, { role: 'deco', breaks: 'glass' });
    span(-q, -q - 1.6, q, -q); // veranda
    span(-1.5, q, 1.5, q + 1.3); // landing behind
    const PEN = BoxFlag.PENETRABLE;
    /** A wall along u (at v) or along v (at u), with doors and windows. */
    const wallU = (v: number, open: Opening[]) => pieces(-q, q, open, (a, b, y0, y1) => box(a, v - t / 2, b, v + t / 2, y0, y1, 'bamboo', PEN, { role: 'wall' }));
    const wallV = (u: number, open: Opening[]) => pieces(-q, q, open, (a, b, y0, y1) => box(u - t / 2, a, u + t / 2, b, y0, y1, 'bamboo', PEN, { role: 'wall' }));
    const pieces = (a0: number, a1: number, open: Opening[], put: (a: number, b: number, y0: number, y1: number) => void) => {
      let c = a0;
      for (const p of open) {
        if (p.a > c) put(c, p.a, y, y + wall);
        if (p.y0) put(p.a, p.b, y, y + p.y0);
        put(p.a, p.b, y + (p.y1 ?? 2.15), y + wall);
        c = p.b;
      }
      if (c < a1) put(c, a1, y, y + wall);
    };
    wallU(-q, [{ a: -1.9, b: -0.5 }, { a: 0.5, b: 2.2, y0: 0.85 }]);
    wallU(q, [{ a: -0.8, b: 0.6 }]);
    wallV(-q, [{ a: -1.1, b: 1.1, y0: 1, y1: 2 }]);
    wallV(q, [{ a: -1.1, b: 1.1, y0: 1, y1: 2 }]);
    // corner posts, those of the veranda, and what they stand on
    for (const [u, v] of [[-q, -q], [q, -q], [-q, q], [q, q], [-q + 0.1, -q - 1.45], [q - 0.1, -q - 1.45]] as const) {
      const [px, pz] = at(u, v);
      m.box(px - PILE, y, pz - PILE, px + PILE, y + wall + 0.1, pz + PILE, 'pile', 'wood', 0, { fixed: true, role: 'cover' });
      if (over) pile(px, pz, y - T);
    }
    if (over) for (const [u, v] of [[0, 0], [-1.35, q + 1.1], [1.35, q + 1.1]] as const) pile(...at(u, v), y - T);
    // rails at the ends of the veranda and beside the landing
    const railing = (u0: number, v0: number, u1: number, v1: number) => {
      const [ax, az] = at(u0, v0), [bx, bz] = at(u1, v1);
      m.rail(ax, az, bx, bz, y, 0.95);
    };
    railing(-q, -q - 1.55, -q, -q - 0.15);
    railing(q, -q - 1.55, q, -q - 0.15);
    railing(-1.5, q + 0.1, -1.5, q + 1.25);
    railing(1.5, q + 0.1, 1.5, q + 1.25);
    // the roof
    const turn = f === '+x' ? -Math.PI / 2 : f === '-x' ? Math.PI / 2 : f === '+z' ? Math.PI : 0;
    const [rx, rz] = at(0, -0.5);
    m.prop('lagoon_roof', rx, y + wall, rz, turn);
    box(-3.4, -4.6, 3.4, 3.4, y + wall + 0.05, y + wall + 0.35, 'invisible', PEN | BoxFlag.NO_WALK, { fixed: true });
    box(-2, -2.6, 2, 1.8, y + wall + 0.35, y + wall + 1.6, 'invisible', PEN | BoxFlag.NO_WALK, { fixed: true });
    const back: Dir = ({ '+x': '+x', '-x': '-x', '+z': '+z', '-z': '-z' } as const)[f];
    if (over) {
      const [lx, lz] = at(0, q + 1.3);
      climb(lx, lz, back);
    }
    const [lx, lz] = at(0, 0), [vx, vz] = at(-0.0, -q - 0.7);
    m.light({ kind: 'point', pos: { x: lx, y: y + 2.3, z: lz }, color: '#ffcf96', intensity: 0.7, range: 7, fixture: 'none' });
    m.prop('lagoon_lamp', lx, y + 2.3, lz);
    m.light({ kind: 'point', pos: { x: vx, y: y + 2.1, z: vz }, color: '#ffc27e', intensity: 0.45, range: 6, fixture: 'none' });
    m.prop('lagoon_lamp', vx, y + 2.1, vz, 0, false, 0.7);
    const [zx0, zz0] = at(-q, -q), [zx1, zz1] = at(q, q);
    m.zone(name, Math.min(zx0, zx1), y - 0.1, Math.min(zz0, zz1), Math.max(zx0, zx1), y + 3.6, Math.max(zz0, zz1), 'room', true);
  };
  const IN = RX + H + 1.6 + 2.8;
  bungalow(-IN, 6.4, '+x', 'Bungalow 1');
  bungalow(-IN, -6.4, '+x', 'Bungalow 2');
  bungalow(IN, -6.4, '-x', 'Bungalow 3');
  bungalow(IN, 6.4, '-x', 'Bungalow 4');
  bungalow(-6.1, RZ + H + 1.6 + 2.8, '-z', 'Bungalow 5');
  bungalow(6.6, RZ + H + 1.6 + 2.8, '-z', 'Bungalow 6');
  bungalow(NE + H + 1.6 + 2.8, 21.4, '-x', 'Bungalow 7');
  bungalow(-40, 21, '-z', 'Bungalow 8');
  bungalow(-41, -25, '+x', 'Garden Bungalow', { stilts: false });
  bungalow(-37, -35.4, '+x', 'Garden Bungalow', { stilts: false });

  // ladders from the sand up to the ring
  for (const [x, z, f] of [[-RX + H, 5, '-x'], [RX - H, -5, '+x'], [-9, -RZ + H, '-z'], [10, RZ - H, '+z'], [-4, -RZ - H, '+z'], [H, 23, '-x'], [NE - H, 25, '+x']] as [number, number, Dir][]) climb(x, z, f);

  // what stands on the jetties: screens of bamboo, planters, crates
  const screen = (x0: number, z0: number, x1: number, z1: number, h = 1.7) => m.box(Math.min(x0, x1), D, Math.min(z0, z1), Math.max(x0, x1), D + h, Math.max(z0, z1), 'bamboo', 'wood', BoxFlag.PENETRABLE, { role: 'cover' });
  screen(-12.4, -RZ - H, -12.3, -RZ + 0.1);
  screen(12.3, -RZ - 0.1, 12.4, -RZ + H);
  screen(-12.4, RZ - 0.1, -12.3, RZ + H);
  screen(4.2, RZ - H, 4.3, RZ + 0.1);
  screen(-RX - 0.1, 0.9 + 2, -RX + H, 1 + 2);
  screen(RX - H, -3.0, RX + 0.1, -2.9);
  screen(-H, 24.0, 0.1, 24.1);
  screen(NE - H, 16.4, NE + 0.1, 16.5, 2.1);
  screen(-0.1, 20.4, H, 20.5, 2.1);
  screen(CAVE_X - 1.2, 16.4, CAVE_X + 0.1, 16.5, 2.1);
  screen(-H, -14.6, 0.1, -14.5, 2.1);
  screen(SE - 0.1, -15.6, SE + H, -15.5, 2.1);
  screen(SW - H, -14.6, SW + 0.1, -14.5, 2.1);
  // screens with a gap in the middle on the long sides of the ring
  for (const [x, z] of [[-9.4, -RZ - H], [6.4, -RZ - H], [-8.2, RZ + 0.1], [9.6, RZ + 0.1]] as const) screen(x, z, x + 0.1, z + 1.2, 2.1);
  const planter = (x: number, z: number, sx = 1.4, sz = 0.6, y = D) => {
    m.box(x - sx / 2, y, z - sz / 2, x + sx / 2, y + 0.75, z + sz / 2, 'coral', 'concrete', 0, { role: 'cover' });
    m.prop(sx > sz ? 'lagoon_hedge' : 'lagoon_hedge', x, y + 0.72, z, sx > sz ? 0 : Math.PI / 2, false, Math.max(sx, sz) / 1.4);
  };
  planter(-5.2, 4.2, 1.6, 0.6);
  planter(5.2, -4.2, 1.6, 0.6);
  planter(4.3, 4.6, 0.6, 1.6);
  planter(-4.3, -4.6, 0.6, 1.6);

  // ------------------------------------------------------------------ the pool, and the hotel behind it
  const slab = (x0: number, x1: number, z0: number, z1: number, vis: VisualMat, holes: Hole[] = [], extra: Partial<MapBox> = {}) => m.slab(x0, x1, z0, z1, D - 0.35, D, vis, 'tile', holes, 0, { fixed: true, ...extra });
  const POOL = { x0: 3, x1: 19, z0: -25.6, z1: -20.6 };
  slab(-9, 27, -28, -18.4, 'terrazzo', [POOL]);
  slab(-10, 30, -41, -28, 'terrazzo');
  m.box(POOL.x0, D - 1.45, POOL.z0, POOL.x1, D - 1.1, POOL.z1, 'floor_white', 'tile', 0, { fixed: true, profile: 'walkable' });
  for (const [a, b, c, d] of [[POOL.x0 - 0.24, POOL.x0 + 0.01, POOL.z0, POOL.z1], [POOL.x1 - 0.01, POOL.x1 + 0.24, POOL.z0, POOL.z1], [POOL.x0, POOL.x1, POOL.z0 - 0.25, POOL.z0], [POOL.x0, POOL.x1, POOL.z1, POOL.z1 + 0.25]] as const) m.box(a, D - 1.45, c, b, D - 0.005, d, 'floor_white', 'tile', 0, { fixed: true });
  for (const [x, s] of [[POOL.x0, 1], [POOL.x1, -1]] as const) for (let k = 0; k < 4; k++) m.box(Math.min(x + s * k * 0.4, x + s * (k + 1) * 0.4), D - 1.1, -24.6, Math.max(x + s * k * 0.4, x + s * (k + 1) * 0.4), D - 0.22 * (k + 1), -21.6, 'floor_white', 'tile', 0, { fixed: true, role: 'stairs' });
  // steps from the pool's edge down to the beach where no jetty leads
  for (const x of [-6, 9, 24]) m.box(x - 1.5, 1.2, -18.4, x + 1.5, D - 0.16, -17.9, 'terrazzo', 'tile', 0, { fixed: true, role: 'stairs' });

  const P = 0.18, LID = UP - 0.3;
  const wx = (x0: number, x1: number, z: number, y0: number, y1: number, south: VisualMat, north: VisualMat, open: Opening[] = [], t = P, extra: Partial<MapBox> = {}) =>
    m.wallX(x0, x1, z, t, y0, y1, 'plaster', open, 'concrete', 0, { faces: { '-z': south, '+z': north } as Partial<Record<Face, VisualMat>>, breaks: 'plaster', tint: SAND, ...extra });
  const wz = (z0: number, z1: number, x: number, y0: number, y1: number, west: VisualMat, east: VisualMat, open: Opening[] = [], t = P, extra: Partial<MapBox> = {}) =>
    m.wallZ(z0, z1, x, t, y0, y1, 'plaster', open, 'concrete', 0, { faces: { '-x': west, '+x': east } as Partial<Record<Face, VisualMat>>, breaks: 'plaster', tint: SAND, ...extra });
  const shell: Partial<MapBox> = { breaks: undefined, fixed: true, tint: WARM };
  const door = (at: number, w = 1.3, h = 2.2): Opening => ({ a: at - w / 2, b: at + w / 2, y1: D + h });
  const upDoor = (at: number, w = 1.3): Opening => ({ a: at - w / 2, b: at + w / 2, y1: UP + 2.2 });
  const win = (a: number, b: number, y0: number, y1: number): Opening => ({ a, b, y0, y1 });
  // ground floor: lobby, restaurant, kitchen; the front open to the arcade
  wx(-10, 30, -41, D, LID, 'coral', 'plaster', [door(-6, 1.6), door(11.6), door(24)], W, shell);
  wx(-10, 4, -30.4, D, LID, 'plaster', 'coral', [{ a: -7.4, b: -1, y1: D + 2.6 }], W, shell);
  wx(4, 19, -30.4, D, LID, 'plaster', 'coral', [{ a: 5.2, b: 7.8, y1: D + 2.5 }, win(8.6, 14.4, D + 0.9, D + 2.5), { a: 15.2, b: 17.8, y1: D + 2.5 }], W, shell);
  wx(19, 30, -30.4, D, LID, 'floor_white', 'coral', [win(21, 23.4, D + 1.1, D + 2.4), door(27)], W, shell);
  wz(-41, -30.4, -10, D, LID, 'coral', 'plaster', [door(-34.6, 1.8, 2.4)], W, shell);
  wz(-41, -30.4, 30, D, LID, 'floor_white', 'coral', [door(-32.6, 1.4)], W, shell);
  wz(-41, -30.4, 4, D, LID, 'plaster', 'plaster', [door(-33, 1.8)]);
  wz(-41, -30.4, 19, D, LID, 'plaster', 'floor_white', [door(-38.6), door(-32.2)]);
  // upper floor: lounge, corridor, three suites with doors to the terrace
  const stair: Hole = { x0: 1, x1: 3, z0: -39.6, z1: -34.9 };
  m.stairs(2, -34.9, D, UP, '-z', 2, 4.7, 'terrazzo', 'tile');
  m.slab(-10, 30, -41, -30.4, LID, UP, 'floor_wood', 'wood', [stair], 0, { breaks: 'concrete', faces: { '-y': 'plaster' }, tint: SAND });
  m.slab(-10, 30, -30.4, -27, LID, UP, 'terrazzo', 'tile', [], 0, { breaks: 'concrete', faces: { '-y': 'plaster' }, tint: SAND });
  m.rail(3.07, stair.z0, 3.07, stair.z1, UP);
  m.rail(0.93, stair.z0, 0.93, stair.z1, UP);
  m.rail(stair.x0, stair.z1 + 0.07, stair.x1, stair.z1 + 0.07, UP);
  wx(-10, 30, -41, UP, TOP, 'coral', 'plaster', [win(-8, -5.4, UP + 0.9, UP + 2.4), win(6, 8, UP + 1, UP + 2.3), win(18, 20, UP + 1, UP + 2.3), win(27, 29, UP + 1, UP + 2.3)], W, shell);
  wx(-10, 4, -30.4, UP, TOP, 'plaster', 'coral', [{ a: -8, b: -5, y1: UP + 2.4 }, win(-3.4, 1.6, UP + 0.9, UP + 2.4)], W, shell);
  for (const [a, b] of [[4, 12.6], [12.6, 21.2], [21.2, 30]] as const) wx(a, b, -30.4, UP, TOP, 'plaster', 'coral', [{ a: a + 1.4, b: a + 3.4, y1: UP + 2.3 }, win(a + 4.4, b - 1.2, UP + 0.9, UP + 2.4)], W, shell);
  wz(-41, -30.4, -10, UP, TOP, 'coral', 'plaster', [win(-38, -34, UP + 0.9, UP + 2.4)], W, shell);
  wz(-41, -30.4, 30, UP, TOP, 'plaster', 'coral', [door(-39.6, 1.3)].map((q) => ({ ...q, y1: UP + 2.2 })), W, shell);
  wx(4, 30, -38.2, UP, TOP, 'plaster', 'plaster', [upDoor(10.6), upDoor(15), upDoor(23.6)]);
  wz(-38.2, -30.4, 4, UP, TOP, 'plaster', 'plaster', [upDoor(-33)]);
  wz(-38.2, -30.4, 12.6, UP, TOP, 'plaster', 'plaster', [upDoor(-36.4)]);
  wz(-38.2, -30.4, 21.2, UP, TOP, 'plaster', 'plaster');
  m.slab(-10.4, 30.4, -41.4, -30, TOP, TOP + 0.3, 'concrete', 'concrete', [], 0, { fixed: true, faces: { '-y': 'plaster' }, tint: SAND });
  m.prop('lagoon_roof_hotel', 10, TOP + 0.3, -35.7);
  // columns of the arcade, rail of the terrace, stairs outside: from the pool, and from the service yard
  for (const x of [-9.7, -4, 1.6, 7.4, 13, 18.6, 24.2, 29.7]) m.box(x - 0.19, D, -27.55, x + 0.19, LID, -27.17, 'coral', 'concrete', 0, { fixed: true, role: 'cover' });
  m.rail(-10, -27.08, 22.6, -27.08, UP);
  m.rail(25.4, -27.08, 30, -27.08, UP);
  m.rail(-9.93, -30.3, -9.93, -27, UP);
  m.rail(29.93, -30.3, 29.93, -27, UP);
  m.stairs(24, -21.8, D, UP, '-z', 2.4, 5.2, 'terrazzo', 'tile');
  for (const x of [22.75, 25.25]) m.rail(x, -27, x, -24.4, UP - 1.7, 0.01);
  m.stairs(31.2, -34.2, D - 0.12, UP, '-z', 1.8, 4.8, 'grate', 'grate');
  m.box(30.1, UP - 0.1, -40.6, 32.1, UP, -39, 'grate', 'grate', BoxFlag.SHOOT_THROUGH, { profile: 'walkable' });
  m.rail(32.1, -40.6, 32.1, -39, UP);
  m.rail(30.1, -40.65, 32.1, -40.65, UP);
  for (const [x, z] of [[32, -40.5], [32, -39.1]] as const) m.box(x - 0.06, land(x, z) - 0.2, z - 0.06, x + 0.06, UP - 0.1, z + 0.06, 'steel_dark', 'metal', 0, { fixed: true });
  // bar in the restaurant, desk in the lobby
  counter(9.4, -39.6, 16.4, -38.9);
  counter(9.4, -38.9, 10, -37.6);
  counter(-9.0, -39.4, -8.3, -36.2);
  // partitions between the tables: nobody looks from the road through the whole house over the lagoon
  m.box(9.4, D, -36.4, 17.4, LID, -36.28, 'bamboo', 'wood', BoxFlag.PENETRABLE, { role: 'cover' });
  m.box(5.2, D, -37.6, 8.4, LID, -37.48, 'bamboo', 'wood', BoxFlag.PENETRABLE, { role: 'cover' });

  // ------------------------------------------------------------------ beach bar, lifeguard, garden
  const BAR = { x0: -28, x1: -17, z0: -27, z1: -19.4 };
  slab(BAR.x0, BAR.x1, BAR.z0, BAR.z1, 'plank', [], {});
  counter(-25.4, -25.6, -19.6, -25);
  counter(-25.4, -25, -24.8, -22.8);
  counter(-20.2, -25, -19.6, -22.8);
  for (const x of [-27.6, -22.5, -17.4]) for (const z of [-26.6, -19.8]) m.box(x - 0.13, D, z - 0.13, x + 0.13, D + 2.6, z + 0.13, 'pile', 'wood', 0, { fixed: true, role: 'cover' });
  m.prop('lagoon_roof_bar', -22.5, D + 2.6, -23.2);
  m.box(-28.4, D + 2.65, -27.4, -16.6, D + 2.95, -19, 'invisible', 'wood', BoxFlag.PENETRABLE | BoxFlag.NO_WALK, { fixed: true });
  m.box(-25.4, D + 2.95, -25.2, -19.6, D + 4.2, -21.2, 'invisible', 'wood', BoxFlag.PENETRABLE | BoxFlag.NO_WALK, { fixed: true });
  m.box(-26.6, D, -26.75, -18.4, D + 2.1, -26.6, 'bamboo', 'wood', BoxFlag.PENETRABLE, { role: 'wall' });
  // the lifeguard's tower with the clock of the tide
  const LG = { x: -31, z: -13.6, y: 4.5 };
  m.box(LG.x - 1.3, LG.y - 0.16, LG.z - 1.3, LG.x + 1.3, LG.y, LG.z + 1.3, 'plank', 'wood', 0, { fixed: true, profile: 'walkable' });
  for (const a of [-1, 1]) for (const b of [-1, 1]) m.box(LG.x + a * 1.15 - 0.1, land(LG.x, LG.z) - 0.6, LG.z + b * 1.15 - 0.1, LG.x + a * 1.15 + 0.1, LG.y + 2.2, LG.z + b * 1.15 + 0.1, 'pile', 'wood', 0, { fixed: true, role: 'cover' });
  m.box(LG.x - 1.5, LG.y + 2.2, LG.z - 1.5, LG.x + 1.5, LG.y + 2.32, LG.z + 1.5, 'plank', 'wood', BoxFlag.PENETRABLE, { fixed: true });
  m.box(LG.x - 1.3, LG.y, LG.z + 1.2, LG.x + 1.3, LG.y + 0.95, LG.z + 1.3, 'plank', 'wood', BoxFlag.PENETRABLE, { role: 'cover' });
  m.box(LG.x - 1.3, LG.y, LG.z - 1.2, LG.x - 1.2, LG.y + 0.95, LG.z + 1.2, 'plank', 'wood', BoxFlag.PENETRABLE, { role: 'cover' });
  m.prop('lagoon_dial', LG.x, LG.y - 0.86, LG.z + 1.4);
  m.ladder(LG.x + 0.4, LG.z - 1.3, land(LG.x, LG.z - 1.7), LG.y, '+z', 0.6);
  const lowWall = (x0: number, z0: number, x1: number, z1: number, h = 0.95) => m.box(x0, land((x0 + x1) / 2, (z0 + z1) / 2) - 0.4, z0, x1, D + h, z1, 'coral', 'concrete', 0, { fixed: true, role: 'cover' });
  lowWall(-33.4, -21.5, -30.6, -21.1);
  lowWall(-32, -31, -31.6, -27.6);
  lowWall(-24, -33.2, -19, -32.8);
  lowWall(-14.6, -23.6, -14.2, -20);
  lowWall(-13.4, -40, -13, -36.4, 1.2);
  lowWall(34.4, -33.2, 48.8, -32.8, 1.9); // the service yard ends here

  // ------------------------------------------------------------------ the rock and its cave
  const rock = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number) => m.box(x0, y0, z0, x1, y1, z1, 'rock', 'concrete', 0, { fixed: true });
  const B = -2, RT = ROCK, IT = 6.4;
  rock(-34, -16.6, B, RT, 22, 25); // south wall, left of the mouth
  rock(-16.6, -9.8, 5.4, RT, 22, 25); // over it
  rock(-9.8, -3.4, B, RT, 23.2, 25);
  rock(-34, -30, B, RT, 25, 28);
  rock(-34, -30, 2.3, RT, 28, 30.8); // over the lower passage
  rock(-34, -30, B, RT, 30.8, 43);
  rock(-30, -3.4, B, RT, 40, 43);
  rock(-6.6, -3.4, B, D - T, 25, 40);
  rock(-6.6, -3.4, D - T, RT, 25, 26.2);
  rock(-6.6, -3.4, 4.6, RT, 26.2, 28.6); // over the way through
  rock(-6.6, -3.4, D - T, RT, 28.6, 40);
  m.prop('lagoon_rock', 0, 0, 0); // what one sees of all this (blender/generators/lagoon.py)
  // roof with a hole to the sky and the shaft
  m.slab(-30, -6.6, 25, 40, IT, RT, 'rock', 'concrete', [{ x0: -22, x1: -17.6, z0: 28.6, z1: 32.4 }, { x0: -28.6, x1: -27.2, z0: 38.6, z1: 40 }], 0, { fixed: true });
  // what stands up on top of it
  for (const [x, z, sx, sz, h] of [[-31.2, 23.2, 5.6, 2.2, 1.5], [-24.6, 23.1, 3.6, 1.8, 1.4], [-7, 24.2, 5, 1.6, 1.5], [-15.4, 23, 4.4, 1.6, 1.2], [-32.4, 33, 2.6, 4.4, 1.7], [-13, 34, 3.4, 2.6, 1.2], [-24, 36.6, 2.6, 2.2, 1], [-16.6, 41.6, 6.4, 2, 1.8], [-7, 41.4, 3, 2.2, 1.2]] as const) m.box(x - sx / 2, RT - 0.3, z - sz / 2, x + sx / 2, RT + h, z + sz / 2, 'rock', 'concrete', 0, { fixed: true, role: 'cover' });
  // the old tide station: a floor of concrete that stays dry, steps down to the pool
  m.box(-30, B, 34.5, -6.6, D, 40, 'concrete', 'concrete', 0, { fixed: true, profile: 'walkable' });
  m.stairs(-24.4, 30.9, -0.55, D, '+z', 1.8, 3.6, 'concrete', 'concrete');
  m.rail(-30, 34.57, -25.4, 34.57, D);
  m.rail(-23.4, 34.57, CAVE_X - 1.3, 34.57, D);
  m.rail(CAVE_X + 1.3, 34.57, -6.6, 34.57, D);
  m.ladder(-27.9, 40, D, RT, '+z', 0.7);
  // stairs in the open, from the quay up onto the rock
  m.stairs(-2.3, 32.2, D, RT, '+z', 2, 7.4, 'concrete', 'concrete');
  rock(-3.4, -1.3, B, RT, 39.6, 43);
  m.rail(-1.25, 39.6, -1.25, 42.9, RT);

  // ------------------------------------------------------------------ the marina
  const quay: Partial<MapBox> = { fixed: true };
  m.slab(-3.4, 47, 31, 46, D - 0.35, D, 'concrete', 'concrete', [], 0, quay);
  m.box(-1.3, B, 31, 47, D - 0.35, 31.5, 'concrete', 'concrete', 0, quay);
  m.box(-3.4, B, 31, -1.3, D - 0.35, 31.5, 'concrete', 'concrete', 0, quay);
  for (const x of [5, 10, 15, 25, 30, 35]) m.box(x - 0.15, B, 30.8, x + 0.15, D + 0.05, 31, 'rubber', 'rubber', 0, LOOK);
  m.stairs(38.6, 27.2, land(38.6, 26.8), D, '+z', 2.6, 3.8, 'concrete', 'concrete');
  climb(10.6, 31, '+z');
  climb(28, 31, '+z');
  // the boathouse: open to the water, a loft over its back half
  const BH = { x0: 23, x1: 36, z0: 35.6, z1: 43.6, lid: 7.6 };
  const board: Partial<MapBox> = { breaks: 'wood' };
  m.wallX(BH.x0, BH.x1, BH.z0, 0.16, D, BH.lid, 'planking', [{ a: 26.6, b: 32.4, y1: D + 3.2 }, win(33.6, 35, D + 1, D + 2.1)], 'wood', BoxFlag.PENETRABLE, board);
  m.wallX(BH.x0, BH.x1, BH.z1, 0.16, D, BH.lid, 'planking', [door(27)], 'wood', BoxFlag.PENETRABLE, board);
  m.wallZ(BH.z0, BH.z1, BH.x0, 0.16, D, BH.lid, 'planking', [door(37.4, 1.4)], 'wood', BoxFlag.PENETRABLE, board);
  m.wallZ(BH.z0, BH.z1, BH.x1, 0.16, D, BH.lid, 'planking', [door(41.6, 1.4)], 'wood', BoxFlag.PENETRABLE, board);
  for (const x of [BH.x0, BH.x1]) for (const z of [BH.z0, BH.z1]) m.box(x - 0.14, D, z - 0.14, x + 0.14, BH.lid, z + 0.14, 'pile', 'wood', 0, { fixed: true });
  m.slab(BH.x0, BH.x1, 39.6, BH.z1, 4.8, 5, 'plank', 'wood', [{ x0: 33.6, x1: 34.8, z0: 39.6, z1: 40.8 }], 0, { fixed: true });
  m.ladder(34.2, 40.8, D, 5, '+z', 0.7);
  m.rail(BH.x0, 39.66, 33.5, 39.66, 5);
  m.rail(34.9, 39.66, BH.x1, 39.66, 5);
  m.box(BH.x0 - 0.4, BH.lid, BH.z0 - 0.5, BH.x1 + 0.4, BH.lid + 0.15, BH.z1 + 0.4, 'corrugated', 'metal', 0, { fixed: true });
  for (const x of [26.4, 32.8]) m.box(x - 0.13, D, 39.5, x + 0.13, 4.8, 39.76, 'pile', 'wood', 0, { fixed: true, role: 'cover' });
  // the harbour office
  const OF = { x0: 4, x1: 13.4, z0: 37.4, z1: 43.4, lid: 5.2 };
  wx(OF.x0, OF.x1, OF.z0, D, OF.lid, 'coral', 'plaster', [door(6), win(8.2, 12.2, D + 1, D + 2.4)], W, shell);
  wx(OF.x0, OF.x1, OF.z1, D, OF.lid, 'plaster', 'coral', [door(11.4)], W, shell);
  wz(OF.z0, OF.z1, OF.x0, D, OF.lid, 'coral', 'plaster', [win(39, 41.4, D + 1, D + 2.4)], W, shell);
  wz(OF.z0, OF.z1, OF.x1, D, OF.lid, 'plaster', 'coral', [door(39.6)], W, shell);
  m.slab(OF.x0 - 0.3, OF.x1 + 0.3, OF.z0 - 0.3, OF.z1 + 0.3, OF.lid, OF.lid + 0.25, 'concrete', 'concrete', [], 0, { fixed: true, faces: { '-y': 'plaster' }, tint: SAND });
  counter(6.8, 39.8, 10, 40.4);

  // ------------------------------------------------------------------ mangroves
  const trees: [number, number, number][] = [];
  for (let z = -22; z <= 27; z += 3.3) for (const s of [-1, 1]) {
    const k = Math.sin(z * 12.9 + s * 78.2) * 43758.5453, r = k - Math.floor(k), k2 = Math.sin(z * 39.3 + s * 11.1) * 24634.6345, r2 = k2 - Math.floor(k2);
    trees.push([pathX(z) + s * (2.7 + 1.9 * r), z + 1.6 * r2, r]);
    if (r2 > 0.35) trees.push([pathX(z) + s * (6.2 + 2.4 * r2), z + 1.5 * r, r2]);
  }
  for (const [x, z, r] of trees) {
    if (Math.hypot(x - 38.6, z - 27) < 3 || x < 31.5 || (x < 34 && z > 15)) continue;
    const y = land(x, z), k = 0.85 + 0.4 * r;
    m.prop(r > 0.5 ? 'mangrove1' : 'mangrove2', x, y - 0.1, z, r * 6.28, false, k);
    m.box(x - 0.5 * k, y - 0.3, z - 0.5 * k, x + 0.5 * k, y + 1.15 * k, z + 0.5 * k, 'invisible', 'wood', BoxFlag.PENETRABLE | BoxFlag.NO_WALK, { fixed: true, role: 'cover' });
    m.box(x - 0.17, y + 1.15 * k, z - 0.17, x + 0.17, y + 4 * k, z + 0.17, 'invisible', 'wood', BoxFlag.NO_WALK, { fixed: true, role: 'cover' });
  }
  // palms
  const palm = (x: number, z: number, i: number, k = 1) => {
    const y = land(x, z);
    m.prop(`palm${1 + (i % 3)}`, x, y - 0.12, z, i * 1.9, false, k);
    m.box(x - 0.19, y - 0.3, z - 0.19, x + 0.19, y + 3.4, z + 0.19, 'invisible', 'wood', BoxFlag.NO_WALK, { fixed: true, role: 'cover' });
  };
  ([[-12, -17.2], [-15.6, -29], [-26.6, -30.4], [-29.4, -24.4], [-33.6, -18.4], [-45.6, -20], [-46, -30.6], [-31, -38], [-24, -38.6], [-18, -36.4], [-44.6, -39], [-14.6, -43], [4, -16.8], [14.4, -16.6], [21, -16.4], [29.4, -20.6], [33.4, -26.6], [37, -31], [42, -35], [36.6, -40.4], [44, -27.6], [0.6, -43.6], [20, -43.4]] as const).forEach(([x, z], i) => palm(x, z, i, 0.88 + ((i * 7) % 5) * 0.07));
  /** Sea grape: thick leaves a man cannot see through, a bullet can. */
  const hedge = (x0: number, z0: number, x1: number, z1: number, h = 2.1) => {
    const y = Math.min(land(x0, z0), land(x1, z1)), alongX = x1 - x0 > z1 - z0, L = alongX ? x1 - x0 : z1 - z0, n = Math.max(1, Math.round(L / 2));
    m.box(x0, y - 0.3, z0, x1, y + h, z1, 'invisible', 'grass', BoxFlag.PENETRABLE | BoxFlag.NO_WALK, { fixed: true, role: 'cover' });
    for (let i = 0; i < n; i++) {
      const k = (i + 0.5) / n, x = alongX ? x0 + L * k : (x0 + x1) / 2, z = alongX ? (z0 + z1) / 2 : z0 + L * k;
      m.prop('seagrape', x, land(x, z) - 0.05, z, (alongX ? 0 : Math.PI / 2) + (i % 2) * Math.PI, false, h / 2.1);
    }
  };
  for (const [a, b, c, d] of [[-47.6, -21.4, -43.4, -20.2], [-39.4, -20.4, -36, -19.2], [-29.6, -20.6, -28.4, -17], [-16.2, -18.6, -14.6, -17.4], [-45.6, -31.4, -40.4, -30.2], [-31, -37, -29.8, -32.4], [-26.4, -37, -21, -35.8], [-15.8, -36, -14.6, -31.6], [-9.4, -17.8, -7.8, -16.6], [3.4, -17.8, 6.6, -16.6], [15.6, -17.8, 19.4, -16.6], [27.6, -23.4, 28.8, -19.2], [30.6, -27.8, 34.4, -26.6], [38, -29.6, 43, -28.4], [28.4, -18.6, 32.4, -17.4], [40.2, -36.8, 41.4, -33.2]] as const) hedge(a, b, c, d);
  // parasols: a post to stand behind, and shade
  for (const [x, z, y] of [[-21.5, -16.2], [7.3, -14.7], [18.4, -15.6], [27, -16.8], [-34.6, -24.4], [-3.7, -24.1, D], [6.6, -26.6, D], [13.6, -26.6, D], [21.8, -25.2, D]] as [number, number, number?][]) {
    const f = y ?? land(x, z);
    m.box(x - 0.09, f - 0.3, z - 0.09, x + 0.09, f + 2.35, z + 0.09, 'pile', 'wood', 0, { role: 'cover' });
    m.prop('lagoon_parasol', x, f, z, x);
  }
  // boulders of the reef, by the rock and on the bank
  const stone = (x: number, z: number, k: number, i: number, sink = 0.25) => {
    const y = land(x, z) - sink * k;
    m.prop(`lagoon_stone${1 + (i % 3)}`, x, y, z, i * 2.3, false, k);
    m.box(x - 0.62 * k, y, z - 0.62 * k, x + 0.62 * k, y + 1.05 * k, z + 0.62 * k, 'invisible', 'concrete', 0, { fixed: true, role: 'cover' });
  };
  ([[-31, 17.6, 1.3], [-27.4, 20.4, 1.5], [-23.6, 17.8, 1.1], [-19.4, 19.6, 1.4], [-34.6, 21.4, 1.3], [-37.6, 32.6, 1.6], [-44.6, 9, 1.4], [-37.6, 3.6, 2], [-42, -3.4, 2.1], [-36.6, -9.6, 1.9], [-41.4, 12.4, 2], [-33, 9.4, 1.8], [-32.6, -6, 1.7], [30.4, 18, 1.8], [-6.4, -13.6, 1.4], [6, 8.4, 1.3], [-12, 4.6, 1.3], [12.4, -5, 1.2], [11.6, 5.4, 1.5], [-11.4, -5.6, 1.1], [29.4, 13.4, 1.4], [30.6, 0, 1.3], [31.4, -13, 1.2], [14, 23.6, 1.1], [-32.6, 1.2, 1.5]] as const).forEach(([x, z, k], i) => stone(x, z, k, i));

  // ------------------------------------------------------------------ where the lagoon ends
  const wall = (x0: number, z0: number, x1: number, z1: number) => m.box(x0, -6, z0, x1, 16, z1, 'invisible', 'metal', FENCE);
  wall(-49.4, -46, -49, 46);
  wall(48.6, -46, 49, 46);
  wall(-49, -45.4, 49, -45);
  wall(-3.4, 45.4, 49, 45.8);
  wall(-49, 36.6, -34, 37);
  wall(-34, 43, -3, 43.4);

  // ------------------------------------------------------------------ lamps
  const lantern = (x: number, z: number, y: number = D, k = 0.5) => {
    m.prop('lagoon_lantern', x, y, z);
    m.light({ kind: 'point', pos: { x, y: y + 1.02, z }, color: '#ffb969', intensity: k, range: 7.5, fixture: 'none' });
  };
  for (const [x, z] of [[SW - 1, -17.6], [SE + 1, -17.6], [-1, -17.6], [-RX - 1.1, -RZ - 1.1], [RX + 1.1, -RZ - 1.1], [RX + 1.1, RZ + 1.1], [-RX - 1.1, RZ + 1.1], [-8, -RZ + 1.1], [8, -RZ - 1.1], [-RX + 1.1, 0 - 1.7], [RX - 1.1, 1.7], [-1.1, 19.4], [1.1, 28.6], [NE + 1.1, 27], [CAVE_X - 1, 17.6], [CAVE_X + 1, 22.6], [-12.4, -20.4], [-16.4, -31], [-30, -35]] as const) lantern(x, z, land(x, z) > 1.5 && z < -18.8 ? land(x, z) : D);
  const lamp = (x: number, y: number, z: number, color: string, intensity: number, range: number, fixture: 'opal' | 'bulkhead' | 'hanging' | 'none' = 'opal') => m.light({ kind: 'point', pos: { x, y, z }, color, intensity, range, fixture });
  const WARMTH = '#ffd3a0';
  for (const [x, z] of [[-6.5, -38], [-6.5, -33], [7.4, -34], [14, -34]] as const) lamp(x, LID - 0.12, z, WARMTH, 0.85, 9);
  for (const [x, z] of [[22.6, -34], [27, -38]] as const) lamp(x, LID - 0.12, z, '#f4f1e6', 0.8, 8.5);
  for (const x of [-6.8, 4.6, 16, 27]) lamp(x, LID - 0.1, -28.8, WARMTH, 0.5, 7);
  for (const [x, z] of [[-5, -36], [8.4, -34.4], [17, -34.4], [25.6, -34.4], [9, -39.6], [20, -39.6]] as const) lamp(x, TOP - 0.12, z, WARMTH, 0.75, 8.5);
  for (const [x, z] of [[-24.6, -23.6], [-20.4, -23.6]] as const) (lamp(x, D + 2.35, z, '#ffb869', 0.7, 8, 'none'), m.prop('lagoon_lamp', x, D + 2.35, z));
  for (const [x, z] of [[-3, 0], [3, 0]] as const) (lamp(x, D + 2.45, z, '#ffb869', 0.75, 8.5, 'none'), m.prop('lagoon_lamp', x, D + 2.45, z));
  for (const [x, z] of [[-27, 37], [-18, 37], [-9.6, 37]] as const) lamp(x, IT - 1.4, z, '#ffe2b4', 0.8, 10, 'hanging');
  lamp(-13.6, 5, 26.4, '#ffd9a0', 0.5, 9, 'none');
  for (const [x, z] of [[27, 37.6], [32, 37.6]] as const) lamp(x, BH.lid - 0.6, z, '#fff0d4', 0.9, 10, 'hanging');
  lamp(29, 4.62, 41.6, '#fff0d4', 0.6, 7, 'opal');
  lamp(8.6, OF.lid - 0.12, 40.4, '#fdf3df', 0.8, 8);
  for (const [x, z] of [[2, 34], [19, 42.6], [42, 38], [17.6, 33]] as const) {
    m.box(x - 0.07, D, z - 0.07, x + 0.07, D + 4.2, z + 0.07, 'steel_dark', 'metal', 0, { role: 'cover' });
    lamp(x, D + 4.1, z, '#ffd9a8', 1.1, 13, 'none');
    m.prop('lagoon_head', x, D + 4.2, z);
  }

  // ------------------------------------------------------------------ rooms
  const zone = (name: string, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, r: 'outdoor' | 'room' | 'hall' | 'corridor', inside: boolean) => m.zone(name, x0, y0, z0, x1, y1, z1, r, inside);
  zone('Lobby', -10, D, -41, 4, LID, -30.4, 'room', true);
  zone('Restaurant', 4, D, -41, 19, LID, -30.4, 'room', true);
  zone('Kitchen', 19, D, -41, 30, LID, -30.4, 'room', true);
  zone('Lounge', -10, UP, -41, 4, TOP, -30.4, 'room', true);
  zone('Suites', 4, UP, -38.2, 30, TOP, -30.4, 'room', true);
  zone('Suites', 4, UP, -41, 30, TOP, -38.2, 'corridor', true);
  zone('Terrace', -10, UP, -30.4, 30, TOP, -27, 'outdoor', false);
  zone('Pool', -10, D - 1.5, -30.4, 30, LID, -18.4, 'outdoor', false);
  zone('Beach Bar', -28.4, D, -27.4, -16.6, D + 2.6, -19, 'outdoor', false);
  zone('Tide Station', -30, D, 34.5, -6.6, IT, 40, 'hall', true);
  zone('Cave', -30, B, 25, -6.6, IT, 34.5, 'hall', true);
  zone('Boathouse', BH.x0, D, BH.z0, BH.x1, BH.lid, BH.z1, 'hall', true);
  zone('Harbour Office', OF.x0, D, OF.z0, OF.x1, OF.lid, OF.z1, 'room', true);
  zone('Round Platform', -R, D, -R, R, D + 6, R, 'outdoor', false);
  zone('The Rock', -34, RT, 22, -1, 16, 43, 'outdoor', false);
  zone('Marina', -3.4, -2, 31, 48, 12, 46, 'outdoor', false);
  zone('Mangroves', 31, -2, -24, 49, 8, 31, 'outdoor', false);
  zone('Sandbank', -49, -2, -16, -33, 8, 30, 'outdoor', false);
  zone('Garden', -49, 0, -45, -10, 8, -18.4, 'outdoor', false);
  zone('Lagoon', -34, -2, -18.4, 31, 12, 31, 'outdoor', false);

  // ------------------------------------------------------------------ who starts where, and what is fought for
  for (const [x, z] of [[-9, -43.6], [-5, -43.2], [-1.6, -43.8], [7, -43.4], [11, -43.8], [16, -43.2], [24, -43.6], [28.4, -43], [38, -43.4], [38.6, -37.4], [-17, -41], [-21.4, -42.6]] as const) m.spawn(x, land(x, z), z, 0, 0);
  for (const [x, z] of [[1, 44.4], [3, 41], [8, 44.6], [15.6, 44.4], [20.8, 39.4], [21.4, 44.4], [26, 44.7], [31.6, 44.7], [38.6, 43.6], [41.6, 44], [44.6, 44], [45, 36.6]] as const) m.spawn(x, D, z, Math.PI, 1);
  for (const [x, y, z] of [[-41, D, -26.2], [-37, D, -36.6], [-7, D, -38], [26, D, -38], [-7, UP, -39.6], [24, UP, -32.6], [-IN, D, 5.2], [IN, D, -5.2], [5.4, D, 16.7], [20, D, 21.4], [-40, D, 21], [-28, D, 36], [-9, D, 38.4], [11.6, D, 42], [24.6, 5, 41.4], [44.6, land(44.6, -20), -20]] as const) m.spawn(x, y, z, Math.atan2(-x, -z), -1);
  m.capture.push(
    { id: 'A', name: 'Pool', pos: { x: -3.4, y: D, z: -23 }, radius: 4.5 },
    { id: 'B', name: 'Round Platform', pos: { x: 0, y: D, z: 3.4 }, radius: 4.5 },
    // (as far from the hotel as the pool is from the marina; the tide station lies half as far again)
    { id: 'C', name: 'Marina', pos: { x: 0.5, y: D, z: 33.6 }, radius: 4.5 },
  );
  m.hotspots.push(...([[-RX, D, 0], [RX, D, 0], [0, D, RZ], [0, D, -RZ], [0, D, 5], [-22.5, D, -21.4], [6, D, -29], [-5, D, -35], [12, D, -35], [24, D, -34], [16, UP, -28.6], [-5, UP, -34], [-IN, D, -6.4], [-IN, D, 6.4], [IN, D, 6.4], [-6.1, D, 16.7], [0, D, 28], [CAVE_X, D, 30], [-22, D, 37], [-20, RT, 26], [6, D, 34], [29, D, 37.6], [28, 5, 41.6], [NE, D, 29]] as [number, number, number][]).map(([x, y, z]) => ({ x, y, z })),
    ...[-14, -2, 12, 24].map((z) => ({ x: pathX(z), y: land(pathX(z), z), z })), ...[-12, 0, 12].map((z) => ({ x: bankX(z), y: land(bankX(z), z), z })), { x: -33, y: land(-33, -26), z: -26 });

  const g = (x: number, z: number): [number, number, number] => [x, land(x, z), z];
  m.route('ring', 'Jetty Ring', 'primary', 'pool, ring, round platform, marina: always dry, always seen', [[-3, D, -23], [0, D, -19.4], [0, D, -12], [0, D, -8.4], [0, D, -5], [4, D, 0], [0, D, 5.4], [0, D, 11], [0, D, 20], [0, D, 30], [3, D, 33]]);
  m.route('bank', 'Sandbank', 'primary', 'shortest way north at low water, one swims at high', [g(-31.6, -24), g(-35, -17.6), g(bankX(-12), -12), g(bankX(-4), -4), g(bankX(4), 4), g(bankX(12), 12), g(-35.6, 16.6), g(-35.6, 22.6), g(-36.4, 27), g(-36, 29.4), g(-31, 29.4), g(-26, 28.4)]);
  m.route('mangroves', 'Mangroves', 'primary', 'mud between the roots; waded through at any height of the water', [[27, D, -29], [33, land(33, -30), -30], g(35.6, -25), ...[-20, -14, -8, -2, 4, 10, 16, 22].map((z) => g(pathX(z), z)), g(38.6, 26), [38.6, D, 32]]);
  m.route('westring', 'West Jetty', 'secondary', 'beach bar, bungalows, boardwalk into the cave', [[-22.5, D, -21.4], [-15.4, D - 0.1, -19.6], [SW + 0.6, D, -18], [SW + 0.7, D, -13], [-18, D, -11], [-18, D, 0], [-18, D, 11], [CAVE_X, D, 11], [CAVE_X, D, 20], [CAVE_X, D, 30], [CAVE_X, D, 36]]);
  m.route('eastring', 'East Jetty', 'secondary', 'pool, bungalows, marina', [[SE - 0.6, D, -19.6], [SE - 0.7, D, -13], [18, D, -11], [18, D, 0], [18, D, 11], [NE + 0.7, D, 11.6], [NE + 0.7, D, 20], [NE, D, 30], [NE, D, 34]]);
  m.route('spokes', 'Spokes', 'secondary', 'across the middle, past the bar', [[-18, D, 0], [-9, D, 0], [-4, D, 1.8], [-3.2, D, 3.2], [3.2, D, 3.2], [9, D, 0], [18, D, 0]]);
  m.route('under', 'Under the Jetties', 'secondary', 'second storey at low water, gone at high', [g(-9, -14), g(-9, -6), g(-9, 6), g(-9.8, 9), g(-14, 15), g(-15, 20), g(-15, 27), g(-24.4, 29.6)]);
  m.route('cave', 'Tide Station', 'secondary', 'from the pool of the cave up to the dry floor', [g(-26, 28.6), g(-24.4, 30), [-24.4, D, 35.4], [-18, D, 36.6], [CAVE_X, D, 36]]);
  m.route('tunnel', 'Tunnel', 'secondary', 'through the rock between boardwalk and marina', [[CAVE_X, D, 27.4], [-5, D, 27.4], [0, D, 27.4]]);
  m.route('rock', 'Over the Rock', 'tertiary', 'stairs from the quay, over everything, and down the shaft', [[-2.3, D, 31.8], [-2.3, RT, 40.4], [-5, RT, 38.6], [-14, RT, 27], [-24, RT, 27.6], [-26, RT, 34], [-26, RT, 38.8]]);
  m.route('hotel', 'Hotel', 'secondary', 'through the ground floor', [[-12, land(-12, -34.6), -34.6], [-7, D, -34.6], [3, D, -33], [6, D, -33], [18, D, -32.2], [21, D, -32.4], [27, D, -32.8], [28.6, D, -32.6], [33, land(33, -32.6), -32.6]]);
  m.route('suites', 'Suites', 'secondary', 'lobby stairs, corridor, terrace, down to the pool', [[2, D, -33.6], [2, UP, -40.3], [5, UP, -39.8], [15, UP, -39.7], [15, UP, -37], [15, UP, -31.6], [15, UP, -28.8], [24, UP, -28.4], [24, D, -20.6]]);
  m.route('garden', 'Garden', 'secondary', 'behind the beach bar', [g(-12, -34.6), g(-16.6, -30.4), g(-29.4, -29.6), g(-34, -30), g(-34, -21), g(-35, -17.6)]);
  m.route('quay', 'Quay', 'secondary', 'along the water of the marina', [[-1, D, 32.6], [6, D, 34], [18, D, 34.4], [29, D, 33.6], [38.6, D, 33.4]]);
  m.route('boathouse', 'Boathouse', 'tertiary', 'through it and up to its loft', [[20, D, 37.4], [25, D, 37.4], [29, D, 38], [34.2, D, 38.8]]);

  // ------------------------------------------------------------------ the tide, and what floats on it
  const boat = (name: string, prop: string, x: number, z: number, half: [number, number], draft: number, top: number, turn = 0, dry = land(x, z)): FloatDef => {
    const b = new MapBuilder(), [hx, hz] = turn % 2 ? [half[1], half[0]] : half;
    b.box(-hx, -draft, -hz, hx, top, hz, 'invisible', 'wood', BoxFlag.PENETRABLE);
    b.prop(prop, 0, 0, 0, (turn * Math.PI) / 2);
    return { name, part: { boxes: b.boxes, props: b.props }, at: { x, y: 0, z }, rest: dry + draft + 0.02 };
  };
  const machines: MachineDef[] = [
    { kind: 'tide', id: 'tide', name: 'Sluice', low: LOW, high: HIGH, secs: { high: 60, fall: 90, low: 60, rise: 90 }, start: 100, hold: 45,
      floats: [
        boat('Fishing boat', 'lagoon_fisher', 8.4, 26.6, [1.2, 3.7], 0.35, 0.85),
        boat('Runabout', 'lagoon_runabout', 24.6, 28.2, [3.2, 1.1], 0.3, 0.75, 0),
        boat('Pontoon', 'lagoon_pontoon', 4, 24.4, [1.3, 3.2], 0.25, 0.42),
        boat('Rowing boat', 'lagoon_rowboat', -14.4, 1.6, [0.72, 1.7], 0.18, 0.5),
        boat('Rowing boat', 'lagoon_rowboat', 13.6, -8, [0.72, 1.7], 0.18, 0.5),
        boat('Rowing boat', 'lagoon_rowboat', bankX(7) + 2.6, 7, [0.72, 1.7], 0.18, 0.5),
      ],
      controls: [{ at: { x: 21, y: D + 1, z: 31.7 }, secs: 4, reach: 1.6, as: 'wheel', on: 'stem', yaw: Math.PI }, { at: { x: 21.62, y: D + 0.92, z: 31.7 }, secs: 2, reach: 1.5, as: 'push', on: 'post', yaw: Math.PI }] },
  ];
  m.prop('lagoon_sluice', 21, D, 31.4);
  m.box(20.7, D, 31.15, 21.3, D + 1, 31.6, 'invisible', 'metal', 0, { role: 'cover', fixed: true });

  if (!o.bare && SUNFALL_LIBRARY) addLibrarySolids(m, SUNFALL_LIBRARY);
  return {
    id: 'sunfall',
    name: 'SUNFALL',
    subtitle: 'The Sunfall Lagoon · Outer Islands, Port Meridian',
    lore: 'Sold as the last untouched lagoon, built on a research station nobody was told about. The brochure shows seven bungalows. The sea takes back a little more every year, and it keeps better time than the staff.',
    machines,
    ground: sunfallField(),
    pools: [{ min: { x: POOL.x0, y: D - 1.1, z: POOL.z0 }, max: { x: POOL.x1, y: D - 0.12, z: POOL.z1 } }],
    storeys: [LOW, D, UP],
    boxes: m.boxes, containers: m.containers, props: m.props, lights: m.lights, spawns: m.spawns, zones: m.zones, volumes: m.volumes, capture: m.capture,
    siege: { attackFrom: 0, sites: [
      { id: 'A', name: 'Tide Station', pos: { x: -18.6, y: D, z: 37.2 }, radius: 3 },
      { id: 'B', name: 'Boathouse', pos: { x: 29.6, y: D, z: 37.6 }, radius: 3 },
    ] },
    hills: [
      { id: '1', name: 'Round Platform', pos: { x: 0, y: D, z: 3.4 }, radius: 4.5 },
      { id: '2', name: 'Bungalow 1', pos: { x: -IN, y: D, z: 6.4 }, radius: 4 },
      { id: '3', name: 'Bungalow 3', pos: { x: IN, y: D, z: -6.4 }, radius: 4 },
      { id: '4', name: 'Marina', pos: { x: 0.5, y: D, z: 33.6 }, radius: 4.5 },
      { id: '5', name: 'Pool', pos: { x: -3.4, y: D, z: -23 }, radius: 4.5 },
    ],
    flags: [
      { team: 0, name: 'Hotel Lobby', pos: { x: -4, y: D, z: -34 } },
      { team: 1, name: 'Marina', pos: { x: 12.5, y: D, z: 35.4 } },
    ],
    hotspots: m.hotspots,
    env: 'land',
    around: 'shore',
    navCell: 0.5,
    routes: m.routes,
    stairs: m.stairList,
    bounds: { min: { x: -50, y: -5, z: -46 }, max: { x: 50, y: 18, z: 46 } },
    killY: -12,
    waterY: LOW,
    ...(o.bare || !SUNFALL_LIBRARY ? {} : { library: SUNFALL_LIBRARY }),
    variants: {
      overcast_day: {
        id: 'overcast_day', name: 'Noon · Day',
        sky: { top: '#2f7fc4', horizon: '#cfe4ee', sun: '#fff6e2' },
        fog: { color: '#c3dbe6', density: 0.0016 },
        ambient: 1.05,
        moon: { dir: { x: 0.35, y: -0.88, z: 0.32 }, color: '#fff4dc', intensity: 3.2 },
        rain: 0, lightning: false, wind: 0.35, waves: 0.12, air: 29, exposure: 1.0,
      },
      clear_dusk: {
        id: 'clear_dusk', name: 'Sunset · Dusk',
        sky: { top: '#3d4f86', horizon: '#f6a45e', sun: '#ffab62' },
        fog: { color: '#d39a7c', density: 0.0024 },
        ambient: 0.8,
        moon: { dir: { x: 0.86, y: -0.26, z: 0.2 }, color: '#ffa35c', intensity: 2.2 },
        rain: 0, lightning: false, wind: 0.25, waves: 0.1, air: 26, exposure: 1.0,
      },
      storm_night: {
        id: 'storm_night', name: 'Monsoon · Night',
        sky: { top: '#04070b', horizon: '#0d151c', sun: '#8fa8c0' },
        fog: { color: '#0b1218', density: 0.017 },
        ambient: 0.45,
        moon: { dir: { x: -0.3, y: -0.88, z: 0.3 }, color: '#8fa8c0', intensity: 0.22 },
        rain: 1, lightning: true, wind: 0.85, waves: 0.4, air: 24, exposure: 1.35, dark: 0.8,
      },
    },
  };
}
