/**
 * Sparks: hot specks drawn as streaks along the way they fly. They fall, bounce off what they hit
 * and burn out. One draw call; a streak is never thinner than a pixel, only fainter, so sparks do
 * not flicker in the distance.
 */
import type { CollisionWorld } from '@frontline/game-core';
import { Constants, Effect, Mesh, ShaderMaterial, Vector3, VertexData, type Camera, type Scene } from './babylon';

interface Spark {
  x: number; y: number; z: number;
  vx: number; vy: number; vz: number;
  t: number; life: number;
  /** Half its thickness (m) and how hot it is at birth (1 orange, 2 white). */
  w: number; heat: number;
  hops: number;
}

const FLOATS = 16;

Effect.ShadersStore['sparkVertexShader'] = `
precision highp float;
attribute vec3 position;
attribute vec4 world0; attribute vec4 world1; attribute vec4 world2; attribute vec4 world3;
uniform mat4 view; uniform mat4 projection; uniform float px;
varying vec4 vS;
void main(){
  vec3 b = (view * vec4(world0.xyz, 1.0)).xyz, a = (view * vec4(world1.xyz, 1.0)).xyz;
  vec2 s = b.xy / max(b.z, 0.05) - a.xy / max(a.z, 0.05);
  float l = length(s);
  vec2 d = l > 1e-5 ? s / l : vec2(0.0, 1.0);
  vec3 p = mix(a, b, position.y);
  float w = max(world0.w, p.z * px);
  p.xy += (vec2(-d.y, d.x) * position.x + d * (position.y * 2.0 - 1.0)) * w;
  vS = vec4(position.xy, world1.w, world0.w / w);
  gl_Position = projection * vec4(p, 1.0);
}`;
Effect.ShadersStore['sparkFragmentShader'] = `
precision highp float;
varying vec4 vS;
void main(){
  float side = 1.0 - vS.x * vS.x, h = vS.z;
  vec3 c = mix(vec3(1.0, 0.2, 0.03), vec3(1.0, 0.72, 0.4), smoothstep(0.2, 1.4, h)) * h * h * 7.0;
  gl_FragColor = vec4(c * side * side * (0.08 + 0.92 * vS.y * vS.y) * min(1.0, vS.w * 1.4), 1.0);
}`;

export class Sparks {
  private readonly mesh: Mesh;
  private readonly mat: ShaderMaterial;
  private readonly data: Float32Array;
  private readonly list: Spark[] = [];

  constructor(private readonly scene: Scene, private world: CollisionWorld, readonly cap: number) {
    this.mat = new ShaderMaterial('sparkMat', scene, { vertex: 'spark', fragment: 'spark' }, { attributes: ['position'], uniforms: ['view', 'projection', 'px'], needAlphaBlending: true });
    this.mat.alphaMode = Constants.ALPHA_ONEONE;
    this.mat.backFaceCulling = false;
    this.mat.disableDepthWrite = true;
    this.mat.setFloat('px', 0.001);
    const m = (this.mesh = new Mesh('sparks', scene)), v = new VertexData();
    v.positions = [-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0];
    v.indices = [0, 1, 2, 0, 2, 3];
    v.applyToMesh(m);
    m.material = this.mat;
    m.isPickable = false;
    m.alwaysSelectAsActiveMesh = true;
    m.doNotSyncBoundingInfo = true;
    m.alphaIndex = Infinity;
    this.data = new Float32Array(cap * FLOATS);
    m.thinInstanceSetBuffer('matrix', this.data, FLOATS, false);
    // one empty instance: the shader for instances is built while the map loads
    m.thinInstanceCount = 1;
    m.setEnabled(false);
  }

  setWorld(w: CollisionWorld): void {
    this.world = w;
    this.clear();
  }

  get count(): number {
    return this.list.length;
  }

  /** `n` of them from a point, around a direction (`spread` 0: a beam, 1: half a sphere). */
  burst(p: { x: number; y: number; z: number }, d: { x: number; y: number; z: number }, n: number, speed: readonly [number, number] = [2, 9], spread = 0.8, heat = 1.5, size = 1): void {
    const r = Math.random;
    for (let i = 0; i < n; i++) {
      const a = r() * 6.283, z = r() * 2 - 1, q = Math.sqrt(1 - z * z), k = spread * Math.sqrt(r()), s = speed[0] + (speed[1] - speed[0]) * r() * r();
      const vx = d.x + Math.cos(a) * q * k, vy = d.y + z * k, vz = d.z + Math.sin(a) * q * k, l = Math.hypot(vx, vy, vz) || 1;
      if (this.list.length >= this.cap) this.list.shift();
      this.list.push({ x: p.x, y: p.y, z: p.z, vx: (vx / l) * s, vy: (vy / l) * s, vz: (vz / l) * s, t: 0, life: 0.14 + r() * r() * 0.6, w: (0.0016 + r() * 0.0022) * size, heat: heat * (0.75 + r() * 0.4), hops: 0 });
    }
  }

  update(dt: number, cam: Camera): void {
    const l = this.list;
    if (!l.length) {
      if (this.mesh.isEnabled()) this.mesh.setEnabled(false);
      return;
    }
    const dir = { x: 0, y: 0, z: 0 }, a = this.data;
    let o = 0;
    for (let i = l.length - 1; i >= 0; i--) {
      const s = l[i]!;
      s.t += dt;
      if (s.t >= s.life) {
        l.splice(i, 1);
        continue;
      }
      const k = Math.exp(-0.9 * dt);
      s.vx *= k;
      s.vy = s.vy * k - 12 * dt;
      s.vz *= k;
      const v = Math.hypot(s.vx, s.vy, s.vz), len = v * dt;
      if (len > 1e-5) {
        dir.x = s.vx / v;
        dir.y = s.vy / v;
        dir.z = s.vz / v;
        const h = this.world.raycast(s, dir, len + 0.01, 2);
        if (h && (h.normal.x || h.normal.y || h.normal.z)) {
          const n = h.normal, vn = s.vx * n.x + s.vy * n.y + s.vz * n.z;
          s.x = h.point.x + n.x * 0.01;
          s.y = h.point.y + n.y * 0.01;
          s.z = h.point.z + n.z * 0.01;
          s.vx = (s.vx - vn * n.x) * 0.6 - vn * n.x * 0.35;
          s.vy = (s.vy - vn * n.y) * 0.6 - vn * n.y * 0.35;
          s.vz = (s.vz - vn * n.z) * 0.6 - vn * n.z * 0.35;
          if (++s.hops > 2) s.t = s.life;
        } else {
          s.x += s.vx * dt;
          s.y += s.vy * dt;
          s.z += s.vz * dt;
        }
      }
      const tail = Math.min(0.02, s.t), hot = s.heat * (1 - (s.t / s.life) ** 2);
      a[o] = s.x;
      a[o + 1] = s.y;
      a[o + 2] = s.z;
      a[o + 3] = s.w;
      a[o + 4] = s.x - s.vx * tail;
      a[o + 5] = s.y - s.vy * tail;
      a[o + 6] = s.z - s.vz * tail;
      a[o + 7] = hot;
      o += FLOATS;
    }
    const n = o / FLOATS;
    this.mesh.setEnabled(n > 0);
    if (!n) return;
    // half a pixel at a distance of one metre
    this.mat.setFloat('px', (Math.tan(cam.fov / 2) / Math.max(1, this.scene.getEngine().getRenderHeight())) * 1.1);
    this.mesh.thinInstanceCount = n;
    this.mesh.thinInstanceBufferUpdated('matrix');
  }

  clear(): void {
    this.list.length = 0;
    this.mesh.setEnabled(false);
  }

  dispose(): void {
    this.mesh.dispose(false, true);
  }
}
