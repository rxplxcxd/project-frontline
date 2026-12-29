/**
 * Rain, drawn by the graphics card alone. Every streak belongs to a place in the world and falls
 * past the camera instead of being carried along with it, and every one knows what lies on top at
 * its place (world/roof.ts): it ends there. So it rains in front of windows and gates but never in
 * a room, and a roof that breaks lets the rain in. Drops burst where they land. The light comes
 * from the light probes, from behind the drops: rain shows around lamps and against the dark.
 * Snow is the same with other numbers: it falls slowly, drifts, and leaves nothing where it lands.
 */
import { Constants, Effect, Mesh, ShaderMaterial, Vector4, VertexData, type Camera, type Scene } from '../babylon';
import type { QualityProfile } from '../quality';
import { worldLight } from './worldLight';

/** Light and roofs for things that are drawn in the air, read in the vertex shader. */
export const AIR = `
precision highp float;
precision highp sampler3D;
attribute vec3 position; attribute vec4 color;
uniform mat4 viewProjection; uniform vec3 eye; uniform vec4 info; uniform vec4 fall;
uniform highp sampler2D top; uniform vec4 rect;
uniform highp sampler3D vol; uniform vec4 vol0; uniform vec4 vol1; uniform vec4 vol2; uniform vec4 sky;
varying vec2 vAt; varying vec4 vCol;
/** What lies on top at a place. */
float roofAt(vec2 xz){ vec2 u = (xz - rect.xy) * rect.zw; return u.x < 0.0 || u.y < 0.0 || u.x > 1.0 || u.y > 1.0 ? -1e4 : texture2D(top, u).r; }
vec3 side(vec3 p, float k){
  vec3 q = (p - vol0.xyz) * vec3(vol1.xy, vol1.x);
  vec3 c = texture(vol, vec3(q.xy * vol2.xy, (k * vol1.z + clamp(q.z, 0.5, vol1.z - 0.5)) * vol2.z)).rgb;
  return c * c * c * vol0.w;
}
/** Light that reaches a drop from beyond, plus some from above. */
vec3 lightAt(vec3 p, vec3 d){
  if (sky.w < 0.5) return sky.rgb;
  return side(p, d.x > 0.0 ? 0.0 : 1.0) * d.x * d.x + side(p, d.z > 0.0 ? 4.0 : 5.0) * d.z * d.z + side(p, 2.0) * (0.35 + d.y * d.y) + vol1.w * sky.rgb;
}
`;

Effect.ShadersStore['rainVertexShader'] = `${AIR}
void main(){
  // half of the drops close by, the rest as a veil further out
  bool near = color.w < 0.5;
  vec3 size = near ? vec3(13.0, 11.0, 13.0) : vec3(42.0, 24.0, 42.0);
  float sn = fall.w, sp = mix(21.0 + 9.0 * fract(color.w * 17.0), 1.0 + 0.9 * fract(color.w * 17.0), sn);
  vec3 vel = vec3(fall.x, -sp, fall.y) * vec3(0.7 + 0.6 * color.y, 1.0, 0.7 + 0.6 * color.x);
  vec3 mid = eye + vec3(0.0, size.y * 0.16, 0.0);
  vec3 p = color.xyz * size + vel * info.x + sn * 0.16 * vec3(sin(info.x * 1.7 + color.y * 40.0), 0.5 * sin(info.x * 2.3 + color.x * 40.0), cos(info.x * 1.3 + color.z * 40.0));
  p = mid + mod(p - mid + size * 0.5, size) - size * 0.5;
  vec3 to = p - eye;
  float dist = length(to), r = roofAt(p.xz);
  vec3 dir = normalize(vel), b = p - (sn > 0.5 ? dir * (0.011 + 0.012 * length(vel)) : vel * (near ? 0.017 : 0.022));
  float hide = step(b.y, r);
  // the lower end stops where it lands
  vec3 a = p.y < r ? mix(b, p, clamp((b.y - r) / max(b.y - p.y, 0.01), 0.0, 1.0)) : p;
  vec3 at = mix(a, b, position.y);
  float px = max(length(at - eye), 0.05) * info.y, w = sn > 0.5 ? (near ? 0.0055 + 0.004 * color.x : 0.011) : near ? 0.0028 : 0.004, blur = near ? 1.0 + 1.6 * smoothstep(2.6, 0.7, dist) : 1.0, wide = max(w * blur, px * 0.75);
  vec3 across = cross(dir, to / max(dist, 0.01));
  at += across / max(length(across), 0.05) * position.x * wide;
  float edge = near ? smoothstep(6.4, 4.6, length(to.xz)) : smoothstep(20.5, 14.0, length(to.xz)) * smoothstep(3.2, 6.0, length(to.xz));
  float f = exp(-dist * dist * fall.z * fall.z);
  vCol = vec4(lightAt(p, to / max(dist, 0.01)) * f, info.z * edge * min(1.0, w / wide * 1.5) * smoothstep(0.5, 1.5, dist) * f);
  vAt = position.xy;
  // sand
  if (info.w > 0.9) vCol.rgb *= vec3(1.25, 0.86, 0.5);
  gl_Position = hide > 0.5 || vCol.a < 0.004 ? vec4(2.0, 2.0, 2.0, 1.0) : viewProjection * vec4(at, 1.0);
}`;

Effect.ShadersStore['rainFragmentShader'] = `
precision highp float;
varying vec2 vAt; varying vec4 vCol;
void main(){
  float a = vCol.a * (1.0 - vAt.x * vAt.x) * smoothstep(1.0, 0.45, vAt.y) * smoothstep(0.0, 0.08, vAt.y);
  gl_FragColor = vec4(vCol.rgb * a, a * 0.55);
}`;

Effect.ShadersStore['splashVertexShader'] = `${AIR}varying vec3 vSeed;
void main(){
  float len = 0.2 + 0.14 * color.w, n = info.x / len + color.z * 9.0, k = floor(n), t = n - k;
  vec2 size = vec2(color.w < 0.5 ? 9.0 : 24.0), q = fract(sin(vec2(k * 12.9898 + color.x * 78.233, k * 39.425 + color.y * 11.135)) * 43758.5453) * size;
  q = eye.xz + mod(q - eye.xz + size * 0.5, size) - size * 0.5;
  float r = roofAt(q);
  vec3 p = vec3(q.x, r, q.y), to = p - eye;
  float dist = length(to);
  // most leave a ring that runs over the wet ground, the others throw up a few beads
  bool ring = color.z > 0.35;
  float px = dist * info.y, s = max(ring ? 0.012 + (0.024 + 0.024 * fract(color.w * 31.0)) * sqrt(t) : 0.03 + 0.03 * fract(color.w * 31.0), px * 1.6);
  if (ring) p += vec3(position.x * s, 0.012 + dist * 0.0012, (position.y * 2.0 - 1.0) * s);
  else p += normalize(vec3(to.z, 0.0, -to.x)) * position.x * s + vec3(0.0, position.y * 1.7 * s, 0.0);
  float edge = smoothstep(size.x * 0.5, size.x * 0.36, length(to.xz)), f = exp(-dist * dist * fall.z * fall.z);
  vCol = vec4(lightAt(vec3(q.x, r + 0.3, q.y), to / max(dist, 0.01)) * f, info.w * edge * (1.0 - t) * f);
  vAt = position.xy;
  vSeed = vec3(t, fract(color.x * 57.0 + k * 0.618), ring ? -px / s : px / s);
  gl_Position = r < -1e3 || abs(to.y) > 15.0 ? vec4(2.0, 2.0, 2.0, 1.0) : viewProjection * vec4(p, 1.0);
}`;

Effect.ShadersStore['splashFragmentShader'] = `
precision highp float;
varying vec2 vAt; varying vec4 vCol; varying vec3 vSeed;
void main(){
  float a = 0.0;
  if (vSeed.z < 0.0) {
    float l = length(vec2(vAt.x, vAt.y * 2.0 - 1.0)), w = 0.2 - vSeed.z * 0.8;
    a = 0.34 * smoothstep(w, 0.0, abs(l - (1.0 - w))) + 0.5 * smoothstep(0.5, 0.0, l) * smoothstep(0.3, 0.0, vSeed.x);
  } else {
    float size = 0.07 + vSeed.z * 0.55;
    for (int i = 0; i < 4; i++) {
      float n = float(i), h = fract(vSeed.y * 7.13 + n * 0.381), g = fract(vSeed.y * 3.7 + n * 0.618);
      vec2 at = vec2((h * 2.0 - 1.0) * 0.75 * vSeed.x, (0.1 + (2.4 + g) * vSeed.x * (1.05 - vSeed.x)) * (0.45 + 0.55 * g));
      a += 0.8 * smoothstep(size, 0.0, length((vAt - at) * vec2(1.0, 0.6)));
    }
    a += smoothstep(0.3, 0.0, length(vAt * vec2(0.8, 2.2))) * smoothstep(0.35, 0.0, vSeed.x);
  }
  a = min(a, 1.2) * vCol.a;
  gl_FragColor = vec4(vCol.rgb * a, a * 0.5);
}`;

const UNIFORMS = ['viewProjection', 'eye', 'info', 'fall', 'rect', 'vol0', 'vol1', 'vol2', 'sky'];

/** `n` quads; every corner knows the four random numbers of its drop. */
function drops(name: string, n: number, scene: Scene): Mesh {
  const at = new Float32Array(n * 12), seed = new Float32Array(n * 16), idx = new Uint32Array(n * 6), r = Math.random;
  for (let i = 0; i < n; i++) {
    const s = [r(), r(), r(), (i % 2) * 0.5 + r() * 0.499];
    [[-1, 0], [1, 0], [1, 1], [-1, 1]].forEach(([x, y], c) => {
      at.set([x!, y!, 0], (i * 4 + c) * 3);
      seed.set(s, (i * 4 + c) * 4);
    });
    idx.set([0, 1, 2, 0, 2, 3].map((v) => v + i * 4), i * 6);
  }
  const m = new Mesh(name, scene), v = new VertexData();
  v.positions = at;
  v.colors = seed;
  v.indices = idx;
  v.applyToMesh(m);
  m.isPickable = false;
  m.alwaysSelectAsActiveMesh = true;
  m.doNotSyncBoundingInfo = true;
  m.hasVertexAlpha = true;
  m.setEnabled(false);
  return m;
}

export class Rain {
  private readonly meshes: Mesh[] = [];
  private readonly mats: ShaderMaterial[] = [];
  private amount = 0;
  private wind = 0;
  private snow = false;
  private time = 0;
  /** Numbers of the shaders; the materials keep these very objects. */
  private readonly num = Object.fromEntries(['info', 'fall', 'rect', 'vol0', 'vol1', 'vol2', 'sky'].map((k) => [k, new Vector4()])) as Record<'info' | 'fall' | 'rect' | 'vol0' | 'vol1' | 'vol2' | 'sky', Vector4>;

  constructor(private readonly scene: Scene, private readonly q: QualityProfile) {
    for (const [name, n] of [['rain', q.rain], ['splash', q.splashes ? 1400 : q.rain > 2000 ? 600 : 0]] as const) {
      if (!n) continue;
      const mat = new ShaderMaterial(`${name}Mat`, scene, { vertex: name, fragment: name }, { attributes: ['position', 'color'], uniforms: UNIFORMS, samplers: ['top', 'vol'], needAlphaBlending: true });
      mat.alphaMode = Constants.ALPHA_PREMULTIPLIED;
      mat.backFaceCulling = false;
      mat.disableDepthWrite = true;
      for (const [k, v] of Object.entries(this.num)) mat.setVector4(k, v);
      const m = drops(name, n, scene);
      m.material = mat;
      this.meshes.push(m);
      this.mats.push(mat);
    }
  }

  /** `amount` 0 none, 1 a storm; `snow` instead of rain. */
  set(rain: number, wind: number, snow = 0): void {
    const amount = snow || rain;
    this.snow = snow > 0;
    this.amount = amount;
    this.wind = wind;
    // the pictures of the weather before are thrown away, and while it is dry nobody would hand over
    // new ones: a material that holds on to an old one never gets ready
    for (const m of this.mats) for (const t of ['top', 'vol']) m.removeTexture(t);
    this.meshes.forEach((m, i) => {
      const all = i ? (this.q.splashes ? 1400 : 600) : this.q.rain;
      if (m.subMeshes[0]) m.subMeshes[0].indexCount = Math.round(all * Math.min(1, 0.25 + amount * 0.75)) * 6;
    });
  }

  /** Sand in the air instead of drops (0..1), on top of whatever the weather is. */
  sand = 0;
  /** What has to be ready before the first dust comes. */
  get sources(): Mesh[] {
    return this.meshes.slice(0, 1);
  }

  update(dt: number, cam: Camera): void {
    if (this.sand > 0 || this.sanded) {
      this.sanded = this.sand > 0;
      const s = this.meshes[0]?.subMeshes[0];
      if (s) s.indexCount = Math.round(this.q.rain * Math.min(1, 0.25 + (this.sand || this.amount) * 0.75)) * 6;
    }
    const base = [this.amount, this.wind, this.snow] as const;
    if (this.sand > 0) (this.amount = this.sand), (this.wind = 1.05), (this.snow = true);
    this.fall(dt, cam);
    [this.amount, this.wind, this.snow] = base;
  }
  private sanded = false;

  private fall(dt: number, cam: Camera): void {
    // terrain maps have no picture of their roofs yet: no weather with rain there either
    const on = this.amount > 0 && !!worldLight.roofTop;
    this.meshes.forEach((m, i) => {
      const show = on && !(i && this.snow);
      if (m.isEnabled() !== show) m.setEnabled(show);
    });
    if (!on) return;
    this.time += dt;
    const w = worldLight, g = w.grid, s = this.scene, eng = s.getEngine(), eye = cam.globalPosition;
    const px = (2 * Math.tan(cam.fov / 2)) / eng.getRenderHeight(), fog = s.fogDensity;
    const n = this.num;
    n.info.set(this.time, px, this.snow ? 0.85 : 0.34 + 0.2 * this.amount, this.sand > 0 ? 1 : 0.5 + 0.25 * this.amount);
    if (this.snow) n.fall.set(-13 * this.wind * this.wind - 0.5, 4.5 * this.wind * this.wind, fog, 1);
    else n.fall.set(-3.6 * this.wind, 1.3 * this.wind, fog, 0);
    n.rect.set(...w.roofRect);
    n.sky.set(s.fogColor.r, s.fogColor.g, s.fogColor.b, g && w.vol ? 1 : 0);
    if (g) {
      n.vol0.set(g.x - g.cell / 2, g.y - g.cellY / 2, g.z - g.cell / 2, w.volRange);
      n.vol1.set(1 / g.cell, 1 / g.cellY, g.nz, w.flash);
      n.vol2.set(1 / g.nx, 1 / g.ny, 1 / (g.nz * 6), 0);
    }
    for (const m of this.mats) {
      m.setVector3('eye', eye);
      m.setTexture('top', w.roofTop!);
      if (w.vol) m.setTexture('vol', w.vol);
    }
  }

  dispose(): void {
    // the pictures belong to the map and to the light
    for (const m of this.meshes) m.dispose(false, false);
    for (const m of this.mats) m.dispose();
  }
}
