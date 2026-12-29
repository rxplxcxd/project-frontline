/** Steps and the bed of sound: every ground has its own, water adds to them, and what one hears follows where one stands. */
import { statSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { getMap, type SurfaceMaterial } from '@frontline/game-core';
import BANK from '../../apps/game-client/src/content/groundSounds.json';
import BEDS from '../../apps/game-client/src/content/bedSounds.json';
import { GROUND_CLIPS, tread } from '../../apps/game-client/src/audio/groundSounds';
import { FAR_CLIPS, layersOf, type Place, type Weather } from '../../apps/game-client/src/audio/beds';

const GROUNDS: SurfaceMaterial[] = ['metal', 'grate', 'concrete', 'asphalt', 'wood', 'water', 'carpet', 'tile', 'sand', 'grass', 'gravel', 'snow', 'mud', 'glass', 'rubber'];
const all = (k: string) => k in GROUND_CLIPS, none = () => false;
const OPEN: Place = { covered: false, indoor: false, height: 2, shore: 1000 }, ROOM: Place = { covered: true, indoor: true, height: 2, shore: 1000 };

describe('steps', () => {
  it('every ground of the game has steps enough not to repeat themselves, and a landing', () => {
    for (const g of GROUNDS) {
      expect(GROUND_CLIPS[`step_${g}`]?.length, g).toBeGreaterThanOrEqual(6);
      expect(GROUND_CLIPS[`land_${g}`]?.length, g).toBeGreaterThanOrEqual(2);
      expect(tread(g, 'step', 0, all).key).toBe(`step_${g}`);
    }
  });
  it('a step is shorter than the time to the next one at a sprint', () => {
    for (const g of GROUNDS) for (const [, d] of GROUND_CLIPS[`step_${g}`]!) expect(d, g).toBeLessThan(0.46);
  });
  it('water on the ground is heard on a hard one, less on earth, not at all on cloth or in the water', () => {
    const on = (g: SurfaceMaterial, w = 1) => tread(g, 'step', w, all).splash;
    expect(on('metal')).toBe(1);
    expect(on('grass')).toBeGreaterThan(0.3);
    expect(on('grass')).toBeLessThan(on('concrete'));
    for (const g of ['carpet', 'water'] as const) expect(tread(g, 'step', 1, all).wet).toBeNull();
    expect(tread('concrete', 'step', 0, all).wet).toBeNull();
    expect(tread('concrete', 'land', 0.6, all).wet).toBe('land_wet');
  });
  it('without the file every ground still has a step', () => {
    for (const g of GROUNDS) {
      expect(tread(g, 'step', 1, none).key).toMatch(/^step_(metal|grate|wood|water|concrete|gravel)$/);
      expect(tread(g, 'land', 1, none).key).toBe('land');
    }
  });
  it('no clip overlaps another', () => {
    const l = Object.values(GROUND_CLIPS).flat().sort((a, b) => a[0] - b[0]);
    for (let i = 1; i < l.length; i++) expect(l[i]![0]).toBeGreaterThan(l[i - 1]![0] + l[i - 1]![1]);
    expect(l.at(-1)![0] + l.at(-1)![1]).toBeLessThanOrEqual(BANK.length);
  });
});

describe('bodies and thrown things', () => {
  it('a blow, a hit, a can of smoke: recordings for each', () => {
    for (const k of ['melee_swing', 'melee_hit', 'imp_flesh', 'armor_break', 'nade_bounce', 'pouch', 'smoke_hiss', 'flashbang']) expect(GROUND_CLIPS[k]?.length, k).toBeGreaterThanOrEqual(1);
    expect(GROUND_CLIPS.smoke_hiss![0]![1]).toBeGreaterThan(2);
    expect(GROUND_CLIPS.nade_bounce![0]![1]).toBeLessThan(0.8);
  });
});

describe('the bed of sound', () => {
  it('every loop has its file, and the sounds from far off are there', () => {
    for (const k of Object.keys(BEDS.loops)) expect(statSync(`apps/game-client/public/audio/beds/${k}.mp3`).size, k).toBeGreaterThan(100_000);
    for (const k of ['gull', 'creak', 'clank', 'thunder']) expect(FAR_CLIPS[k]?.length, k).toBeGreaterThanOrEqual(3);
  });
  const W: Weather = { rain: 0, wind: 0.4, waves: 0.4, night: false, dawn: false };
  const at = (env: Surroundings, w: Partial<Weather>, p: Partial<Place>) => Object.fromEntries(layersOf(env, { ...W, ...w }).map((l) => [l.bed, l.vol({ ...OPEN, ...p })]));
  it('every layer any map asks for in any weather is there', () => {
    const asked = new Set(layersOf('hall', W).map((l) => l.bed));
    for (const id of ['blackwater', 'dead_freight', 'deepwater', 'high_stakes', 'sunfall', 'cold_storage', 'last_train', 'final_cut', 'paper_wings', 'skyhook', 'meridian_island']) {
      const m = getMap(id);
      for (const v of Object.values(m.variants)) for (const l of layersOf(m.around ?? m.env ?? 'sea', { rain: v.rain, wind: v.wind, waves: v.waves, night: /night|dusk/.test(v.id), dawn: v.id === 'fog_dawn' })) asked.add(l.bed);
    }
    for (const b of asked) expect((BEDS.loops as Record<string, unknown>)[b], b).toBeTruthy();
  });
  it('under a roof one hears the rain on it instead of around one', () => {
    const out = at('sea', { rain: 1 }, {}), room = at('sea', { rain: 1 }, ROOM);
    expect(out.roof).toBe(0);
    expect(room.roof).toBeGreaterThan(0.2);
    expect(room.rain).toBeLessThan(out.rain!);
  });
  it('the surf fades inland and the birds begin there; at night it is crickets', () => {
    const beach = at('island', {}, { shore: 0 }), inland = at('island', {}, { shore: 200 });
    expect(beach.surf).toBeGreaterThan(inland.surf! * 4);
    expect(beach.birds).toBe(0);
    expect(inland.birds).toBeGreaterThan(0.2);
    expect(at('island', { night: true }, { shore: 200 }).crickets).toBeGreaterThan(0.1);
  });
  it('at the lagoon it is cicadas by day and the forest by night, and neither in heavy rain', () => {
    const day = at('shore', {}, { shore: 40, height: 2 }), night = at('shore', { night: true }, { shore: 40, height: 2 }), rain = at('shore', { night: true, rain: 1 }, {});
    expect(day.cicadas).toBeGreaterThan(at('shore', {}, { shore: 0 }).cicadas! * 2);
    expect(day.jungle).toBeUndefined();
    expect(night.jungle).toBeGreaterThan(0.1);
    expect(night.cicadas ?? rain.cicadas ?? rain.jungle).toBeUndefined();
  });
  it('higher up the wind grows and the sea falls away', () => {
    const low = at('sea', {}, { height: 0 }), high = at('sea', {}, { height: 25 });
    expect(high.wind).toBeGreaterThan(low.wind!);
    expect(high.sea).toBeLessThan(low.sea!);
  });
});
