import { BoxFlag } from '../world.js';
import { DEEPWATER_LIBRARY } from './data/arenaLibrary.js';
import { addLibrarySolids } from './library.js';
import type { MachineDef, PartDef } from '../machines.js';
import { MapBuilder, type Face, type MapBox, type MapDef, type VisualMat } from './types.js';

/**
 * DEEPWATER — Halden Deep, two drilling platforms in the black sea, joined by a bridge (documentation/maps/DEEPWATER.md).
 *
 * x runs along the bridge: production in the north at −x, living and control in the south at +x. Four levels:
 *  - ROOF  (+4.8): helideck and the roof of the pipe hall; control room and roof of the living quarters
 *  - MAIN  (0):    pipe hall and process module, the bridge, canteen and cabins
 *  - LOW   (−4.8): pump room and wells, the service duct, generator and stores
 *  - SPLASH (−9.6): gratings above the waves, catwalk and raft, boat landing
 * Between the platforms there are four ways, one on each level but the roof, and two at the bottom: bridge, duct, catwalk, raft.
 */
export const DEEP = { ROOF: 4.8, MAIN: 0, LOW: -4.8, SPLASH: -9.6, SEA: -10.9 } as const;

/** Where the boom of the flare leaves the deck, which way it points (rotY), and the end of its burner. */
export const FLARE = { x: -50.3, z: -10.5, rot: -2.05, tip: { x: -50.3 + Math.sin(-2.05) * 24.3, y: 33, z: -10.5 + Math.cos(-2.05) * 24.3 } } as const;

type Hole = { x0: number; x1: number; z0: number; z1: number };

/** `bare` leaves the library's models out (for the tool that places them, tools/world/dress.ts). */
export function buildDeepwater(o: { bare?: boolean } = {}): MapDef {
  const m = new MapBuilder();
  const { ROOF, MAIN, LOW, SPLASH, SEA } = DEEP;
  const SLAB = 0.4, W = 0.25;
  const THRU = BoxFlag.SHOOT_THROUGH;
  const UNDER: Partial<MapBox> = { faces: { '-y': 'ceiling' } };
  const LINED = (side: Face): Partial<MapBox> => ({ faces: { [side]: 'wall_inner' } });
  const OUT = 'superstructure' as const, IN = 'wall_inner' as const;

  // ------------------------------------------------------------------ stairs: where each flight begins, which way it climbs
  const RUN = 5.4, FW = 2.2, Z = 13.5;
  type Flight = { x: number; z: number; y: number; dir: '+x' | '-x' | '+z' | '-z' };
  const flights: Flight[] = [
    // north
    { x: -42, z: Z, y: LOW, dir: '+x' }, { x: -24, z: -Z, y: LOW, dir: '-x' },
    { x: -26, z: Z, y: SPLASH, dir: '+x' }, { x: -43.5, z: -Z, y: SPLASH, dir: '+x' },
    { x: -15.6, z: -9.4, y: MAIN, dir: '+z' }, { x: -31.4, z: -4.6, y: MAIN, dir: '+z' },
    // south
    { x: 36, z: Z, y: LOW, dir: '-x' }, { x: 26, z: -Z, y: LOW, dir: '-x' },
    { x: 26.5, z: Z, y: SPLASH, dir: '-x' }, { x: 40, z: -Z, y: SPLASH, dir: '+x' },
    { x: 25.4, z: 8.6, y: MAIN, dir: '+x' }, { x: 40, z: -Z, y: MAIN, dir: '-x' },
  ];
  const foot = (f: Flight): Hole => {
    const h = FW / 2, s = f.dir[0] === '+' ? 1 : -1;
    return f.dir[1] === 'x' ? { x0: Math.min(f.x, f.x + s * RUN), x1: Math.max(f.x, f.x + s * RUN), z0: f.z - h, z1: f.z + h } : { x0: f.x - h, x1: f.x + h, z0: Math.min(f.z, f.z + s * RUN), z1: Math.max(f.z, f.z + s * RUN) };
  };
  /** The openings in the floor of a level that its stairs come up through. */
  const wells = (top: number, side: -1 | 1): Hole[] => flights.filter((f) => Math.abs(f.y + 4.8 - top) < 0.1 && Math.sign(f.x) === side).map(foot);
  for (const f of flights) {
    m.stairs(f.x, f.z, f.y, f.y + 4.8, f.dir, FW, RUN);
    // rails round the opening above, open where one steps out
    const q = foot(f), y = f.y + 4.8, e = 0.06, inside = y === ROOF && f.dir[1] === 'z';
    if (inside) continue;
    if (f.dir[1] === 'x') {
      m.rail(q.x0, q.z0 - e, q.x1, q.z0 - e, y);
      m.rail(q.x0, q.z1 + e, q.x1, q.z1 + e, y);
      const back = f.dir === '+x' ? q.x0 - e : q.x1 + e;
      m.rail(back, q.z0, back, q.z1, y);
    }
  }

  // ------------------------------------------------------------------ legs: thick columns, four of them hollow with a ladder
  const LEG = 1.5, LAND = 10.6;
  const legs: { x: number; z: number; to?: number }[] = [
    { x: -48.4, z: 14.4, to: MAIN }, { x: -48.4, z: -14.4 }, { x: -15.6, z: 14.4 }, { x: -15.6, z: -14.4, to: LOW },
    { x: 48.4, z: -14.4, to: MAIN }, { x: 48.4, z: 14.4 }, { x: 15.6, z: -14.4 }, { x: 15.6, z: 14.4, to: LOW },
  ];
  const legHoles: Hole[] = legs.map((l) => ({ x0: l.x - LEG, x1: l.x + LEG, z0: l.z - LEG, z1: l.z + LEG }));
  for (const l of legs) {
    const { x, z } = l, a = LEG, w = 0.3;
    m.cbox(x, SEA - 4, z, 2 * a + 0.6, 8, 2 * a + 0.6, 'steel_yellow', 'metal'); // the splash zone, painted
    if (l.to === undefined) {
      m.box(x - a, SEA, z - a, x + a, MAIN + 2.9, z + a, 'hull_red', 'metal');
      continue;
    }
    // in through a door towards the middle of the platform, up the outer wall, out through the same side
    const out = Math.sign(z), y0 = SPLASH, y1 = l.to, top = y1 + 2.9;
    m.box(x - a, SEA, z - a, x + a, y0 - SLAB, z + a, 'hull_red', 'metal');
    m.box(x - a, y0 - SLAB, z - a, x + a, y0, z + a, 'deck', 'metal', 0, { profile: 'walkable' });
    m.wallZ(z - a, z + a, x - a + w / 2, w, y0, top, 'hull_red', [], 'metal', 0, LINED('+x'));
    m.wallZ(z - a, z + a, x + a - w / 2, w, y0, top, 'hull_red', [], 'metal', 0, LINED('-x'));
    m.box(x - a, y0, out > 0 ? z + a - w : z - a, x + a, top, out > 0 ? z + a : z - a + w, 'hull_red', 'metal', 0, LINED(out > 0 ? '-z' : '+z'));
    const zi = out > 0 ? z - a + w / 2 : z + a - w / 2, side: Partial<MapBox> = LINED(out > 0 ? '+z' : '-z');
    // (the ladder leads up the wall with the doors: one climbs on ahead, out onto the deck)
    m.wallX(x - a, x + a, zi, w, y0, y1, 'hull_red', [{ a: x + 0.05, b: x + 1.1 }], 'metal', 0, side);
    m.wallX(x - a, x + a, zi, w, y1, top, 'hull_red', [{ a: x - 1.15, b: x - 0.1 }], 'metal', 0, side);
    m.box(x - a, top, z - a, x + a, top + 0.2, z + a, 'steel_dark', 'metal');
    m.ladder(x - 0.62, zi + (out * w) / 2, y0, y1, out > 0 ? '-z' : '+z', 0.7);
    m.light({ kind: 'point', pos: { x, y: y0 + 2.6, z: z - out * 0.9 }, color: '#ffb98a', intensity: 0.34, range: 7, fixture: 'bulkhead' });
    m.light({ kind: 'point', pos: { x, y: y1 + 2.5, z: z - out * 0.9 }, color: '#ffb98a', intensity: 0.34, range: 7, fixture: 'bulkhead' });
  }

  // ------------------------------------------------------------------ decks of both platforms
  const X0 = 14, X1 = 50, B = 16;
  /** Rails along the edge of a level, with gaps (in z on the sides across the bridge, in x along it). */
  const edge = (x0: number, x1: number, z0: number, z1: number, y: number, gaps: { side: 'x0' | 'x1' | 'z0' | 'z1'; a: number; b: number }[] = []) => {
    const run = (side: 'x0' | 'x1' | 'z0' | 'z1', a: number, b: number, f: (p: number, q: number) => void) => {
      let c = a;
      for (const g of gaps.filter((g) => g.side === side).sort((p, q) => p.a - q.a)) {
        if (g.a > c + 0.05) f(c, g.a);
        c = Math.max(c, g.b);
      }
      if (b > c + 0.05) f(c, b);
    };
    const e = 0.1;
    run('x0', z0, z1, (p, q) => m.rail(x0 + e, p, x0 + e, q, y));
    run('x1', z0, z1, (p, q) => m.rail(x1 - e, p, x1 - e, q, y));
    run('z0', x0, x1, (p, q) => m.rail(p, z0 + e, q, z0 + e, y));
    run('z1', x0, x1, (p, q) => m.rail(p, z1 - e, q, z1 - e, y));
  };
  for (const s of [-1, 1] as const) {
    const x0 = s < 0 ? -X1 : X0, x1 = s < 0 ? -X0 : X1, own = legHoles.filter((h) => Math.sign(h.x0) === s);
    // the floor of the pipe hall is a grating, one sees and shoots through it into the pump room
    const hall: Hole[] = s < 0 ? [{ x0: -47.9, x1: -33.1, z0: -10.3, z1: 10.3 }] : [];
    m.slab(x0, x1, -B, B, MAIN - SLAB, MAIN, 'deck_wet', 'metal', [...own, ...wells(MAIN, s), ...hall], 0, UNDER);
    m.slab(x0, x1, -B, B, LOW - SLAB, LOW, 'deck', 'metal', [...own, ...wells(LOW, s), ...(s < 0 ? [-27.4, -21.6].flatMap((x) => [-3.4, 3.4].map((z) => ({ x0: x - 1.85, x1: x + 1.85, z0: z - 1, z1: z + 1 }))) : [])], 0, UNDER);
    const inner = s < 0 ? 'x1' : 'x0';
    const legGaps = [{ side: 'x0' as const, a: -B, b: -12.9 }, { side: 'x0' as const, a: 12.9, b: B }, { side: 'x1' as const, a: -B, b: -12.9 }, { side: 'x1' as const, a: 12.9, b: B },
      { side: 'z0' as const, a: x0, b: x0 + 3.1 }, { side: 'z0' as const, a: x1 - 3.1, b: x1 }, { side: 'z1' as const, a: x0, b: x0 + 3.1 }, { side: 'z1' as const, a: x1 - 3.1, b: x1 }];
    edge(x0, x1, -B, B, MAIN, [...legGaps, { side: inner, a: -2.1, b: 2.1 }]);
    edge(x0, x1, -B, B, LOW, [...legGaps, { side: inner, a: -7.4, b: -5.6 }]);
    // girders under the decks and between the legs
    for (const y of [MAIN, LOW]) for (const z of [-8, 8]) m.box(x0, y - SLAB - 0.5, z - 0.2, x1, y - SLAB, z + 0.2, 'steel_dark', 'metal', 0, { noCollide: true });
    // the splash deck: a ring of grating, open to the sea in the middle
    const pit: Hole = s < 0 ? { x0: -40, x1: -22, z0: -7, z1: 7 } : { x0: 22, x1: 40, z0: -7, z1: 7 };
    const sx0 = s < 0 ? -48 : 16, sx1 = s < 0 ? -16 : 48, sb = 15;
    m.slab(sx0, sx1, -sb, sb, SPLASH - 0.12, SPLASH, 'grate', 'grate', [pit, ...own], THRU);
    // the legs with a ladder stand further out than this deck: a landing before their doors, as wide as the leg (LAND from the middle to the door)
    const lands = legs.filter((l) => l.to !== undefined && Math.sign(l.x) === s).map((l) => {
      const hi = Math.abs(l.x) > 30 === s > 0, z = Math.sign(l.z), out = l.x + (hi ? LEG : -LEG);
      return { side: hi ? ('x1' as const) : ('x0' as const), z, x: out, a: z > 0 ? LAND : -12.9, b: z > 0 ? 12.9 : -LAND };
    });
    for (const l of lands) {
      const x = l.side === 'x0' ? sx0 : sx1, e = 0.1, o = l.side === 'x0' ? e : -e;
      m.box(Math.min(x, l.x), SPLASH - 0.12, l.a, Math.max(x, l.x), SPLASH, l.b, 'grate', 'grate', THRU, { profile: 'walkable' });
      m.box(Math.min(x, l.x), SPLASH - 0.42, l.z > 0 ? l.a : l.b - 0.2, Math.max(x, l.x), SPLASH - 0.12, l.z > 0 ? l.a + 0.2 : l.b, 'steel_yellow', 'metal', 0, { noCollide: true });
      m.rail(l.x + o, l.a, l.x + o, l.b, SPLASH);
      m.rail(x, l.z > 0 ? l.a + e : l.b - e, l.x, l.z > 0 ? l.a + e : l.b - e, SPLASH);
    }
    const sg = (side: 'x0' | 'x1') => [{ side, a: -sb, b: -12.9 }, { side, a: 12.9, b: sb }];
    edge(sx0, sx1, -sb, sb, SPLASH, [...sg('x0'), ...sg('x1'), ...lands.map((l) => ({ side: l.side, a: l.a, b: l.b })), { side: 'z0', a: sx0, b: sx0 + 1.2 }, { side: 'z1', a: sx0, b: sx0 + 1.2 }, { side: 'z0', a: sx1 - 1.2, b: sx1 }, { side: 'z1', a: sx1 - 1.2, b: sx1 },
      { side: inner, a: 4.1, b: 6.3 }, { side: inner, a: -7.6, b: -4.4 }]);
    const g = 0.12;
    m.rail(pit.x0 - g, pit.z0, pit.x0 - g, pit.z1, SPLASH);
    m.rail(pit.x1 + g, pit.z0, pit.x1 + g, pit.z1, SPLASH);
    m.rail(pit.x0, pit.z0 - g, pit.x1, pit.z0 - g, SPLASH);
    m.rail(pit.x0, pit.z1 + g, pit.x1, pit.z1 + g, SPLASH);
    for (const x of [sx0 + 8, (sx0 + sx1) / 2, sx1 - 8]) for (const z of [-11, 11]) m.box(x - 0.25, SEA - 5, z - 0.25, x + 0.25, LOW - SLAB, z + 0.25, 'steel_yellow', 'metal');
  }

  // ------------------------------------------------------------------ between the platforms
  // bridge (MAIN): a trough of girders, floor of grating, in two halves that hang on their ends (machines below)
  const half = (side: -1 | 1): PartDef => {
    const b = new MapBuilder(), x0 = side < 0 ? -X0 : 0, x1 = side < 0 ? 0 : X0;
    b.box(x0, MAIN - 0.12, -2, x1, MAIN, 2, 'grate', 'grate', THRU, { profile: 'walkable' });
    for (const z of [-2, 2]) {
      b.rail(x0, z, x1, z, MAIN, 1.1);
      b.box(x0, MAIN - 0.7, z - 0.12, x1, MAIN - 0.12, z + 0.12, 'steel_yellow', 'metal', 0, { noCollide: true });
      b.box(x0, MAIN + 3.1, z - 0.1, x1, MAIN + 3.3, z + 0.1, 'steel_yellow', 'metal');
      for (let k = 0; k <= 4; k++) b.box(side * (0.1 + k * 3.45) - 0.08, MAIN, z - 0.08, side * (0.1 + k * 3.45) + 0.08, MAIN + 3.1, z + 0.08, 'steel_yellow', 'metal', 0, { noCollide: true });
    }
    for (const k of [0.1, 7, 13.9]) b.box(side * k - 0.08, MAIN + 3.1, -2, side * k + 0.08, MAIN + 3.3, 2, 'steel_yellow', 'metal');
    b.cover(side * 5.2, 0.6, side * 1.2, 1.8, 1.2, 0.8, 'crate', 'wood');
    return { boxes: b.boxes };
  };
  // service duct (LOW): 1.4 m high, one crouches through it; it stays whatever hits it, without the bridge there are few ways left
  const DZ0 = -7.3, DZ1 = -5.7;
  m.box(-X0, LOW - 0.3, DZ0 - 0.15, X0, LOW, DZ1 + 0.15, 'pipe', 'metal', 0, { fixed: true, profile: 'walkable', faces: { '+y': 'floor_inner' } });
  m.box(-X0, LOW + 1.45, DZ0 - 0.15, X0, LOW + 1.6, DZ1 + 0.15, 'pipe', 'metal', 0, { ...LINED('-y'), fixed: true });
  m.box(-X0, LOW, DZ0 - 0.15, X0, LOW + 1.45, DZ0, 'pipe', 'metal', 0, { ...LINED('+z'), fixed: true });
  m.box(-X0, LOW, DZ1, X0, LOW + 1.45, DZ1 + 0.15, 'pipe', 'metal', 0, { ...LINED('-z'), fixed: true });
  // catwalk (SPLASH)
  m.box(-16, SPLASH - 0.12, 4.2, 16, SPLASH, 6.2, 'grate', 'grate', THRU, { profile: 'walkable' });
  m.rail(-16, 4.2, 16, 4.2, SPLASH);
  m.rail(-16, 6.2, 16, 6.2, SPLASH);

  // ------------------------------------------------------------------ north, MAIN: pipe hall and process module
  const HX0 = -48, HX1 = -33, HZ = 10.4, TOP = ROOF - SLAB;
  m.box(HX0 + 0.1, MAIN - 0.12, -HZ + 0.1, HX1 - 0.1, MAIN, HZ - 0.1, 'grate', 'grate', THRU, { profile: 'walkable' });
  m.wallZ(-HZ, HZ, HX1, W, MAIN, TOP, 'corrugated', [{ a: -9.4, b: -6.9 }, { a: -1.1, b: 1.1, y0: 1.1, y1: 2.4 }, { a: 6.9, b: 9.4 }], 'metal', 0, LINED('-x'));
  m.wallZ(-HZ, HZ, HX0, W, MAIN, TOP, 'corrugated', [{ a: -1.25, b: 1.25 }], 'metal', 0, LINED('+x'));
  m.wallX(HX0, HX1, HZ, W, MAIN, TOP, 'corrugated', [{ a: -45.6, b: -43.8 }, { a: -41, b: -39, y0: 1.1, y1: 2.4 }], 'metal', 0, LINED('-z'));
  m.wallX(HX0, HX1, -HZ, W, MAIN, TOP, 'corrugated', [{ a: -37.4, b: -35.6 }, { a: -43, b: -41, y0: 1.1, y1: 2.4 }], 'metal', 0, LINED('+z'));
  m.slab(HX0, HX1, -HZ, HZ, TOP, ROOF, 'corrugated', 'metal', [], 0, UNDER);
  // the derrick over the well deck: its floor on four columns, the blowout preventer under it
  for (const x of [-29.2, -19.8]) for (const z of [-10, -0.6]) m.box(x - 0.3, MAIN, z - 0.3, x + 0.3, 5.3, z + 0.3, 'hull_red', 'metal');
  m.box(-29.6, 5.3, -10.4, -19.4, 5.7, -0.2, 'steel_dark', 'metal');
  // helideck: a tray over the module, reached by two stairs; the roof of the pipe hall lies level with it
  const D0 = { x0: -33, x1: -14.4, z0: 0.8, z1: 19 };
  m.box(D0.x0, ROOF - 0.35, D0.z0, D0.x1, ROOF, D0.z1, 'deck', 'metal', 0, { profile: 'walkable', faces: { '-y': 'steel_dark' } });
  m.box(-16.8, ROOF - 0.35, -4, -14.4, ROOF, D0.z0, 'grate', 'grate', THRU, { profile: 'walkable' });
  for (const x of [-32, -23.7, -15.4]) for (const z of [17.6]) m.box(x - 0.15, LOW + 1, z - 0.15, x + 0.15, ROOF - 0.35, z + 0.15, 'steel_yellow', 'metal', 0, { noCollide: true });
  m.rail(D0.x1 - 0.1, -4, D0.x1 - 0.1, D0.z1, ROOF);
  m.rail(D0.x0, D0.z1 - 0.1, D0.x1, D0.z1 - 0.1, ROOF);
  m.rail(D0.x0 + 0.1, HZ, D0.x0 + 0.1, D0.z1, ROOF);
  m.rail(-30.3, D0.z0 + 0.05, -16.8, D0.z0 + 0.05, ROOF);
  m.rail(-16.85, -4, -16.85, D0.z0, ROOF);
  edge(HX0, HX1, -HZ, HZ, ROOF, [{ side: 'x1', a: D0.z0, b: HZ }]);

  // ------------------------------------------------------------------ north, LOW: pump room and wells
  const LT = MAIN - SLAB;
  m.wallZ(-HZ, HZ, HX1, W, LOW, LT, OUT, [{ a: -6, b: -4 }, { a: 4.8, b: 7.4 }], 'metal', 0, LINED('-x'));
  m.wallZ(-HZ, HZ, HX0, W, LOW, LT, OUT, [{ a: 2.7, b: 5.3 }], 'metal', 0, LINED('+x'));
  m.wallX(HX0, HX1, HZ, W, LOW, LT, OUT, [{ a: -36.6, b: -34.8 }], 'metal', 0, LINED('-z'));
  m.wallX(HX0, HX1, -HZ, W, LOW, LT, OUT, [{ a: -46.4, b: -44.6 }], 'metal', 0, LINED('+z'));
  // the wells stand in sumps a hand deep: a christmas tree is as high as the deck
  for (const x of [-27.4, -21.6]) for (const z of [-3.4, 3.4]) m.box(x - 1.85, LOW - 0.5, z - 1, x + 1.85, LOW - 0.35, z + 1, 'deck_wet', 'metal', 0, { profile: 'walkable' });
  // splash deck

  // ------------------------------------------------------------------ south, MAIN: canteen, hall with the stairs, cabins
  const QX0 = 19, QM = 33, QX1 = 46;
  m.wallZ(-HZ, HZ, QX0, W, MAIN, TOP, OUT, [{ a: -9.6, b: -8.2, y0: 1.1, y1: 2.3 }, { a: -6.1, b: -3.5 }, { a: -2.4, b: -0.8, y0: 1.1, y1: 2.3 }, { a: 3.6, b: 5.6 }], 'metal', 0, LINED('+x'));
  m.wallZ(-HZ, HZ, QX1, W, MAIN, TOP, OUT, [{ a: -7, b: -5.4 }, { a: -1.25, b: 1.25 }, { a: 5.4, b: 7 }], 'metal', 0, LINED('-x'));
  m.wallX(QX0, QX1, HZ, W, MAIN, TOP, OUT, [{ a: 21.4, b: 23.2 }, { a: 38.6, b: 40.2, y0: 1.1, y1: 2.2 }], 'metal', 0, LINED('-z'));
  m.wallX(QX0, QX1, -HZ, W, MAIN, TOP, OUT, [{ a: 21.4, b: 23.4, y0: 1.1, y1: 2.3 }, { a: 28.6, b: 30.4 }, { a: 43, b: 44.4, y0: 1.1, y1: 2.2 }], 'metal', 0, LINED('+z'));
  m.slab(QX0, QX1, -HZ, HZ, TOP, ROOF, 'deck', 'metal', wells(ROOF, 1).filter((h) => h.z0 > 0), 0, UNDER);
  m.wallX(QX0, QM, 1.6, 0.16, MAIN, TOP, IN, [{ a: 24, b: 26 }], 'metal'); // canteen | hall
  m.wallZ(-HZ, HZ, QM, 0.16, MAIN, TOP, IN, [{ a: -7, b: -5.4 }, { a: -1.25, b: 1.25 }, { a: 5.4, b: 7 }], 'metal');
  // cabins: two corridors and a spine, the inner cabins open to both
  const cabins = [QM + 0.08, 37.3, 41.6, QX1 - 0.12];
  for (const s of [-1, 1]) {
    const door = (i: number, k: number) => ({ a: cabins[i]! + k, b: cabins[i]! + k + 1 });
    m.wallX(QM, QX1, s * 7.2, 0.12, MAIN, TOP, IN, [door(0, 2.6), door(1, 0.95), door(2, 2.65)], 'metal');
    m.wallX(QM, QX1, s * 5.2, 0.12, MAIN, TOP, IN, [door(0, 0.7), door(2, 0.7)], 'metal');
    m.wallX(QM, QX1, s * 1.4, 0.12, MAIN, TOP, IN, [door(1, 1.6), door(2, 2.6)], 'metal');
    for (const x of cabins.slice(1, 3)) {
      m.wallZ(Math.min(s * 7.2, s * HZ), Math.max(s * 7.2, s * HZ), x, 0.12, MAIN, TOP, IN, [], 'metal');
      m.wallZ(Math.min(s * 1.4, s * 5.2), Math.max(s * 1.4, s * 5.2), x, 0.12, MAIN, TOP, IN, x < 40 ? [{ a: s * 3.3 - 0.5, b: s * 3.3 + 0.5 }] : [], 'metal');
    }
  }
  // windbreaks beside the bridge, on every deck: nobody is seen from the other platform where they start
  for (const s of [-1, 1]) for (const z of [-1, 1]) {
    const x = s * (X0 + 0.35);
    m.box(x - 0.08, MAIN, Math.min(z * 6.6, z * 12.9), x + 0.08, MAIN + 2.7, Math.max(z * 6.6, z * 12.9), 'corrugated', 'metal', 0, { role: 'wall' });
    m.box(x - 0.08, LOW, Math.min(z * 8, z * 12.9), x + 0.08, LOW + 2.7, Math.max(z * 8, z * 12.9), 'corrugated', 'metal', 0, { role: 'wall' });
  }
  // ------------------------------------------------------------------ south, ROOF: control room, terrace, mast
  const CX0 = 17, CX1 = 29, CZ = 6.4, CT = ROOF + 3.2;
  m.box(CX0, ROOF - SLAB, -CZ, QX0, ROOF, CZ, 'deck', 'metal', 0, { profile: 'walkable', ...UNDER });
  const glaze = (a: number, b: number, z: boolean, at: number) => (z ? m.box(at - 0.04, ROOF + 0.95, a, at + 0.04, ROOF + 2.6, b, 'glass', 'glass', THRU) : m.box(a, ROOF + 0.95, at - 0.04, b, ROOF + 2.6, at + 0.04, 'glass', 'glass', THRU));
  m.wallZ(-CZ, CZ, CX0, W, ROOF, CT, OUT, [{ a: -6, b: -2.2, y0: ROOF + 0.95, y1: ROOF + 2.6 }, { a: -1.9, b: 1.9, y0: ROOF + 0.95, y1: ROOF + 2.6 }, { a: 2.2, b: 6, y0: ROOF + 0.95, y1: ROOF + 2.6 }], 'metal', 0, LINED('+x'));
  for (const [a, b] of [[-6, -2.2], [-1.9, 1.9], [2.2, 6]] as const) glaze(a, b, true, CX0);
  for (const s of [-1, 1]) {
    m.wallX(CX0, CX1, s * CZ, W, ROOF, CT, OUT, [{ a: 17.6, b: 21.4, y0: ROOF + 0.95, y1: ROOF + 2.6 }, { a: 22.2, b: 24, y0: ROOF, y1: ROOF + 2.3 }, { a: 24.8, b: 28.4, y0: ROOF + 0.95, y1: ROOF + 2.6 }], 'metal', 0, LINED(s > 0 ? '-z' : '+z'));
    glaze(17.6, 21.4, false, s * CZ);
    glaze(24.8, 28.4, false, s * CZ);
  }
  m.wallZ(-CZ, CZ, CX1, W, ROOF, CT, OUT, [{ a: -1, b: 1 }], 'metal', 0, LINED('-x'));
  m.box(CX0 - 0.4, CT, -CZ - 0.4, CX1 + 0.4, CT + 0.3, CZ + 0.4, OUT, 'metal', 0, UNDER);
  const land = { x0: 32, x1: 34.6, z0: -14.6, z1: -HZ };
  m.box(land.x0, ROOF - 0.35, land.z0, land.x1, ROOF, land.z1, 'grate', 'grate', THRU, { profile: 'walkable' });
  m.rail(land.x0 + 0.1, land.z0, land.x0 + 0.1, land.z1, ROOF);
  m.rail(land.x0, land.z0 + 0.1, land.x1, land.z0 + 0.1, ROOF);
  m.rail(land.x1, -12.4, land.x1, land.z1, ROOF);
  edge(QX0, QX1, -HZ, HZ, ROOF, [{ side: 'z0', a: land.x0, b: land.x1 }, { side: 'x0', a: -CZ, b: CZ }]);

  // ------------------------------------------------------------------ south, LOW: generator and stores
  m.wallZ(-HZ, HZ, QX0, W, LOW, LT, OUT, [{ a: -8, b: -5.4 }, { a: 4, b: 6 }], 'metal', 0, LINED('+x'));
  m.wallZ(-HZ, HZ, QX1, W, LOW, LT, OUT, [{ a: -3.3, b: -0.8 }], 'metal', 0, LINED('-x'));
  m.wallX(QX0, QX1, HZ, W, LOW, LT, OUT, [{ a: 27.6, b: 29.4 }, { a: 40, b: 41.8 }], 'metal', 0, LINED('-z'));
  m.wallX(QX0, QX1, -HZ, W, LOW, LT, OUT, [{ a: 28, b: 29.8 }], 'metal', 0, LINED('+z'));
  m.wallZ(-HZ, HZ, 34, 0.2, LOW, LT, IN, [{ a: -6.8, b: -4.3 }, { a: 5.4, b: 7.2 }], 'metal');

  // ------------------------------------------------------------------ lamps: warm on the decks, cold where people work
  const warm = '#ffb968', cosy = '#ffd9a0', cool = '#d6e6ff', red = '#ff3b2f';
  const lamp = (y: number, list: readonly (readonly [number, number, number?])[], color: string, intensity: number, range: number, fixture: 'bulkhead' | 'hanging' | 'tube') => {
    for (const [x, z, along] of list) m.light({ kind: 'point', pos: { x, y, z }, color, intensity, range, fixture, ...(along ? { along: 'z' as const } : {}) });
  };
  const H = 4.4; // clear height of a storey
  lamp(MAIN + H - 0.25, [[-43.4, -2.6, 1], [-43.4, 2.6, 1], [-37, -2.6, 1], [-37, 2.6, 1], [-40.4, -8, 0], [-40.4, 8, 0]], cool, 0.55, 11, 'tube');
  lamp(LOW + H - 0.25, [[-43.5, -2.8], [-43.5, 3], [-37.6, -2.8], [-37.6, 3], [-40.5, -8.2], [-40.5, 7.2]], warm, 0.5, 11, 'bulkhead');
  lamp(LOW + H - 0.25, [[-31, 0], [-24.5, 0], [-18, 0], [-24.5, 8.4], [-24.5, -8.4], [-16.6, -8], [-33.4, 13.2], [-45, 13.4], [-34, -13.4], [-21, -13], [-30, 13.4], [-19.4, 13]], warm, 0.5, 11, 'bulkhead');
  lamp(3.9, [[-23.7, 5.2], [-30.6, 5.6], [-17, 4.4]], warm, 0.55, 12, 'bulkhead'); // under the helideck
  lamp(4.95, [[-27, -5.3], [-22, -5.3]], cool, 0.6, 12, 'bulkhead'); // under the drill floor
  for (const s of [-1, 1]) lamp(SPLASH + 3.3, [[s * 44, 9], [s * 44, -9], [s * 32, 11.4], [s * 32, -11.4], [s * 19.6, 9], [s * 19.6, -9]], warm, 0.45, 12, 'bulkhead');
  for (const x of [-10.5, -3.5, 3.5, 10.5]) {
    lamp(SPLASH + 1.25, [[x, 4.35]], warm, 0.28, 7, 'bulkhead');
    lamp(LOW + 1.3, [[x, (DZ0 + DZ1) / 2]], red, 0.3, 5, 'bulkhead');
  }
  lamp(MAIN + H - 0.25, [[22.4, -7.4], [27, -7.4], [31.2, -3], [22.4, -1.6], [27, -1.4]], cosy, 0.55, 10, 'hanging');
  lamp(MAIN + H - 0.25, [[22.4, 6], [29.4, 4], [31.4, 8.8]], cosy, 0.5, 10, 'bulkhead');
  for (const s of [-1, 1]) {
    lamp(MAIN + H - 0.25, [[35.2, s * 6.2], [39.5, s * 6.2], [43.8, s * 6.2]], cosy, 0.4, 8, 'bulkhead');
    lamp(MAIN + H - 0.25, [[35.2, s * 8.9], [39.5, s * 8.9], [43.8, s * 8.9], [35.2, s * 3.3], [39.5, s * 3.3], [43.8, s * 3.3]], cosy, 0.38, 6.5, 'bulkhead');
  }
  lamp(MAIN + H - 0.25, [[35.2, 0], [39.5, 0], [43.8, 0]], cosy, 0.42, 8, 'bulkhead');
  lamp(ROOF + 2.95, [[20.4, -3.4, 1], [20.4, 3.4, 1], [26, -3.2, 1], [26, 3.2, 1]], cool, 0.45, 9, 'tube');
  lamp(LOW + H - 0.25, [[22.4, -5.4], [28.4, -4.4], [22.4, 0.1], [28.4, 4.4], [22.4, 6.6], [32, -8], [31, 8.4], [28.4, 0]], warm, 0.52, 11, 'bulkhead');
  lamp(LOW + H - 0.25, [[37.4, -5.5, 0], [43, -5.5, 0], [37.4, -1.3, 0], [43, -1.3, 0], [37.4, 2.7, 0], [43, 2.7, 0], [38, 6.4, 0], [43.4, 6.6, 0]], cool, 0.42, 9, 'tube');
  lamp(LOW + H - 0.25, [[16.6, -10], [16.6, 0], [16.6, 9.6], [23, -13.4], [34, -13.2], [44, -13.2], [24, 13.2], [39, 13.2], [46.5, 12]], warm, 0.45, 11, 'bulkhead');
  // on the walls outside, over the doors
  const wall = (y: number, list: readonly (readonly [number, number])[]) => lamp(y, list, warm, 0.5, 11, 'bulkhead');
  wall(2.7, [[-32.7, -8.1], [-32.7, 8.1], [-48.3, 0], [-44.7, 10.7], [-36.5, -10.7], [-40, 10.7], [-42, -10.7]]);
  wall(2.7, [[18.7, -4.8], [18.7, 4.6], [22.3, 10.7], [31, 10.7], [39.4, 10.7], [29.5, -10.7], [23, -10.7], [43.7, -10.7], [46.3, -6.2], [46.3, 0], [46.3, 6.2]]);
  wall(ROOF + 2.7, [[23.1, -6.7], [23.1, 6.7], [29.3, 0]]);
  wall(LOW + 2.7, [[-48.3, 4], [46.3, -2], [-45.5, -10.7], [28.9, -10.7]]);
  // one in every few has a battery: without current there is a red light in every room and at every door
  const kept: { x: number; y: number; z: number }[] = [];
  for (const l of m.lights) {
    if (l.fixture === 'hanging' || kept.some((p) => Math.abs(p.y - l.pos.y) < 2.6 && Math.hypot(p.x - l.pos.x, p.z - l.pos.z) < 7)) continue;
    l.battery = true;
    kept.push(l.pos);
  }
  // floods: down on the bridge, the helideck, both roofs; they stand on poles
  for (const [x, z, dx, dz] of [[-14.7, 18.7, -0.7, -0.8], [-32.7, 18.7, 0.7, -0.8], [-47.6, -10, 0.8, 0.8], [45.6, 10, -0.8, -0.8], [45.6, -10, -0.8, 0.8], [20, 10, 0.6, -0.6]] as const) {
    m.box(x - 0.06, ROOF, z - 0.06, x + 0.06, ROOF + 4.2, z + 0.06, 'steel_dark', 'metal', 0, { noCollide: true });
    m.light({ kind: 'spot', pos: { x, y: ROOF + 4.3, z }, dir: { x: dx, y: -1, z: dz }, angle: 1.25, color: warm, intensity: 1.1, range: 26, fixture: 'flood' });
  }
  for (const s of [-1, 1]) for (const z of [-2.6, 2.6]) {
    m.box(s * 14.5 - 0.07, MAIN, z - 0.07, s * 14.5 + 0.07, 3.9, z + 0.07, 'steel_dark', 'metal', 0, { noCollide: true });
    m.light({ kind: 'spot', pos: { x: s * 14.4, y: 4, z }, dir: { x: -s * 0.9, y: -0.5, z: z * -0.08 }, angle: 1.1, color: warm, intensity: 0.8, range: 24, fixture: 'flood' });
  }
  // corners of the helideck in green, the ends of both platforms in red
  for (const [x, z] of [[-32.8, 1.2], [-32.8, 18.6], [-14.8, 18.6], [-23.7, 18.7]] as const) m.light({ kind: 'point', pos: { x, y: ROOF + 0.25, z }, color: '#4dff9a', intensity: 0.12, range: 4, fixture: 'nav' });

  // ------------------------------------------------------------------ what nobody reaches: tower, flare, braces, crane, the neighbours
  for (const s of [-1, 1]) m.prop('far_braces', s * 32, SEA, 0);
  m.prop('far_derrick', -24.5, 5.7, -5.3);
  m.prop('far_flare', FLARE.x, MAIN, FLARE.z, FLARE.rot);
  m.box(-35.4, MAIN - 1.2, -18.4, -32.6, MAIN - 0.4, -16, 'steel_yellow', 'metal', 0, { noCollide: true });
  m.prop('far_pedestal', -34, MAIN - 0.4, -17.4, 0.5);
  m.prop('far_platform', -260, SEA, 420, 0.5);
  m.prop('far_platform', 620, SEA, -180, 2.1);
  m.prop('far_supply', 60, SEA, 190, 0.35);

  // ------------------------------------------------------------------ names of places
  const zone = (name: string, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, r: 'outdoor' | 'room' | 'hall' | 'corridor', inside: boolean) => m.zone(name, x0, y0 - 0.5, z0, x1, y1, z1, r, inside);
  zone('North Splash Deck', -50, SPLASH, -B, -X0, LOW - SLAB, B, 'outdoor', false);
  zone('Boat Landing', X0, SPLASH, -B, X1, LOW - SLAB, B, 'outdoor', false);
  zone('Catwalk', -X0, SPLASH, 3, X0, SPLASH + 3, 8, 'outdoor', false);
  zone('Well Deck', -50, LOW, -B, -X0, LT, B, 'hall', false);
  zone('Pump Room', HX0, LOW, -HZ, HX1, LT, HZ, 'hall', true);
  zone('Service Duct', -X0, LOW, DZ0, X0, LOW + 1.45, DZ1, 'corridor', true);
  zone('Lower South Deck', X0, LOW, -B, X1, LT, B, 'hall', false);
  zone('Generator', QX0, LOW, -HZ, 34, LT, HZ, 'hall', true);
  zone('Stores', 34, LOW, -HZ, QX1, LT, HZ, 'room', true);
  zone('North Deck', -50, MAIN, -B, -X0, TOP, B, 'outdoor', false);
  zone('Pipe Hall', HX0, MAIN, -HZ, HX1, TOP, HZ, 'hall', true);
  zone('Process Module', HX1, MAIN, -HZ, -X0, TOP, HZ, 'outdoor', false);
  zone('Bridge', -X0, MAIN, -2.4, X0, 3.3, 2.4, 'outdoor', false);
  zone('South Deck', X0, MAIN, -B, X1, TOP, B, 'outdoor', false);
  zone('Canteen', QX0, MAIN, -HZ, QM, TOP, 1.6, 'room', true);
  zone('Entrance Hall', QX0, MAIN, 1.6, QM, TOP, HZ, 'room', true);
  zone('Cabins', QM, MAIN, -HZ, QX1, TOP, HZ, 'corridor', true);
  zone('Helideck', HX1, ROOF, -4, -X0, ROOF + 8, 19, 'outdoor', false);
  zone('Pipe Hall Roof', HX0, ROOF, -HZ, HX1, ROOF + 8, HZ, 'outdoor', false);
  zone('Control Room', CX0, ROOF, -CZ, CX1, CT, CZ, 'room', true);
  zone('South Roof', QX0, ROOF, -HZ, QX1, ROOF + 8, HZ, 'outdoor', false);

  // ------------------------------------------------------------------ who starts where, and what is fought for
  const E = Math.PI / 2;
  for (const [x, y, z] of [[-49, 0, 5], [-49, 0, -5], [-49, 0, 9], [-49, 0, -9], [-46, 0, 12.2], [-44.5, 0, -14], [-46, 0, -12.2], [-43, 0, -14.4], [-49, LOW, 7], [-49, LOW, -3], [-49, LOW, -8], [-49, LOW, 10]] as const) m.spawn(x, y, z, E, 0);
  for (const [x, y, z] of [[48.6, 0, 5], [48.6, 0, -4], [48.6, 0, 9.4], [48.6, 0, -9.4], [45.6, 0, 12.4], [44, 0, 14.6], [44.4, 0, -12.6], [42.6, 0, -14.6], [48.6, LOW, 7], [48.6, LOW, -5], [48.6, LOW, 3], [48.6, LOW, -9.6]] as const) m.spawn(x, y, z, -E, 1);
  for (const [x, y, z, w] of [[-36, 0, 8.6, E], [-19, 0, 10.4, E], [-36, LOW, 9, E], [-24, LOW, -9.6, 0], [-44, SPLASH, 6, E], [-32, SPLASH, 12.6, E], [-46, ROOF, 0, E], [-30, ROOF, 10, E], [22.6, 0, 4, -E], [31, 0, -2, -E], [36, 0, 0, -E], [22, LOW, -9.6, 0], [44, LOW, 9.4, -E], [44, SPLASH, 6, -E], [26, SPLASH, -12.6, -E], [44, ROOF, -4, -E], [35, ROOF, 7.6, -E], [16, LOW, 8, -E]] as const) m.spawn(x, y, z, w, -1);
  m.capture.push(
    { id: 'A', name: 'Wells', pos: { x: -24.5, y: LOW, z: 0 }, radius: 4.5 },
    { id: 'B', name: 'Bridge', pos: { x: 0, y: MAIN, z: 0 }, radius: 4.5 },
    { id: 'C', name: 'Generator', pos: { x: 28.4, y: LOW, z: 0 }, radius: 4.5 },
  );
  m.hotspots.push({ x: 0, y: 0, z: 0 }, { x: -40.5, y: 0, z: 2.6 }, { x: -21, y: 0, z: -5.3 }, { x: -24.5, y: LOW, z: 0 }, { x: -41, y: LOW, z: -2 }, { x: 0, y: LOW, z: -6.5 }, { x: 0, y: SPLASH, z: 5.2 }, { x: 26, y: 0, z: -5 }, { x: 40, y: 0, z: 0 }, { x: 22, y: ROOF, z: 0 }, { x: 28.4, y: LOW, z: 0 }, { x: 40, y: LOW, z: 2.6 }, { x: -29.4, y: ROOF, z: 9 }, { x: -41, y: ROOF, z: 0 }, { x: 38, y: ROOF, z: 3 }, { x: -44, y: SPLASH, z: 9 }, { x: 44, y: SPLASH, z: -9 });

  m.route('bridge', 'Bridge', 'primary', 'the short way across, seen from both roofs', [[-49, 0, 0], [-47, 0, 0], [-45, 0, 2.6], [-39, 0, 2.6], [-34.4, 0, 8], [-31, 0, 8.6], [-29, 0, 4], [-24, 0, 3.6], [-18, 0, 0], [0, 0, 0], [16, 0, 0], [16.8, 0, -4.8], [21, 0, -4.8], [29, 0, -3.4], [32, 0, 0], [40, 0, 0], [48, 0, 0]]);
  m.route('low', 'Machinery', 'primary', 'wells, duct and generator: noise covers steps', [[-49, LOW, 4], [-46, LOW, 4], [-34, LOW, 6], [-31, LOW, 6], [-31, LOW, 0], [-24.5, LOW, 0], [-18.4, LOW, 0], [-17.4, LOW, -6.5], [-14, LOW, -6.5], [14, LOW, -6.5], [20.5, LOW, -6.9], [28.4, LOW, -4], [33, LOW, -5.5], [35, LOW, -5.5], [45, LOW, -2], [48, LOW, -2]]);
  m.route('splash', 'Catwalk', 'secondary', 'below everything, wet and open', [[-46, SPLASH, 9], [-20, SPLASH, 9], [-18, SPLASH, 5.2], [18, SPLASH, 5.2], [20, SPLASH, 9], [46, SPLASH, 9]]);
  m.route('northroof', 'Helideck', 'secondary', 'high ground over the bridge without cover from the sky', [[-15.6, 0, -10.6], [-15.6, ROOF, -3], [-17.6, ROOF, 4.4], [-29.6, ROOF, 4.4], [-35, ROOF, 7.4], [-41, ROOF, 0], [-41, ROOF, -9]]);
  m.route('southroof', 'Control Room', 'secondary', 'glass on three sides, sees both platforms', [[22, 0, 6], [24.3, 0, 8.6], [32, ROOF, 8.6], [31, ROOF, 0], [27, ROOF, 0], [27, ROOF, 2.6], [21, ROOF, 0], [23, ROOF, -5], [23, ROOF, -8], [30, ROOF, -8.6], [33.3, ROOF, -12.6]]);
  m.route('northsea', 'North Gallery', 'secondary', 'outside round the hall', [[-47, 0, 12], [-43, 0, 12], [-35, 0, 13.2], [-30, 0, 12.4], [-18, 0, 12]]);
  m.route('southsea', 'South Gallery', 'secondary', 'outside round the quarters', [[17, 0, 11.8], [24, 0, 14.4], [29, 0, 14.6], [29, 0, 11.7], [40, 0, 11.8], [46, 0, 12]]);
  m.route('pipehall', 'Pipe Hall', 'secondary', 'close between pipes, the way in from the north end', [[-47, 0, 0], [-45, 0, -3], [-39, 0, 2.6], [-34.4, 0, 8], [-31, 0, 8.6]]);
  m.route('process', 'Process Module', 'secondary', 'past the red button to the roof over it', [[-31, 0, -8.6], [-26, 0, -9], [-18, 0, -8], [-17, 0, -3], [-18, 0, 3]]);
  m.route('cabins', 'Cabins', 'secondary', 'a corridor with rooms on both sides, through the canteen to the entrance', [[48, 0, 0], [40, 0, 0], [31, 0, 0], [27, 0, -0.4], [25.2, 0, 1.4], [25, 0, 3], [22.4, 0, 6]]);
  m.route('wells', 'Well Deck', 'tertiary', 'from the sea stairs up to the north deck', [[-46, LOW, 12], [-43, LOW, 12], [-36.4, 0, 12], [-31, 0, 12.2]]);
  m.route('seastairs', 'Boat Landing', 'tertiary', 'up from the water under the quarters', [[20, SPLASH, 9], [28, SPLASH, 12], [19.4, LOW, 12], [17.4, LOW, 9]]);
  m.route('stores', 'Stores', 'tertiary', 'behind the generator, out to the lower deck', [[28.4, LOW, 4.2], [33, LOW, 4.8], [37.2, LOW, 6.2], [40.8, LOW, 9.8], [43, LOW, 11.2], [46, LOW, 11.2], [48.5, LOW, 7.6]]);

  // ------------------------------------------------------------------ what the platform does (rig.ts), and the raft
  const raft = new MapBuilder();
  raft.box(-1.7, SPLASH - 0.14, -7.5, 1.7, SPLASH, -4.5, 'grate', 'grate', THRU, { profile: 'walkable' });
  for (const z of [-7.35, -4.65]) {
    raft.box(-1.7, SPLASH - 0.62, z - 0.3, 1.7, SPLASH - 0.14, z + 0.3, 'steel_yellow', 'metal');
    raft.rail(-1.7, z, 1.7, z, SPLASH, 1.0);
  }
  for (const z of [-7.9, -4.1]) m.box(-16, SPLASH + 1.5, z - 0.02, 16, SPLASH + 1.54, z + 0.02, 'steel_dark', 'metal', 0, { noCollide: true });
  // small boxes with a lid of their own colour, where a hand goes
  const panel = (x: number, y: number, z: number, vis: VisualMat) => m.cbox(x, y, z, 0.24, 0.3, 0.24, vis, 'metal', 0, { noCollide: true });
  panel(-38.2, LOW + 1.2, -5, 'steel_yellow');
  const machines: MachineDef[] = [
    { kind: 'flare', id: 'flare', name: 'Flare', from: { x: 40, y: ROOF + 9.6, z: 0 }, wind: { x: -3.2, z: 1.8 }, first: 38, every: 100, controls: [{ at: { x: 25.76, y: ROOF + 1.24, z: 0 }, reach: 1.6, secs: 2.5, as: 'push', yaw: -Math.PI / 2 }] },
    { kind: 'power', id: 'power', name: 'Generator', again: 6, back: 75, controls: [{ at: { x: 32.91, y: LOW + 0.95, z: 0 }, secs: 3, as: 'knife', yaw: Math.PI / 2 }] },
    { kind: 'bridge', id: 'bridge', name: 'Bridge', halves: [half(-1), half(1)], warn: 12, both: 4.5, controls: [-2.05, 2.05].map((z) => ({ at: { x: CX0 + 0.26, y: ROOF + 1.25, z }, reach: 1.7, secs: 9, as: 'push' as const, yaw: -Math.PI / 2 })) },
    { kind: 'vent', id: 'mist', name: 'Emergency shutdown', what: 'mist', at: [{ x: -29.5, y: MAIN, z: 4.6 }, { x: -23.6, y: MAIN, z: 2.4 }, { x: -18, y: MAIN, z: -1.6 }], lasts: 20, rest: 40, controls: [{ at: { x: -19.365, y: 1.3, z: -0.6 }, secs: 3, as: 'push', yaw: -Math.PI / 2 }] },
    { kind: 'vent', id: 'steam', name: 'Steam valve', what: 'steam', at: [{ x: -41, y: LOW, z: 4.6 }, { x: -34.6, y: LOW, z: 6 }], lasts: 15, rest: 35, controls: [{ at: { x: -38.2, y: LOW + 1.2, z: -4.72 }, secs: 2, as: 'wheel', on: 'stem', yaw: Math.PI }] },
    { kind: 'shuttle', id: 'raft', name: 'Raft', what: 'raft', part: { boxes: raft.boxes }, stops: [{ name: 'north platform', at: { x: -14.2, y: 0, z: 0 } }, { name: 'south platform', at: { x: 14.2, y: 0, z: 0 } }], speed: 2, cycle: 9, controls: [] },
  ];

  if (!o.bare) addLibrarySolids(m, DEEPWATER_LIBRARY);
  return {
    id: 'deepwater',
    name: 'DEEPWATER',
    subtitle: 'Halden Deep · 140 nautical miles off Cape Varden',
    lore: 'Two drilling platforms and a bridge in a sea without a horizon. The crew was taken off when the pressure in well 6 began to rise. Somebody left the lamps on; somebody else will put them out.',
    machines, flame: FLARE.tip,
    storeys: [SPLASH, LOW, MAIN, ROOF],
    low: [{ min: { x: -X0, y: LOW, z: DZ0 }, max: { x: X0, y: LOW + 1.45, z: DZ1 } }],
    legs: { x: 32, dx: 16.4, z: 14.4, half: LEG },
    boxes: m.boxes, containers: m.containers, props: m.props, lights: m.lights, spawns: m.spawns, zones: m.zones, volumes: m.volumes, capture: m.capture,
    // across the bridge from the helideck's side; both goals on the living platform, one over the other
    siege: { attackFrom: 0, sites: [
      { id: 'A', name: 'Control Room', pos: { x: 21.6, y: ROOF, z: 0 }, radius: 3 },
      { id: 'B', name: 'Generator', pos: { x: 28.4, y: LOW, z: 0 }, radius: 3 },
    ] },
    hills: [
      { id: '1', name: 'Bridge', pos: { x: 0, y: MAIN, z: 0 }, radius: 5 },
      { id: '2', name: 'Pipe Hall', pos: { x: -38.6, y: MAIN, z: 2.6 }, radius: 4.5 },
      { id: '3', name: 'Canteen', pos: { x: 26, y: MAIN, z: -5 }, radius: 4.5 },
      { id: '4', name: 'Catwalk', pos: { x: 0, y: SPLASH, z: 5.2 }, radius: 5 },
    ],
    flags: [
      { team: 0, name: 'Process Module', pos: { x: -31.2, y: MAIN, z: -7.6 } },
      { team: 1, name: 'Canteen', pos: { x: 27, y: MAIN, z: -5 } },
    ],
    hotspots: m.hotspots,
    navCell: 0.5,
    routes: m.routes,
    stairs: m.stairList,
    bounds: { min: { x: -52, y: -14, z: -20 }, max: { x: 52, y: 22, z: 21 } },
    killY: SEA - 1.4,
    waterY: SEA,
    ...(o.bare ? {} : { library: DEEPWATER_LIBRARY }),
    variants: {
      clear_night: {
        id: 'clear_night', name: 'Flare · Night',
        sky: { top: '#020407', horizon: '#080d14', sun: '#a9bfdc' },
        fog: { color: '#070b10', density: 0.006 },
        ambient: 0.4,
        moon: { dir: { x: -0.45, y: -0.82, z: -0.35 }, color: '#a9bfdc', intensity: 0.4 },
        rain: 0, lightning: false, wind: 0.45, waves: 0.55, air: 3, exposure: 1.5, dark: 0.85,
      },
      fog_dawn: {
        id: 'fog_dawn', name: 'Calm · Dawn',
        sky: { top: '#5f7690', horizon: '#e0b796', sun: '#ffd2a1' },
        fog: { color: '#a59f9d', density: 0.0045 },
        ambient: 0.75,
        moon: { dir: { x: -0.75, y: -0.3, z: 0.25 }, color: '#ffcf9c', intensity: 1.6 },
        rain: 0, lightning: false, wind: 0.15, waves: 0.12, air: 5, exposure: 1.0,
      },
      overcast_day: {
        id: 'overcast_day', name: 'Gale · Day',
        sky: { top: '#6f7b87', horizon: '#aeb6bc', sun: '#f1efe9' },
        fog: { color: '#89939b', density: 0.009 },
        ambient: 0.95,
        moon: { dir: { x: 0.3, y: -0.9, z: 0.2 }, color: '#f1efe9', intensity: 1.4 },
        rain: 0.55, lightning: false, wind: 1, waves: 1, air: 6, exposure: 1.0,
      },
    },
  };
}
