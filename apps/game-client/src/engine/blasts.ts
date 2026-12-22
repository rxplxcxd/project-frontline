import { Color3, Constants, MeshBuilder, PointLight, Quaternion, StandardMaterial, Texture, Vector3, type InstancedMesh, type Mesh, type Scene } from './babylon';
import type { CollisionWorld } from '@frontline/game-core';
import { HIDDEN_Y } from './assets';
import type { Debris } from './debris';
import { CELL, type PuffSystem } from './puffs';
import type { QualityProfile } from './quality';
import { surfaceFx } from './surfaces';

/** Explosions: flash and light, fireball, dust wave along the ground, thrown earth, debris, smoke and a burnt patch. */
export class Blasts {
  readonly light: PointLight;
  private lightT = 0;
  private lightDur = 0.3;
  private lightPow = 0;
  private scorchSrc: Mesh;
  private scorches: InstancedMesh[] = [];
  private scorchIdx = 0;
  /** Loose props nearby are pushed away. */
  onPush: ((p: Vector3, radius: number, impulse: number) => void) | null = null;

  constructor(scene: Scene, base: string, private q: QualityProfile, private world: CollisionWorld, private puffs: PuffSystem, private debris: Debris) {
    this.light = new PointLight('blastLight', new Vector3(0, HIDDEN_Y, 0), scene);
    this.light.range = 26;
    this.light.intensity = 0;
    const m = new StandardMaterial('scorchMat', scene);
    const t = new Texture(`${base}assets/fx/puffs.webp`, scene, false, true, Texture.TRILINEAR_SAMPLINGMODE);
    // the star cell of the atlas; its brightness is how deep the burn is
    t.uScale = t.vScale = 0.25;
    t.uOffset = (CELL.star % 4) * 0.25;
    t.vOffset = 1 - (Math.floor(CELL.star / 4) + 1) * 0.25;
    t.getAlphaFromRGB = true;
    m.opacityTexture = t;
    m.diffuseColor = new Color3(0.012, 0.011, 0.01);
    m.specularColor = new Color3(0, 0, 0);
    m.zOffset = -6;
    m.maxSimultaneousLights = 1;
    m.alphaMode = Constants.ALPHA_COMBINE;
    this.scorchSrc = MeshBuilder.CreatePlane('scorch', { size: 1 }, scene);
    this.scorchSrc.material = m;
    this.scorchSrc.position.y = HIDDEN_Y;
    this.scorchSrc.isPickable = false;
  }

  setWorld(w: CollisionWorld): void {
    this.world = w;
    this.clear();
  }

  private flashLight(p: Vector3, color: Color3, power: number, dur: number): void {
    this.light.position.copyFrom(p);
    this.light.diffuse = color;
    this.lightPow = power;
    this.lightDur = this.lightT = dur;
    this.light.intensity = power;
  }

  /** Whether the open sky is above (then the sun lights the smoke). */
  open(p: Vector3): number {
    return this.world.raycast(p, { x: 0, y: 1, z: 0 }, 60, 2) ? 0 : 1;
  }

  /**
   * A high-explosive burst at `at`. `size` 1 is a hand grenade (lethal within about 3 m); fuel or
   * a vehicle is 2-3 with more fire.
   */
  explode(at: Vector3, tint: Color3, size = 1, fire = 1): void {
    const P = this.puffs, r = Math.random;
    const g = this.world.raycast({ x: at.x, y: at.y + 0.15, z: at.z }, { x: 0, y: -1, z: 0 }, 2.5 * size, 2);
    const mat = surfaceFx(g?.box.mat ?? 'concrete');
    const gy = g ? g.point.y : -1e4;
    const p = new Vector3(at.x, g ? Math.max(at.y, gy + 0.25 * size) : at.y, at.z);
    const sun = this.open(p);
    const few = this.q.particles < 8 ? 0.65 : 1;
    const n = (k: number) => Math.max(1, Math.round(k * few));
    const d = new Color3(mat.dust.r * tint.r, mat.dust.g * tint.g, mat.dust.b * tint.b);
    this.flashLight(p.add(new Vector3(0, 0.6 * size, 0)), new Color3(1, 0.62, 0.3), 9 * size, 0.32);
    // the flash itself: one frame of white light
    P.add({ x: p.x, y: p.y + 0.2, z: p.z, life: 0.09, s0: 5.5 * size, s1: 6.5 * size, cell: CELL.glow, heat: 2, cool: 0, add: 1, a: 0.9, soft: 0.001, lit: 0, ground: gy });
    P.add({ x: p.x, y: p.y + 0.2, z: p.z, life: 0.12, s0: 2.6 * size, s1: 3.8 * size, cell: CELL.star, heat: 2, cool: 2, add: 1, a: 1, soft: 0.001, lit: 0 });
    // fireball: rolls outward, cools to black smoke within half a second
    for (let i = 0; i < n(7 * fire + 3); i++) {
      const a = r() * 6.283, up = r() * 0.9 + 0.1, sp = (3.5 + r() * 4) * size;
      P.add({
        x: p.x, y: p.y + 0.1, z: p.z, vx: Math.cos(a) * sp * (1 - up * 0.4), vy: up * sp * 0.9, vz: Math.sin(a) * sp * (1 - up * 0.4), drag: 7, rise: 1.6,
        life: 0.55 + r() * 0.5 * fire, s0: 0.7 * size, s1: (1.7 + r() * 0.9) * size, cell: r() < 0.5 ? CELL.blast : CELL.blast + 1, heat: 1.5 + r() * 0.5, cool: 4.4 / fire, r: 0.05, g: 0.045, b: 0.04, a: 0.95, sun: sun * 0.6, soft: 0.02, spin: (r() - 0.5) * 3, ground: gy,
      });
    }
    // dark smoke that stays over the spot and leans with its own drift
    const wx = (r() - 0.5) * 0.5, wz = (r() - 0.5) * 0.5;
    for (let i = 0; i < n(9); i++) {
      const a = r() * 6.283, k = r(), sp = (1.2 + r() * 2.6) * size;
      const s = 0.07 + r() * 0.1;
      P.add({
        x: p.x + Math.cos(a) * 0.3, y: p.y + 0.2 + k * 0.5, z: p.z + Math.sin(a) * 0.3, vx: Math.cos(a) * sp + wx, vy: (0.8 + k * 3.4) * size, vz: Math.sin(a) * sp + wz, drag: 2.6, rise: 0.5,
        t: -0.05 - r() * 0.08, life: 2.2 + r() * 1.8, s0: 0.8 * size, s1: (2.6 + r() * 1.6) * size, cell: [CELL.billow, CELL.cloud, CELL.lumps, CELL.ragged][i % 4], r: s + d.r * 0.35, g: s + d.g * 0.33, b: s + d.b * 0.31, a: 0.8, sun, ground: gy, soft: 0.08,
      });
    }
    if (g) {
      // the pressure wave lifts dust in a ring along the ground
      const m = n(12 * mat.dusty + 2);
      for (let i = 0; i < m; i++) {
        const a = (i / m) * 6.283 + r() * 0.3, sp = (7 + r() * 4) * size;
        P.add({
          x: p.x + Math.cos(a) * 0.4, y: gy + 0.18, z: p.z + Math.sin(a) * 0.4, vx: Math.cos(a) * sp, vy: 0.3 + r() * 0.5, vz: Math.sin(a) * sp, drag: 4.6, rise: 0.12,
          life: 1.1 + r() * 1.1, s0: 0.5 * size, s1: (1.7 + r()) * size, cell: [CELL.billow, CELL.wisp, CELL.ragged + 1][i % 3], r: d.r, g: d.g, b: d.b, a: 0.55 * Math.min(1, 0.5 + mat.dusty * 0.5), sun, ground: gy, soft: 0.05,
        });
      }
      // earth and grit thrown up in a cone
      for (let i = 0; i < n(5 * mat.dusty); i++) {
        const a = r() * 6.283, sp = (1 + r() * 2) * size;
        P.add({
          x: p.x, y: gy + 0.2, z: p.z, vx: Math.cos(a) * sp, vy: (5 + r() * 4) * size, vz: Math.sin(a) * sp, drag: 1.2, rise: -13,
          life: 0.7 + r() * 0.35, s0: 0.5 * size, s1: (1.5 + r() * 0.8) * size, cell: r() < 0.5 ? CELL.dirt : CELL.clods, r: mat.color.r * tint.r, g: mat.color.g * tint.g, b: mat.color.b * tint.b, a: 1, sun, soft: 0.02, spin: (r() - 0.5) * 2,
        });
      }
      this.debris.burst(new Vector3(p.x, gy + 0.1, p.z), { shape: mat.shape, n: n(14 * (0.4 + mat.dusty)), color: new Color3(mat.color.r * tint.r, mat.color.g * tint.g, mat.color.b * tint.b), size: [0.025, 0.11 * size], speed: [4 * size, 11 * size], dir: new Vector3(0, 0.9, 0), spread: 0.9 });
      this.scorch(new Vector3(g.point.x, g.point.y, g.point.z), new Vector3(g.normal.x, g.normal.y, g.normal.z), (2.4 + r() * 0.5) * size);
    }
    // hot fragments: short bright arcs
    for (let i = 0; i < n(10); i++) {
      const a = r() * 6.283, up = 0.2 + r() * 0.9, sp = (9 + r() * 9) * size;
      P.add({ x: p.x, y: p.y + 0.15, z: p.z, vx: Math.cos(a) * sp, vy: up * sp * 0.6, vz: Math.sin(a) * sp, drag: 1.4, rise: -14, life: 0.35 + r() * 0.45, s0: 0.09, s1: 0.035, cell: CELL.glow, heat: 2, cool: 1.6, add: 1, a: 1, soft: 0.001, lit: 0 });
    }
    // walls close by get burnt as well
    for (const [x, z] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const h = this.world.raycast({ x: p.x, y: p.y + 0.35, z: p.z }, { x, y: 0, z }, 1.5 * size, 2);
      if (h && Math.abs(h.normal.y) < 0.3) this.scorch(new Vector3(h.point.x, h.point.y, h.point.z), new Vector3(h.normal.x, h.normal.y, h.normal.z), (2 - h.t * 0.6) * size);
    }
    this.onPush?.(p, 4.5 * size, 14 * size);
  }

  /** Stun grenade: white-hot flash, sparks and a thin white cloud. */
  stun(at: Vector3, tint: Color3): void {
    const P = this.puffs, r = Math.random;
    const gy = this.world.groundHeight(at.x, at.z, at.y + 0.3, 3) ?? -1e4;
    const sun = this.open(at);
    this.flashLight(at.add(new Vector3(0, 0.4, 0)), new Color3(1, 0.97, 0.92), 16, 0.22);
    P.add({ x: at.x, y: at.y + 0.2, z: at.z, life: 0.16, s0: 7, s1: 9, cell: CELL.glow, heat: 3, cool: 0, add: 1, a: 1, soft: 0.001, lit: 0, ground: gy });
    P.add({ x: at.x, y: at.y + 0.2, z: at.z, life: 0.14, s0: 3, s1: 5, cell: CELL.star, heat: 3, cool: 0, add: 1, a: 1, soft: 0.001, lit: 0 });
    for (let i = 0; i < 16; i++) {
      const a = r() * 6.283, up = r() * 1.2 - 0.2, sp = 5 + r() * 9;
      P.add({ x: at.x, y: at.y + 0.1, z: at.z, vx: Math.cos(a) * sp, vy: up * sp * 0.7, vz: Math.sin(a) * sp, drag: 2, rise: -9, life: 0.3 + r() * 0.5, s0: 0.08, s1: 0.03, cell: CELL.glow, heat: 2.6, cool: 1.2, add: 1, a: 1, soft: 0.001, lit: 0 });
    }
    for (let i = 0; i < 8; i++) {
      const a = r() * 6.283, sp = 1.5 + r() * 2.5;
      P.add({ x: at.x, y: at.y + 0.2, z: at.z, vx: Math.cos(a) * sp, vy: 0.5 + r() * 1.5, vz: Math.sin(a) * sp, drag: 3, rise: 0.35, t: -0.1, life: 1.4 + r(), s0: 0.5, s1: 1.9 + r() * 0.6, cell: i % 4, r: 0.72 * tint.r, g: 0.72 * tint.g, b: 0.7 * tint.b, a: 0.5, sun, ground: gy });
    }
    this.onPush?.(at, 2, 3);
  }

  private scorch(p: Vector3, n: Vector3, size: number): void {
    if (this.q.decals <= 0) return;
    let m: InstancedMesh;
    if (this.scorches.length < 10) {
      m = this.scorchSrc.createInstance('sc');
      m.isPickable = false;
      this.scorches.push(m);
    } else m = this.scorches[this.scorchIdx++ % this.scorches.length]!;
    const z = n.scale(-1);
    const up = Math.abs(z.y) > 0.9 ? new Vector3(Math.cos(p.x * 7), 0, Math.sin(p.x * 7)) : new Vector3(0, 1, 0);
    const x = Vector3.Cross(up, z).normalize(), y = Vector3.Cross(z, x).normalize();
    // the mark must not hang over an edge: it shrinks to what the surface can carry
    let r = size / 2;
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2, d = x.scale(Math.cos(a)).addInPlace(y.scale(Math.sin(a)));
      for (; r > 0.25; r -= 0.12) {
        const h = this.world.raycast(p.add(n.scale(0.12)).addInPlace(d.scale(r * 0.86)), z, 0.2, 2);
        if (h && (h.normal.x || h.normal.y || h.normal.z)) break;
      }
    }
    if (r <= 0.25) {
      m.setEnabled(false);
      return;
    }
    m.setEnabled(true);
    m.position.copyFrom(p.add(n.scale(0.012)));
    m.rotationQuaternion = Quaternion.RotationQuaternionFromAxis(x, y, z);
    m.scaling.setAll(r * 2);
  }

  update(dt: number): void {
    if (this.lightT <= 0) return;
    this.lightT -= dt;
    const k = Math.max(0, this.lightT / this.lightDur);
    this.light.intensity = this.lightPow * k * k;
    if (this.lightT <= 0) this.light.position.y = HIDDEN_Y;
  }

  clear(): void {
    for (const s of this.scorches) s.setEnabled(false);
    this.lightT = 0;
    this.light.intensity = 0;
  }
}
