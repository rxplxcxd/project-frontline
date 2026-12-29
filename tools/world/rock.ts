/** The boxes of Sunfall's rock, for blender/generators/lagoon.py, which makes one sculpted thing of them: `npx tsx tools/world/rock.ts > file`. */
import { getMap } from '@frontline/game-core';

const r = (v: number) => Math.round(v * 1000) / 1000;
console.log(JSON.stringify(getMap('sunfall').boxes.filter((b) => b.vis === 'rock').map((b) => [b.min.x, b.min.y, b.min.z, b.max.x, b.max.y, b.max.z].map(r))));
