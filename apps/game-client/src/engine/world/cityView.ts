/**
 * The town 200 m under Skyhook (MapDef.around 'heights', documentation/maps/SKYHOOK.md): blocks and streets on a grid, towers that reach
 * up beside ours, the storeys below ours, the harbour in the north, cars, windows and lamps by night, and in the morning a white sea of fog with
 * only the tallest roofs above it. Two meshes and one shader, nothing of it is ever reached: everything finer than a wall is drawn by the shader.
 */
import { Color3, Effect, Mesh, ShaderMaterial, Vector3, Vector4, VertexData, type BaseTexture, type Scene, type TransformNode } from '../babylon';
import { SKYHOOK_TOWER as TOWER } from '@frontline/game-core';
import { HAZE_RING, hazeGlsl } from './haze';

/** Ground of the town, how far one sees it, blocks and streets of its grid (m), and where the harbour begins. */
const DOWN = -200, REACH = 1250, BLOCK = [92, 68] as const, STREET = 18, SHORE = 560;
/** The white sea stands so high (m). */
const WHITE = -46;

const COMMON = `
precision highp float;
uniform vec4 look; uniform vec4 info; uniform vec3 cameraPos; uniform vec3 sunDir; uniform vec3 sunCol; uniform vec3 amb;
${hazeGlsl('haze', 'haze', 'hazeSun', 'vec3')}
float hash(vec2 p){ vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float noise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f); return mix(mix(hash(i), hash(i+vec2(1,0)), f.x), mix(hash(i+vec2(0,1)), hash(i+vec2(1,1)), f.x), f.y); }
/** What the air leaves of it; look = density of the haze, night, white sea, far plane; info = clock, flash, -, -. */
vec3 air(vec3 col, vec3 at){
  vec3 v = at - cameraPos; float d = length(v); v /= d;
  float f = 1.0 - exp(-pow(d * look.x, 1.35));
  f = max(f, smoothstep(look.w * 0.62, look.w * 0.97, d));
  vec3 h = hazeAt(vec3(v.x, max(v.y, 0.0), v.z), sunDir);
  // what stands in the white sea fades into it
  float s = look.z * (1.0 - smoothstep(${(WHITE - 8).toFixed(1)}, ${(WHITE + 11).toFixed(1)}, at.y));
  col = mix(col, h * 0.96, s);
  return min(mix(col, h, f), vec3(40.0));
}`;

Effect.ShadersStore['cityVertexShader'] = `
precision highp float;
attribute vec3 position; attribute vec3 normal; attribute vec2 uv; attribute vec4 color;
uniform mat4 viewProjection;
varying vec3 vPos; varying vec3 vN; varying vec2 vUV; varying vec4 vCol;
void main(){ vPos = position; vN = normal; vUV = uv; vCol = color; gl_Position = viewProjection * vec4(position, 1.0); }`;

Effect.ShadersStore['cityFragmentShader'] = `
#extension GL_OES_standard_derivatives : enable
${COMMON}
varying vec3 vPos; varying vec3 vN; varying vec2 vUV; varying vec4 vCol;
uniform samplerCube envSampler; uniform float envLevel;

vec3 lamp(float r){ return r < 0.55 ? vec3(1.0, 0.72, 0.42) : r < 0.85 ? vec3(0.92, 0.95, 1.0) : vec3(1.0, 0.86, 0.6); }

/** Streets, blocks, trees, cars; the harbour. */
vec3 ground(out vec3 glow){
  float night = look.y, clock = info.x; glow = vec3(0.0);
  vec2 cell = vec2(${(BLOCK[0] + STREET).toFixed(1)}, ${(BLOCK[1] + STREET).toFixed(1)}), p = vPos.xz + cell * 0.5, id = floor(p / cell), q = p - (id + 0.5) * cell;
  if (vPos.z > ${SHORE.toFixed(1)}) {
    vec3 v = normalize(vPos - cameraPos); float n = noise(vPos.xz * 0.05 + clock * 0.05) - 0.5, m = noise(vPos.xz * 0.21 - clock * 0.11) - 0.5;
    vec3 up = normalize(vec3(n * 0.1 + m * 0.07, 1.0, m * 0.1)), r = reflect(v, up); r.y = abs(r.y);
    float fres = 0.03 + 0.97 * pow(1.0 - max(dot(up, -v), 0.0), 5.0);
    return mix(amb * vec3(0.03, 0.055, 0.07), textureCube(envSampler, r).rgb * envLevel, fres) + sunCol * 0.5 * pow(max(dot(r, sunDir), 0.0), 260.0);
  }
  vec2 e = vec2(${(BLOCK[0] / 2).toFixed(1)}, ${(BLOCK[1] / 2).toFixed(1)}) - abs(q); float w = max(fwidth(p.x), fwidth(p.y)) + 0.02;
  float inBlock = smoothstep(-w, w, min(e.x, e.y)), walk = smoothstep(3.4 + w, 3.4 - w, min(e.x, e.y));
  float h = hash(id + 7.0), park = step(0.86, h);
  vec3 pave = vec3(0.3, 0.29, 0.27) * (0.82 + 0.3 * noise(vPos.xz * 0.3)), yard = mix(pave * 0.8, mix(vec3(0.05, 0.085, 0.025), vec3(0.09, 0.13, 0.04), noise(vPos.xz * 0.24)) * (0.6 + 0.7 * noise(vPos.xz * 0.9)), park);
  vec3 col = mix(yard, pave, walk);
  // the road: along x where one is between two rows, along z between two columns; at a crossing both
  bool alongZ = e.x < 0.0, both = e.x < 0.0 && e.y < 0.0;
  float a = alongZ ? q.x - sign(q.x) * cell.x * 0.5 : q.y - sign(q.y) * cell.y * 0.5, s = alongZ ? vPos.z : vPos.x;
  float line = alongZ ? id.x + step(0.0, q.x) : id.y + step(0.0, q.y) + 91.0;
  vec3 road = vec3(0.062, 0.064, 0.068) * (0.85 + 0.3 * noise(vPos.xz * 0.12));
  float thin = 1.0 - smoothstep(0.12, 1.4, w);
  if (!both) road = mix(road, vec3(0.5), thin * (smoothstep(0.22, 0.1, abs(a)) + smoothstep(0.2, 0.08, abs(abs(a) - 4.4)) * step(0.5, fract(s / 9.0))) * 0.8);
  // cars: two lanes each way, each with a pace of its own
  float way = sign(a + 0.0001), lane = abs(a) < 4.4 ? 0.0 : 1.0, pace = way * (alongZ ? 1.0 : -1.0) * (8.5 + 3.5 * lane + 2.0 * hash(vec2(line, lane)));
  float c = (s - pace * clock) / 23.0 + 11.0 * hash(vec2(line, way + lane * 3.0)), n = floor(c), along = (c - n - 0.5) * 23.0 + (hash(vec2(n, line)) - 0.5) * 11.0, off = abs(abs(a) - (lane < 0.5 ? 2.3 : 6.4));
  float car = step(0.42, hash(vec2(n, line * 3.1 + way + lane * 5.0))) * step(abs(a), 8.4);
  float body = car * smoothstep(2.3 + w, 2.3 - w, abs(along)) * smoothstep(0.95 + w, 0.95 - w, off);
  float tone = hash(vec2(n * 1.7, line));
  road = mix(road, tone < 0.4 ? vec3(0.55) : tone < 0.75 ? vec3(0.03) : vec3(0.35, 0.05, 0.03), body);
  // by night: what shines before it and what glows behind it
  float dirn = along * sign(pace), front = smoothstep(9.0, 2.0, dirn) * smoothstep(1.4, 2.4, dirn), rear = smoothstep(-3.4, -2.6, dirn) * smoothstep(-1.6, -2.4, dirn);
  glow += night * car * smoothstep(1.7 + w, 0.4, off) * (front * vec3(1.0, 0.92, 0.74) * 0.5 + rear * vec3(1.0, 0.07, 0.03) * 1.3);
  // street lamps, on both kerbs, every 26 m
  float post = length(vec2((fract(s / 26.0) - 0.5) * 26.0, abs(a) - 8.6));
  glow += night * (vec3(1.0, 0.66, 0.34) * (0.26 * exp(-post * post * 0.018) + 1.8 * smoothstep(0.55 + w, 0.2, post)));
  return mix(road, col, inBlock);
}

void main(){
  float kind = floor(vCol.a * 8.0 + 0.5), night = look.y; vec3 N = normalize(vN), glow = vec3(0.0), col = vCol.rgb, v = normalize(vPos - cameraPos);
  float gloss = 0.0, seed = hash(floor(vCol.rg * 311.0) + kind);
  if (kind > 7.5) col = ground(glow);
  else if (kind > 6.5) { glow = vec3(1.0, 0.05, 0.02) * (0.4 + 2.6 * step(0.0, sin(info.x * 2.1 + vPos.x))) * (0.35 + night); col = vec3(0.1, 0.02, 0.02); }
  else if (N.y > 0.5) col *= 0.62 + 0.24 * noise(vPos.xz * 0.35) + 0.12 * noise(vPos.xz * 1.7);
  else {
    // a wall: panes between piers and slabs. What is smaller than a dot is only its mean.
    vec2 g = kind < 0.5 ? vec2(2.6, 3.8) : kind < 1.5 ? vec2(3.1, 3.3) : kind < 2.5 ? vec2(1.5, 3.7) : vec2(5.2, 3.5);
    vec2 m = kind < 0.5 ? vec2(0.03, 0.07) : kind < 1.5 ? vec2(0.24, 0.26) : kind < 2.5 ? vec2(0.05, 0.1) : kind < 3.5 ? vec2(0.0, 0.3) : vec2(0.055, 0.075);
    vec2 c = vUV / g, i = floor(c), f = c - i, w = fwidth(c) + 0.001, b = smoothstep(m - w, m + w, f) * smoothstep(m - w, m + w, 1.0 - f);
    float mean = (1.0 - 2.0 * m.x) * (1.0 - 2.0 * m.y), blur = clamp(max(w.x, w.y) * 1.5 - 0.35, 0.0, 1.0), pane = mix(b.x * b.y, mean, blur);
    float r = hash(i + seed * 97.0), deep = 0.5 + 0.7 * r;
    // the raw storeys of the building under us have no panes yet: slabs and columns, dusk between them, here a wall of blocks, there a sheet
    if (kind > 3.5) {
      vec3 open = mix(vec3(0.16, 0.155, 0.15), vec3(0.03), smoothstep(0.05, 0.75, f.y)) * (0.7 + 0.5 * r) * (1.0 - 0.45 * night);
      vec3 fillIn = r < 0.16 ? vec3(0.2, 0.23, 0.24) : r < 0.34 ? vCol.rgb * (0.62 + 0.1 * noise(vUV * 2.3)) : open;
      col = mix(col * (0.8 + 0.2 * noise(vUV * 0.7)), mix(fillIn, vCol.rgb * 0.45, blur * 0.5), pane); pane = 0.0;
    }
    col = mix(col * (0.86 + 0.2 * noise(vUV * vec2(0.3, 0.07))), mix(vec3(0.02, 0.025, 0.03), vCol.rgb * 0.12, 0.5) * deep, pane);
    gloss = pane;
    float on = step(kind < 2.5 && kind > 1.5 ? 0.66 : 0.72, hash(vec2(i.x * (kind > 1.5 ? 0.0 : 1.0) + floor(i.x / 5.0), i.y) + seed * 41.0) * 0.55 + 0.45 * r);
    glow = night * pane * mix(on, 0.2, blur) * lamp(hash(vec2(seed, i.y))) * (0.2 + 0.75 * r);
    // what stands in a street is lit by it from below
    glow += night * vec3(1.0, 0.66, 0.36) * 0.05 * exp(-(vPos.y - ${DOWN.toFixed(1)}) / 16.0) * (1.0 - pane);
  }
  float sun = max(dot(N, sunDir), 0.0), low = mix(0.42, 1.0, smoothstep(${DOWN.toFixed(1)}, -110.0, vPos.y));
  // deep down the streets lie in the shade of the houses for most of the day
  float shade = mix(smoothstep(-0.1, 0.5, noise(vPos.xz * 0.012) - 0.35 + (vPos.y - ${DOWN.toFixed(1)}) / 90.0), 1.0, step(0.6, sunDir.y));
  vec3 lit = col * (amb * low * (0.65 + 0.35 * N.y) + sunCol * sun * shade + vec3(0.6, 0.68, 0.85) * info.y * 0.5);
  if (gloss > 0.01) {
    vec3 r = reflect(v, N); float fres = 0.05 + 0.95 * pow(1.0 - max(dot(N, -v), 0.0), 5.0);
    r.y = abs(r.y) * 0.9 + 0.05;
    lit += gloss * (fres * 0.85 + 0.06) * textureCube(envSampler, r).rgb * envLevel * low + gloss * sunCol * 1.6 * pow(max(dot(r, sunDir), 0.0), 180.0) * shade;
  }
  gl_FragColor = vec4(air(lit + glow, vPos), 1.0);
}`;

Effect.ShadersStore['whiteseaVertexShader'] = `
precision highp float;
attribute vec3 position; uniform mat4 viewProjection; varying vec3 vPos;
void main(){ vPos = position; gl_Position = viewProjection * vec4(position, 1.0); }`;

Effect.ShadersStore['whiteseaFragmentShader'] = `
${COMMON}
varying vec3 vPos;
float puff(vec2 p){ return 0.55 * noise(p) + 0.27 * noise(p * 2.1 + 3.7) + 0.13 * noise(p * 4.3 - 1.9) + 0.05 * noise(p * 9.1); }
void main(){
  vec2 p = vPos.xz * 0.0125 + vec2(info.x * 0.006, info.x * 0.0022), warp = vec2(noise(p * 0.6 + 9.0), noise(p * 0.6 - 4.0)) * 1.3; p += warp;
  float d = length(vPos - cameraPos), e = 0.09, h = puff(p), far = exp(-d * 0.0016);
  vec3 n = normalize(vec3(h - puff(p + vec2(e, 0.0)), 0.16 / max(far, 0.25), h - puff(p + vec2(0.0, e))));
  float sun = max(dot(n, sunDir) * 0.75 + 0.25, 0.0), hollow = smoothstep(0.2, 0.75, h);
  vec3 v = normalize(vPos - cameraPos), col = amb * mix(0.62, 0.95, hollow) + sunCol * sun * mix(0.35, 0.9, hollow);
  // light comes through the crests towards the sun
  col += sunCol * 0.35 * pow(max(dot(v, sunDir), 0.0), 4.0) * hollow;
  float f = max(1.0 - exp(-pow(d * look.x * 0.8, 1.35)), smoothstep(look.w * 0.5, look.w * 0.95, d));
  gl_FragColor = vec4(min(mix(col, hazeAt(vec3(v.x, 0.0, v.z), sunDir), f), vec3(40.0)), 1.0);
}`;

/** What the town needs to know of the sky above it. */
export interface CityLight {
  ring: readonly Color3[];
  glow: Color3;
  sun: Vector3;
  sunCol: Color3;
  amb: Color3;
  env: BaseTexture | null;
  envLevel: number;
  density: number;
  night: boolean;
  white: boolean;
}

export class CityView {
  private readonly city: Mesh;
  private readonly sea: Mesh;
  private readonly mats: ShaderMaterial[];
  private readonly eye = new Vector3();
  private white = 0;
  private density = 0;
  private night = 0;

  constructor(private readonly scene: Scene, parent: TransformNode | null) {
    const uniforms = ['viewProjection', 'look', 'info', 'cameraPos', 'sunDir', 'sunCol', 'amb', 'haze', ...HAZE_RING.map((k) => `haze${k}`), 'hazeSun', 'envLevel'];
    const mat = (name: string, attributes: string[], samplers: string[]) => new ShaderMaterial(`${name}Mat`, scene, { vertex: name, fragment: name }, { attributes, uniforms, samplers });
    this.mats = [mat('city', ['position', 'normal', 'uv', 'color'], ['envSampler']), mat('whitesea', ['position'], [])];
    this.city = town(scene);
    this.sea = disc(scene);
    [this.city, this.sea].forEach((m, i) => {
      m.material = this.mats[i]!;
      m.parent = parent;
      m.isPickable = false;
      m.alwaysSelectAsActiveMesh = true;
      m.doNotSyncBoundingInfo = true;
      m.metadata = { openSky: true };
      m.freezeWorldMatrix();
    });
    this.sea.setEnabled(false);
  }

  /** A new sky. */
  light(l: CityLight): void {
    this.white = l.white ? 1 : 0;
    this.night = l.night ? 1 : 0;
    this.density = l.density * (l.night ? 0.42 : 0.5);
    for (const m of this.mats) {
      m.setColor3('haze', l.ring[0]!.clone());
      HAZE_RING.forEach((k, j) => m.setColor3(`haze${k}`, l.ring[j + 1]!.clone()));
      m.setColor3('hazeSun', l.glow.clone());
      m.setVector3('sunDir', l.sun.clone());
      m.setColor3('sunCol', l.sunCol.clone());
      m.setColor3('amb', l.amb.clone());
    }
    if (l.env) this.mats[0]!.setTexture('envSampler', l.env);
    this.mats[0]!.setFloat('envLevel', l.envLevel);
    this.sea.setEnabled(l.white);
  }

  update(clock: number, flash: number): void {
    const c = this.scene.activeCamera;
    if (!c) return;
    this.eye.copyFrom(c.globalPosition);
    for (const m of this.mats) {
      m.setVector3('cameraPos', this.eye);
      m.setVector4('look', this.at.set(this.density, this.night, this.white, Math.min(REACH, c.maxZ)));
      m.setVector4('info', this.tick.set(clock % 3600, flash, 0, 0));
    }
  }
  private readonly at = new Vector4();
  private readonly tick = new Vector4();

  /** The sky goes: its picture must not stay bound. */
  free(): void {
    this.mats[0]!.removeTexture('envSampler');
  }

  /** (asking for a mesh builds its shader) */
  get sources(): Mesh[] {
    return [this.city, this.sea];
  }

  dispose(): void {
    for (const m of [this.city, this.sea]) m.dispose();
    for (const m of this.mats) m.dispose();
  }
}

// ---------------------------------------------------------------- the town
type RGB = readonly [number, number, number];
class Pile {
  readonly pos: number[] = [];
  readonly nrm: number[] = [];
  readonly uv: number[] = [];
  readonly col: number[] = [];
  readonly idx: number[] = [];
  /** `faces` tells which walls are drawn (+x, -x, +z, -z) and whether the roof is. */
  box(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, c: RGB, kind: number, roof = true): void {
    const wall = (ax: number, az: number, bx: number, bz: number, nx: number, nz: number) => {
      const l = Math.hypot(bx - ax, bz - az), n = this.pos.length / 3;
      this.pos.push(ax, y0, az, bx, y0, bz, bx, y1, bz, ax, y1, az);
      for (let i = 0; i < 4; i++) this.nrm.push(nx, 0, nz), this.col.push(c[0], c[1], c[2], kind / 8);
      this.uv.push(0, 0, l, 0, l, y1 - y0, 0, y1 - y0);
      this.idx.push(n, n + 1, n + 2, n, n + 2, n + 3);
    };
    wall(x0, z0, x1, z0, 0, -1);
    wall(x1, z0, x1, z1, 1, 0);
    wall(x1, z1, x0, z1, 0, 1);
    wall(x0, z1, x0, z0, -1, 0);
    if (roof) this.flat(x0, z0, x1, z1, y1, c, kind);
  }
  flat(x0: number, z0: number, x1: number, z1: number, y: number, c: RGB, kind: number): void {
    const n = this.pos.length / 3;
    this.pos.push(x0, y, z0, x1, y, z0, x1, y, z1, x0, y, z1);
    for (let i = 0; i < 4; i++) this.nrm.push(0, 1, 0), this.uv.push(0, 0), this.col.push(c[0], c[1], c[2], kind / 8);
    this.idx.push(n, n + 1, n + 2, n, n + 2, n + 3);
  }
}

const STONE: RGB[] = [[0.42, 0.37, 0.3], [0.5, 0.48, 0.44], [0.33, 0.2, 0.15], [0.3, 0.32, 0.34], [0.46, 0.4, 0.33], [0.22, 0.25, 0.28], [0.55, 0.52, 0.47], [0.38, 0.29, 0.23]];
const GLASS: RGB[] = [[0.2, 0.3, 0.36], [0.16, 0.24, 0.27], [0.28, 0.3, 0.3], [0.13, 0.2, 0.3]];

function town(scene: Scene): Mesh {
  const p = new Pile();
  let s = 7919;
  const r = () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
  const CX = BLOCK[0] + STREET, CZ = BLOCK[1] + STREET;
  for (let i = -11; i <= 11; i++)
    for (let j = -14; j <= 6; j++) {
      const bx = i * CX, bz = j * CZ, d = Math.hypot(bx, bz);
      if (d > REACH || bz > SHORE - CZ / 2) continue;
      // (the block we stand on)
      if (!i && !j) continue;
      // a green square here and there: the shader paints the same (hash of the block + 7)
      const near = d < 330;
      // towards the middle of the town it grows
      const grow = Math.max(0.16, 1 - d / 900), lots = r() < 0.45 ? 2 : r() < 0.6 ? 4 : 1, parts = lots === 1 ? [[0, 0, 1, 1]] : lots === 2 ? [[0, 0, 0.5, 1], [0.5, 0, 1, 1]] : [[0, 0, 0.5, 0.5], [0.5, 0, 1, 0.5], [0, 0.5, 0.5, 1], [0.5, 0.5, 1, 1]];
      for (const [u0, v0, u1, v1] of parts as [number, number, number, number][]) {
        if (r() < 0.08) continue;
        const x0 = bx - BLOCK[0] / 2 + 5 + u0 * (BLOCK[0] - 10) + 2 + 4 * r(), x1 = bx - BLOCK[0] / 2 + 5 + u1 * (BLOCK[0] - 10) - 2 - 4 * r(), z0 = bz - BLOCK[1] / 2 + 5 + v0 * (BLOCK[1] - 10) + 2 + 3 * r(), z1 = bz - BLOCK[1] / 2 + 5 + v1 * (BLOCK[1] - 10) - 2 - 3 * r();
        let h = 14 + (18 + 120 * grow * grow) * r() ** 1.6;
        // some stand as high as we do and higher: far enough to leave the sky open
        const tall = d > 105 && d < 720 && r() < (near ? 0.13 : 0.075);
        if (tall) h = 165 + r() * (near ? 40 : 85);
        const glass = tall || h > 75 ? r() < 0.7 : r() < 0.2, c = glass ? GLASS[Math.floor(r() * GLASS.length)]! : STONE[Math.floor(r() * STONE.length)]!, kind = glass ? (r() < 0.6 ? 2 : 3) : r() < 0.75 ? 1 : 3, g = 0.85 + 0.3 * r(), col: RGB = [c[0] * g, c[1] * g, c[2] * g];
        const w = x1 - x0, l = z1 - z0, mx = (x0 + x1) / 2, mz = (z0 + z1) / 2;
        let top = DOWN + h, hw = w / 2, hl = l / 2;
        if (h > 48) {
          // a foot, a body, sometimes a head that steps back
          const foot = 9 + 12 * r();
          p.box(x0, DOWN, z0, x1, DOWN + foot, z1, col, kind);
          hw *= 0.72 + 0.14 * r(), (hl *= 0.72 + 0.14 * r());
          if (tall) (hw = Math.min(hw, 21)), (hl = Math.min(hl, 21));
          const step = r() < 0.55 ? 0.62 + 0.25 * r() : 1, y = DOWN + foot + (h - foot) * step;
          p.box(mx - hw, DOWN + foot, mz - hl, mx + hw, y, mz + hl, col, kind);
          if (step < 1) (hw *= 0.72), (hl *= 0.72), p.box(mx - hw, y, mz - hl, mx + hw, top, mz + hl, col, kind);
        } else p.box(x0, DOWN, z0, x1, top, z1, col, kind);
        // what stands on a roof
        const grey: RGB = [0.3, 0.3, 0.29], n = 1 + Math.floor(r() * 3);
        for (let k = 0; k < n; k++) {
          const a = mx + (r() - 0.5) * 1.3 * hw, b = mz + (r() - 0.5) * 1.3 * hl, q = 1.5 + 2.5 * r(), t = 1.4 + 2.2 * r();
          p.box(a - q, top, b - q * 0.7, a + q, top + t, b + q * 0.7, grey, 5);
        }
        if (h > 110) {
          const m = 6 + 14 * r();
          p.box(mx - 0.25, top, mz - 0.25, mx + 0.25, top + m, mz + 0.25, grey, 5, false);
          p.box(mx - 0.55, top + m, mz - 0.55, mx + 0.55, top + m + 1.1, mz + 0.55, [1, 0, 0], 7);
        }
      }
    }
  // the storeys below ours: one tower raw, one glazed, and the foot both stand on
  const { gap, out, deep } = TOWER, own = (x0: number, x1: number, kind: number, c: RGB) => p.box(x0, DOWN + 12, -deep, x1, -0.34, deep, c, kind, false);
  own(-out, -gap, 4, [0.44, 0.43, 0.4]);
  own(gap, out, 0, [0.2, 0.28, 0.32]);
  p.box(-46, DOWN, -26, 46, DOWN + 12, 26, [0.4, 0.38, 0.34], 3);
  // the ground, and the harbour beyond the quay
  p.flat(-REACH, -REACH, REACH, REACH, DOWN, [1, 1, 1], 8);
  const m = new Mesh('city', scene), v = new VertexData();
  Object.assign(v, { positions: p.pos, normals: p.nrm, uvs: p.uv, colors: p.col, indices: p.idx });
  v.applyToMesh(m);
  return m;
}

/** A round sheet, fine in the middle. */
function disc(scene: Scene): Mesh {
  const pos = [0, WHITE, 0], idx: number[] = [], N = 48, R = [40, 130, 320, 700, REACH];
  R.forEach((q, k) => {
    for (let i = 0; i < N; i++) {
      const a = (i / N) * Math.PI * 2, at = 1 + k * N, n = (i + 1) % N;
      pos.push(Math.cos(a) * q, WHITE, Math.sin(a) * q);
      if (!k) idx.push(0, at + i, at + n);
      else idx.push(at + i - N, at + i, at + n, at + i - N, at + n, at + n - N);
    }
  });
  const m = new Mesh('whitesea', scene), v = new VertexData();
  v.positions = pos;
  v.indices = idx;
  v.applyToMesh(m);
  return m;
}
