import { Constants, Texture, Vector3, type RawTexture3D, type Scene } from '../babylon';
import type { MapDef } from '@frontline/game-core';
import { FileLost, getFile, getUnpacked } from '../../core/files';
import { pictures } from '../pictures/pictures';
import { LIGHT_MAPS, layoutStamp } from './layout';
import { PlaceLight } from './placeLight';
import { lightFor, type SkyInfo } from './look';
import { ProbeVolume, refreshWorldLight, worldLight } from './worldLight';

/**
 * `small`: in a quarter of the memory; grey ones as a single channel, the others squeezed.
 * `exact`: no texel may move, the walls' places in it are fixed.
 */
const loadTexture = async (scene: Scene, url: string, how: { exact?: boolean; small?: 'grey' | 'squeezed' } = {}): Promise<Texture> => {
  const { texture: t, ready } = pictures.load(scene, url, how.small === 'squeezed' ? 'colour' : null, { exact: how.exact, format: how.small === 'grey' ? Constants.TEXTUREFORMAT_R : undefined });
  t.gammaSpace = false;
  t.wrapU = t.wrapV = Texture.CLAMP_ADDRESSMODE;
  return ready.catch((e) => {
    t.dispose();
    throw e;
  });
};

async function pixels(url: string, width?: number): Promise<ImageData> {
  const bmp = await createImageBitmap(await getFile(url), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
  const cv = document.createElement('canvas');
  cv.width = width ?? bmp.width;
  cv.height = Math.round((bmp.height * cv.width) / bmp.width);
  const ctx = cv.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(bmp, 0, 0, cv.width, cv.height);
  bmp.close();
  const px = ctx.getImageData(0, 0, cv.width, cv.height);
  // phones give the memory of a canvas back late, and only allow so much in all
  cv.width = cv.height = 0;
  return px;
}

/** Loads and swaps the baked light of a map's weather. */
interface Lit {
  map: Texture;
  range: number;
  vol: RawTexture3D | null;
  volRange: number;
  probes: ProbeVolume;
}

export class LightAssets {
  probes: ProbeVolume | null = null;
  private current = '';
  /** The same light without the lamps, for a map whose lamps can fail (LightInfo.out). */
  private spare: Lit | null = null;
  private on = true;
  /** Light of this sky on open ground, without the sun. */
  private open: readonly number[] = [1, 1, 1];
  /** The most `share` gives. At night a lamp is many times what the sky gives; under a flare the flare is the sky. */
  cap = 1.25;
  private noise: Promise<void> | null = null;

  /** `sparing`: colours squeezed into blocks (phones). */
  constructor(private scene: Scene, private base: string, private sparing: boolean) {}

  /** The shared noise picture (wear, dirt, puddles). */
  ensureNoise(): Promise<void> {
    return (this.noise ??= loadTexture(this.scene, `${this.base}assets/textures/surface_noise.webp`)
      .then((t) => {
        t.wrapU = t.wrapV = Texture.WRAP_ADDRESSMODE;
        t.anisotropicFilteringLevel = 2;
        worldLight.noise = t;
      })
      .catch((e) => console.warn('[light] surface noise unavailable, plain surfaces', e)));
  }

  /**
   * Resolves once the light of this sky is on; without a bake for it the sky lights everything evenly.
   * Fails, and leaves everything as it was, when the line breaks.
   */
  async use(sky: SkyInfo, map: MapDef): Promise<void> {
    if (sky.id === this.current) return;
    this.current = sky.id;
    const info = lightFor(sky.id), T = map.terrain, w = worldLight;
    const dir = `${this.base}assets/light/${sky.id}`;
    const tex: (Texture | null)[] = [null, null, null, null];
    const jobs: Promise<void>[] = [];
    let probes: ProbeVolume | null = null, place: PlaceLight | null = null, spare: Lit | null = null;
    if (info) {
      try {
        const load = (i: number, name: string, exact: boolean, grey = false) => loadTexture(this.scene, `${dir}_${name}.webp`, { exact, small: grey ? 'grey' : this.sparing ? 'squeezed' : undefined }).then((t) => void (tex[i] = t));
        // the sun's reach: for weak GPUs without shadow maps, and on terrain maps for the distance
        jobs.push(load(0, 'l', true));
        if (T || !w.shadows) jobs.push(load(1, 's', true, true));
        if (T) {
          jobs.push(load(2, 'g', false), load(3, 'gs', false, true));
          const [r, g, gs] = await Promise.all([pixels(`${dir}_r.webp`), pixels(`${dir}_g.webp`, 1024), pixels(`${dir}_gs.webp`, 1024), ...jobs]);
          place = new PlaceLight(map, r, g, gs, { probe: info.probeRange, ground: info.groundRange ?? 1 }, sky.ambient);
        } else {
          const out = info.out ? Promise.all([load(2, 'lo', true), pixels(`${dir}_po.webp`)]) : null;
          if (out) jobs.push(out.then(() => {}));
          const [p] = await Promise.all([pixels(`${dir}_p.webp`), ...jobs]);
          probes = new ProbeVolume(info.grid!, p.data, 4, p.width, info.probeRange);
          if (out) {
            const q = (await out)[1], dark = new ProbeVolume(info.grid!, q.data, 4, q.width, info.out!.probeRange);
            spare = { map: tex[2]!, range: info.out!.range, vol: null, volRange: info.out!.probeRange, probes: dark };
            tex[2] = null;
          }
        }
      } catch (e) {
        // the others may still be on their way
        await Promise.allSettled(jobs);
        for (const t of tex) t?.dispose();
        tex.fill(null);
        if (e instanceof FileLost && !e.final) {
          if (this.current === sky.id) this.current = '';
          throw e;
        }
        console.warn('[light] baked light unavailable, sky light only', sky.id, e);
      }
    }
    // a newer request overtook this one
    if (this.current !== sky.id) {
      spare?.map.dispose();
      for (const t of tex) t?.dispose();
      return;
    }
    const old = [w.map, w.mapSun, w.ground, w.groundSun, w.vol, this.spare?.map, this.spare?.vol];
    this.probes = probes;
    this.open = sky.ambient;
    w.map = tex[0]!;
    w.fit = pictures.fitOf(w.map);
    w.mapSun = tex[1]!;
    w.ground = tex[2]!;
    w.groundSun = tex[3]!;
    w.mapRange = info?.range ?? 1;
    w.groundRange = info?.groundRange ?? 1;
    w.place = place;
    if (T) w.groundRect = [T.x0, T.z0, T.sizeX, T.sizeZ];
    w.vol = probes?.texture(this.scene) ?? null;
    w.volRange = info?.probeRange ?? 1;
    w.grid = info?.grid ?? null;
    if (spare) spare.vol = spare.probes.texture(this.scene);
    this.spare = spare;
    this.on = true;
    refreshWorldLight(this.scene);
    for (const t of old) t?.dispose();
  }

  /** The lamps of the whole map, on or off: the other one of the two pictures. */
  power(on: boolean): void {
    if (on === this.on || !this.spare || !this.probes) return;
    const w = worldLight, s = this.spare;
    this.on = on;
    this.spare = { map: w.map!, range: w.mapRange, vol: w.vol, volRange: w.volRange, probes: this.probes };
    w.map = s.map;
    w.fit = pictures.fitOf(s.map);
    w.mapRange = s.range;
    w.vol = s.vol;
    w.volRange = s.volRange;
    this.probes = s.probes;
  }

  /** Lets go of the light in use; the next `use` brings the new one. Nothing may be drawn in between. */
  free(): void {
    const w = worldLight;
    for (const t of [w.map, w.mapSun, w.ground, w.groundSun, w.vol, this.spare?.map, this.spare?.vol]) t?.dispose();
    this.spare = null;
    w.map = w.mapSun = w.ground = w.groundSun = w.vol = w.place = null;
    this.probes = null;
    this.current = '';
  }

  /** Mean light at a place, or null while nothing is baked. */
  mean(x: number, y: number, z: number): [number, number, number] | null {
    AT.set(x, y, z);
    return worldLight.place?.mean(x, y, z) ?? this.probes?.mean(AT) ?? null;
  }

  /**
   * How much light a place gets, colour by colour, compared with open air under the same sky
   * (about 1 out there, 0.1 in a dim room). Smoke and dust are dimmed by it.
   */
  share(x: number, y: number, z: number): [number, number, number] {
    const v = this.mean(x, y, z);
    if (!v) return [1, 1, 1];
    // probes look to all six sides: the mean of open air is half of what falls on open ground
    const k = worldLight.place && worldLight.place.roomAt(x, y, z) < 0 ? 1 : 2;
    const r = [0, 1, 2].map((i) => Math.max(0.025, (v[i]! * k) / Math.max(0.02, this.open[i]!))), over = Math.max(1, Math.max(...r) / this.cap);
    // (its colour stays when it is too much; a cloud scatters it about and is paler than what the lamp shines on)
    const grey = (r[0]! + r[1]! + r[2]!) / 3;
    return (this.cap > 2 ? r.map((x) => (x * 0.45 + grey * 0.55) / over) : r.map((x) => Math.min(this.cap, x))) as [number, number, number];
  }
}
const AT = new Vector3();

/** What every box face of a terrain map is (world/layout.ts, faceBits), worked out beforehand. */
export async function loadFaceBits(base: string, map: MapDef): Promise<Uint8Array | undefined> {
  if (!map.terrain || !LIGHT_MAPS[map.id]) return undefined;
  try {
    const b = await getUnpacked(`${base}assets/light/${map.id}.faces.gz`);
    if (new DataView(b.buffer).getUint32(0, true) !== layoutStamp(map)) throw new Error('made for another version of the map');
    return b.subarray(4);
  } catch (e) {
    console.warn('[light] face table unavailable, working it out', e);
    return undefined;
  }
}
