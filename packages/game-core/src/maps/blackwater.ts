import { BoxFlag } from '../world.js';
import { CONTAINER_W, MapBuilder, type ContainerColor, type MapDef } from './types.js';

/**
 * BLACKWATER — the container freighter MV Halcyon Star, caught in a storm off Cape Varden.
 *
 * Layout (x = length, bow at +x; z = beam, port side +z):
 *  - Stern superstructure (3 levels + bridge wings) at x -72..-54
 *  - Six container bays with alleys, tunnel containers and climbable tops
 *  - Port and starboard walkways along the full length
 *  - Central hatch-cover "Plaza"
 *  - Cargo hold below deck connected by six stairwells (flank route)
 *  - Raised forecastle with bosun's store at the bow
 */
export function buildBlackwater(): MapDef {
  const m = new MapBuilder();
  const DECK = 0;
  const HOLD = -6;
  const SLIP = BoxFlag.SLIPPERY;

  // ------------------------------------------------------------------ hull & deck
  const stairHoles = [
    { x0: -52.4, x1: -49.0, z0: -1.3, z1: 1.3 }, // S1 stern
    { x0: -21.4, x1: -17.4, z0: 5.3, z1: 7.7 }, // S2
    { x0: -21.4, x1: -17.4, z0: -7.7, z1: -5.3 }, // S3
    { x0: 21.0, x1: 25.0, z0: 5.3, z1: 7.7 }, // S4
    { x0: 21.0, x1: 25.0, z0: -7.7, z1: -5.3 }, // S5
    { x0: 56.4, x1: 60.0, z0: -1.3, z1: 1.3 }, // S6 bow
  ];
  m.slab(-76, 62, -14, 14, DECK - 0.4, DECK, 'deck_wet', 'metal', stairHoles, SLIP);

  // Bulwarks (solid steel, chest-high cover) + invisible fence above them
  m.box(-76, DECK, 13.75, 62, DECK + 1.1, 14.05, 'hull', 'metal');
  m.box(-76, DECK, -14.05, 62, DECK + 1.1, -13.75, 'hull', 'metal');
  m.box(-76.3, DECK, -14, -75.95, DECK + 1.1, 14, 'hull', 'metal');
  m.box(-76, DECK + 1.1, 14.05, 76.3, 14, 14.4, 'invisible', 'metal', BoxFlag.INVISIBLE | BoxFlag.NO_WALK | BoxFlag.SHOOT_THROUGH);
  m.box(-76, DECK + 1.1, -14.4, 76.3, 14, -14.05, 'invisible', 'metal', BoxFlag.INVISIBLE | BoxFlag.NO_WALK | BoxFlag.SHOOT_THROUGH);
  m.box(-76.7, DECK + 1.1, -14, -76.3, 14, 14, 'invisible', 'metal', BoxFlag.INVISIBLE | BoxFlag.NO_WALK | BoxFlag.SHOOT_THROUGH);
  // visual hull sides (below deck, outside)
  m.box(-76.3, -9, 14.05, 62, DECK + 1.1, 14.4, 'hull_red', 'metal', 0, { noCollide: true });
  m.box(-76.3, -9, -14.4, 62, DECK + 1.1, -14.05, 'hull_red', 'metal', 0, { noCollide: true });
  m.box(-77, -9, -14.4, -76.3, DECK + 1.1, 14.4, 'hull_red', 'metal', 0, { noCollide: true });

  // ------------------------------------------------------------------ cargo hold
  m.slab(-54, 62, -10.5, 10.5, HOLD - 0.4, HOLD, 'floor_inner', 'metal');
  m.box(-54, HOLD, 10.5, 62, DECK - 0.4, 10.8, 'wall_inner', 'metal');
  m.box(-54, HOLD, -10.8, 62, DECK - 0.4, -10.5, 'wall_inner', 'metal');
  m.box(-54.3, HOLD, -10.8, -54, DECK - 0.4, 10.8, 'wall_inner', 'metal');
  m.box(62, HOLD, -10.8, 62.3, DECK - 0.4, 10.8, 'wall_inner', 'metal');
  // hold pillars
  for (const x of [-40, -28, -7, 10, 32, 46]) for (const z of [-4.2, 4.2]) m.cbox(x, (HOLD + DECK - 0.4) / 2, z, 0.7, 5.6, 0.7, 'steel_yellow', 'metal');
  // stairwells into the hold
  m.stairs(-52.4, 0, DECK, HOLD, '+x', 2.4, 7.2);
  // S2–S5 sit in the cross-aisles between container rows. Their entry faces +x: the container
  // row on the -x side ends 0.2 m from the opening, so an entry there was blocked.
  m.stairs(-17.4, 6.5, DECK, HOLD, '-x', 2.3, 7.2);
  m.stairs(-17.4, -6.5, DECK, HOLD, '-x', 2.3, 7.2);
  m.stairs(25.0, 6.5, DECK, HOLD, '-x', 2.3, 7.2);
  m.stairs(25.0, -6.5, DECK, HOLD, '-x', 2.3, 7.2);
  m.stairs(60.0, 0, DECK, HOLD, '-x', 2.4, 7.2);
  // railings around stairwell openings (open on the entry side, +x)
  for (const [x0, x1, zc] of [[-21.4, -17.4, 6.5], [-21.4, -17.4, -6.5], [21, 25, 6.5], [21, 25, -6.5]] as const) {
    m.rail(x0, zc - 1.25, x1, zc - 1.25, DECK);
    m.rail(x0, zc + 1.25, x1, zc + 1.25, DECK);
    m.rail(x0, zc - 1.25, x0, zc + 1.25, DECK);
  }
  m.rail(-52.4, -1.35, -49.0, -1.35, DECK);
  m.rail(-52.4, 1.35, -49.0, 1.35, DECK);
  m.rail(-49.0, -1.35, -49.0, 1.35, DECK);
  m.rail(56.4, -1.35, 60, -1.35, DECK);
  m.rail(56.4, 1.35, 60, 1.35, DECK);
  m.rail(56.4, -1.35, 56.4, 1.35, DECK);

  // hold cover: crate stacks, hold containers, pump room
  const crate = (x: number, y: number, z: number, s = 1.2) => m.cbox(x, y + s / 2, z, s, s, s, 'crate', 'wood', BoxFlag.PENETRABLE);
  crate(-44, HOLD, 7.5); crate(-44, HOLD + 1.2, 7.5); crate(-42.7, HOLD, 7.6); crate(-36, HOLD, -8); crate(-34.8, HOLD, -8.1, 1.0);
  crate(-24, HOLD, 1.8); crate(-24, HOLD, -1.6); crate(-14, HOLD, 8.4); crate(-13, HOLD, 8.6, 0.9); crate(-2, HOLD, -8.3);
  crate(16.4, HOLD, 8.7); crate(16.4, HOLD + 1.2, 8.7); crate(28, HOLD, -2); crate(39, HOLD, 7.9); crate(40.2, HOLD, 8.0, 1.0);
  crate(51, HOLD, -7.6); crate(51, HOLD + 1.2, -7.6); crate(52.2, HOLD, -7.5, 1.0);
  m.container(-31, 0, -9.0, 6.06, 'grey', HOLD, { brand: 2 });
  m.container(-31, 0, 9.0, 6.06, 'teal', HOLD, { brand: 1 });
  m.container(40, 0, -9.0, 6.06, 'orange', HOLD, { brand: 3 });
  m.container(25, 0, 9.0, 6.06, 'red', HOLD, { brand: 0 });
  // pump room (enclosed with two doors) under the plaza
  m.wallX(-4, 10, -3.2, 0.25, HOLD, HOLD + 3.2, 'wall_inner', [{ a: 2.2, b: 3.8 }]);
  m.wallX(-4, 10, 3.2, 0.25, HOLD, HOLD + 3.2, 'wall_inner', [{ a: 2.2, b: 3.8 }]);
  m.wallZ(-3.2, 3.2, -4, 0.25, HOLD, HOLD + 3.2, 'wall_inner', [{ a: -0.8, b: 0.8 }]);
  m.wallZ(-3.2, 3.2, 10, 0.25, HOLD, HOLD + 3.2, 'wall_inner', [{ a: -0.8, b: 0.8 }]);
  m.box(-4, HOLD + 3.2, -3.3, 10, HOLD + 3.45, 3.3, 'ceiling', 'metal');
  m.cbox(0.5, HOLD + 0.6, 0, 2.2, 1.2, 1.4, 'steel_dark', 'metal'); // pump
  m.cbox(6, HOLD + 0.5, -1.6, 1.6, 1.0, 1.0, 'steel_dark', 'metal');
  m.cbox(6, HOLD + 0.5, 1.8, 1.0, 1.0, 1.0, 'pipe', 'metal');
  m.zone('Cargo Hold', -54, HOLD - 0.5, -10.5, 62, DECK - 0.4, 10.5, 'hall', true);
  m.zone('Pump Room', -4, HOLD - 0.5, -3.2, 10, HOLD + 3.2, 3.2, 'room', true);

  // ------------------------------------------------------------------ stern superstructure
  const SX0 = -72, SX1 = -54, L1 = 3.4, L2 = 6.8, ROOF = 10.2;
  const W = 0.3;
  // L0
  m.wallZ(-10, 10, SX1, W, DECK, L1 - 0.3, 'superstructure', [
    { a: -5.7, b: -4.3 }, { a: 4.3, b: 5.7 },
    { a: -9, b: -7.2, y0: 1.1, y1: 2.3 }, { a: -1.6, b: 1.6, y0: 1.1, y1: 2.3 }, { a: 7.2, b: 9, y0: 1.1, y1: 2.3 },
  ]);
  m.wallZ(-10, 10, SX0, W, DECK, ROOF, 'superstructure');
  m.wallX(SX0, SX1, 10, W, DECK, L1 - 0.3, 'superstructure', [{ a: -60, b: -58.6 }]);
  m.wallX(SX0, SX1, -10, W, DECK, L1 - 0.3, 'superstructure', [{ a: -60, b: -58.6 }]);
  m.wallZ(-10, 10, -63, 0.2, DECK, L1 - 0.3, 'wall_inner', [{ a: -1, b: 1 }, { a: 6, b: 7.4 }]);
  // windows glass (shoot-through)
  for (const [a, b] of [[-9, -7.2], [-1.6, 1.6], [7.2, 9]] as const) m.box(SX1 - 0.04, 1.1, a, SX1 + 0.04, 2.3, b, 'glass', 'glass', BoxFlag.SHOOT_THROUGH);
  // mess hall furniture
  for (const z of [-6, 0.0, 6]) {
    if (z === 0) continue;
    m.cbox(-58.5, 0.38, z, 3.4, 0.76, 1.1, 'steel_dark', 'metal', BoxFlag.PENETRABLE);
  }
  m.cbox(-61.8, 0.5, -8.5, 2.0, 1.0, 1.4, 'steel_dark', 'metal'); // serving counter
  m.zone('Mess Hall', -63, DECK - 0.1, -10, -54, L1 - 0.3, 10, 'room', true);
  m.zone('Engine Control', -72, DECK - 0.1, -10, -63, L1 - 0.3, 10, 'room', true);
  // inner stair L0 -> L1 (back left), L1 -> L2 (back right)
  m.stairs(-70.5, -9.6, DECK, L1, '+z', 1.9, 4.2);
  m.stairs(-70.5, 9.6, L1, L2, '-z', 1.9, 4.2);
  m.cbox(-67.5, 0.9, 2, 2.6, 1.8, 3, 'steel_dark', 'metal'); // engine console block
  m.cbox(-66, 0.6, -4, 1.4, 1.2, 1.4, 'steel_yellow', 'metal');

  // L1 floor + walls
  m.slab(SX0, SX1, -10, 10, L1 - 0.3, L1, 'floor_inner', 'carpet', [{ x0: -71.6, x1: -69.4, z0: -9.7, z1: -5.2 }]);
  m.wallZ(-10, 10, SX1, W, L1, L2 - 0.3, 'superstructure', [{ a: -0.7, b: 0.7 }, { a: -8.6, b: -3.2, y0: L1 + 1.0, y1: L1 + 2.3 }, { a: 3.2, b: 8.6, y0: L1 + 1.0, y1: L1 + 2.3 }]);
  for (const [a, b] of [[-8.6, -3.2], [3.2, 8.6]] as const) m.box(SX1 - 0.04, L1 + 1.0, a, SX1 + 0.04, L1 + 2.3, b, 'glass', 'glass', BoxFlag.SHOOT_THROUGH);
  m.wallX(SX0, SX1, 10, W, L1, L2 - 0.3, 'superstructure', [{ a: -57.6, b: -56.2 }]);
  m.wallX(SX0, SX1, -10, W, L1, L2 - 0.3, 'superstructure', [{ a: -57.6, b: -56.2 }]);
  // crew cabins: corridor along x at z -1.3..1.3
  m.wallX(-68, SX1, 1.4, 0.15, L1, L2 - 0.3, 'wall_inner', [{ a: -62, b: -60.8 }, { a: -58, b: -56.8 }]);
  m.wallX(-68, SX1, -1.4, 0.15, L1, L2 - 0.3, 'wall_inner', [{ a: -62, b: -60.8 }, { a: -58, b: -56.8 }]);
  m.wallZ(1.4, 10, -60, 0.15, L1, L2 - 0.3, 'wall_inner');
  m.wallZ(-10, -1.4, -60, 0.15, L1, L2 - 0.3, 'wall_inner');
  m.cbox(-65, L1 + 0.3, 6.5, 2.0, 0.6, 1.0, 'crate', 'wood', BoxFlag.PENETRABLE); // bunk
  m.cbox(-65, L1 + 0.3, -6.5, 2.0, 0.6, 1.0, 'crate', 'wood', BoxFlag.PENETRABLE);
  m.zone('Crew Deck', SX0, L1 - 0.1, -10, SX1, L2 - 0.3, 10, 'corridor', true);
  // L1 front balcony + exterior stairs
  m.box(SX1, L1 - 0.3, -11.9, -51.6, L1, 11.9, 'grate', 'grate');
  m.rail(-51.6, -10.2, -51.6, -1.3, L1);
  m.rail(-51.6, 1.3, -51.6, 10.2, L1);
  m.rail(SX1, 11.9, -51.6, 11.9, L1);
  m.rail(SX1, -11.9, -51.6, -11.9, L1);
  m.stairs(-47.4, 11.1, DECK, L1, '-x', 1.6, 4.2);
  m.stairs(-47.4, -11.1, DECK, L1, '-x', 1.6, 4.2);
  // landing in front of the balcony gap so the balcony connects to the stairs
  m.zone('Balcony', SX1, L1 - 0.1, -12, -51.6, L1 + 2.5, 12, 'outdoor', false);

  // L2 bridge
  m.slab(SX0, SX1, -10, 10, L2 - 0.3, L2, 'floor_inner', 'tile', [{ x0: -71.6, x1: -69.4, z0: 5.2, z1: 9.7 }]);
  m.wallZ(-10, 10, SX1, W, L2, ROOF - 0.3, 'superstructure', [{ a: -9, b: 9, y0: L2 + 1.05, y1: L2 + 2.7 }]);
  m.box(SX1 - 0.04, L2 + 1.05, -9, SX1 + 0.04, L2 + 2.7, 9, 'glass', 'glass', BoxFlag.SHOOT_THROUGH);
  m.wallX(SX0, SX1, 10, W, L2, ROOF - 0.3, 'superstructure', [{ a: -57.6, b: -56.2 }, { a: -66, b: -60, y0: L2 + 1.1, y1: L2 + 2.6 }]);
  m.wallX(SX0, SX1, -10, W, L2, ROOF - 0.3, 'superstructure', [{ a: -57.6, b: -56.2 }, { a: -66, b: -60, y0: L2 + 1.1, y1: L2 + 2.6 }]);
  for (const zs of [10, -10]) m.box(-66, L2 + 1.1, zs - 0.04, -60, L2 + 2.6, zs + 0.04, 'glass', 'glass', BoxFlag.SHOOT_THROUGH);
  m.cbox(-56.2, L2 + 0.55, 0, 1.0, 1.1, 10, 'steel_dark', 'metal'); // console
  m.cbox(-60.5, L2 + 0.5, 0, 1.2, 1.0, 1.2, 'steel_dark', 'metal'); // helm
  m.cbox(-65, L2 + 0.45, -6, 2.4, 0.9, 1.4, 'steel_dark', 'metal'); // chart table
  m.slab(SX0, SX1, -10, 10, ROOF - 0.3, ROOF, 'ceiling', 'metal');
  // bridge wings
  m.box(-58.4, L2 - 0.3, 10, -55.4, L2, 14, 'grate', 'grate');
  m.box(-58.4, L2 - 0.3, -14, -55.4, L2, -10, 'grate', 'grate');
  m.rail(-58.4, 14, -55.4, 14, L2); m.rail(-55.4, 10, -55.4, 14, L2); m.rail(-58.4, 10, -58.4, 14, L2);
  m.rail(-58.4, -14, -55.4, -14, L2); m.rail(-55.4, -14, -55.4, -10, L2); m.rail(-58.4, -14, -58.4, -10, L2);
  m.zone('Bridge', SX0, L2 - 0.1, -14, SX1, ROOF, 14, 'room', true);
  // funnel (visual + collision on roof)
  m.box(-71, ROOF, -3, -65, ROOF + 6, 3, 'hull_red', 'metal');
  m.box(-71.2, ROOF + 5.4, -3.2, -64.8, ROOF + 6.2, 3.2, 'steel_dark', 'metal', 0, { noCollide: true });
  // radar mast
  m.box(-62.2, ROOF, -0.2, -61.8, ROOF + 4, 0.2, 'steel_dark', 'metal', 0, { noCollide: true });

  // stern poop deck
  m.cbox(-74, 0.45, 6, 1.4, 0.9, 1.4, 'steel_dark', 'metal'); // mooring winch
  m.cbox(-74, 0.45, -6, 1.4, 0.9, 1.4, 'steel_dark', 'metal');
  m.cbox(-74.8, 0.4, 11.5, 0.6, 0.8, 0.6, 'steel_dark', 'metal'); // bollards
  m.cbox(-74.8, 0.4, -11.5, 0.6, 0.8, 0.6, 'steel_dark', 'metal');
  m.zone('Stern', -76, -0.1, -14, -72, 6, 14, 'outdoor', false);

  // ------------------------------------------------------------------ container bays
  const slotZ = (i: number) => -4 * CONTAINER_W + CONTAINER_W / 2 + i * CONTAINER_W;
  const colors: ContainerColor[] = ['red', 'blue', 'teal', 'grey', 'orange', 'yellow', 'green', 'white'];
  let ci = 0;
  const pickColor = () => colors[(ci++ * 5 + 3) % colors.length]!;
  const bays: { x: number; slots: string[]; name: string }[] = [
    { x: -43.9, name: 'Bay A', slots: ['cc', 'cc', 'c', '', '', 's', 'cc', 'ccc'] },
    { x: -27.7, name: 'Bay B', slots: ['ccc', 'cc', 'oc', '', 'c', 'cc', 'cc', 'ccc'] },
    { x: -9.5, name: 'Bay C', slots: ['c', 'cc', '', 'S', 's', '', 'oc', 'c'] },
    { x: 14.7, name: 'Bay D', slots: ['c', 'oc', '', 's', 'S', '', 'cc', 'c'] },
    { x: 32.9, name: 'Bay E', slots: ['ccc', 'cc', 'cc', 'c', '', 'oc', 'cc', 'ccc'] },
    { x: 49.1, name: 'Bay F', slots: ['ccc', 'cc', 's', '', '', 'c', 'cc', 'cc'] },
  ];
  for (const bay of bays) {
    bay.slots.forEach((code, i) => {
      const z = slotZ(i);
      if (code === 's' || code === 'S') {
        const off = code === 's' ? -3.05 : 3.05;
        m.container(bay.x + off, 0, z, 6.06, pickColor(), DECK, { brand: ci % 4 });
        return;
      }
      for (let lvl = 0; lvl < code.length; lvl++) {
        m.container(bay.x, lvl, z, 12.19, pickColor(), DECK, { open: code[lvl] === 'o', brand: (ci + lvl) % 4, flip: (i + lvl) % 2 === 1 });
      }
    });
    m.zone(bay.name, bay.x - 6.1, -0.1, -10, bay.x + 6.1, 9, 10, 'outdoor', false);
    m.hotspots.push({ x: bay.x, y: 0, z: 0 });
  }
  // step crates (deck -> 1-high container tops), placed flush against the target stack
  crate(-38.7, DECK, -1.82); // Bay A -> slot 2
  crate(-48.9, DECK, 1.82); // Bay A -> slot 5 (20ft)
  crate(-22.9, DECK, -0.62); // Bay B -> slot 4
  crate(-29.5, 2.59, 0.9, 1.0); // cover on Bay B slot 4 top
  crate(-6.5, DECK, -3.06); // Bay C -> slot 3 (20ft)
  crate(-12.5, DECK, 3.06); // Bay C -> slot 4 (20ft)
  crate(11.6, DECK, -3.06); // Bay D -> slot 3
  crate(17.7, DECK, 3.06); // Bay D -> slot 4
  crate(28.1, DECK, 0.62); // Bay E -> slot 3
  crate(46.0, DECK, -1.82); // Bay F -> slot 2
  crate(52.0, DECK, 1.82); // Bay F -> slot 5
  // inclined ladders from 1-high tops up to adjacent 2-high stacks
  m.stairs(-40.3, -3.48, 2.59, 5.18, '-z', 0.9, 1.4, 'steel_yellow', 'metal');
  m.stairs(-24.7, 1.04, 2.59, 5.18, '+z', 0.9, 1.4, 'steel_yellow', 'metal');
  m.stairs(29.9, -1.04, 2.59, 5.18, '-z', 0.9, 1.4, 'steel_yellow', 'metal');
  m.stairs(52.1, 3.48, 2.59, 5.18, '+z', 0.9, 1.4, 'steel_yellow', 'metal');
  m.hotspots.push({ x: -40, y: 5.18, z: -6 }, { x: 30, y: 5.18, z: -4 }, { x: -24, y: 5.18, z: 4 }, { x: 52, y: 5.18, z: 6 });

  // lashing bridges between bays (cover walls on deck, catwalk on top)
  for (const x of [-35.8, 41]) {
    m.box(x - 0.6, DECK, -9.6, x + 0.6, DECK + 1.0, -2.6, 'steel_yellow', 'metal', BoxFlag.PENETRABLE);
    m.box(x - 0.6, DECK, 2.6, x + 0.6, DECK + 1.0, 9.6, 'steel_yellow', 'metal', BoxFlag.PENETRABLE);
  }

  // cranes in the two big gaps
  for (const cx of [-18.6, 23.8]) {
    m.cbox(cx, 4.5, 0, 3.0, 9, 3.0, 'steel_yellow', 'metal');
    m.cbox(cx, 10.2, 0, 4.2, 2.4, 3.6, 'steel_yellow', 'metal', 0, { noCollide: true }); // cab
    m.box(cx - 0.5, 10.5, -0.5, cx + 0.5, 11.3, 0.5, 'steel_dark', 'metal', 0, { noCollide: true });
    m.hotspots.push({ x: cx + 2.4, y: 0, z: 3.2 });
  }
  // crane jibs (visual) – long diagonal booms rendered by the client as props
  m.prop('crane_jib', -18.6, 10.8, 0, Math.PI * 0.12);
  m.prop('crane_jib', 23.8, 10.8, 0, Math.PI * 1.1);

  // central plaza – raised hatch cover with cover
  m.box(-2.2, DECK, -6, 7.4, DECK + 1.0, 6, 'hatch', 'metal', SLIP);
  m.cbox(0.6, 1.0 + 0.6, -2.5, 1.2, 1.2, 1.2, 'crate', 'wood', BoxFlag.PENETRABLE);
  m.cbox(4.3, 1.0 + 0.6, 2.8, 2.4, 1.2, 1.2, 'crate', 'wood', BoxFlag.PENETRABLE);
  m.cbox(2.6, 1.0 + 0.45, 0.2, 0.9, 0.9, 0.9, 'steel_dark', 'metal');
  m.zone('Plaza', -3.4, -0.1, -10, 8.6, 9, 10, 'outdoor', false);
  m.hotspots.push({ x: 2.6, y: 1.0, z: 0 });

  // walkway obstacles (break long sightlines, alternating sides)
  const deckLocker = (x: number, z: number, sx: number, sz: number, h = 1.3) => m.cbox(x, h / 2, z, sx, h, sz, 'steel_dark', 'metal');
  deckLocker(-30, 12.8, 2.4, 1.6, 1.4);
  deckLocker(-12, -12.6, 3.0, 1.8, 1.1);
  deckLocker(3, 12.4, 1.6, 2.4, 1.6);
  deckLocker(20, -12.8, 2.4, 1.6, 1.4);
  deckLocker(38, 12.6, 3.0, 1.8, 1.1);
  deckLocker(-2, -12.8, 1.4, 1.6, 1.8);
  deckLocker(52, -12.4, 1.6, 2.4, 1.2);
  deckLocker(-40, -12.8, 2.0, 1.6, 1.2);
  // pipe runs along the walkways (low cover, vaultable)
  m.box(-26, DECK, 10.1, -16, DECK + 0.6, 10.7, 'pipe', 'metal');
  m.box(28, DECK, -10.7, 38, DECK + 0.6, -10.1, 'pipe', 'metal');
  // bollards
  for (const x of [-48, -10, 30, 58]) {
    m.cbox(x, 0.4, 13.2, 0.55, 0.8, 0.55, 'steel_dark', 'metal');
    m.cbox(x, 0.4, -13.2, 0.55, 0.8, 0.55, 'steel_dark', 'metal');
  }
  m.zone('Port Walkway', -76, -0.1, 9.8, 62, 8, 14, 'outdoor', false);
  m.zone('Starboard Walkway', -76, -0.1, -14, 62, 8, -9.8, 'outdoor', false);
  m.hotspots.push({ x: -20, y: 0, z: 12 }, { x: 20, y: 0, z: -12 }, { x: 40, y: 0, z: 12 }, { x: -36, y: 0, z: -12 });

  // ------------------------------------------------------------------ forecastle (bow)
  const FC = 2.4;
  // solid blocks either side of bosun's store
  m.box(62, DECK, 6, 76, FC, 14, 'hull', 'metal');
  m.box(62, DECK, -14, 76, FC, -6, 'hull', 'metal');
  m.box(70, DECK, -6, 76, FC, 6, 'hull', 'metal');
  m.box(62, DECK - 0.4, -6, 70, DECK, 6, 'deck', 'metal');
  // bosun's store walls/roof
  m.wallZ(-6, 6, 62.15, W, DECK, FC - 0.3, 'superstructure', [{ a: -4.4, b: -3 }, { a: 3, b: 4.4 }]);
  m.box(62, FC - 0.3, -6, 70, FC, 6, 'deck', 'metal');
  m.cbox(68.5, 0.6, -3.5, 1.2, 1.2, 1.2, 'crate', 'wood', BoxFlag.PENETRABLE);
  m.cbox(68.5, 0.6, 3.2, 1.2, 1.2, 2.4, 'crate', 'wood', BoxFlag.PENETRABLE);
  m.cbox(66, 0.4, 0, 2.2, 0.8, 1.2, 'steel_dark', 'metal');
  m.zone("Bosun's Store", 62, -0.1, -6, 70, FC - 0.3, 6, 'room', true);
  // bow taper
  m.box(76, DECK, -10, 80, FC, 10, 'hull', 'metal');
  m.box(80, DECK, -5, 83, FC, 5, 'hull', 'metal');
  // forecastle bulwarks + fences
  m.box(62, FC, 13.75, 76, FC + 1.1, 14.05, 'hull', 'metal');
  m.box(62, FC, -14.05, 76, FC + 1.1, -13.75, 'hull', 'metal');
  m.box(76, FC, 9.8, 80, FC + 1.1, 10.1, 'hull', 'metal');
  m.box(76, FC, -10.1, 80, FC + 1.1, -9.8, 'hull', 'metal');
  m.box(80, FC, 4.8, 83, FC + 1.1, 5.1, 'hull', 'metal');
  m.box(80, FC, -5.1, 83, FC + 1.1, -4.8, 'hull', 'metal');
  m.box(83, FC, -5, 83.3, FC + 1.1, 5, 'hull', 'metal');
  const FENCE = BoxFlag.INVISIBLE | BoxFlag.NO_WALK | BoxFlag.SHOOT_THROUGH;
  m.box(83.3, FC + 1.1, -5, 84, 14, 5, 'invisible', 'metal', FENCE);
  m.box(76, FC + 1.1, 10.1, 80.4, 14, 10.5, 'invisible', 'metal', FENCE);
  m.box(76, FC + 1.1, -10.5, 80.4, 14, -10.1, 'invisible', 'metal', FENCE);
  m.box(80, FC + 1.1, 5.1, 83.7, 14, 5.5, 'invisible', 'metal', FENCE);
  m.box(80, FC + 1.1, -5.5, 83.7, 14, -5.1, 'invisible', 'metal', FENCE);
  m.box(75.9, FC + 1.1, 10.1, 76.3, 14, 14.05, 'invisible', 'metal', FENCE);
  m.box(75.9, FC + 1.1, -14.05, 76.3, 14, -10.1, 'invisible', 'metal', FENCE);
  m.box(80, FC + 1.1, 5.1, 80.4, 14, 10.1, 'invisible', 'metal', FENCE);
  m.box(80, FC + 1.1, -10.1, 80.4, 14, -5.1, 'invisible', 'metal', FENCE);
  m.box(76, FC, 10.1, 76.3, FC + 1.1, 14, 'hull', 'metal');
  m.box(76, FC, -14, 76.3, FC + 1.1, -10.1, 'hull', 'metal');
  m.box(-76.3, -9, -14.4, 84, -8.8, 14.4, 'hull', 'metal', 0, { noCollide: true });
  m.box(62, -9, 14.05, 76, FC + 1.1, 14.4, 'hull_red', 'metal', 0, { noCollide: true });
  m.box(62, -9, -14.4, 76, FC + 1.1, -14.05, 'hull_red', 'metal', 0, { noCollide: true });
  m.box(76, -9, 9.8, 80, FC + 1.1, 10.2, 'hull_red', 'metal', 0, { noCollide: true });
  m.box(76, -9, -10.2, 80, FC + 1.1, -9.8, 'hull_red', 'metal', 0, { noCollide: true });
  m.box(80, -9, 4.8, 83.3, FC + 1.1, 5.2, 'hull_red', 'metal', 0, { noCollide: true });
  m.box(80, -9, -5.2, 83.3, FC + 1.1, -4.8, 'hull_red', 'metal', 0, { noCollide: true });
  // the forecastle front face railings (looking down on the fore deck)
  m.rail(62, -13.7, 62, -11.6, FC);
  m.rail(62, -9.6, 62, -6.2, FC);
  m.rail(62, 6.2, 62, 9.6, FC);
  m.rail(62, 11.6, 62, 13.7, FC);
  m.rail(62, -6.2, 62, 6.2, FC);
  // stairs up to the forecastle
  m.stairs(57.2, 10.6, DECK, FC, '+x', 1.8, 4.6);
  m.stairs(57.2, -10.6, DECK, FC, '+x', 1.8, 4.6);
  // openings in the front railing for the stairs are approximated: rails above stop at 9.6
  // bow machinery
  m.cbox(72, FC + 0.6, 3.5, 2.4, 1.2, 1.6, 'steel_dark', 'metal'); // windlass
  m.cbox(72, FC + 0.6, -3.5, 2.4, 1.2, 1.6, 'steel_dark', 'metal');
  m.cbox(70, FC + 6, 0, 0.6, 12, 0.6, 'steel_yellow', 'metal'); // foremast
  m.cbox(66, FC + 0.5, 9.5, 1.6, 1.0, 1.6, 'steel_yellow', 'metal');
  m.cbox(66, FC + 0.5, -9.5, 1.6, 1.0, 1.6, 'steel_yellow', 'metal');
  m.cbox(78, FC + 0.4, 0, 0.6, 0.8, 0.6, 'steel_dark', 'metal');
  m.zone('Forecastle', 62, FC - 0.1, -14, 84, FC + 8, 14, 'outdoor', false);
  m.zone('Fore Deck', 55.2, -0.1, -14, 62, 6, 14, 'outdoor', false);
  m.hotspots.push({ x: 68, y: FC, z: 0 }, { x: 58, y: 0, z: 6 }, { x: -60, y: 0, z: 0 }, { x: -60, y: L2, z: 0 }, { x: -24, y: HOLD, z: 0 }, { x: 20, y: HOLD, z: 0 }, { x: 44, y: HOLD, z: -4 });

  // ------------------------------------------------------------------ props (cosmetic, client physics)
  for (const [x, z] of [[-48.5, 12.6], [-47.6, 12.9], [11, -12.9], [11.8, -12.5], [44, 12.8], [56, -12], [-20, HOLD + 100]] as const) {
    if (z > 50) continue;
    m.prop('barrel', x, DECK, z, x * 0.7, true);
  }
  for (const [x, y, z] of [[-26, HOLD, 4], [-25.2, HOLD, 4.4], [12, HOLD, -8], [34, HOLD, 4.5], [-58.8, 0.76, -6], [-58, 0.76, 6], [-58.2, 0.76, -5.8]] as const) {
    m.prop(y > 0 ? 'bottle' : 'barrel', x, y, z, x, true);
  }
  for (const [x, z] of [[-57, -6.9], [-59.5, -5.2], [-57.5, 5.2], [-59.8, 6.8], [-56.8, 0.5]] as const) m.prop('chair', x, DECK, z, x * 1.3, true);
  for (const [x, z] of [[-58.8, -5.6], [-58, 6.3], [-57.6, -6.4]] as const) m.prop('cup', x, 0.76, z, 0, true);
  for (const [x, y, z] of [[-56.2, L2 + 1.1, -3], [-56.2, L2 + 1.1, 3], [-56.2, L2 + 1.1, 0]] as const) m.prop('monitor', x, y, z, -Math.PI / 2, true);
  for (const [x, z] of [[-30, 10.2], [10, -10.2], [45, 10.2], [-66, 13.6]] as const) m.prop('lifebuoy', x, 1.1, z, z > 0 ? 0 : Math.PI, false);
  for (const [x, y, z] of [[0, 1.0, 4.2], [5, 1.0, -4.8], [-44, 0, 0.6], [49, 0, -0.8], [-10, 0, 0.3], [15, 0, -0.5], [33, 0, 0.8], [-28, 0, 0.5]] as const) m.prop('smallcrate', x, y, z, x * 0.37, true);
  for (const [x, y, z] of [[-67, 0, -8.8], [66.5, 0, 4.8], [-56.5, L1, 9.2], [62.8, FC, 0]] as const) m.prop('extinguisher', x, y, z, 0, true);
  m.prop('toolbox', -66.2, 1.2, -4, 0.4, true);
  m.prop('toolbox', 66, 0.8, 0.2, 2.2, true);
  m.prop('rope', 74, FC, 9, 0, false);
  m.prop('rope', -73.8, 0, 2, 0, false);
  m.prop('gascyl', 45.5, 0, 12.9, 0, true);
  m.prop('gascyl', 45.9, 0, 12.6, 0, true);
  m.prop('gascyl', -14, HOLD, -9.6, 0, true);
  m.prop('lifeboat', -66, 4.8, 13.8, 0, false);
  m.prop('lifeboat', -66, 4.8, -13.8, Math.PI, false);

  // ------------------------------------------------------------------ lights
  const sodium = '#ffb35a', cool = '#bcd7ff', warm = '#ffd9a0', red = '#ff3b2f', green = '#3bff6a';
  m.light({ kind: 'spot', pos: { x: -53.8, y: 10.4, z: 6 }, dir: { x: 1, y: -0.32, z: -0.05 }, angle: 1.05, color: cool, intensity: 2.0, range: 70, fixture: 'flood' });
  m.light({ kind: 'spot', pos: { x: -53.8, y: 10.4, z: -6 }, dir: { x: 1, y: -0.32, z: 0.05 }, angle: 1.05, color: cool, intensity: 2.0, range: 70, fixture: 'flood' });
  m.light({ kind: 'spot', pos: { x: -18.6, y: 9.2, z: 1.8 }, dir: { x: 0.2, y: -1, z: 0.2 }, angle: 1.3, color: sodium, intensity: 1.6, range: 26, fixture: 'flood' });
  m.light({ kind: 'spot', pos: { x: 23.8, y: 9.2, z: -1.8 }, dir: { x: -0.2, y: -1, z: -0.2 }, angle: 1.3, color: sodium, intensity: 1.6, range: 26, fixture: 'flood' });
  m.light({ kind: 'spot', pos: { x: 69.6, y: 13.5, z: 0 }, dir: { x: -1, y: -0.45, z: 0 }, angle: 1.0, color: cool, intensity: 1.8, range: 60, fixture: 'flood' });
  m.light({ kind: 'point', pos: { x: 2.6, y: 6.0, z: 0 }, color: sodium, intensity: 0.9, range: 16, fixture: 'none' });
  for (const x of [-40, -10, 20, 50]) {
    m.light({ kind: 'point', pos: { x, y: 2.6, z: 13.4 }, color: sodium, intensity: 0.7, range: 11, fixture: 'bulkhead' });
    m.light({ kind: 'point', pos: { x: x + 12, y: 2.6, z: -13.4 }, color: sodium, intensity: 0.7, range: 11, fixture: 'bulkhead' });
  }
  for (const x of [-46, -26, -4, 16, 36, 54]) m.light({ kind: 'point', pos: { x, y: -1.2, z: 0 }, color: warm, intensity: 0.85, range: 14, fixture: 'hanging', flicker: x === 16 });
  m.light({ kind: 'point', pos: { x: 3, y: HOLD + 2.8, z: 0 }, color: '#9fe0ff', intensity: 0.6, range: 7, fixture: 'bulkhead' });
  m.light({ kind: 'point', pos: { x: -58.5, y: 2.7, z: 0 }, color: warm, intensity: 0.9, range: 10, fixture: 'bulkhead' });
  m.light({ kind: 'point', pos: { x: -67.5, y: 2.7, z: 0 }, color: '#d9fff4', intensity: 0.7, range: 9, fixture: 'bulkhead', flicker: true });
  m.light({ kind: 'point', pos: { x: -62, y: L1 + 2.7, z: 0 }, color: warm, intensity: 0.6, range: 10, fixture: 'bulkhead' });
  m.light({ kind: 'point', pos: { x: -62, y: L2 + 2.8, z: 0 }, color: '#8fd9ff', intensity: 0.65, range: 12, fixture: 'bulkhead' });
  m.light({ kind: 'point', pos: { x: 66, y: 2.0, z: 0 }, color: warm, intensity: 0.7, range: 8, fixture: 'bulkhead' });
  m.light({ kind: 'point', pos: { x: -56.9, y: L2 + 1.6, z: 13.8 }, color: red, intensity: 0.5, range: 5, fixture: 'nav' });
  m.light({ kind: 'point', pos: { x: -56.9, y: L2 + 1.6, z: -13.8 }, color: green, intensity: 0.5, range: 5, fixture: 'nav' });

  // ------------------------------------------------------------------ spawns
  // team 0: stern / superstructure
  for (const [x, y, z] of [[-59, 0, -2.5], [-59, 0, 3], [-66, 0, -6], [-74, 0, 8], [-74, 0, -9], [-64, L1, 0], [-57, L1, -5], [-57, L1, 5], [-62, L2, 3], [-56, 0, 12], [-56, 0, -12], [-52.8, L1, 0]] as const)
    m.spawn(x, y, z, Math.PI / 2, 0);
  // team 1: bow / forecastle
  for (const [x, y, z] of [[66, 0, -1.5], [66, 0, 2.5], [68, FC, 0], [74, FC, 6], [74, FC, -6], [77.5, FC, 2.5], [59, 0, 8], [59, 0, -8], [60, 0, 12.2], [60, 0, -12.2], [65, FC, 11], [65, FC, -11]] as const)
    m.spawn(x, y, z, -Math.PI / 2, 1);
  // neutral (FFA / dynamic TDM)
  for (const [x, y, z, yaw] of [[-44, 0, 0, 1.57], [-27.7, 0, -1.2, 1.57], [-9.5, 0, 3.7, -1.57], [14.7, 0, -3.7, 1.57], [32.9, 0, 1.2, -1.57], [49.1, 0, 0, -1.57], [-30, HOLD, 0, 1.57], [0, HOLD, 7.5, 1.57], [30, HOLD, -6, -1.57], [48, HOLD, 4, -1.57], [-20, 0, 12, 1.57], [20, 0, -11, -1.57], [3, HOLD, 0, 0], [-35.8, 0, 0, 0], [41, 0, 0, 3.14]] as const)
    m.spawn(x, y, z, yaw, -1);

  // ------------------------------------------------------------------ capture points (Domination)
  m.capture.push({ id: 'A', name: 'Bridge Front', pos: { x: -46, y: 0, z: 0 }, radius: 4.5 });
  m.capture.push({ id: 'B', name: 'Plaza', pos: { x: 2.6, y: 1.0, z: 0 }, radius: 5 });
  m.capture.push({ id: 'C', name: 'Fore Deck', pos: { x: 50.5, y: 0, z: 0 }, radius: 4.5 });

  return {
    id: 'blackwater',
    name: 'BLACKWATER',
    subtitle: 'MV Halcyon Star · Cape Varden Approach',
    lore: 'A 220-metre container feeder that went dark off Cape Varden. Containers stacked three high, a cargo hold that smells of diesel and rust, and a bridge with a view of everything — if you survive long enough to enjoy it.',
    boxes: m.boxes,
    containers: m.containers,
    props: m.props,
    lights: m.lights,
    spawns: m.spawns,
    zones: m.zones,
    volumes: m.volumes,
    capture: m.capture,
    hotspots: m.hotspots,
    bounds: { min: { x: -78, y: -10, z: -16 }, max: { x: 85, y: 20, z: 16 } },
    killY: -12,
    waterY: -7.2,
    variants: {
      storm_night: {
        id: 'storm_night', name: 'Storm · Night',
        sky: { top: '#05070b', horizon: '#18222c', sun: '#8aa6c9' },
        fog: { color: '#121a22', density: 0.0115 },
        ambient: 0.62,
        moon: { dir: { x: 0.35, y: -0.8, z: 0.45 }, color: '#9bb4d6', intensity: 0.9 },
        rain: 1, lightning: true, wind: 1, waves: 1, exposure: 1.5,
      },
      fog_dawn: {
        id: 'fog_dawn', name: 'Fog · Dawn',
        sky: { top: '#5b6c80', horizon: '#d4b49a', sun: '#ffd2a1' },
        fog: { color: '#a9a6a2', density: 0.016 },
        ambient: 0.75,
        moon: { dir: { x: -0.7, y: -0.35, z: 0.3 }, color: '#ffd0a0', intensity: 1.4 },
        rain: 0, lightning: false, wind: 0.4, waves: 0.4, exposure: 1.0,
      },
      clear_dusk: {
        id: 'clear_dusk', name: 'Clear · Dusk',
        sky: { top: '#253857', horizon: '#ff9a5c', sun: '#ffb070' },
        fog: { color: '#6d6170', density: 0.0055 },
        ambient: 0.7,
        moon: { dir: { x: -0.8, y: -0.25, z: -0.2 }, color: '#ffb278', intensity: 2.2 },
        rain: 0, lightning: false, wind: 0.3, waves: 0.5, exposure: 1.0,
      },
      overcast_day: {
        id: 'overcast_day', name: 'Overcast · Day',
        sky: { top: '#7f8c99', horizon: '#c5cbd0', sun: '#f3f1ea' },
        fog: { color: '#9aa3ab', density: 0.007 },
        ambient: 1.0,
        moon: { dir: { x: 0.3, y: -0.9, z: 0.2 }, color: '#f5f3ee', intensity: 1.7 },
        rain: 0.25, lightning: false, wind: 0.6, waves: 0.7, exposure: 1.0,
      },
    },
  };
}
