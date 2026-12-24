/**
 * All ways of the menu camera that are broken off for another one, as lists of points:
 *   npx tsx tools/look/flights.ts ways.json && python blender/hall/journeys.py ways.json
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { Flight, STATIONS, type Places } from '../../apps/game-client/src/game/hall/journey';

const P = JSON.parse(readFileSync(new URL('../../blender/hall/views.json', import.meta.url), 'utf8')) as Places;
const out: [string, number[][]][] = [];
for (const tall of [false, true])
  for (const a of STATIONS)
    for (const b of STATIONS)
      for (const c of STATIONS)
        for (const t of [0.15, 0.3, 0.4, 0.5, 0.6, 0.7, 0.85]) {
          if (a === b || c === b) continue;
          const f = Flight.between(P, a, b, tall).divert(P, t, c, tall);
          out.push([`${a} > ${b} at ${t} > ${c}${tall ? ' (tall)' : ''}`, Array.from({ length: 41 }, (_, k) => f.at(k / 40).at.map((v) => Math.round(v * 1000) / 1000))]);
        }
writeFileSync(process.argv[2] ?? 'ways.json', JSON.stringify(out));
console.log(out.length, 'ways');
