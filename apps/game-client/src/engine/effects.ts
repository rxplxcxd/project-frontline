import {
  Color3,
  Color4,
  Constants,
  DynamicTexture,
  Mesh,
  MeshBuilder,
  ParticleSystem,
  PointLight,
  Quaternion,
  StandardMaterial,
  TransformNode,
  Vector3,
  type InstancedMesh,
  type Scene,
} from './babylon';
import type { CollisionWorld, Impact } from '@frontline/game-core';
import { HIDDEN_Y, type BakedPart } from './assets';
import type { QualityProfile } from './quality';
import { TRACER_CAP, TRACER_STYLES, tracerSegment, type TracerClass, type TracerStyle } from './tracerLife';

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

interface Puff {
  m: InstancedMesh;
  p: Vector3;
  v: Vector3;
  t: number;
  life: number;
  s0: number;
  s1: number;
  a: number;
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
  private decalSrc: Mesh;
  private decals: InstancedMesh[] = [];
  private decalIdx = 0;
  private casingSrc: Mesh;
  private casings: Casing[] = [];
  private casingPool: InstancedMesh[] = [];
  private ps: ParticleSystem[] = [];
  private smokeSrc: Mesh;
  private puffs: Puff[] = [];
  private puffPool: InstancedMesh[] = [];
  private psIdx = 0;
  private texSpark: DynamicTexture;
  private texDust: DynamicTexture;
  readonly flashLight: PointLight;
  private flashT = 0;
  private worldFlashSrc: Mesh;
  private worldFlashes: { m: InstancedMesh; t: number }[] = [];
  onPropHit: ((p: Vector3, dir: Vector3, force: number) => void) | null = null;

  constructor(private scene: Scene, private q: QualityProfile, private world: CollisionWorld) {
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
    // bullet holes
    const dt = new DynamicTexture('holeTex', { width: 64, height: 64 }, scene, false);
    const ctx = dt.getContext() as CanvasRenderingContext2D;
    const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, 'rgba(5,5,5,1)');
    g.addColorStop(0.18, 'rgba(15,12,10,0.95)');
    g.addColorStop(0.32, 'rgba(60,55,50,0.6)');
    g.addColorStop(0.55, 'rgba(40,38,35,0.25)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 64);
    dt.hasAlpha = true;
    dt.update();
    const dm = new StandardMaterial('holeMat', scene);
    dm.diffuseTexture = dt;
    dm.useAlphaFromDiffuseTexture = true;
    dm.specularColor = new Color3(0.1, 0.1, 0.1);
    dm.zOffset = -3;
    dm.maxSimultaneousLights = 2;
    this.decalSrc = MeshBuilder.CreatePlane('hole', { size: 0.09 }, scene);
    this.decalSrc.material = dm;
    this.decalSrc.position.y = HIDDEN_Y;
    this.decalSrc.isPickable = false;
    // casings
    const cm = new StandardMaterial('brass', scene);
    cm.diffuseColor = new Color3(0.75, 0.55, 0.2);
    cm.specularColor = new Color3(1, 0.85, 0.5);
    cm.specularPower = 64;
    this.casingSrc = MeshBuilder.CreateCylinder('casing', { height: 0.04, diameter: 0.011, tessellation: 6 }, scene);
    this.casingSrc.material = cm;
    this.casingSrc.position.y = HIDDEN_Y;
    this.casingSrc.isPickable = false;
    // particles
    this.texSpark = radialTex(scene, 'spark', [[0, 'rgba(255,255,255,1)'], [0.3, 'rgba(255,220,150,0.9)'], [1, 'rgba(255,140,40,0)']], 32);
    this.texDust = radialTex(scene, 'dust', [[0, 'rgba(255,255,255,0.7)'], [0.5, 'rgba(255,255,255,0.25)'], [1, 'rgba(255,255,255,0)']], 64);
    const nPs = q.particles;
    for (let i = 0; i < nPs; i++) {
      const p = new ParticleSystem('fx' + i, 60, scene);
      p.emitter = new Vector3(0, HIDDEN_Y, 0);
      p.particleTexture = this.texSpark;
      p.manualEmitCount = 0;
      p.minEmitBox = Vector3.Zero();
      p.maxEmitBox = Vector3.Zero();
      p.updateSpeed = 1 / 60;
      p.start();
      this.ps.push(p);
    }
    this.flashLight = new PointLight('muzzleLight', new Vector3(0, HIDDEN_Y, 0), scene);
    this.flashLight.diffuse = new Color3(1, 0.72, 0.4);
    this.flashLight.specular = new Color3(0.6, 0.45, 0.3);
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
    // gun smoke: soft grey billboards, alpha-blended, pooled
    const sm = new StandardMaterial('gunSmoke', scene);
    const stex = radialTex(scene, 'gunSmokeTex', [[0, 'rgba(255,255,255,0.6)'], [0.45, 'rgba(255,255,255,0.28)'], [1, 'rgba(255,255,255,0)']], 64);
    sm.diffuseTexture = stex;
    sm.opacityTexture = stex;
    sm.emissiveColor = new Color3(0.62, 0.62, 0.6);
    sm.disableLighting = true;
    sm.disableDepthWrite = true;
    sm.backFaceCulling = false;
    this.smokeSrc = MeshBuilder.CreatePlane('gunSmokeP', { size: 1 }, scene);
    this.smokeSrc.material = sm;
    this.smokeSrc.billboardMode = Mesh.BILLBOARDMODE_ALL;
    this.smokeSrc.position.y = HIDDEN_Y;
    this.smokeSrc.isPickable = false;
    this.smokeSrc.registerInstancedBuffer('color', 4);
    this.smokeSrc.instancedBuffers.color = new Color4(1, 1, 1, 0);
  }

  /**
   * Gun smoke at the muzzle: `amount` ≈ puffs (fractions are random), drifting along `dir`
   * and rising. The pool is capped by the quality profile; the oldest puff is reused.
   */
  smoke(p: Vector3, dir: Vector3, amount: number): void {
    const cap = Math.max(8, this.q.particles * 4);
    let n = Math.floor(amount) + (Math.random() < amount % 1 ? 1 : 0);
    n = Math.min(n, 4);
    for (let i = 0; i < n; i++) {
      if (this.puffs.length >= cap) this.retirePuff(0);
      let m = this.puffPool.pop();
      if (!m) {
        m = this.smokeSrc.createInstance('puff');
        m.isPickable = false;
        m.instancedBuffers.color = new Color4(1, 1, 1, 0);
      }
      m.setEnabled(true);
      const sp = 0.4 + Math.random() * 0.9;
      const v = new Vector3(dir.x * sp + (Math.random() - 0.5) * 0.25, dir.y * sp + 0.2 + Math.random() * 0.15, dir.z * sp + (Math.random() - 0.5) * 0.25);
      const q = p.add(dir.scale(0.03 + Math.random() * 0.08));
      m.position.copyFrom(q);
      m.rotation.z = Math.random() * Math.PI * 2;
      this.puffs.push({ m, p: q, v, t: 0, life: 0.7 + Math.random() * 0.8, s0: 0.05 + Math.random() * 0.04, s1: 0.35 + Math.random() * 0.25, a: Math.min(0.55, 0.22 + 0.12 * amount) });
    }
  }

  private retirePuff(i: number): void {
    const pf = this.puffs[i]!;
    pf.m.setEnabled(false);
    pf.m.position.y = HIDDEN_Y;
    (pf.m.instancedBuffers.color as Color4).a = 0;
    this.puffPool.push(pf.m);
    this.puffs.splice(i, 1);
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
      smoke: this.puffs.length,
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

  muzzleLight(p: Vector3, power = 1): void {
    this.flashLight.position.copyFrom(p);
    this.flashLight.intensity = 2.2 * power;
    this.flashT = 0.05;
  }

  impact(imp: Impact, dir: Vector3, isPlayer = false): void {
    const p = new Vector3(imp.point.x, imp.point.y, imp.point.z);
    const n = new Vector3(imp.normal.x, imp.normal.y, imp.normal.z);
    if (isPlayer) {
      this.burst(p, n, 'blood');
      return;
    }
    const mat = imp.mat as string;
    if (mat === 'water') this.burst(p, n, 'water');
    else if (mat === 'metal' || mat === 'grate') this.burst(p, n, 'spark');
    else if (mat === 'wood') this.burst(p, n, 'wood');
    else if (mat === 'glass') this.burst(p, n, 'glass');
    else this.burst(p, n, 'dust');
    if (mat !== 'water' && mat !== 'glass' && Math.abs(n.length() - 1) < 0.01) this.decal(p, n);
    this.onPropHit?.(p, dir, 1);
  }

  private burst(p: Vector3, n: Vector3, kind: 'spark' | 'dust' | 'wood' | 'water' | 'blood' | 'glass'): void {
    const ps = this.ps[this.psIdx++ % this.ps.length]!;
    (ps.emitter as Vector3).copyFrom(p.add(n.scale(0.03)));
    const nn = n.lengthSquared() > 0 ? n : new Vector3(0, 1, 0);
    const spread = 0.8;
    ps.direction1 = nn.add(new Vector3(-spread, -spread * 0.3, -spread));
    ps.direction2 = nn.add(new Vector3(spread, spread, spread));
    ps.blendMode = ParticleSystem.BLENDMODE_STANDARD;
    switch (kind) {
      case 'spark':
        ps.particleTexture = this.texSpark;
        ps.blendMode = ParticleSystem.BLENDMODE_ADD;
        ps.color1 = new Color4(1, 0.9, 0.6, 1);
        ps.color2 = new Color4(1, 0.6, 0.2, 1);
        ps.colorDead = new Color4(1, 0.3, 0, 0);
        ps.minSize = 0.015;
        ps.maxSize = 0.04;
        ps.minLifeTime = 0.12;
        ps.maxLifeTime = 0.35;
        ps.minEmitPower = 3;
        ps.maxEmitPower = 7;
        ps.gravity = new Vector3(0, -12, 0);
        ps.manualEmitCount = 14;
        break;
      case 'dust':
      case 'wood':
        ps.particleTexture = this.texDust;
        ps.color1 = kind === 'wood' ? new Color4(0.45, 0.33, 0.2, 0.9) : new Color4(0.55, 0.55, 0.52, 0.6);
        ps.color2 = kind === 'wood' ? new Color4(0.35, 0.25, 0.15, 0.7) : new Color4(0.4, 0.4, 0.4, 0.5);
        ps.colorDead = new Color4(0.4, 0.4, 0.4, 0);
        ps.minSize = 0.05;
        ps.maxSize = 0.18;
        ps.minLifeTime = 0.3;
        ps.maxLifeTime = 0.7;
        ps.minEmitPower = 0.6;
        ps.maxEmitPower = 2.2;
        ps.gravity = new Vector3(0, -2, 0);
        ps.manualEmitCount = 10;
        break;
      case 'water':
        ps.particleTexture = this.texDust;
        ps.color1 = new Color4(0.8, 0.85, 0.9, 0.8);
        ps.color2 = new Color4(0.6, 0.7, 0.75, 0.6);
        ps.colorDead = new Color4(0.6, 0.7, 0.75, 0);
        ps.minSize = 0.08;
        ps.maxSize = 0.25;
        ps.minLifeTime = 0.4;
        ps.maxLifeTime = 0.8;
        ps.direction1 = new Vector3(-0.3, 3, -0.3);
        ps.direction2 = new Vector3(0.3, 5, 0.3);
        ps.minEmitPower = 1;
        ps.maxEmitPower = 1.6;
        ps.gravity = new Vector3(0, -9.8, 0);
        ps.manualEmitCount = 16;
        break;
      case 'glass':
        ps.particleTexture = this.texSpark;
        ps.color1 = new Color4(0.8, 0.9, 1, 0.9);
        ps.color2 = new Color4(0.6, 0.8, 0.9, 0.7);
        ps.colorDead = new Color4(0.6, 0.8, 0.9, 0);
        ps.minSize = 0.01;
        ps.maxSize = 0.03;
        ps.minLifeTime = 0.3;
        ps.maxLifeTime = 0.6;
        ps.minEmitPower = 1;
        ps.maxEmitPower = 3;
        ps.gravity = new Vector3(0, -9.8, 0);
        ps.manualEmitCount = 12;
        break;
      case 'blood':
        ps.particleTexture = this.texDust;
        ps.color1 = new Color4(0.45, 0.05, 0.04, 0.85);
        ps.color2 = new Color4(0.3, 0.02, 0.02, 0.7);
        ps.colorDead = new Color4(0.2, 0.02, 0.02, 0);
        ps.minSize = 0.06;
        ps.maxSize = 0.16;
        ps.minLifeTime = 0.15;
        ps.maxLifeTime = 0.35;
        ps.minEmitPower = 0.5;
        ps.maxEmitPower = 1.5;
        ps.gravity = new Vector3(0, -4, 0);
        ps.manualEmitCount = 8;
        break;
    }
  }

  private decal(p: Vector3, n: Vector3): void {
    if (this.q.decals <= 0) return;
    let m: InstancedMesh;
    if (this.decals.length < this.q.decals) {
      m = this.decalSrc.createInstance('h');
      m.isPickable = false;
      this.decals.push(m);
    } else m = this.decals[this.decalIdx++ % this.decals.length]!;
    m.setEnabled(true);
    m.position.copyFrom(p.add(n.scale(0.004)));
    // plane faces -Z by default; orient its back (+Z) into the surface
    const z = n.scale(-1);
    const up = Math.abs(z.y) > 0.9 ? new Vector3(1, 0, 0) : new Vector3(0, 1, 0);
    const x = Vector3.Cross(up, z).normalize();
    const y = Vector3.Cross(z, x).normalize();
    m.rotationQuaternion = Quaternion.RotationQuaternionFromAxis(x, y, z);
    m.scaling.setAll(0.7 + Math.random() * 0.6);
  }

  casing(pos: Vector3, dir: Vector3, big = false): void {
    if (!this.q.casings) return;
    let m = this.casingPool.pop();
    if (!m) m = this.casingSrc.createInstance('c');
    m.setEnabled(true);
    m.scaling.setAll(big ? 1.6 : 1);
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
    for (let i = this.puffs.length - 1; i >= 0; i--) {
      const pf = this.puffs[i]!;
      pf.t += dt;
      if (pf.t >= pf.life) {
        this.retirePuff(i);
        continue;
      }
      const k = pf.t / pf.life;
      pf.v.scaleInPlace(Math.exp(-dt * 2.4));
      pf.v.y += dt * 0.3;
      pf.p.addInPlace(pf.v.scale(dt));
      pf.m.position.copyFrom(pf.p);
      pf.m.scaling.setAll(pf.s0 + (pf.s1 - pf.s0) * Math.sqrt(k));
      pf.m.rotation.z += dt * 0.4;
      (pf.m.instancedBuffers.color as Color4).a = pf.a * Math.min(1, pf.t * 12) * Math.pow(1 - k, 1.6);
    }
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

  /** Between matches: clear bullet holes, tracers, brass and flashes. */
  reset(): void {
    for (const d of this.decals) d.setEnabled(false);
    this.clearTracers();
    for (const c of this.casings) {
      c.m.setEnabled(false);
      this.casingPool.push(c.m);
    }
    this.casings.length = 0;
    for (const f of this.worldFlashes) f.m.dispose();
    this.worldFlashes.length = 0;
    while (this.puffs.length) this.retirePuff(this.puffs.length - 1);
    this.flashT = 0;
    this.flashLight.intensity = 0;
    for (const p of this.ps) p.stop();
  }
}

/** Kill Confirmed tags and Domination beacons. */
export class ObjectiveVisuals {
  private tags = new Map<number, { node: TransformNode; parts: InstancedMesh[]; base: number }>();
  private beacons = new Map<string, { node: TransformNode; ring: Mesh; ringMat: StandardMaterial; parts: InstancedMesh[]; color: Color4 }>();
  private t = 0;

  constructor(private scene: Scene, private tagParts: BakedPart[] | undefined, private beaconParts: BakedPart[] | undefined) {
    for (const p of [...(tagParts ?? []), ...(beaconParts ?? [])]) {
      if (!p.mesh.instancedBuffers?.color) {
        p.mesh.registerInstancedBuffer('color', 4);
        p.mesh.instancedBuffers.color = new Color4(1, 1, 1, 1);
      }
    }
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
