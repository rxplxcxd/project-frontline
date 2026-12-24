import {
  Color3,
  Color4,
  Constants,
  DynamicTexture,
  Mesh,
  MeshBuilder,
  PBRMaterial,
  PointLight,
  StandardMaterial,
  TransformNode,
  Vector3,
  type InstancedMesh,
  type Scene,
} from './babylon';
import type { CollisionWorld } from '@frontline/game-core';
import { HIDDEN_Y, tintCopies, type BakedPart } from './assets';
import { CELL, type PuffSystem } from './puffs';
import type { QualityProfile } from './quality';
import { carryLight } from './world/worldLight';
import { TRACER_CAP, TRACER_STYLES, tracerSegment, type TracerClass, type TracerStyle } from './tracerLife';

const WHITE = [1, 1, 1] as const;

interface Tracer {
  m: InstancedMesh;
  from: Vector3;
  dir: Vector3;
  total: number;
  /** Seconds since the shot (the explicit creation time is `now - t`). */
  t: number;
  style: TracerStyle;
  tint: Color4;
}

interface Casing {
  m: InstancedMesh;
  p: Vector3;
  v: Vector3;
  rv: Vector3;
  t: number;
  ground: number;
  bounced: boolean;
}

function radialTex(scene: Scene, name: string, stops: [number, string][], size = 64): DynamicTexture {
  const dt = new DynamicTexture(name, { width: size, height: size }, scene, false);
  const ctx = dt.getContext() as CanvasRenderingContext2D;
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  for (const [o, c] of stops) g.addColorStop(o, c);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  dt.hasAlpha = true;
  dt.update();
  return dt;
}

export class Effects {
  private tracerSrc: Mesh;
  private tracers: Tracer[] = [];
  private tracerPool: InstancedMesh[] = [];
  private tracersMade = 0;
  private casingSrc: Mesh;
  private casings: Casing[] = [];
  private casingPool: InstancedMesh[] = [];
  /** When each wisp of gun smoke will have gone. */
  private wisps: number[] = [];
  private time = 0;
  readonly flashLight: PointLight;
  private flashT = 0;
  private worldFlashSrc: Mesh;
  private worldFlashes: { m: InstancedMesh; t: number }[] = [];

  constructor(private scene: Scene, private q: QualityProfile, private world: CollisionWorld, private puffs: PuffSystem) {
    // tracers: one unit box, scaled per streak; brightness and fade ride on the instance colour
    const tm = new StandardMaterial('tracerMat', scene);
    tm.emissiveColor = new Color3(1, 0.8, 0.5);
    tm.diffuseColor = new Color3(0, 0, 0);
    tm.specularColor = new Color3(0, 0, 0);
    tm.disableLighting = true;
    tm.alphaMode = Constants.ALPHA_ADD;
    tm.disableDepthWrite = true;
    this.tracerSrc = MeshBuilder.CreateBox('tracer', { size: 1 }, scene);
    this.tracerSrc.material = tm;
    this.tracerSrc.position.y = HIDDEN_Y;
    this.tracerSrc.isPickable = false;
    this.tracerSrc.registerInstancedBuffer('color', 4);
    this.tracerSrc.instancedBuffers.color = new Color4(1, 1, 1, 1);
    // casings
    const cm = new PBRMaterial('brass', scene);
    cm.albedoColor = new Color3(0.78, 0.56, 0.24);
    cm.metallic = 1;
    cm.roughness = 0.32;
    this.casingSrc = MeshBuilder.CreateCylinder('casing', { height: 0.04, diameter: 0.011, tessellation: 6 }, scene);
    this.casingSrc.material = cm;
    this.casingSrc.position.y = HIDDEN_Y;
    this.casingSrc.isPickable = false;
    this.flashLight = new PointLight('muzzleLight', new Vector3(0, HIDDEN_Y, 0), scene);
    this.flashLight.diffuse = new Color3(1, 0.77, 0.5);
    this.flashLight.specular = new Color3(0.6, 0.48, 0.34);
    this.flashLight.range = 9;
    this.flashLight.intensity = 0;
    // world muzzle flashes (other players)
    const fm = new StandardMaterial('wflash', scene);
    const ft = radialTex(scene, 'wflashTex', [[0, 'rgba(255,250,230,1)'], [0.3, 'rgba(255,190,100,0.8)'], [1, 'rgba(255,100,30,0)']], 64);
    fm.emissiveTexture = ft;
    fm.opacityTexture = ft;
    fm.disableLighting = true;
    fm.alphaMode = Constants.ALPHA_ADD;
    fm.disableDepthWrite = true;
    this.worldFlashSrc = MeshBuilder.CreatePlane('wflashP', { size: 0.6 }, scene);
    this.worldFlashSrc.material = fm;
    this.worldFlashSrc.billboardMode = Mesh.BILLBOARDMODE_ALL;
    this.worldFlashSrc.position.y = HIDDEN_Y;
  }

  /**
   * Gun smoke at the muzzle: `amount` ≈ puffs (fractions are random), drifting along `dir`
   * and rising, lit like everything else at that place.
   */
  smoke(p: Vector3, dir: Vector3, amount: number): void {
    const r = Math.random, n = Math.min(4, Math.floor(amount) + (r() < amount % 1 ? 1 : 0));
    if (!n) return;
    const sun = this.puffs.sunOn(p, this.world);
    for (let i = 0; i < n; i++) {
      const v = 0.6 + r() * 1.3, at = 0.03 + r() * 0.08, life = 0.7 + r() * 0.8;
      this.puffs.add({
        x: p.x + dir.x * at, y: p.y + dir.y * at, z: p.z + dir.z * at, vx: dir.x * v + (r() - 0.5) * 0.25, vy: dir.y * v + 0.1 + r() * 0.12, vz: dir.z * v + (r() - 0.5) * 0.25, drag: 2.4, rise: 0.22,
        life, s0: 0.05 + r() * 0.03, s1: 0.3 + r() * 0.26, cell: r() < 0.6 ? CELL.wisp : CELL.ragged, r: 0.5, g: 0.5, b: 0.49, a: Math.min(0.4, 0.17 + 0.08 * amount), sun, soft: 0.05,
      });
      this.wisps.push(this.time + life);
    }
  }

  /** Breath in cold air: a small cloud leaves the mouth, hangs there for a moment and is gone. `v`: how fast the body moves, `k` 0..1: how clearly one sees it. */
  breath(p: Vector3, dir: Vector3, v: { x: number; y: number; z: number }, k: number): void {
    const r = Math.random, sun = this.puffs.sunOn(p, this.world) * 0.7;
    // breathing out takes half a second: the first of it goes furthest, the last is thinnest
    for (let i = 0; i < 4; i++) {
      const out = 1.3 + r() * 0.3 - i * 0.24;
      this.puffs.add({
        x: p.x, y: p.y, z: p.z, vx: v.x * 0.9 + dir.x * out + (r() - 0.5) * 0.14, vy: v.y * 0.5 + dir.y * out + (r() - 0.5) * 0.08, vz: v.z * 0.9 + dir.z * out + (r() - 0.5) * 0.14, drag: 3.1, rise: 0.2,
        t: -i * 0.13, life: 0.95 + r() * 0.4 + 0.45 * k, s0: 0.05 + r() * 0.02, s1: 0.22 + r() * 0.1 + 0.12 * k, cell: r() < 0.5 ? CELL.wisp : CELL.cloud, r: 0.72, g: 0.74, b: 0.77, a: (0.1 + 0.2 * k) * (1 - i * 0.16), sun, soft: 0.1,
      });
    }
  }

  /**
   * A tracer streak from the muzzle to where the shot ended. Not every bullet is a tracer round:
   * the weapon class decides how often one is drawn (always for other players' snipers, rarely
   * for your own pistol). Returns whether one was drawn.
   */
  tracer(from: Vector3, to: Vector3, cls: TracerClass = 'AR', local = false): boolean {
    const style = TRACER_STYLES[cls] ?? TRACER_STYLES.AR;
    const total = Vector3.Distance(from, to);
    if (!(total >= 2) || !isFinite(total)) return false;
    if (Math.random() >= (local ? style.localChance : style.remoteChance)) return false;
    // at the cap the oldest streak is recycled: they never pile up
    if (this.tracers.length >= TRACER_CAP) this.retireTracer(0);
    let m = this.tracerPool.pop();
    if (!m) {
      m = this.tracerSrc.createInstance('tr');
      m.isPickable = false;
      m.instancedBuffers.color = new Color4(0, 0, 0, 0);
    }
    m.setEnabled(false); // placed on the first update
    const dir = to.subtract(from).scaleInPlace(1 / total);
    // slight colour variation: warm white to amber
    const w = Math.random();
    const tint = new Color4(1, 0.72 + w * 0.16, 0.38 + w * 0.22, 1);
    this.tracers.push({ m, from: from.clone(), dir, total, t: 0, style, tint });
    this.tracersMade++;
    return true;
  }

  private retireTracer(i: number): void {
    const tr = this.tracers[i]!;
    tr.m.setEnabled(false);
    tr.m.position.y = HIDDEN_Y;
    this.tracerPool.push(tr.m);
    this.tracers.splice(i, 1);
  }

  /** Meshes only their copies are seen of. */
  get sources(): Mesh[] {
    return [this.tracerSrc, this.casingSrc, this.worldFlashSrc];
  }

  /** Live counts for tests and the debug overlay (rendering objects, not just bookkeeping). */
  stats(): { made: number; tracers: number; visibleTracers: number; instances: number; pooled: number; flashes: number; muzzleLight: number; casings: number; smoke: number } {
    const inst = this.tracerSrc.instances;
    return {
      made: this.tracersMade,
      tracers: this.tracers.length,
      visibleTracers: inst.filter((i) => i.isEnabled()).length,
      instances: inst.length,
      pooled: this.tracerPool.length,
      flashes: this.worldFlashes.length,
      muzzleLight: this.flashLight.intensity,
      casings: this.casings.length,
      smoke: this.wisps.length,
    };
  }

  /** Another player's muzzle flash; `size` in metres (per weapon class, see muzzleFx). */
  worldFlash(p: Vector3, size = 0.55, life = 0.05): void {
    const m = this.worldFlashSrc.createInstance('wf');
    m.position.copyFrom(p);
    m.scaling.setAll((size / 0.6) * (0.75 + Math.random() * 0.5));
    m.rotation.z = Math.random() * Math.PI;
    this.worldFlashes.push({ m, t: life });
  }

  /** The flash lights up a dark room; in daylight it hardly shows on the walls. */
  muzzleLight(p: Vector3, power = 1): void {
    const k = this.puffs.place?.(p.x, p.y, p.z) ?? WHITE, lum = 0.25 * k[0] + 0.65 * k[1] + 0.1 * k[2];
    this.flashLight.position.copyFrom(p);
    this.flashLight.intensity = 2.2 * power * Math.min(1, Math.max(0.16, 1.12 - lum * 1.2));
    this.flashT = 0.05;
  }

  casing(pos: Vector3, dir: Vector3, big = false): void {
    if (!this.q.casings) return;
    let m = this.casingPool.pop();
    if (!m) m = this.casingSrc.createInstance('c');
    m.setEnabled(true);
    m.scaling.setAll(big ? 1.6 : 1);
    carryLight(m, pos.x, pos.y, pos.z);
    const ground = this.world.groundHeight(pos.x, pos.z, pos.y, 3) ?? pos.y - 1.5;
    this.casings.push({ m, p: pos.clone(), v: dir.scale(2.5 + Math.random()).add(new Vector3(0, 1.2, 0)), rv: new Vector3(Math.random() * 20, Math.random() * 20, Math.random() * 20), t: 0, ground, bounced: false });
  }

  update(dt: number): void {
    for (let i = this.tracers.length - 1; i >= 0; i--) {
      const tr = this.tracers[i]!;
      tr.t += dt;
      const seg = tracerSegment(tr.t, tr.total, tr.style);
      if (seg.done) {
        this.retireTracer(i);
        continue;
      }
      const mid = (seg.tail + seg.head) / 2;
      const d = tr.dir;
      tr.m.position.set(tr.from.x + d.x * mid, tr.from.y + d.y * mid, tr.from.z + d.z * mid);
      const wd = tr.style.width;
      tr.m.scaling.set(wd, wd, Math.max(0.01, seg.head - seg.tail));
      tr.m.rotation.y = Math.atan2(d.x, d.z);
      tr.m.rotation.x = -Math.asin(Math.max(-1, Math.min(1, d.y)));
      const k = tr.style.bright * seg.fade;
      const c = tr.m.instancedBuffers.color as Color4;
      c.set(tr.tint.r * k, tr.tint.g * k, tr.tint.b * k, k);
      tr.m.setEnabled(true);
    }
    for (let i = this.casings.length - 1; i >= 0; i--) {
      const c = this.casings[i]!;
      c.t += dt;
      if (c.t > 1.6) {
        c.m.setEnabled(false);
        this.casingPool.push(c.m);
        this.casings.splice(i, 1);
        continue;
      }
      c.v.y -= 9.8 * dt;
      c.p.addInPlace(c.v.scale(dt));
      if (c.p.y < c.ground + 0.006) {
        c.p.y = c.ground + 0.006;
        if (!c.bounced) {
          c.v.y = Math.abs(c.v.y) * 0.35;
          c.v.x *= 0.5;
          c.v.z *= 0.5;
          c.bounced = true;
        } else {
          c.v.setAll(0);
          c.rv.setAll(0);
        }
      }
      c.m.position.copyFrom(c.p);
      c.m.rotation.addInPlace(c.rv.scale(dt));
    }
    this.time += dt;
    if (this.wisps.length) this.wisps = this.wisps.filter((t) => t > this.time);
    for (let i = this.worldFlashes.length - 1; i >= 0; i--) {
      const f = this.worldFlashes[i]!;
      f.t -= dt;
      if (f.t <= 0) {
        f.m.dispose();
        this.worldFlashes.splice(i, 1);
      }
    }
    if (this.flashT > 0) {
      this.flashT -= dt;
      if (this.flashT <= 0) this.flashLight.intensity = 0;
    }
  }

  /** After a map change: impacts and casings collide with the new geometry. */
  setWorld(w: CollisionWorld): void {
    this.world = w;
  }

  /** Every streak in flight ends now (death, respawn, match restart). */
  clearTracers(): void {
    for (let i = this.tracers.length - 1; i >= 0; i--) this.retireTracer(i);
  }

  /** Between matches: clear tracers, brass and flashes. */
  reset(): void {
    this.clearTracers();
    for (const c of this.casings) {
      c.m.setEnabled(false);
      this.casingPool.push(c.m);
    }
    this.casings.length = 0;
    for (const f of this.worldFlashes) f.m.dispose();
    this.worldFlashes.length = 0;
    this.wisps.length = 0;
    this.flashT = 0;
    this.flashLight.intensity = 0;
  }
}

/** Kill Confirmed tags and Domination beacons. */
export class ObjectiveVisuals {
  private tags = new Map<number, { node: TransformNode; parts: InstancedMesh[]; base: number }>();
  private beacons = new Map<string, { node: TransformNode; ring: Mesh; ringMat: StandardMaterial; parts: InstancedMesh[]; color: Color4 }>();
  private t = 0;

  constructor(private scene: Scene, private tagParts: BakedPart[] | undefined, private beaconParts: BakedPart[] | undefined) {
    for (const p of [...(tagParts ?? []), ...(beaconParts ?? [])]) tintCopies(p.mesh);
  }

  /** Meshes only their copies are seen of. */
  get sources(): Mesh[] {
    return [...(this.tagParts ?? []), ...(this.beaconParts ?? [])].map((p) => p.mesh);
  }

  syncTags(list: { id: number; pos: { x: number; y: number; z: number }; team: number }[], colorFor: (team: number) => Color3): void {
    const seen = new Set<number>();
    for (const t of list) {
      seen.add(t.id);
      if (this.tags.has(t.id) || !this.tagParts) continue;
      const node = new TransformNode('tag' + t.id, this.scene);
      node.position.set(t.pos.x, t.pos.y + 0.6, t.pos.z);
      const c = colorFor(t.team);
      const col = new Color4(c.r * 2, c.g * 2, c.b * 2, 1);
      const parts = this.tagParts.map((p) => {
        const i = p.mesh.createInstance('tagI');
        i.parent = node;
        i.position.setAll(0);
        i.scaling.setAll(3);
        i.instancedBuffers.color = col;
        return i;
      });
      this.tags.set(t.id, { node, parts, base: t.pos.y + 0.6 });
    }
    for (const [id, v] of this.tags) {
      if (seen.has(id)) continue;
      v.parts.forEach((p) => p.dispose());
      v.node.dispose();
      this.tags.delete(id);
    }
  }

  setupBeacons(points: { id: string; pos: { x: number; y: number; z: number }; radius: number }[]): void {
    for (const p of points) {
      const node = new TransformNode('beacon' + p.id, this.scene);
      node.position.set(p.pos.x, p.pos.y, p.pos.z);
      const color = new Color4(1, 1, 1, 1);
      const parts = (this.beaconParts ?? []).map((bp) => {
        const i = bp.mesh.createInstance('bI');
        i.parent = node;
        i.position.setAll(0);
        i.instancedBuffers.color = color;
        return i;
      });
      const ring = MeshBuilder.CreateTorus('ring' + p.id, { diameter: p.radius * 2, thickness: 0.05, tessellation: 64 }, this.scene);
      ring.position.set(p.pos.x, p.pos.y + 0.05, p.pos.z);
      const rm = new StandardMaterial('ringMat' + p.id, this.scene);
      rm.disableLighting = true;
      rm.emissiveColor = new Color3(0.9, 0.9, 0.9);
      rm.alpha = 0.7;
      ring.material = rm;
      ring.isPickable = false;
      this.beacons.set(p.id, { node, ring, ringMat: rm, parts, color });
    }
  }

  setBeacon(id: string, c: Color3, pulse: boolean): void {
    const b = this.beacons.get(id);
    if (!b) return;
    const k = pulse ? 0.6 + Math.abs(Math.sin(this.t * 6)) * 1.2 : 1.4;
    b.color.r = c.r * k;
    b.color.g = c.g * k;
    b.color.b = c.b * k;
    b.ringMat.emissiveColor = c.scale(pulse ? k : 1);
  }

  update(dt: number): void {
    this.t += dt;
    for (const v of this.tags.values()) {
      v.node.rotation.y += dt * 2.5;
      v.node.position.y = v.base + Math.sin(this.t * 3 + v.base) * 0.08;
    }
  }

  clear(): void {
    for (const v of this.tags.values()) {
      v.parts.forEach((p) => p.dispose());
      v.node.dispose();
    }
    this.tags.clear();
    for (const b of this.beacons.values()) {
      b.parts.forEach((p) => p.dispose());
      b.node.dispose();
      b.ring.dispose();
    }
    this.beacons.clear();
  }
}
