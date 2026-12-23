import { Color3, Constants, MeshBuilder, PBRMaterial, PointLight, Quaternion, Vector3, type InstancedMesh, type Mesh, type Scene } from './babylon';
import type { CollisionWorld, MapBox, Refine } from '@frontline/game-core';
import { HIDDEN_Y } from './assets';
import type { Debris } from './debris';
import type { FxPictures } from './fxPictures';
import { layOver } from './layers';
import { limitLights } from './lightLimit';
import { CELL, FLAT, type PuffSystem } from './puffs';
import type { QualityProfile } from './quality';
import type { Sparks } from './sparks';
import { surfaceFx } from './surfaces';
import { carryLight } from './world/worldLight';

/** Furniture and other loose things are no ground: light and dust spread below them. */
const FLOOR: Refine = (b) => ((b as MapBox).piece !== undefined || (b as MapBox).prop !== undefined ? null : undefined);
const DOWN = { x: 0, y: -1, z: 0 };

/** Light on the ground: middle, size, and how much the ground rises towards +x and +z. */
export interface Pool {
  x: number;
  y: number;
  z: number;
  size: number;
  sx: number;
  sz: number;
}

/** Explosions: flash and light, fireball, dust wave along the ground, thrown earth, debris, smoke and a burnt patch. */
export class Blasts {
  readonly light: PointLight;
  private lightT = 0;
  private lightDur = 0.3;
  private lightPow = 0;
  private glowing = false;
  private scorchSrc: Mesh;
  private scorches: InstancedMesh[] = [];
  private scorchIdx = 0;

  constructor(scene: Scene, fx: FxPictures, private q: QualityProfile, private world: CollisionWorld, private puffs: PuffSystem, private debris: Debris, private sparks: Sparks) {
    this.light = new PointLight('blastLight', new Vector3(0, HIDDEN_Y, 0), scene);
    this.light.range = 26;
    this.light.intensity = 0;
    const m = new PBRMaterial('scorchMat', scene);
    // the same picture, seen through a window of its own
    const t = fx.puffs.clone();
    // the star cell of the atlas; its brightness is how deep the burn is
    t.uScale = t.vScale = 0.25;
    t.uOffset = (CELL.star % 4) * 0.25;
    t.vOffset = 1 - (Math.floor(CELL.star / 4) + 1) * 0.25;
    t.getAlphaFromRGB = true;
    m.opacityTexture = t;
    m.albedoColor = new Color3(0.012, 0.011, 0.01);
    m.metallic = 0;
    m.roughness = 1;
    m.useRadianceOverAlpha = m.useSpecularOverAlpha = false;
    layOver(m, 14, 0.5);
    limitLights(m, 1);
    m.alphaMode = Constants.ALPHA_COMBINE;
    this.scorchSrc = MeshBuilder.CreatePlane('scorch', { size: 1 }, scene);
    this.scorchSrc.material = m;
    this.scorchSrc.position.y = HIDDEN_Y;
    this.scorchSrc.isPickable = false;
  }

  /** Meshes only their copies are seen of. */
  get sources(): Mesh[] {
    return [this.scorchSrc];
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

  /** The glow of a fire, as long as no explosion outshines it. Called every frame. */
  glow(p: Vector3, power: number): void {
    if (this.lightT > 0) return;
    this.light.position.copyFrom(p);
    this.light.diffuse.copyFromFloats(1, 0.5, 0.2);
    this.light.intensity = power;
    this.glowing = true;
  }

  /**
   * Where light spreads on the ground under a place: moved away from walls and made smaller until
   * it neither passes through one nor hangs over an edge. Null: there is no ground.
   */
  spread(p: { x: number; y: number; z: number }, size: number): Pool | null {
    const w = this.world, g = w.raycast({ x: p.x, y: p.y + 0.15, z: p.z }, DOWN, 1.6 + size * 0.4, 2, undefined, FLOOR);
    if (!g || g.normal.y < 0.7) return null;
    const y = g.point.y;
    const walls: [number, number, number][] = [];
    let r = size / 2, x = 0, z = 0;
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2, d = { x: Math.cos(a), y: 0, z: Math.sin(a) }, h = w.raycast({ x: p.x, y: y + 0.35, z: p.z }, d, r, 2, undefined, FLOOR);
      if (!h) continue;
      walls.push([d.x, d.z, h.t]);
      x -= d.x * (r - h.t) * 0.14;
      z -= d.z * (r - h.t) * 0.14;
    }
    // it stays under its source: a wall close by makes it smaller and moves it only a little
    for (const [a, b, t] of walls) r = Math.min(r, t + 0.25 - x * a - z * b);
    x += p.x;
    z += p.z;
    const n = new Vector3(g.normal.x, g.normal.y, g.normal.z), sx = -n.x / n.y, sz = -n.z / n.y, at = new Vector3(x, y + (x - p.x) * sx + (z - p.z) * sz, z);
    r = this.fit(at, n, r, FLOOR);
    // soil is never quite even
    return r > 0.3 ? { x, y: at.y + 0.05 + (n.y < 0.999 ? r * 0.04 : 0), z, size: r * 2, sx, sz } : null;
  }

  /** Light on the ground around something that burns for a moment. */
  private pool(p: Vector3, size: number, life: number, heat: number): void {
    const at = this.spread(p, size);
    // far above the ground there is no more than a shimmer, wide and weak
    const up = at ? Math.max(0, p.y - at.y) / size : 1, a = 0.75 / (1 + (up * 8) ** 2);
    if (at && a > 0.12) this.puffs.add({ x: at.x, y: at.y, z: at.z, life, s0: at.size * 0.8, s1: at.size, rot: FLAT + Math.random() * 6, spin: 0, cell: CELL.glow, heat, cool: 1.6 / life, add: 1, a, soft: 0.02, lit: 0, sun: at.sx, ceil: at.sz, drag: 0 });
  }

  /** Whether the sun lights the smoke there. */
  open(p: Vector3): number {
    return this.puffs.sunOn(p, this.world);
  }

  /**
   * A high-explosive burst at `at`. `size` 1 is a hand grenade (lethal within about 3 m); fuel or
   * a vehicle is 2-3 with more fire.
   */
  explode(at: Vector3, tint: Color3, size = 1, fire = 1): void {
    const P = this.puffs, r = Math.random;
    // on a table: the table gets its burn, but dust and light come from the floor around it
    const from = { x: at.x, y: at.y + 0.15, z: at.z }, on = this.world.raycast(from, DOWN, 2.5 * size, 2), loose = !!on && FLOOR(on.box, from, DOWN, 0) === null;
    const under = (loose && this.world.raycast(from, DOWN, 2.5 * size, 2, undefined, FLOOR)) || on;
    // right in a wall there is no ground to speak of
    const g = under && under.normal.y > 0.2 ? under : null;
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
    // its glow on the ground: without it the fire would end there in a line
    this.pool(p, 6.5 * size, 0.42 + 0.12 * fire, 1.9);
    // fireball: rolls outward, cools to black smoke within half a second
    for (let i = 0; i < n(7 * fire + 3); i++) {
      const a = r() * 6.283, up = r() * 0.9 + 0.1, sp = (3.5 + r() * 4) * size;
      P.send({
        x: p.x, y: p.y + 0.1, z: p.z, vx: Math.cos(a) * sp * (1 - up * 0.4), vy: up * sp * 0.9, vz: Math.sin(a) * sp * (1 - up * 0.4), drag: 7, rise: 1.6,
        life: 0.5 + r() * 0.45 * fire, s0: 0.6 * size, s1: (1.4 + r() * 0.8) * size, cell: r() < 0.5 ? CELL.blast : CELL.blast + 1, heat: 1.6 + r() * 0.7, cool: 4.6 / Math.sqrt(fire), r: 0.05, g: 0.045, b: 0.04, a: 0.95, sun: sun * 0.6, soft: 0.02, spin: (r() - 0.5) * 3, ground: gy,
      }, this.world);
    }
    // dark smoke that stays over the spot and leans with its own drift
    const wx = (r() - 0.5) * 0.5, wz = (r() - 0.5) * 0.5;
    for (let i = 0; i < n(9); i++) {
      const a = r() * 6.283, k = r(), sp = (1.2 + r() * 2.6) * size;
      const s = 0.07 + r() * 0.1;
      P.send({
        x: p.x + Math.cos(a) * 0.3, y: p.y + 0.2 + k * 0.5, z: p.z + Math.sin(a) * 0.3, vx: Math.cos(a) * sp + wx, vy: (0.8 + k * 3.4) * size, vz: Math.sin(a) * sp + wz, drag: 2.6, rise: 0.5,
        t: -0.05 - r() * 0.08, life: 2.2 + r() * 1.8, s0: 0.8 * size, s1: (2.6 + r() * 1.6) * size, cell: [CELL.billow, CELL.cloud, CELL.lumps, CELL.ragged][i % 4], r: s + d.r * 0.35, g: s + d.g * 0.33, b: s + d.b * 0.31, a: 0.8, sun, ground: gy, soft: 0.08,
      }, this.world);
    }
    if (g) {
      // the pressure wave lifts dust in a ring along the ground
      const m = n(12 * mat.dusty + 2);
      for (let i = 0; i < m; i++) {
        const a = (i / m) * 6.283 + r() * 0.3, sp = (7 + r() * 4) * size;
        P.send({
          x: p.x + Math.cos(a) * 0.4, y: gy + 0.18, z: p.z + Math.sin(a) * 0.4, vx: Math.cos(a) * sp, vy: 0.3 + r() * 0.5, vz: Math.sin(a) * sp, drag: 4.6, rise: 0.12,
          life: 1.1 + r() * 1.1, s0: 0.5 * size, s1: (1.7 + r()) * size, cell: [CELL.billow, CELL.wisp, CELL.ragged + 1][i % 3], r: d.r, g: d.g, b: d.b, a: 0.55 * Math.min(1, 0.5 + mat.dusty * 0.5), sun, ground: gy, soft: 0.05,
        }, this.world);
      }
      // earth thrown up in a cone: a dark spray of fine soil, and a few handfuls of clods that fly further
      for (let i = 0; mat.loose && i < n(9 * mat.dusty); i++) {
        const clod = i % 3 === 2, a = r() * 6.283, sp = (clod ? 1.5 + r() * 3 : 0.6 + r() * 1.7) * size, k = clod ? 0.42 : 0.6;
        P.add({
          x: p.x, y: gy + 0.2, z: p.z, vx: Math.cos(a) * sp, vy: (clod ? 6 + r() * 4 : 4 + r() * 4) * size, vz: Math.sin(a) * sp, drag: clod ? 0.8 : 1.7, rise: -13,
          life: 0.7 + r() * 0.35, s0: (clod ? 0.2 : 0.4) * size, s1: (clod ? 0.55 + r() * 0.35 : 1.1 + r() * 0.8) * size, cell: clod ? CELL.dirt : r() < 0.5 ? CELL.fire : CELL.fire + 1,
          r: mat.color.r * tint.r * k, g: mat.color.g * tint.g * k, b: mat.color.b * tint.b * k, a: 0.95, sun, soft: 0.02, spin: (r() - 0.5) * 2, ground: gy,
        });
      }
      this.debris.burst(new Vector3(p.x, gy + 0.1, p.z), { shape: mat.shape, n: n(14 * (0.4 + mat.dusty)), color: new Color3(mat.color.r * tint.r, mat.color.g * tint.g, mat.color.b * tint.b), size: [0.025, 0.11 * size], speed: [4 * size, 11 * size], dir: new Vector3(0, 0.9, 0), spread: 0.9 });
      for (const h of loose && on !== g ? [on!, g] : [g]) this.scorch(new Vector3(h.point.x, h.point.y, h.point.z), new Vector3(h.normal.x, h.normal.y, h.normal.z), (2.4 + r() * 0.5) * size);
    }
    // hot fragments: short bright arcs
    this.sparks.burst({ x: p.x, y: p.y + 0.15, z: p.z }, { x: 0, y: 0.45, z: 0 }, n(26 * Math.sqrt(size)), [6 * size, 24 * size], 1, 2, 2.4);
    // walls close by get burnt as well
    for (const [x, z] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const h = this.world.raycast({ x: p.x, y: p.y + 0.35, z: p.z }, { x, y: 0, z }, 1.5 * size, 2);
      if (h && Math.abs(h.normal.y) < 0.3) this.scorch(new Vector3(h.point.x, h.point.y, h.point.z), new Vector3(h.normal.x, h.normal.y, h.normal.z), (2 - h.t * 0.6) * size);
    }
  }

  /** Stun grenade: white-hot flash, sparks and a thin white cloud. */
  stun(at: Vector3, tint: Color3): void {
    const P = this.puffs, r = Math.random;
    const gy = this.world.groundHeight(at.x, at.z, at.y + 0.3, 3) ?? -1e4;
    const sun = this.open(at);
    this.flashLight(at.add(new Vector3(0, 0.4, 0)), new Color3(1, 0.97, 0.92), 16, 0.22);
    P.add({ x: at.x, y: at.y + 0.2, z: at.z, life: 0.16, s0: 7, s1: 9, cell: CELL.glow, heat: 3, cool: 0, add: 1, a: 1, soft: 0.001, lit: 0, ground: gy });
    P.add({ x: at.x, y: at.y + 0.2, z: at.z, life: 0.14, s0: 3, s1: 5, cell: CELL.star, heat: 3, cool: 0, add: 1, a: 1, soft: 0.001, lit: 0 });
    this.sparks.burst({ x: at.x, y: at.y + 0.1, z: at.z }, { x: 0, y: 0.3, z: 0 }, 34, [4, 17], 1, 2.4, 2);
    for (let i = 0; i < 8; i++) {
      const a = r() * 6.283, sp = 1.5 + r() * 2.5;
      P.add({ x: at.x, y: at.y + 0.2, z: at.z, vx: Math.cos(a) * sp, vy: 0.5 + r() * 1.5, vz: Math.sin(a) * sp, drag: 3, rise: 0.35, t: -0.1, life: 1.4 + r(), s0: 0.5, s1: 1.9 + r() * 0.6, cell: i % 4, r: 0.72 * tint.r, g: 0.72 * tint.g, b: 0.7 * tint.b, a: 0.5, sun, ground: gy });
    }
  }

  /** Something they were on has gone: burn marks around an area are fitted to what is left. */
  refit(a: { min: { x: number; y: number; z: number }; max: { x: number; y: number; z: number } }): void {
    for (const m of this.scorches) {
      if (!m.isEnabled()) continue;
      const p = m.position, r = m.scaling.x / 2;
      if (p.x + r < a.min.x || p.x - r > a.max.x || p.y + r < a.min.y || p.y - r > a.max.y || p.z + r < a.min.z || p.z - r > a.max.z) continue;
      const n = new Vector3(0, 0, -1).applyRotationQuaternion(m.rotationQuaternion!), k = this.fit(p, n, r);
      if (k <= 0.25) m.setEnabled(false);
      else m.scaling.setAll(k * 2);
    }
  }

  /** How big a mark at `p` may be: it must not hang over an edge. */
  private fit(p: Vector3, n: Vector3, r: number, what?: Refine): number {
    const z = n.scale(-1), up = Math.abs(z.y) > 0.9 ? new Vector3(1, 0, 0) : new Vector3(0, 1, 0), x = Vector3.Cross(up, z).normalize(), y = Vector3.Cross(z, x).normalize();
    const on = (o: Vector3) => {
      const h = this.world.raycast(o.addInPlace(n.scale(0.12)), z, 0.25, 2, undefined, what);
      return !!h && !!(h.normal.x || h.normal.y || h.normal.z);
    };
    if (!on(p.clone())) return 0;
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2, d = x.scale(Math.cos(a)).addInPlace(y.scale(Math.sin(a)));
      while (r > 0.25 && !on(p.add(d.scale(r * 0.86)))) r -= 0.12;
    }
    return r;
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
    const r = this.fit(p, n, size / 2);
    if (r <= 0.25) {
      m.setEnabled(false);
      return;
    }
    m.setEnabled(true);
    m.position.copyFrom(p.add(n.scale(0.012)));
    m.rotationQuaternion = Quaternion.RotationQuaternionFromAxis(x, y, z);
    m.scaling.setAll(r * 2);
    carryLight(m, p.x + n.x * 0.4, p.y + n.y * 0.4, p.z + n.z * 0.4);
  }

  update(dt: number): void {
    if (this.lightT <= 0) {
      if (!this.glowing && this.light.intensity) {
        this.light.intensity = 0;
        this.light.position.y = HIDDEN_Y;
      }
      this.glowing = false;
      return;
    }
    this.lightT -= dt;
    const k = Math.max(0, this.lightT / this.lightDur);
    this.light.intensity = this.lightPow * k * k;
  }

  clear(): void {
    for (const s of this.scorches) s.setEnabled(false);
    this.lightT = 0;
    this.light.intensity = 0;
  }
}
