import {
  Color3,
  Constants,
  DynamicTexture,
  Matrix,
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
import { ATTACHMENTS, WEAPONS, type GearId, type Loadout, type WeaponDef } from '@frontline/game-core';
import type { BakedPart, Templates, WeaponTemplate } from './assets';
import { copyMaterial } from './copyMaterial';
import { GEAR_MODEL } from './gearFx';
import { limitLights } from './lightLimit';
import { SightGlass } from './optics';
import { eyeDistance, IRONS, opticPart, SIGHTS, type Sight } from './sightLine';
import type { TexSet } from './textures';
import { texFromSet } from './materials';
import { flashFor, type FlashShot, type MuzzleDevice } from './muzzleFx';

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
  /** Tangent of half the picture's height when fully aimed: sets how far the sights are held from the eye. */
  tan: number;
  /** Weapon inspect progress 0..1 (0 = not inspecting). */
  inspectT?: number;
  /** Melee strike progress 0..1 (0 = none). */
  meleeT?: number;
  /** Footsteps travelled (from the camera), so the weapon bobs on the same footfalls. */
  step?: number;
  /** Weapon sway setting, 0..1. */
  swayScale?: number;
  /** Grenade or item in the hands instead of the weapon. */
  hold?: HoldState | null;
}

export interface HoldState {
  item: GearId;
  /** ready = grenade held to throw; throw = it leaves the hand; use = medicine or a plate. */
  phase: 'ready' | 'throw' | 'use';
  /** ready: seconds held; throw and use: progress 0..1. */
  t: number;
}

/** Where item and hands are, in view space (x right, y up, z ahead; metres and radians). */
interface HoldPose {
  p: [number, number, number];
  /** pitch, yaw, roll */
  r: [number, number, number];
  /** Hands relative to the item, and which way each hand is rolled. */
  R: [number, number, number, number] | null;
  L: [number, number, number, number] | null;
  scale?: number;
}

const smooth = (a: number, b: number, x: number): number => {
  const k = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return k * k * (3 - 2 * k);
};

function holdPose(h: HoldState): HoldPose {
  const t = h.t;
  if (h.phase === 'ready') {
    // the left hand pulls the pin and drops away, the right arm draws back and stays there
    const pull = smooth(0.02, 0.2, t), back = smooth(0.12, 0.34, t), breathe = Math.sin(t * 2.4) * 0.004;
    return {
      p: [0.07 + back * 0.16, -0.095 + back * 0.045 + breathe, 0.44 - back * 0.06], r: [-0.15 - back * 0.45, 0.35, -0.12 - back * 0.25],
      R: [0.012, -0.02, -0.02, 0.35], L: pull < 1 ? [-0.06 - pull * 0.2, 0.05 - pull * 0.22, 0.01 - pull * 0.04, -0.5] : null,
    };
  }
  if (h.phase === 'throw') {
    const k = smooth(0, 0.5, t), down = smooth(0.45, 1, t);
    return { p: [0.23 - k * 0.2, -0.05 + Math.sin(k * Math.PI) * 0.1 - k * 0.06 - down * 0.42, 0.36 + k * 0.26 - down * 0.18], r: [-0.6 + k * 1.5, 0.35 - k * 0.3, -0.37 + k * 0.3], R: [0.012, -0.02, -0.02, 0.35], L: null, scale: t < 0.22 ? 1 : 0 };
  }
  const work = Math.min(1, t * 1.06);
  switch (h.item) {
    case 'bandage': {
      // wound round the left forearm
      const a = work * Math.PI * 9;
      const along = work * 0.09;
      return { p: [-0.01 + Math.cos(a) * 0.052 - along * 0.5, -0.1 + Math.sin(a) * 0.045, 0.46 - along], r: [a, 0.5, 0.2], R: [0.062, -0.035, -0.045, 0.2], L: [-0.03 - Math.cos(a) * 0.052, -0.005 - Math.sin(a) * 0.045, 0.085, 0.5], scale: 1.15 };
    }
    case 'drink': {
      const up = smooth(0.18, 0.42, t) * (1 - smooth(0.86, 1, t)), open = Math.sin(smooth(0, 0.18, t) * Math.PI);
      return { p: [0.08 - up * 0.05, -0.175 + up * 0.085 - open * 0.01, 0.46 - up * 0.14], r: [-up * 0.95, 0.5, 0.05], R: [0.034, 0.045, -0.035, 0.5], L: up < 0.05 ? [-0.03, 0.13, -0.02, -0.7] : null };
    }
    case 'pills': {
      const shake = smooth(0.1, 0.2, t) * (1 - smooth(0.45, 0.55, t)), up = smooth(0.55, 0.78, t);
      return { p: [0.04 + up * 0.05, -0.12 + Math.sin(t * 70) * 0.01 * shake - up * 0.03, 0.43], r: [shake * 1.5 + up * 0.2, 0.3, 0.1 + shake * 0.5], R: [0.03, 0.02, -0.03, 0.5], L: [-0.06 + up * 0.03, -0.06 + up * 0.13, 0.05 - up * 0.16, 1.2] };
    }
    case 'plate': {
      const inn = smooth(0.35, 0.85, t), press = Math.sin(smooth(0.82, 1, t) * Math.PI);
      return { p: [0.0, -0.21 - inn * 0.28 - press * 0.03, 0.62 - inn * 0.3], r: [-0.25 - inn * 0.8, 3.18, 0.04 - inn * 0.04], R: [0.115, 0.13, -0.02, 0.2], L: [-0.115, 0.13, -0.02, -0.2] };
    }
    default: {
      // kits: held open in front of the chest while one hand works
      const rummage = Math.sin(t * 34) * 0.012 * smooth(0.12, 0.2, t) * (1 - smooth(0.86, 0.95, t));
      return { p: [0.0, -0.225, 0.54], r: [-0.8, 3.24, 0.02], R: [0.06 + rummage * 2, 0.1 + rummage, -0.05, 0.1], L: [-0.125, 0.07, -0.02, -0.4] };
    }
  }
}

/**
 * How heavy each class feels in the hands: heavier weapons sway further, settle slower and bob
 * more. Presentation only; handling numbers that affect play live in game-core.
 */
export const CLASS_WEIGHT: Record<string, number> = { PISTOL: 0.35, SMG: 0.55, SHOTGUN: 0.8, AR: 0.75, DMR: 0.9, SNIPER: 1.1, LMG: 1.25 };

const HIP = new Vector3(0.14, -0.2, 0.36);
/** Turning, walking and firing move aimed sights by no more than this (rad). */
const AIM_SWAY = 0.0075;
const still = (v: number): number => AIM_SWAY * Math.tanh(v / AIM_SWAY);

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
  /** The middle of the opening one looks through, and how it is to be held. */
  private sight = new Vector3(0, 0, 0);
  private look: Sight = SIGHTS.flip_rear!;
  readonly glass: SightGlass;
  private gripR = new Vector3();
  private gripL = new Vector3();
  private muzzle = new Vector3();
  private eject = new Vector3();
  private phase = 0;
  private bobAmp = 0;
  private swayX = 0;
  private swayY = 0;
  private swayVX = 0;
  private swayVY = 0;
  private kick = 0;
  private kickV = 0;
  private kickRoll = 0;
  private boltT = 0;
  private landDip = 0;
  /** Flash at the muzzle: a small core facing the eye and flame jets along the bore. */
  private flash: TransformNode;
  private flashCore: Mesh;
  private flashJets: Mesh;
  private flashT = 0;
  private flashShot: FlashShot | null = null;
  private muzzleDevice: MuzzleDevice = null;
  /** Shots fired since the last ADS state, for tests and tuning. */
  lastFlash: { core: number; jetL: number; device: MuzzleDevice; ads: number } | null = null;
  private adsNow = 0;
  readonly fill: PointLight;
  private mats = new Map<string, Material>();
  private pristine = new Map<string, Mesh>();
  private camoTex: TexSet | null = null;
  private laser: Mesh;
  hidden = false;
  private inspecting = false;
  private camoGpu = new Map<TexSet, ReturnType<typeof texFromSet>>();
  private sprintBlend = 0;
  /** 0 = weapon in the hands, 1 = item in the hands (the weapon dips out of view in between). */
  private holdK = 0;
  private holdNode: TransformNode;
  private holdItem = '';
  private holdMeshes: Mesh[] = [];
  private lastHold: HoldState | null = null;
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
    this.holdNode = new TransformNode('vm_hold', scene);
    this.holdNode.parent = this.root;
    this.holdNode.rotationQuaternion = Quaternion.Identity();
    this.holdNode.setEnabled(false);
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
    // pristine copies of everything that comes into the hands, made before third-person rigs register
    // instanced buffers on the templates. They wear what the real ones will wear and stand in the same
    // light, so that nothing has to be built when a weapon is drawn for the first time.
    this.glass = new SightGlass(scene);
    const guns = [...tpl.weapons.values(), ...tpl.attachments.values()].flatMap((t) => [...t.body, ...t.mag, ...t.longMag, ...t.bolt, ...t.tip, ...t.irons, ...t.folded, ...(t.lens ? [t.lens] : [])]), items = Object.values(GEAR_MODEL).flatMap((n) => tpl.props.get(n) ?? []);
    for (const p of [...guns, ...items]) {
      if (this.pristine.has(p.mesh.name)) continue;
      const c = p.mesh.clone(p.mesh.name + '_pv', null, true, false) as Mesh;
      c.setEnabled(false);
      c.material = p.mat === 'lens' ? this.glass.blank : this.matFor(p.mesh.material);
      c.receiveShadows = false;
      if (items.includes(p)) c.hasVertexAlpha = false;
      this.pristine.set(p.mesh.name, c);
    }
    this.fill.includedOnlyMeshes = [...this.pristine.values()];
    for (const [side, node] of [['R', this.armR], ['L', this.armL]] as const) {
      for (const p of tpl.arms[side]) this.addClone(p, node);
    }
    // muzzle flash. From behind the gun a real flash is a small hot core with flame jets out
    // to the sides, so the core quad faces the eye and stays small, and the jets are two
    // crossed quads lying along the bore: they read from the side and are edge-on (nearly
    // invisible) from straight behind, where they would cover the sight picture.
    const flashMat = (name: string, draw: (ctx: CanvasRenderingContext2D) => void, w: number, hgt: number) => {
      const tex = new DynamicTexture(name + 'Tex', { width: w, height: hgt }, scene, true);
      const ctx = tex.getContext() as CanvasRenderingContext2D;
      ctx.clearRect(0, 0, w, hgt);
      draw(ctx);
      tex.hasAlpha = true;
      tex.update();
      const m = new StandardMaterial(name, scene);
      m.emissiveTexture = tex;
      m.opacityTexture = tex;
      m.disableLighting = true;
      m.alphaMode = Constants.ALPHA_ADD;
      m.backFaceCulling = false;
      m.disableDepthWrite = true;
      return m;
    };
    const coreMat = flashMat('flashCore', (ctx) => {
      const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
      g.addColorStop(0, 'rgba(255,253,240,1)');
      g.addColorStop(0.28, 'rgba(255,232,165,1)');
      g.addColorStop(0.55, 'rgba(255,165,70,0.55)');
      g.addColorStop(1, 'rgba(255,90,20,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 128, 128);
      // four short, soft petals (the gas escaping around the bullet)
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * Math.PI * 2 + 0.4;
        const pg = ctx.createLinearGradient(64, 64, 64 + Math.cos(a) * 58, 64 + Math.sin(a) * 58);
        pg.addColorStop(0, 'rgba(255,210,140,0.55)');
        pg.addColorStop(1, 'rgba(255,120,40,0)');
        ctx.strokeStyle = pg;
        ctx.lineWidth = 9;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(64, 64);
        ctx.lineTo(64 + Math.cos(a) * 52, 64 + Math.sin(a) * 52);
        ctx.stroke();
      }
    }, 128, 128);
    // jet: hot at the muzzle end (u = 1, see the bake below), a ragged tongue fading forward
    const jetMat = flashMat('flashJet', (ctx) => {
      const W = 256, H = 64;
      for (let k = 0; k < 3; k++) {
        const len = W * (0.55 + k * 0.2);
        const g = ctx.createLinearGradient(W, 0, W - len, 0);
        g.addColorStop(0, k === 0 ? 'rgba(255,250,225,0.95)' : 'rgba(255,215,140,0.55)');
        g.addColorStop(0.35, 'rgba(255,170,80,0.45)');
        g.addColorStop(1, 'rgba(255,90,20,0)');
        ctx.fillStyle = g;
        const hh = H * (0.32 - k * 0.07);
        ctx.beginPath();
        ctx.moveTo(W, H / 2 - hh * 0.35);
        ctx.quadraticCurveTo(W - len * 0.35, H / 2 - hh, W - len, H / 2 + (k - 1) * 3);
        ctx.quadraticCurveTo(W - len * 0.35, H / 2 + hh, W, H / 2 + hh * 0.35);
        ctx.closePath();
        ctx.fill();
      }
    }, 256, 64);
    this.flash = new TransformNode('flash', scene);
    this.flash.parent = this.gun;
    this.flashCore = MeshBuilder.CreatePlane('flashCoreQ', { size: 1 }, scene);
    this.flashCore.material = coreMat;
    // just in front of the muzzle, so the barrel tip does not hide half of it
    this.flashCore.position.z = 0.03;
    // jets: unit quads lying along +Z (the bore), from the muzzle (z = 0) to z = 1
    const ja = MeshBuilder.CreatePlane('flashJetA', { size: 1 }, scene);
    ja.bakeTransformIntoVertices(Matrix.RotationY(Math.PI / 2).multiply(Matrix.Translation(0, 0, 0.5)));
    const jb = MeshBuilder.CreatePlane('flashJetB', { size: 1 }, scene);
    jb.bakeTransformIntoVertices(Matrix.RotationY(Math.PI / 2).multiply(Matrix.RotationZ(Math.PI / 2)).multiply(Matrix.Translation(0, 0, 0.5)));
    this.flashJets = Mesh.MergeMeshes([ja, jb], true)!;
    this.flashJets.material = jetMat;
    for (const m of [this.flashCore, this.flashJets]) {
      m.parent = this.flash;
      m.renderingGroupId = 1;
      m.isPickable = false;
      // stretched anew with every shot: always the same shader
      m.ignoreNonUniformScaling = true;
    }
    this.flash.setEnabled(false);
    this.laser = MeshBuilder.CreateBox('laserBeam', { width: 0.004, height: 0.004, depth: 30 }, scene);
    const lm = new StandardMaterial('laserMat', scene);
    lm.emissiveColor = new Color3(1, 0.1, 0.05);
    lm.disableLighting = true;
    lm.alpha = 0.35;
    lm.alphaMode = Constants.ALPHA_ADD;
    this.laser.material = lm;
    this.laser.parent = this.gun;
    this.laser.renderingGroupId = 1;
    this.laser.isPickable = false;
    this.laser.setEnabled(false);
  }

  private matFor(src: Material | null): Material | null {
    if (!src) return null;
    const hit = this.mats.get(src.name);
    if (hit) return hit;
    const m = copyMaterial(src, src.name + '_vm');
    if (m instanceof PBRMaterial) {
      limitLights(m, 4);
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
    if (parent === this.holdNode) this.holdMeshes.push(m);
    else if (parent !== this.armR && parent !== this.armL) this.meshes.push(m);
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
    this.laser.setEnabled(false);
    const t = this.tpl.weapons.get(id) ?? this.tpl.weapons.get(WEAPONS[id]?.model.slice(2) ?? 'kv7')!;
    this.t = t;
    this.def = def;
    const model = (slot: 'optic' | 'muzzle' | 'underbarrel' | 'laser' | 'magazine') => ATTACHMENTS[loadout?.[slot] ?? '']?.model.slice(2) ?? '';
    const part = (name: string, mount: Vector3 | undefined) => (mount ? this.tpl.attachments.get(name) : undefined);
    for (const p of t.body) this.addClone(p, this.gun);
    for (const p of t.bolt) this.addClone(p, this.boltNode);
    this.magNode.position.setAll(0);
    for (const p of model('magazine') === 'extmag' ? t.longMag : t.mag) this.addClone(p, this.magNode);
    // a magazine to be drawn quickly has a loop to pull at
    if (model('magazine') === 'fastmag') for (const p of part('pull', t.points.mag_end)?.body ?? []) this.addClone(p, this.magNode, t.points.mag_end);
    for (const slot of ['underbarrel', 'laser'] as const) {
      const at = slot === 'laser' ? t.points.laser_mount : t.points.under_mount;
      for (const p of part(model(slot), at)?.body ?? []) this.addClone(p, this.gun, at);
    }
    if (model('laser') && t.points.laser_mount) {
      this.laser.position = t.points.laser_mount.add(new Vector3(0, 0, 15.05));
      this.laser.setEnabled(true);
    }
    // the sights: an optic, or the weapon's own. On a pistol both travel with the slide
    const irons = IRONS[t.id], holder = irons?.slide ? this.boltNode : this.gun;
    const name = opticPart(model('optic'), def.class), optic = part(name, t.points.optic_mount);
    for (const p of optic ? t.folded : t.irons) this.addClone(p, holder);
    for (const p of optic?.body ?? []) this.addClone(p, holder, t.points.optic_mount);
    const foot = (optic ? t.points.optic_mount : t.points.iron_rear) ?? Vector3.Zero(), lens = optic ? optic.lens : t.lens;
    this.look = SIGHTS[optic ? name : irons?.rear ?? ''] ?? SIGHTS.flip_rear!;
    this.sight = optic?.points.sight ? foot.add(optic.points.sight) : (t.points.sight ?? new Vector3(0, 0.06, 0.1)).clone();
    if (lens) this.glass.fit(this.pristine.get(lens.mesh.name) ?? lens.mesh, this.look, holder, foot);
    else this.glass.remove();
    // the muzzle: its own device, or another in its place
    const device = part(model('muzzle'), t.points.muzzle_mount);
    for (const p of device ? device.body : t.tip) this.addClone(p, this.gun, device ? t.points.muzzle_mount : undefined);
    this.gripR = (t.points.grip_R ?? Vector3.Zero()).clone();
    this.gripL = (t.points.grip_L ?? new Vector3(0, -0.02, 0.25)).clone();
    if (loadout?.underbarrel && t.points.under_mount) this.gripL = t.points.under_mount.add(new Vector3(0, -0.06, 0));
    this.muzzle = device?.points.muzzle ? t.points.muzzle_mount!.add(device.points.muzzle) : (t.points.muzzle ?? new Vector3(0, 0, 0.6)).clone();
    this.eject = (t.points.eject ?? new Vector3(0.03, 0.03, 0.05)).clone();
    this.flash.position.copyFrom(this.muzzle);
    const dev = loadout?.muzzle;
    this.muzzleDevice = dev === 'suppressor' || dev === 'flashhider' || dev === 'comp' ? dev : null;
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
    this.throughGlass(0, new Color3(0.8, 0.86, 0.95));
    void dt;
  }

  /** How far the muzzle stands out in front (m). */
  get reach(): number {
    return this.muzzle.z;
  }

  /** What is in the glass: `aim` 0 seen from outside, 1 with the eye behind it. */
  private throughGlass(aim: number, sky: Color3): void {
    if (!this.glass.fitted) return;
    const q = this.gun.rotationQuaternion!;
    this.toEye.copyFrom(this.sight);
    if (this.glass.on === this.boltNode) this.toEye.addInPlace(this.boltNode.position);
    this.toEye.rotateByQuaternionToRef(q, this.toEye).addInPlace(this.gun.position);
    Vector3.Forward().rotateByQuaternionToRef(q, this.bore);
    this.glass.update(aim, this.bore, this.toEye, sky, this.scene.imageProcessingConfiguration.exposure);
  }
  private toEye = new Vector3();
  private bore = new Vector3();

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
    const f = flashFor(d.class, this.muzzleDevice, this.adsNow, Math.random());
    this.flashShot = f;
    this.flashT = f.life;
    this.lastFlash = { core: f.core, jetL: f.jetL, device: this.muzzleDevice, ads: this.adsNow };
    // a different petal and jet orientation every shot
    this.flash.rotation.z = Math.random() * Math.PI * 2;
    this.flashCore.scaling.set(f.core, f.core, 1);
    this.flashJets.scaling.set(f.jetW, f.jetW, f.jetL);
    this.flashJets.setEnabled(f.jetL > 0.001);
    this.flashCore.setEnabled(f.core > 0.004);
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
    this.adsNow = s.ads;
    this.fill.intensity = 1.1 + (this.flashT > 0 && this.flashShot ? 3 * this.flashShot.light : 0);
    // sway spring from look delta
    const weight = CLASS_WEIGHT[d.class] ?? 0.75;
    const swayS = s.swayScale ?? 1;
    const swayK = (1 - s.ads * 0.8) * swayS * (0.7 + 0.5 * weight);
    // heavier weapons settle slower and overshoot a little more
    const swayStiff = 60 / (0.55 + 0.65 * weight);
    const swayDamp = 11 / (0.7 + 0.4 * weight);
    const swayMax = 0.06 * (0.8 + 0.4 * weight);
    // Springs are integrated in fixed sub-steps: explicit integration with a whole
    // low-FPS frame (dt ≈ 0.15 s) is unstable and flings the weapon out of view.
    const steps = Math.min(24, Math.max(1, Math.ceil(dt * 120)));
    const h = dt / steps;
    const lookX = s.lookDX * 0.0009 * swayK;
    const lookY = s.lookDY * 0.0009 * swayK;
    for (let i = 0; i < steps; i++) {
      this.swayVX += (-lookX - this.swayX * swayStiff) * h;
      this.swayVY += (-lookY - this.swayY * swayStiff) * h;
      this.swayVX *= Math.exp(-h * swayDamp);
      this.swayVY *= Math.exp(-h * swayDamp);
      this.swayX = Math.max(-swayMax, Math.min(swayMax, this.swayX + this.swayVX * h * 8));
      this.swayY = Math.max(-swayMax, Math.min(swayMax, this.swayY + this.swayVY * h * 8));
      // recoil spring (semi-implicit Euler)
      this.kickV += (-this.kick * 180 - this.kickV * 16) * h;
      this.kick += this.kickV * h;
    }
    this.kickRoll *= Math.exp(-dt * 10);
    this.landDip *= Math.exp(-dt * 7);
    // bob
    const moving = s.onGround ? s.moving : 0;
    // half a bob cycle per footstep: the weapon dips on the same footfall as the camera
    if (s.step !== undefined) this.phase = s.step * Math.PI;
    else this.phase += dt * (s.sprinting ? 13 : 9.5) * Math.min(1, moving * 1.4);
    this.bobAmp += (moving - this.bobAmp) * Math.min(1, dt * 8);
    const bobA = (1 - s.ads * 0.85) * this.bobAmp * (s.sprinting ? 1.7 : 1) * (0.4 + 0.6 * swayS) * (0.8 + 0.4 * weight);
    const bobX = Math.sin(this.phase) * 0.011 * bobA;
    const bobY = -Math.abs(Math.cos(this.phase)) * 0.013 * bobA;
    this.sprintBlend += ((s.sprinting && !s.reloading ? 1 : 0) - this.sprintBlend) * Math.min(1, dt * 9);
    this.slideBlend += ((s.stance === 2 ? 1 : 0) - this.slideBlend) * Math.min(1, dt * 8);
    const hipPos = HIP.subtract(this.gripR);
    const e = s.ads * s.ads * (3 - 2 * s.ads), loose = 1 - e;
    // at the hip the weapon shifts and turns in the hands. Aimed, it moves as one with the eye: it turns
    // around the eye, by a little, so that rear sight, front sight and target stay in line
    const aimYaw = still(this.swayX * 1.1 + bobX * 1.8), aimPitch = still(-this.swayY * 1.1 - bobY * 1.8 + this.landDip * 0.02 - this.kick * 0.006), aimRoll = this.kickRoll * 0.4 + this.swayX * 0.6;
    this.aimed.set(-this.sight.x, -this.sight.y, eyeDistance(this.look, s.tan) - this.sight.z);
    this.aimed.rotateByQuaternionToRef(Quaternion.RotationYawPitchRollToRef(aimYaw, aimPitch, aimRoll, this.turn), this.aimed);
    this.aimed.z -= this.kick * 0.007;
    hipPos.x += bobX + this.swayX * 0.5;
    hipPos.y += bobY + this.swayY * 0.5 - this.landDip * 0.05;
    hipPos.z -= this.kick * 0.012;
    const pos = Vector3.Lerp(hipPos, this.aimed, e);
    let pitch = (-this.kick * 0.012 + this.swayY * 1.6 + this.landDip * 0.08) * loose + aimPitch * e;
    let yaw = this.swayX * 1.6 * loose + aimYaw * e;
    let roll = (this.kickRoll + this.swayX * 2 + Math.sin(this.phase * 0.5) * 0.02 * bobA) * loose + aimRoll * e;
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
    // an item takes the weapon's place: it dips to the right, the hands come back up with the item
    const hold = s.hold ?? null;
    if (hold) this.lastHold = hold;
    this.holdK = Math.max(0, Math.min(1, this.holdK + (hold ? dt / 0.24 : -dt / 0.3)));
    const dip = smooth(0, 0.5, this.holdK);
    if (dip > 0) {
      pos.y -= dip * 0.42;
      pos.x += dip * 0.06;
      pitch += dip * 0.75;
      roll -= dip * 0.35;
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
    // anything the hands do besides aiming takes the eye off the sights
    const busy = Math.max(sp, dip, s.equipT, s.reloading ? Math.sin(Math.min(1, s.reloadT) * Math.PI) * 3 : 0, s.mantle || (s.inspectT ?? 0) > 0 || (s.meleeT ?? 0) > 0 ? 1 : 0);
    this.throughGlass(e * (1 - Math.min(1, busy)), fillColor);
    // seen along the beam it is a bright line across the target
    this.laser.visibility = loose;
    // arms: hands at grips, forearms toward fixed elbow anchors behind the gun
    const leftTarget = magDrop > 0.05 && this.t.points.mag ? Vector3.Lerp(this.gripL, this.t.points.mag.add(new Vector3(0, -0.28 * magDrop, -0.06 * magDrop)), Math.min(1, magDrop * 1.5)) : d.perShellReload && s.reloading ? this.gripL.add(new Vector3(0, -0.06, -0.1 * Math.sin(s.reloadT * Math.PI * 6))) : this.gripL;
    if (this.holdK > 0.5 && this.lastHold) this.placeHold(this.lastHold, smooth(0.5, 1, this.holdK));
    else {
      if (this.holdNode.isEnabled()) this.endHold();
      this.placeArm(this.armR, this.gripR, new Vector3(0.17, -0.3, -0.35));
      this.placeArm(this.armL, leftTarget, new Vector3(-0.22, -0.32, -0.05));
    }
    // muzzle flash
    if (this.flashT > 0 && this.flashShot) {
      // bright on the first frame, then a fast fade (and a slight swell of the jets)
      const k = Math.max(0, Math.min(1, this.flashT / this.flashShot.life));
      this.flashCore.visibility = 0.35 + 0.65 * k;
      this.flashJets.visibility = 0.25 + 0.75 * k;
      this.flashJets.scaling.z = this.flashShot.jetL * (1.15 - 0.15 * k);
      this.flashT -= dt;
      this.flash.setEnabled(!this.hiddenFlash);
    } else this.flash.setEnabled(false);
  }

  hiddenFlash = false;
  private aimed = new Vector3();
  private turn = new Quaternion();

  /** Item and hands in view space; `k` 0..1 brings them up from below. */
  private placeHold(h: HoldState, k: number): void {
    if (this.holdItem !== h.item) {
      for (const m of this.holdMeshes) m.dispose();
      this.holdMeshes = [];
      this.holdItem = h.item;
      for (const p of this.tpl.props.get(GEAR_MODEL[h.item]) ?? []) this.addClone(p, this.holdNode);
      for (const m of this.holdMeshes) m.hasVertexAlpha = false;
    }
    if (this.armR.parent !== this.root) this.armR.parent = this.armL.parent = this.root;
    this.holdNode.setEnabled(true);
    const o = holdPose(h);
    // poses are drawn for a wide phone picture; a taller picture shows more below, so they sink a little
    const cam = this.scene.activeCamera, half = cam ? Math.tan(cam.fov / 2) * (cam.fovMode === 1 ? this.scene.getEngine().getRenderHeight() / Math.max(1, this.scene.getEngine().getRenderWidth()) : 1) : 0.46;
    const low = (1 - k) * 0.34 + Math.max(-0.03, Math.min(0.09, (half - 0.46) * 0.3));
    this.holdNode.position.set(o.p[0] + this.swayX * 0.4, o.p[1] - low + this.swayY * 0.4 - this.landDip * 0.02, o.p[2]);
    Quaternion.RotationYawPitchRollToRef(o.r[1], o.r[0], o.r[2], this.holdNode.rotationQuaternion!);
    this.holdNode.scaling.setAll(o.scale === 0 ? 0.001 : (o.scale ?? 1));
    const hand = (arm: TransformNode, q: [number, number, number, number] | null, elbow: Vector3): void => {
      arm.setEnabled(!!q);
      if (!q) return;
      this.placeArm(arm, this.holdNode.position.add(new Vector3(q[0], q[1], q[2])), elbow, q[3]);
    };
    hand(this.armR, o.R, new Vector3(0.36, -0.46 - low, 0.08));
    hand(this.armL, o.L, new Vector3(-0.36, -0.46 - low, 0.1));
  }

  private endHold(): void {
    this.holdNode.setEnabled(false);
    this.lastHold = null;
    for (const a of [this.armR, this.armL]) {
      a.parent = this.gun;
      a.setEnabled(true);
    }
  }

  private placeArm(arm: TransformNode, hand: Vector3, elbowAnchor: Vector3, twist = 0): void {
    arm.position.copyFrom(hand);
    const toElbow = elbowAnchor.subtract(hand).normalize();
    // arm local -Z points to the elbow
    const z = toElbow.scale(-1);
    let y = new Vector3(0, 1, 0);
    const x = Vector3.Cross(y, z).normalize();
    y = Vector3.Cross(z, x).normalize();
    const q = Quaternion.RotationQuaternionFromAxis(x, y, z);
    arm.rotationQuaternion = twist ? q.multiply(Quaternion.RotationAxis(new Vector3(0, 0, 1), twist)) : q;
  }
}
