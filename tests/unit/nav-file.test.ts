import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { MAP_LIST, NavGrid, buildCollision, getMap, navStamp, packNav, unpackNav } from '../../packages/game-core/src/index.js';

describe('navigation files', () => {
  it('a grid comes back from its file with the same links and every place within a millimetre', () => {
    const map = getMap('dead_freight'), a = new NavGrid(buildCollision(map), map).data, b = unpackNav(packNav(a, navStamp(map)), map)!, n = a.adjStart.length - 1;
    expect(b).not.toBeNull();
    for (const k of ['adjStart', 'links', 'colStart'] as const) expect([...b[k]], k).toEqual([...a[k]]);
    expect([...b.coarse].map((v) => v >= 0)).toEqual([...a.coarse].map((v) => v >= 0));
    expect([...b.nodeIz.subarray(0, b.gridCount)]).toEqual([...a.nodeIz.subarray(0, a.gridCount)]);
    let worst = 0, sunk = 0;
    for (let i = 0; i < n; i++) {
      worst = Math.max(worst, Math.abs(a.px[i]! - b.px[i]!), Math.abs(a.py[i]! - b.py[i]!), Math.abs(a.pz[i]! - b.pz[i]!));
      // a place a hair below the floor would be inside it
      sunk = Math.max(sunk, a.py[i]! - b.py[i]!);
    }
    expect(worst).toBeLessThan(0.0011);
    expect(sunk).toBeLessThan(0.00001);
  });

  it('a file for another state of the map is turned down', () => {
    const map = getMap('dead_freight'), file = packNav(new NavGrid(buildCollision(map), map).data, navStamp(map)), box = map.boxes[40]!;
    const other = { ...map, boxes: map.boxes.map((b) => (b === box ? { ...b, max: { ...b.max, y: b.max.y + 0.02 } } : b)) };
    expect(navStamp(other)).not.toBe(navStamp(map));
    expect(unpackNav(file, other)).toBeNull();
    expect(unpackNav(new Uint8Array(64), map)).toBeNull();
  });

  it.each(MAP_LIST.filter((m) => m.large && m.available).map((m) => m.id))('%s: the file that ships was made for the map as it is now (npx tsx tools/nav/build.ts)', (id) => {
    const file = gunzipSync(readFileSync(join(__dirname, `../../apps/game-client/public/assets/nav/${id}.nav.gz`))), map = getMap(id), d = unpackNav(new Uint8Array(file), map);
    expect(d).not.toBeNull();
    const g = new NavGrid(buildCollision(map), map, undefined, d!), s = map.spawns.filter((p) => p.team === 0), t = map.spawns.filter((p) => p.team === 1);
    let found = 0;
    for (let i = 0; i < 4; i++) if (g.findPath(g.nearest(s[i]!.pos), g.nearest(t[i]!.pos))) found++;
    expect(found).toBe(4);
  }, 60000);
});
