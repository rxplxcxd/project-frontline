import { Constants, Texture, Vector3, type Scene } from '../babylon';
import type { MapDef } from '@frontline/game-core';
import { LIGHT_MAPS, layoutStamp } from './layout';
import { PlaceLight } from './placeLight';
import { lightFor, type SkyInfo } from './look';
import { ProbeVolume, refreshWorldLight, worldLight } from './worldLight';

/** `one`: a grey picture, kept as a single channel (a quarter of the memory). */
const loadTexture = (scene: Scene, url: string, mips: boolean, one = false): Promise<Texture> =>
  new Promise((res, rej) => {
    const t: Texture = new Texture(url, scene, !mips, true, mips ? Texture.TRILINEAR_SAMPLINGMODE : Texture.BILINEAR_SAMPLINGMODE, () => res(t), (m) => {
      t.dispose();
      rej(new Error(`${url}: ${m ?? 'load failed'}`));
    }, null, false, one ? Constants.TEXTUREFORMAT_R : undefined);
    t.gammaSpace = false;
    t.wrapU = t.wrapV = Texture.CLAMP_ADDRESSMODE;
  });

async function pixels(url: string, width?: number): Promise<ImageData> {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${url}: ${r.status}`);
  const bmp = await createImageBitmap(await r.blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
  const cv = document.createElement('canvas');
  cv.width = width ?? bmp.width;
  cv.height = Math.round((bmp.height * cv.width) / bmp.width);
  const ctx = cv.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(bmp, 0, 0, cv.width, cv.height);
  bmp.close();
  return ctx.getImageData(0, 0, cv.width, cv.height);
}

/** Loads and swaps the baked light of a map's weather. */
export class LightAssets {
  probes: ProbeVolume | null = null;
  private current = '';
  /** Light of this sky on open ground, without the sun. */
  private open: readonly number[] = [1, 1, 1];
  private noise: Promise<void> | null = null;

  constructor(private scene: Scene, private base: string) {}

  /** The shared noise picture (wear, dirt, puddles). */
  ensureNoise(): Promise<void> {
    return (this.noise ??= loadTexture(this.scene, `${this.base}assets/textures/surface_noise.webp`, true)
      .then((t) => {
        t.wrapU = t.wrapV = Texture.WRAP_ADDRESSMODE;
        t.anisotropicFilteringLevel = 2;
        worldLight.noise = t;
      })
      .catch((e) => console.warn('[light] surface noise unavailable, plain surfaces', e)));
  }

  /** Resolves once the light of this sky is on; without a bake for it the sky lights everything evenly. */
  async use(sky: SkyInfo, map: MapDef): Promise<void> {
    if (sky.id === this.current) return;
    this.current = sky.id;
    const info = lightFor(sky.id), T = map.terrain, w = worldLight;
    const dir = `${this.base}assets/light/${sky.id}`;
    const tex: (Texture | null)[] = [null, null, null, null];
    let probes: ProbeVolume | null = null, place: PlaceLight | null = null;
    if (info) {
      try {
        const load = (i: number, name: string, mips: boolean, one = false) => loadTexture(this.scene, `${dir}_${name}.webp`, mips, one).then((t) => void (tex[i] = t));
        // the sun's reach: for weak GPUs without shadow maps, and on terrain maps for the distance
        const jobs: Promise<void>[] = [load(0, 'l', false)];
        if (T || !w.shadows) jobs.push(load(1, 's', false, true));
        if (T) {
          jobs.push(load(2, 'g', true), load(3, 'gs', true, true));
          const [r, g, gs] = await Promise.all([pixels(`${dir}_r.webp`), pixels(`${dir}_g.webp`, 1024), pixels(`${dir}_gs.webp`, 1024), ...jobs]);
          place = new PlaceLight(map, r, g, gs, { probe: info.probeRange, ground: info.groundRange ?? 1 }, sky.ambient);
        } else {
          const [p] = await Promise.all([pixels(`${dir}_p.webp`), ...jobs]);
          probes = new ProbeVolume(info.grid!, p.data, 4, p.width, info.probeRange);
        }
      } catch (e) {
        console.warn('[light] baked light unavailable, sky light only', sky.id, e);
        for (const t of tex) t?.dispose();
        tex.fill(null);
      }
    }
    // a newer request overtook this one
    if (this.current !== sky.id) {
      for (const t of tex) t?.dispose();
      return;
    }
    const old = [w.map, w.mapSun, w.ground, w.groundSun, w.vol];
    this.probes = probes;
    this.open = sky.ambient;
    w.map = tex[0]!;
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
    refreshWorldLight(this.scene);
    for (const t of old) t?.dispose();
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
    return [0, 1, 2].map((i) => Math.min(1.25, Math.max(0.025, (v[i]! * k) / Math.max(0.02, this.open[i]!)))) as [number, number, number];
  }
}
const AT = new Vector3();

/** What every box face of a terrain map is (world/layout.ts, faceBits), worked out beforehand. */
export async function loadFaceBits(base: string, map: MapDef): Promise<Uint8Array | undefined> {
  if (!map.terrain || !LIGHT_MAPS[map.id]) return undefined;
  try {
    const r = await fetch(`${base}assets/light/${map.id}.faces.gz`);
    if (!r.ok) throw new Error(String(r.status));
    let b = new Uint8Array(await r.arrayBuffer());
    if (b[0] === 0x1f && b[1] === 0x8b) b = new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
    if (new DataView(b.buffer).getUint32(0, true) !== layoutStamp(map)) throw new Error('made for another version of the map');
    return b.subarray(4);
  } catch (e) {
    console.warn('[light] face table unavailable, working it out', e);
    return undefined;
  }
}
