import {
  Constants,
  Color3,
  Color4,
  DirectionalLight,
  Effect,
  CubeTexture,
  ColorCurves,
  Mesh,
  MeshBuilder,
  RawTexture,
  PBRMaterial,
  ShaderMaterial,
  ShadowGenerator,
  TransformNode,
  Vector3,
  Vector4,
  VertexData,
  type Camera,
  type Scene,
  Texture,
  type AbstractMesh,
} from './babylon';
import { Wind } from './world/wind';
import type { MapDef, MapVariant } from '@frontline/game-core';
import { FileLost, getBytes } from '../core/files';
import { pictures } from './pictures/pictures';
import type { QualityProfile } from './quality';
import type { TerrainRenderer } from './terrainRenderer';
import { CityView } from './world/cityView';
import { HAZE_RING, hazeAt, hazeGlsl } from './world/haze';
import { LightAssets } from './world/lightAssets';
import { skyFor, type SkyInfo } from './world/look';
import { NIGHT_UNIFORMS, nightGlsl } from './world/nightSky';
import { Rain } from './world/rain';
import { SWELL } from './world/sea';
import type { ShoreView } from './world/shore';
import { refreshWorldLight, worldLight } from './world/worldLight';

Effect.ShadersStore['skyVertexShader'] = `
precision highp float;
attribute vec3 position;
uniform mat4 worldViewProjection;
varying vec3 vDir;
void main(){ vDir = position; gl_Position = worldViewProjection * vec4(position,1.0); gl_Position.z = gl_Position.w * 0.99999; }`;

// a photographed sky: value = (radiance / range)^(1/2.2), 7 degrees below the horizon up to the zenith.
// The clouds drift by a slow warp along the wind, two takes of it cross-faded.
Effect.ShadersStore['skyFragmentShader'] = `
precision highp float;
varying vec3 vDir;
uniform sampler2D pano;
uniform vec4 info; // range, lowest elevation (rad), drift, time
${hazeGlsl('haze', 'haze', 'hazeSun', 'vec3')}
${nightGlsl}
uniform vec3 sunDir; uniform float flash; uniform vec3 flare; uniform float hazeBand;
#ifdef WALL
// a front of dust that comes over the horizon: from where, how high it stands there, how clearly one sees it; its colour
uniform vec4 wall; uniform vec3 wallCol;
float wh(vec2 p){ return fract(sin(dot(p, vec2(41.3, 289.1))) * 4375.85); }
float wn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(wh(i), wh(i + vec2(1.0, 0.0)), f.x), mix(wh(i + vec2(0.0, 1.0)), wh(i + vec2(1.0, 1.0)), f.x), f.y); }
float wb(vec2 p){ return 0.5 * wn(p) + 0.28 * wn(p * 2.1 + 3.7) + 0.14 * wn(p * 4.3 + 1.9) + 0.08 * wn(p * 8.7); }
vec3 walled(vec3 d, vec3 col){
  float a = dot(normalize(d.xz + vec2(1e-4)), wall.xy), side = acos(clamp(a, -1.0, 1.0)) * sign(d.x * wall.y - d.z * wall.x);
  float reach = wall.z * smoothstep(-0.35, 0.8, a), rel = max(d.y, 0.0) / max(length(d.xz), 0.05) / max(reach, 1e-3);
  float big = wb(vec2(side * 3.2, rel * 1.3 - info.w * 0.05)), top = 0.62 + 0.62 * big, in1 = 1.0 - smoothstep(top - 0.09, top + 0.03, rel);
  // billows: lit from above and from the sun's side, dark in their folds and near the ground
  vec2 q = vec2(side * 7.0, rel * 3.4 - info.w * 0.11);
  float b = wb(q), up = b - wb(q + vec2(0.0, 0.35));
  float shade = (0.5 + 0.5 * smoothstep(0.0, 1.0, rel)) * (0.8 + 1.15 * up + 0.28 * (b - 0.5));
  return mix(col, wallCol * max(shade, 0.12), in1 * wall.w * smoothstep(0.0, 0.02, reach));
}
#endif
vec3 shot(vec3 d){
  float el = asin(clamp(d.y, -1.0, 1.0));
  vec2 uv = vec2(atan(d.x, d.z) * 0.15915494 + 0.5, clamp((el - info.y) / (1.5707963 - info.y), 0.002, 0.998));
  vec3 c = textureLod(pano, uv, 0.0).rgb;
  return pow(c, vec3(2.2)) * info.x;
}
void main(){
  vec3 d = normalize(vDir);
  vec3 col;
  if (info.z > 0.0 && d.y > 0.0) {
    float k = info.w * 0.012 * info.z;
    float a = fract(k), b = fract(k + 0.5);
    vec3 w = vec3(0.055, 0.0, 0.025) * smoothstep(0.02, 0.5, d.y);
    // the sun and its glow stay where they are
    w *= 1.0 - smoothstep(0.86, 0.99, dot(d, sunDir));
    col = mix(shot(normalize(d + w * (a - 0.5))), shot(normalize(d + w * (b - 0.5))), abs(a * 2.0 - 1.0));
  } else col = shot(d);
#ifdef NIGHT
  col = nightAt(d, col, sunDir);
#endif
  col += vec3(0.75, 0.82, 1.0) * flash * (0.35 + dot(col, vec3(0.6)));
  // a flare lights the haze over the sea and the bellies of the clouds
  col += flare * (0.25 + 0.75 * exp(-max(d.y, 0.0) * 5.0)) * (0.5 + min(dot(col, vec3(4.0)), 1.0));
#ifdef WALL
  if (wall.w > 0.0) col = walled(d, col);
#endif
  col = mix(col, hazeAt(d, sunDir), (1.0 - smoothstep(0.0, hazeBand, d.y)) * 0.92);
  gl_FragColor = vec4(min(col, vec3(40.0)), 1.0);
}`;

Effect.ShadersStore['waterVertexShader'] = `
precision highp float;
attribute vec3 position;
uniform mat4 world; uniform mat4 viewProjection; uniform float time; uniform float waves; uniform vec3 cameraPos; uniform vec4 crest;
#ifdef CLEAR
uniform sampler2D depthSampler; uniform vec4 depthRect;
// how high the ground lies; it falls away beyond the end of its picture
float bedAt(vec2 at){
  vec2 uv = (at - depthRect.xy) / depthRect.zw;
  return mix(textureLod(depthSampler, clamp(uv, 0.0, 1.0), 0.0).r, -14.0, smoothstep(0.0, 16.0, length(max(abs(uv - 0.5) - 0.5, 0.0) * depthRect.zw)));
}
#endif
varying vec3 vPos; varying float vWave;
void main(){
  vec4 wp = world * vec4(position,1.0);
  float w = sin(wp.x*0.11 + time*0.9)*${SWELL.waves[0].toFixed(2)} + sin(wp.z*0.07 + time*0.6 + wp.x*0.03)*${SWELL.waves[1].toFixed(2)} + sin((wp.x+wp.z)*0.21 + time*1.7)*${SWELL.waves[2].toFixed(2)};
  // far away the grid is coarse: flatten the swell there instead of letting it alias
  w *= 1.0 - smoothstep(450.0, 900.0, length(wp.xz - cameraPos.xz));
#ifdef CLEAR
  // behind the reef the sea hardly moves
  w *= mix(0.07, 1.0, smoothstep(1.6, 4.4, wp.y - bedAt(wp.xz)));
#endif
  wp.y += w * waves;
  // the one that breaks over the bow (crest: where, how high, how long, how far it has the ship beside it)
  float c = (wp.x - crest.x) / crest.z, beside = 1.0 - smoothstep(16.0, 40.0, abs(wp.z));
  float rise = crest.y * exp(-c * c) * (1.0 - smoothstep(120.0, 420.0, abs(wp.z))) * mix(1.0, 0.45, beside * (1.0 - smoothstep(84.0, 100.0, wp.x)));
  wp.y += rise;
  // white along its top
  w += rise * 0.42;
  vWave = w; vPos = wp.xyz;
  gl_Position = viewProjection * wp;
}`;

Effect.ShadersStore['waterFragmentShader'] = `
precision highp float;
varying vec3 vPos; varying float vWave;
uniform vec3 cameraPos; uniform vec3 deep; uniform vec3 shallow; uniform vec3 sunCol; uniform vec3 sunDir; uniform vec3 amb;
${hazeGlsl('haze', 'haze', 'hazeSun', 'vec3')}
uniform float time; uniform float fogDensity; uniform float hazeHeight; uniform float flash; uniform float waves; uniform vec4 shipBox; uniform float envLevel;
uniform sampler2D normalSampler; uniform samplerCube envSampler;
uniform sampler2D depthSampler; uniform vec4 depthRect; uniform float depthOn; uniform vec3 lagoon;
#ifdef CLEAR
// how high the ground lies; it falls away beyond the end of its picture
float bedAt(vec2 at){
  vec2 uv = (at - depthRect.xy) / depthRect.zw;
  return mix(textureLod(depthSampler, clamp(uv, 0.0, 1.0), 0.0).r, -14.0, smoothstep(0.0, 16.0, length(max(abs(uv - 0.5) - 0.5, 0.0) * depthRect.zw)));
}
uniform sampler2D roofSampler; uniform vec4 roofRect; uniform vec4 roofSpan;
#endif
#ifdef DRY
uniform vec4 dry;
#endif
#ifdef LEGS
uniform vec4 legs;
#endif
void main(){
#ifdef DRY
  // a storm swell reaches higher than the floor of a ship's hold
  if (all(greaterThan(vPos.xz, dry.xy)) && all(lessThan(vPos.xz, dry.zw))) discard;
#endif
  float dist = length(cameraPos - vPos);
#ifdef CLEAR
  float bed = bedAt(vPos.xz);
  float murmur = texture2D(normalSampler, vPos.xz * 0.06 + time * 0.012).x;
  // it laps up the sand and runs back
  float depth = vPos.y - bed + 0.035 * sin(time * 0.95 + murmur * 9.0) - 0.02;
  if (depth < 0.0) discard;
#endif
  vec2 uv1 = vPos.xz * 0.045 + vec2(time*0.012, time*0.008);
  vec2 uv2 = vPos.xz * 0.11 + vec2(-time*0.02, time*0.015);
  vec2 uv3 = vPos.xz * 0.013 + vec2(time*0.004, -time*0.003);
  vec3 n1 = texture2D(normalSampler, uv1).xyz*2.0-1.0;
  vec3 n2 = texture2D(normalSampler, uv2).xyz*2.0-1.0;
  vec3 n3 = texture2D(normalSampler, uv3).xyz*2.0-1.0;
  // far ripples are smaller than a pixel: they turn into roughness instead of glitter
  float farK = smoothstep(20.0, 420.0, dist);
  vec2 slope = (n1.xy + n2.xy) * (1.0 - farK * 0.82) + n3.xy * 0.8;
  vec3 nrm = normalize(vec3(slope.x, 2.6 / (0.55 + waves), slope.y));
  vec3 v = (cameraPos - vPos) / max(dist, 0.001);
  float nv = max(dot(nrm, v), 0.0);
  float fres = 0.02 + 0.98 * pow(1.0 - nv, 5.0) * (1.0 - farK * 0.35 * min(waves, 1.0));
  vec3 r = reflect(-v, nrm); r.y = abs(r.y) + 0.02;
  vec3 env = min(textureLod(envSampler, normalize(r), 1.0 + farK * 2.5).rgb * envLevel, vec3(8.0));
  // light that went into the water and came back out
  vec3 body = mix(deep, shallow, clamp(vWave*0.3+0.35, 0.0, 1.0)) * amb * 1.6;
#ifndef CLEAR
  float depth = mix(40.0, texture2D(depthSampler, clamp((vPos.xz - depthRect.xy) / depthRect.zw, 0.0, 1.0)).r * 16.0, depthOn);
#endif
  float shallowK = 1.0 - smoothstep(0.3, 9.0, depth);
  body = mix(body, lagoon * amb, shallowK * 0.8 * depthOn);
#ifdef CLEAR
  // decks, piles and walls stand in the way of the mirrored sky
  float free = 1.0;
  for (int i = 0; i < 4; i++) {
    vec3 q = vPos + r * (i == 0 ? 0.5 : (i == 1 ? 1.6 : (i == 2 ? 4.2 : 10.0)));
    vec2 ruv = (q.xz - roofRect.xy) * roofRect.zw;
    if (all(greaterThan(ruv, vec2(0.0))) && all(lessThan(ruv, vec2(1.0)))) free *= 1.0 - smoothstep(0.0, 0.5, texture2D(roofSampler, ruv).r * roofSpan.y + roofSpan.x - q.y);
  }
  vec3 stand = vPos + vec3(0.0, 0.4, 0.0);
  float shade = 1.0 - smoothstep(0.0, 0.6, texture2D(roofSampler, clamp((vPos.xz - roofRect.xy) * roofRect.zw, 0.0, 1.0)).r * roofSpan.y + roofSpan.x - stand.y);
  env = mix(lagoon * amb * 0.35, env, free);
  // how much of the bed comes through, and what the water itself sends back
  float way = depth * (1.0 + 1.0 / max(v.y, 0.22)) * 0.5;
  vec3 through = exp(-vec3(0.42, 0.13, 0.10) * way);
  float clearK = dot(through, vec3(0.25, 0.45, 0.3));
  float sunk = mix(0.45, 1.0, shade);
  body = mix(lagoon, deep, smoothstep(1.6, 5.5, depth)) * (amb + sunCol * 0.3 * max(sunDir.y, 0.0) * shade) * sunk * (1.0 - clearK);
  float rim = smoothstep(0.0, 0.07, depth);
  fres *= rim;
  vec3 col = body * (1.0 - fres) + env * fres;
  float solid = 1.0 - clearK * (1.0 - fres);
#else
  vec3 col = mix(body, env, fres * (1.0 - shallowK * 0.35));
#endif
  vec3 hdir = normalize(sunDir + v);
  float gl = pow(max(dot(nrm, hdir), 0.0), mix(420.0, 90.0, farK));
#ifdef CLEAR
  gl *= shade * rim;
#endif
  col += sunCol * gl * mix(3.4, 1.0, farK) * (0.06 + fres);
  col += vec3(0.7,0.78,0.95) * flash * (fres * 0.7 + 0.03);
  // foam where the hull meets the water
#ifdef LEGS
  // (four legs on either side, folded into one)
  vec2 q = abs(vec2(abs(abs(vPos.x) - legs.x) - legs.y, abs(vPos.z) - legs.z)) - legs.w;
#else
  vec2 q = abs(vPos.xz - shipBox.xy) - shipBox.zw;
#endif
  float dShip = length(max(q, 0.0)) + min(max(q.x,q.y),0.0);
  float foamN = texture2D(normalSampler, vPos.xz*0.3 + time*0.05).x;
  vec3 foamCol = (amb + sunCol * 0.32 * max(sunDir.y, 0.0)) * 0.72;
  float foam = (1.0 - smoothstep(0.0, 3.5, dShip)) * smoothstep(0.35, 0.75, foamN + vWave*0.15);
  // white caps in rough weather
  float caps = smoothstep(0.62, 0.9, texture2D(normalSampler, vPos.xz*0.06 + time*0.02).x + vWave*0.22) * smoothstep(0.55, 0.95, waves) * (1.0 - farK * 0.6);
  col = mix(col, foamCol, max(foam * 0.6, caps * 0.35));
  // a thin broken line of surf at the waterline, not a white band over the whole shelf
#ifndef CLEAR
  float surf = (1.0 - smoothstep(0.02, 0.45, depth)) * smoothstep(0.5, 0.85, foamN + 0.2 * sin(time * 1.3 - depth * 9.0) + vWave * 0.15);
  col = mix(col, foamCol, surf * 0.6 * depthOn);
#endif
#ifdef CLEAR
  // a thin line of froth that the last wave left, and white water where the open sea meets the reef
  float froth = (1.0 - smoothstep(0.015, 0.11, depth)) * smoothstep(0.42, 0.72, foamN) * 0.75;
  float brk = smoothstep(4.0, 2.6, depth) * smoothstep(1.2, 2.2, depth) * smoothstep(0.5, 0.8, foamN * 0.6 + 0.5 * sin(time * 0.55 + vPos.x * 0.28 + murmur * 6.0)) * 0.7;
  float white = clamp(max(froth, brk), 0.0, 1.0);
  col = mix(col, foamCol * mix(0.5, 1.0, shade), white);
  solid = mix(solid, 1.0, white);
#endif
  float h0 = max(cameraPos.y, 0.0) / hazeHeight;
  float mean = h0 < 0.01 ? 1.0 : (1.0 - exp(-h0)) / h0;
  float f = 1.0 - exp(-pow(dist * fogDensity * mean, 1.35));
#ifdef CLEAR
  gl_FragColor = vec4(mix(col, hazeAt(-v, sunDir), f), mix(solid, 1.0, f));
#else
  gl_FragColor = vec4(mix(col, hazeAt(-v, sunDir), f), 1.0);
#endif
}`;

/** What a flare gives open ground at its brightest (open white ground under the sky by day: 1). */
const FLARE_POWER = 1.5;

/** The colour of dust in the air, as bright as white (linear). */
const DUST_TINT = [1.3, 0.94, 0.55] as const;

export class Atmosphere {
  readonly moon: DirectionalLight;
  shadows: ShadowGenerator | null = null;
  private sky: Mesh;
  private skyMat: ShaderMaterial;
  private water: Mesh | null = null;
  private ground: Mesh | null = null;
  private land = false;
  private waterMat: ShaderMaterial | null = null;
  /** Terrain maps: a sea out to the horizon (fine near the camera, coarse far out). */
  private openSea: Mesh | null = null;
  /** Lakes, the river and pools: the same water, calmer. */
  private inlandMat: ShaderMaterial | null = null;
  private waterNormal!: Texture;
  private noDepth: RawTexture | null = null;
  /** How a ship in heavy weather leans (rad, + towards +z), and the wave that comes for it (world/surge.ts); null: the sea just moves. */
  lean: number | null = null;
  /** How much of the rolling is shown: whoever wants a steady picture gets a third of it. */
  steady = 1;
  readonly crest = new Vector4(0, 0, 1, 0);
  /** Horizon rocking (the ship maps only). */
  private rock = 1;
  /** Photographed sky and the light it gives, per weather; the old one stays until the new one is there. */
  private pano: Texture | null = null;
  private env: CubeTexture | null = null;
  private wanted = '';
  readonly light: LightAssets;
  /** Numbers of the current sky and its art direction. */
  info!: SkyInfo;
  /** A flare over the map: it takes the place of the moon as long as it burns. */
  flare: { dir: Vector3; k: number; color: Color3 } | null = null;
  private lit = false;
  private eye = 1;
  private horizon = new TransformNode('horizon');
  private rain: Rain;
  private time = 0;
  private flash = 0;
  private nextLightning = 6;
  variant!: MapVariant;
  onThunder: ((delay: number, power: number) => void) | null = null;
  indoor = false;

  /** `expose` takes how bright the picture is to be. */
  constructor(private scene: Scene, private q: QualityProfile, private map: MapDef, waterNormal: Texture, private base: string, private readonly expose: (v: number) => void) {
    this.light = new LightAssets(scene, base, q.family === 'mobile');
    worldLight.shadows = q.shadows > 0;
    worldLight.lite = q.family === 'mobile' && q.shadows === 0;
    worldLight.torches = q.maxLights <= 3 ? 2 : q.maxLights <= 6 ? 3 : 4;
    this.moon = new DirectionalLight('moon', new Vector3(-0.4, -1, 0.3), scene);
    // always the first light in every shader: only the sun is dimmed by the baked shade
    this.moon.renderPriority = 10;
    this.moon.position = new Vector3(40, 80, -30);
    this.sky = MeshBuilder.CreateSphere('sky', { diameter: 3000, segments: 24, sideOrientation: Mesh.BACKSIDE }, scene);
    this.sky.infiniteDistance = true;
    this.sky.isPickable = false;
    this.sky.parent = this.horizon;
    this.skyMat = new ShaderMaterial('skyMat', scene, { vertex: 'sky', fragment: 'sky' }, {
      attributes: ['position'],
      uniforms: ['worldViewProjection', 'info', 'haze', ...HAZE_RING.map((k) => `haze${k}`), 'hazeSun', 'sunDir', 'flash', 'flare', 'hazeBand', 'wall', 'wallCol', ...NIGHT_UNIFORMS],
      samplers: ['pano'],
    });
    this.skyMat.backFaceCulling = false;
    this.skyMat.disableDepthWrite = true;
    this.sky.material = this.skyMat;
    this.sky.applyFog = false;
    this.sky.setEnabled(false);

    {
      const sub = q.waterDetail >= 2 ? 160 : q.waterDetail >= 1 ? 96 : 32;
      this.water = MeshBuilder.CreateGround('water', { width: 1600, height: 1600, subdivisions: sub }, scene);
      this.water.position.y = map.waterY;
      this.water.isPickable = false;
      this.water.parent = this.horizon;
      this.waterNormal = waterNormal;
      this.waterMat = this.makeWaterMat('waterMat');
      this.water.material = this.waterMat;
    }
    this.rain = new Rain(this.scene, this.q);
    this.applyEnv(map);
  }

  private makeWaterMat(name: string): ShaderMaterial {
    const m = new ShaderMaterial(name, this.scene, { vertex: 'water', fragment: 'water' }, {
      attributes: ['position'],
      uniforms: ['world', 'viewProjection', 'time', 'waves', 'crest', 'cameraPos', 'deep', 'shallow', 'sunCol', 'sunDir', 'haze', ...HAZE_RING.map((k) => `haze${k}`), 'hazeSun', 'amb', 'fogDensity', 'hazeHeight', 'envLevel', 'flash', 'shipBox', 'dry', 'legs', 'depthRect', 'depthOn', 'lagoon', 'roofRect', 'roofSpan'],
      samplers: ['normalSampler', 'envSampler', 'depthSampler', 'roofSampler'],
    });
    m.setTexture('normalSampler', this.waterNormal);
    if (this.env) m.setTexture('envSampler', this.env);
    if (!this.noDepth) this.noDepth = RawTexture.CreateLuminanceTexture(new Uint8Array([255]), 1, 1, this.scene);
    m.setTexture('depthSampler', this.noDepth);
    m.setVector4('depthRect', new Vector4(0, 0, 1, 1));
    m.setFloat('depthOn', 0);
    m.setVector4('crest', this.crest);
    m.setVector4('shipBox', new Vector4(1e6, 0, 1, 1));
    m.setColor3('lagoon', new Color3(0.1, 0.42, 0.42));
    return m;
  }

  /** Water meshes of every kind that are drawn with the water shader. */
  private get waterMats(): ShaderMaterial[] {
    return [this.waterMat, this.inlandMat].filter((m): m is ShaderMaterial => !!m);
  }

  /**
   * Sea grid for terrain maps: 8 km across, vertices 6 m apart at the centre and far apart at the
   * rim (the swell fades out before the spacing gets coarse), centred under the camera.
   */
  private buildOpenSea(): Mesh {
    const n = this.q.waterDetail >= 2 ? 180 : 120;
    const f = (t: number) => Math.sign(t) * 4000 * (0.14 * Math.abs(t) + 0.86 * Math.pow(Math.abs(t), 4));
    const pos: number[] = [], idx: number[] = [];
    for (let j = 0; j <= n; j++)
      for (let i = 0; i <= n; i++) pos.push(f((i / n) * 2 - 1), 0, f((j / n) * 2 - 1));
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++) {
        const a = j * (n + 1) + i, b = a + 1, c = a + n + 1, d = c + 1;
        idx.push(a, d, c, a, b, d);
      }
    const mesh = new Mesh('openSea', this.scene);
    const vd = new VertexData();
    vd.positions = pos;
    vd.indices = idx;
    vd.applyToMesh(mesh, false);
    mesh.isPickable = false;
    mesh.parent = this.horizon;
    mesh.material = this.waterMat;
    mesh.alwaysSelectAsActiveMesh = true;
    return mesh;
  }

  /** Terrain maps: depth map for shallows and shore foam, and the inland water's material. */
  useTerrain(tr: TerrainRenderer | null): void {
    if (tr?.depthTex) {
      if (!this.inlandMat) {
        this.inlandMat = this.makeWaterMat('inlandWaterMat');
        if (this.info) this.applySky();
      }
      for (const m of this.waterMats) {
        m.setTexture('depthSampler', tr.depthTex);
        m.setVector4('depthRect', tr.depthRect);
        m.setFloat('depthOn', 1);
      }
      for (const w of tr.water) w.material = this.inlandMat;
    } else {
      for (const m of this.waterMats) {
        m.setTexture('depthSampler', this.noDepth!);
        m.setFloat('depthOn', 0);
      }
    }
  }

  /** Maps with a beach: the sea is clear, comes and goes, and knows how deep it is. */
  useShore(sh: ShoreView | null): void {
    this.shore = sh;
    const m = this.waterMat, w = worldLight;
    if (!m || !this.water) return;
    m.setDefine('CLEAR', !!sh);
    this.water.alphaIndex = sh ? 1 : Number.MAX_VALUE;
    m.alphaMode = Constants.ALPHA_PREMULTIPLIED;
    m.alpha = sh ? 0.999 : 1;
    if (!sh) return;
    m.setTexture('depthSampler', sh.heights);
    m.setVector4('depthRect', sh.rect);
    m.setColor3('lagoon', new Color3(0.035, 0.36, 0.4));
    if (w.roof) m.setTexture('roofSampler', w.roof);
    m.setVector4('roofRect', new Vector4(...w.roofRect));
    m.setVector4('roofSpan', new Vector4(w.roofSpan[0], w.roofSpan[1], 0, 0));
  }
  private shore: ShoreView | null = null;

  /** Land maps: no ocean, a far ground plane under the map's own ground slab. */
  private applyEnv(map: MapDef): void {
    const land = map.env === 'land' && !map.ground;
    const island = map.env === 'island';
    const high = map.around === 'heights';
    this.rock = !land && !island && !map.legs && !map.ground ? 1 : 0;
    this.city?.dispose();
    // (it stands by the towers and not by the eye: no child of the sky)
    this.city = high ? new CityView(this.scene, null) : null;
    this.lean = null;
    this.crest.set(0, 0, 1, 0);
    if (island && !this.openSea && this.waterMat) this.openSea = this.buildOpenSea();
    this.openSea?.setEnabled(island);
    if (this.openSea) this.openSea.position.y = map.waterY;
    if (this.water && this.waterMat) {
      this.water.setEnabled(!land && !island);
      this.water.position.y = map.waterY;
      const b = map.bounds;
      this.waterMat.setDefine('DRY', !!map.dry);
      if (map.dry) this.waterMat.setVector4('dry', new Vector4(map.dry.x0, map.dry.z0, map.dry.x1, map.dry.z1));
      this.waterMat.setDefine('LEGS', !!map.legs);
      if (map.legs) this.waterMat.setVector4('legs', new Vector4(map.legs.x, map.legs.dx, map.legs.z, map.legs.half));
      this.waterMat.setVector4('shipBox', island || map.ground ? new Vector4(1e6, 0, 1, 1) : new Vector4((b.min.x + b.max.x) / 2 + 3, 0, (b.max.x - b.min.x) / 2 - 6, 12.6));
    }
    // (high over a town the town itself is the ground)
    const plain = land && map.around !== 'heights';
    if (plain) {
      this.ground?.dispose(false, true);
      this.ground = this.farGround(map);
    }
    this.ground?.setEnabled(plain);
    this.land = land;
  }

  /**
   * Plain ground from the edge of the map's own floor to the horizon. It leaves the map itself free:
   * a plane a few centimetres under the whole floor shows through it wherever depth is too coarse.
   */
  private farGround(map: MapDef): Mesh {
    let x0 = 0, x1 = 0, z0 = 0, z1 = 0;
    for (const b of map.boxes)
      if ((b.far || !b.noCollide) && Math.abs(b.max.y) < 0.16 && (b.max.x - b.min.x) * (b.max.z - b.min.z) > 100) (x0 = Math.min(x0, b.min.x)), (x1 = Math.max(x1, b.max.x)), (z0 = Math.min(z0, b.min.z)), (z1 = Math.max(z1, b.max.z));
    const pos: number[] = [], idx: number[] = [], nor: number[] = [], n = 8, out = [-1, 8, 30, 100, 320, 1200];
    for (const d of out)
      for (let side = 0; side < 4; side++)
        for (let i = 0; i < n; i++) {
          const t = i / n, [a, b, c, e] = [x0 - d, x1 + d, z0 - d, z1 + d];
          const [x, z] = side === 0 ? [a + (b - a) * t, c] : side === 1 ? [b, c + (e - c) * t] : side === 2 ? [b - (b - a) * t, e] : [a, e - (e - c) * t];
          pos.push(x!, -0.02, z!);
          nor.push(0, 1, 0);
        }
    const ring = n * 4;
    for (let k = 0; k < out.length - 1; k++)
      for (let i = 0; i < ring; i++) {
        const a = k * ring + i, b = k * ring + ((i + 1) % ring);
        idx.push(a, b, b + ring, a, b + ring, a + ring);
      }
    const g = new Mesh('farGround', this.scene), v = new VertexData();
    v.positions = pos;
    v.normals = nor;
    v.indices = idx;
    v.applyToMesh(g);
    g.isPickable = false;
    const gm = new PBRMaterial('farGroundMat', this.scene);
    gm.albedoColor = new Color3(0.14, 0.115, 0.088);
    gm.metallic = 0;
    gm.roughness = 0.95;
    gm.backFaceCulling = false;
    g.material = gm;
    g.receiveShadows = true;
    return g;
  }

  /** Shadow box: around the ship on Blackwater, following the camera on a terrain map. */
  private shadowFrame(): void {
    if (!this.shadows) return;
    const m = this.moon;
    if (this.map.terrain) {
      m.orthoLeft = m.orthoBottom = -75;
      m.orthoRight = m.orthoTop = 75;
      m.shadowMaxZ = 420;
    } else {
      m.orthoLeft = -95;
      m.orthoRight = 95;
      m.orthoTop = 40;
      m.orthoBottom = -40;
      m.shadowMaxZ = 260;
    }
  }

  /** After Stage.loadMap: re-target ocean/ground and the shadow caster list. */
  setMap(map: MapDef, casters: () => AbstractMesh[]): void {
    this.map = map;
    this.applyEnv(map);
    this.shadowFrame();
    const sm = this.shadows?.getShadowMap();
    if (this.shadows && sm) {
      sm.renderList = [];
      for (const m of casters()) this.shadows.addShadowCaster(m, false);
    }
  }

  enableShadows(casters: () => AbstractMesh[]): void {
    if (!this.q.shadows) return;
    const sg = new ShadowGenerator(this.q.shadows, this.moon);
    sg.usePercentageCloserFiltering = true;
    sg.filteringQuality = ShadowGenerator.QUALITY_MEDIUM;
    sg.bias = 0.0008;
    sg.normalBias = 0.02;
    // the shade's own light is baked: a shadow takes all of the sun away
    sg.darkness = 0;
    this.moon.shadowMinZ = 1;
    this.moon.shadowMaxZ = 260;
    this.moon.autoUpdateExtends = false;
    this.moon.orthoLeft = -95;
    this.moon.orthoRight = 95;
    this.moon.orthoTop = 40;
    this.moon.orthoBottom = -40;
    for (const m of casters()) sg.addShadowCaster(m, false);
    // Babylon draws the whole list into the shadow map; on the island that is over a thousand
    // meshes, most of them far outside the lit square around the camera
    const at = new Vector3(), seen: AbstractMesh[] = [];
    sg.getShadowMap()!.getCustomRenderList = (_layer, list) => {
      if (!list) return null;
      const light = sg.getTransformMatrix(), a = light.m;
      const kx = Math.hypot(a[0]!, a[4]!, a[8]!), ky = Math.hypot(a[1]!, a[5]!, a[9]!);
      seen.length = 0;
      for (const m of list) {
        if (!m.isEnabled()) continue;
        const b = m.getBoundingInfo().boundingSphere;
        Vector3.TransformCoordinatesToRef(b.centerWorld, light, at);
        if (Math.abs(at.x) >= 1 + b.radiusWorld * kx || Math.abs(at.y) >= 1 + b.radiusWorld * ky) continue;
        // only what a camera draws gets its joints brought up to date; a shadow falls into the picture also from behind it
        m.skeleton?.prepare();
        seen.push(m);
      }
      return seen;
    };
    this.shadows = sg;
    this.shadowFrame();
  }

  /** Whether the shadow map can draw this mesh, or copies of it. Asking builds the shader. */
  castReady(m: Mesh, copies: boolean): boolean {
    const sg = this.shadows, sm = sg?.getShadowMap();
    if (!sg || !sm) return true;
    const e = this.scene.getEngine(), pass = e.currentRenderPassId;
    e.currentRenderPassId = sm.renderPassId;
    const ok = m.subMeshes.every((s) => sg.isReady(s, copies, false));
    e.currentRenderPassId = pass;
    return ok;
  }

  /** People, and large library models that come and go with the camera: keeps the shadow map's list in step. */
  readonly changeCasters = (add: AbstractMesh[], remove: AbstractMesh[]): void => {
    const sm = this.shadows?.getShadowMap();
    if (!sm?.renderList) return;
    if (remove.length) {
      const gone = new Set<unknown>(remove);
      sm.renderList = sm.renderList.filter((m) => !gone.has(m));
    }
    if (add.length) sm.renderList.push(...add);
  };

  /**
   * Changes the weather. The picture switches when sky and baked light have arrived; resolves then.
   * Fails when the line breaks: the sky that was there stays.
   */
  setVariant(v: MapVariant): Promise<void> {
    this.variant = v;
    const info = skyFor(this.map.id, v.id);
    this.rain.set(v.rain, v.wind, v.snow);
    this.nextLightning = 4 + Math.random() * 6;
    // asked for twice: both wait for the same pictures
    if (this.wanted !== info.id) {
      this.wanted = info.id;
      this.coming = this.fetchSky(info).catch((e) => {
        // asked for once more, it is fetched once more
        if (this.wanted === info.id) this.wanted = '';
        throw e;
      });
    }
    return this.coming;
  }
  private coming: Promise<void> = Promise.resolve();

  private async fetchSky(info: SkyInfo): Promise<void> {
    const dir = `${this.base}assets/sky/${info.id}`, url = `${dir}${this.q.texSize >= 1024 ? '' : '_s'}.webp`;
    const all = await Promise.allSettled([
      (async () => {
        const { texture: t, ready } = pictures.load(this.scene, url, this.q.family === 'mobile' ? 'colour' : null, { exact: true });
        t.gammaSpace = false;
        t.wrapU = Texture.WRAP_ADDRESSMODE;
        t.wrapV = Texture.CLAMP_ADDRESSMODE;
        return ready.catch((e) => {
          t.dispose();
          throw e;
        });
      })(),
      getBytes(`${dir}.env`).then((buffer) => new Promise<CubeTexture>((res, rej) => {
        const t: CubeTexture = new CubeTexture(`${dir}.env`, this.scene, { buffer, prefiltered: true, forcedExtension: '.env', createPolynomials: true, onLoad: () => res(t), onError: (m) => (t.dispose(), rej(new FileLost(`${dir}.env`, m ?? 'load failed', false))) });
        t.gammaSpace = false;
      })),
      this.light.use(info, this.map),
      this.light.ensureNoise(),
    ] as const);
    const [pano, env] = all.map((r) => (r.status === 'fulfilled' ? r.value : null)) as [Texture | null, CubeTexture | null], failed = all.find((r) => r.status === 'rejected');
    if (failed || this.wanted !== info.id) {
      pano?.dispose();
      env?.dispose();
      if (failed && this.wanted === info.id) throw failed.reason;
      return;
    }
    const old = [this.pano, this.env];
    this.pano = pano;
    this.env = env;
    this.info = info;
    this.applySky();
    for (const t of old) t?.dispose();
  }

  /** Lets go of the sky and its light before others are loaded: two of them at once are 150 MB. Nothing may be drawn until `setVariant` is through. */
  free(): void {
    this.wanted = '';
    this.scene.environmentTexture = null;
    for (const t of [this.pano, this.env]) t?.dispose();
    for (const m of [this.skyMat, ...this.waterMats]) for (const k of ['pano', 'envSampler']) m.removeTexture(k);
    this.city?.free();
    this.pano = this.env = null;
    this.light.free();
  }

  /** The town under a map that lies high above it. */
  city: CityView | null = null;

  /** Hands the current sky to every shader. */
  private applySky(): void {
    const s = this.scene, i = this.info, L = i.look, w = worldLight, v = this.variant;
    // what the direction of the sun has on top of the rest of the horizon
    const there = hazeAt(i.ring, i.sunFrom[0], i.sunFrom[2]);
    const glow = there.map((h, k) => Math.max(0, Math.min(i.hazeSun[k]!, i.haze[k]! * 14) - h) * L.glow) as [number, number, number];
    const ring = i.ring.map((c) => new Color3(...c));
    const mist = (m: ShaderMaterial) => {
      m.setColor3('haze', ring[0]!);
      HAZE_RING.forEach((k, j) => m.setColor3(`haze${k}`, ring[j + 1]!));
      m.setColor3('hazeSun', new Color3(...glow));
    };
    w.ring = i.ring;
    w.hazeSun = this.glow = glow;
    w.density = L.haze;
    w.dark = L.night ? 1 : 0;
    w.hazeHeight = L.hazeHeight;
    w.sky = i.open;
    w.sunDir = i.sunFrom;
    w.rain = v.rain;
    const wet = v.rain > 0 ? 0.55 + 0.45 * v.rain : v.id === 'fog_dawn' ? 0.42 : 0;
    const changed = w.wet > 0 !== wet > 0;
    w.wet = wet;
    if (changed) refreshWorldLight(s);
    // anything without the shared haze (particles, additive sprites) uses the engine's fog
    s.fogColor = new Color3(...i.haze);
    s.fogDensity = L.haze * 0.8;
    s.clearColor = new Color4(...i.haze, 1);
    const ip = s.imageProcessingConfiguration;
    ip.contrast = L.contrast;
    const cc = new ColorCurves();
    cc.globalSaturation = L.saturation;
    if (L.shadows) (cc.shadowsHue = L.shadows.hue), (cc.shadowsDensity = L.shadows.density);
    if (L.highlights) (cc.highlightsHue = L.highlights.hue), (cc.highlightsDensity = L.highlights.density);
    ip.colorCurves = cc;
    ip.colorCurvesEnabled = true;
    const top = Math.max(...i.sun);
    this.moon.direction = new Vector3(-i.sunFrom[0], -i.sunFrom[1], -i.sunFrom[2]);
    if (!this.map.terrain) this.moon.position = this.moon.direction.scale(-120);
    this.moon.diffuse = new Color3(i.sun[0] / top, i.sun[1] / top, i.sun[2] / top);
    this.moon.specular = this.moon.diffuse.clone();
    // the engine divides direct light by pi
    this.moon.intensity = top * Math.PI * L.sun;
    if (this.env) {
      this.env.level = 1 / i.level;
      s.environmentTexture = this.env;
    }
    const sm = this.skyMat, sun = new Vector3(...i.sunFrom);
    this.sky.setEnabled(!!this.pano);
    if (this.pano) sm.setTexture('pano', this.pano);
    mist(sm);
    const n = L.night;
    sm.setDefine('NIGHT', !!n);
    if (n) {
      sm.setDefine('AURORA', this.q.family === 'mobile' ? '5' : '12');
      sm.setVector4('nightA', new Vector4(n.stars, n.clouds[0], n.clouds[1], n.meteors));
      sm.setVector3('nightB', new Vector3(n.moon[0], n.moon[1], n.aurora));
      sm.setFloat('clock', 0);
    }
    sm.setVector3('sunDir', sun);
    sm.setFloat('hazeBand', Math.min(0.22, 0.03 + L.haze * 9));
    sm.setFloat('flash', 0);
    if (this.map.around === 'desert') sm.setDefine('WALL', true), sm.setVector4('wall', this.wall), sm.setColor3('wallCol', Color3.Black());
    sm.setColor3('flare', Color3.Black());
    this.lit = false;
    for (const wm of this.waterMats) {
      if (this.env) wm.setTexture('envSampler', this.env);
      wm.setFloat('envLevel', 1 / i.level);
      wm.setColor3('deep', new Color3(...L.water.deep));
      wm.setColor3('shallow', new Color3(...L.water.shallow));
      // the moon's own disc is far brighter than what it gives the ground: that is what lies on the water as its trail
      wm.setColor3('sunCol', new Color3(...i.sun).scale(L.sun * (L.night ? 7 : 1)));
      wm.setVector3('sunDir', sun);
      mist(wm);
      wm.setColor3('amb', new Color3(...i.ambient));
      wm.setFloat('fogDensity', L.haze);
      wm.setFloat('hazeHeight', L.hazeHeight);
      wm.setFloat('waves', wm === this.inlandMat ? v.waves * 0.08 : v.waves);
      wm.setColor3('lagoon', new Color3(0.07, 0.24, 0.23));
    }
    this.city?.light({
      ring, glow: new Color3(...glow), sun, sunCol: new Color3(...i.sun).scale(L.sun), amb: new Color3(...i.ambient), env: this.env, envLevel: 1 / i.level, density: L.haze, night: !!L.night, white: v.id === 'fog_dawn',
    });
    this.setEye(1);
  }

  private setEye(k: number): void {
    this.eye = k;
    this.expose((this.info?.look.exposure ?? 1) * k * (1 - 0.18 * this.dusty));
  }

  /** The eye is already used to the place (spawn, cut to another camera). */
  settleEye(at: Vector3): void {
    this.adaptEye(60, at);
  }

  /** The eye opens in dark rooms and closes again outside, within the weather's limits. */
  private adaptEye(dt: number, at: Vector3): void {
    const v = this.light.mean(at.x, at.y, at.z), L = this.info?.look;
    if (!v || !L) return;
    const [r, g, b] = v;
    const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    const want = Math.min(L.adapt, Math.max(0.92, Math.pow(0.5 / (lum + 0.02), 0.42)));
    const k = this.eye + (want - this.eye) * (1 - Math.exp(-dt * (want > this.eye ? 1.4 : 2.6)));
    if (Math.abs(k - this.eye) > 1e-4) this.setEye(k);
  }

  /** Light that reaches a place, as a number (open ground = about 1). */
  ambient(p: Vector3): Color3 {
    const v = this.light.mean(p.x, p.y, p.z);
    return v ? new Color3(...v) : new Color3(...(this.info?.ambient ?? [0.8, 0.85, 0.9])).scale(0.7);
  }

  /** How rough the sea is in this weather. */
  get waves(): number {
    return this.variant?.waves ?? 0.5;
  }

  private dusty = 0;
  /** What has to be ready before the first dust comes. */
  get sand(): Mesh[] {
    return this.rain.sources;
  }
  /**
   * Dust over a desert map: `k` 0..1 how much of it is here, `rho` how thick it is where the eye is (1/m), and the front as one sees it
   * come: how clearly, and how high it stands over the horizon (its height over its distance).
   */
  dust(k: number, rho: number, seen: number, high: number): void {
    const i = this.info, L = i?.look, s = this.scene, w = worldLight, sm = this.skyMat;
    if (!i || !L || (!k && !seen && !this.dusted)) return;
    this.dusted = k > 0 || seen > 0;
    this.dusty = k;
    this.rain.sand = k;
    // as bright as the horizon all round (the ring is a mean and four waves, haze.ts), in the colour of the ground it was torn from
    const mean = i.ring[0]!, lum = 0.2126 * mean[0] + 0.7152 * mean[1] + 0.0722 * mean[2], col = DUST_TINT.map((c) => c * lum * 0.8) as [number, number, number], q = k * k * (3 - 2 * k);
    w.ring = i.ring.map((c, h) => c.map((v, n) => v + ((h ? 0 : col[n]!) - v) * q)) as typeof w.ring;
    w.hazeSun = this.glow.map((g) => g * (1 - 0.8 * q)) as typeof w.hazeSun;
    w.density = L.haze + rho;
    w.hazeHeight = L.hazeHeight + (90 - L.hazeHeight) * q;
    s.fogDensity = L.haze * 0.8 + rho * 0.55;
    s.fogColor.set(i.haze[0] + (col[0] - i.haze[0]) * q, i.haze[1] + (col[1] - i.haze[1]) * q, i.haze[2] + (col[2] - i.haze[2]) * q);
    // the sun behind it is a pale disc, and nothing throws a shadow
    this.moon.intensity = Math.max(...i.sun) * Math.PI * L.sun * (1 - 0.9 * q);
    w.ring.forEach((c, n) => sm.setColor3(n ? `haze${HAZE_RING[n - 1]}` : 'haze', this.tones[n]!.copyFromFloats(c[0], c[1], c[2])));
    sm.setColor3('hazeSun', this.tones[5]!.copyFromFloats(w.hazeSun[0], w.hazeSun[1], w.hazeSun[2]));
    sm.setFloat('hazeBand', Math.min(0.22, 0.03 + L.haze * 9) * 160 ** q);
    sm.setVector4('wall', this.wall.set(1, 0, high, seen));
    sm.setColor3('wallCol', this.tones[6]!.copyFromFloats(col[0] * 1.3, col[1] * 1.3, col[2] * 1.3));
    this.setEye(this.eye);
  }
  /** Draws sand once, unseen, so that its shader is there. */
  prime(cam: Camera): void {
    this.rain.sand = 0.01;
    this.rain.update(0, cam);
    this.rain.sand = 0;
  }
  private dusted = false;
  private glow: [number, number, number] = [0, 0, 0];
  private readonly wall = new Vector4(1, 0, 0, 0);
  /** (a shader material keeps the colour it is given, not a copy of it) */
  private readonly tones = Array.from({ length: 7 }, () => new Color3());

  /** What a machine blows on top of the weather (Skyhook's gusts): how hard, and where to. */
  readonly gust = { k: 0, dir: [1, 0] as readonly [number, number] };
  private readonly wind = new Wind();

  update(dt: number, camPos: Vector3, groundY: number): void {
    this.time += dt;
    const v = this.variant;
    // horizon rocking (the ship is static for fair collision; the world moves around it)
    const w = v?.waves ?? 0.5;
    this.horizon.rotation.z = Math.sin(this.time * 0.31) * SWELL.pitch * w * this.rock * this.steady;
    this.horizon.rotation.x = this.steady * (this.lean !== null ? -this.lean : Math.sin(this.time * 0.19 + 1.3) * SWELL.roll * w * this.rock);
    this.horizon.position.y = Math.sin(this.time * 0.43) * SWELL.heave * w * this.rock * this.steady;
    // over a large country the sky goes along with whoever looks at it (it hangs on the horizon, and does not do so by itself)
    if (this.map.terrain) this.sky.position.copyFrom(camPos);
    // plumb, seen from a ship that is drawn upright: it leans the way the horizon does
    const h = this.horizon.rotation, sand = Math.min(1, this.rain.sand);
    this.wind.update(dt, this.time, v?.wind ?? 0.2, Math.max(this.gust.k, sand), this.gust.k > sand ? this.gust.dir : null, [Math.sin(h.z), -Math.sin(h.x)], worldLight);
    worldLight.time = this.time;
    worldLight.eye = [camPos.x, camPos.y, camPos.z];
    this.skyMat.setFloat('clock', this.time);
    this.skyMat.setVector4('info', new Vector4(this.info?.range ?? 1, ((this.info?.low ?? -7) * Math.PI) / 180, this.info?.look.drift ?? 0, this.time));
    this.adaptEye(dt, camPos);
    this.city?.update(this.time, this.flash);
    if (this.shore && this.water) this.water.position.y = this.shore.level;
    for (const wm of this.waterMats) {
      wm.setFloat('time', this.time);
      wm.setVector3('cameraPos', camPos);
      wm.setFloat('flash', this.flash);
    }
    // keep the water grid centred under the camera for detail where it matters (snap to avoid swimming)
    for (const wmesh of [this.water, this.openSea]) {
      if (!wmesh) continue;
      wmesh.position.x = Math.round(camPos.x / 20) * 20;
      wmesh.position.z = Math.round(camPos.z / 20) * 20;
    }
    // terrain maps: the shadow box follows the camera (snapped, so shadow edges do not crawl)
    if (this.shadows && this.map.terrain) {
      const d = this.moon.direction;
      const sx = Math.round(camPos.x / 4) * 4, sy = Math.round(camPos.y / 4) * 4, sz = Math.round(camPos.z / 4) * 4;
      this.moon.position.set(sx - d.x * 200, sy - d.y * 200, sz - d.z * 200);
    }
    // lightning
    if (v?.lightning) {
      this.nextLightning -= dt;
      if (this.nextLightning <= 0) {
        this.flash = 1;
        const power = 0.5 + Math.random() * 0.5;
        this.onThunder?.(0.4 + Math.random() * 2.6, power);
        this.nextLightning = 7 + Math.random() * 16;
        if (Math.random() < 0.35) this.nextLightning = 0.18 + Math.random() * 0.25; // double strike
      }
    }
    if (this.flash > 0) {
      this.flash = Math.max(0, this.flash - dt * (this.flash > 0.5 ? 3 : 1.6));
      const f = this.flash * (0.7 + Math.random() * 0.3);
      this.skyMat.setFloat('flash', f);
      worldLight.flash = f * 2.2;
      worldLight.flashCol = [1, 1, 1];
    }
    this.shine();
    if (this.scene.activeCamera) this.rain.update(dt, this.scene.activeCamera);
  }

  /** The light of the flare on everything, or the moon's again. */
  private shine(): void {
    const f = this.flare, i = this.info, on = !!f && f.k > 0.004;
    if (!i || (!on && !this.lit)) return;
    const w = worldLight, m = this.moon, top = Math.max(...i.sun), moon = top * i.look.sun;
    this.lit = on;
    if (on) {
      // from behind a rocket's foot the moon would go out: the stronger one of the two lights the map
      const p = f.k * FLARE_POWER, flare = p > moon;
      m.direction.copyFrom(flare ? f.dir : this.toEarth(i));
      if (flare) m.diffuse.copyFrom(f.color);
      else m.diffuse.set(i.sun[0] / top, i.sun[1] / top, i.sun[2] / top);
      m.intensity = Math.max(p, moon) * Math.PI;
      w.flash = f.k * 0.1;
      w.flashCol = [f.color.r, f.color.g, f.color.b];
    } else {
      m.direction.copyFrom(this.toEarth(i));
      m.diffuse.set(i.sun[0] / top, i.sun[1] / top, i.sun[2] / top);
      m.intensity = moon * Math.PI;
      w.flash = 0;
    }
    m.specular.copyFrom(m.diffuse);
    m.position.copyFrom(m.direction).scaleInPlace(-120);
    const k = on ? f.k * 0.035 : 0, g = on ? this.glare.copyFrom(f.color).scaleInPlace(k) : this.glare.set(0, 0, 0);
    this.skyMat.setColor3('flare', g);
    w.ring = i.ring.map((c, n) => (n ? c : [c[0] + g.r * 0.5, c[1] + g.g * 0.5, c[2] + g.b * 0.5])) as typeof w.ring;
    for (const wm of this.waterMats) {
      wm.setVector3('sunDir', this.up.copyFrom(m.direction).scaleInPlace(-1));
      wm.setColor3('sunCol', m.diffuse.scale((m.intensity / Math.PI) * (on && f.k * FLARE_POWER > moon ? 1.6 : i.look.night ? 7 : 1)));
    }
  }
  private readonly glare = new Color3();
  private readonly up = new Vector3();
  private readonly down = new Vector3();
  private toEarth(i: SkyInfo): Vector3 {
    return this.down.set(-i.sunFrom[0], -i.sunFrom[1], -i.sunFrom[2]);
  }

  get lightningFlash(): number {
    return this.flash;
  }
}
