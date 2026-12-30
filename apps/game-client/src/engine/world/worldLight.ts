import { SWAY_CODE, swayOf } from './wind';
import {
  Constants,
  MaterialPluginBase,
  PBRMaterial,
  RawTexture3D,
  RegisterMaterialPlugin,
  Texture,
  UnregisterMaterialPlugin,
  Vector3,
  Vector4,
  type AbstractEngine,
  type AbstractMesh,
  type BaseTexture,
  type InstancedMesh,
  type Material,
  type MaterialDefines,
  type Mesh,
  type Scene,
  type SubMesh,
  type UniformBuffer,
} from '../babylon';
import { hazeGlsl } from './haze';
import type { ProbeGrid } from './layout';
import type { Light8, PlaceLight } from './placeLight';
import type { SurfaceSpec } from './materialTable';

/**
 * One light and one look for everything in the world.
 *
 * Every PBR material of the scene gets this plugin. It swaps the engine's "sky from everywhere"
 * ambient for the light that really arrives at a place:
 *   - map surfaces read it from the map's baked light picture (WL_MAP),
 *   - everything else reads it from a small 3D texture of light probes (WL_VOL), smoothly while moving;
 *     on terrain maps the ground has a picture of its own (WL_GROUND), furniture carries its light
 *     along (WL_INST) and whatever moves is handed the light of the place it is at (WL_OBJ),
 * keeps reflections of the sky out of rooms, and gives all materials the same haze.
 * Map surfaces additionally get their paint, worn edges, dirt, wetness and puddles here (WL_SURF).
 *
 * All light is in units of "open white ground under this sky = 1", so a weather's darkness is
 * decided in one place: its exposure.
 */

type V3 = [number, number, number];

/** So many weapon lights at most: one's own and the nearest others' (torches.ts). */
export const TORCHES = 4;

/** What the shaders need to know about the place and its weather. One instance per scene. */
export const worldLight = {
  /** Haze (world/haze.ts): colours over the compass, glow added towards the sun, density per metre, height it thins out over. */
  ring: [[0.5, 0.55, 0.6], [0, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0]] as V3[],
  hazeSun: [0.4, 0.3, 0.2] as V3,
  density: 0.008,
  /** 1 at real night: light amplifiers turn themselves up. */
  dark: 0,
  hazeHeight: 30,
  /** What the open sky gives, as a part of what it gives by day (night: a few hundredths). */
  sky: 1,
  /** How many weapon lights this device reckons with where it is dark; place and reach, direction and strength of each. */
  torches: 2,
  torchPos: new Array<number>(TORCHES * 4).fill(0),
  torchDir: new Array<number>(TORCHES * 4).fill(0),
  /** Towards the sun. */
  sunDir: [0.3, 0.8, 0.3] as V3,
  /** 0 dry .. 1 pouring. */
  wet: 0,
  rain: 0,
  time: 0,
  /** Added sky light of a lightning flash or a flare, and its colour. */
  flash: 0,
  flashCol: [1, 1, 1] as V3,
  /** How thick rime and ice lie in the rooms of each heating loop (0..1), and a room full of fog: its corners, how thick (per metre), its colour. Below zero: a lane without haze, -1 quite clear. */
  rime: [0, 0, 0] as V3,
  fogRoom: null as { min: V3; max: V3; k: number; col: V3 } | null,
  /** A train with its lights on, wherever it is now: its corners inside, its light, how much of that falls out of its windows. */
  car: null as { min: V3; max: V3; col: V3; out: number } | null,
  /** Brightness of the ambient light, for fades and tests. */
  gain: 1,
  /** Whether the sun is drawn with shadow maps; otherwise the baked reach of the sun is used. */
  shadows: true,
  map: null as Texture | null,
  /** Which part of `map` is the picture (pictures.ts, fitOf). */
  fit: [1, 1] as [number, number],
  mapSun: null as Texture | null,
  mapRange: 4,
  vol: null as RawTexture3D | null,
  volRange: 4,
  grid: null as ProbeGrid | null,
  /** Terrain maps: light at any place, and the ground's light picture. */
  place: null as PlaceLight | null,
  ground: null as Texture | null,
  groundSun: null as Texture | null,
  groundRange: 1,
  /** Corner and size of the terrain. */
  groundRect: [0, 0, 1, 1] as [number, number, number, number],
  /** Beyond these distances the baked reach of the sun takes over from the shadow map. */
  shadowEnd: [52, 70] as [number, number],
  /** Where the camera is. */
  eye: [0, 0, 0] as V3,
  noise: null as Texture | null,
  /** Height of whatever lies on top at each place of an arena: rain only reaches that (world/roof.ts). */
  roof: null as BaseTexture | null,
  /** The same as whole heights in metres, for the drops (world/rain.ts). */
  roofTop: null as BaseTexture | null,
  roofRect: [0, 0, 1, 1] as [number, number, number, number],
  /** Lowest height and span of the values in `roof`. */
  roofSpan: [0, 1] as [number, number],
  /** How high the sea stands on this map, and up to where things are still wet from it (world/shore.ts). */
  sea: null as [number, number] | null,
  /** A desert (maps with a ground of their own): what lies on things and at their feet is sand. */
  dusty: false,
  /** Fewer texture reads for weak GPUs. */
  lite: false,
  /** The wind at this moment: where it blows to (x, z), and how hard (0 still, 1 storm). See world/wind.ts. */
  wind: [1, 0, 0] as [number, number, number],
  /** Where things that hang point to, sideways per metre of their length. */
  hang: [0, 0] as [number, number],
};


const UNIFORMS = ['wlSway', 'wlWind', 'wlHaze', 'wlHazeSun', 'wlHz1', 'wlHz2', 'wlHz3', 'wlHz4', 'wlSun', 'wlEnv', 'wlVol0', 'wlVol1', 'wlVol2', 'wlTile', 'wlG0', 'wlG1', 'wlG2', 'wlO0', 'wlO1', 'wlR0', 'wlR1', 'wlSea', 'wlFit', 'wlFlash', 'wlTp', 'wlTd', 'wlIce', 'wlBx0', 'wlBx1', 'wlBxC', 'wlCar0', 'wlCar1', 'wlCarC'];

export interface SurfaceParams {
  spec: SurfaceSpec;
  /** Linear colours. */
  paint: V3 | null;
  paint2: V3 | null;
  band: V3 | null;
  bare: V3;
  bareMetal: number;
}

const HZ = ['wlHaze', 'wlHz1', 'wlHz2', 'wlHz3', 'wlHz4'];

const lin = (v: number) => (v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4));
export const hexLin = (h: string): V3 => {
  const n = parseInt(h.slice(1), 16);
  return [lin(((n >> 16) & 255) / 255), lin(((n >> 8) & 255) / 255), lin((n & 255) / 255)];
};

export function surfaceParams(spec: SurfaceSpec): SurfaceParams {
  const bare = hexLin(spec.bare ?? '#8a8781');
  const hi = Math.max(...bare), lo = Math.min(...bare);
  return { spec, paint: spec.paint ? hexLin(spec.paint) : null, paint2: spec.dado ? hexLin(spec.dado.paint) : null, band: spec.band ? hexLin(spec.band) : null, bare, bareMetal: Math.max(0, 1 - ((hi - lo) / hi) * 3) * 0.8 };
}

export class WorldPlugin extends MaterialPluginBase {
  surface: SurfaceParams | null = null;
  /** Lies on the ground of a terrain map (soil, roads): reads the ground's light picture. */
  ground = false;
  /** Share of the least light in dark places (people get more, so that they stand out). */
  lift = 1;
  /** Vertex-shaded geometry without a place in the light picture reads the probes instead. */
  constructor(material: Material) {
    super(material, 'WorldLight', 190, { WL: false, WL_SWAY: false, WL_HAZE: false, WL_SEA: false, WL_TORCH: false, WL_TORCHES: 0, WL_PANEL: false, WL_ICE: false, WL_BAND: false, WL_BOX: false, WL_CAR: false, WL_MAP: false, WL_MAPSUN: false, WL_VOL: false, WL_VOLSUN: false, WL_SURF: false, WL_PAINT: false, WL_PAINTCOL: false, WL_DADO: false, WL_WEAR: false, WL_WET: false, WL_ROOF: false, WL_LITE: false, WL_TILE: false, WL_PLACE: false, WL_GROUND: false, WL_INST: false, WL_OBJ: false, WL_FAR: false });
    // textures and the weather are bound for every draw
    this.registerForExtraEvents = true;
    this._enable(true);
    // the ambient light of the probes is worked out per pixel
    (material as PBRMaterial).forceIrradianceInFragment = true;
  }

  override getClassName(): string {
    return 'WorldPlugin';
  }

  override isCompatible(lang: number): boolean {
    return lang === 0;
  }

  override prepareDefinesBeforeAttributes(d: MaterialDefines, _scene: Scene, mesh: AbstractMesh): void {
    const m = mesh as Mesh, w = worldLight;
    const has = (k: string) => m.isVerticesDataPresent?.(k) ?? false;
    const map = !!w.map && has('lmuv');
    const surf = !!this.surface && has('edge') && !!w.noise;
    // what stands beyond the fence lies outside the probes: under the open sky (world/skyline.ts)
    const vol = !!w.vol && !(m.metadata as { openSky?: boolean } | null)?.openSky;
    // how wide the numbers in a model's index list are changes nothing in its shader (WebGPU aside), but
    // it is part of the shader's name, so nearly everything would be built twice
    d['VERTEX_PULLING_INDEX_BUFFER_32BITS'] = false;
    d['WL'] = true;
    // the haze is all there is in the air: the engine's own fog on top of it, in a colour squared twice, turned everything far away black
    d['WL_SWAY'] = !!swayOf(m);
    d['WL_HAZE'] = mesh.applyFog && this._material.fogEnabled;
    d['FOG'] = false;
    d['WL_MAP'] = map;
    d['WL_TILE'] = map && has('lmtile');
    d['WL_MAPSUN'] = map && (!w.shadows || !!w.place) && !!w.mapSun;
    const place = !!w.place, inst = place && !map && has('wlI0');
    d['WL_PLACE'] = place;
    d['WL_GROUND'] = place && !map && this.ground && !!w.ground;
    d['WL_INST'] = inst;
    // trees stand under the open sky, they need nothing of their own
    d['WL_OBJ'] = place && !map && !inst && !this.ground && !m.hasThinInstances && !(this._material as PBRMaterial).unlit;
    d['WL_FAR'] = place && w.shadows && mesh.receiveShadows;
    d['WL_VOL'] = vol;
    // whatever the shadow maps do not cover (first-person weapon, weak GPUs) asks the probes for the sun
    d['WL_VOLSUN'] = vol && !map && (!w.shadows || !mesh.receiveShadows);
    d['WL_SURF'] = surf;
    d['WL_PANEL'] = surf && !!this.surface!.spec.panel;
    d['WL_ICE'] = surf && this.surface!.spec.loop !== undefined;
    d['WL_BAND'] = surf && !!this.surface!.band;
    d['WL_BOX'] = !!w.fogRoom;
    d['WL_CAR'] = !!w.car;
    d['WL_PAINT'] = !!this.surface?.paint;
    d['WL_PAINTCOL'] = !!this.surface?.spec.colour;
    d['WL_DADO'] = surf && !!this.surface!.paint2;
    d['WL_WEAR'] = surf && !w.lite && (this.surface!.spec.wear ?? 0) > 0;
    d['WL_WET'] = surf && w.wet > 0 && (this.surface!.spec.wet ?? 0) > 0;
    // a lamp close by can be as bright as the sky: only the roof tells a lit wall in a cellar from one in the open
    d['WL_ROOF'] = !!w.roof && (!!d['WL_WET'] || (vol && !w.lite));
    d['WL_SEA'] = !!w.sea && !!w.noise;
    d['WL_LITE'] = w.lite;
    d['WL_TORCH'] = w.dark > 0 && w.torches > 0;
    d['WL_TORCHES'] = w.torches;
  }

  override getAttributes(a: string[], _scene: Scene, mesh: AbstractMesh): void {
    const m = mesh as Mesh;
    for (const k of ['lmuv', 'edge', 'face', 'lmtile', 'wlI0', 'wlI1']) if (m.isVerticesDataPresent?.(k)) a.push(k);
  }

  override getSamplers(s: string[]): void {
    s.push('wlMap', 'wlMapSun', 'wlVol', 'wlNoise', 'wlGround', 'wlGroundSun', 'wlRoof');
  }

  override getUniforms(): { ubo: { name: string; size: number; type: string }[]; fragment: string; externalUniforms: string[] } {
    return {
      ubo: [
        { name: 'wlPaint', size: 4, type: 'vec4' },
        { name: 'wlPaint2', size: 4, type: 'vec4' },
        { name: 'wlBare', size: 4, type: 'vec4' },
        { name: 'wlSurf', size: 4, type: 'vec4' },
        { name: 'wlSurf2', size: 4, type: 'vec4' },
        { name: 'wlPanel', size: 4, type: 'vec4' },
        { name: 'wlPanel2', size: 4, type: 'vec4' },
      ],
      fragment: `uniform vec4 wlPaint; uniform vec4 wlPaint2; uniform vec4 wlBare; uniform vec4 wlSurf; uniform vec4 wlSurf2; uniform vec4 wlPanel; uniform vec4 wlPanel2;`,
      externalUniforms: UNIFORMS,
    };
  }

  override bindForSubMesh(ubo: UniformBuffer): void {
    const s = this.surface;
    ubo.updateFloat4('wlSurf2', s?.spec.wet ?? 0, s?.spec.rough ?? 1, this.lift, s?.spec.chips ?? 1);
    if (!s) return;
    const p = s.paint ?? [1, 1, 1], q = s.paint2 ?? p, k = s.spec;
    ubo.updateFloat4('wlPaint', p[0] / 0.4, p[1] / 0.4, p[2] / 0.4, k.dado?.h ?? 0);
    ubo.updateFloat4('wlPaint2', q[0] / 0.4, q[1] / 0.4, q[2] / 0.4, k.even ?? 0);
    ubo.updateFloat4('wlBare', s.bare[0], s.bare[1], s.bare[2], s.bareMetal);
    ubo.updateFloat4('wlSurf', k.wear ?? 0, k.grime ?? 0, k.macro ?? 0, k.bevel ?? 0);
    const n = k.panel;
    ubo.updateFloat4('wlPanel', n ? 1 / n.w : 1, n ? 1 / n.h : 1, n?.shift ?? 0, (n?.seam ?? 0) / 2);
    ubo.updateFloat4('wlPanel2', n?.raised ? 1 : -1, n?.dark ?? 0.5, n?.vary ?? 0.12, 0);
  }

  override hardBindForSubMesh(_ubo: UniformBuffer, _scene: Scene, _engine: AbstractEngine, sub: SubMesh): void {
    const e = sub.effect, w = worldLight;
    if (!e) return;
    const h = w.ring;
    e.setFloat4('wlHaze', h[0]![0], h[0]![1], h[0]![2], w.density);
    for (let i = 1; i < 5; i++) e.setFloat4(HZ[i]!, h[i]![0], h[i]![1], h[i]![2], 0);
    const y = swayOf(sub.getRenderingMesh());
    if (y) {
      e.setFloat4('wlSway', y.bend, y.high, y.flutter, y.hangs ? 1 : 0);
      e.setFloat4('wlWind', y.hangs ? w.hang[0] : w.wind[0], y.hangs ? w.hang[1] : w.wind[1], w.wind[2], w.time);
    }
    e.setFloat4('wlHazeSun', w.hazeSun[0], w.hazeSun[1], w.hazeSun[2], w.hazeHeight);
    e.setFloat4('wlSun', w.sunDir[0], w.sunDir[1], w.sunDir[2], w.mapRange);
    e.setFloat4('wlEnv', w.wet, w.rain, w.time, w.gain);
    const s = this.surface, b = w.fogRoom;
    if (s?.spec.loop !== undefined) e.setFloat4('wlIce', s.band?.[0] ?? 0, s.band?.[1] ?? 0, s.band?.[2] ?? 0, w.rime[s.spec.loop]!);
    if (b) {
      e.setFloat4('wlBx0', b.min[0], b.min[1], b.min[2], b.k);
      e.setFloat4('wlBx1', b.max[0], b.max[1], b.max[2], 0);
      e.setFloat4('wlBxC', b.col[0], b.col[1], b.col[2], 0);
    }
    if (w.car) {
      e.setFloat4('wlCar0', w.car.min[0], w.car.min[1], w.car.min[2], w.car.out);
      e.setFloat4('wlCar1', w.car.max[0], w.car.max[1], w.car.max[2], 0);
      e.setFloat4('wlCarC', w.car.col[0], w.car.col[1], w.car.col[2], 0);
    }
    e.setFloat4('wlFlash', w.flash * w.flashCol[0], w.flash * w.flashCol[1], w.flash * w.flashCol[2], w.sky);
    if (w.dark && w.torches) {
      e.setArray4('wlTp', w.torchPos);
      e.setArray4('wlTd', w.torchDir);
    }
    const g = w.grid;
    if (w.vol && g) {
      e.setFloat4('wlVol0', g.x - g.cell / 2, g.y - g.cellY / 2, g.z - g.cell / 2, w.volRange);
      e.setFloat4('wlVol1', 1 / g.cell, 1 / g.cellY, g.nz, w.flash);
      e.setFloat4('wlVol2', 1 / g.nx, 1 / g.ny, 1 / (g.nz * 6), 0);
      e.setTexture('wlVol', w.vol);
    }
    if (w.map) {
      e.setTexture('wlMap', w.map);
      e.setFloat4('wlFit', w.fit[0], w.fit[1], 0, 0);
    }
    if (w.mapSun) e.setTexture('wlMapSun', w.mapSun);
    if (w.noise) e.setTexture('wlNoise', w.noise);
    if (w.sea) e.setFloat4('wlSea', w.sea[0], w.sea[1], w.dusty ? 1 : 0, 0);
    if (w.roof) {
      e.setFloat4('wlR0', ...w.roofRect);
      e.setFloat4('wlR1', w.roofSpan[0], w.roofSpan[1], 0, 0);
      e.setTexture('wlRoof', w.roof);
    }
    if (w.place) {
      const r = w.groundRect;
      e.setFloat4('wlG0', r[0], r[1], 1 / r[2], 1 / r[3]);
      e.setFloat4('wlG1', w.groundRange, w.place.range, w.shadowEnd[0], w.shadowEnd[1]);
      e.setFloat4('wlG2', w.eye[0], w.eye[1], w.eye[2], w.flash);
      if (w.ground) e.setTexture('wlGround', w.ground);
      if (w.groundSun) e.setTexture('wlGroundSun', w.groundSun);
      if ((sub.materialDefines as unknown as Record<string, boolean> | null)?.['WL_OBJ']) {
        const l = lightOf(sub.getRenderingMesh(), w.place);
        e.setFloat4('wlO0', l[0]!, l[1]!, l[2]!, l[3]!);
        e.setFloat4('wlO1', l[4]!, l[5]!, l[6]!, l[7]!);
      }
    }
  }

  override isReadyForSubMesh(): boolean {
    const w = worldLight;
    return (!w.map || w.map.isReady()) && (!w.ground || w.ground.isReady()) && (!w.noise || w.noise.isReady());
  }

  override hasTexture(t: BaseTexture): boolean {
    const w = worldLight;
    return t === w.map || t === w.noise || t === w.ground || t === w.roof || (t as unknown) === w.vol;
  }

  override getCustomCode(type: string): { [k: string]: string } | null {
    if (type === 'vertex')
      return {
        CUSTOM_VERTEX_DEFINITIONS: `#ifdef WL
#ifdef WL_MAP
attribute vec2 lmuv;
#endif
#if defined(WL_MAP) || defined(WL_SURF)
varying vec4 vLm;
#endif
#ifdef WL_TILE
attribute vec4 lmtile;
#endif
#ifdef WL_SURF
attribute vec4 edge; attribute vec2 face; varying vec4 vEdge;
#endif
#ifdef WL_INST
attribute vec4 wlI0; attribute vec4 wlI1; varying vec4 vI0; varying vec4 vI1;
#endif
#ifdef WL_SWAY
uniform vec4 wlSway; uniform vec4 wlWind;
#endif
#endif`,
        CUSTOM_VERTEX_UPDATE_WORLDPOS: SWAY_CODE,
        CUSTOM_VERTEX_MAIN_END: `#ifdef WL
#if defined(WL_MAP) || defined(WL_SURF)
vLm = vec4(0.0);
#endif
#ifdef WL_MAP
vLm.xy = lmuv;
#ifdef WL_TILE
vLm.xy += lmtile.xy;
#endif
#endif
#ifdef WL_SURF
vEdge = edge * 0.005;
vLm.zw = vec2(face.x * 0.005, face.y);
#ifdef WL_TILE
vLm.w += lmtile.z;
#endif
#endif
#ifdef WL_INST
vI0 = wlI0; vI1 = wlI1;
#endif
#endif`,
      };
    if (type !== 'fragment') return null;
    return {
      CUSTOM_FRAGMENT_DEFINITIONS: DEFS,
      CUSTOM_FRAGMENT_BEFORE_LIGHTS: BEFORE,
      CUSTOM_FRAGMENT_UPDATE_METALLICROUGHNESS: SURFACE,
      '!vec2 uvOffset=vec2\\(0\\.0,0\\.0\\);': `vec2 uvOffset=vec2(0.0,0.0);
#ifdef WL_PANEL
uvOffset=wlPanels(normalW);
#endif`,
      '!vec3 finalIrradiance=reflectionOut\\.environmentIrradiance;': `vec3 finalIrradiance=reflectionOut.environmentIrradiance;
#ifdef WL
finalIrradiance=wlAmb;
#endif`,
      '!vec3 finalRadiance=reflectionOut\\.environmentRadiance\\.rgb;': `vec3 finalRadiance=reflectionOut.environmentRadiance.rgb;
#ifdef WL
finalRadiance=wlRadiance(finalRadiance, reflect(-viewDirectionW, normalW), roughness);
#if defined(WL_TORCH) && !defined(WL_LITE)
finalRadiance+=wlSpark(reflect(-viewDirectionW, normalW), roughness);
#endif
#endif`,
      '!aggShadow\\+=shadow;numLights\\+=1\\.0;': `#ifdef WL
if(numLights<0.5) shadow*=wlShade;
#endif
aggShadow+=shadow;numLights+=1.0;`,
      CUSTOM_FRAGMENT_BEFORE_FOG: `#ifdef WL
#if !defined(UNLIT) || defined(WL_HAZE)
finalColor.rgb=wlFog(finalColor.rgb, vPositionW, vEyePosition.xyz);
#endif
#endif`,
    };
  }
}

const DEFS = `#ifdef WL
${hazeGlsl('wlHaze', 'wlHz', 'wlHazeSun', 'vec4')} uniform vec4 wlSun; uniform vec4 wlEnv; uniform vec4 wlFlash;
#ifdef WL_ICE
uniform vec4 wlIce; float wlUp=0.0;
#endif
#ifdef WL_BOX
uniform vec4 wlBx0; uniform vec4 wlBx1; uniform vec4 wlBxC;
#endif
#ifdef WL_CAR
uniform vec4 wlCar0; uniform vec4 wlCar1; uniform vec4 wlCarC;
#endif
vec3 wlAmb=vec3(1.0); vec3 wlLeast=vec3(0.0); float wlShade=1.0; vec3 wlP=vec3(0.0);
float wlLum(vec3 c){return dot(c,vec3(0.2126,0.7152,0.0722));}
#ifdef WL_TORCH
uniform vec4 wlTp[${TORCHES}]; uniform vec4 wlTd[${TORCHES}];
#define WL_LAMPCOL vec3(1.0,0.97,0.9)
// what arrives here from weapon light i, and from where: a bright middle, the ring of its reflector, a weak rim
float wlTorch(vec4 a, vec4 b, vec3 p, out vec3 l){
  vec3 v=a.xyz-p; float d=length(v); l=v/max(d,0.02);
  float c=dot(-l,b.xyz); if(b.w==0.0||c<0.72||d>a.w) return 0.0;
  // (below nothing: the lamp in the hand, with a wider beam)
  float t=sqrt(max(1.0-c*c,0.0))/c; if(b.w<0.0) t*=0.62; else if(c<0.8) return 0.0;
  float r=(t-0.135)*38.0, f=1.0-(d*d)/(a.w*a.w);
  float s=(1.0-smoothstep(0.07,0.15,t))*0.92+0.16*exp(-r*r)+0.13*(1.0-smoothstep(0.16,0.55,t));
  return abs(b.w)*s*f*f*smoothstep(0.1,0.6,d)/(1.0+d*d*0.012);
}
#endif
#if defined(WL_MAP) || defined(WL_SURF)
varying vec4 vLm;
#endif
#ifdef WL_MAP
uniform sampler2D wlMap; uniform vec4 wlFit;
#ifdef WL_MAPSUN
uniform sampler2D wlMapSun;
#endif
#endif
#ifdef WL_VOL
uniform highp sampler3D wlVol; uniform vec4 wlVol0; uniform vec4 wlVol1; uniform vec4 wlVol2;
// one side of the probe cube: k = +x -x +y -y +z -z
vec4 wlSide(vec3 q, float k){
  return texture(wlVol, vec3(q.xy*wlVol2.xy, (k*wlVol1.z+clamp(q.z,0.5,wlVol1.z-0.5))*wlVol2.z));
}
vec3 wlCell(vec3 p){ return (p-wlVol0.xyz)*vec3(wlVol1.xy,wlVol1.x); }
vec4 wlCube(vec3 q, vec3 n){
  vec3 w=n*n;
  vec4 c=wlSide(q,n.x>=0.0?0.0:1.0)*w.x+wlSide(q,n.y>=0.0?2.0:3.0)*w.y+wlSide(q,n.z>=0.0?4.0:5.0)*w.z;
  return vec4(c.rgb*c.rgb*c.rgb*wlVol0.w,c.a);
}
#endif
#ifdef WL_ROOF
uniform sampler2D wlRoof; uniform vec4 wlR0; uniform vec4 wlR1;
#endif
#ifdef WL_SEA
uniform vec4 wlSea; vec3 wlSg=vec3(0.0,1.0,0.0);
#ifndef WL_SURF
uniform sampler2D wlNoise;
#endif
#endif
#ifdef WL_SURF
varying vec4 vEdge;
uniform sampler2D wlNoise;
float wlPud=0.0; float wlFilm=0.0; float wlWearK=0.0; float wlLow=0.5; float wlPatch=0.5; vec2 wlSt=vec2(0.0); float wlTop=0.0; float wlSeed=0.0; vec4 wlFree=vec4(0.0);
#endif
#ifdef WL_PANEL
// plates and slabs: signed way to the nearest seam (metres) and a number of the plate's own
vec2 wlPd=vec2(9.0); float wlPr=0.5; float wlSeam=0.0;
vec2 wlPanels(vec3 n){
  vec3 an=abs(n);
  vec2 q=(an.y>0.5?vPositionW.xz:vec2(an.x>an.z?vPositionW.z:vPositionW.x,vLm.z+0.004))*wlPanel.xy;
  q.x+=wlPanel.z*mod(floor(q.y),2.0);
  vec2 c=floor(q), f=q-c;
  wlPd=(f-step(0.5,f))/wlPanel.xy;
  c+=vec2(17.0,31.0)*step(0.5,an.x)+vec2(5.0,71.0)*step(0.5,an.z);
  vec3 h=fract(c.xyx*vec3(0.1031,0.1030,0.0973)); h+=dot(h,h.yxz+33.33); h=fract((h.xxy+h.yzz)*h.zyx);
  wlPr=h.z;
  // every plate shows another part of the picture, so that no scratch comes back in step
  return h.xy;
}
#endif
#ifdef WL_PLACE
uniform vec4 wlG0; uniform vec4 wlG1; uniform vec4 wlG2;
#ifdef WL_GROUND
uniform sampler2D wlGround; uniform sampler2D wlGroundSun;
#endif
#ifdef WL_INST
varying vec4 vI0; varying vec4 vI1;
#define WL_I0 vI0
#define WL_I1 vI1
#elif defined(WL_OBJ)
uniform vec4 wlO0; uniform vec4 wlO1;
#define WL_I0 wlO0
#define WL_I1 wlO1
#endif
float wlOut=1.0; vec3 wlNg=vec3(0.0,1.0,0.0);
// what the open sky gives a surface that faces this way
vec3 wlSky(vec3 n){
#ifdef USESPHERICALFROMREFLECTIONMAP
  return max(computeEnvironmentIrradiance(n),vec3(0.0))*vReflectionInfos.x+0.01;
#else
  return vec3(0.8);
#endif
}
// near the camera the shadow map decides, further away the baked reach of the sun
float wlReach(float baked){
#ifdef WL_FAR
  return mix(1.0,baked,smoothstep(wlG1.z,wlG1.w,distance(vPositionW,wlG2.xyz)));
#else
  return baked;
#endif
}
#endif
#ifdef WL_TORCH
// the lamps in wet steel and paint: as wide as the surface is rough
vec3 wlSpark(vec3 r, float rough){
  float q=max(rough*rough,0.02), m=2.0/(q*q)-2.0, k=0.0; vec3 l;
  for(int i=0;i<WL_TORCHES;i++){ float a=wlTorch(wlTp[i],wlTd[i],vPositionW,l); if(a>0.0) k+=a*pow(max(dot(r,l),0.0),m)*(m+2.0)*0.125; }
  return WL_LAMPCOL*min(k,14.0);
}
#endif
vec3 wlRadiance(vec3 sky, vec3 r, float rough){
  sky=min(sky,vec3(12.0));
#ifdef WL_VOL
#ifdef WL_LITE
  float k=clamp(wlLum(wlAmb)*1.3,0.0,1.0);
  return sky*k;
#else
  vec3 here=wlCube(wlP,r).rgb;
#ifdef USESPHERICALFROMREFLECTIONMAP
  float open=wlLum(max(computeEnvironmentIrradiance(r),vec3(0.0)))*vReflectionInfos.x;
#else
  float open=0.8;
#endif
  float k=clamp(wlLum(here)/(open+0.03),0.0,1.0);
  k=k*k;
#ifdef WL_ROOF
  // lamps shine as brightly as the sky: what stands or lies in the way of the mirrored ray hides it
  for(int i=0;i<3;i++){
    vec3 q=vPositionW+r*(i==0?0.9:(i==1?2.8:7.5));
    k*=1.0-smoothstep(0.0,0.5,texture2D(wlRoof,(q.xz-wlR0.xy)*wlR0.zw).r*wlR1.y+wlR1.x-q.y);
  }
#endif
  // in a room the sky is only a tint: what shines back is the room itself
  return mix(here*0.9+wlLeast,sky,k);
#endif
#elif defined(WL_PLACE)
  // under eaves and in alleys less of the sky is there to mirror, in a room none of it
  float k=clamp(wlLum(wlAmb)/(wlLum(wlSky(wlNg))+0.02),0.0,1.0);
  return mix(wlAmb*0.9,sky,k*k*wlOut);
#else
  return sky;
#endif
}
float wlOpen=1.0;
vec3 wlFog(vec3 c, vec3 p, vec3 eye){
  vec3 v=p-eye; float d=length(v); v/=max(d,0.001);
  // mean density along the way: the haze thins out with height
  float h0=max(eye.y,0.0)/wlHazeSun.w, h1=max(p.y,0.0)/wlHazeSun.w;
  float dy=h1-h0; float mean=abs(dy)<0.01?exp(-h0):(exp(-h0)-exp(-h1))/dy;
  float gone=0.0;
#ifdef WL_BOX
  // a room full of fog (or, below zero, a lane that is blown clear of it): as much of it as the look goes through
  float len=0.0;
  if(wlBx0.w!=0.0){
    vec3 iv=1.0/(v+vec3(1e-5)), ta=(wlBx0.xyz-eye)*iv, tb=(wlBx1.xyz-eye)*iv, tn=min(ta,tb), tx=max(ta,tb);
    len=max(0.0,min(min(tx.x,min(tx.y,tx.z)),d)-max(max(tn.x,max(tn.y,tn.z)),0.0));
    gone=len*max(0.0,-wlBx0.w);
  }
#endif
  float t=max(d-gone,0.0)*wlHaze.w*mean; t=pow(t,1.35);
  float f=1.0-exp(-t);
#ifdef WL_TORCH
  // one's own beam in the haze before one
  { float g=dot(v,wlTd[0].xyz); c+=WL_LAMPCOL*(wlTd[0].w*wlHaze.w*3.0*smoothstep(0.955,0.995,g)*(1.0-exp(-d*0.12))); }
#endif
#ifdef WL_BOX
  if(wlBx0.w>0.0) c=mix(wlBxC.rgb*wlEnv.w,c,exp(-len*wlBx0.w));
#endif
  // haze in a room only has the room's light
  return mix(c,hazeAt(v,wlSun.xyz)*wlEnv.w*wlOpen,f);
}
#endif`;

const BEFORE = `#ifdef WL
vec3 wlG=geometricNormalW;
#ifdef WL_SEA
wlSg=wlG;
#endif
#ifdef WL_PLACE
wlNg=wlG;
#endif
#ifdef WL_SURF
{
  vec3 an=abs(wlG);
  wlSt=an.y>0.5?vPositionW.xz:(an.x>an.z?vPositionW.zy:vPositionW.xy);
  wlTop=step(0.7,wlG.y);
#ifdef WL_ICE
  wlUp=an.y;
#endif
  // edge bits and the box's own random number travel in one value
  float fy=floor(vLm.w+0.5), fb=floor(fy/1000.0); wlSeed=fy/1000.0-fb;
#ifdef WL_PLACE
  if(fb>15.5){ fb-=16.0; wlOut=0.0; }
#endif
  wlFree=mod(floor(fb/vec4(1.0,2.0,4.0,8.0)),2.0);
  vec4 nA=texture2D(wlNoise,wlSt*0.043+vec2(wlSeed*0.37,0.0));
  wlLow=nA.r; wlPatch=nA.g;
#ifdef WL_WEAR
  // rounded edges catch the light
  vec3 aS=an.x>0.5?vec3(0.0,0.0,1.0):vec3(1.0,0.0,0.0), aT=an.y>0.5?vec3(0.0,0.0,1.0):vec3(0.0,1.0,0.0);
  vec4 fr=wlFree;
  float px=max(length(fwidth(vEdge.xz)),0.0005);
  float b=max(wlSurf.w,px*1.2);
  vec4 bk=clamp(1.0-vEdge/b,0.0,1.0)*fr; bk*=bk;
  normalW=normalize(normalW+(aS*(bk.y-bk.x)+aT*(bk.w-bk.z))*0.9*(wlSurf.w/b));
  // paint chips along them
  vec4 nB=texture2D(wlNoise,wlSt*0.61+vec2(0.13,wlSeed));
  float e=min(min(mix(9.0,vEdge.x,fr.x),mix(9.0,vEdge.y,fr.y)),min(mix(9.0,vEdge.z,fr.z),mix(9.0,vEdge.w,fr.w)));
  float part=min(vEdge.x+vEdge.y,vEdge.z+vEdge.w);
  float reach=min(wlSurf.x*(0.012+0.11*nB.g*nB.g*smoothstep(0.35,0.75,nA.g)),part*0.16);
  wlWearK=smoothstep(0.0,0.006+px,reach-e*(0.55+nB.b*0.9));
#endif
#ifdef WL_PANEL
  { vec3 pS=an.x>0.5?vec3(0.0,0.0,1.0):vec3(1.0,0.0,0.0), pT=an.y>0.5?vec3(0.0,0.0,1.0):vec3(0.0,1.0,0.0);
    vec2 pd=abs(wlPd); float pp=max(length(fwidth(wlSt)),0.0004), sw=wlPanel.w;
    // finer than a pixel the seam only darkens a little
    float thin=min(1.0,sw*2.0/pp);
    vec2 sm=(1.0-smoothstep(sw,sw+pp,pd))*thin, sl=clamp(1.0-pd/(sw*2.2+pp),0.0,1.0)*thin;
    wlSeam=max(sm.x,sm.y);
    normalW=normalize(normalW+(pS*sign(wlPd.x)*sl.x*(1.0-sm.x*0.7)+pT*sign(wlPd.y)*sl.y*(1.0-sm.y*0.7))*wlPanel2.x*0.8); }
#endif
#ifdef WL_WET
  float open=1.0;
#ifdef WL_ROOF
  // under a roof it stays dry, however brightly a lamp shines on the floor
  { vec3 rp=vPositionW+wlG*0.3; open=1.0-smoothstep(0.35,0.95,texture2D(wlRoof,(rp.xz-wlR0.xy)*wlR0.zw).r*wlR1.y+wlR1.x-vPositionW.y); }
#elif defined(WL_VOL)
  open=smoothstep(0.4*wlFlash.w,0.8*wlFlash.w,wlLum(wlCube(wlCell(vPositionW+vec3(0.0,0.6,0.0)),vec3(0.0,1.0,0.0)).rgb));
#elif defined(WL_MAP)
  { vec3 oc=texture2D(wlMap,vLm.xy*wlFit.xy).rgb; open=smoothstep(0.35*wlFlash.w,0.7*wlFlash.w,wlLum(oc*oc*oc)*wlSun.w); }
#ifdef WL_PLACE
  open*=wlOut;
#endif
#endif
  float w=wlEnv.x*wlSurf2.x*open;
  wlFilm=w*(wlTop>0.5?1.0:0.45+0.4*nA.b);
  float pn=texture2D(wlNoise,wlSt*0.021+0.4).r*0.65+nA.g*0.35;
  wlPud=wlTop*smoothstep(0.62-0.17*w,0.70-0.12*w,pn)*step(0.01,w)*smoothstep(0.0,0.35,w);
  vec3 rip=vec3(0.0);
  if(wlEnv.y>0.0&&wlPud>0.01){
    float tm=wlEnv.z;
    vec2 r1=texture2D(wlNoise,vPositionW.xz*0.9+vec2(tm*0.31,-tm*0.23)).gb-0.5, r2=texture2D(wlNoise,vPositionW.xz*1.7+vec2(-tm*0.41,tm*0.37)).bg-0.5;
    rip=vec3(r1.x+r2.x,0.0,r1.y+r2.y)*0.1*wlEnv.y;
  }
  normalW=normalize(mix(normalW,wlG+rip,wlPud*0.95));
#endif
}
#endif
#ifdef WL_VOL
wlP=wlCell(vPositionW+wlG*0.55);
{ vec3 u=wlSide(wlP,2.0).rgb; wlOpen=mix(0.05,1.0,smoothstep(0.02*wlFlash.w,0.5*wlFlash.w,wlLum(u*u*u)*wlVol0.w)); }
// what stands beyond the measured place (mountains, a skyline) stands in the open
{ float beyond=max(max(-wlP.x,wlP.x-1.0/wlVol2.x),max(-wlP.z,wlP.z-wlVol1.z)); wlOpen=max(wlOpen,smoothstep(0.0,4.0,beyond)); }
#endif
#ifdef WL_MAP
{ vec3 c=texture2D(wlMap,vLm.xy*wlFit.xy).rgb; wlAmb=c*c*c*wlSun.w; }
#ifdef WL_MAPSUN
wlShade=texture2D(wlMapSun,vLm.xy).r;
#ifdef WL_PLACE
wlShade=wlReach(wlShade);
#endif
#endif
#ifdef WL_PLACE
{ // relief in the shade: from the sky outside, from lamps overhead in a room
  vec3 o=wlSky(normalW)/wlSky(wlG);
  float i=1.0+0.75*dot(normalW-wlG,vec3(0.32,0.9,0.28));
  wlAmb*=clamp(mix(vec3(i),o,wlOut),0.4,1.8);
}
#endif
#ifdef WL_VOL
#ifndef WL_LITE
{ // relief in the shade: what the bumps turn to and away from
  vec3 a=wlCube(wlP,normalW).rgb, b=wlCube(wlP,wlG).rgb;
  wlAmb*=clamp((a+0.02)/(b+0.02),0.35,1.9);
}
#endif
#endif
#elif defined(WL_VOL)
{ vec4 c=wlCube(wlP,normalW); wlAmb=c.rgb;
#ifdef WL_VOLSUN
wlShade=c.a;
#endif
}
#elif defined(WL_GROUND)
{ vec2 uv=(vPositionW.xz-wlG0.xy)*wlG0.zw; vec3 c=texture2D(wlGround,uv).rgb;
  wlAmb=c*c*c*wlG1.x*clamp(wlSky(normalW)/wlSky(wlG),0.4,1.8);
  wlShade=wlReach(texture2D(wlGroundSun,uv).r); }
#elif defined(WL_INST) || defined(WL_OBJ)
{ vec4 a=WL_I0, b=WL_I1; vec3 m=a.rgb*a.rgb*a.rgb*wlG1.y;
  wlOut=b.w;
  wlAmb=mix(m*max(1.0+dot(b.xyz*2.0-1.0,normalW),0.08), m*clamp(wlSky(normalW)/wlSky(vec3(0.0,1.0,0.0)),0.0,2.0), b.w);
  wlShade=wlReach(a.a); }
#elif defined(USESPHERICALFROMREFLECTIONMAP)
wlAmb=max(computeEnvironmentIrradiance(normalW),vec3(0.0))*vReflectionInfos.x;
#endif
#ifdef WL_CAR
{ // in a lit train, and beside its windows
  vec3 q=clamp(vPositionW,wlCar0.xyz,wlCar1.xyz)-vPositionW; float d=length(q);
  float in1=1.0-smoothstep(0.0,0.06,d);
  wlAmb=mix(wlAmb,max(wlAmb*0.6,wlCarC.rgb*(0.72+0.28*normalW.y)),in1);
  wlAmb+=wlCarC.rgb*((1.0-in1)*wlCar0.w*max(dot(q,normalW)/max(d,0.01),0.0)*exp(-d*0.55)*smoothstep(-1.6,0.4,vPositionW.y-wlCar0.y+0.5));
}
#endif
// nobody has to fight in pitch black: a trace of light reaches every corner, and people catch more of it
{ float dk=1.0-clamp(wlLum(wlAmb)*2.2,0.0,1.0); wlLeast=vec3(0.098,0.104,0.116)*dk*dk*(0.84+0.16*normalW.y)*wlSurf2.z; wlAmb+=wlLeast; }
wlAmb*=wlEnv.w;
#ifdef WL_VOL
wlAmb+=wlFlash.rgb*clamp(wlLum(wlAmb),0.0,1.0);
#elif defined(WL_PLACE)
wlAmb+=wlFlash.rgb*clamp(wlLum(wlAmb),0.0,1.0)*wlOut;
wlOpen=mix(0.2,1.0,wlOut);
#endif
#ifdef WL_TORCH
{ float k=0.0, h=0.0; vec3 l; for(int i=0;i<WL_TORCHES;i++){ float a=wlTorch(wlTp[i],wlTd[i],vPositionW,l); a*=max(dot(l,normalW),0.0); k+=a; if(wlTd[i].w<0.0) h+=a; } wlAmb+=WL_LAMPCOL*k-vec3(0.0,0.09,0.24)*h; }
#endif
#endif`;

const SURFACE = `#if defined(WL_PAINT) && !defined(WL_SURF)
#ifndef WL_PAINTCOL
surfaceAlbedo=mix(surfaceAlbedo,surfaceAlbedo*wlPaint.rgb,surfaceMetallicOrReflectivityColorMap.r);
#endif
#endif
#ifdef WL_SURF
{
  vec3 base=surfaceAlbedo;
#ifdef WL_PAINT
  float mask=surfaceMetallicOrReflectivityColorMap.r;
  vec3 pc=wlPaint.rgb;
#if defined(WL_PAINTCOL) && (defined(VERTEXCOLOR) || (defined(INSTANCESCOLOR) && defined(INSTANCES)))
  pc=vColor.rgb*2.5; base/=max(vColor.rgb,vec3(0.004));
#endif
#ifdef WL_DADO
  float dh=vLm.z-wlPaint.w; float dw=max(fwidth(vLm.z),0.002);
  pc=mix(wlPaint2.rgb,pc,smoothstep(-dw,dw,dh));
  pc*=1.0-0.55*(1.0-smoothstep(0.012,0.012+dw,abs(dh-0.02)));
#endif
#ifdef WL_BAND
  if(wlUp<0.5){ float bw=max(fwidth(vLm.z),0.002), bh=abs(vLm.z-1.3); pc=mix(wlIce.rgb*2.5,pc,smoothstep(0.055-bw,0.055+bw,bh)); }
#endif
  pc*=0.94+0.12*wlSeed;
  // the scan's rust spots show only in patches: its few marks must not come back at every step
  float chip=mix(smoothstep(-0.09,0.09,wlPatch-1.0+wlSurf2.w),1.0,mask);
  base=mix(mix(0.4*pc,base,chip),mix(base,vec3(0.4),wlPaint2.w)*pc,mask);
  metallicRoughness.r*=chip;
#endif
#ifdef WL_PANEL
  base*=1.0+(wlPr-0.5)*wlPanel2.z;
  metallicRoughness.g=clamp(metallicRoughness.g+(wlPr-0.5)*0.12,0.05,1.0);
  base*=1.0-wlSeam*wlPanel2.y;
#endif
  // slow change over metres, so that no wall is one flat colour
  float mac=(wlLow-0.5)*wlSurf.z;
  base*=1.0+mac*1.1;
  metallicRoughness.g=clamp(metallicRoughness.g*wlSurf2.y+mac*0.25,0.05,1.0);
  // dirt: splashed up from the ground, washed down from the top
  if(wlSurf.y>0.0&&wlTop<0.5){
    float hg=max(vLm.z,0.0);
    vec4 nd=texture2D(wlNoise,wlSt*vec2(0.33,0.21)+vec2(wlSeed*3.1,0.2));
    float foot=exp(-hg*2.6)*(0.45+0.9*nd.g)+exp(-hg*0.8)*0.3*nd.r;
    // runs start at single spots along the top edge and reach down differently far; most of a wall has none
    float spot=texture2D(wlNoise,vec2(wlSt.x*0.13+wlSeed*2.3,wlSeed*0.7)).g;
    float run=texture2D(wlNoise,vec2(wlSt.x*0.21+wlSeed*1.7,wlSt.y*0.02)).a;
    float td=max(vEdge.w,0.0);
    float streak=smoothstep(0.62,0.97,run)*smoothstep(0.55,0.9,spot)*exp(-td*(1.7-1.3*spot))*0.75;
    float g=clamp((foot+streak)*wlSurf.y,0.0,0.88);
#ifdef WL_SEA
    base=mix(base,mix(base*vec3(0.30,0.25,0.20)+vec3(0.010,0.008,0.006),vec3(0.52,0.37,0.20)*(0.8+0.4*nd.r),wlSea.z),g*(1.0-0.25*wlSea.z));
#else
    base=mix(base,base*vec3(0.30,0.25,0.20)+vec3(0.010,0.008,0.006),g);
#endif
    metallicRoughness.g=mix(metallicRoughness.g,0.92,g*0.7);
  }
#ifdef WL_SEA
  // blown sand lies in patches on whatever is flat
  if(wlSea.z>0.5&&wlTop>0.5&&vNormalW.y>0.5){
    float sd=smoothstep(0.34,0.86,texture2D(wlNoise,wlSt*0.11+vec2(wlSeed,0.43)).g*0.6+texture2D(wlNoise,wlSt*0.57+vec2(0.2,wlSeed)).r*0.4)*0.5;
    base=mix(base,vec3(0.52,0.37,0.20),sd); metallicRoughness.r*=1.0-sd; metallicRoughness.g=mix(metallicRoughness.g,0.95,sd);
  }
#endif
#ifdef WL_WEAR
  base=mix(base,wlBare.rgb*(0.75+0.5*wlLow),wlWearK);
  metallicRoughness.r=mix(metallicRoughness.r,wlBare.a,wlWearK);
  metallicRoughness.g=mix(metallicRoughness.g,wlBare.a>0.4?0.42:0.85,wlWearK);
#endif
#ifdef WL_ICE
  if(wlIce.w>0.0){
    vec4 ia=texture2D(wlNoise,wlSt*0.19+vec2(0.31,wlSeed)), ib=texture2D(wlNoise,wlSt*0.83+vec2(wlSeed,0.17)), ic=texture2D(wlNoise,mat2(0.8,0.6,-0.6,0.8)*wlSt*1.57+vec2(0.4,0.7));
    if(wlUp>0.5&&wlTop>0.5){
      // a floor: a skin of ice with frosted patches in it
      float k=smoothstep(1.0-wlIce.w*1.25,1.25-wlIce.w*1.25,ia.g*0.6+ib.r*0.4), fz=smoothstep(0.32,0.72,ia.r*0.5+ib.r*0.32+ic.r*0.18)*(0.55+0.45*smoothstep(0.35,0.75,ic.g));
      base=mix(base,mix(base*0.62+vec3(0.10,0.15,0.18),vec3(0.55,0.63,0.68),fz*0.6),k*0.9);
      metallicRoughness.g=mix(metallicRoughness.g,mix(0.07,0.55,fz),k); metallicRoughness.r*=1.0-k;
    } else {
      // a wall: rime from the floor and the ceiling, along the joints, at last everywhere
      float hg=max(vLm.z,0.0), edge=max(exp(-hg*1.5),exp(-max(vEdge.w,0.0)*2.2));
#ifdef WL_PANEL
      edge=max(edge,exp(-min(abs(wlPd.x),abs(wlPd.y))*9.0)*0.7);
#endif
      float fine=texture2D(wlNoise,wlSt*3.7+vec2(0.6,wlSeed)).g, n=ia.g*0.28+ib.g*0.3+ic.r*0.2+fine*0.22, k=smoothstep(0.86-wlIce.w*0.8,1.56-wlIce.w*0.8,n+edge*0.5); // (crystals: no edge one could draw)
      base=mix(base,vec3(0.72,0.79,0.84)*(0.80+0.16*ib.b+0.12*ic.g+0.16*fine),k*0.9);
      metallicRoughness.g=mix(metallicRoughness.g,0.62+0.3*ic.r,k); metallicRoughness.r*=1.0-k;
    }
  }
#endif
#ifdef WL_WET
  // water fills the pores: darker and glossier, puddles mirror
#ifdef WL_PAINT
  float porous=0.12+0.6*(1.0-mask); // paint keeps the water out: it only shines
#else
  float porous=1.0-metallicRoughness.r;
#endif
  base*=1.0-0.38*wlFilm*porous;
  metallicRoughness.g=mix(metallicRoughness.g,metallicRoughness.g*0.5,wlFilm);
  base*=1.0-0.45*wlPud;
  metallicRoughness.g=mix(metallicRoughness.g,0.045,wlPud);
  metallicRoughness.r*=1.0-wlPud;
#endif
  surfaceAlbedo=base;
}
#endif
#ifdef WL_SEA
{ // what the sea left is dark and shines, what stands in it every day grows weed, what lies under it turns green and blue
  vec3 ap=vPositionW; float steep=1.0-abs(wlSg.y), up=ap.y-wlSea.x;
  vec4 sn=texture2D(wlNoise,vec2(ap.x+ap.z,ap.y)*mix(0.0,0.31,step(0.5,steep))+ap.xz*mix(0.23,0.0,step(0.5,steep)));
  float por=1.0-metallicRoughness.r, wt=1.0-smoothstep(wlSea.y-0.06,wlSea.y+0.2,ap.y+(sn.g-0.5)*0.28), under=1.0-smoothstep(-0.03,0.02,up);
  float weed=steep*(1.0-smoothstep(0.55,1.2,ap.y+(sn.r-0.5)*0.9))*por;
  surfaceAlbedo=mix(surfaceAlbedo,surfaceAlbedo*vec3(0.34,0.36,0.2)+vec3(0.004,0.007,0.002),weed*0.8*(1.0-wlSea.z));
  surfaceAlbedo*=1.0-0.42*wt*por;
  metallicRoughness.g=mix(metallicRoughness.g,metallicRoughness.g*0.42,wt*(1.0-under)*(0.6+0.4*sn.b));
  if(under>0.0){
    float dp=max(-up,0.0);
    vec2 cu=ap.xz*0.16; float tm=wlEnv.z*0.035;
    float c1=texture2D(wlNoise,cu+vec2(tm,-tm*0.7)).g, c2=texture2D(wlNoise,cu*1.31+vec2(-tm*0.8,tm)).g;
    float net=1.0-abs(c1-c2)*7.0; net=max(net,0.0); net*=net;
    surfaceAlbedo*=mix(vec3(1.0),exp(-vec3(0.62,0.12,0.09)*dp*1.7)*(0.86+0.75*net*smoothstep(0.02,0.4,dp)*exp(-dp*0.35)),under);
    metallicRoughness.g=mix(metallicRoughness.g,1.0,under);
  }
}
#endif`;

interface Lit {
  l: Light8;
  t: number;
  due: number;
}
const lit = new WeakMap<AbstractMesh, Lit>();
const want: Light8 = new Float32Array(8);
/** The light where a mesh is, taken up over a few tenths of a second (doors, corners of houses). */
function lightOf(m: AbstractMesh, place: PlaceLight): Light8 {
  const now = worldLight.time;
  let s = lit.get(m);
  if (s && s.t === now) return s.l;
  const fresh = !s || now - s.t > 0.5 || now < s.t;
  if (!s) lit.set(m, (s = { l: new Float32Array(8), t: now, due: 0 }));
  // the gun in the player's hands and things drawn many times over take the camera's light
  const mine = m.renderingGroupId === 1 || (m as Mesh).hasInstances, e = worldLight.eye, c = m.getBoundingInfo().boundingSphere.centerWorld;
  if (mine) place.at(e[0], e[1] - 0.2, e[2], want);
  else place.at(c.x, c.y, c.z, want);
  const k = fresh ? 1 : 1 - Math.exp((s.t - now) * 9);
  for (let i = 0; i < 8; i++) s.l[i]! += (want[i]! - s.l[i]!) * k;
  s.t = now;
  return s.l;
}

/** Gives the copies of a mesh room for a light of their own each. That is another shader, so it is done before the first copy is drawn. */
export function copiesCarryLight(src: Mesh): void {
  if (src.instancedBuffers?.wlI0) return;
  for (const k of ['wlI0', 'wlI1']) {
    src.registerInstancedBuffer(k, 4);
    src.instancedBuffers[k] = new Vector4(0.8, 0.8, 0.8, 1);
    for (const i of src.instances) i.instancedBuffers[k] = new Vector4(0.8, 0.8, 0.8, 1);
  }
  for (const s of src.subMeshes ?? []) worldPlugin(s.getMaterial()!)?.markAllDefinesAsDirty();
}

/**
 * Hands an instance the light of a place (terrain maps; on arenas the shader reads the probes by
 * itself). All instances of one source are drawn at once, so each has to bring its own.
 */
export function carryLight(inst: InstancedMesh, x: number, y: number, z: number, light?: Light8): void {
  const place = worldLight.place, src = inst.sourceMesh;
  if (!place && !src.instancedBuffers?.wlI0) return;
  copiesCarryLight(src);
  const l = light ?? (place ? place.at(x, y, z, want) : want);
  const a = (inst.instancedBuffers.wlI0 ??= new Vector4()) as Vector4, b = (inst.instancedBuffers.wlI1 ??= new Vector4()) as Vector4;
  a.set(l[0]!, l[1]!, l[2]!, l[3]!);
  b.set(l[4]!, l[5]!, l[6]!, l[7]!);
}

let installed = false;
/** From now on every PBR material of the game gets the plugin. */
export function installWorldLight(): void {
  if (installed) return;
  installed = true;
  RegisterMaterialPlugin('WorldLight', (m: Material) => (m instanceof PBRMaterial ? new WorldPlugin(m) : null));
}
export function uninstallWorldLight(): void {
  UnregisterMaterialPlugin('WorldLight');
  installed = false;
}

export const worldPlugin = (m: Material): WorldPlugin | null => (m.pluginManager?.getPlugin('WorldLight') as WorldPlugin | null) ?? null;

/** Shaders depend on what is loaded: call after the light picture, the probes or the weather's wetness change. */
export function refreshWorldLight(scene: Scene): void {
  for (const m of scene.materials) worldPlugin(m)?.markAllDefinesAsDirty();
}

/** CPU copy of the probes, for things that need the light as a number (particles, exposure). */
export class ProbeVolume {
  readonly data: Uint8Array;
  constructor(readonly grid: ProbeGrid, rgb: Uint8ClampedArray, stride: number, width: number, readonly range: number) {
    // the picture holds rows of nx texels, one below the other: 7 blocks (6 sides, reach of the sun)
    const { nx, ny, nz } = grid, n = nx * ny * nz, out = new Uint8Array(n * 6 * 4);
    const perRow = Math.floor(width / nx);
    const at = (row: number, x: number, c: number) => rgb[(Math.floor(row / perRow) * width + (row % perRow) * nx + x) * stride + c]!;
    for (let k = 0; k < 6; k++)
      for (let z = 0; z < nz; z++)
        for (let y = 0; y < ny; y++)
          for (let x = 0; x < nx; x++) {
            const row = (k * nz + z) * ny + y, o = (((k * nz + z) * ny + y) * nx + x) * 4;
            out[o] = at(row, x, 0);
            out[o + 1] = at(row, x, 1);
            out[o + 2] = at(row, x, 2);
            out[o + 3] = at((6 * nz + z) * ny + y, x, 0);
          }
    this.data = out;
  }

  texture(scene: Scene): RawTexture3D {
    const { nx, ny, nz } = this.grid;
    const t = new RawTexture3D(this.data, nx, ny, nz * 6, Constants.TEXTUREFORMAT_RGBA, scene, false, false, Texture.BILINEAR_SAMPLINGMODE);
    t.wrapU = t.wrapV = t.wrapR = Texture.CLAMP_ADDRESSMODE;
    return t;
  }

  /** Light from one side (k) at a place, trilinear. */
  private side(p: Vector3, k: number, out: V3, w: number): void {
    const g = this.grid;
    const fx = Math.min(g.nx - 1.001, Math.max(0, (p.x - g.x) / g.cell)), fy = Math.min(g.ny - 1.001, Math.max(0, (p.y - g.y) / g.cellY)), fz = Math.min(g.nz - 1.001, Math.max(0, (p.z - g.z) / g.cell));
    const x = Math.floor(fx), y = Math.floor(fy), z = Math.floor(fz);
    for (let i = 0; i < 8; i++) {
      const a = i & 1, b = (i >> 1) & 1, c = i >> 2;
      const f = (a ? fx - x : 1 - fx + x) * (b ? fy - y : 1 - fy + y) * (c ? fz - z : 1 - fz + z) * w;
      if (f <= 0) continue;
      const o = (((k * g.nz + z + c) * g.ny + y + b) * g.nx + x + a) * 4;
      for (let j = 0; j < 3; j++) {
        const v = this.data[o + j]! / 255;
        out[j]! += v * v * v * this.range * f;
      }
    }
  }

  /** Mean light from all sides. */
  mean(p: Vector3): V3 {
    const out: V3 = [0, 0, 0];
    for (let k = 0; k < 6; k++) this.side(p, k, out, 1 / 6);
    return out;
  }
  up(p: Vector3): V3 {
    const out: V3 = [0, 0, 0];
    this.side(p, 2, out, 1);
    return out;
  }
}
