import { buildBlackwater } from './blackwater.js';
import type { MapDef } from './types.js';

export interface MapInfo {
  id: string;
  name: string;
  subtitle: string;
  available: boolean;
  build?: () => MapDef;
}

export const MAP_LIST: MapInfo[] = [
  { id: 'blackwater', name: 'BLACKWATER', subtitle: 'Container freighter · storm', available: true, build: buildBlackwater },
  { id: 'dead_freight', name: 'DEAD FREIGHT', subtitle: 'Rail yard · dawn (in production)', available: false },
  { id: 'deepwater', name: 'DEEPWATER', subtitle: 'Offshore platform (planned)', available: false },
  { id: 'high_stakes', name: 'HIGH STAKES', subtitle: 'Casino · night (planned)', available: false },
  { id: 'sunfall', name: 'SUNFALL', subtitle: 'Resort island (planned)', available: false },
  { id: 'cold_storage', name: 'COLD STORAGE', subtitle: 'Research complex (planned)', available: false },
];

const cache = new Map<string, MapDef>();
export function getMap(id: string): MapDef {
  let m = cache.get(id);
  if (!m) {
    const info = MAP_LIST.find((x) => x.id === id && x.available) ?? MAP_LIST[0]!;
    m = info.build!();
    cache.set(info.id, m);
  }
  return m;
}
