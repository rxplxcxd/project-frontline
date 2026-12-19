import {
  Color3,
  Constants,
  DynamicTexture,
  Mesh,
  MeshBuilder,
  PBRMaterial,
  PointLight,
  Quaternion,
  StandardMaterial,
  TransformNode,
  Vector3,
  type Camera,
  type Material,
  type Scene,
} from './babylon';
import { ATTACHMENTS, WEAPONS, type Loadout, type WeaponDef } from '@frontline/game-core';
import type { BakedPart, Templates, WeaponTemplate } from './assets';
import type { TexSet } from './textures';
import { texFromSet } from './materials';

export interface ViewState {
  ads: number;
  sprinting: boolean;
  moving: number; // 0..1 speed fraction
  onGround: boolean;
  stance: number;
  reloading: boolean;
  reloadT: number;
  reloadDur: number;
  equipT: number; // 1 = just started equipping
  lookDX: number;
  lookDY: number;
  mag: number;
  dt: number;
  mantle: boolean;
  /** Weapon inspect progress 0..1 (0 = not inspecting). */
  inspectT?: number;
  /** Melee strike progress 0..1 (0 = none). */
  meleeT?: number;
}

const HIP = new Vector3(0.14, -0.2, 0.36);

/** First-person weapon + arms, rendered in its own rendering group so it never clips. */
export class Viewmodel {
  readonly root: TransformNode;
  private gun: TransformNode;
  private magNode: TransformNode;
  private boltNode: TransformNode;
  private meshes: Mesh[] = [];
  private armR: TransformNode;
  private armL: TransformNode;
  private def: WeaponDef | null = null;
  private t: WeaponTemplate | null = null;
  private sight = new Vector3(0, 0, 0);
  private gripR = new Vector3();
  private gripL = new Vector3();
  private muzzle = new Vector3();
  private eject = new Vector3();
  private phase = 0;
  private swayX = 0;
  private swayY = 0;
  private swayVX = 0;
  private swayVY = 0;
  private kick = 0;
  private kickV = 0;
  private kickRoll = 0;
  private boltT = 0;
  private landDip = 0;
  private flash: Mesh;
  private flashT = 0;
  readonly fill: PointLight;
  private mats = new Map<string, Material>();
  private pristine = new Map<string, Mesh>();
  private camoTex: TexSet | null = null;
  private laserDot: Mesh | null = null;
  hidden = false;
  private inspecting = false;
  private camoGpu = new Map<TexSet, ReturnType<typeof texFromSet>>();
  private sprintBlend = 0;
  private slideBlend = 0;

  constructor(private scene: Scene, camera: Camera, private tpl: Templates) {
    this.root = new TransformNode('vm', scene);
    this.root.parent = camera;
    this.gun = new TransformNode('vm_gun', scene);
    this.gun.parent = this.root;
    this.gun.rotationQuaternion = Quaternion.Identity();
    this.magNode = new TransformNode('vm_mag', scene);
    this.magNode.parent = this.gun;
    this.boltNode = new TransformNode('vm_bolt', scene);
    this.boltNode.parent = this.gun;
    this.armR = new TransformNode('vm_armR', scene);
    this.armL = new TransformNode('vm_armL', scene);
    this.armR.parent = this.gun;
    this.armL.parent = this.gun;
    this.armR.rotationQuaternion = Quaternion.Identity();
    this.armL.rotationQuaternion = Quaternion.Identity();
    this.fill = new PointLight('vmFill', new Vector3(0.2, 0.3, -0.2), scene);
    this.fill.parent = camera;
    this.fill.range = 3;
    this.fill.intensity = 0.8;
    this.fill.diffuse = new Color3(1, 0.9, 0.8);
    this.fill.specular = new Color3(0.4, 0.4, 0.4);
    // pristine copies, made before third-person rigs register instanced buffers on the templates
    for (const t of [...tpl.weapons.values(), ...tpl.attachments.values()]) {
      for (const p of [...t.body, ...t.mag, ...t.bolt]) {
        const c = p.mesh.clone(p.mesh.name + '_pv', null, true, false) as Mesh;
        c.setEnabled(false);
        this.pristine.set(p.mesh.name, c);
      }
    }
    for (const [side, node] of [['R', this.armR], ['L', this.armL]] as const) {
      for (const p of tpl.arms[side]) this.addClone(p, node);
    }
    // muzzle flash: two crossed additive quads
    const ft = new DynamicTexture('flashTex', { width: 128, height: 128 }, scene, false);
    const ctx = ft.getContext() as CanvasRenderingContext2D;
    const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, 'rgba(255,250,230,1)');
    g.addColorStop(0.25, 'rgba(255,200,110,0.9)');
    g.addColorStop(0.6, 'rgba(255,120,40,0.3)');
    g.addColorStop(1, 'rgba(255,80,20,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
    ctx.globalCompositeOperation = 'lighter';
    ctx.strokeStyle = 'rgba(255,220,160,0.7)';
    ctx.lineWidth = 6;
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(64, 64);
      ctx.lineTo(64 + Math.cos(a) * 62, 64 + Math.sin(a) * 62);
      ctx.stroke();
    }
    ft.hasAlpha = true;
    ft.update();
    const fm = new StandardMaterial('flashMat', scene);
    fm.emissiveTexture = ft;
    fm.opacityTexture = ft;
    fm.disableLighting = true;
    fm.alphaMode = Constants.ALPHA_ADD;
    fm.backFaceCulling = false;
    fm.disableDepthWrite = true;
    const a = MeshBuilder.CreatePlane('flashA', { size: 1 }, scene);
    const b = MeshBuilder.CreatePlane('flashB', { size: 1 }, scene);
    b.rotation.y = Math.PI / 2;
    const c = MeshBuilder.CreatePlane('flashC', { size: 1 }, scene);
    c.rotation.x = Math.PI / 2;
    this.flash = Mesh.MergeMeshes([a, b, c], true)!;
    this.flash.material = fm;
    this.flash.parent = this.gun;
    this.flash.renderingGroupId = 1;
    this.flash.isPickable = false;
    this.flash.setEnabled(false);
  }

  private matFor(src: Material | null): Material | null {
    if (!src) return null;
    const hit = this.mats.get(src.name);
    if (hit) return hit;
    const m = src.clone(src.name + '_vm') as Material;
    if (m instanceof PBRMaterial) {
      m.maxSimultaneousLights = 4;
      m.usePhysicalLightFalloff = false;
    }
    this.mats.set(src.name, m);
    return m;
  }

  private addClone(p: BakedPart, parent: TransformNode, offset?: Vector3): Mesh {
    const src = this.pristine.get(p.mesh.name) ?? p.mesh;
    const m = src.clone(p.mesh.name + '_vm', parent, true, false) as Mesh;
    m.setEnabled(true);
    m.position.copyFrom(offset ?? Vector3.Zero());
    m.material = this.matFor(p.mesh.material);
    m.renderingGroupId = 1;
    m.isPickable = false;
    m.receiveShadows = false;
    m.alwaysSelectAsActiveMesh = true;
    this.fill.includedOnlyMeshes.push(m);
    if (parent !== this.armR && parent !== this.armL) this.meshes.push(m);
    return m;
  }

  setCamo(tex: TexSet | null): void {
    this.camoTex = tex;
    const body = [...this.mats.entries()].find(([k]) => k.includes('wpn_body'))?.[1];
    if (body instanceof PBRMaterial) {
      if (tex) {
        let t = this.camoGpu.get(tex);
        if (!t) {
          t = texFromSet(this.scene, tex, 'camo', 4);
          this.camoGpu.set(tex, t);
        }
        body.albedoTexture = t.albedo;
        body.albedoColor = Color3.White();
        body.metallicTexture = t.orm;
        body.useRoughnessFromMetallicTextureGreen = true;
        body.useMetallnessFromMetallicTextureBlue = true;
        body.metallic = 1;
        body.roughness = 1;
      } else {
        body.albedoTexture = null;
        body.metallicTexture = null;
      }
    }
  }

  setWeapon(id: string, loadout: Loadout | undefined, def: WeaponDef): void {
    for (const m of this.meshes) m.dispose();
    this.meshes = [];
    this.laserDot?.dispose();
    this.laserDot = null;
    const t = this.tpl.weapons.get(id) ?? this.tpl.weapons.get(WEAPONS[id]?.model.slice(2) ?? 'kv7')!;
    this.t = t;
    this.def = def;
    for (const p of t.body) this.addClone(p, this.gun);
    let magReplaced = false;
    const optic = loadout?.optic ? ATTACHMENTS[loadout.optic] : undefined;
    this.sight = (t.points.sight ?? new Vector3(0, 0.06, 0.1)).clone();
    for (const slot of ['optic', 'muzzle', 'underbarrel', 'laser', 'magazine'] as const) {
      const aid = loadout?.[slot];
      if (!aid) continue;
      const a = ATTACHMENTS[aid];
      if (!a) continue;
      const at = this.tpl.attachments.get(a.model.slice(2));
      if (!at) continue;
      const mount = slot === 'optic' ? t.points.optic_mount : slot === 'muzzle' ? t.points.muzzle_mount : slot === 'underbarrel' ? t.points.under_mount : slot === 'laser' ? t.points.laser_mount : t.points.mag;
      if (!mount) continue;
      const parent = slot === 'magazine' ? this.magNode : this.gun;
      const off = slot === 'magazine' ? Vector3.Zero() : mount;
      if (slot === 'magazine') {
        this.magNode.position.setAll(0);
        magReplaced = true;
      }
      for (const p of at.body) this.addClone(p, parent, slot === 'magazine' ? mount : off);
      if (slot === 'optic' && at.points.sight) this.sight = mount.add(at.points.sight);
      if (slot === 'laser') {
        const dot = MeshBuilder.CreateBox('laserBeam', { width: 0.004, height: 0.004, depth: 30 }, this.scene);
        const lm = new StandardMaterial('laserMat', this.scene);
        lm.emissiveColor = new Color3(1, 0.1, 0.05);
        lm.disableLighting = true;
        lm.alpha = 0.35;
        lm.alphaMode = Constants.ALPHA_ADD;
        dot.material = lm;
        dot.parent = this.gun;
        dot.position = mount.add(new Vector3(0, 0, 15.05));
        dot.renderingGroupId = 1;
        this.meshes.push(dot);
        this.laserDot = dot;
      }
    }
    void optic;
    if (!magReplaced) for (const p of t.mag) this.addClone(p, this.magNode);
    for (const p of t.bolt) this.addClone(p, this.boltNode);
    this.gripR = (t.points.grip_R ?? Vector3.Zero()).clone();
    this.gripL = (t.points.grip_L ?? new Vector3(0, -0.02, 0.25)).clone();
    if (loadout?.underbarrel && t.points.under_mount) this.gripL = t.points.under_mount.add(new Vector3(0, -0.06, 0));
    this.muzzle = (loadout?.muzzle && t.points.muzzle_mount ? t.points.muzzle_mount.add(new Vector3(0, 0, 0.12)) : t.points.muzzle ?? new Vector3(0, 0, 0.6)).clone();
    this.eject = (t.points.eject ?? new Vector3(0.03, 0.03, 0.05)).clone();
    this.flash.position.copyFrom(this.muzzle);
    if (this.camoTex) this.setCamo(this.camoTex);
    this.setHidden(this.hidden);
  }

  /**
   * Gunsmith/menu showcase: arms hidden, the weapon floats at `offset` (camera space)
   * and turns slowly around its own centre.
   */
  inspect(dt: number, spin: number, offset: Vector3, tilt = 0.1): void {
    if (!this.t) return;
    this.inspecting = true;
    this.armR.setEnabled(false);
    this.armL.setEnabled(false);
    this.flash.setEnabled(false);
    this.flashT = 0;
    const q = this.gun.rotationQuaternion!;
    Quaternion.RotationYawPitchRollToRef(spin, tilt, 0, q);
    const c = new Vector3(0, this.sight.y * 0.5, this.muzzle.z * 0.42);
    const rc = c.applyRotationQuaternion(q);
    this.gun.position.copyFrom(offset.subtract(rc));
    this.magNode.position.setAll(0);
    this.boltNode.position.setAll(0);
    this.fill.position.set(offset.x - 0.6, offset.y + 0.7, offset.z - 0.9);
    this.fill.range = 6;
    this.fill.intensity = 3.2;
    this.fill.diffuse.set(1, 0.92, 0.82);
    void dt;
  }

  endInspect(): void {
    if (!this.inspecting) return;
    this.inspecting = false;
    this.armR.setEnabled(true);
    this.armL.setEnabled(true);
    this.fill.position.set(0.2, 0.3, -0.2);
    this.fill.range = 3;
  }

  setHidden(h: boolean): void {
    this.hidden = h;
    this.root.setEnabled(!h);
  }

  fire(): void {
    const d = this.def;
    if (!d) return;
    const k = Math.min(1.6, d.recoil.visualKick * (d.class === 'SNIPER' || d.class === 'SHOTGUN' ? 1.6 : 1));
    this.kickV += 9 * k;
    this.kickRoll = (Math.random() - 0.5) * 0.08 * k;
    this.flashT = 0.05;
    this.flash.rotation.z = Math.random() * Math.PI;
    const s = d.class === 'SHOTGUN' ? 0.45 : d.class === 'SNIPER' ? 0.5 : d.class === 'PISTOL' ? 0.22 : 0.3;
    this.flash.scaling.setAll(s * (0.8 + Math.random() * 0.4));
    if (d.class === 'SNIPER' || d.class === 'SHOTGUN') this.boltT = 1;
  }

  land(speed: number): void {
    this.landDip = Math.min(1, speed / 14);
  }

  get flashActive(): boolean {
    return this.flashT > 0;
  }

  /** World-space muzzle and shell-eject positions for effects. */
  muzzleWorld(): Vector3 {
    this.gun.computeWorldMatrix(true);
    return Vector3.TransformCoordinates(this.muzzle, this.gun.getWorldMatrix());
  }
  ejectWorld(): { pos: Vector3; dir: Vector3 } {
    const wm = this.gun.getWorldMatrix();
    return { pos: Vector3.TransformCoordinates(this.eject, wm), dir: Vector3.TransformNormal(new Vector3(1, 0.6, -0.2), wm).normalize() };
  }

  update(s: ViewState, fillColor: Color3): void {
    const dt = s.dt;
    const d = this.def;
    if (!d || !this.t) return;
    this.endInspect();
    this.fill.diffuse.copyFrom(fillColor);
    this.fill.intensity = 1.1 + (this.flashT > 0 ? 3 : 0);
    // sway spring from look delta
    const swayK = 1 - s.ads * 0.8;
    // Springs are integrated in fixed sub-steps: explicit integration with a whole
    // low-FPS frame (dt ≈ 0.15 s) is unstable and flings the weapon out of view.
    const steps = Math.min(24, Math.max(1, Math.ceil(dt * 120)));
    const h = dt / steps;
    const lookX = s.lookDX * 0.0009 * swayK;
    const lookY = s.lookDY * 0.0009 * swayK;
    for (let i = 0; i < steps; i++) {
      this.swayVX += (-lookX - this.swayX * 60) * h;
      this.swayVY += (-lookY - this.swayY * 60) * h;
      this.swayVX *= Math.exp(-h * 11);
      this.swayVY *= Math.exp(-h * 11);
      this.swayX = Math.max(-0.06, Math.min(0.06, this.swayX + this.swayVX * h * 8));
      this.swayY = Math.max(-0.06, Math.min(0.06, this.swayY + this.swayVY * h * 8));
      // recoil spring (semi-implicit Euler)
      this.kickV += (-this.kick * 180 - this.kickV * 16) * h;
      this.kick += this.kickV * h;
    }
    this.kickRoll *= Math.exp(-dt * 10);
    this.landDip *= Math.exp(-dt * 7);
    // bob
    const moving = s.onGround ? s.moving : 0;
    this.phase += dt * (s.sprinting ? 13 : 9.5) * Math.min(1, moving * 1.4);
    const bobA = (1 - s.ads * 0.85) * moving * (s.sprinting ? 1.7 : 1);
    const bobX = Math.sin(this.phase) * 0.011 * bobA;
    const bobY = -Math.abs(Math.cos(this.phase)) * 0.013 * bobA;
    this.sprintBlend += ((s.sprinting && !s.reloading ? 1 : 0) - this.sprintBlend) * Math.min(1, dt * 9);
    this.slideBlend += ((s.stance === 2 ? 1 : 0) - this.slideBlend) * Math.min(1, dt * 8);
    // ads alignment: put the sight on the view axis
    const adsPos = new Vector3(-this.sight.x, -this.sight.y, 0.2 - this.sight.z + (d.class === 'SNIPER' ? 0.05 : 0));
    const hipPos = HIP.subtract(this.gripR);
    const e = s.ads * s.ads * (3 - 2 * s.ads);
    const pos = Vector3.Lerp(hipPos, adsPos, e);
    pos.x += bobX + this.swayX * 0.5;
    pos.y += bobY + this.swayY * 0.5 - this.landDip * 0.05;
    pos.z -= this.kick * 0.012 * (1 - s.ads * 0.4);
    let pitch = -this.kick * 0.012 * (1 - s.ads * 0.5) + this.swayY * 1.6 + this.landDip * 0.08;
    let yaw = this.swayX * 1.6;
    let roll = this.kickRoll + this.swayX * 2 + Math.sin(this.phase * 0.5) * 0.02 * bobA;
    // sprint pose
    const sp = this.sprintBlend * (1 - s.ads);
    pitch += sp * 0.32;
    yaw += sp * -0.75;
    roll += sp * 0.35;
    pos.x += sp * -0.05;
    pos.y += sp * -0.05;
    // slide tilt
    roll -= this.slideBlend * 0.3;
    // reload choreography
    let magDrop = 0;
    if (s.reloading) {
      const r = Math.min(1, s.reloadT);
      const tilt = Math.sin(r * Math.PI);
      roll += tilt * 0.55;
      pitch -= tilt * 0.22;
      pos.y -= tilt * 0.04;
      pos.x -= tilt * 0.03;
      if (!d.perShellReload) magDrop = r < 0.5 ? Math.min(1, r * 4) : Math.max(0, 1 - (r - 0.5) * 3);
    }
    // equip
    if (s.equipT > 0) {
      pitch += s.equipT * 0.9;
      pos.y -= s.equipT * 0.25;
    }
    if (s.mantle) {
      pos.y -= 0.12;
      pitch += 0.4;
    }
    // prone: the weapon sits a little lower and steadier
    if (s.stance === 3) {
      pos.y -= 0.015 * (1 - s.ads);
      roll += 0.04 * (1 - s.ads);
    }
    // inspect: turn the weapon to show its side, then back
    if (s.inspectT && s.inspectT > 0) {
      const k = Math.sin(Math.min(1, s.inspectT) * Math.PI);
      const k2 = Math.sin(Math.min(1, s.inspectT) * Math.PI * 2);
      yaw += k * 0.95;
      roll -= k * 0.55 + k2 * 0.12;
      pitch -= k * 0.12;
      pos.x -= k * 0.09;
      pos.y += k * 0.035;
      pos.z += k * 0.04;
    }
    // melee: a short butt-stroke forward and to the left
    if (s.meleeT && s.meleeT > 0) {
      const t = Math.min(1, s.meleeT);
      const k = t < 0.35 ? Math.sin((t / 0.35) * Math.PI * 0.5) : Math.cos(((t - 0.35) / 0.65) * Math.PI * 0.5);
      pos.z += k * 0.17;
      pos.x -= k * 0.08;
      pos.y += k * 0.03;
      yaw += k * 0.5;
      pitch -= k * 0.25;
      roll += k * 0.6;
    }
    this.gun.position.copyFrom(pos);
    this.gun.rotationQuaternion = Quaternion.RotationYawPitchRoll(yaw, pitch, roll);
    this.magNode.position.set(0, -0.28 * magDrop, -0.06 * magDrop);
    this.magNode.rotation.x = 0.4 * magDrop;
    // bolt cycle
    if (this.boltT > 0) this.boltT = Math.max(0, this.boltT - dt * (d.class === 'SNIPER' ? 1.4 : 2.4));
    const boltBack = s.mag === 0 && !s.reloading ? 1 : Math.sin(Math.min(1, (1 - this.boltT) * 1.0) * Math.PI) * (this.boltT > 0 ? 1 : 0);
    this.boltNode.position.z = -0.07 * boltBack;
    // arms: hands at grips, forearms toward fixed elbow anchors behind the gun
    const leftTarget = magDrop > 0.05 && this.t.points.mag ? Vector3.Lerp(this.gripL, this.t.points.mag.add(new Vector3(0, -0.28 * magDrop, -0.06 * magDrop)), Math.min(1, magDrop * 1.5)) : d.perShellReload && s.reloading ? this.gripL.add(new Vector3(0, -0.06, -0.1 * Math.sin(s.reloadT * Math.PI * 6))) : this.gripL;
    this.placeArm(this.armR, this.gripR, new Vector3(0.17, -0.3, -0.35));
    this.placeArm(this.armL, leftTarget, new Vector3(-0.22, -0.32, -0.05));
    // muzzle flash
    if (this.flashT > 0) {
      this.flashT -= dt;
      this.flash.setEnabled(!this.hiddenFlash);
    } else this.flash.setEnabled(false);
  }

  hiddenFlash = false;

  private placeArm(arm: TransformNode, hand: Vector3, elbowAnchor: Vector3): void {
    arm.position.copyFrom(hand);
    const toElbow = elbowAnchor.subtract(hand).normalize();
    // arm local -Z points to the elbow
    const z = toElbow.scale(-1);
    let y = new Vector3(0, 1, 0);
    const x = Vector3.Cross(y, z).normalize();
    y = Vector3.Cross(z, x).normalize();
    arm.rotationQuaternion = Quaternion.RotationQuaternionFromAxis(x, y, z);
  }
}
