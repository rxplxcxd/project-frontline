import { buildBlackwater } from './blackwater.js';
import { buildDeadFreight } from './deadFreight.js';
import { buildMeridianIsland } from './meridianIsland.js';
import { buildCollision, type MapDef } from './types.js';
import type { MapVariantId } from '../operations.js';
import { BoxFlag, type CollisionWorld } from '../world.js';
import { addPropSolids } from '../destruction/structure.js';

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
  { id: 'blackwater', name: 'BLACKWATER', subtitle: 'Container freighter', blurb: 'A diverted container freighter riding out a storm off Cape Varden. Three lanes: open deck, container canyon and the flooded hold below.', available: true, build: buildBlackwater, weathers: { storm_night: 'Storm · Night', fog_dawn: 'Fog · Dawn', clear_dusk: 'Clear · Dusk', overcast_day: 'Overcast · Day' } },
  { id: 'dead_freight', name: 'DEAD FREIGHT', subtitle: 'Freight yard', blurb: 'A freight yard in morning fog. Climb through boxcars, hold the signal box, crawl the inspection pit under the engine shed.', available: true, build: buildDeadFreight, weathers: { fog_dawn: 'Fog · Dawn', overcast_day: 'Overcast · Day', clear_dusk: 'Clear · Dusk' } },
  { id: 'meridian_island', name: 'MERIDIAN ISLAND', subtitle: 'Island · 7.8 km² of land', blurb: 'Vulcan Ridge, Ridgelake Dam, Harborview City on the river, the airport and Southbay Port. Battle Royale and Extraction.', available: true, large: true, build: buildMeridianIsland, weathers: { overcast_day: 'Bright · Day', clear_dusk: 'Clear · Dusk' } },
  { id: 'deepwater', name: 'DEEPWATER', subtitle: 'Offshore platform (planned)', available: false },
  { id: 'high_stakes', name: 'HIGH STAKES', subtitle: 'Casino · night (planned)', available: false },
  { id: 'sunfall', name: 'SUNFALL', subtitle: 'Resort island (planned)', available: false },
  { id: 'cold_storage', name: 'COLD STORAGE', subtitle: 'Research complex (planned)', available: false },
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

/** Minimum open view in front of a fresh spawn. */
export const SPAWN_MIN_CLEAR = 5;

/**
 * Turns spawns that would stare at a wall toward the nearest open direction. Map authors set the
 * yaw toward the action; this keeps that intent and only rotates as far as needed (in 11.25°
 * steps), so nobody respawns with a bulkhead filling the screen.
 */
export function orientSpawns(map: MapDef, world: CollisionWorld = buildCollision(map)): number {
  let changed = 0;
  for (const s of map.spawns) {
    if (spawnClearance(world, s.pos, s.yaw) >= SPAWN_MIN_CLEAR) continue;
    let best = s.yaw, bestClear = 0;
    for (let k = 1; k <= 16; k++) {
      for (const sign of [1, -1]) {
        const yaw = s.yaw + sign * k * (Math.PI / 16);
        const c = spawnClearance(world, s.pos, yaw);
        if (c > bestClear) { bestClear = c; best = yaw; }
        if (c >= 12) { k = 99; best = yaw; bestClear = c; break; }
      }
    }
    s.yaw = Math.atan2(Math.sin(best), Math.cos(best));
    changed++;
  }
  return changed;
}
