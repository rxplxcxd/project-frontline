import { Constants, Effect, Mesh, ShaderMaterial, VertexData, Vector4, type BaseTexture, type Camera, type Scene } from '../babylon';
import { front, lean, listing, waveAt, type Machines, type StormDef } from '@frontline/game-core';
import type { QualityProfile } from '../quality';
import { AIR } from './rain';
import { worldLight } from './worldLight';

/**
 * A wave that breaks over a ship and what is left of it (game-core, storm.ts): the water that runs over the deck, the
 * spray it throws up, and the water that stands on the low side of the hold while the ship leans. All three follow
 * from the clock and the machine's state, so everybody sees the wave where the rules have it. The ship stays where it
 * is: water that lies level is a slope to it.
 */

/** The deck where it is low and where it is high, and between which places it rises (x). */
const DECKS = { low: 0, high: 2.4, from: 61.5, to: 62.3 };
/** The water runs on so far behind the front (m), and a drop is so long in the air (s). */
const TAIL = 34, LIFE = 1.15;

const HEAD = `${AIR}
uniform vec4 wave; uniform vec4 pool; uniform vec4 room; varying vec3 vPos; varying vec3 vMore;
/** wave: where the front is, which way it runs, how strong it still is, how fast. */
float deckAt(float x){ return mix(${DECKS.low.toFixed(1)}, ${DECKS.high.toFixed(1)}, smoothstep(${DECKS.from.toFixed(1)}, ${DECKS.to.toFixed(1)}, x)); }
`;

Effect.ShadersStore['washVertexShader'] = `${HEAD}
void main(){
  // x: how far behind the front (denser there), y: over the beam
  float s = position.x * position.x * ${TAIL.toFixed(1)}, z = (position.y * 2.0 - 1.0) * 13.7;
  // the front is no straight line
  float lag = 1.1 * sin(z * 0.43 + info.x * 1.7) + 0.6 * sin(z * 1.13 - info.x * 2.9), x = wave.x - wave.y * (s + lag);
  float h = (1.75 * smoothstep(0.0, 1.1, s) * exp(-max(s - 1.1, 0.0) * 0.42) + smoothstep(0.0, 1.0, s) * (0.36 * (1.0 - smoothstep(9.0, 26.0, s)) + 0.09 * (1.0 - s / ${TAIL.toFixed(1)}))) * wave.z;
  h *= 0.78 + 0.14 * sin(z * 1.9 + x * 0.7 + info.x * 5.0) + 0.1 * sin(z * 4.3 - info.x * 7.0) + 0.05 * sin(z * 6.1 + x * 2.0 + info.x * 11.0);
  float d = deckAt(x);
  vPos = vec3(x, d + h + 0.012, z);
  float open = step(d - 0.6, roofAt(vPos.xz)) * smoothstep(84.0, 82.0, x) * smoothstep(-22.0, -19.0, x);
  float dist = length(vPos - eye);
  vCol = vec4(lightAt(vPos + vec3(0.0, 0.5, 0.0), (vPos - eye) / max(dist, 0.01)), open);
  vMore = vec3(s, h, exp(-dist * dist * fall.z * fall.z));
  vAt = vec2(z, x);
  gl_Position = viewProjection * vec4(vPos, 1.0);
}`;

Effect.ShadersStore['washFragmentShader'] = `
precision highp float;
varying vec2 vAt; varying vec4 vCol; varying vec3 vPos; varying vec3 vMore;
uniform sampler2D ripple; uniform vec4 wave; uniform vec4 info; uniform vec3 eye;
void main(){
  float s = vMore.x, h = vMore.y;
  // the water runs with the wave, and falls down its front
  vec2 run = vec2(vPos.z * 0.13, (vPos.x - wave.x * 0.6) * 0.11 + vPos.y * 0.3);
  vec3 a = texture2D(ripple, run).xyz * 2.0 - 1.0, b = texture2D(ripple, run * 2.3 + vec2(0.31, info.x * 0.21)).xyz * 2.0 - 1.0, c = texture2D(ripple, run * 6.1 - vec2(info.x * 0.17, 0.4)).xyz * 2.0 - 1.0;
  float n = a.x + a.y + 0.8 * (b.x - b.y) + 0.55 * (c.x + c.y);
  // white where it breaks and in torn streaks behind it, dark green where the water stands thick, at the end only wet
  float crest = smoothstep(0.55, 1.5, h), foam = smoothstep(0.62 - 0.36 * crest * exp(-s * 0.25) - 0.26 * exp(-s * 0.05), 1.05, 0.5 + n * 0.62);
  vec3 up = normalize(vec3(a.x * 0.5 + b.x * 0.4 + c.x * 0.3 + wave.y * crest * 0.9, 1.0, a.y * 0.5 + b.y * 0.4 + c.y * 0.3)), v = normalize(eye - vPos);
  float fres = 0.04 + 0.96 * pow(1.0 - max(dot(up, v), 0.22), 5.0), shade = 0.52 + 0.48 * clamp(up.y * 0.8 + 0.35 * up.x * wave.y, 0.0, 1.0);
  vec3 water = mix(vec3(0.17, 0.23, 0.225), vec3(0.055, 0.115, 0.11), smoothstep(0.1, 1.2, h)) + fres * 0.55;
  vec3 col = vCol.rgb * mix(water, vec3(0.74, 0.79, 0.81) * shade, foam) * vMore.z;
  // white water shows against the darkest night
  col = max(col, (vec3(0.022, 0.027, 0.032) + vec3(0.1, 0.122, 0.146) * foam) * shade);
  float a0 = vCol.a * smoothstep(0.004, 0.11, h + n * 0.02) * mix(0.42 + 0.45 * smoothstep(0.1, 0.8, h), 0.96, foam) * (0.5 + 0.5 * wave.z);
  // from behind one sees its back, not its front through it
  if ((vPos.x - eye.x) * wave.y > 0.0) a0 *= smoothstep(0.75, 1.25, s);
  gl_FragColor = vec4(col * a0, a0);
}`;

Effect.ShadersStore['sprayVertexShader'] = `${HEAD}
void main(){
  float n = info.x / ${LIFE.toFixed(2)} + color.w, k = floor(n), t = (n - k) * ${LIFE.toFixed(2)};
  vec3 q = fract(sin(vec3(k * 12.9898 + color.x * 78.233, k * 39.425 + color.y * 11.135, k * 7.13 + color.z * 53.71)) * 43758.5453);
  float x0 = wave.x - wave.y * (wave.w * t + 0.6), z0 = (q.x * 2.0 - 1.0) * 13.4, d = deckAt(x0);
  // up high where it hits something: the breakwater, the stacks
  float up = (3.2 + 5.2 * q.y * q.y) * wave.z, k2 = 1.0 - 0.35 * t;
  vec3 v = vec3(wave.y * wave.w * (0.25 + 0.4 * q.z), up, (q.z - 0.5) * 3.0);
  vPos = vec3(x0, d + 0.8, z0) + v * t * k2 + vec3(0.0, -4.9 * t * t, 0.0);
  vec3 to = vPos - eye;
  float dist = length(to), size = (0.12 + 0.5 * q.z) * (0.5 + 1.6 * t);
  vec3 side0 = normalize(vec3(to.z, 0.0, -to.x) + 1e-4), top0 = cross(to / max(dist, 0.01), side0);
  vec3 at = vPos + (side0 * position.x + top0 * (position.y * 2.0 - 1.0)) * size;
  float run = step(x0, 83.0) * step(-20.0, x0), f = exp(-dist * dist * fall.z * fall.z);
  vCol = vec4(lightAt(vPos, to / max(dist, 0.01)) * f, run * wave.z * (1.0 - t / ${LIFE.toFixed(2)}) * 0.5 * smoothstep(0.4, 1.6, dist) * f);
  vAt = position.xy;
  vMore = q;
  gl_Position = vCol.a < 0.004 || vPos.y < d - 0.2 ? vec4(2.0, 2.0, 2.0, 1.0) : viewProjection * vec4(at, 1.0);
}`;

Effect.ShadersStore['sprayFragmentShader'] = `
precision highp float;
varying vec2 vAt; varying vec4 vCol; varying vec3 vMore; varying vec3 vPos;
uniform sampler2D ripple;
void main(){
  vec2 p = vec2(vAt.x, vAt.y * 2.0 - 1.0);
  float n = texture2D(ripple, p * 0.09 + vMore.xy).x, a = smoothstep(1.0, 0.1, length(p)) * smoothstep(0.38, 0.62, n) * vCol.a;
  gl_FragColor = vec4(max(vCol.rgb, vec3(0.085, 0.104, 0.124)) * a, a * 0.8);
}`;

Effect.ShadersStore['poolVertexShader'] = `${HEAD}
void main(){
  // pool: how deep at the wall, slope, side, where that wall is; room: x from, x to, floor
  float wide = pool.x / max(pool.y, 0.001), x = mix(room.x, room.y, position.x), z = pool.w - pool.z * position.y * wide;
  float swash = 0.028 * sin(z * 1.7 + info.x * 1.9 + x * 0.21) + 0.022 * sin(x * 0.83 - info.x * 1.3);
  float h = pool.x - position.y * wide * pool.y;
  vPos = vec3(x, room.z + h + swash * smoothstep(0.0, 0.2, h), z);
  float dist = length(vPos - eye);
  vec3 to = (vPos - eye) / max(dist, 0.01), r = vec3(to.x, abs(to.y), to.z);
  // (the light right at the wall and under the floor is none: a step into the room)
  vCol = vec4(lightAt(vec3(x, room.z + 1.1, pool.w - pool.z * max(1.3, position.y * wide)), r), h);
  vMore = vec3(dist, exp(-dist * dist * fall.z * fall.z), 0.0);
  vAt = position.xy;
  gl_Position = viewProjection * vec4(vPos, 1.0);
}`;

Effect.ShadersStore['poolFragmentShader'] = `
precision highp float; precision highp sampler3D;
varying vec2 vAt; varying vec4 vCol; varying vec3 vMore; varying vec3 vPos;
uniform sampler2D ripple; uniform vec3 eye; uniform vec4 info; uniform vec4 pool; uniform vec4 room;
uniform highp sampler3D vol; uniform vec4 vol0; uniform vec4 vol1; uniform vec4 vol2;
vec3 side(vec3 p, float k){
  vec3 q = (p - vol0.xyz) * vec3(vol1.xy, vol1.x);
  vec3 c = texture(vol, vec3(q.xy * vol2.xy, (k * vol1.z + clamp(q.z, 0.5, vol1.z - 0.5)) * vol2.z)).rgb;
  return c * c * c * vol0.w;
}
void main(){
  vec3 n1 = texture2D(ripple, vPos.xz * 0.21 + info.x * vec2(0.03, 0.02)).xyz * 2.0 - 1.0, n2 = texture2D(ripple, vPos.xz * 0.53 - info.x * vec2(0.025, 0.04)).xyz * 2.0 - 1.0;
  vec3 n = normalize(vec3((n1.x + n2.x) * 0.3, 1.0, (n1.y + n2.y) * 0.3 + pool.y * pool.z)), v = normalize(eye - vPos);
  float fres = 0.03 + 0.97 * pow(1.0 - max(dot(n, v), 0.0), 5.0);
  vec3 r = reflect(-v, n);
  r.y = abs(r.y);
  // what the lamps above throw at it, a little way along the mirrored ray
  vec3 p = vPos + r * 1.6;
  p.y = max(p.y, room.z + 1.0);
  p.z = pool.w - pool.z * max(1.3, pool.z * (pool.w - p.z));
  vec3 mir = side(p, 2.0) * r.y * r.y + side(p, r.x > 0.0 ? 0.0 : 1.0) * r.x * r.x + side(p, r.z > 0.0 ? 4.0 : 5.0) * r.z * r.z;
  float h = vCol.a;
  vec3 body = vCol.rgb * mix(vec3(0.17, 0.2, 0.18), vec3(0.07, 0.1, 0.092), smoothstep(0.0, 0.5, h));
  float foam = smoothstep(0.55, 0.95, n1.x + n2.y + 0.75 * smoothstep(0.07, 0.0, h)) * 0.35;
  vec3 col = mix(mix(body, mir * 1.4, fres) + mir * 0.35 * pow(max(n.x * n.x + n.z * n.z, 0.0) * 6.0, 2.0) * 0.25, vCol.rgb * 0.62, foam);
  float a = smoothstep(0.0, 0.035, h) * mix(0.5, 0.94, smoothstep(0.02, 0.4, h));
  a = max(a, fres * smoothstep(0.0, 0.03, h));
  gl_FragColor = vec4(col * a * vMore.y, a);
}`;

const NUMBERS = ['info', 'fall', 'rect', 'vol0', 'vol1', 'vol2', 'sky', 'wave', 'pool', 'room'] as const;

/** A grid from 0 to 1, or `n` loose quads that know four random numbers each. */
function plane(name: string, nx: number, ny: number, scene: Scene, loose = false): Mesh {
  const at: number[] = [], seed: number[] = [], idx: number[] = [];
  if (loose)
    for (let i = 0; i < nx * ny; i++) {
      const s = [Math.random(), Math.random(), Math.random(), Math.random()];
      for (const [x, y] of [[-1, 0], [1, 0], [1, 1], [-1, 1]] as const) at.push(x, y, 0), seed.push(...s);
      idx.push(...[0, 1, 2, 0, 2, 3].map((v) => v + i * 4));
    }
  else {
    for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) at.push(i / nx, j / ny, 0), seed.push(0, 0, 0, 0);
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const a = j * (nx + 1) + i;
      idx.push(a, a + 1, a + nx + 2, a, a + nx + 2, a + nx + 1);
    }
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

export class SurgeView {
  private readonly parts = {} as Record<'wash' | 'spray' | 'pool', { mesh: Mesh; mat: ShaderMaterial }>;
  private readonly num = Object.fromEntries(NUMBERS.map((k) => [k, new Vector4()])) as Record<(typeof NUMBERS)[number], Vector4>;
  private warm = false;

  constructor(private readonly scene: Scene, q: QualityProfile, private readonly d: StormDef, private readonly i: number, ripple: BaseTexture | null) {
    const fine = q.waterDetail >= 2 ? 1 : q.waterDetail >= 1 ? 0.7 : 0.45;
    const make = (name: 'wash' | 'spray' | 'pool', mesh: Mesh) => {
      const mat = new ShaderMaterial(`${name}Mat`, scene, { vertex: name, fragment: name }, { attributes: ['position', 'color'], uniforms: ['viewProjection', 'eye', ...NUMBERS], samplers: ['top', 'vol', 'ripple'], needAlphaBlending: true });
      mat.alphaMode = Constants.ALPHA_PREMULTIPLIED;
      mat.backFaceCulling = false;
      mat.disableDepthWrite = true;
      for (const [k, v] of Object.entries(this.num)) mat.setVector4(k, v);
      if (ripple) mat.setTexture('ripple', ripple);
      mesh.material = mat;
      this.parts[name] = { mesh, mat };
    };
    make('pool', plane('pool', Math.round(60 * fine), 10, scene));
    make('wash', plane('wash', Math.round(48 * fine), Math.round(84 * fine), scene));
    make('spray', plane('spray', Math.round(620 * fine), 1, scene, true));
  }

  /** Everything at once, for its shaders. */
  all(on: boolean): void {
    this.warm = on;
    this.feed(this.scene.activeCamera);
    for (const p of Object.values(this.parts)) p.mesh.setEnabled(on);
  }

  /** The storm as this match's weather has it. */
  private of(m: Machines | null): StormDef {
    const d = m?.defs[this.i];
    return d?.kind === 'storm' ? d : this.d;
  }

  /** How it leans, and where the wave is on its way to the ship. `sea`: how rough this weather is. */
  swell(m: Machines | null, now: number, sea: number, crest: Vector4): number | null {
    const d = this.of(m), s = m?.state[this.i];
    if (!s) return null;
    const w = waveAt(d, now), dir = Math.sign(d.to - d.from), t = w.next - now < d.warn ? now - w.next : w.n >= 0 ? now - w.at : -d.warn;
    // it is seen coming, breaks, and runs on along the hull
    crest.set(d.from + dir * d.speed * t, (d.wake ? 1.6 : 8.5) * Math.min(1, Math.max(0, (d.warn + t) / 5)) * Math.max(0, 1 - Math.max(0, t - 5) / 3), 24, 0);
    return lean(d, s, now, 0.45 + 0.55 * sea);
  }

  update(m: Machines | null, now: number, cam: Camera): void {
    if (this.warm) return;
    const d = this.of(m), s = m?.state[this.i], n = this.num, x = front(d, now), l = s ? listing(d, s, now) : { k: 0, side: 1 as const }, w = waveAt(d, now);
    const dir = Math.sign(d.to - d.from), run = x === null ? 1 : Math.abs(x - d.from) / Math.abs(d.to - d.from);
    // the water runs off for a while after the front has come to rest
    const since = w.n < 0 ? Infinity : now - w.at - Math.abs(d.to - d.from) / d.speed, still = x === null ? Math.max(0, 1 - since / 5) : 1;
    n.wave.set(x ?? d.to, dir, (1 - 0.4 * run) * still, d.speed);
    const slope = Math.tan(d.lean.by * l.k);
    n.pool.set(d.hold.deep * l.k, slope, l.side, l.side > 0 ? d.hold.max.z : d.hold.min.z);
    n.room.set(d.hold.min.x, d.hold.max.x, d.hold.min.y, 0);
    n.info.x = now % 1000;
    const light = !!worldLight.roofTop && !!worldLight.vol;
    this.parts.wash.mesh.setEnabled(light && !d.wake && w.n >= 0 && still > 0);
    this.parts.spray.mesh.setEnabled(light && x !== null);
    this.parts.pool.mesh.setEnabled(light && l.k > 0.02);
    if (light && w.n >= 0) this.feed(cam);
  }

  private feed(cam: Camera | null): void {
    const w = worldLight, g = w.grid, s = this.scene, n = this.num;
    n.fall.set(0, 0, s.fogDensity, 0);
    n.rect.set(...w.roofRect);
    n.sky.set(s.fogColor.r, s.fogColor.g, s.fogColor.b, g && w.vol ? 1 : 0);
    if (g) {
      n.vol0.set(g.x - g.cell / 2, g.y - g.cellY / 2, g.z - g.cell / 2, w.volRange);
      n.vol1.set(1 / g.cell, 1 / g.cellY, g.nz, w.flash);
      n.vol2.set(1 / g.nx, 1 / g.ny, 1 / (g.nz * 6), 0);
    }
    for (const { mat } of Object.values(this.parts)) {
      if (cam) mat.setVector3('eye', cam.globalPosition);
      if (w.roofTop) mat.setTexture('top', w.roofTop);
      if (w.vol) mat.setTexture('vol', w.vol);
    }
  }

  dispose(): void {
    for (const p of Object.values(this.parts)) {
      p.mesh.dispose(false, false);
      p.mat.dispose(true, false);
    }
  }
}
