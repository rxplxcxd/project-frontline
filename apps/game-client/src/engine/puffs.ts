import type { CollisionWorld } from '@frontline/game-core';
import { Color3, Constants, Effect, Mesh, ShaderMaterial, Vector3, VertexData, type Camera, type Scene } from './babylon';
import type { FxPictures } from './fxPictures';

/**
 * Smoke, dust, fire and thrown dirt as camera-facing sprites in one draw call.
 *
 * Every sprite carries its own colour, heat, dissolve and light share, and premultiplied blending
 * lets glowing and covering sprites sit in the same sorted list, so fire is hidden by the smoke in
 * front of it. The shader lights each sprite like a ball of smoke from the sun's side, eats it away
 * along its own structure instead of fading it flat, and thins it out near the ground and near the
 * eye, so no sprite ends in a hard line. Atlas: assets/fx/puffs.webp (tools/fx/atlas.py).
 */
export const CELL = { billow: 0, cloud: 1, lumps: 2, wisp: 3, ragged: 4, flame: 6, fire: 8, blast: 10, dirt: 12, clods: 13, star: 14, glow: 15 } as const;

export interface Puff {
  x: number; y: number; z: number;
  vx: number; vy: number; vz: number;
  /** Seconds lived (negative: still waiting) and the full life. */
  t: number; life: number;
  /** Diameter at birth and at the end (m). */
  s0: number; s1: number;
  /** Turn (rad); add MIRROR to show the picture the other way round, FLAT to lay it down. */
  rot: number; spin: number;
  cell: number;
  r: number; g: number; b: number; a: number;
  /** Fire at birth (0 none, 1 orange, 2 white-hot) and how fast it cools (1/s). */
  heat: number; cool: number;
  /** 0 covers what is behind it, 1 only adds light. */
  add: number;
  /** Share of the sun (0 indoors) and of the surrounding light (0 = glows by itself). */
  sun: number; lit: number;
  /** Height of the ground below and of the ceiling above. */
  ground: number; ceil: number;
  /** Air drag (1/s) and lift (m/s²). */
  drag: number; rise: number;
  /** Fade-in time (s). */
  soft: number;
  /** Placed by its owner every frame: no motion, no ageing. */
  held: boolean;
  /** Dissolve 0..1 (set from the age unless held). */
  erode: number;
}

/** Added to a sprite's turn: left and right change places. */
export const MIRROR = 100;
/** Added to a sprite's turn: it lies on the ground (the glow of a fire around it). `sun` and `ceil` then hold how much the ground rises towards +x and +z. */
export const FLAT = 200;
const FLOATS = 16;

Effect.ShadersStore['puffVertexShader'] = `
precision highp float;
attribute vec3 position;
attribute vec4 world0; attribute vec4 world1; attribute vec4 world2; attribute vec4 world3;
uniform mat4 view; uniform mat4 projection;
varying vec2 vUv; varying vec2 vRel; varying vec4 vCol; varying vec4 vMisc; varying vec3 vWorld; varying vec4 vDepth; varying float vCeil;
void main(){
  vec2 q = position.xy * 2.0;
  float kind = floor((world1.x + 50.0) / 100.0), turned = mod(kind, 2.0), flat_ = step(1.5, kind), turn = world1.x - kind * 100.0, c = cos(turn), s = sin(turn);
  vec2 r = vec2(c*q.x - s*q.y, s*q.x + c*q.y);
  vec4 vp = view * vec4(world0.xyz, 1.0);
  // light spills over the ground and walls around it: glowing sprites stand a little nearer to the eye
  float push = world1.w * min(min(world0.w * 0.45, 1.3), vp.z * 0.5) / max(length(vp.xyz), 0.01);
  vp.xyz *= 1.0 - push;
  vp.xy += r * world0.w * 0.5 * (1.0 - push);
  vec3 right = vec3(view[0][0], view[1][0], view[2][0]);
  vec3 up = vec3(view[0][1], view[1][1], view[2][1]);
  vWorld = world0.xyz + (right*r.x + up*r.y) * world0.w * 0.5;
  // the picture's number, and behind the point its share of the surrounding light
  float cell = floor(world1.z), lit = (world1.z - cell) * 2.0;
  float cx = mod(cell, 4.0), cy = floor(cell / 4.0);
  vUv = vec2((cx + 0.5 + q.x*(0.496 - turned*0.992)) * 0.25, 1.0 - (cy + 0.5 - q.y*0.496) * 0.25);
  vRel = r; vCol = world2; vMisc = vec4(world3.xyz, lit); vCeil = world3.w;
  if (flat_ > 0.5) {
    vec2 d = r * world0.w * 0.5;
    vp = view * vec4(world0.x + d.x, world0.y + d.x * world3.y + d.y * world3.w, world0.z + d.y, 1.0);
    vMisc.y = 0.0; vCeil = 1e4;
  }
  vDepth = vec4(world1.y, world1.w, vp.z, world0.w);
  gl_Position = projection * vp;
}`;

Effect.ShadersStore['puffFragmentShader'] = `
precision highp float;
varying vec2 vUv; varying vec2 vRel; varying vec4 vCol; varying vec4 vMisc; varying vec3 vWorld; varying vec4 vDepth; varying float vCeil;
uniform sampler2D atlas; uniform mat4 view;
uniform vec3 sunDir; uniform vec3 sunCol; uniform vec3 sky; uniform vec3 bounce; uniform vec3 fogCol; uniform float fogDensity;
void main(){
  vec3 t = texture2D(atlas, vUv).rgb;
  float e = vMisc.z;
  float body = t.g * (0.55 + 0.45 * t.r);
  // thick smoke has an outline, thin dust only its wisps
  float cov = smoothstep(e, e + mix(1.0, 0.32, smoothstep(0.1, 0.72, vCol.a)), body) * (1.0 - e * 0.35);
  // light has no edge to eat away: it keeps the soft falloff of the picture
  cov = mix(cov, body * body, vDepth.y);
  float a = cov * vCol.a;
  // where it meets the ground; what glows would show even the last trace of itself as a line
  float gr = smoothstep(0.0, 0.12 + vDepth.w * 0.22, vWorld.y - vDepth.x + 0.03);
  a *= mix(gr, gr * gr, min(1.0, vMisc.x));
  a *= smoothstep(0.0, 0.1 + vDepth.w * 0.2, vCeil - vWorld.y + 0.03);
  a *= smoothstep(0.12, 0.35 + min(vDepth.w, 1.6) * 0.45, vDepth.z);
  if (a < 0.004) discard;
  vec3 right = vec3(view[0][0], view[1][0], view[2][0]);
  vec3 up = vec3(view[0][1], view[1][1], view[2][1]);
  vec3 fwd = vec3(view[0][2], view[1][2], view[2][2]);
  float r2 = min(1.0, dot(vRel, vRel));
  vec3 n = normalize(right*vRel.x + up*vRel.y - fwd*(sqrt(1.0 - r2)*0.8 + 0.2 + (t.r - 0.5)*0.6));
  float sn = clamp(dot(n, -sunDir)*0.5 + 0.5, 0.0, 1.0);
  // thin edges let the sun through: a bright rim when it stands behind the smoke
  float rim = pow(clamp(dot(fwd, -sunDir), 0.0, 1.0), 4.0) * (1.0 - t.b) * 0.9;
  vec3 light = mix(bounce, sky, n.y*0.5 + 0.5) * (0.7 + 0.45*t.r) + sunCol * (sn*sn*(0.45 + 0.75*t.r) + rim) * vMisc.y;
  vec3 col = vCol.rgb * mix(vec3(0.8 + 0.4*t.r), light, vMisc.w);
  // a fireball cools from its hollows outward: soot shows between the parts that still burn
  float hot = t.r * t.r * (3.0 - 2.0 * t.r);
  float h = vMisc.x * (0.1 + 1.15*hot) * (0.5 + 0.5*t.b);
  vec3 fire = vec3(1.0, 0.24, 0.04)*smoothstep(0.05, 0.55, h)*1.3 + vec3(1.0, 0.5, 0.13)*smoothstep(0.4, 1.0, h)*2.2 + vec3(1.0, 0.86, 0.62)*smoothstep(0.85, 1.7, h)*4.0;
  col = mix(col + fire * 0.3, fire, clamp(h*2.4 + vDepth.y, 0.0, 1.0));
  float d = vDepth.z * fogDensity;
  float f = exp(-d*d);
  col = col*f + fogCol*(1.0 - f)*(1.0 - vDepth.y);
  gl_FragColor = vec4(col*a, a*(1.0 - vDepth.y));
}`;

export class PuffSystem {
  readonly mesh: Mesh;
  private mat: ShaderMaterial;
  private data: Float32Array;
  private list: Puff[] = [];
  private order: { p: Puff; d: number }[] = [];
  private sun = new Vector3(0, -1, 0);
  /** Light of a place as a share of open air (set by the stage). */
  place: ((x: number, y: number, z: number) => readonly [number, number, number]) | null = null;

  constructor(private scene: Scene, fx: FxPictures, readonly cap: number) {
    this.mat = new ShaderMaterial('puffMat', scene, { vertex: 'puff', fragment: 'puff' }, {
      attributes: ['position'],
      uniforms: ['view', 'projection', 'sunDir', 'sunCol', 'sky', 'bounce', 'fogCol', 'fogDensity'],
      samplers: ['atlas'],
      needAlphaBlending: true,
    });
    this.mat.alphaMode = Constants.ALPHA_PREMULTIPLIED;
    this.mat.backFaceCulling = false;
    this.mat.disableDepthWrite = true;
    this.mat.setTexture('atlas', fx.puffs);
    this.mesh = new Mesh('puffs', scene);
    const v = new VertexData();
    v.positions = [-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0];
    v.indices = [0, 1, 2, 0, 2, 3];
    v.applyToMesh(this.mesh);
    this.mesh.material = this.mat;
    this.mesh.isPickable = false;
    this.mesh.alwaysSelectAsActiveMesh = true;
    this.mesh.doNotSyncBoundingInfo = true;
    // meshes without an index of their own sit at MAX_VALUE; smoke goes over all of them
    this.mesh.alphaIndex = Infinity;
    // the sixteen numbers of a sprite travel in the slots of the instance matrix
    this.data = new Float32Array(cap * FLOATS);
    this.mesh.thinInstanceSetBuffer('matrix', this.data, FLOATS, false);
    // one empty instance: the shader for instances is built while the map loads
    this.mesh.thinInstanceCount = 1;
    this.mesh.setEnabled(false);
    this.light(new Vector3(-0.4, -0.8, 0.4), new Color3(1, 0.95, 0.85), new Color3(0.5, 0.55, 0.6), new Color3(0.3, 0.3, 0.3));
  }

  /** Sun direction and colour, light from the sky and from the ground (linear). */
  light(dir: Vector3, sun: Color3, sky: Color3, bounce: Color3): void {
    this.sun.copyFrom(dir).normalize();
    this.mat.setVector3('sunDir', this.sun);
    this.level = [0.6 * (sky.r * 0.3 + sky.g * 0.59 + sky.b * 0.11), 0.32 * (sun.r * 0.3 + sun.g * 0.59 + sun.b * 0.11)];
    this.mat.setColor3('sunCol', sun);
    this.mat.setColor3('sky', sky);
    this.mat.setColor3('bounce', bounce);
  }

  get count(): number {
    return this.list.length;
  }

  /** Whether the sun reaches a place: 1 or 0. */
  /** How bright something pale is there, with so much of the sun on it. */
  brightness(sun: number): number {
    return this.level[0] + this.level[1] * sun;
  }
  private level: [sky: number, sun: number] = [0.5, 0.3];

  sunOn(p: { x: number; y: number; z: number }, w: CollisionWorld): number {
    if (this.sun.y > -0.02) return 0;
    return w.raycast(p, { x: -this.sun.x, y: -this.sun.y, z: -this.sun.z }, 90, 3) ? 0 : 1;
  }

  /** `at`: where its light is taken from, when it starts too close to a wall to be lit like the air. */
  add(o: Partial<Puff> & { x: number; y: number; z: number; life: number; s0: number }, at: { x: number; y: number; z: number } = o): Puff {
    const p: Puff = {
      vx: 0, vy: 0, vz: 0, t: 0, s1: o.s0, rot: Math.random() * Math.PI * 2, spin: (Math.random() - 0.5) * 0.6, cell: CELL.billow, r: 0.6, g: 0.6, b: 0.58, a: 0.7,
      heat: 0, cool: 3, add: 0, sun: 1, lit: 1, ground: -1e4, ceil: 1e4, drag: 2, rise: 0, soft: 0.05, held: false, erode: 0, ...o,
    };
    if (this.place && p.lit > 0) {
      const k = this.place(at.x, at.y, at.z);
      p.r *= 1 + (k[0] - 1) * p.lit;
      p.g *= 1 + (k[1] - 1) * p.lit;
      p.b *= 1 + (k[2] - 1) * p.lit;
    }
    // full: the oldest free sprite makes room
    if (this.list.length >= this.cap) {
      const i = this.list.findIndex((q) => !q.held);
      if (i < 0) return p;
      this.list.splice(i, 1);
    }
    this.list.push(p);
    return p;
  }

  /** Like `add`, but it stops at walls and spreads under ceilings instead of passing through them. */
  send(o: Partial<Puff> & { x: number; y: number; z: number; life: number; s0: number }, w: CollisionWorld, at: { x: number; y: number; z: number } = o): Puff {
    const k = o.drag ?? 2, vx = o.vx ?? 0, vy = o.vy ?? 0, vz = o.vz ?? 0, len = Math.hypot(vx, vy, vz) / k, r = (o.s1 ?? o.s0) * 0.3;
    let f = 1;
    if (len > 0.2) {
      const h = w.raycast({ x: o.x, y: o.y, z: o.z }, { x: vx / k / len, y: vy / k / len, z: vz / k / len }, len + r, 2);
      if (h) f = Math.min(1, Math.max(0.06, (h.t - r) / len));
    }
    const up = w.raycast({ x: o.x + (vx / k) * f, y: o.y + (vy / k) * f, z: o.z + (vz / k) * f }, { x: 0, y: 1, z: 0 }, 9, 2);
    return this.add({ ...o, vx: vx * f, vy: vy * f, vz: vz * f, ceil: up ? up.point.y : 1e4 }, at);
  }

  has(p: Puff): boolean {
    return this.list.includes(p);
  }

  remove(p: Puff): void {
    const i = this.list.indexOf(p);
    if (i >= 0) this.list.splice(i, 1);
  }

  clear(): void {
    this.list.length = 0;
    this.mesh.setEnabled(false);
  }

  update(dt: number, cam: Camera): void {
    for (let i = this.list.length - 1; i >= 0; i--) {
      const p = this.list[i]!;
      if (p.held) continue;
      p.t += dt;
      if (p.t >= p.life) {
        this.list.splice(i, 1);
        continue;
      }
      if (p.t < 0) continue;
      const k = Math.exp(-p.drag * dt);
      p.vx *= k;
      p.vz *= k;
      p.vy = p.vy * k + p.rise * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      p.rot += p.spin * dt;
      p.erode = Math.pow(p.t / p.life, 1.7) * 0.72;
    }
    const n0 = this.list.length;
    if (!n0) {
      if (this.mesh.isEnabled()) this.mesh.setEnabled(false);
      return;
    }
    const c = cam.globalPosition;
    this.order.length = 0;
    for (const p of this.list) if (p.t >= 0) this.order.push({ p, d: (p.x - c.x) ** 2 + (p.y - c.y) ** 2 + (p.z - c.z) ** 2 });
    this.order.sort((a, b) => b.d - a.d);
    const a = this.data;
    let o = 0;
    for (const { p } of this.order) {
      const k = p.held ? 0 : p.t / p.life;
      a[o] = p.x;
      a[o + 1] = p.y;
      a[o + 2] = p.z;
      a[o + 3] = p.held ? p.s0 : p.s0 + (p.s1 - p.s0) * (1 - (1 - k) ** 2.6);
      a[o + 4] = p.rot;
      a[o + 5] = p.ground;
      a[o + 6] = p.cell + Math.min(1, p.lit) * 0.499;
      a[o + 7] = p.add;
      a[o + 8] = p.r;
      a[o + 9] = p.g;
      a[o + 10] = p.b;
      a[o + 11] = p.a * (p.held ? 1 : Math.min(1, p.t / p.soft) * Math.min(1, (1 - k) * 2.5));
      a[o + 12] = p.heat > 0 ? p.heat * Math.exp(-p.cool * Math.max(0, p.t)) : 0;
      a[o + 13] = p.sun;
      a[o + 14] = p.erode;
      a[o + 15] = p.ceil;
      o += FLOATS;
    }
    this.mat.setColor3('fogCol', this.scene.fogColor);
    this.mat.setFloat('fogDensity', this.scene.fogEnabled ? this.scene.fogDensity : 0);
    this.mesh.thinInstanceCount = this.order.length;
    this.mesh.thinInstanceBufferUpdated('matrix');
    this.mesh.setEnabled(this.order.length > 0);
  }

  dispose(): void {
    this.mesh.dispose(false, true);
  }
}
