import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { MAP_LIST, getMap, navStamp } from '../../packages/game-core/src/index.js';

const APP = join(__dirname, '../../apps/game-client'), stamps = JSON.parse(readFileSync(join(APP, 'src/content/mapCards.json'), 'utf8')) as Record<string, number>;

// the menu shows maps without building them: what it says about them must not fall behind
describe.each(MAP_LIST.filter((m) => m.available))('the menu about $id', (info) => {
  const map = getMap(info.id), file = (n: string) => join(APP, 'public/assets/maps', n);

  it('its picture shows the map as it is now (node tools/look/cards.mjs)', async () => {
    expect(stamps[info.id]).toBe(navStamp(map));
    expect(await sharp(file(`${info.id}.webp`)).metadata()).toMatchObject({ width: 1560, height: 450 });
    expect(existsSync(file(`${info.id}.plan.webp`)), 'plan for the map screen').toBe(!!map.terrain);
    // the photo for the menu's cards and the screen in the hall: node tools/look/photos.mjs
    expect(await sharp(file(`${info.id}.view.webp`)).metadata()).toMatchObject({ width: 960, height: 540 });
  });

  it('it knows every weather by its name', () => {
    expect(info.weathers).toEqual(Object.fromEntries(Object.values(map.variants).map((v) => [v.id, v.name])));
  });
});
