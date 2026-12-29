import { buildBlackwater } from './blackwater.js';
import { buildDeadFreight } from './deadFreight.js';
import { buildDeepwater } from './deepwater.js';
import { buildSunfall } from './sunfall.js';
import { buildColdStorage } from './coldStorage.js';
import { buildLastTrain } from './lastTrain.js';
import { buildFinalCut } from './finalCut.js';
import { buildPaperWings } from './paperWings.js';
import { buildSkyhook } from './skyhook.js';
import { buildHighStakes } from './highStakes.js';
import { buildMeridianIsland } from './meridianIsland.js';
import { buildCollision, type MapDef } from './types.js';
import type { MapVariantId } from '../operations.js';
import { BoxFlag, type CollisionWorld } from '../world.js';
import { addPropSolids } from '../destruction/structure.js';
import { createMoveState, emptyInput, stepMovement } from '../movement.js';

export interface MapInfo {
  id: string;
  name: string;
  subtitle: string;
  /** One-line pitch for the map card. */
  blurb?: string;
  available: boolean;
  /** Large outdoor map: only offered by large-map modes (Battle Royale, Extraction). */
  large?: boolean;
  /** The names of its weathers, for the menu: building a large map only to read them takes a phone seconds. */
  weathers?: Partial<Record<MapVariantId, string>>;
  build?: () => MapDef;
}

export const MAP_LIST: MapInfo[] = [
  { id: 'blackwater', name: 'BLACKWATER', subtitle: 'Container freighter', blurb: 'A diverted container freighter riding out a storm off Cape Varden. Three lanes: open deck, container canyon and the flooded hold below.', available: true, build: buildBlackwater, weathers: { storm_night: 'Storm · Night', clear_night: 'Clear · Night', fog_dawn: 'Fog · Dawn', clear_dusk: 'Clear · Dusk', overcast_day: 'Overcast · Day' } },
  { id: 'dead_freight', name: 'DEAD FREIGHT', subtitle: 'Freight yard', blurb: 'A freight yard in morning fog. Climb through boxcars, hold the signal box, crawl the inspection pit under the engine shed.', available: true, build: buildDeadFreight, weathers: { fog_dawn: 'Fog · Dawn', overcast_day: 'Overcast · Day', clear_dusk: 'Clear · Dusk', clear_night: 'Clear · Night' } },
  { id: 'meridian_island', name: 'MERIDIAN ISLAND', subtitle: 'Island · 7.8 km² of land', blurb: 'Vulcan Ridge, Ridgelake Dam, Harborview City on the river, the airport and Southbay Port. Battle Royale and Extraction.', available: true, large: true, build: buildMeridianIsland, weathers: { overcast_day: 'Bright · Day', clear_dusk: 'Clear · Dusk' } },
  { id: 'deepwater', name: 'DEEPWATER', subtitle: 'Offshore platform', blurb: 'Two drilling platforms in a black sea, joined by one bridge. Four levels from the splash deck to the helideck, and light that belongs to nobody.', available: true, weathers: { clear_night: 'Flare · Night', fog_dawn: 'Calm · Dawn', overcast_day: 'Gale · Day' }, build: () => buildDeepwater() },
  { id: 'high_stakes', name: 'HIGH STAKES', subtitle: 'Casino on the Strip', blurb: 'The Meridian Crown on a gala night: a gaming hall under a glass dome, a gallery that sees everything, a vault below. Now and then the house closes its doors.', available: true, weathers: { clear_night: 'Gala · Night', clear_dusk: 'Golden Hour · Dusk', storm_night: 'Neon Rain · Night' }, build: () => buildHighStakes() },
  { id: 'sunfall', name: 'SUNFALL', subtitle: 'Resort lagoon', blurb: 'A resort on stilts round a turquoise lagoon. At low water a second storey opens under the jetties and a sandbank leads north; at high water both are gone.', available: true, build: buildSunfall, weathers: { overcast_day: 'Noon · Day', clear_dusk: 'Sunset · Dusk', storm_night: 'Monsoon · Night' } },
  { id: 'cold_storage', name: 'COLD STORAGE', subtitle: 'Polar station', blurb: 'A research station above the polar circle. The heating can hold only two of three parts: whoever stands at the board decides which corridor ices over, which windows go blind and whether the tunnel under the ice can be walked.', available: true, build: buildColdStorage, weathers: { overcast_day: 'Polar Day', clear_night: 'Aurora Night', storm_night: 'White-out' } },
  { id: 'last_train', name: 'LAST TRAIN', subtitle: 'Metro station', blurb: 'The deepest station of the metro, two platforms over each other, shut since midnight. One train still runs: it stops, opens its doors and takes the fight along to the other level.', available: true, build: buildLastTrain, weathers: { clear_night: 'Last Service', closed_night: 'After Closing' } },
  { id: 'final_cut', name: 'FINAL CUT', subtitle: 'Film studio', blurb: 'The last film studio of the coast. In its big hall four sets stand on one round floor: a bell, then everything on it goes round by a quarter, walls, cover and people.', available: true, build: buildFinalCut, weathers: { clear_dusk: 'Dust over Varden · Golden Hour', clear_night: 'Dust over Varden · Night Shoot' } },
  { id: 'paper_wings', name: 'PAPER WINGS', subtitle: 'Aircraft graveyard', blurb: 'Forty airliners in the desert that nobody fetched. An engine on its stand blows a lane through the field for whoever starts it, and every few minutes a wall of dust takes everybody\'s sight.', available: true, build: buildPaperWings, weathers: { overcast_day: 'Field 9 · High Noon', clear_dusk: 'Field 9 · Golden Evening', clear_night: 'Field 9 · Full Moon' } },
  { id: 'skyhook', name: 'SKYHOOK', subtitle: 'High-rise site', blurb: 'Two unfinished towers two hundred metres above the street. Lifts climb their masts, gondolas swing from their ropes, and when the sheets begin to flap you have six seconds to duck.', available: true, weathers: { fog_dawn: 'Meridian One · Morning Mist', clear_dusk: 'Meridian One · Blue Hour', storm_night: 'Meridian One · Thunderstorm' }, build: buildSkyhook },
];

/**
 * The id itself if that map is playable, otherwise the default map. Large maps count only when
 * `large` is set (the offline client roams them; arena modes and the server do not).
 */
export function availableMapId(id: string | null | undefined, large = false): string {
  return MAP_LIST.find((x) => x.id === id && x.available && (large || !x.large))?.id ?? MAP_LIST[0]!.id;
}

/** Large outdoor map (Battle Royale / Extraction scale)? */
export function isLargeMap(id: string): boolean {
  return !!MAP_LIST.find((x) => x.id === id)?.large;
}

const cache = new Map<string, MapDef>();
export function getMap(id: string): MapDef {
  let m = cache.get(id);
  if (!m) {
    const info = MAP_LIST.find((x) => x.id === id && x.available) ?? MAP_LIST[0]!;
    m = info.build!();
    addPropSolids(m);
    orientSpawns(m);
    cache.set(info.id, m);
  }
  return m;
}

/** Eye-level distance to the first solid surface along a yaw (capped at 60 m). */
export function spawnClearance(world: CollisionWorld, pos: { x: number; y: number; z: number }, yaw: number): number {
  const o = { x: pos.x, y: pos.y + 1.6, z: pos.z };
  return world.raycast(o, { x: Math.sin(yaw), y: 0, z: Math.cos(yaw) }, 60, BoxFlag.INVISIBLE)?.t ?? 60;
}

/** How far somebody gets who walks straight ahead from there for a second: 5 m in the open, less with a table in the way. */
export function spawnWalk(world: CollisionWorld, pos: { x: number; y: number; z: number }, yaw: number): number {
  const s = createMoveState({ ...pos }), ahead = { ...emptyInput(), fwd: 1, yaw };
  for (let i = 0; i < 60; i++) stepMovement(s, ahead, 1 / 60, world);
  return Math.hypot(s.pos.x - pos.x, s.pos.z - pos.z);
}

/** Minimum open view in front of a fresh spawn, and how far one can walk into it at least. */
export const SPAWN_MIN_CLEAR = 5, SPAWN_MIN_WALK = 3;

/**
 * Turns spawns that would stare at a wall, or that have something low right in front of them, toward the nearest open direction.
 * Map authors set the yaw toward the action; this keeps that intent and only rotates as far as needed (in 11.25° steps), so
 * nobody respawns with a bulkhead filling the screen or runs into a bench with the first step.
 */
export function orientSpawns(map: MapDef, world: CollisionWorld = buildCollision(map)): number {
  let changed = 0;
  for (const s of map.spawns) {
    if (spawnClearance(world, s.pos, s.yaw) >= SPAWN_MIN_CLEAR && spawnWalk(world, s.pos, s.yaw) >= SPAWN_MIN_WALK) continue;
    let best = s.yaw, bestClear = 0;
    for (let k = 1; k <= 16; k++) {
      for (const sign of [1, -1]) {
        const yaw = s.yaw + sign * k * (Math.PI / 16);
        // a way out counts for more than any view
        const view = spawnClearance(world, s.pos, yaw), c = view >= SPAWN_MIN_CLEAR && spawnWalk(world, s.pos, yaw) >= SPAWN_MIN_WALK ? 100 + view : view;
        if (c > bestClear) { bestClear = c; best = yaw; }
        if (c >= 112) { k = 99; best = yaw; bestClear = c; break; }
      }
    }
    s.yaw = Math.atan2(Math.sin(best), Math.cos(best));
    changed++;
  }
  return changed;
}
