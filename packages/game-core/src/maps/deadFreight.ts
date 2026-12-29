import { BoxFlag } from '../world.js';
import { DEAD_FREIGHT_LIBRARY } from './data/arenaLibrary.js';
import type { NightDef } from '../horde.js';
import type { MachineDef, PartDef } from '../machines.js';
import { addLibrarySolids } from './library.js';
import { MapBuilder, type ContainerColor, type MapDef, type VisualMat } from './types.js';

/**
 * DEAD FREIGHT — Meridian South freight yard at first light.
 *
 * Layout (x = along the tracks, west team at -x, east team at +x; z north +):
 *  - North lane: the brick ENGINE SHED (x -22..22, z 15..29) with a locomotive, an
 *    inspection pit (crouch-deep trench) and a gallery along the back wall.
 *  - Centre lane: three tracks of parked freight — boxcars you can climb through
 *    (doors open on both sides), flatcars with containers (crate steps up to the top),
 *    tank cars with narrow coupling gaps. A clear LEVEL CROSSING at x -2..5, with a portal
 *    crane over it that sets a container down in one of the three gaps.
 *  - Either side of them a track that is in use: the MAIN TRACK along the signal box and the
 *    LOADING TRACK along the engine shed. Every 110 s a train takes the one the points are set for.
 *  - South lane: the two-storey SIGNAL BOX (power position, two staircases), the
 *    raised LOADING DOCK with a canopy, the warehouse and a truck lot.
 *  - West yard (team 0): yard office, water tower. East yard (team 1): fuel depot, crew huts.
 * Domination: A Water Tower · B Level Crossing · C Fuel Depot.
 */
/** `bare` leaves the library's models out (for the tool that places them, tools/world/dress.ts). */
export function buildDeadFreight(o: { bare?: boolean } = {}): MapDef {
  const m = new MapBuilder();
  const BAL = 0.15; // ballast top = shed floor
  const PEN = BoxFlag.PENETRABLE;
  const FENCE = BoxFlag.INVISIBLE | BoxFlag.NO_WALK | BoxFlag.SHOOT_THROUGH;
  const VIS = { noCollide: true } as const;
  const T1 = -5, T2 = 1.5, T3 = 8, T4 = 19.5, T5 = 25.5;
  const MAIN = -8.75, LOAD = 12.3; // in use
  /** Cover with a model that fills it: the box stops bullets, the model is what shows. `turn` in quarter circles. */
  const fitted = (prop: string, x: number, y: number, z: number, sx: number, sy: number, sz: number, turn = 0) => {
    const [w, d] = turn % 2 ? [sz, sx] : [sx, sz];
    m.cover(x, y + sy / 2, z, w, sy, d, 'invisible', 'metal');
    m.prop(prop, x, y, z, (turn * Math.PI) / 2);
  };
  const XF = 56, ZF = 30; // fence lines

  // ------------------------------------------------------------------ ground, ballast, track
  const pitHole = { x0: -16, x1: 6, z0: 18.6, z1: 20.4 };
  m.slab(-66, 66, -40, 40, -0.6, 0, 'gravel', 'gravel', [pitHole]);
  const track = (z: number, xa: number, xb: number, ballast = true, skip: [number, number][] = []) => {
    if (ballast) m.box(xa, 0, z - 1.7, xb, BAL, z + 1.7, 'ballast', 'gravel');
    for (const side of [-1, 1]) m.box(xa, BAL + 0.12, z + side * 0.755 - 0.035, xb, BAL + 0.27, z + side * 0.755 + 0.035, 'steel_dark', 'metal', 0, VIS);
    if (!ballast) return;
    for (let x = xa + 0.4; x < xb - 0.2; x += 0.72) {
      if (skip.some(([a, b]) => x > a && x < b)) continue;
      m.box(x - 0.13, BAL, z - 1.3, x + 0.13, BAL + 0.12, z + 1.3, 'sleeper', 'wood', 0, VIS);
    }
  };
  for (const z of [T1, T2, T3]) {
    track(z, -46.5, 46.5);
    track(z, -56, -46.5, false); // into the team sheds (concrete floor, rails only)
    track(z, 46.5, 56, false);
  }
  // the shed roads end short of the water tower and the crew hut
  const STUB: [number, number, number][] = [[T4, -35.9, 42.6], [T5, -47, 47]];
  for (const [z, xa, xb] of STUB) {
    track(z, xa, -22);
    track(z, 22, xb);
    track(z, -22, 22, false); // embedded in the shed floor
  }
  // in use, from one end of the yard to the other and on out of sight
  for (const z of [MAIN, LOAD]) {
    track(z, -56, 56);
    for (const s of [-1, 1]) {
      const [xa, xb] = s < 0 ? [-144, -56] : [56, 144];
      m.box(xa, 0, z - 1.7, xb, BAL, z + 1.7, 'ballast', 'gravel', 0, { noCollide: true, far: true });
      for (const side of [-1, 1]) m.box(xa, BAL + 0.12, z + side * 0.755 - 0.035, xb, BAL + 0.27, z + side * 0.755 + 0.035, 'steel_dark', 'metal', 0, { noCollide: true, far: true });
      for (let x = 56.5; x < 78; x += 0.72) m.box(s * x - 0.13, BAL, z - 1.3, s * x + 0.13, BAL + 0.12, z + 1.3, 'sleeper', 'wood', 0, { noCollide: true, far: true });
      // the gate of the hall they come out of
      m.box(s * 142.6 - 0.1, 0, z - 2.1, s * 142.6 + 0.1, 5.1, z + 2.1, 'rubber', 'metal', 0, { noCollide: true, far: true });
    }
  }
  // buffer stops where the shed roads end
  for (const [z, xa, xb] of STUB) {
    for (const [x, rot] of [[xa + 0.6, Math.PI / 2], [xb - 0.6, -Math.PI / 2]] as const) {
      m.cbox(x, 0.8, z, 0.9, 1.3, 2.6, 'invisible', 'metal');
      m.prop('buffer', x, BAL, z, rot);
    }
  }

  // ------------------------------------------------------------------ rolling stock helpers
  /** Into the map, or into a part of its own that moves. */
  const rolling = (m: MapBuilder) => {
    const bogies = (x0: number, x1: number, z: number) => {
      m.prop('bogie', x0 + 2.1, BAL, z, 0);
      m.prop('bogie', x1 - 2.1, BAL, z, 0);
      m.box(x0 - 0.5, 0.82, z - 0.14, x0, 1.06, z + 0.14, 'steel_dark', 'metal', 0, VIS); // couplers
      m.box(x1, 0.82, z - 0.14, x1 + 0.5, 1.06, z + 0.14, 'steel_dark', 'metal', 0, VIS);
    };
    /** Boxcar with sliding doors on both sides (open = walk-through tunnel). */
    const boxcar = (x0: number, x1: number, z: number, paint: VisualMat, open = true) => {
      const hw = 1.45, FL = 1.25, TOP = 4.1;
      const xm = (x0 + x1) / 2;
      m.box(x0 + 0.5, BAL, z - 1.15, x1 - 0.5, FL - 0.12, z + 1.15, 'invisible', 'metal');
      m.box(x0 + 0.3, 0.86, z - 1.2, x1 - 0.3, FL - 0.12, z + 1.2, 'steel_dark', 'metal', 0, VIS);
      m.box(x0, FL - 0.12, z - hw, x1, FL, z + hw, 'crate', 'wood');
      m.box(x0, FL, z - hw, x0 + 0.12, TOP, z + hw, paint, 'metal', PEN);
      m.box(x1 - 0.12, FL, z - hw, x1, TOP, z + hw, paint, 'metal', PEN);
      for (const side of [-1, 1]) {
        const wz = z + side * (hw - 0.06);
        m.wallX(x0 + 0.12, x1 - 0.12, wz, 0.12, FL, TOP, paint, open ? [{ a: xm - 1.25, b: xm + 1.25, y0: FL, y1: FL + 2.4 }] : [], 'metal', PEN);
        // the door leaf, slid aside when open
        const dz0 = z + side * hw, dz1 = z + side * (hw + 0.09);
        const da = open ? xm + 1.3 : xm - 1.25;
        m.box(da, FL + 0.02, Math.min(dz0, dz1), da + 2.5, FL + 2.5, Math.max(dz0, dz1), paint, 'metal', PEN);
      }
      m.box(x0 - 0.05, TOP, z - hw - 0.06, x1 + 0.05, TOP + 0.16, z + hw + 0.06, paint, 'metal');
      bogies(x0, x1, z);
    };
    /** Flatcar; loads: containers on the deck (+ a crate step up to their roof). */
    const flatcar = (x0: number, x1: number, z: number, load: { c?: { len: number; at: number; color: ContainerColor; brand: number }; crates?: number[] } = {}) => {
      const DECK = 1.15;
      m.box(x0 + 0.5, BAL, z - 1.1, x1 - 0.5, DECK - 0.1, z + 1.1, 'invisible', 'metal');
      m.box(x0 + 0.3, 0.78, z - 1.15, x1 - 0.3, DECK - 0.1, z + 1.15, 'steel_dark', 'metal', 0, VIS);
      m.box(x0, DECK - 0.1, z - 1.35, x1, DECK, z + 1.35, 'steel_dark', 'metal');
      if (load.c) m.container(load.c.at, 0, z, load.c.len, load.c.color, DECK, { brand: load.c.brand });
      for (const cx of load.crates ?? []) m.cbox(cx, DECK + 0.6, z + 0.55, 1.2, 1.2, 1.2, 'crate', 'wood', PEN);
      bogies(x0, x1, z);
    };
    /** Tank car: round tank (visual prop) on a frame; collision is a box hull. */
    const tankcar = (x0: number, x1: number, z: number) => {
      m.box(x0 + 0.4, BAL, z - 1.15, x1 - 0.4, 1.1, z + 1.15, 'invisible', 'metal');
      m.box(x0 + 0.45, 1.1, z - 1.35, x1 - 0.45, 3.8, z + 1.35, 'invisible', 'metal');
      m.prop('tankcar', (x0 + x1) / 2, BAL, z, 0);
      bogies(x0, x1, z);
    };
    return { bogies, boxcar, flatcar, tankcar };
  };
  const { boxcar, flatcar, tankcar } = rolling(m);

  // ------------------------------------------------------------------ centre lane: parked freight
  // T3 boxcars (gap -2..5 = level crossing)
  boxcar(-30.5, -17, T3, 'wagon');
  boxcar(-15.5, -2, T3, 'wagon_alt');
  boxcar(5, 18.5, T3, 'wagon');
  boxcar(20, 33.5, T3, 'wagon_alt', false);
  // T2 flatcars
  flatcar(-44, -31, T2, { crates: [-40, -35.5] });
  flatcar(-29.5, -16.5, T2, { c: { len: 12.19, at: -23, color: 'blue', brand: 2 } });
  flatcar(-15, -2, T2, { c: { len: 6.06, at: -5.45, color: 'red', brand: 5 }, crates: [-9.3] });
  flatcar(5, 18, T2, { c: { len: 6.06, at: 8.45, color: 'teal', brand: 1 }, crates: [12.3] });
  flatcar(19.5, 32.5, T2, { c: { len: 12.19, at: 26, color: 'orange', brand: 6 } });
  flatcar(34, 47, T2, { crates: [36, 42.5] });
  // T1 tank cars (gap -1.2..6)
  tankcar(-40.4, -28.4, T1);
  tankcar(-26.6, -14.6, T1);
  tankcar(-13.2, -1.2, T1);
  tankcar(6, 18, T1);
  tankcar(19.4, 31.4, T1);
  m.zone('Centre Tracks', -34, -0.2, -7, 34, 6, 10, 'outdoor', false);
  m.zone('Level Crossing', -2, -0.2, -7, 6, 6, 10, 'outdoor', false);
  for (const [x, z] of [[-23.75, T3], [-8.75, T3], [11.75, T3]] as const) m.zone('Boxcar', x - 6.6, 1.1, z - 1.4, x + 6.6, 4.1, z + 1.4, 'corridor', true);

  // ------------------------------------------------------------------ north lane: engine shed
  const SH = { x0: -22, x1: 22, z0: 15, z1: 29.2, roof: 9 };
  m.slab(SH.x0, SH.x1, SH.z0, SH.z1, 0, BAL, 'concrete', 'concrete', [pitHole]);
  // inspection pit: concrete trench with steps at both ends
  m.box(-16, -1.45, 18.6, 6, -1.25, 20.4, 'concrete', 'concrete');
  m.box(-16, -1.45, 18.6, 6, BAL, 18.8, 'concrete', 'concrete');
  m.box(-16, -1.45, 20.2, 6, BAL, 20.4, 'concrete', 'concrete');
  m.box(-16.2, -1.45, 18.6, -16, BAL, 20.4, 'concrete', 'concrete');
  m.box(6, -1.45, 18.6, 6.2, BAL, 20.4, 'concrete', 'concrete');
  m.stairs(-16, T4, BAL, -1.25, '+x', 1.4, 2.0, 'concrete', 'concrete');
  m.stairs(6, T4, BAL, -1.25, '-x', 1.4, 2.0, 'concrete', 'concrete');
  m.zone('Inspection Pit', -16, -1.5, 18.6, 6, 0.3, 20.4, 'corridor', true);
  // walls: track doors at both ends, personnel doors and windows on the yard side
  for (const x of [SH.x0, SH.x1]) m.wallZ(SH.z0 - 0.2, SH.z1 + 0.2, x, 0.4, 0, SH.roof, 'brick', [{ a: 17.3, b: 21.7, y0: 0, y1: 5.6 }, { a: 23.3, b: 27.7, y0: 0, y1: 5.6 }], 'concrete');
  m.wallX(SH.x0 - 0.2, SH.x1 + 0.2, SH.z0, 0.4, 0, SH.roof, 'brick', [
    { a: -20, b: -17, y0: 1.3, y1: 3.3 },
    { a: -15.2, b: -13.8 },
    { a: -9, b: -5, y0: 1.3, y1: 3.3 },
    { a: 1, b: 5, y0: 1.3, y1: 3.3 },
    { a: 9.6, b: 11 },
    { a: 15, b: 19, y0: 1.3, y1: 3.3 },
  ], 'concrete');
  m.wallX(SH.x0 - 0.2, SH.x1 + 0.2, SH.z1, 0.4, 0, SH.roof, 'brick', [], 'concrete');
  m.box(SH.x0 - 0.6, SH.roof, SH.z0 - 0.5, SH.x1 + 0.6, SH.roof + 0.25, SH.z1 + 0.5, 'corrugated', 'metal');
  for (let x = -18; x <= 18; x += 6) {
    m.box(x - 0.12, 7.7, SH.z0 + 0.2, x + 0.12, 8.0, SH.z1 - 0.2, 'steel_dark', 'metal', 0, VIS); // trusses
    m.box(x - 0.08, 8.0, 21.9, x + 0.08, SH.roof, 22.1, 'steel_dark', 'metal', 0, VIS);
  }
  for (const x of [-14, -4, 6, 16]) m.cbox(x, SH.roof / 2, 22.5, 0.45, SH.roof, 0.45, 'steel_yellow', 'metal'); // columns
  // gallery along the back wall, stairs at both ends, gap in the railing over the loco
  m.box(-14.5, 4.0, 27.3, 14.5, 4.2, SH.z1 - 0.2, 'grate', 'grate');
  m.rail(-14.5, 27.3, -2.2, 27.3, 4.2);
  m.rail(2.2, 27.3, 14.5, 27.3, 4.2);
  // flights start 1.4 m clear of the end walls: a landing to step on, not a wall (flow audit)
  m.stairs(-20.4, 28.1, BAL, 4.2, '+x', 1.5, 5.9);
  m.stairs(20.4, 28.1, BAL, 4.2, '-x', 1.5, 5.9);
  m.zone('Engine Shed', SH.x0, -0.2, SH.z0, SH.x1, SH.roof, SH.z1, 'hall', true);
  m.zone('Gallery', -21.6, 2.6, 27.3, 21.6, 7, SH.z1, 'hall', true);
  // locomotive on road 5: running boards at 1.4, cab and long hood
  m.box(-9, BAL, 24.4, 8, 1.25, 26.6, 'invisible', 'metal');
  m.box(-9.3, 1.25, 23.9, 8.3, 1.4, 27.1, 'invisible', 'metal');
  m.box(-9, 1.4, 24.1, -5.2, 4.35, 26.9, 'invisible', 'metal');
  m.box(-5.2, 1.4, 24.6, 7.4, 3.95, 26.4, 'invisible', 'metal');
  m.box(7.4, 1.4, 24.6, 8.2, 2.7, 26.4, 'invisible', 'metal');
  m.prop('loco', -0.5, BAL, T5, 0);
  m.prop('bogie', -6.1, BAL, T5, 0, false, 1.08);
  m.prop('bogie', 5.1, BAL, T5, 0, false, 1.08);
  // flatcar with wheel sets on road 4 (vaultable cover), workshop clutter
  flatcar(9, 19, T4, { crates: [11.5, 16.5] });
  for (const [x, z, s] of [[-19, 16.4, 1.2], [-19, 17.6, 1.0], [-20.4, 16.5, 1.2], [19.6, 23, 1.2], [-11, 22.6, 1.0], [14, 28, 1.2], [-17.5, 28.3, 1.0]] as const) m.cbox(x, BAL + s / 2, z, s, s, s, 'crate', 'wood', PEN);
  // armourer's clutter on the workbench (3dassets.dev CC0)
  m.prop('gun_case', -6.9, BAL + 0.955, 15.66, 0.12);
  m.prop('ammo_can', -5.4, BAL + 0.955, 15.6, 0.4);
  m.prop('ammo_box', -4.7, BAL + 0.955, 15.7, -0.3);
  m.prop('helmet', -7.6, BAL + 0.955, 15.6, 1.1);
  m.prop('plate_carrier', -16.2, BAL, 28.9, 0.5);
  m.prop('backpack', -12.4, BAL, 22.5, -0.8);

  // ------------------------------------------------------------------ south lane: signal box
  const BX0 = -1, BX1 = 5, BZ0 = -14.7, BZ1 = -10.7, UP = 3.6;
  /** The two levers of the frame that do something: the points, and the signal that asks for a train. */
  const LEVERS = [1.454, 2.546] as const;
  m.box(BX0, 0, BZ0, BX1, 0.05, BZ1, 'concrete', 'concrete');
  m.wallX(BX0 - 0.125, BX1 + 0.125, BZ0, 0.25, 0, UP - 0.2, 'brick', [{ a: 0.5, b: 2.5, y0: 1.2, y1: 2.2 }], 'concrete');
  m.wallX(BX0 - 0.125, BX1 + 0.125, BZ1, 0.25, 0, UP - 0.2, 'brick', [{ a: 1.5, b: 3.5, y0: 1.2, y1: 2.2 }], 'concrete');
  m.wallZ(BZ0, BZ1, BX0, 0.25, 0, UP - 0.2, 'brick', [{ a: -14.3, b: -13.1 }], 'concrete');
  m.wallZ(BZ0, BZ1, BX1, 0.25, 0, UP - 0.2, 'brick', [{ a: -14.3, b: -13.1 }], 'concrete');
  // inner stair up along the north wall (a steep signalman's stair), hole in the upper floor.
  // It starts 1.3 m off the east wall so it is walked onto head-on (flow audit: the old flight
  // began against the wall and could only be entered sideways, which bots never managed).
  m.stairs(3.6, -11.55, 0.05, UP, '-x', 1.3, 3.25);
  m.slab(BX0 - 0.125, BX1 + 0.125, BZ0 - 0.125, BZ1 + 0.125, UP - 0.2, UP, 'crate', 'wood', [{ x0: 0.35, x1: 3.6, z0: -12.2, z1: -10.9 }]);
  m.rail(0.35, -12.25, 3.6, -12.25, UP);
  m.rail(3.65, -12.2, 3.65, -10.9, UP);
  // upper cabin: window band on every side, door to the outside landing
  const band = { y0: UP + 1.0, y1: UP + 2.2 };
  m.wallX(BX0 - 0.1, BX1 + 0.1, BZ0, 0.2, UP, UP + 3, 'superstructure', [{ a: -0.6, b: 4.6, ...band }]);
  m.wallX(BX0 - 0.1, BX1 + 0.1, BZ1, 0.2, UP, UP + 3, 'superstructure', [{ a: -0.6, b: 4.6, ...band }]);
  m.wallZ(BZ0, BZ1, BX0, 0.2, UP, UP + 3, 'superstructure', [{ a: -14.3, b: -11.1, ...band }]);
  m.wallZ(BZ0, BZ1, BX1, 0.2, UP, UP + 3, 'superstructure', [{ a: -14.3, b: -13.1, y0: UP, y1: UP + 2.3 }, { a: -12.7, b: -11.1, ...band }]);
  for (const z of [BZ0, BZ1]) m.box(-0.6, band.y0, z - 0.03, 4.6, band.y1, z + 0.03, 'glass', 'glass', BoxFlag.SHOOT_THROUGH);
  m.box(BX0 - 0.03, band.y0, -14.3, BX0 + 0.03, band.y1, -11.1, 'glass', 'glass', BoxFlag.SHOOT_THROUGH);
  m.box(BX1 - 0.03, band.y0, -12.7, BX1 + 0.03, band.y1, -11.1, 'glass', 'glass', BoxFlag.SHOOT_THROUGH);
  // roof: no overhang on the east side, where a ladder climbs from the landing
  m.box(BX0 - 0.5, UP + 3, BZ0 - 0.5, BX1 + 0.1, UP + 3.25, BZ1 + 0.5, 'corrugated', 'metal');
  // (north of the door, so the walk from the stair landing to the door does not brush it)
  m.ladder(BX1 + 0.1, -12.8, UP, UP + 3.25, '-x', 0.6);
  // zipline from the water tower down onto the signal box roof (rides both ways)
  m.zipline({ x: -39.5, y: 15.2, z: 17.1 }, { x: 1.5, y: UP + 3.25 + 2.15, z: -12.7 });
  fitted('lever_frame', 2, UP, -14.15, 4.2, 0.9, 0.6);
  // outside stair along the south wall to a landing at the east door
  m.stairs(-2.4, -15.5, 0, UP, '+x', 1.35, 6.7, 'grate', 'grate');
  m.box(4.3, UP - 0.2, -16.17, 6.8, UP, BZ0 - 0.125, 'grate', 'grate');
  m.box(BX1 + 0.125, UP - 0.2, BZ0 - 0.125, 6.8, UP, -12, 'grate', 'grate'); // runs on past the door to the roof ladder
  m.rail(4.3, -16.22, 6.8, -16.22, UP);
  m.rail(6.85, -16.17, 6.85, -12, UP);
  m.rail(5.2, -11.95, 6.8, -11.95, UP);
  m.zone('Relay Room', BX0, -0.1, BZ0, BX1, UP - 0.2, BZ1, 'room', true);
  m.zone('Signal Box', BX0, UP - 0.2, BZ0, BX1, UP + 3, BZ1, 'room', true);

  // ------------------------------------------------------------------ south lane: loading dock + warehouse
  const DK = 1.2;
  m.box(-34, 0, -22, 16, DK, -17, 'concrete', 'concrete');
  m.box(-34, DK, -17.35, 16, DK + 0.012, -17.05, 'steel_yellow', 'metal', 0, VIS);
  m.stairs(-38, -19.5, 0, DK, '+x', 5, 4, 'concrete', 'concrete');
  m.stairs(20, -19.5, 0, DK, '-x', 5, 4, 'concrete', 'concrete');
  m.box(-34.2, 5.2, -23, 16.2, 5.4, -16.6, 'corrugated', 'metal');
  for (const x of [-30, -20, -10, 0, 10]) m.cbox(x, (DK + 5.2) / 2, -21.4, 0.35, 5.2 - DK, 0.35, 'steel_yellow', 'metal');
  for (const [x, z, s] of [[-28, -19, 1.2], [-27, -18.4, 1.0], [-16, -20.6, 1.2], [-16, -20.6, 1.2], [-6, -18.4, 1.2], [6, -20.4, 1.2], [7.1, -20.5, 1.0], [12, -18.3, 1.2]] as const) m.cbox(x, DK + s / 2, z, s, s, s, 'crate', 'wood', PEN);
  m.cbox(-16, DK + 1.8, -20.6, 1.2, 1.2, 1.2, 'crate', 'wood', PEN);
  m.zone('Loading Dock', -38, -0.2, -22, 20, 5.2, -16.2, 'outdoor', false);
  // warehouse at dock height, roller doors onto the platform
  const WX0 = -34, WX1 = -4, WZ0 = -29.8, WZ1 = -22;
  m.box(WX0 + 0.1, 0, WZ0 + 0.2, WX1 - 0.1, DK, WZ1, 'concrete', 'concrete'); // inside the wall faces (no z-fighting)
  m.wallX(WX0, WX1, WZ1 - 0.15, 0.3, DK, 6.5, 'corrugated', [{ a: -28, b: -24, y0: DK, y1: 4.4 }, { a: -16, b: -12, y0: DK, y1: 4.4 }, { a: -8, b: -6.8, y0: DK, y1: 3.5 }], 'metal', PEN);
  m.wallX(WX0, WX1, WZ0 + 0.15, 0.3, 0, 6.5, 'corrugated', [], 'metal', PEN);
  m.wallZ(WZ0, WZ1, WX0, 0.3, 0, 6.5, 'corrugated', [{ a: -27, b: -25.6, y0: DK, y1: 3.5 }], 'metal', PEN);
  m.wallZ(WZ0, WZ1, WX1, 0.3, 0, 6.5, 'corrugated', [{ a: -27.5, b: -24.5, y0: DK, y1: 4.4 }], 'metal', PEN);
  m.box(WX0 - 0.3, 6.5, WZ0 - 0.3, WX1 + 0.3, 6.7, WZ1 + 0.3, 'corrugated', 'metal');
  m.stairs(-36.4, -26.3, 0, DK, '+x', 1.4, 2.2, 'concrete', 'concrete');
  // racking (steel frames with crates) and a forklift
  for (const [x0, x1] of [[-31, -22], [-18, -9]] as const) {
    m.box(x0, DK + 1.58, -27.6, x1, DK + 1.67, -26.4, 'invisible', 'metal');
    m.box(x0, DK + 3.0, -27.6, x1, DK + 3.12, -26.4, 'invisible', 'metal');
    for (let x = x0; x <= x1 + 0.01; x += (x1 - x0) / 3) m.box(x - 0.05, DK, -27.6, x + 0.05, DK + 3.2, -26.4, 'invisible', 'metal', BoxFlag.SHOOT_THROUGH); // open lattice
    for (let x = x0 + (x1 - x0) / 6; x < x1; x += (x1 - x0) / 3) m.prop('rack_bay', x, DK, -27, 0);
    for (let x = x0 + 1.5; x < x1; x += 3) m.cbox(x, DK + 0.55, -27, 1.6, 1.1, 1.1, 'crate', 'wood', PEN);
  }
  m.zone('Warehouse', WX0, -0.2, WZ0, WX1, 6.5, WZ1, 'hall', true);
  // truck lot: trailer, tractor unit, container stack
  m.box(-4, 0, -30, 36, 0.03, -22.5, 'asphalt', 'asphalt');
  m.box(2, 1.15, -27.25, 13.5, 4.0, -24.75, 'wagon_alt', 'metal', PEN);
  m.box(2.1, 0.03, -27.2, 13.4, 1.15, -24.8, 'invisible', 'metal', BoxFlag.SHOOT_THROUGH); // nobody crawls under it, bullets do
  m.box(2.95, 0.03, -27.2, 6.75, 1.05, -24.8, 'invisible', 'metal', PEN); // wheels
  m.prop('road_trailer', 7.75, 0.03, -26, 0);
  // parked vehicles (3dassets.dev CC0 models via blender/importers/ext_props.py): low cover in the lot
  m.prop('van', -2.6, 0.03, -26.3, Math.PI / 2);
  m.box(-3.78, 0.03, -28.95, -1.42, 2.36, -23.65, 'invisible', 'metal', PEN, { prop: m.props.length - 1 });
  m.prop('car_sedan', 0.45, 0.03, -26.1, Math.PI / 2);
  m.box(-0.52, 0.03, -28.6, 1.42, 0.98, -23.6, 'invisible', 'metal', PEN, { prop: m.props.length - 1 });
  m.box(-0.42, 0.98, -27.3, 1.32, 1.52, -24.6, 'invisible', 'metal', PEN, { prop: m.props.length - 1 });
  m.prop('car_suv', 34.0, 0.03, -26.3, -Math.PI / 2);
  m.box(32.95, 0.03, -28.75, 35.05, 1.85, -23.85, 'invisible', 'metal', PEN, { prop: m.props.length - 1 });
  // 'room' archetype: doors open toward the tractor, blind end at the SUV: a dead-end hide
  m.container(26, 0, -26.4, 12.19, 'teal', 0.03, { brand: 4, room: true });
  m.container(23, 1, -26.4, 6.06, 'grey', 0.03, { brand: 3 });
  m.zone('Truck Lot', -4, -0.2, -30, 36, 6, -22.5, 'outdoor', false);

  // ------------------------------------------------------------------ west yard (team 0)
  const OX0 = -52, OX1 = -44, OZ0 = -22, OZ1 = -15;
  m.box(OX0, 0, OZ0, OX1, 0.2, OZ1, 'concrete', 'concrete');
  m.wallX(OX0 - 0.125, OX1 + 0.125, OZ1, 0.25, 0, 3.2, 'brick', [{ a: -50, b: -48.8 }, { a: -47, b: -45, y0: 1.1, y1: 2.2 }], 'concrete');
  m.wallX(OX0 - 0.125, OX1 + 0.125, OZ0, 0.25, 0, 3.2, 'brick', [{ a: -49.6, b: -48.4, y0: 1.1, y1: 2.2 }], 'concrete');
  m.wallZ(OZ0, OZ1, OX0, 0.25, 0, 3.2, 'brick', [], 'concrete');
  m.wallZ(OZ0, OZ1, OX1, 0.25, 0, 3.2, 'brick', [{ a: -19.6, b: -18.4 }, { a: -17.2, b: -15.8, y0: 1.1, y1: 2.2 }], 'concrete');
  m.wallZ(OZ0, OZ1, -48, 0.15, 0.2, 3.2, 'wall_inner', [{ a: -20, b: -18.8 }], 'concrete', PEN);
  m.box(OX0 - 0.3, 3.2, OZ0 - 0.3, OX1 + 0.3, 3.45, OZ1 + 0.3, 'corrugated', 'metal');
  m.zone('Yard Office', OX0, -0.1, OZ0, OX1, 3.2, OZ1, 'room', true);
  // water tower (A)
  for (const [dx, dz] of [[-1.8, -1.8], [1.8, -1.8], [-1.8, 1.8], [1.8, 1.8]] as const) m.cbox(-40 + dx, 4, 17.6 + dz, 0.35, 8, 0.35, 'invisible', 'metal');
  m.box(-42.7, 8, 14.9, -37.3, 12.6, 20.3, 'invisible', 'metal');
  m.prop('watertower', -40, 0, 17.6, 0.3);
  // sleeper stacks and rail bundles: waist-high cover in the yards
  // (placed cover: the flow audit counts anything untagged in a lane as clutter)
  const stack = (x: number, z: number, along: 'x' | 'z', h = 0.9) => along === 'x' ? m.cover(x, h / 2, z, 2.6, h, 1.4, 'sleeper', 'wood', PEN) : m.cover(x, h / 2, z, 1.4, h, 2.6, 'sleeper', 'wood', PEN);
  stack(-35.6, 15.8, 'z', 1.15); stack(-41, 22.2, 'x'); stack(-44, -11.8, 'x'); stack(-38, -12.2, 'z', 1.15); stack(-31, 15.8, 'x');
  // ladder up the west face of the tank: a long, exposed climb to the highest perch on the map
  m.ladder(-42.7, 18.6, 0, 12.6, '+x', 0.6);
  m.zone('Water Tower', -46, -0.2, 13.9, -34, 13, 23, 'outdoor', false);
  m.zone('West Yard', -56, -0.2, -30, -34, 10, 30, 'outdoor', false);

  // ------------------------------------------------------------------ east yard (team 1)
  // fuel depot (C): two tanks inside a low bund wall
  m.box(38, 0, -11.1, 43, 0.9, -10.7, 'concrete', 'concrete');
  m.box(46, 0, -11.1, 50, 0.9, -10.7, 'concrete', 'concrete');
  m.box(38, 0, -23.1, 41, 0.9, -22.7, 'concrete', 'concrete');
  m.box(44, 0, -23.1, 50, 0.9, -22.7, 'concrete', 'concrete');
  m.box(37.8, 0, -23.1, 38.2, 0.9, -17.9, 'concrete', 'concrete');
  m.box(37.8, 0, -14.9, 38.2, 0.9, -10.7, 'concrete', 'concrete');
  m.box(49.8, 0, -23.1, 50.2, 0.9, -10.7, 'concrete', 'concrete');
  for (const z of [-13.9, -19.4]) {
    m.box(40, 0, z - 1.4, 48, 3.3, z + 1.4, 'invisible', 'metal');
    m.prop('fueltank', 44, 0, z, 0);
  }
  m.ladder(48, -13.9, 0, 3.3, '-x', 0.6); // up onto the north fuel tank
  m.zone('Fuel Depot', 38, -0.2, -22.9, 50, 6, -10.9, 'outdoor', false);
  // pump house against the east fence
  m.box(52, 0, -18, 55.8, 0.15, -13, 'concrete', 'concrete');
  m.wallZ(-18, -13, 52, 0.25, 0, 2.8, 'brick', [{ a: -16.2, b: -15 }], 'concrete');
  m.wallX(52, 55.8, -18, 0.25, 0, 2.8, 'brick', [], 'concrete');
  m.wallX(52, 55.8, -13, 0.25, 0, 2.8, 'brick', [{ a: 53.2, b: 54.8, y0: 1.1, y1: 2.0 }], 'concrete');
  fitted('pump', 54.3, 0.15, -14.1, 2.2, 1.2, 1.4);
  m.box(51.7, 2.8, -18.3, 56, 3.0, -12.7, 'corrugated', 'metal');
  m.zone('Pump House', 52, -0.1, -18, 55.8, 2.8, -13, 'room', true);
  // crew hut (east) and foreman's cabin (west): portable cabins on blocks, door toward the centre;
  // each screens the north door of its team's shed
  const cabin = (s: 1 | -1, name: string, at: number) => {
    const xa = s * at, xb = s * (at + 6), x0 = Math.min(xa, xb), x1 = Math.max(xa, xb);
    m.box(x0, 0, 14.4, x1, 0.45, 18.8, 'invisible', 'metal');
    m.box(x0, 0.3, 14.4, x1, 0.45, 18.8, 'crate', 'wood');
    const span = (a: number, b: number) => ({ a: Math.min(s * (at + a), s * (at + b)), b: Math.max(s * (at + a), s * (at + b)) });
    const win = span(3.5, 5), door = span(1, 2.1);
    m.wallX(x0, x1, 14.4, 0.12, 0.45, 3.0, 'wagon_alt', [door, { ...win, y0: 1.4, y1: 2.3 }], 'metal', PEN);
    m.wallX(x0, x1, 18.8, 0.12, 0.45, 3.0, 'wagon_alt', [{ ...span(2, 4), y0: 1.4, y1: 2.3 }], 'metal', PEN);
    m.wallZ(14.4, 18.8, xa, 0.12, 0.45, 3.0, 'wagon_alt', [{ a: 16, b: 17.1 }], 'metal', PEN);
    m.wallZ(14.4, 18.8, xb, 0.12, 0.45, 3.0, 'wagon_alt', [], 'metal', PEN);
    m.box(x0 - 0.2, 3.0, 14.2, x1 + 0.2, 3.15, 19, 'steel_dark', 'metal');
    m.zone(name, x0, 0.3, 14.4, x1, 3, 18.8, 'room', true);
  };
  cabin(1, 'Crew Hut', 44);
  cabin(-1, "Foreman's Cabin", 45); // a metre further out: the water tower ladder needs its foot free
  stack(40, 16.6, 'x'); stack(35.5, 15.8, 'z', 1.15); stack(41, -5, 'x'); stack(40.5, -25, 'x'); stack(31, 15.8, 'x');
  m.zone('East Yard', 34, -0.2, -30, 56, 10, 30, 'outdoor', false);

  // ------------------------------------------------------------------ team sheds (spawn rooms)
  // Flow audit: the two yards saw each other end to end down the gaps between the trains, so
  // nine of twelve team spawns were in an enemy spawn's sight. Each team now spawns in a shed
  // across its yard throat: three track portals face the centre (one per lane between the
  // trains), a cargo door and a personnel door lead north and south. Five ways out, cover inside,
  // and the portals sit on the track lines, where parked rolling stock blocks the long views.
  const SHED_IN = 46.5, SHED_OUT = 55.8, SZ0 = -6.9, SZ1 = 10.4, SHED_H = 6.6;
  const teamShed = (s: 1 | -1, name: string, paint: VisualMat) => {
    const xi = s * SHED_IN, xo = s * SHED_OUT, x0 = Math.min(xi, xo), x1 = Math.max(xi, xo);
    // floor between the walls (not under them: coplanar end faces would z-fight)
    m.box(s > 0 ? xi + 0.2 : xo + 0.15, 0, SZ0 + 0.2, s > 0 ? xo - 0.15 : xi - 0.2, BAL, SZ1 - 0.2, 'concrete', 'concrete');
    const portal = (t: number) => ({ a: t - 1.8, b: t + 1.8, y0: 0, y1: 5.2 });
    m.wallZ(SZ0, SZ1, xi, 0.4, 0, SHED_H, 'corrugated', [portal(T1), portal(T2), portal(T3)], 'metal');
    m.wallZ(SZ0, SZ1, xo, 0.3, 0, SHED_H, 'corrugated', [], 'metal');
    // cargo door at the fence end, personnel door near the portals
    const doors = [{ a: s * 53 - 1.6, b: s * 53 + 1.6, y0: 0, y1: 3.6 }, { a: s * 48.3 - 0.6, b: s * 48.3 + 0.6, y0: 0, y1: 2.3 }].map((o) => ({ ...o, a: Math.min(o.a, o.b), b: Math.max(o.a, o.b) }));
    m.wallX(x0, x1, SZ0, 0.4, 0, SHED_H, 'corrugated', doors, 'metal');
    m.wallX(x0, x1, SZ1, 0.4, 0, SHED_H, 'corrugated', doors, 'metal');
    m.box(x0 - 0.3, SHED_H, SZ0 - 0.4, x1 + 0.3, SHED_H + 0.22, SZ1 + 0.4, 'corrugated', 'metal');
    for (const z of [-3.25, 4.75]) m.box(x0, SHED_H - 0.5, z - 0.12, x1, SHED_H - 0.2, z + 0.12, 'steel_dark', 'metal', 0, VIS); // roof beams
    // a brake van under repair on the middle road: cover inside, and it closes the T2 sight line
    boxcar(Math.min(s * 49.2, s * 55.4), Math.max(s * 49.2, s * 55.4), T2, paint);
    // waist-high cover between the roads: a parts rack and a cable drum, both against walls
    m.cover(s * 54.6, 0.55, 9.3, 1.4, 1.1, 1.4, 'crate', 'wood', PEN);
    m.zone(name, x0, -0.2, SZ0, x1, SHED_H, SZ1, 'hall', true);
  };
  teamShed(-1, 'Wagon Works', 'wagon');
  teamShed(1, 'Diesel Depot', 'wagon_alt');

  // destructible cover: plank crates that rifles chew through (hp per crate)
  // (in the north track gap they sit against the flatcars, so the gap stays 2.5 m wide)
  for (const [x, z] of [[-36, 3.3], [-26, -12.5], [30, 3.3], [26, -12], [-12, 3.3], [14, 3.3]] as const) m.destructible(x - 0.65, 0, z - 0.65, x + 0.65, 1.05, z + 0.65, 'crate', 'wood', 260).role = 'cover';

  // ------------------------------------------------------------------ yard furniture
  // floodlight towers
  // (the north pair and the relay cabinets stand against the engine shed wall, out of the apron)
  const towers: [number, number, number][] = [[-24, -11.3, 1], [24, -11.3, -1], [-28, 15, 1], [28, 15, -1]];
  for (const [x, z] of towers) {
    m.cover(x, 7.8, z, 0.44, 14.4, 0.44, 'invisible', 'metal');
    m.prop('light_mast', x, 0, z, 0);
    m.cover(x, 0.3, z, 1.2, 0.6, 1.2, 'concrete', 'concrete');
  }
  fitted('relay_small', -20, 0, 14.4, 0.6, 1.0, 0.6, 2);
  fitted('relay_small', 20, 0, -10.95, 0.6, 1.0, 0.6);
  fitted('relay_cabinet', -12, 0, -11.1, 1.6, 1.2, 0.8);
  fitted('relay_cabinet', 12, 0, 14.3, 1.6, 1.2, 0.8, 2);
  for (const [x, z, rot] of [[-36, -6.85, 0], [36, 10.2, Math.PI], [-36, 10.2, 0], [36, -6.85, Math.PI], [-20, 3.6, 0], [20, -0.6, Math.PI]] as const) m.prop('signal', x, 0, z, rot);

  // ------------------------------------------------------------------ boundary fence (+ invisible walls)
  const fenceLine = (x0: number, z0: number, x1: number, z1: number) => {
    m.box(x0, 0, z0, x1, 2.6, z1, 'chainlink', 'metal', 0, VIS);
    // posts along the fence, not across its thickness as well
    const along = Math.abs(x1 - x0) > Math.abs(z1 - z0), len = along ? Math.abs(x1 - x0) : Math.abs(z1 - z0);
    for (let t = 0; t <= len; t += 3) {
      const px = along ? Math.min(x0, x1) + t : (x0 + x1) / 2, pz = along ? (z0 + z1) / 2 : Math.min(z0, z1) + t;
      m.cbox(px, 1.35, pz, 0.08, 2.7, 0.08, 'steel_dark', 'metal', 0, VIS);
    }
  };
  fenceLine(-XF, -ZF, XF, -ZF + 0.03);
  fenceLine(-XF, ZF - 0.03, XF, ZF);
  for (const x of [-XF, XF - 0.03]) for (const [a, b] of [[-ZF, MAIN - 2.2], [MAIN + 2.2, LOAD - 2.2], [LOAD + 2.2, ZF]] as const) fenceLine(x, a, x + 0.03, b);
  m.box(-XF - 0.5, 0, -ZF - 0.5, XF + 0.5, 14, -ZF, 'invisible', 'metal', FENCE);
  m.box(-XF - 0.5, 0, ZF - 0.6, XF + 0.5, 14, ZF + 0.5, 'invisible', 'metal', FENCE);
  m.box(-XF - 0.5, 0, -ZF, -XF, 14, ZF, 'invisible', 'metal', FENCE);
  m.box(XF, 0, -ZF, XF + 0.5, 14, ZF, 'invisible', 'metal', FENCE);

  // ------------------------------------------------------------------ distant Port Meridian (visual only)
  const far = { noCollide: true, far: true } as const;
  const KERB = 0.08;
  // a road along the south fence, gravel on the other sides
  m.box(-210, -0.3, -112, 210, KERB, -40.3, 'asphalt', 'concrete', 0, far);
  m.box(-210, -0.3, -40.3, 210, 0.14, -40, 'concrete', 'concrete', 0, far);
  for (let x = -150; x < 150; x += 9) m.box(x, KERB, -43.06, x + 3.5, KERB + 0.012, -42.94, 'superstructure', 'concrete', 0, far);
  m.box(-210, -0.3, 40, 210, 0, 175, 'gravel', 'gravel', 0, far);
  for (const s of [-1, 1]) m.box(s < 0 ? -210 : 66, -0.3, -40, s < 0 ? -66 : 210, 0, 40, 'gravel', 'gravel', 0, far);
  // the freight district around the yard, doors towards it (props: visual only)
  for (const [x, kind, back] of [[-142, 'a', 0], [-113, 'b', 2], [-82, 'a', 1], [-52, 'b', 0], [-22, 'a', 2], [8, 'b', 1], [38, 'a', 0], [67, 'b', 2], [96, 'a', 1], [126, 'b', 0], [155, 'a', 2]] as const) m.prop(`far_hall_${kind}`, x, KERB, -53.5 - back, 0);
  for (const [z, kind, back] of [[-26, 'a', 0], [33, 'a', 1]] as const) m.prop(`far_hall_${kind}`, -86 - back, 0, z, Math.PI / 2);
  for (const [z, kind, back] of [[-24, 'b', 2], [35, 'b', 4]] as const) m.prop(`far_hall_${kind}`, 86 + back, 0, z, -Math.PI / 2);
  // where the trains come from: the sheds of the next yard, gates open
  for (const s of [-1, 1]) for (const z of [MAIN, LOAD + 7.6]) m.prop('far_hall_a', s * 150, 0, z, (-s * Math.PI) / 2);
  // behind the road the quay: ship-to-shore cranes, some with the boom folded up
  for (const [x, up] of [[-128, 0], [-84, 1], [-30, 0], [28, 0], [74, 1], [124, 0]] as const) m.prop(up ? 'far_crane_up' : 'far_crane', x, 0, -92, Math.PI);
  // north of the tracks the city: housing and offices first, the towers behind
  for (const [x, z, kind, k] of [
    [-168, 96, 'far_flats', 1], [-128, 88, 'far_block_c', 1], [-92, 98, 'far_flats', 1.05], [-54, 86, 'far_block_c', 0.95], [-18, 97, 'far_block_a', 0.9], [16, 88, 'far_flats', 0.92], [54, 95, 'far_block_c', 1.05], [92, 87, 'far_flats', 1], [130, 98, 'far_block_a', 1], [168, 90, 'far_block_c', 1],
    [-146, 138, 'far_block_a', 1.15], [-104, 146, 'far_block_b', 1], [-66, 136, 'far_block_a', 1.25], [-32, 148, 'far_block_b', 1.2], [4, 140, 'far_block_b', 0.92], [38, 150, 'far_block_a', 1.4], [74, 138, 'far_block_b', 1.12], [112, 148, 'far_block_a', 1.2], [150, 140, 'far_block_b', 0.95],
  ] as const) m.prop(kind, x, 0, z, Math.PI, false, k);

  // ------------------------------------------------------------------ props (cosmetic)
  for (const [x, z] of [[-33, -11], [-32.4, -11.4], [41, -6.6], [36.6, -20.6], [-12.4, 16.3], [18.6, 16.3], [3, -23.2], [-38, -24.5]] as const) m.prop('barrel', x, z > 15 ? BAL : 0, z, x * 0.7, true);
  for (const [x, z] of [[-45.5, -19.8], [-50.5, -19.6], [48.3, 17], [-49.3, 17]] as const) m.prop('chair', x, z > 0 ? 0.45 : 0.2, z, x, true);
  m.prop('monitor', -50.4, 1.0, -20.6, Math.PI, true);
  m.prop('monitor', 1.2, UP + 0.9, -14.15, Math.PI, true);
  m.prop('monitor', 2.8, UP + 0.9, -14.15, Math.PI, true);
  for (const [x, y, z] of [[-6.6, BAL + 0.9, 16.1], [8.4, BAL + 0.9, 16.1], [-45.8, 1.0, -20.8]] as const) m.prop('toolbox', x, y, z, x, true);
  for (const [x, y, z] of [[-21.6, BAL, 16.4], [21.3, BAL, 27.8], [-1.6, 0.05, -11.3], [-33.6, DK, -23.2], [44.3, 0.45, 14.9]] as const) m.prop('extinguisher', x, y, z, 0, true);
  for (const [x, y, z] of [[-24, DK, -18.2], [-23.4, DK, -18.6], [-2, DK, -20.8], [34.4, 0, 9], [-31.5, 0, -12.6]] as const) m.prop('smallcrate', x, y, z, x * 0.37, true);
  for (const [x, z] of [[51, -19], [51.4, -19.4], [-21, 18.5]] as const) m.prop('gascyl', x, z > 15 ? BAL : 0, z, 0, true);
  m.prop('cup', 1.6, UP + 0.9, -14, 0, true);
  m.prop('rope', -20.4, BAL, 26.8, 0, false);

  // ------------------------------------------------------------------ lights
  const sodium = '#ffb35a', warm = '#ffd9a0', cool = '#d6e6ff', red = '#ff3b2f';
  for (const [x, z, dir] of towers) {
    m.light({ kind: 'spot', pos: { x: x + dir * 0.4, y: 14.8, z }, dir: { x: dir * 0.55, y: -1, z: z > 0 ? -0.35 : 0.35 }, angle: 1.2, color: sodium, intensity: 1.5, range: 40, fixture: 'flood' });
  }
  for (const x of [-16, -8, 0, 8, 16]) m.light({ kind: 'point', pos: { x, y: 6.6, z: 22 }, color: warm, intensity: 0.85, range: 14, fixture: 'hanging', flicker: x === 8 });
  m.light({ kind: 'point', pos: { x: -6, y: -0.6, z: 19.5 }, color: cool, intensity: 0.5, range: 8, fixture: 'none' });
  m.light({ kind: 'point', pos: { x: 2, y: UP + 2.6, z: -12.7 }, color: warm, intensity: 0.8, range: 8, fixture: 'bulkhead' });
  m.light({ kind: 'point', pos: { x: 2, y: 2.9, z: -13.3 }, color: cool, intensity: 0.55, range: 6, fixture: 'bulkhead', flicker: true });
  for (const x of [-26, -14]) m.light({ kind: 'point', pos: { x, y: 5.6, z: -26 }, color: warm, intensity: 0.8, range: 12, fixture: 'hanging' });
  for (const x of [-24, -4, 12]) m.light({ kind: 'point', pos: { x, y: 4.9, z: -19.4 }, color: sodium, intensity: 0.6, range: 10, fixture: 'none' });
  m.light({ kind: 'point', pos: { x: -47.84, y: 2.75, z: -18.5 }, color: cool, intensity: 0.6, range: 8, fixture: 'bulkhead' });
  for (const x of [47, -48]) m.light({ kind: 'point', pos: { x, y: 2.7, z: 16.6 }, color: warm, intensity: 0.55, range: 7, fixture: 'bulkhead' });
  for (const s of [1, -1]) for (const z of [-1.75, 4.75]) m.light({ kind: 'point', pos: { x: s * 52, y: SHED_H - 0.7, z }, color: warm, intensity: 0.7, range: 11, fixture: 'hanging' });
  m.light({ kind: 'point', pos: { x: 54, y: 2.4, z: -15.5 }, color: cool, intensity: 0.45, range: 6, fixture: 'bulkhead' });
  // shed roof lamps beside the gallery, dock and warehouse tubes, a work lamp in every boxcar
  const tube = '#e9f3ec';
  for (const [x, z] of [[-18.5, 15.5], [11.5, 16.5], [-11.5, 27.5], [16.5, 25.5], [3.5, 27.5]] as const) m.light({ kind: 'point', pos: { x, y: 8.1, z }, color: warm, intensity: 1, range: 15, fixture: 'hanging' });
  for (const [x, y, z] of [[-12.5, 5.24, -18.5], [3.5, 5.24, -21.5], [-6.5, 6.54, -25.5], [-20, 6.54, -26.5], [-32.5, 6.54, -26.5]] as const) m.light({ kind: 'point', pos: { x, y, z }, color: tube, intensity: 0.8, range: 12, fixture: 'tube' });
  for (const [x, z] of [[-49.5, -19.5], [-45.5, -19.5]] as const) m.light({ kind: 'point', pos: { x, y: 3.22, z }, color: tube, intensity: 0.5, range: 8, fixture: 'tube', along: 'z' });
  for (const [x, z] of [[-23.5, 8.5], [-8.5, 8.5], [11.5, 8.5], [25, 7.5]] as const) m.light({ kind: 'point', pos: { x, y: 3.7, z }, color: warm, intensity: 0.5, range: 9, fixture: 'bulkhead' });
  for (const [x, z] of [[-36, -6.85], [36, 10.2], [-36, 10.2], [36, -6.85]] as const) m.light({ kind: 'point', pos: { x, y: 4.2, z }, color: red, intensity: 0.4, range: 4, fixture: 'none' });

  // ------------------------------------------------------------------ spawns
  // Team spawns: inside the team shed (between the roads, behind the portal walls), behind
  // the cabin north of it and in the pocket south of the yard office / fuel tanks. Every spawn
  // faces a way out, and none is in sight of an enemy spawn (flow audit).
  const teamSpawns = (s: 1 | -1, team: number, outside: [number, number, number][]) => {
    const portalYaw = (x: number, z: number, t: number) => Math.atan2(s * SHED_IN - x, t - z);
    // (deep on the T3 road a spawn could see out of its portal diagonally, north of the trains)
    for (const [x, z, t] of [[54, -1.75, T1], [54, 4.75, T3], [51.5, -1.75, T1], [51.5, 4.75, T3], [53.6, -4.7, T1], [47.6, -1.75, T1], [47.6, 4.75, T3]] as const)
      m.spawn(s * x, BAL, z, portalYaw(s * x, z, t), team);
    for (const [x, z, yaw] of outside) m.spawn(x, 0, z, yaw, team);
  };
  teamSpawns(-1, 0, [[-54, -17.5, Math.PI], [-54, -21.5, Math.PI / 2], [-50, -25.5, Math.PI / 2], [-40, -26.8, Math.PI / 2], [-53.4, 16.4, 0]]);
  teamSpawns(1, 1, [[53.4, -11.6, Math.PI], [44, -28, -Math.PI / 2], [52, -28.4, -Math.PI / 2], [38, -27.6, -Math.PI / 2], [53.4, 16.4, 0]]);
  for (const [x, y, z, yaw] of [
    [-30, 0, -12, 1.57], [-10, DK, -19, 1.57], [8, DK, -19.4, -1.57], [-20, DK, -24.6, 1.57], [2, BAL, -5.5, 0], [-10, BAL, 22.6, 1.57],
    [12, BAL, 22.6, -1.57], [-18, BAL, 17.4, 1.57], [0, 4.2, 28.2, 0], [-25, 0, 16, 1.57], [25, 0, 16, -1.57], [30, 0, -18.4, -1.57],
    [10.5, BAL, 15.7, 3.14], [-15.5, BAL, 15.7, 3.14], [17.6, 0, -11.8, -1.57], [-36, 0, -1.75, 1.57], [36, 0, 4.75, -1.57],
  ] as const) m.spawn(x, y, z, yaw, -1);

  // ------------------------------------------------------------------ capture points + bot interests
  m.capture.push({ id: 'A', name: 'Water Tower', pos: { x: -40, y: 0, z: 17.6 }, radius: 5 });
  m.capture.push({ id: 'B', name: 'Level Crossing', pos: { x: 1.5, y: 0, z: 4.75 }, radius: 5 });
  m.capture.push({ id: 'C', name: 'Fuel Depot', pos: { x: 44, y: 0, z: -16.65 }, radius: 5 });
  m.hotspots.push(
    { x: -40, y: 0, z: 17.6 }, { x: 1.5, y: 0, z: 4.75 }, { x: 44, y: 0, z: -16.65 }, { x: 0, y: 4.2, z: 28.2 },
    { x: 2, y: UP, z: -13.3 }, { x: -20, y: DK, z: -24.6 }, { x: -10, y: DK, z: -19 }, { x: -5, y: -1.25, z: T4 },
    { x: -23.75, y: 1.25, z: T3 }, { x: 11.75, y: 1.25, z: T3 }, { x: -12, y: BAL, z: 22.6 }, { x: 20, y: 0, z: -12.2 },
  );

  // ------------------------------------------------------------------ routes (flow audit)
  // Dead Freight plays long and lane-bound: rolling stock splits the yard into parallel lanes
  // along the tracks, crossed only at the level crossing (B), through the boxcars and at the
  // yard ends. The flow audit walks each of these with the real movement code.
  m.route('north', 'North apron', 'primary', 'outside the engine shed: the long lane between the boxcars and the shed wall, floodlight bases for cover', [[-44, 0, 11], [-28, 0, 12], [0, 0, 12.4], [28, 0, 12], [43.5, 0, 11]]);
  m.route('centre-n', 'North track gap', 'primary', 'between the flatcars and the boxcars, through the level crossing (B)', [[-45, 0, 4.75], [-20, 0, 4.75], [1.5, 0, 4.75], [20, 0, 4.75], [45, 0, 4.75]]);
  m.route('centre-s', 'South track gap', 'primary', 'between the tank cars and the flatcars: the long sniper line', [[-45, 0, -1.75], [-20, 0, -1.75], [1.5, 0, -1.75], [20, 0, -1.75], [45, 0, -1.75]]);
  m.route('south', 'South yard', 'primary', 'open yard past the signal box to the fuel depot (C)', [[-45, 0, -11.5], [-22, 0, -12.4], [2, 0, -8.6], [22, 0, -12.4], [36.5, 0, -15.5]]);
  m.route('crossing', 'Level crossing', 'primary', 'the one place every lane meets: north apron to south yard across all three roads', [[1.5, 0, 12.5], [1.5, 0, 4.75], [1.5, 0, -1.75], [1.5, 0, -8.6]]);
  m.route('shed', 'Engine shed', 'secondary', 'through the shed past the loco and the pit: close quarters off the north apron', [[-25, 0, 18.4], [-10, BAL, 17.4], [10, BAL, 17.4], [25, 0, 18.4]]);
  m.route('gallery', 'Shed gallery', 'secondary', 'up the end stairs to the gallery over the loco and down the far side', [[-21.4, BAL, 28.1], [0, 4.2, 28.2], [21.4, BAL, 28.1]]);
  m.route('dock', 'Loading dock', 'secondary', 'the raised platform under the canopy: height over the south yard', [[-41, 0, -19.5], [-10, DK, -19.6], [21, 0, -19.5]]);
  m.route('warehouse', 'Warehouse', 'secondary', 'inside, between the racks, out onto the dock or the truck lot', [[-37.6, 0, -26.3], [-20, DK, -24.6], [-7.4, DK, -24.4], [-7.4, DK, -21]]);
  m.route('boxcars', 'Through the boxcars', 'secondary', 'cross the north road inside a boxcar: doors on both sides', [[-23.75, 0, 11.4], [-23.75, 1.25, 8], [-23.75, 0, 4.75]]);
  m.route('signal', 'Signal box', 'tertiary', 'outside stair up, through the cabin, down the inner stair', [[-3.4, 0, -15.5], [5.9, UP, -15.5], [2, UP, -13.1], [4.5, 0.05, -11.55], [6.2, 0, -13.6]]);
  m.route('pit', 'Inspection pit', 'tertiary', 'crouch-deep trench under the shed roads', [[-17, BAL, 19.5], [-5, -1.25, 19.5], [7, BAL, 19.5]]);
  m.route('tower', 'Water tower', 'tertiary', 'the long exposed ladder to the highest perch (zipline down to the signal box)', [[-43.7, 0, 18.6], [-40, 12.6, 17.6]]);
  m.route('tank', 'Fuel tank', 'tertiary', 'ladder onto the north fuel tank at C', [[49, 0, -13.9], [44, 3.3, -13.9]]);

  // ------------------------------------------------------------------ what moves: the train, the crane
  const part = (f: (p: MapBuilder) => void): PartDef => {
    const p = new MapBuilder();
    f(p);
    return { boxes: p.boxes, containers: p.containers, props: p.props };
  };
  const engine = part((p) => {
    p.box(-8.5, BAL, -1.1, 8.5, 1.25, 1.1, 'invisible', 'metal');
    p.box(-8.8, 1.25, -1.6, 8.8, 1.4, 1.6, 'invisible', 'metal');
    p.box(-8.5, 1.4, -1.4, -4.7, 4.35, 1.4, 'invisible', 'metal');
    p.box(-4.7, 1.4, -0.9, 7.9, 3.95, 0.9, 'invisible', 'metal');
    p.box(7.9, 1.4, -0.9, 8.7, 2.7, 0.9, 'invisible', 'metal');
    p.prop('loco', 0, BAL, 0, 0);
    p.prop('bogie', -5.6, BAL, 0, 0, false, 1.08);
    p.prop('bogie', 5.6, BAL, 0, 0, false, 1.08);
  });
  const load = part((p) => {
    p.container(0, 0, 0, 6.06, 'orange', BAL + 0.27, { brand: 4 });
    p.prop('crane_spreader', 0, BAL + 0.27, 0);
  });
  const CX = 1.9, CTOP = 10.2; // the middle of the crane's load, the height of its beams
  for (const x of [-1.75, 5.55]) {
    for (const z of [-6.9, 10.2]) m.cover(x, CTOP / 2, z, 0.36, CTOP, 0.36, 'invisible', 'metal');
    m.cbox(x, CTOP + 0.36, 1.65, 0.5, 0.72, 19, 'invisible', 'metal');
  }
  m.prop('yard_crane', CX, 0, 1.65);
  const machines: MachineDef[] = [
    {
      kind: 'train', id: 'train', name: 'Points',
      cars: [
        { part: engine, len: 18.4 },
        { part: part((p) => rolling(p).boxcar(-6.75, 6.75, 0, 'wagon')), len: 14.6 },
        { part: part((p) => rolling(p).flatcar(-6.5, 6.5, 0, { crates: [-4.6, 1.2, 4.4] })), len: 14.1 },
        { part: part((p) => rolling(p).tankcar(-6, 6, 0)), len: 13.1 },
        { part: part((p) => rolling(p).boxcar(-6.75, 6.75, 0, 'wagon_alt')), len: 14.6 },
        { part: part((p) => rolling(p).flatcar(-6.5, 6.5, 0, { c: { len: 6.06, at: 2.9, color: 'blue', brand: 2 }, crates: [-1.2, -4.8] })), len: 14.1 },
      ],
      tracks: [{ name: 'Main Track', y: 0, z: MAIN }, { name: 'Loading Track', y: 0, z: LOAD }],
      far: 150, yard: 54, speed: 6.2, first: 45, every: 150, warn: 8, call: 22,
      controls: LEVERS.map((x) => ({ at: { x, y: UP + 1.449, z: -14.12 }, reach: 1.7, secs: 1.8, as: 'lever', yaw: Math.PI })),
    },
    {
      kind: 'shuttle', id: 'crane', name: 'Crane', what: 'crane', part: load,
      trolley: part((p) => p.prop('crane_trolley', 0, 0, 0)),
      ropes: { at: [-2.4, 2.4].flatMap((x) => [-0.9, 0.9].map((z) => ({ x, y: BAL + 0.27 + 3, z }))), top: CTOP + 0.9 },
      stops: [{ name: 'North Gap', at: { x: CX, y: 0, z: T3 } }, { name: 'Middle Gap', at: { x: CX, y: 0, z: T2 } }, { name: 'South Gap', at: { x: CX, y: 0, z: T1 } }],
      speed: 1.1, up: { by: 6.1, speed: 0.75 }, cycle: 150,
      controls: [{ at: { x: -1.227, y: 1.21, z: 10.2 }, secs: 1.8, as: 'desk', yaw: -Math.PI / 2 }, { at: { x: 5.027, y: 1.21, z: -6.9 }, secs: 1.8, as: 'desk', yaw: Math.PI / 2 }],
    },
  ];

  // furniture and machinery of the model library (tools/world/dress.ts): collision here, the client draws it
  if (!o.bare) addLibrarySolids(m, DEAD_FREIGHT_LIBRARY);

  return {
    id: 'dead_freight',
    name: 'DEAD FREIGHT',
    navCell: 0.5,
    subtitle: 'Meridian South Freight Yard · first light',
    lore: 'Meridian South is where Port Meridian\'s containers meet the rails. Tonight a consist was hijacked between shifts; at first light the yard is fog, diesel and long sightlines — with a boxcar, a pit or a signal box for every one of them.',
    env: 'land',
    showcase: { pos: { x: 30, y: 0, z: 22.5 }, yaw: Math.PI / 2 }, // the shed's east doors behind the squad
    ...(o.bare ? {} : { library: DEAD_FREIGHT_LIBRARY }),
    boxes: m.boxes,
    containers: m.containers,
    props: m.props,
    lights: m.lights,
    spawns: m.spawns,
    zones: m.zones,
    volumes: m.volumes,
    capture: m.capture,
    // from the west: the trucks in the south, the engine shed in the north, the trains between them
    siege: { attackFrom: 0, sites: [
      { id: 'A', name: 'Truck Lot', pos: { x: 28, y: 0, z: -26 }, radius: 3.6 },
      { id: 'B', name: 'Engine Shed', pos: { x: 14, y: BAL, z: 22.6 }, radius: 3.6 },
    ] },
    hills: [
      { id: '1', name: 'Level Crossing', pos: { x: 1.5, y: 0, z: 4.75 }, radius: 5 },
      { id: '2', name: 'Loading Dock', pos: { x: -10, y: DK, z: -19 }, radius: 5 },
      { id: '3', name: 'Engine Shed', pos: { x: 10, y: BAL, z: 22.6 }, radius: 5 },
      { id: '4', name: 'South Yard', pos: { x: 9, y: 0, z: -13.4 }, radius: 5 },
    ],
    flags: [
      { team: 0, name: 'Wagon Works', pos: { x: -53, y: BAL, z: 8 } },
      { team: 1, name: 'East Yard', pos: { x: 44, y: BAL, z: -4.6 } },
    ],
    night: NIGHT_SHIFT,
    hotspots: m.hotspots,
    routes: m.routes,
    machines,
    stairs: m.stairList,
    bounds: { min: { x: -58, y: -3, z: -32 }, max: { x: 58, y: 16, z: 32 } },
    killY: -10,
    waterY: -60,
    variants: {
      fog_dawn: {
        id: 'fog_dawn', name: 'Fog · Dawn',
        sky: { top: '#566a82', horizon: '#e0b996', sun: '#ffcf9c' },
        fog: { color: '#aea7a0', density: 0.0115 },
        ambient: 0.78,
        moon: { dir: { x: -0.75, y: -0.3, z: 0.28 }, color: '#ffcf9e', intensity: 1.5 },
        rain: 0, lightning: false, wind: 0.35, waves: 0, air: 1, exposure: 1.0,
      },
      clear_night: {
        id: 'clear_night', name: 'Clear · Night',
        sky: { top: '#04060a', horizon: '#0d131b', sun: '#a9bfdc' },
        fog: { color: '#0a0e14', density: 0.004 },
        ambient: 0.5,
        moon: { dir: { x: -0.5, y: -0.6, z: 0.6 }, color: '#a9bfdc', intensity: 0.6 },
        rain: 0, lightning: false, wind: 0.25, waves: 0, air: 3, exposure: 1.5, dark: 0.7,
      },
      overcast_day: {
        id: 'overcast_day', name: 'Overcast · Day',
        sky: { top: '#7d8a97', horizon: '#c6ccd1', sun: '#f3f1ea' },
        fog: { color: '#9ca5ad', density: 0.006 },
        ambient: 1.0,
        moon: { dir: { x: 0.3, y: -0.9, z: 0.25 }, color: '#f5f3ee', intensity: 1.7 },
        rain: 0.2, lightning: false, wind: 0.6, waves: 0, air: 6, exposure: 1.0,
      },
      clear_dusk: {
        id: 'clear_dusk', name: 'Clear · Dusk',
        sky: { top: '#26395a', horizon: '#ff9c5e', sun: '#ffb070' },
        fog: { color: '#71646f', density: 0.005 },
        ambient: 0.7,
        moon: { dir: { x: 0.8, y: -0.22, z: -0.25 }, color: '#ffb278', intensity: 2.2 },
        rain: 0, lightning: false, wind: 0.3, waves: 0, air: 8, exposure: 1.0,
      },
    },
  };
}

/**
 * NIGHT WATCH, "Night Shift": the watch begins in the engine shed. Four windows towards the yard and a wicket in one gate at either end are
 * what comes in; two doors lead out. The power is in the relay room under the signal box, the bench in the warehouse.
 */
const NIGHT_SHIFT: NightDef = (() => {
  const S = 0.15, D = 1.2, out = Math.PI, W = -Math.PI / 2, E = Math.PI / 2;
  const window = (x: number, w: number, name: string) => ({ name, at: { x, y: S, z: 15 }, yaw: out, w, sill: 1.15, top: 3.15 });
  return {
    name: 'Night Shift',
    start: [{ at: { x: -1, y: S, z: 17.2 }, yaw: out }, { at: { x: 1.2, y: S, z: 17.4 }, yaw: out }, { at: { x: -3.2, y: S, z: 17.4 }, yaw: out }, { at: { x: 3.4, y: S, z: 17.2 }, yaw: out }],
    openings: [
      window(-18.5, 3, 'West Window'), window(-7, 4, 'Bench Window'), window(3, 4, 'Pit Window'), window(17, 4, 'East Window'),
      { name: 'West Gate', at: { x: -22, y: S, z: 19.5 }, yaw: W, w: 1.8, sill: 0.95, top: 2.6 },
      { name: 'East Gate', at: { x: 22, y: S, z: 25.5 }, yaw: E, w: 1.8, sill: 0.95, top: 2.6 },
    ],
    doors: [
      { name: 'Yard Door', at: { x: -14.5, y: S, z: 15 }, yaw: out, w: 1.4, h: 2.5, cost: 750 },
      { name: 'Crossing Door', at: { x: 10.3, y: S, z: 15 }, yaw: out, w: 1.4, h: 2.5, cost: 1000 },
    ],
    shut: [
      { at: { x: -22, y: 0, z: 25.5 }, yaw: W, w: 4.4, h: 5.6 }, { at: { x: 22, y: 0, z: 19.5 }, yaw: E, w: 4.4, h: 5.6 },
      ...[[-22, 19.5, W], [22, 25.5, E]].flatMap(([x, z, yaw]) => [
        { at: { x: x!, y: 0, z: z! - 1.55 }, yaw: yaw!, w: 1.3, h: 5.6 }, { at: { x: x!, y: 0, z: z! + 1.55 }, yaw: yaw!, w: 1.3, h: 5.6 },
        { at: { x: x!, y: S + 2.6, z: z! }, yaw: yaw!, w: 1.8, h: 5.6 - S - 2.6 }, { at: { x: x!, y: S, z: z! }, yaw: yaw!, w: 1.8, h: 0.95 },
      ]),
    ],
    guns: [
      { id: 'm12', cost: 1000, at: { x: -15.7, y: S, z: 15.3 }, yaw: out },
      { id: 'vx9', cost: 1300, at: { x: 12.2, y: S, z: 15.3 }, yaw: out },
      { id: 'kv7', cost: 1600, at: { x: -20.6, y: D, z: -21.85 }, yaw: out },
      { id: 'sr3', cost: 1900, at: { x: 1.6, y: 3.6, z: -14.63 }, yaw: out },
    ],
    perks: [
      { id: 'second_watch', at: { x: 5.7, y: S, z: 15.55 }, yaw: out },
      { id: 'sea_legs', at: { x: -4.2, y: D, z: -21.6 }, yaw: out },
      { id: 'ballast', at: { x: 43.8, y: 0, z: -12.1 }, yaw: out },
      { id: 'union_card', at: { x: -47.4, y: S, z: 14 }, yaw: 0 },
      { id: 'tapetum', at: { x: -54.9, y: S, z: -7.5 }, yaw: 0 },
      { id: 'cold_blood', at: { x: 46.7, y: S, z: 14 }, yaw: 0 },
    ],
    crates: [
      { at: { x: 1.5, y: 0, z: 12.6 }, yaw: 0 }, { at: { x: -29.1, y: D, z: -29 }, yaw: out }, { at: { x: 39.8, y: S, z: -10.2 }, yaw: out }, { at: { x: -36.8, y: 0, z: 15.1 }, yaw: E },
    ],
    bench: { at: { x: -22.1, y: D, z: -29.2 }, yaw: out },
    power: { at: { x: 4, y: 0.05, z: -13.9 }, yaw: out },
    kit: { at: { x: -5.2, y: D, z: -28.2 }, yaw: out },
    holes: [
      [-52, 0, 26], [-40, 0, 27], [-27, 0, 26.5], [-30, 0, 12.6], [-52, 0, 12.6], [-53, 0, -10], [-38, 0, -7.6], [-24, 0, -7.4], [-9, 0, -7.4], [-54, 0, -26], [-42, 0, -27],
      [12, 0, -7.4], [25, 0, -7.4], [38, 0, 1.8], [52, 0, 12.6], [30, 0, 12.6], [27, 0, 26.5], [40, 0, 27], [52, 0, 26], [53, 0, -9], [36, 0, -18], [27, 0, -21], [8, 0, 4.7], [-10, 0, 4.7],
    ].map(([x, y, z]) => ({ x: x!, y: y!, z: z! })),
  };
})();
