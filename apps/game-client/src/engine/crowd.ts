/**
 * The infected of Night Watch: up to eighty bodies at once for a handful of draw calls. All movements of a body lie ready as one picture
 * (a row for each moment, three texels for each joint; blender/people/infected.py), and the graphics card picks out of it where every
 * corner is. Each body is drawn once near and once far, as copies that differ in place, moment, blood and brightness. A movement runs
 * on between two moments and passes over into the next one, so nobody jumps from one pose into another.
 */
import {
  Constants, Mesh, MaterialPluginBase, PBRMaterial, Quaternion, RawTexture, RegisterClass, Texture, Vector3, VertexData, Matrix, Color3,
  type AbstractMesh, type Material, type MaterialDefines, type Scene, type SubMesh, type UniformBuffer, type AbstractEngine,
} from './babylon';
import { getUnpacked } from '../core/files';
import { limitLights } from './lightLimit';
import { warm } from './bodyHeat';
import { worldPlugin } from './world/worldLight';

export type Clip = 'idle' | 'walk' | 'limp' | 'run' | 'claw' | 'back' | 'front' | 'sway' | 'stagger' | 'dash' | 'slam' | 'sink' | 'drag' | 'scream' | 'crawl';
interface BodyFile {
  parts: [number, number][];
  frames: number;
  at: number;
  tall: number;
  head: [number, number, number];
}
interface Index {
  fps: number;
  joints: number;
  loops: Clip[];
  bodies: Record<string, BodyFile>;
  clips: Record<Clip, [number, number]>;
}
/** How fast each way of walking gets on when it runs at its own speed (m/s), measured at the feet that stand on the ground. */
export const STRIDE: Partial<Record<Clip, number>> = { walk: 0.62, limp: 0.62, stagger: 1.2, drag: 0.5, dash: 3.4, run: 4.2, crawl: 0.9 };

/** Room for so many copies of one body, near and far each. */
const MOST = 40;

class SwarmPlugin extends MaterialPluginBase {
  poses: RawTexture | null = null;

  constructor(material: Material) {
    super(material, 'Swarm', 150, { SWARM: false });
    this.registerForExtraEvents = true;
    this._enable(true);
  }

  override getClassName(): string {
    return 'SwarmPlugin';
  }
  override isCompatible(lang: number): boolean {
    return lang === 0;
  }
  override prepareDefinesBeforeAttributes(d: MaterialDefines, _s: Scene, mesh: AbstractMesh): void {
    d['SWARM'] = (mesh as Mesh).isVerticesDataPresent('swJoint');
  }
  override getAttributes(a: string[], _s: Scene, mesh: AbstractMesh): void {
    if ((mesh as Mesh).isVerticesDataPresent('swJoint')) a.push('swJoint', 'swWeight', 'swPose', 'swLook');
  }
  override getSamplers(s: string[]): void {
    s.push('swPoses');
  }
  override hardBindForSubMesh(_u: UniformBuffer, _s: Scene, _e: AbstractEngine, sub: SubMesh): void {
    if (this.poses) sub.effect?.setTexture('swPoses', this.poses);
  }
  override isReadyForSubMesh(): boolean {
    return !this.poses || this.poses.isReady();
  }
  override hasTexture(t: unknown): boolean {
    return t === this.poses;
  }
  override getCustomCode(type: string): { [k: string]: string } | null {
    if (type === 'vertex')
      return {
        CUSTOM_VERTEX_DEFINITIONS: `#ifdef SWARM
uniform highp sampler2D swPoses;
attribute vec4 swJoint; attribute vec4 swWeight; attribute vec4 swPose; attribute vec4 swLook; varying vec4 vSw;
mat4 swRow(int j, int f){
  return mat4(texelFetch(swPoses, ivec2(j*3, f), 0), texelFetch(swPoses, ivec2(j*3+1, f), 0), texelFetch(swPoses, ivec2(j*3+2, f), 0), vec4(0.0,0.0,0.0,1.0));
}
mat4 swAt(int f){
  return swRow(int(swJoint.x), f)*swWeight.x+swRow(int(swJoint.y), f)*swWeight.y+swRow(int(swJoint.z), f)*swWeight.z+swRow(int(swJoint.w), f)*swWeight.w;
}
#endif`,
        CUSTOM_VERTEX_UPDATE_POSITION: `#ifdef SWARM
int swA=int(mod(swPose.x, 1024.0)), swB=int(swPose.x/1024.0);
mat4 swM=swAt(swA)*(1.0-swPose.y)+swAt(swB)*swPose.y;
if(swPose.w>0.004) swM=swM*(1.0-swPose.w)+swAt(int(swPose.z))*swPose.w;
positionUpdated=(vec4(positionUpdated,1.0)*swM).xyz;
#endif`,
        CUSTOM_VERTEX_UPDATE_NORMAL: `#ifdef SWARM
#ifdef NORMAL
normalUpdated=normalize((vec4(normalUpdated,0.0)*swM).xyz);
#endif
#endif`,
        CUSTOM_VERTEX_MAIN_END: `#ifdef SWARM
vSw=swLook; vSw.w=position.y;
#endif`,
      };
    return {
      CUSTOM_FRAGMENT_DEFINITIONS: `#ifdef SWARM
varying vec4 vSw;
float swN(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.0-2.0*f);vec4 h=fract(sin(vec4(dot(i,vec2(127.1,311.7)),dot(i+vec2(1.0,0.0),vec2(127.1,311.7)),dot(i+vec2(0.0,1.0),vec2(127.1,311.7)),dot(i+vec2(1.0,1.0),vec2(127.1,311.7))))*43758.5453);return mix(mix(h.x,h.y,f.x),mix(h.z,h.w,f.x),f.y);}
#endif`,
      // blood comes through where it was hit; no two of them have the same cloth
      CUSTOM_FRAGMENT_UPDATE_ALBEDO: `#ifdef SWARM
{ float n=swN(vMainUV1*22.0+vSw.z*7.0)*0.65+swN(vMainUV1*61.0)*0.35, b=smoothstep(0.86-vSw.y*0.62, 0.98-vSw.y*0.5, n);
surfaceAlbedo=mix(surfaceAlbedo*vSw.x, vec3(0.075,0.006,0.005), b*step(0.01,vSw.y)); }
#endif`,
    };
  }
}
RegisterClass('BABYLON.SwarmPlugin', SwarmPlugin);

interface Body {
  id: string;
  file: BodyFile;
  meshes: [Mesh, Mesh];
  mats: [Float32Array, Float32Array];
  pose: [Float32Array, Float32Array];
  look: [Float32Array, Float32Array];
  n: [number, number];
  owned: { dispose(): void }[];
}

/** One of them as this picture shows it. Whoever draws keeps it from picture to picture. */
export class Walker {
  clip: Clip = 'idle';
  /** Seconds into the movement. */
  t = 0;
  /** The pose it comes out of, and how much of it is left. */
  private from = 0;
  private left = 0;
  private secs = 0.2;
  blood = 0;
  constructor(readonly body: number, readonly tint: number, readonly seed: number) {}

  play(c: Clip, crowd: Crowd, secs = 0.22, t = 0): void {
    if (c === this.clip) return;
    this.from = crowd.frame(this.clip, this.t);
    this.left = 1;
    this.secs = secs;
    this.clip = c;
    this.t = t;
  }
  step(dt: number, rate: number): void {
    this.t += dt * rate;
    this.left = Math.max(0, this.left - dt / this.secs);
  }
  pose(crowd: Crowd, out: Float32Array, o: number): void {
    const [a, n] = crowd.index.clips[this.clip], loop = crowd.index.loops.includes(this.clip), f = this.t * crowd.index.fps;
    const p = loop ? ((f % n) + n) % n : Math.min(n - 1.001, Math.max(0, f)), i = Math.floor(p), b = loop ? (i + 1) % n : Math.min(n - 1, i + 1);
    const w = this.left * this.left * (3 - 2 * this.left);
    out[o] = a + i + 1024 * (a + b);
    out[o + 1] = p - i;
    out[o + 2] = this.from;
    out[o + 3] = w;
  }
}

const M = new Matrix(), Q = new Quaternion(), P = new Vector3(), S = new Vector3();

export class Crowd {
  readonly bodies: Body[] = [];
  /** From here on the coarse body is enough (m). */
  near = 13;

  private constructor(private readonly scene: Scene, readonly index: Index) {}

  static async load(scene: Scene, base: string, small: boolean, onStep: (n: number, of: number) => void = () => {}): Promise<Crowd> {
    const dir = `${base}assets/infected/`, index = (await (await fetch(`${dir}index.json`)).json()) as Index, c = new Crowd(scene, index), all = Object.entries(index.bodies);
    let n = 0;
    c.bodies.push(...(await Promise.all(all.map(async ([id, f]) => {
      const raw = await getUnpacked(`${dir}${id}.gz`), b = c.build(id, f, raw, dir, small);
      onStep(++n, all.length);
      return b;
    }))));
    if (small) c.near = 8;
    return c;
  }

  frame(c: Clip, t: number): number {
    const [a, n] = this.index.clips[c], f = Math.floor(t * this.index.fps);
    return a + (this.index.loops.includes(c) ? ((f % n) + n) % n : Math.min(n - 1, Math.max(0, f)));
  }
  /** Seconds one movement takes. */
  length(c: Clip): number {
    return this.index.clips[c][1] / this.index.fps;
  }

  private build(id: string, f: BodyFile, raw: Uint8Array<ArrayBuffer>, dir: string, small: boolean): Body {
    const { scene, index } = this, owned: { dispose(): void }[] = [], w = index.joints * 3;
    const half = new Uint16Array(raw.buffer, raw.byteOffset + f.at, w * 4 * f.frames);
    const poses = new RawTexture(half, w, f.frames, Constants.TEXTUREFORMAT_RGBA, scene, false, false, Constants.TEXTURE_NEAREST_SAMPLINGMODE, Constants.TEXTURETYPE_HALF_FLOAT);
    poses.wrapU = poses.wrapV = Constants.TEXTURE_CLAMP_ADDRESSMODE;
    const m = new PBRMaterial(`infected_${id}`, scene);
    m.albedoTexture = new Texture(`${dir}${id}.webp`, scene, false, true);
    if (!small) m.bumpTexture = new Texture(`${dir}${id}_n.webp`, scene, false, true);
    m.albedoColor = Color3.White();
    m.metallic = 0;
    m.roughness = 0.82;
    m.usePhysicalLightFalloff = false;
    m.backFaceCulling = false;
    limitLights(m, 4);
    new SwarmPlugin(m).poses = poses;
    warm(m);
    const lit = worldPlugin(m);
    if (lit) lit.lift = 1.9;
    owned.push(poses, { dispose: () => m.dispose(false, true) });
    let o = 0;
    const pad = (n: number) => Math.ceil(n / 4) * 4;
    const meshes = f.parts.map(([v, t], k) => {
      const F = (n: number) => { const a = new Float32Array(raw.buffer, raw.byteOffset + o, n); o += n * 4; return a; };
      const B = (n: number) => { const a = raw.slice(o, o + n); o += pad(n); return a; };
      const d = new VertexData(), me = new Mesh(`infected_${id}${k}`, scene);
      d.positions = F(v * 3);
      d.normals = F(v * 3);
      d.uvs = F(v * 2);
      const j = B(v * 4), g = B(v * 4);
      d.indices = new Uint16Array(raw.slice(o, o + t * 6).buffer);
      o += pad(t * 6);
      d.applyToMesh(me);
      me.setVerticesData('swJoint', Float32Array.from(j), false, 4);
      me.setVerticesData('swWeight', Float32Array.from(g, (x) => x / 255), false, 4);
      me.material = m;
      me.isPickable = false;
      me.alwaysSelectAsActiveMesh = true;
      me.receiveShadows = k === 0;
      me.metadata = { swarm: true };
      return me;
    }) as [Mesh, Mesh];
    const buf = (n: number) => [new Float32Array(MOST * n), new Float32Array(MOST * n)] as [Float32Array, Float32Array];
    const b: Body = { id, file: f, meshes, mats: buf(16), pose: buf(4), look: buf(4), n: [0, 0], owned };
    for (const k of [0, 1] as const) {
      // one copy without size keeps the shader
      b.mats[k][15] = 1;
      b.mats[k][13] = -5000;
      meshes[k].thinInstanceSetBuffer('matrix', b.mats[k], 16, false);
      meshes[k].thinInstanceSetBuffer('swPose', b.pose[k], 4, false);
      meshes[k].thinInstanceSetBuffer('swLook', b.look[k], 4, false);
      meshes[k].thinInstanceCount = 1;
    }
    return b;
  }

  get sources(): Mesh[] {
    return this.bodies.flatMap((b) => b.meshes);
  }

  begin(): void {
    for (const b of this.bodies) b.n[0] = b.n[1] = 0;
  }
  /** `tilt`: leaning forward (rad). */
  add(w: Walker, x: number, y: number, z: number, yaw: number, eye: Vector3, scale = 1, tilt = 0): void {
    const b = this.bodies[w.body]!, k = (x - eye.x) ** 2 + (y - eye.y) ** 2 + (z - eye.z) ** 2 < this.near * this.near && b.n[0] < MOST ? 0 : 1;
    if (b.n[k] >= MOST) return;
    const i = b.n[k]++;
    Quaternion.RotationYawPitchRollToRef(yaw, tilt, 0, Q);
    Matrix.ComposeToRef(S.setAll(scale), Q, P.set(x, y, z), M);
    M.copyToArray(b.mats[k], i * 16);
    w.pose(this, b.pose[k], i * 4);
    b.look[k].set([w.tint, w.blood, w.seed, 0], i * 4);
  }
  end(): void {
    for (const b of this.bodies)
      for (const k of [0, 1] as const) {
        const m = b.meshes[k];
        if (!b.n[k]) {
          b.mats[k].fill(0, 0, 16);
          b.mats[k][15] = 1;
          b.mats[k][13] = -5000;
        }
        m.thinInstanceCount = Math.max(1, b.n[k]);
        m.isVisible = b.n[k] > 0;
        if (!m.isVisible) continue;
        m.thinInstanceBufferUpdated('matrix');
        m.thinInstanceBufferUpdated('swPose');
        m.thinInstanceBufferUpdated('swLook');
      }
  }

  dispose(): void {
    for (const b of this.bodies) {
      for (const m of b.meshes) m.dispose();
      for (const o of b.owned) o.dispose();
    }
    this.bodies.length = 0;
  }
}
