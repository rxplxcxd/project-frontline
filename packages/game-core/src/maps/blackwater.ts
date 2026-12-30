import type { MachineDef, PartDef } from '../machines.js';
import { BoxFlag } from '../world.js';
import { BLACKWATER_LIBRARY } from './data/arenaLibrary.js';
import { addLibrarySolids } from './library.js';
import { CONTAINER_H, CONTAINER_W, MapBuilder, type ContainerColor, type Face, type MapBox, type MapDef } from './types.js';

/**
 * BLACKWATER — the container freighter MV Halcyon Star, caught in a storm off Cape Varden.
 *
 * Layout (x = length, bow at +x; z = beam, port side +z), built around designed routes that the
 * flow audit walks with the real movement code (documentation/MAP_FLOW_AUDIT.md):
 *  - three deck lanes (primary): the port and starboard walkways, 4 m wide with cover only against
 *    the bulwark, and the centre lane, a 4.9 m alley straight through every bay that the two
 *    cranes and the Plaza hatch split into 20–30 m fights
 *  - cross-aisles between the bays every 16–18 m tie the lanes together
 *  - the cargo hold under the deck is the covered flank (secondary), six stairwells
 *  - the lashing catwalk on the starboard-inner container tops is the elevated flank
 *    (secondary): high ground over the centre lane, no cover, ladders at both ends and the Plaza
 *  - the superstructure (team 0) has a switchback stair core, balconies and bridge wings
 *  - container tunnels, the pump room and the bosun's store are optional shortcuts (tertiary)
 *  - stern superstructure x -72..-54, the Apron x -54..-43.8, bays A–F, the Plaza amidships,
 *    the Fore Deck and the forecastle (team 1) behind its breakwater
 */
/** `bare` leaves the library's models out (for the tool that places them, tools/world/dress.ts). */
export function buildBlackwater(o: { bare?: boolean } = {}): MapDef {
  const m = new MapBuilder();
  const DECK = 0;
  const HOLD = -6;
  const SLIP = BoxFlag.SLIPPERY;
  const FENCE = BoxFlag.INVISIBLE | BoxFlag.NO_WALK | BoxFlag.SHOOT_THROUGH;
  /** The underside of a deck is the ceiling of the room below: painted light, as aboard any ship. */
  const UNDER: Partial<MapBox> = { faces: { '-y': 'ceiling' } };
  /** Outer walls are bare plate outside and panelled on the side that faces the rooms. */
  const LINED = (side: Face): Partial<MapBox> => ({ faces: { [side]: 'wall_inner' } });
  const CR1 = -18.6, CR2 = 23.8; // centres of the two wide cross-aisles (cranes, stairwells)

  /** Cover with a model that fills it: the box stops bullets, the model is what shows. `turn` in quarter circles. */
  const fitted = (prop: string, x: number, y: number, z: number, sx: number, sy: number, sz: number, turn = 0) => {
    const [w, d] = turn % 2 ? [sz, sx] : [sx, sz];
    m.cover(x, y + sy / 2, z, w, sy, d, 'invisible', 'metal');
    m.prop(prop, x, y, z, (turn * Math.PI) / 2);
  };

  // ------------------------------------------------------------------ hull & deck
  // Stairwells into the hold. S1 sits on the Apron (starboard), S6 on the Fore Deck (port): both
  // beside the centre lane instead of in it. S2–S5 run across the beam in the wide cross-aisles,
  // entered from the walkway side, so the aisles stay open on both sides of each opening.
  const stairHoles = [
    { x0: -50.2, x1: -46.8, z0: -6.6, z1: -4.2 }, // S1
    { x0: CR1 - 1.2, x1: CR1 + 1.2, z0: 4.2, z1: 7.8 }, // S2
    { x0: CR1 - 1.2, x1: CR1 + 1.2, z0: -7.8, z1: -4.2 }, // S3
    { x0: CR2 - 1.2, x1: CR2 + 1.2, z0: 4.2, z1: 7.8 }, // S4
    { x0: CR2 - 1.2, x1: CR2 + 1.2, z0: -7.8, z1: -4.2 }, // S5
    { x0: 55.2, x1: 58.8, z0: 3.8, z1: 6.2 }, // S6
  ];
  m.slab(-76, 62, -14, 14, DECK - 0.4, DECK, 'deck_wet', 'metal', stairHoles, SLIP, UNDER);

  // Bulwarks (solid steel, chest-high cover) + invisible fence above them
  m.box(-76, DECK, 13.75, 62, DECK + 1.1, 14.05, 'hull', 'metal');
  m.box(-76, DECK, -14.05, 62, DECK + 1.1, -13.75, 'hull', 'metal');
  m.box(-76.3, DECK, -14, -75.95, DECK + 1.1, 14, 'hull', 'metal');
  m.box(-76, DECK + 1.1, 14.05, 76.3, 14, 14.4, 'invisible', 'metal', FENCE);
  m.box(-76, DECK + 1.1, -14.4, 76.3, 14, -14.05, 'invisible', 'metal', FENCE);
  m.box(-76.7, DECK + 1.1, -14, -76.3, 14, 14, 'invisible', 'metal', FENCE);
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
  // stairwells (the builder closes the space under each flight with a steel skirt)
  m.stairs(-50.2, -5.4, DECK, HOLD, '+x', 2.4, 7.2); // S1: entered from the Apron, facing the bow
  m.stairs(CR1, 7.8, DECK, HOLD, '-z', 2.4, 6.0); // S2: entered from the port walkway
  m.stairs(CR1, -7.8, DECK, HOLD, '+z', 2.4, 6.0); // S3: from the starboard walkway
  m.stairs(CR2, 7.8, DECK, HOLD, '-z', 2.4, 6.0); // S4
  m.stairs(CR2, -7.8, DECK, HOLD, '+z', 2.4, 6.0); // S5
  m.stairs(58.8, 5.0, DECK, HOLD, '-x', 2.4, 7.2); // S6: entered from the Fore Deck, facing the stern
  // railings around the openings, open on the entry side
  m.rail(-50.2, -6.65, -46.8, -6.65, DECK);
  m.rail(-50.2, -4.15, -46.8, -4.15, DECK);
  m.rail(-46.75, -6.6, -46.75, -4.2, DECK);
  for (const cx of [CR1, CR2]) {
    for (const sd of [1, -1]) {
      m.rail(cx - 1.25, sd * 4.2, cx - 1.25, sd * 7.8, DECK);
      m.rail(cx + 1.25, sd * 4.2, cx + 1.25, sd * 7.8, DECK);
      m.rail(cx - 1.2, sd * 4.15, cx + 1.2, sd * 4.15, DECK);
    }
  }
  m.rail(55.2, 3.75, 58.8, 3.75, DECK);
  m.rail(55.2, 6.25, 58.8, 6.25, DECK);

  // hold cover: crate stacks, hold containers, pump room (placed clear of the stair landings)
  const crate = (x: number, y: number, z: number, s = 1.2) => m.cbox(x, y + s / 2, z, s, s, s, 'crate', 'wood', BoxFlag.PENETRABLE, { role: 'cover' });
  crate(-44, HOLD, 7.5); crate(-44, HOLD + 1.2, 7.5); crate(-42.7, HOLD, 7.6); crate(-36, HOLD, -8); crate(-34.8, HOLD, -8.1, 1.0);
  crate(-25, HOLD, 2.4); crate(-25, HOLD, -2.2); crate(-14, HOLD, 8.4); crate(-13, HOLD, 8.6, 0.9); crate(-2, HOLD, -8.3);
  crate(16.4, HOLD, 8.7); crate(16.4, HOLD + 1.2, 8.7); crate(28, HOLD, -2); crate(39, HOLD, 7.9); crate(40.2, HOLD, 8.0, 1.0);
  crate(49, HOLD, -7.6); crate(49, HOLD + 1.2, -7.6); crate(47.8, HOLD, -7.5, 1.0);
  m.container(-31, 0, -9.0, 6.06, 'grey', HOLD, { brand: 2 });
  m.container(-31, 0, 9.0, 6.06, 'teal', HOLD, { brand: 1 });
  m.container(40, 0, -9.0, 6.06, 'orange', HOLD, { brand: 3 });
  m.container(30, 0, 9.0, 6.06, 'red', HOLD, { brand: 0 });
  // pump room (enclosed with four doors) under the Plaza
  m.wallX(-4, 10, -3.2, 0.25, HOLD, HOLD + 3.2, 'wall_inner', [{ a: 2.2, b: 3.8 }]);
  m.wallX(-4, 10, 3.2, 0.25, HOLD, HOLD + 3.2, 'wall_inner', [{ a: 2.2, b: 3.8 }]);
  m.wallZ(-3.2, 3.2, -4, 0.25, HOLD, HOLD + 3.2, 'wall_inner', [{ a: -0.9, b: 0.9 }]);
  m.wallZ(-3.2, 3.2, 10, 0.25, HOLD, HOLD + 3.2, 'wall_inner', [{ a: -0.9, b: 0.9 }]);
  m.box(-4, HOLD + 3.2, -3.3, 10, HOLD + 3.45, 3.3, 'ceiling', 'metal');
  fitted('pump', 0.5, HOLD, 0, 2.2, 1.2, 1.4); // the rest of its machinery: tools/world/dress.ts
  m.zone('Cargo Hold', -54, HOLD - 0.5, -10.5, 62, DECK - 0.4, 10.5, 'hall', true);
  m.zone('Pump Room', -4, HOLD - 0.5, -3.2, 10, HOLD + 3.2, 3.2, 'room', true);

  // ------------------------------------------------------------------ stern superstructure
  const SX0 = -72, SX1 = -54, L1 = 3.4, L2 = 6.8, ROOF = 10.2;
  const W = 0.3;
  // Stair core in the open west end: flight 1 (L0→L1) rises toward the bow side, flight 2
  // (L1→L2) comes back over it, so every flight starts and ends on a free landing.
  const SCX = -70.5;
  // L0: two 2 m front doors onto the Apron, 2 m side doors onto the walkways
  m.wallZ(-10, 10, SX1, W, DECK, L1 - 0.3, 'superstructure', [
    { a: -6, b: -4 }, { a: 4, b: 6 },
    { a: -9, b: -7.2, y0: 1.1, y1: 2.3 }, { a: -1.6, b: 1.6, y0: 1.1, y1: 2.3 }, { a: 7.2, b: 9, y0: 1.1, y1: 2.3 },
  ], 'metal', 0, LINED('-x'));
  m.wallZ(-10, 10, SX0, W, DECK, ROOF, 'superstructure', [], 'metal', 0, LINED('+x'));
  m.wallX(SX0, SX1, 10, W, DECK, L1 - 0.3, 'superstructure', [{ a: -60.4, b: -58.4 }], 'metal', 0, LINED('-z'));
  m.wallX(SX0, SX1, -10, W, DECK, L1 - 0.3, 'superstructure', [{ a: -60.4, b: -58.4 }], 'metal', 0, LINED('+z'));
  m.wallZ(-10, 10, -63, 0.2, DECK, L1 - 0.3, 'wall_inner', [{ a: -1, b: 1 }, { a: 5.8, b: 7.6 }]);
  // windows glass (shoot-through)
  for (const [a, b] of [[-9, -7.2], [-1.6, 1.6], [7.2, 9]] as const) m.box(SX1 - 0.04, 1.1, a, SX1 + 0.04, 2.3, b, 'glass', 'glass', BoxFlag.SHOOT_THROUGH);
  m.zone('Mess Hall', -63, DECK - 0.1, -10, -54, L1 - 0.3, 10, 'room', true);
  m.zone('Engine Control', -72, DECK - 0.1, -10, -63, L1 - 0.3, 10, 'room', true);
  m.stairs(SCX, -5.6, DECK, L1, '+z', 1.8, 4.6, 'grate', 'grate'); // flight 1
  m.stairs(SCX, 5.6, L1, L2, '-z', 1.8, 4.6, 'grate', 'grate'); // flight 2

  // L1 floor + walls
  m.slab(SX0, SX1, -10, 10, L1 - 0.3, L1, 'floor_inner', 'carpet', [{ x0: SCX - 1.1, x1: SCX + 1.1, z0: -5.6, z1: -1.0 }], 0, UNDER);
  m.wallZ(-10, 10, SX1, W, L1, L2 - 0.3, 'superstructure', [{ a: -0.9, b: 0.9 }, { a: -8.6, b: -3.2, y0: L1 + 1.0, y1: L1 + 2.3 }, { a: 3.2, b: 8.6, y0: L1 + 1.0, y1: L1 + 2.3 }], 'metal', 0, LINED('-x'));
  for (const [a, b] of [[-8.6, -3.2], [3.2, 8.6]] as const) m.box(SX1 - 0.04, L1 + 1.0, a, SX1 + 0.04, L1 + 2.3, b, 'glass', 'glass', BoxFlag.SHOOT_THROUGH);
  m.wallX(SX0, SX1, 10, W, L1, L2 - 0.3, 'superstructure', [{ a: -58, b: -56 }], 'metal', 0, LINED('-z'));
  m.wallX(SX0, SX1, -10, W, L1, L2 - 0.3, 'superstructure', [{ a: -58, b: -56 }], 'metal', 0, LINED('+z'));
  // crew cabins: corridor along x at z -1.3..1.3, open to the stair core at its west end
  m.wallX(-68, SX1, 1.4, 0.15, L1, L2 - 0.3, 'wall_inner', [{ a: -62, b: -60.8 }, { a: -58, b: -56.8 }]);
  m.wallX(-68, SX1, -1.4, 0.15, L1, L2 - 0.3, 'wall_inner', [{ a: -62, b: -60.8 }, { a: -58, b: -56.8 }]);
  m.wallZ(1.4, 10, -60, 0.15, L1, L2 - 0.3, 'wall_inner');
  m.wallZ(-10, -1.4, -60, 0.15, L1, L2 - 0.3, 'wall_inner');
  m.zone('Crew Deck', SX0, L1 - 0.1, -10, SX1, L2 - 0.3, 10, 'corridor', true);
  // L1 balconies: front (with a drop gap in the middle), side strips to the side doors, and
  // landings for the two outside stairs that run along the bulwarks down to the Apron
  m.box(SX1, L1 - 0.3, -13.6, -51.6, L1, 13.6, 'grate', 'grate');
  for (const sd of [1, -1]) {
    m.box(-51.6, L1 - 0.3, sd > 0 ? 11.9 : -13.6, -49.8, L1, sd > 0 ? 13.6 : -11.9, 'grate', 'grate'); // stair landing
    m.box(-58.6, L1 - 0.3, sd > 0 ? 10.15 : -11.9, SX1, L1, sd > 0 ? 11.9 : -10.15, 'grate', 'grate'); // side strip
    m.rail(-51.6, sd * 1.2, -51.6, sd * 11.9, L1);
    m.rail(-51.6, sd * 11.9, -49.8, sd * 11.9, L1);
    m.rail(SX1, sd * 13.6, -49.8, sd * 13.6, L1);
    m.rail(SX1, sd * 11.9, SX1, sd * 13.6, L1);
    m.rail(-58.6, sd * 11.9, SX1, sd * 11.9, L1);
    m.rail(-58.6, sd * 10.15, -58.6, sd * 11.9, L1);
    m.stairs(-45.4, sd * 12.75, DECK, L1, '-x', 1.6, 4.4); // Apron → balcony
  }
  m.zone('Balcony', -58.6, L1 - 0.1, -13.6, -49.8, L1 + 2.5, 13.6, 'outdoor', false);

  // L2 bridge
  m.slab(SX0, SX1, -10, 10, L2 - 0.3, L2, 'floor_inner', 'tile', [{ x0: SCX - 1.1, x1: SCX + 1.1, z0: 1.0, z1: 5.6 }], 0, UNDER);
  m.wallZ(-10, 10, SX1, W, L2, ROOF - 0.3, 'superstructure', [{ a: -9, b: 9, y0: L2 + 1.05, y1: L2 + 2.7 }], 'metal', 0, LINED('-x'));
  m.box(SX1 - 0.04, L2 + 1.05, -9, SX1 + 0.04, L2 + 2.7, 9, 'glass', 'glass', BoxFlag.SHOOT_THROUGH);
  m.wallX(SX0, SX1, 10, W, L2, ROOF - 0.3, 'superstructure', [{ a: -58, b: -56 }, { a: -66, b: -60, y0: L2 + 1.1, y1: L2 + 2.6 }], 'metal', 0, LINED('-z'));
  m.wallX(SX0, SX1, -10, W, L2, ROOF - 0.3, 'superstructure', [{ a: -58, b: -56 }, { a: -66, b: -60, y0: L2 + 1.1, y1: L2 + 2.6 }], 'metal', 0, LINED('+z'));
  for (const zs of [10, -10]) m.box(-66, L2 + 1.1, zs - 0.04, -60, L2 + 2.6, zs + 0.04, 'glass', 'glass', BoxFlag.SHOOT_THROUGH);
  m.cover(-56.2, L2 + 0.55, 0, 1.0, 1.1, 10, 'invisible', 'metal'); // console, in five parts
  for (let i = -2; i <= 2; i++) m.prop(i % 2 ? 'bridge_console_b' : 'bridge_console', -56.2, L2, i * 2, -Math.PI / 2);
  fitted('helm', -60.5, L2, 0, 1.2, 1.0, 1.2, 3);
  fitted('chart_table', -65, L2, -6, 2.4, 0.9, 1.4);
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
  m.prop('mast_radar', -62, ROOF, 0, Math.PI / 2);

  // stern poop deck
  fitted('winch', -74.6, 0, 10.8, 1.4, 0.9, 1.4); // mooring winches, in the corners, ropes to the bollards
  fitted('winch', -74.6, 0, -10.8, 1.4, 0.9, 1.4, 2);
  const bitts = (x: number, z: number) => { // a pair of bollards along the bulwark
    m.cbox(x, 0.32, z, 1.2, 0.64, 0.5, 'invisible', 'metal', 0, { role: 'deco' });
    m.prop('bollard', x, DECK, z, Math.PI / 2);
  };
  bitts(-75.2, 13.3); bitts(-75.2, -13.3);
  m.zone('Stern', -76, -0.1, -14, -72, 6, 14, 'outdoor', false);

  // ------------------------------------------------------------------ the Apron (bridge front)
  // Team 0's front yard: 10 m of open deck between the superstructure and the first bay, the
  // Domination A point in the middle, S1 on the starboard side and a winch house to port.
  fitted('winch_large', -48.5, 0, 5.4, 2.4, 1.4, 1.6);
  m.zone('Apron', SX1, -0.1, -14, -43.8, 6, 14, 'outdoor', false);

  // ------------------------------------------------------------------ container bays
  // Per slot (z, starboard → port): stack height, 't' = the bottom box is a tunnel (open both
  // ends). Slots 3 and 4 stay empty in every bay: that is the centre lane. Slot 2 is one high
  // everywhere: the lashing catwalk. Bay A is a 20 ft bay so the Apron gets its depth.
  const slotZ = (i: number) => -4 * CONTAINER_W + CONTAINER_W / 2 + i * CONTAINER_W;
  const colors: ContainerColor[] = ['red', 'blue', 'teal', 'grey', 'orange', 'yellow', 'green', 'white'];
  let ci = 0;
  const pickColor = () => colors[(ci++ * 5 + 3) % colors.length]!;
  const bays: { x: number; len: number; slots: string[]; name: string }[] = [
    { x: -40.8, len: 6.06, name: 'Bay A', slots: ['2', '2', '1', '', '', '2', 't2', '2'] },
    { x: -27.7, len: 12.19, name: 'Bay B', slots: ['3', '2', '1', '', '', '1', '2', '3'] },
    { x: -9.5, len: 12.19, name: 'Bay C', slots: ['2', '3', '1', '', '', '2', '2', '3'] },
    { x: 14.7, len: 12.19, name: 'Bay D', slots: ['3', '2', '1', '', '', '2', '3', '2'] },
    { x: 32.9, len: 12.19, name: 'Bay E', slots: ['3', '2', '1', '', '', '1', '2', '3'] },
    { x: 49.1, len: 12.19, name: 'Bay F', slots: ['2', 't2', '1', '', '', '2', '3', '2'] },
  ];
  for (const bay of bays) {
    bay.slots.forEach((code, i) => {
      if (!code) return;
      const z = slotZ(i);
      const n = Number(code.replace('t', ''));
      for (let lvl = 0; lvl < n; lvl++) {
        m.container(bay.x, lvl, z, bay.len, pickColor(), DECK, { open: code.startsWith('t') && lvl === 0, brand: (ci + lvl) % 4, flip: (i + lvl) % 2 === 1 });
      }
    });
    m.zone(bay.name, bay.x - bay.len / 2, -0.1, -10, bay.x + bay.len / 2, 9, 10, 'outdoor', false);
    m.hotspots.push({ x: bay.x, y: 0, z: 0 });
  }
  const CW = slotZ(2); // catwalk centre line
  const TOP1 = CONTAINER_H; // one-high container top
  // lashing catwalk: grating bridges between the slot-2 tops over the cross-aisles (2.4 m of
  // headroom under them), ladders up at the Apron, both Plaza edges and the Fore Deck
  for (const [x0, x1] of [[-37.77, -33.795], [-21.605, -15.595], [20.795, 26.805], [38.995, 43.005]] as const) {
    m.box(x0, TOP1 - 0.2, CW - CONTAINER_W / 2, x1, TOP1, CW + CONTAINER_W / 2, 'grate', 'grate', 0, { profile: 'walkable' });
    m.rail(x0, CW - CONTAINER_W / 2 + 0.05, x1, CW - CONTAINER_W / 2 + 0.05, TOP1);
    m.rail(x0, CW + CONTAINER_W / 2 - 0.05, x1, CW + CONTAINER_W / 2 - 0.05, TOP1);
  }
  m.ladder(-43.83, CW, DECK, TOP1, '+x'); // Apron
  m.ladder(-3.405, CW, DECK, TOP1, '-x'); // Plaza, Bay C side
  m.ladder(8.605, CW, DECK, TOP1, '+x'); // Plaza, Bay D side
  m.ladder(55.195, CW, DECK, TOP1, '-x'); // Fore Deck
  // two one-high perches on the port-inner row, reached from the 4 m aisles
  m.ladder(-33.795, slotZ(5), DECK, TOP1, '+x');
  m.ladder(38.995, slotZ(5), DECK, TOP1, '-x');
  m.cover(-24.2, TOP1 + 0.5, slotZ(5), 1.0, 1.0, 1.4, 'crate', 'wood', BoxFlag.PENETRABLE); // perch cover
  m.cover(29.4, TOP1 + 0.5, slotZ(5), 1.0, 1.0, 1.4, 'crate', 'wood', BoxFlag.PENETRABLE);
  m.hotspots.push({ x: -27.7, y: TOP1, z: CW }, { x: 32.9, y: TOP1, z: CW }, { x: -27.7, y: TOP1, z: slotZ(5) }, { x: 32.9, y: TOP1, z: slotZ(5) }, { x: -9.5, y: TOP1, z: CW }, { x: 49.1, y: TOP1, z: CW });

  // cranes on the centre line of the two wide aisles: the centre lane forks around them
  for (const cx of [CR1, CR2]) {
    m.cover(cx, 1.35, 0, 3.0, 2.7, 3.0, 'steel_yellow', 'metal'); // machine room
    m.box(cx - 1.12, 2.7, -1.12, cx + 1.12, 9, 1.12, 'invisible', 'metal'); // round pedestal
    m.box(cx - 1.5, 2.7, -1.5, cx + 1.5, 9, 1.5, 'invisible', 'metal', BoxFlag.SHOOT_THROUGH); // nobody perches beside it
    m.prop('crane_base', cx, DECK, 0, 0);
    m.hotspots.push({ x: cx + 2.4, y: 0, z: 2.8 }, { x: cx - 2.4, y: 0, z: -2.8 });
  }
  // slewing house, cab and lattice boom (visual)
  m.prop('crane_jib', CR1, 10.8, 0, Math.PI * 0.12);
  m.prop('crane_jib', CR2, 10.8, 0, Math.PI * 1.1);

  // the Plaza amidships – a low hatch cover you step onto, cover kept off its centre
  m.box(-1.6, DECK, -6, 6.8, DECK + 0.45, 6, 'hatch', 'metal', SLIP); // 1.8 m of deck to each bay: ladder room
  const HT = DECK + 0.45;
  m.cover(0.2, HT + 0.6, -3.6, 2.4, 1.2, 1.2, 'crate', 'wood', BoxFlag.PENETRABLE);
  m.cover(5.0, HT + 0.6, 3.6, 2.4, 1.2, 1.2, 'crate', 'wood', BoxFlag.PENETRABLE);
  m.zone('Plaza', -3.4, -0.1, -10, 8.6, 9, 10, 'outdoor', false);
  m.hotspots.push({ x: 2.6, y: HT, z: 0 });

  // ------------------------------------------------------------------ walkways
  // 4 m from container face to bulwark. Cover sits against the bulwark only (1.2 m deep, 2.8 m
  // of lane left) and alternates sides; bollards and pipes are decoration at the edges.
  // The hold's vent housings are part of the ship; pallets, racks and machines between them come
  // from the model library (tools/world/dress.ts).
  for (const [x, side] of [[-36, 1], [22, 1], [30, -1]] as const) fitted('vent_house', x, 0, side * 13.12, 2.4, 1.3, 1.2, side > 0 ? 2 : 0);
  for (const x of [-40, -12, 16, 38]) { bitts(x, 13.4); bitts(x + 4, -13.4); }
  // pipe runs along the container faces (low enough to walk over)
  m.box(-26, DECK, 9.78, -16, DECK + 0.35, 10.2, 'pipe', 'metal', 0, { role: 'deco' });
  m.box(28, DECK, -10.2, 38, DECK + 0.35, -9.78, 'pipe', 'metal', 0, { role: 'deco' });
  m.zone('Port Walkway', -76, -0.1, 9.8, 62, 8, 14, 'outdoor', false);
  m.zone('Starboard Walkway', -76, -0.1, -14, 62, 8, -9.8, 'outdoor', false);
  m.hotspots.push({ x: -20, y: 0, z: 11.2 }, { x: 20, y: 0, z: -11.2 }, { x: 40, y: 0, z: 11.2 }, { x: -36, y: 0, z: -11.2 });

  // ------------------------------------------------------------------ forecastle (bow)
  const FC = 2.4;
  // solid blocks either side of bosun's store
  m.box(62, DECK, 6, 76, FC, 14, 'hull', 'metal', 0, LINED('-z'));
  m.box(62, DECK, -14, 76, FC, -6, 'hull', 'metal', 0, LINED('+z'));
  m.box(70, DECK, -6, 76, FC, 6, 'hull', 'metal', 0, LINED('-x'));
  m.box(62, DECK - 0.4, -6, 70, DECK, 6, 'deck', 'metal');
  // bosun's store walls/roof
  m.wallZ(-6, 6, 62.15, W, DECK, FC - 0.3, 'superstructure', [{ a: -4.6, b: -2.8 }, { a: 2.8, b: 4.6 }], 'metal', 0, LINED('+x'));
  m.box(62, FC - 0.3, -6, 70, FC, 6, 'deck', 'metal', 0, UNDER);
  m.cover(68.5, 0.6, -3.5, 1.2, 1.2, 1.2, 'crate', 'wood', BoxFlag.PENETRABLE);
  m.cover(68.5, 0.6, 3.2, 1.2, 1.2, 2.4, 'crate', 'wood', BoxFlag.PENETRABLE);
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
  // breakwater: a 2 m steel wall across the forecastle front, open where the stairs arrive. It
  // keeps the bow spawns out of sight of the bridge and the deck lanes.
  m.box(62.0, FC, -11.7, 62.5, FC + 2.0, 11.7, 'hull', 'metal');
  m.cbox(62.9, FC + 0.9, 6, 0.8, 1.8, 0.25, 'hull', 'metal', 0, { noCollide: true }); // stiffeners
  m.cbox(62.9, FC + 0.9, -6, 0.8, 1.8, 0.25, 'hull', 'metal', 0, { noCollide: true });
  m.cbox(62.9, FC + 0.9, 0, 0.8, 1.8, 0.25, 'hull', 'metal', 0, { noCollide: true });
  // stairs up to the forecastle, tight against the bulwarks so the walkways run straight in
  m.stairs(57.2, 12.7, DECK, FC, '+x', 1.8, 4.6);
  m.stairs(57.2, -12.7, DECK, FC, '+x', 1.8, 4.6);
  m.rail(62, 11.75, 62, 11.8, FC);
  m.rail(62, -11.8, 62, -11.75, FC);
  // bow machinery
  fitted('windlass', 72, FC, 3.5, 2.4, 1.2, 1.6, 1); // anchor chains lead to the bow
  fitted('windlass', 72, FC, -3.5, 2.4, 1.2, 1.6, 1);
  m.cbox(70, FC + 6, 0, 0.5, 12, 0.5, 'invisible', 'metal');
  m.prop('mast_fore', 70, FC, 0, Math.PI / 2);
  m.cbox(78, FC + 0.32, 0, 0.5, 0.64, 1.2, 'invisible', 'metal', 0, { role: 'deco' });
  m.prop('bollard', 78, FC, 0, 0);
  m.zone('Forecastle', 62, FC - 0.1, -14, 84, FC + 8, 14, 'outdoor', false);
  m.zone('Fore Deck', 55.2, -0.1, -14, 62, 6, 14, 'outdoor', false);
  m.hotspots.push({ x: 68, y: FC, z: 0 }, { x: 59.5, y: 0, z: -6 }, { x: -60, y: 0, z: 0 }, { x: -60, y: L2, z: 0 }, { x: -24, y: HOLD, z: 0 }, { x: 20, y: HOLD, z: 0 }, { x: 44, y: HOLD, z: -4 }, { x: -48, y: 0, z: -1 });

  // ------------------------------------------------------------------ props (cosmetic, client physics)
  for (const [x, z] of [[-52.6, 9.2], [-52.0, 9.7], [11, -12.9], [11.9, -12.75], [47, 13.1], [59.5, -9.5]] as const) m.prop('barrel', x, DECK, z, x * 0.7, true);
  for (const [x, y, z] of [[-26, HOLD, 4.6], [-25.2, HOLD, 5.0], [12, HOLD, -8], [34, HOLD, 4.5]] as const) m.prop('barrel', x, y, z, x, true);
  for (const [x, z] of [[-15, 13.6], [15, -13.6], [36, 13.6], [-66, 13.6]] as const) m.prop('lifebuoy', x, 1.1, z, z > 0 ? 0 : Math.PI, false);
  for (const [x, y, z] of [[0.6, HT, 5.2], [3.5, HT, -5.2], [-44.6, 0, 2.1], [49, 0, -2.1], [-10, 0, 2.1], [15, 0, -2.1], [33, 0, 2.1], [-28, 0, -2.1]] as const) m.prop('smallcrate', x, y, z, x * 0.37, true);
  for (const [x, y, z] of [[-69.4, 0, -9.4], [66.5, 0, 4.8], [-56.5, L1, 9.2], [63.0, FC, 0]] as const) m.prop('extinguisher', x, y, z, 0, true);
  m.prop('toolbox', -68.6, 0, 3.7, 0.4, true);
  m.prop('toolbox', 68.7, 0, 0.9, 2.2, true);
  m.prop('rope', 74, FC, 9, 0, false);
  m.prop('rope', -73.8, 0, 2, 0, false);
  m.prop('gascyl', 46.4, 0, 13.2, 0, true);
  m.prop('gascyl', 46.8, 0, 12.9, 0, true);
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
  // the hold's working light: tubes along the sides, alternating, so that pools of light and dark take turns
  const tube = '#e6f2ea';
  [-49.5, -41, -32, -23.5, -14.5, -5.5, 2.5, 12, 20, 27, 35, 43.5, 51, 57.5].forEach((x, i) => m.light({ kind: 'point', pos: { x, y: -0.36, z: i % 2 ? -6.5 : 6.5 }, color: tube, intensity: 0.7, range: 11, fixture: 'tube' }));
  // the house: mess and engine control below, cabins above, a dim bridge on top
  for (const s of [1, -1]) {
    m.light({ kind: 'point', pos: { x: -59.5, y: 3.12, z: s * 6.5 }, color: tube, intensity: 0.65, range: 10, fixture: 'tube', along: 'z' });
    m.light({ kind: 'point', pos: { x: -67.5, y: 3.12, z: s * 6.5 }, color: tube, intensity: 0.75, range: 10, fixture: 'tube', along: 'z' });
    m.light({ kind: 'point', pos: { x: -67.5, y: L1 + 3.12, z: s * 5.5 }, color: warm, intensity: 0.8, range: 9, fixture: 'tube', along: 'z' });
    m.light({ kind: 'point', pos: { x: -56.5, y: L1 + 3.12, z: s * 6 }, color: warm, intensity: 0.7, range: 9, fixture: 'tube', along: 'z' });
  }
  // the bosun's store: one over the shelves, one over the bench
  m.light({ kind: 'point', pos: { x: 65.4, y: 2.07, z: 4.4 }, color: tube, intensity: 0.45, range: 8, fixture: 'tube' });
  m.light({ kind: 'point', pos: { x: 67, y: 2.07, z: -3.8 }, color: tube, intensity: 0.45, range: 8, fixture: 'tube' });
  // a lamp of its own over the chess table and over the desk on the crew deck
  m.light({ kind: 'point', pos: { x: -64.4, y: L1 + 2.35, z: -5.6 }, color: '#ffc27a', intensity: 0.8, range: 9, fixture: 'hanging' });
  m.light({ kind: 'point', pos: { x: -65, y: L1 + 2.35, z: 5.4 }, color: '#ffc27a', intensity: 0.8, range: 9, fixture: 'hanging' });
  m.light({ kind: 'point', pos: { x: -56.9, y: L2 + 1.6, z: 13.8 }, color: red, intensity: 0.5, range: 5, fixture: 'nav' });
  m.light({ kind: 'point', pos: { x: -56.9, y: L2 + 1.6, z: -13.8 }, color: green, intensity: 0.5, range: 5, fixture: 'nav' });


  // ------------------------------------------------------------------ spawns
  // Team 0 inside and behind the superstructure, team 1 in the bosun's store and on the
  // forecastle behind the breakwater: no spawn is in sight of an enemy spawn (flow audit).
  for (const [x, y, z] of [[-59, 0, 0], [-61.5, 0, -5], [-61.5, 0, 5], [-66, 0, -7], [-66, 0, 6.5], [-74, 0, 3], [-74, 0, -3], [-64, L1, 0], [-57, L1, -5], [-57, L1, 5], [-64, 0, 12], [-64, 0, -12]] as const)
    m.spawn(x, y, z, Math.PI / 2, 0);
  for (const [x, y, z] of [[64.2, 0, -1.5], [64.2, 0, 1.5], [68.5, 0, 0], [66, FC, 5], [66, FC, -5], [72, FC, 6.5], [72, FC, -6.5], [74, FC, 0], [77.5, FC, 3], [77.5, FC, -3], [69, FC, 9], [69, FC, -9]] as const)
    m.spawn(x, y, z, -Math.PI / 2, 1);
  // neutral (FFA / dynamic TDM): bays, aisles, hold, walkways
  for (const [x, y, z, yaw] of [[-46, 0, 2.5, 1.57], [-35.8, 0, 6.5, 1.57], [-35.8, 0, -6.5, 1.57], [CR1, 0, -3.0, 1.57], [CR1 + 2.4, 0, 2.6, -1.57], [-1.0, HT, 0, 1.57], [6.0, HT, -0.5, -1.57], [CR2, 0, 3.0, -1.57], [41, 0, -6.5, -1.57], [41, 0, 6.5, -1.57], [59, 0, 1.5, -1.57], [-30, HOLD, 0, 1.57], [0, HOLD, 7.5, 1.57], [30, HOLD, -6, -1.57], [48, HOLD, 4, -1.57], [3, HOLD, 0, 0], [-20, 0, 11.2, 1.57], [20, 0, -11.2, -1.57]] as const)
    m.spawn(x, y, z, yaw, -1);

  // ------------------------------------------------------------------ capture points (Domination)
  m.capture.push({ id: 'A', name: 'Apron', pos: { x: -48, y: 0, z: 0 }, radius: 4.5 });
  m.capture.push({ id: 'B', name: 'Plaza', pos: { x: 2.6, y: HT, z: 0 }, radius: 5 });
  m.capture.push({ id: 'C', name: 'Fore Deck', pos: { x: 58.6, y: 0, z: -3.2 }, radius: 4.5 });

  // ------------------------------------------------------------------ designed routes (flow audit)
  const LANE = 11.1; // walkway lane centre, clear of the bulwark cover
  m.route('port', 'Port walkway', 'primary', 'long outer lane: bulwark cover, a cross-aisle every 16–18 m to duck out', [[-50, 0, 10.6], [-40, 0, LANE], [-10, 0, LANE], [20, 0, LANE], [50, 0, LANE], [56.5, 0, 10.6]]);
  m.route('starboard', 'Starboard walkway', 'primary', 'the mirror lane on the other side', [[-50, 0, -10.6], [-40, 0, -LANE], [-10, 0, -LANE], [20, 0, -LANE], [50, 0, -LANE], [56.5, 0, -10.6]]);
  m.route('centre', 'Centre lane', 'primary', 'direct and exposed: Apron to Fore Deck through every bay, split by the cranes and the Plaza', [[-48, 0, 0], [-40.8, 0, 0], [-27.7, 0, 0], [-9.5, 0, 0], [2.6, HT, 0], [14.7, 0, 0], [32.9, 0, 0], [49.1, 0, 0], [58.5, 0, 0]]);
  m.route('hold', 'Cargo hold', 'secondary', 'covered flank under the deck: S1 at the Apron to S6 at the Fore Deck', [[-51.4, 0, -5.4], [-40, HOLD, -5.4], [CR1, HOLD, 0], [3, HOLD, 6], [CR2, HOLD, 0], [48, HOLD, 5], [60, 0, 5]]);
  m.route('catwalk', 'Lashing catwalk', 'secondary', 'elevated flank over the centre lane: high ground, no cover', [[-45.4, 0, CW], [-40.8, TOP1, CW], [-27.7, TOP1, CW], [-9.5, TOP1, CW], [2.6, HT, CW], [14.7, TOP1, CW], [32.9, TOP1, CW], [49.1, TOP1, CW], [56.4, 0, CW]]);
  m.route('house', 'Superstructure', 'secondary', 'stair core from the mess hall to the bridge wings', [[-58, 0, 0], [SCX, 0, -6.5], [-66, L1, 0], [SCX, L1, 6.5], [-62, L2, -3], [-56.9, L2, -12]]);
  m.route('balcony', 'Balcony loop', 'secondary', 'Apron to the crew deck over the outside stairs', [[-44.6, 0, 11.0], [-52.8, L1, 8], [-56, L1, 0], [-62, L1, 0]]);
  m.route('aisles', 'Cross-aisles', 'secondary', 'lateral links between the three lanes', [[-35.8, 0, LANE], [-35.8, 0, -LANE], [CR1 - 2.1, 0, -LANE], [CR1 - 2.1, 0, LANE], [41, 0, LANE], [41, 0, -LANE], [CR2 + 2.1, 0, -LANE], [CR2 + 2.1, 0, LANE]]);
  m.route('pump', 'Pump room', 'tertiary', 'hidden room under the Plaza, four doors', [[-8, HOLD, 0], [3, HOLD, 0], [14, HOLD, 0]]);
  m.route('tunnel-a', 'Bay A tunnel', 'tertiary', 'covered run from the Apron past the port stack', [[-46, 0, slotZ(6)], [-40.8, 0.12, slotZ(6)], [-35.8, 0, slotZ(6)]]);
  m.route('tunnel-f', 'Bay F tunnel', 'tertiary', 'covered run to the Fore Deck past the starboard stack', [[41, 0, slotZ(1)], [49.1, 0.12, slotZ(1)], [57, 0, slotZ(1)]]);
  m.route('bosun', "Bosun's store", 'tertiary', 'through the store under the forecastle', [[60.5, 0, 3.7], [64, 0, 2.2], [60.5, 0, -3.7]]);
  m.route('perches', 'Perches', 'tertiary', 'one-high lookouts on the port-inner row', [[-35, 0, slotZ(5)], [-27.7, TOP1, slotZ(5)], [-35, 0, 8.2], [40, 0, 8.2], [32.9, TOP1, slotZ(5)]]);

  // ------------------------------------------------------------------ the storm, and what it tears loose
  const part = (f: (p: MapBuilder) => void): PartDef => {
    const p = new MapBuilder();
    f(p);
    return { boxes: p.boxes, containers: p.containers, props: p.props };
  };
  /** Goes 2 m aft with one wave and forward again with the next: the same two places every time. */
  const loose = (id: string, name: string, x: number, z: number, p: PartDef): MachineDef => ({
    kind: 'shuttle', id, name, what: 'cargo', part: p, speed: 1.7, controls: [],
    stops: [{ name: 'forward', at: { x: x + 1, y: DECK, z } }, { name: 'aft', at: { x: x - 1, y: DECK, z } }],
  });
  const pallet = (tall: number) => part((p) => {
    p.box(-0.85, 0, -0.6, 0.85, 0.15, 0.6, 'crate', 'wood');
    p.box(-0.78, 0.15, -0.54, 0.02, 0.15 + tall, 0.54, 'crate', 'wood', BoxFlag.PENETRABLE);
    p.box(0.06, 0.15, -0.5, 0.78, 1.0, 0.5, 'crate', 'wood', BoxFlag.PENETRABLE);
  });
  const machines: MachineDef[] = [
    {
      kind: 'storm', id: 'storm', name: 'Ballast pumps',
      controls: [{ at: { x: -64.14, y: 1.12, z: -3.21 }, reach: 1.5, secs: 3, as: 'wheel', on: 'stem', yaw: Math.PI / 2 }],
      first: 75, every: 180, warn: 12,
      from: 84, to: -20, speed: 24, low: DECK - 0.4, high: FC + 0.1, side: 14.2,
      push: { secs: 1, speed: 6 }, lean: { by: 0.087, secs: 40, pumped: 15 },
      hold: { min: { x: -54, y: HOLD, z: -10.5 }, max: { x: 62, y: DECK - 0.4, z: 10.5 }, deep: 0.6 },
      cargo: ['loose_box', 'loose_pallet', 'loose_crates', 'loose_barrels'],
    },
    loose('loose_box', 'Loose container', 2.6, 7.6, part((p) => p.container(0, 0, 0, 6.06, 'orange', 0.02, { brand: 1 }))),
    loose('loose_pallet', 'Loose pallet', 2, -13.05, pallet(1.25)),
    loose('loose_crates', 'Loose crates', 28, 13.05, pallet(1.1)),
    loose('loose_barrels', 'Loose barrels', -18.5, 13.05, part((p) => {
      p.box(-0.9, 0, -0.55, 0.9, 0.14, 0.55, 'steel_dark', 'metal');
      p.box(-0.9, 0.14, -0.4, 0.9, 1.05, 0.4, 'invisible', 'metal');
      for (const x of [-0.6, 0, 0.6]) p.prop('barrel', x, 0.14, 0, x * 3);
      for (const z of [-0.45, 0.45]) p.box(-0.9, 0.72, z - 0.02, 0.9, 0.78, z + 0.02, 'steel_dark', 'metal', 0, { noCollide: true });
    })),
  ];

  // furniture and machinery of the model library (tools/world/dress.ts): collision here, the client draws it
  if (!o.bare) addLibrarySolids(m, BLACKWATER_LIBRARY);

  return {
    id: 'blackwater',
    name: 'BLACKWATER',
    subtitle: 'MV Halcyon Star · Cape Varden Approach',
    lore: 'A 220-metre container feeder that went dark off Cape Varden. Containers stacked three high, a cargo hold that smells of diesel and rust, and a bridge with a view of everything — if you survive long enough to enjoy it.',
    ...(o.bare ? {} : { library: BLACKWATER_LIBRARY }),
    boxes: m.boxes,
    containers: m.containers,
    props: m.props,
    lights: m.lights,
    spawns: m.spawns,
    zones: m.zones,
    volumes: m.volumes,
    capture: m.capture,
    // from the bow: one goal on deck, one below it, with a hatch and two stairs between them
    siege: { attackFrom: 1, sites: [
      { id: 'A', name: 'Bay B', pos: { x: -28, y: 0, z: 0 }, radius: 3.6 },
      { id: 'B', name: 'Aft Hold', pos: { x: -46, y: HOLD, z: 0 }, radius: 3.6 },
    ] },
    // amidships, then once on either side of it, then below: over all of them nobody has the longer way
    hills: [
      { id: '1', name: 'Plaza', pos: { x: 2.6, y: HT, z: 0 }, radius: 5 },
      { id: '2', name: 'Bay B', pos: { x: -28, y: 0, z: 0 }, radius: 4.5 },
      { id: '3', name: 'Bay E', pos: { x: 33, y: 0, z: 0 }, radius: 4.5 },
      { id: '4', name: 'Pump Room', pos: { x: 3, y: HOLD, z: 0 }, radius: 4.5 },
    ],
    flags: [
      { team: 0, name: 'Apron', pos: { x: -52, y: 0, z: 0 } },
      { team: 1, name: 'Fore Deck', pos: { x: 62, y: 0, z: 0 } },
    ],
    hotspots: m.hotspots,
    navCell: 0.5,
    routes: m.routes,
    machines,
    stairs: m.stairList,
    bounds: { min: { x: -78, y: -10, z: -16 }, max: { x: 85, y: 20, z: 16 } },
    killY: -12,
    waterY: -7.2,
    dry: { x0: -76.6, x1: 62, z0: -14.2, z1: 14.2 },
    variants: {
      storm_night: {
        id: 'storm_night', name: 'Storm · Night',
        sky: { top: '#05070b', horizon: '#18222c', sun: '#8aa6c9' },
        fog: { color: '#121a22', density: 0.0115 },
        ambient: 0.62,
        moon: { dir: { x: 0.35, y: -0.8, z: 0.45 }, color: '#9bb4d6', intensity: 0.9 },
        rain: 1, lightning: true, wind: 1, waves: 1, air: 4, exposure: 1.5, dark: 0.75,
      },
      fog_dawn: {
        id: 'fog_dawn', name: 'Fog · Dawn',
        sky: { top: '#5b6c80', horizon: '#d4b49a', sun: '#ffd2a1' },
        fog: { color: '#a9a6a2', density: 0.016 },
        ambient: 0.75,
        moon: { dir: { x: -0.7, y: -0.35, z: 0.3 }, color: '#ffd0a0', intensity: 1.4 },
        rain: 0, lightning: false, wind: 0.4, waves: 0.4, air: 3, exposure: 1.0,
      },
      clear_dusk: {
        id: 'clear_dusk', name: 'Clear · Dusk',
        sky: { top: '#253857', horizon: '#ff9a5c', sun: '#ffb070' },
        fog: { color: '#6d6170', density: 0.0055 },
        ambient: 0.7,
        moon: { dir: { x: -0.8, y: -0.25, z: -0.2 }, color: '#ffb278', intensity: 2.2 },
        rain: 0, lightning: false, wind: 0.3, waves: 0.5, air: 9, exposure: 1.0,
      },
      clear_night: {
        id: 'clear_night', name: 'Clear · Night',
        sky: { top: '#04060a', horizon: '#0d131b', sun: '#a9bfdc' },
        fog: { color: '#0a0e14', density: 0.004 },
        ambient: 0.5,
        moon: { dir: { x: -0.5, y: -0.6, z: 0.6 }, color: '#a9bfdc', intensity: 0.6 },
        rain: 0, lightning: false, wind: 0.25, waves: 0.35, air: 4, exposure: 1.5, dark: 0.75,
      },
      overcast_day: {
        id: 'overcast_day', name: 'Overcast · Day',
        sky: { top: '#7f8c99', horizon: '#c5cbd0', sun: '#f3f1ea' },
        fog: { color: '#9aa3ab', density: 0.007 },
        ambient: 1.0,
        moon: { dir: { x: 0.3, y: -0.9, z: 0.2 }, color: '#f5f3ee', intensity: 1.7 },
        rain: 0.25, lightning: false, wind: 0.6, waves: 0.7, air: 7, exposure: 1.0,
      },
    },
  };
}
