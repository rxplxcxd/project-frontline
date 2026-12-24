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
import { SEAT, type GearId, type Loadout, type WeaponClass, type WeaponDef } from '@frontline/game-core';
import { assemble } from './assemble';
import { partsOf, type BakedPart, type Templates, type WeaponTemplate } from './assets';
import { copyMaterial } from './copyMaterial';
import { GEAR_MODEL } from './gearFx';
import { Handling } from './handling';
import { limitLights } from './lightLimit';
import { SightGlass } from './optics';
import { eyeDistance, SIGHTS, type Sight } from './sightLine';
import { paintWith, type Paint } from './paint';
import { flashFor, type FlashShot, type MuzzleDevice } from './muzzleFx';

export interface ViewState {
  ads: number;
  sprinting: boolean;
  onGround: boolean;
  stance: number;
  reloading: boolean;
  reloadT: number;
  equipT: number; // 1 = just started equipping
  /** How far the player turned the view in this picture, right and down (rad). */
  turnYaw: number;
  turnPitch: number;
  /** Where the view points, down + (rad): the arms hang from the shoulders, not from the eye. */
  pitch: number;
  /** Speed of the eye in view directions: right, up, ahead (m/s). */
  vel: readonly [number, number, number];
  mag: number;
  dt: number;
  mantle: boolean;
  /** Tangent of half the picture's height when fully aimed: sets how far the sights are held from the eye. */
  tan: number;
  /** Weapon inspect progress 0..1 (0 = not inspecting). */
  inspectT?: number;
  /** Melee strike progress 0..1 (0 = none). */
  meleeT?: number;
  /** Footsteps travelled (from the camera), so the weapon moves on the same footfalls. */
  step?: number;
  /** Weapon sway setting, 0..1. */
  swayScale?: number;
  /** 0..1: something solid is where the weapon wants to be. */
  blocked?: number;
  /** 0..1: the breath is held. */
  steady?: number;
  /** How out of breath, under pressure and cold whoever holds it is (0..1 each). */
  body?: { effort: number; stress: number; cold: number };
  /** 0..1 while the magazine will not go into its well, else 0. */
  slip?: number;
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

const lerp = (a: number, b: number, k: number): number => a + (b - a) * k;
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

/** Where a weapon is carried: the firing hand (m, from the eye) and how the weapon lies in it (rad). */
interface Carry {
  hand: [number, number, number];
  /** pitch, yaw, roll */
  turn: [number, number, number];
}
/** Ready at the hip, and on the run. What is long and heavy hangs lower and closer, what is short is held out before the face. */
interface Carries {
  hip: Carry;
  run: Carry;
}
const RIFLE: Carries = {
  hip: { hand: [0.135, -0.198, 0.345], turn: [-0.012, -0.022, -0.02] },
  run: { hand: [0.1, -0.225, 0.33], turn: [0.3, -0.82, 0.34] },
};
const CARRY: Record<WeaponClass, Carries> = {
  AR: RIFLE,
  // short and light: up in front of the chest, the muzzle high on the run
  SMG: { hip: { hand: [0.125, -0.182, 0.33], turn: [-0.02, -0.03, 0.045] }, run: { hand: [0.12, -0.17, 0.3], turn: [-0.62, -0.42, 0.3] } },
  PISTOL: { hip: { hand: [0.105, -0.158, 0.43], turn: [-0.018, -0.035, 0.03] }, run: { hand: [0.115, -0.15, 0.36], turn: [-0.95, -0.2, 0.16] } },
  SHOTGUN: { hip: { hand: [0.145, -0.212, 0.315], turn: [-0.03, -0.03, -0.055] }, run: { hand: [0.115, -0.185, 0.34], turn: [0.16, -0.86, 0.4] } },
  DMR: { hip: { hand: [0.145, -0.205, 0.31], turn: [-0.016, -0.028, -0.03] }, run: { hand: [0.11, -0.2, 0.33], turn: [0.27, -0.84, 0.36] } },
  LMG: { hip: { hand: [0.15, -0.225, 0.31], turn: [-0.02, -0.03, -0.05] }, run: { hand: [0.12, -0.25, 0.31], turn: [0.3, -0.8, 0.38] } },
  SNIPER: { hip: { hand: [0.155, -0.222, 0.27], turn: [-0.024, -0.04, -0.045] }, run: { hand: [0.12, -0.215, 0.32], turn: [0.27, -0.78, 0.36] } },
};

/** First-person weapon + arms, rendered in its own rendering group so it never clips. */
export class Viewmodel {
  readonly root: TransformNode;
  private gun: TransformNode;
  private magNode: TransformNode;
  private boltNode: TransformNode;
  /** Turns about the pin of the trigger. */
  private triggerNode: TransformNode;
  private chargeNode: TransformNode;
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
  /** Everything that moves the weapon besides what the hands are asked to do. */
  readonly motion = new Handling();
  /** Where the sights point against the middle of the picture (rad): the shot goes there. Nothing at the hip. */
  readonly line = { yaw: 0, pitch: 0 };
  private carry: Carries = RIFLE;
  private boltT = 0;
  /** 1 the finger has just pulled, 0 the trigger is forward again. */
  private pull = 0;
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
  private laser: Mesh;
  hidden = false;
  /** 0 ready .. 1 carried on the run; it comes up exactly as fast as the weapon is allowed to fire again. */
  private sprintBlend = 0;
  private crouchBlend = 0;
  private blocked = 0;
  private wasAds = 0;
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
    this.triggerNode = new TransformNode('vm_trigger', scene);
    this.triggerNode.parent = this.gun;
    this.chargeNode = new TransformNode('vm_charge', scene);
    this.chargeNode.parent = this.gun;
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
    const guns = [...tpl.weapons.values(), ...tpl.attachments.values()].flatMap(partsOf), items = Object.values(GEAR_MODEL).flatMap((n) => tpl.props.get(n) ?? []);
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
      // dark metal lives from what is seen in it; so close to the eye it has to show its edges and its wear
      if (/wpn|kit/.test(src.name)) m.environmentIntensity = 2;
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

  /** The camo of the weapon in the hands. */
  setCamo(paint: Paint | null): void {
    for (const m of this.mats.values()) paintWith(m, paint);
  }

  /** Told which weapon is taken up. */
  onWeapon: (id: string) => void = () => {};

  setWeapon(id: string, loadout: Loadout | undefined, def: WeaponDef): void {
    this.onWeapon(id);
    for (const m of this.meshes) m.dispose();
    this.meshes = [];
    this.laser.setEnabled(false);
    const a = assemble(this.tpl, id, loadout, def), node = { gun: this.gun, mag: this.magNode, bolt: this.boltNode, trigger: this.triggerNode, charge: this.chargeNode };
    this.t = a.t;
    this.def = def;
    this.carry = CARRY[def.class];
    this.motion.take(def);
    this.magNode.position.setAll(0);
    this.triggerNode.position.copyFrom(a.t.points.trigger ?? Vector3.ZeroReadOnly);
    this.triggerNode.rotation.x = this.pull = 0;
    for (const m of a.parts) this.addClone(m.part, node[m.on], m.on === 'trigger' ? a.t.points.trigger?.negate() : m.at);
    if (a.laser) {
      this.laser.position = a.laser.add(new Vector3(0, 0, 15));
      this.laser.setEnabled(true);
    }
    this.look = a.look;
    this.sight = a.sight;
    if (a.lens) this.glass.fit(this.pristine.get(a.lens.part.mesh.name) ?? a.lens.part.mesh, a.look, node[a.lens.on], a.lens.at);
    else this.glass.remove();
    this.gripR = a.gripR;
    this.gripL = a.gripL;
    this.muzzle = a.muzzle;
    this.eject = a.eject;
    this.flash.position.copyFrom(this.muzzle);
    this.muzzleDevice = a.device;
    this.setHidden(this.hidden);
  }

  /** The untouched copy of a part, for whoever shows weapons besides the player's hands. */
  pristineOf(p: BakedPart): Mesh {
    return this.pristine.get(p.mesh.name) ?? p.mesh;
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

  setHidden(h: boolean): void {
    this.hidden = h;
    this.root.setEnabled(!h);
  }

  fire(): void {
    const d = this.def;
    if (!d) return;
    this.motion.fire(Math.max(-1, Math.min(1, Math.random() * 1.7 - 0.85 + d.recoil.bias * 0.5)));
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
    this.pull = 1;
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
    this.fill.diffuse.copyFrom(fillColor);
    this.adsNow = s.ads;
    this.fill.intensity = 1.1 + (this.flashT > 0 && this.flashShot ? 3 * this.flashShot.light : 0);
    const m = this.motion, S = s.swayScale ?? 1;
    const e = s.ads * s.ads * (3 - 2 * s.ads), loose = 1 - e;
    m.update({
      dt, turnYaw: s.turnYaw, turnPitch: s.turnPitch, right: s.vel[0], up: s.vel[1], ahead: s.vel[2], step: s.step ?? 0, onGround: s.onGround, sprinting: s.sprinting, stance: s.stance,
      aim: e, scale: S, steady: s.steady ?? 0, effort: s.body?.effort, stress: s.body?.stress, cold: s.body?.cold,
    });
    // up from the run in just the time after which it fires, down again by its weight
    const running = s.sprinting && !s.reloading;
    this.sprintBlend = Math.max(0, Math.min(1, this.sprintBlend + (running ? dt / (0.2 + 0.1 * m.feel.heavy) : -dt / Math.max(0.08, d.sprintToFire))));
    this.slideBlend += ((s.stance === 2 ? 1 : 0) - this.slideBlend) * (1 - Math.exp(-dt * 8));
    this.crouchBlend += ((s.stance === 1 ? 1 : 0) - this.crouchBlend) * (1 - Math.exp(-dt * 9));
    this.blocked += ((s.blocked ?? 0) - this.blocked) * (1 - Math.exp(-dt * 11));
    const sp = smooth(0, 1, this.sprintBlend) * loose, { hip, run } = this.carry, mid = sp * (1 - sp) * 4;
    // ---- at the hip: the hand carries the weapon, the weapon turns about it
    const near = smooth(0, 1, this.blocked) * (1 - 0.7 * sp), down = Math.max(-1, Math.min(1, s.pitch / 1.2));
    let hx = lerp(hip.hand[0], run.hand[0], sp) + m.x - this.crouchBlend * 0.012 - near * 0.02;
    let hy = lerp(hip.hand[1], run.hand[1], sp) + m.y - mid * 0.018 * m.feel.heavy + down * 0.012 - near * 0.015;
    let hz = lerp(hip.hand[2], run.hand[2], sp) + m.z - Math.abs(down) * 0.014 - near * 0.1;
    let pitch = (lerp(hip.turn[0], run.turn[0], sp) + m.pitch - near * 0.42) * loose;
    let yaw = (lerp(hip.turn[1], run.turn[1], sp) + m.yaw - near * 0.12) * loose;
    let roll = (lerp(hip.turn[2], run.turn[2], sp) + m.roll - this.crouchBlend * 0.055 + near * 0.16) * loose;
    // ---- aimed: the sights stay in line with the eye. The weapon turns around the eye, by a little, and the shot goes where it points
    // (a shot brings it back along its own line, and never so far that the sight goes past the eye)
    const eyeTo = eyeDistance(this.look, s.tan), room = Math.max(0.004, eyeTo - 0.047) * 0.8;
    this.aimed.set(-this.sight.x, -this.sight.y, eyeTo - room * Math.tanh(m.back / room) - this.sight.z);
    this.aimed.rotateByQuaternionToRef(Quaternion.RotationYawPitchRollToRef(m.line.yaw, m.line.pitch, m.cant, this.turn), this.aimed);
    this.line.yaw = m.line.yaw * e;
    this.line.pitch = m.line.pitch * e;
    pitch += m.line.pitch * e;
    yaw += m.line.yaw * e;
    roll += m.cant * e;
    // on its way between hip and eye it does not slide along a ruler: it dips, leans, and the muzzle comes last
    const way = e * loose * 4, rising = s.ads > this.wasAds ? 1 : s.ads < this.wasAds ? -1 : 0;
    this.wasAds = s.ads;
    this.arc += (rising - this.arc) * (1 - Math.exp(-dt * 16));
    const bow = way * m.feel.heavy * (0.35 + 0.65 * S);
    pitch += bow * (0.03 + 0.02 * this.arc);
    roll += bow * 0.045 * this.arc;
    yaw -= bow * 0.018;
    // slide tilt
    roll -= this.slideBlend * 0.3 * loose;
    hy -= bow * 0.012;
    const pos = this.at;
    pos.set(0, 0, 0);
    // reload choreography. A magazine goes out, a new one comes up and is seated at SEAT; shells go in one after the other, so there the weapon
    // stays tilted for as long as it takes
    const r = s.reloading ? Math.min(1, s.reloadT) : 0, slip = s.reloading ? (s.slip ?? 0) : 0;
    this.tilted = Math.max(0, Math.min(1, this.tilted + (s.reloading && d.perShellReload ? dt / 0.2 : -dt / 0.12)));
    // it comes up in front of the chest and turns its well to the left hand and to the eye
    const tilt = this.loading = d.perShellReload ? smooth(0, 1, this.tilted) : s.reloading ? smooth(0, 0.16, r) * (1 - smooth(0.8, 1, r)) : Math.max(0, this.loading - dt / 0.16);
    if (tilt > 0) {
      const small = d.class === 'PISTOL';
      roll -= tilt * (small ? 0.5 : 0.72);
      pitch -= tilt * (small ? 0.5 : 0.36);
      yaw -= tilt * (small ? 0.1 : 0.16);
      pos.x -= tilt * (small ? 0.03 : 0.05);
      pos.y += tilt * (small ? 0.09 : 0.07);
      pos.z += tilt * (small ? 0.02 : 0.05);
    }
    // cut short (a blow, a grenade) everything finds its way back within a moment
    let magDrop = Math.max(0, this.drop - dt / 0.16), askew = 0, reach = Math.max(0, this.reach - dt / 0.2);
    if (s.reloading && !d.perShellReload) {
      magDrop = smooth(0.08, 0.28, r) * (1 - smooth(0.44, SEAT, r));
      reach = smooth(0.01, 0.08, r) * (1 - smooth(SEAT + 0.02, 0.92, r));
    }
    if (slip > 0) {
      // it catches on the edge of the well, drops back a little, tips, and goes in at the second try
      const back = smooth(0, 0.28, slip) * (1 - smooth(0.6, 1, slip) ** 2);
      askew = Math.sin(Math.min(1, slip / 0.62) * Math.PI);
      magDrop = 0.17 * back;
      roll -= askew * 0.05;
      pos.y -= askew * 0.006;
    }
    // the blows of it go through the weapon like every other one: the edge of the well, and the magazine driven home
    if (slip > 0 && !(this.lastSlip > 0)) m.jolt(0.12, -0.42, 0.35);
    if (r >= SEAT && slip === 0 && (this.lastR < SEAT || this.lastSlip > 0)) m.jolt(0, this.lastSlip > 0 ? -0.75 : -0.42, -0.2);
    this.lastR = r;
    this.lastSlip = slip;
    this.drop = magDrop;
    this.reach = reach;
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
      pos.y -= 0.015 * loose;
      roll += 0.04 * loose;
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
    // the hand is where it is; the weapon lies in it however it is turned
    Quaternion.RotationYawPitchRollToRef(yaw, pitch, roll, this.gun.rotationQuaternion!);
    this.gripR.rotateByQuaternionToRef(this.gun.rotationQuaternion!, this.held);
    this.gun.position.set(
      lerp(hx - this.held.x, this.aimed.x, e) + pos.x,
      lerp(hy - this.held.y, this.aimed.y, e) + pos.y,
      lerp(hz - this.held.z, this.aimed.z, e) + pos.z,
    );
    this.magNode.position.set(0, -0.28 * magDrop, -0.06 * magDrop);
    this.magNode.rotation.x = 0.4 * magDrop + askew * 0.16;
    this.magNode.rotation.z = askew * 0.07;
    // bolt cycle
    if (this.boltT > 0) this.boltT = Math.max(0, this.boltT - dt * (d.class === 'SNIPER' ? 1.4 : 2.4));
    // of an empty weapon it stays back until the new magazine is in, then it runs forward
    const boltBack = Math.max(s.mag === 0 ? 1 - smooth(0.88, 0.905, r) : 0, this.boltT > 0 ? Math.sin((1 - this.boltT) * Math.PI) : 0);
    this.boltNode.position.z = -0.07 * boltBack;
    // the finger: back at once, forward again within a tenth of a second
    this.pull = Math.max(0, this.pull - dt / 0.11);
    this.triggerNode.rotation.x = 0.3 * smooth(0, 0.7, this.pull);
    // anything the hands do besides aiming takes the eye off the sights
    const busy = Math.max(sp, dip, s.equipT, tilt * 3, s.mantle || (s.inspectT ?? 0) > 0 || (s.meleeT ?? 0) > 0 ? 1 : 0);
    this.throughGlass(e * (1 - Math.min(1, busy)), fillColor);
    // seen along the beam it is a bright line across the target
    this.laser.visibility = loose;
    // arms: hands at grips, forearms toward fixed elbow anchors behind the gun
    // the left hand goes to the magazine, takes it along, brings the next one and goes back; a shell it fetches from below and pushes in from behind
    const { mag } = this.t.points, load = 1 - smooth(0.1, 0.62, r) + smooth(0.74, 1, r);
    const leftTarget = reach > 0 && mag ? Vector3.Lerp(this.gripL, mag.add(new Vector3(0, -0.28 * magDrop, -0.06 * magDrop - askew * 0.012)), reach)
      : this.tilted > 0 ? Vector3.Lerp(this.gripL, new Vector3(-0.012, -0.075 - load * 0.1 - askew * 0.02, -0.03 - load * 0.09 - askew * 0.02), smooth(0, 1, this.tilted)) : this.gripL;
    if (this.holdK > 0.5 && this.lastHold) this.placeHold(this.lastHold, smooth(0.5, 1, this.holdK));
    else {
      if (this.holdNode.isEnabled()) this.endHold();
      this.placeArm(this.armR, this.gripR, this.elbow([0.17, -0.3, -0.35], [0.27, -0.46, 0.08], tilt));
      this.placeArm(this.armL, leftTarget, this.elbow([-0.22, -0.32, -0.05], [-0.25, -0.52, 0.14], tilt));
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
  private held = new Vector3();
  private at = new Vector3();
  /** 1 while the weapon comes up to the eye, -1 while it goes down. */
  private arc = 0;
  /** How far the last picture's reload was, and its slip; how far the weapon is tilted for loading shells. */
  private lastR = 0;
  private lastSlip = 0;
  private tilted = 0;
  /** How far the magazine is out, and the left hand on its way with it. */
  private drop = 0;
  private reach = 0;
  /** 0..1: how far loading has taken the weapon off the eye. It is back when the reload is over. */
  loading = 0;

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
    const m = this.motion;
    this.holdNode.position.set(o.p[0] + m.x * 0.8, o.p[1] - low + m.y * 0.8, o.p[2] + m.z * 0.5);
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

  /** An elbow in the weapon's own measures; `k` 0..1: while the weapon turns in the hands for loading, it stays where it hangs from the shoulder (`still`, view space). */
  private elbow(own: readonly [number, number, number], still: readonly [number, number, number], k: number): Vector3 {
    const at = new Vector3(...own);
    if (k <= 0) return at;
    const hang = new Vector3(...still).subtractInPlace(this.gun.position);
    hang.rotateByQuaternionToRef(Quaternion.Inverse(this.gun.rotationQuaternion!), hang);
    return Vector3.LerpToRef(at, hang, k, at);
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
