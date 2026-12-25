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
import { Lack, SLIP_SHELL, SLIP_TIME, type GearId, type Loadout, type ReloadWay, type WeaponClass, type WeaponDef } from '@frontline/game-core';
import { assemble, type Mounted } from './assemble';
import { partsOf, type BakedPart, type Templates, type WeaponTemplate } from './assets';
import { copyMaterial } from './copyMaterial';
import { Arm } from './hands/arm';
import { HandPose, LEAST, pointAt, type Bones, type Grip } from './hands/bones';
import type { Grips, Worn } from './hands/wear';
import { GEAR_MODEL } from './gearFx';
import { Handling } from './handling';
import { limitLights } from './lightLimit';
import { SightGlass } from './optics';
import { eyeDistance, SIGHTS, type Sight } from './sightLine';
import { paintWith, type Paint } from './paint';
import type { Stop } from './paths';
import { cycleOf, movementOf, RUNS, runs, WORKS, type Cycle, type Movement, type Place, type Works } from './reloads';
import { flashFor, type FlashShot, type MuzzleDevice } from './muzzleFx';

export interface ViewState {
  /** 0..1: how far it is wanted at the eye. What loading and blows take of that comes off here. */
  ads: number;
  sprinting: boolean;
  onGround: boolean;
  stance: number;
  /** Being loaded: which way, how far (0..1), 0..1 while the magazine will not go into its well, and whether that is going to happen. */
  load: { way: ReloadWay; r: number; slip: number; caught: boolean } | null;
  /** What it is without while nobody works on it (game-core Lack). */
  lack?: number;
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

type Three = readonly [number, number, number];

/** One hand and a thing: 1 = closed round it as its grip says, 0 = open; `d` = that far off it, as seen (m). */
interface Reach {
  on: number;
  d?: Three;
  /** The grip hangs on this place and turn instead of on the thing. */
  at?: { p: Three; r: Three };
}

/** Where a thing and the hands are, in view space (x right, y up, z ahead; metres; pitch, yaw, roll in radians). */
interface HoldPose {
  p: Three;
  r: Three;
  R: Reach | null;
  L: Reach | null;
  /** Turns the thing alone, in the hand. */
  spin?: Three;
  /** Turns the right hand with the thing in it about its forearm (rad): as one pours something out. */
  pour?: number;
  /** Carried round the left forearm: how far round (rad), and how far up from the wrist (m). */
  round?: readonly [number, number];
  scale?: number;
}

/** What has its handy side on the left is held the other way round (blender/hands/grip.py ITEMS). */
const TURNED: ReadonlySet<GearId> = new Set<GearId>(['frag', 'smoke', 'flash', 'medkit', 'plate']);

/** How high the middle of a roll of bandage lies above its foot (m). */
const ROLL = 0.0351;

const lerp = (a: number, b: number, k: number): number => a + (b - a) * k;
const smooth = (a: number, b: number, x: number): number => {
  const k = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return k * k * (3 - 2 * k);
};

function holdPose(h: HoldState): HoldPose {
  const t = h.t, held: Reach = { on: 1 };
  if (h.phase === 'ready') {
    // the left hand pulls the pin and drops away, the right arm draws back and stays there
    const pull = smooth(0.06, 0.24, t), back = smooth(0.14, 0.38, t), breathe = Math.sin(t * 2.4) * 0.003;
    return {
      p: [0.055 + back * 0.135, -0.1 + back * 0.05 + breathe, 0.41 - back * 0.03], r: [-0.22 - back * 0.22, -0.18 + back * 0.12, -0.1 - back * 0.2],
      R: held, L: pull < 1 ? { on: 1 - pull * 0.4, d: [-0.03 * pull - 0.2 * pull * pull, -0.26 * pull * pull, -0.05 * pull] } : null,
    };
  }
  if (h.phase === 'throw') {
    const k = smooth(0, 0.5, t), down = smooth(0.45, 1, t);
    return {
      p: [0.19 - k * 0.15, -0.05 + Math.sin(k * Math.PI) * 0.1 - k * 0.05 - down * 0.4, 0.38 + k * 0.17 - down * 0.18], r: [-0.44 + k * 1.15, -0.06 - k * 0.2, -0.3 + k * 0.25],
      R: { on: 1 - smooth(0.16, 0.3, t) }, L: null, scale: t < 0.22 ? 1 : 0,
    };
  }
  const work = Math.min(1, t * 1.06);
  switch (h.item) {
    case 'bandage': {
      // wound round the left forearm, up from the wrist
      const a = work * Math.PI * 9;
      return { p: [0, 0, 0], r: [0, 0, 0], round: [a + 0.6, 0.05 + work * 0.1], spin: [0, 0, -a * 1.3], R: held, L: { on: 1, at: { p: [0.045, -0.02, 0.5], r: [-0.12, -0.1, 0.5] } } };
    }
    case 'drink': {
      const up = smooth(0.2, 0.42, t) * (1 - smooth(0.86, 1, t)), open = smooth(0.03, 0.1, t) * (1 - smooth(0.12, 0.2, t)), away = smooth(0.12, 0.22, t);
      return { p: [0.075 - up * 0.055, -0.185 + up * 0.075, 0.42 - up * 0.2], r: [-0.12 - up * 1.78, 0.05, -0.08], R: held, L: away < 1 ? { on: 1 - away * 0.6, d: [-0.2 * away, 0.012 * open - 0.24 * away, 0] } : null };
    }
    case 'pills': {
      // out of the jar into the hollow of the hand, and to the mouth
      const shake = smooth(0.1, 0.2, t) * (1 - smooth(0.45, 0.55, t)), up = smooth(0.55, 0.78, t);
      return {
        p: [0.075 + up * 0.045, -0.09 + shake * 0.04 + Math.sin(t * 70) * 0.007 * shake - up * 0.09, 0.4], r: [0, -0.1, 0.05], pour: shake * 1.95, R: held,
        L: { on: 1 - up * 0.2, at: { p: [-0.035 + up * 0.03, -0.1 + up * 0.13, 0.4 - up * 0.17], r: [-up * 0.55, 0.1, 0] } },
      };
    }
    case 'plate': {
      const inn = smooth(0.35, 0.85, t), press = Math.sin(smooth(0.82, 1, t) * Math.PI);
      return { p: [0, -0.21 - inn * 0.26 - press * 0.03, 0.56 - inn * 0.26], r: [0.25 + inn * 0.75, 0.03, 0.02 - inn * 0.03], R: held, L: held };
    }
    default: {
      // kits: held in front of the chest while one hand works
      const at = smooth(0.12, 0.2, t) * (1 - smooth(0.86, 0.95, t)), rummage = Math.sin(t * 34) * 0.012 * at;
      return { p: [0, -0.26, 0.5], r: [0.42, 0.04, 0.02], R: { on: 1 - at * 0.45, d: [-0.07 * at + rummage * 2, 0.05 * at + rummage, -0.05 * at] }, L: held };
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

/**
 * A blow with the weapon: drawn back, where it hits, and where it ends (as shares of the time: BLOW). A long one is swung round before the
 * chest so that its butt goes across from the right; a pistol comes down from above the shoulder.
 */
const STRIKE: readonly [Carry, Carry, Carry] = [{ hand: [0.21, -0.15, 0.2], turn: [-0.35, -0.8, 0.12] }, { hand: [-0.03, -0.08, 0.43], turn: [-0.04, -1.92, -0.25] }, { hand: [-0.15, -0.095, 0.38], turn: [0.08, -2.25, -0.3] }];
const WHIP: readonly [Carry, Carry, Carry] = [{ hand: [0.17, -0.05, 0.27], turn: [-1.05, -0.2, 0.15] }, { hand: [-0.01, -0.08, 0.47], turn: [0.22, -0.7, -0.6] }, { hand: [-0.09, -0.15, 0.42], turn: [0.5, -0.95, -0.7] }];
const BLOW = [0.1, 0.26, 0.45] as const;

/** Where the arms hang (m, from the eye), and which way the elbows fall. Both as right ones: the left arm is reckoned in a mirror. */
const SHOULDER = { R: new Vector3(0.175, -0.215, -0.03), L: new Vector3(0.165, -0.205, 0.03) };
const HANG = { R: new Vector3(0.5, -0.86, -0.1), L: new Vector3(0.42, -0.9, 0) };
/** A pistol is held out: both arms nearly straight (share of their length). */
const OUT = 0.95;

/** First-person weapon + arms, rendered in its own rendering group so it never clips. */
export class Viewmodel {
  readonly root: TransformNode;
  private gun: TransformNode;
  private magNode: TransformNode;
  private boltNode: TransformNode;
  /** Turns about the pin of the trigger. */
  private triggerNode: TransformNode;
  private chargeNode: TransformNode;
  /** A shell in the hand. */
  private shellNode: TransformNode;
  private meshes: Mesh[] = [];
  private def: WeaponDef | null = null;
  private t: WeaponTemplate | null = null;
  /** The middle of the opening one looks through, and how it is to be held. */
  private sight = new Vector3(0, 0, 0);
  private look: Sight = SIGHTS.flip_rear!;
  readonly glass: SightGlass;
  private gripR = new Vector3();
  /** Both arms, once it is known whose; how these hands hold every weapon, and what the left one holds on to. */
  private arms: { R: Arm; L: Arm } | null = null;
  private grips: Grips = {};
  private under = 'left';
  /** 0 the first finger lies beside the trigger, 1 on it; for how long it stays there after a shot (s). */
  private finger = 0;
  private hot = 0;
  private muzzle = new Vector3();
  private eject = new Vector3();
  /** Everything that moves the weapon besides what the hands are asked to do. */
  readonly motion = new Handling();
  /** Where the sights point against the middle of the picture (rad): the shot goes there. Nothing at the hip. */
  readonly line = { yaw: 0, pitch: 0 };
  private carry: Carries = RIFLE;
  private works: Works = WORKS.kv7!;
  /** Seconds since the last shot, and what the hands do after it where no spring does. */
  private boltT = 9;
  private cycle: Cycle | null = null;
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
  /** The thing itself, inside of the frame the hands hold on to. */
  private holdThing: TransformNode;
  private holdItem = '';
  private holdMeshes: Mesh[] = [];
  private lastHold: HoldState | null = null;
  private slideBlend = 0;

  constructor(private scene: Scene, private camera: Camera, private tpl: Templates) {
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
    this.shellNode = new TransformNode('vm_shell', scene);
    this.shellNode.parent = this.gun;
    for (const n of [this.magNode, this.boltNode, this.shellNode]) n.rotationQuaternion = Quaternion.Identity();
    this.holdNode = new TransformNode('vm_hold', scene);
    this.holdNode.parent = this.root;
    this.holdNode.rotationQuaternion = Quaternion.Identity();
    this.holdNode.setEnabled(false);
    this.holdThing = new TransformNode('vm_thing', scene);
    this.holdThing.parent = this.holdNode;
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
    this.inHand(m);
    if (parent === this.holdThing) this.holdMeshes.push(m);
    else this.meshes.push(m);
    return m;
  }

  /** Drawn before everything else, in the light that belongs to the hands. */
  private readonly inHand = (m: Mesh): void => {
    m.renderingGroupId = 1;
    m.isPickable = false;
    m.receiveShadows = false;
    m.alwaysSelectAsActiveMesh = true;
    this.fill.includedOnlyMeshes.push(m);
  };

  /** Whose hands these are. */
  wear(w: Worn, bones: Bones): void {
    this.arms ??= { R: new Arm(this.scene, 'R', this.root, bones), L: new Arm(this.scene, 'L', this.root, bones) };
    this.arms.R.wear(w, this.inHand);
    this.arms.L.wear(w, this.inHand);
    this.grips = w.grips;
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
    // whatever was in the hand falls down, whatever was half done with the last one is over
    this.letFall();
    this.move = this.cycle = null;
    this.moveOn = this.tilted = this.off = 0;
    this.boltT = 9;
    const a = assemble(this.tpl, id, loadout, def), node = { gun: this.gun, mag: this.magNode, bolt: this.boltNode, trigger: this.triggerNode, charge: this.chargeNode };
    this.t = a.t;
    this.def = def;
    this.works = WORKS[a.t.id] ?? WORKS.kv7!;
    this.inWell = a.parts.filter((m) => m.on === 'mag');
    this.spent = a.spent;
    this.carry = CARRY[def.class];
    this.motion.take(def);
    this.triggerNode.position.copyFrom(a.t.points.trigger ?? Vector3.ZeroReadOnly);
    this.triggerNode.rotation.x = this.pull = 0;
    for (const m of a.parts) this.addClone(m.part, node[m.on], m.on === 'trigger' ? a.t.points.trigger?.negate() : m.at);
    for (const p of a.t.shell) this.addClone(p, this.shellNode);
    this.shellNode.setEnabled(false);
    if (a.laser) {
      this.laser.position = a.laser.add(new Vector3(0, 0, 15));
      this.laser.setEnabled(true);
    }
    this.look = a.look;
    this.sight = a.sight;
    if (a.lens) this.glass.fit(this.pristine.get(a.lens.part.mesh.name) ?? a.lens.part.mesh, a.look, node[a.lens.on], a.lens.at);
    else this.glass.remove();
    this.gripR = a.gripR;
    this.under = Object.values(loadout ?? {}).find((x) => x === 'vgrip' || x === 'agrip') ?? 'left';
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

  /** A shot; `left`: how many rounds are left behind it. */
  fire(left = this.magNow - 1): void {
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
    this.boltT = 0;
    this.cycle = cycleOf(this.t?.id ?? '', left <= 0);
    if (!this.cycle) this.onCase();
    this.pull = this.finger = 1;
    this.hot = 0.9;
  }

  get flashActive(): boolean {
    return this.flashT > 0;
  }

  /** World-space muzzle and shell-eject positions for effects. */
  muzzleWorld(): Vector3 {
    this.gun.computeWorldMatrix(true);
    return Vector3.TransformCoordinates(this.muzzle, this.gun.getWorldMatrix());
  }
  ejectWorld(): { pos: Vector3; dir: Vector3; along: Vector3 } {
    const wm = this.gun.getWorldMatrix(), way = (x: number, y: number, z: number): Vector3 => Vector3.TransformNormal(new Vector3(x, y, z), wm).normalize();
    return { pos: Vector3.TransformCoordinates(this.eject, wm), dir: way(1, 0.25, -0.1), along: way(0, 0, 1) };
  }

  update(s: ViewState, fillColor: Color3): void {
    const dt = s.dt;
    const d = this.def;
    if (!d || !this.t) return;
    this.fill.diffuse.copyFrom(fillColor);
    this.fill.intensity = 1.1 + (this.flashT > 0 && this.flashShot ? 3 * this.flashShot.light : 0);
    const m = this.motion, S = s.swayScale ?? 1;
    this.lack = s.lack ?? 0;
    // the hands load it, or work its bolt after a shot. First of all, so that what they strike answers at once, at every frame rate,
    // and so that it is at the eye in the very picture in which that is over
    this.magNow = s.mag;
    const slip = this.work(s, d, dt), ads = (this.adsNow = s.ads * (1 - this.loading)), e = ads * ads * (3 - 2 * ads), loose = 1 - e;
    m.update({
      dt, turnYaw: s.turnYaw, turnPitch: s.turnPitch, right: s.vel[0], up: s.vel[1], ahead: s.vel[2], step: s.step ?? 0, onGround: s.onGround, sprinting: s.sprinting, stance: s.stance,
      aim: e, scale: S, steady: s.steady ?? 0, effort: s.body?.effort, stress: s.body?.stress, cold: s.body?.cold,
    });
    // up from the run in just the time after which it fires, down again by its weight
    const running = s.sprinting && !s.load;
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
    const way = e * loose * 4, rising = ads > this.wasAds ? 1 : ads < this.wasAds ? -1 : 0;
    this.wasAds = ads;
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
    const M = this.move, on = smooth(0, 1, this.moveOn);
    if (M && on > 0) {
      const k = on * this.vary[0], g = M.gun, t = this.moveT;
      pos.x += g.at(t, 1) * k;
      pos.y += g.at(t, 2) * k;
      pos.z += g.at(t, 3) * k;
      pitch += g.at(t, 4) * k;
      yaw += g.at(t, 5) * k;
      roll += g.at(t, 6) * k + this.vary[1] * this.off * on;
    }
    if (slip.askew > 0) {
      roll -= slip.askew * 0.05;
      pos.y -= slip.askew * 0.006;
    }
    if (this.cycle) {
      const g = this.cycle.gun, t = this.boltT;
      pos.x += g.at(t, 1) * loose;
      pos.y += g.at(t, 2) * loose;
      pos.z += g.at(t, 3) * loose;
      pitch += g.at(t, 4) * loose;
      yaw += g.at(t, 5) * loose;
      roll += g.at(t, 6) * loose;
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
    // a blow: the weapon is swung round and its butt goes across in front
    const blow = Math.min(1, s.meleeT ?? 0);
    this.blow = blow > 0 ? smooth(0, 0.12, blow) * (1 - smooth(0.52, 0.9, blow)) : 0;
    if (this.blow > 0) {
      // how it would lie without: there a hand stays that has let go
      Quaternion.RotationYawPitchRollToRef(yaw, pitch, roll, this.restQ);
      this.gripR.rotateByQuaternionToRef(this.restQ, this.held);
      this.restP.set(hx - this.held.x + pos.x, hy - this.held.y + pos.y, hz - this.held.z + pos.z);
      const k = this.blow, [w, hit, end] = d.class === 'PISTOL' ? WHIP : STRIKE;
      const on = blow < BLOW[0] ? 0 : blow < BLOW[1] ? ((blow - BLOW[0]) / (BLOW[1] - BLOW[0])) ** 1.6 : 1, past = 1 - (1 - Math.max(0, Math.min(1, (blow - BLOW[1]) / (BLOW[2] - BLOW[1])))) ** 2;
      const way = (a: number, b: number, c: number): number => lerp(lerp(a, b, on), c, past);
      hx = lerp(hx, way(w.hand[0], hit.hand[0], end.hand[0]), k);
      hy = lerp(hy, way(w.hand[1], hit.hand[1], end.hand[1]), k);
      hz = lerp(hz, way(w.hand[2], hit.hand[2], end.hand[2]), k);
      pitch = lerp(pitch, way(w.turn[0], hit.turn[0], end.turn[0]), k);
      yaw = lerp(yaw, way(w.turn[1], hit.turn[1], end.turn[1]), k);
      roll = lerp(roll, way(w.turn[2], hit.turn[2], end.turn[2]), k);
    }
    // the hand is where it is; the weapon lies in it however it is turned
    Quaternion.RotationYawPitchRollToRef(yaw, pitch, roll, this.gun.rotationQuaternion!);
    this.gripR.rotateByQuaternionToRef(this.gun.rotationQuaternion!, this.held);
    this.gun.position.set(
      lerp(hx - this.held.x, this.aimed.x, e) + pos.x,
      lerp(hy - this.held.y, this.aimed.y, e) + pos.y,
      lerp(hz - this.held.z, this.aimed.z, e) + pos.z,
    );
    // the finger: back at once, forward again within a tenth of a second
    this.pull = Math.max(0, this.pull - dt / 0.11);
    this.triggerNode.rotation.x = 0.3 * smooth(0, 0.7, this.pull);
    // anything the hands do besides aiming takes the eye off the sights
    const busy = Math.max(sp, dip, s.equipT, this.off * 3, this.blow, s.mantle || (s.inspectT ?? 0) > 0 ? 1 : 0);
    this.throughGlass(e * (1 - Math.min(1, busy)), fillColor);
    // seen along the beam it is a bright line across the target
    this.laser.visibility = loose;
    if (this.holdK > 0.5 && this.lastHold) this.placeHold(this.lastHold, smooth(0.5, 1, this.holdK));
    else {
      if (this.holdNode.isEnabled()) this.endHold();
      this.hot = Math.max(0, this.hot - dt);
      const ready = !s.load && sp < 0.3 && (ads > 0.3 || this.hot > 0) ? 1 : 0;
      this.finger += (ready - this.finger) * (1 - Math.exp(-dt * (ready ? 22 : 9)));
      this.placeHands(d, on, slip);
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
  private blow = 0;
  private readonly restP = new Vector3();
  private readonly restQ = new Quaternion();
  /** 0..1: how far loading or a blow has taken the weapon off the eye. It is back when that is over. */
  get loading(): number {
    return Math.max(this.off, this.blow);
  }

  // ---- loading
  /** What the hands are at, where in it (s), and how much of it is seen: a movement that is cut short stops where it is and fades. */
  private move: Movement | null = null;
  private moveT = 0;
  private moveOn = 0;
  private wasLoading = false;
  private off = 0;
  /** Shells go in one after the other: up at the first, down after the last. */
  private tilted = 0;
  private lastSlip = 0;
  private caught = false;
  /** Tangent of half the picture's height as it is now. */
  private below = 0.5;
  private magNow = 1;
  private lack = 0;
  private carries = false;
  private inWell: Mounted[] = [];
  private spent: Mounted[] = [];
  /** No two are quite the same: how wide it is swung (about 1), how far it leans besides (rad), where the belt is reached (m). */
  private readonly vary: [number, number, number] = [1, 0, 0];
  /** Something leaves the hands or the weapon and falls: its parts, where it is, how fast it goes (m/s) and tumbles (rad/s), all in the world. */
  onFall: (what: readonly Mounted[], at: Matrix, speed: Vector3, spin: Vector3, shell: boolean) => void = () => {};
  /** A case leaves the port. */
  onCase: () => void = () => {};

  /** Moves everything on by one picture, whatever is being loaded. */
  private work(s: ViewState, d: WeaponDef, dt: number): { down: number; askew: number } {
    const { load } = s, { works: W, motion } = this, catching = this.catching;
    catching.down = catching.askew = 0;
    let last = this.moveT;
    if (load) {
      const m = movementOf(d, load.way), t = load.r * m.len;
      if (m !== this.move || !this.wasLoading || t < this.moveT - 1e-6) {
        // from its beginning it is seen at once, it starts from rest; one that goes on in the middle is come to
        const from = t < 0.12;
        if (from && !(this.wasLoading && m.thing !== 'mag')) this.vary.splice(0, 3, 1 + 0.09 * (Math.random() * 2 - 1), 0.05 * (Math.random() * 2 - 1), 0.018 * (Math.random() * 2 - 1));
        if (from) this.moveOn = 1;
        last = from ? -1 : t;
      }
      this.move = m;
      this.moveT = t;
      this.moveOn = Math.min(1, this.moveOn + dt / 0.2);
      this.wasLoading = true;
    } else if (this.wasLoading) {
      this.wasLoading = false;
      // cut short with something in the hand: it lets go
      if (this.carries && !s.hold) this.letFall();
      this.carries = false;
    }
    if (!load && this.moveOn > 0) {
      this.moveOn = Math.max(0, this.moveOn - dt / (d.perShellReload ? UP : 0.2));
      if (this.moveOn === 0) this.move = null;
    }
    const M = this.move, t = this.moveT, slip = load?.slip ?? 0;
    this.tilted = Math.max(0, Math.min(1, this.tilted + (load && d.perShellReload && load.r > 0 ? dt / 0.16 : -dt / UP)));
    this.off = d.perShellReload ? smooth(0, 1, this.tilted) : M ? M.off.at(t) * smooth(0, 1, this.moveOn) : 0;
    if (load && M) {
      const { seat } = M;
      // it catches on the edge of the well, drops back a little, tips, and goes in at the second try
      if (load.caught && t <= seat + 1e-6) {
        const near = M.thing === 'mag' ? W.deep * 0.92 : 0.03;
        catching.down = slip > 0 ? near * (1 - smooth(0.62, 1, slip) ** 1.5) + 0.03 * smooth(0.04, 0.34, slip) * (1 - smooth(0.5, 0.72, slip)) : near * smooth(seat - 0.12, seat, t);
        catching.askew = slip > 0 ? Math.sin(Math.min(1, slip / 0.62) * Math.PI) : 0;
      }
      for (const [when, a, p, r] of M.blows) if (last < when && t >= when && !(load.caught && Math.abs(when - seat) < 0.02)) motion.jolt(a, p, r, (dt * (when - last)) / (t - last));
      // the blows of it go through the weapon like every other one: the edge of the well, and the magazine driven home
      if (slip > 0 && !(this.lastSlip > 0)) motion.jolt(0.12, -0.42, 0.35, Math.max(0, dt - slip * (d.perShellReload ? SLIP_SHELL : SLIP_TIME)));
      if (slip === 0 && this.lastSlip > 0) motion.jolt(0, -0.75, -0.2, Math.max(0, dt - (t - seat)));
      if (M.falls && last < M.falls && t >= M.falls) this.fall(this.spent, this.magNode.getWorldMatrix(), 0.7);
    }
    this.lastSlip = slip;
    this.caught = !!load?.caught;
    this.below = 1 / (this.camera.getProjectionMatrix().m[5] || 2);
    // ---- what moves by itself or is moved: bolt, slide, pump, and the handles
    const was = this.boltT;
    this.boltT = Math.min(9, was + dt);
    const c = this.cycle, b = this.boltT, empty = W.opens && (s.mag <= 0 || s.lack === Lack.Round) ? 1 : 0;
    let bolt = empty, lift = empty, charge = 0;
    if (c) {
      bolt = c.bolt.at(b);
      lift = c.lift?.at(b) ?? 0;
      for (const [when, a, p, r] of c.blows) if (was < when && b >= when) motion.jolt(a, p, r, when - was);
      if (was < c.throws && b >= c.throws) this.onCase();
      if (b >= c.len) this.cycle = null;
    } else if (b < RUNS && W.cycle === 'self') bolt = Math.max(runs(b), empty && b > 0.02 ? 1 : 0);
    else if (M && load) {
      bolt = M.bolt?.at(t) ?? bolt;
      lift = M.lift?.at(t) ?? (M.bolt ? 0 : lift);
      charge = M.charge?.at(t) ?? 0;
    }
    this.boltNode.position.z = -W.travel * bolt;
    this.lift = lift;
    // about its own axis, which runs through the middle of the bolt
    const y = this.t!.points.bolt?.y ?? 0.02, turned = W.lift * lift;
    this.boltNode.rotationQuaternion!.set(0, 0, Math.sin(turned / 2), Math.cos(turned / 2));
    this.boltNode.position.x = y * Math.sin(turned);
    this.boltNode.position.y = y * (1 - Math.cos(turned));
    this.chargeNode.position.z = -W.pull * charge;
    return catching;
  }
  private readonly catching = { down: 0, askew: 0 };
  private lift = 0;

  /** The weapon in the hands, and all of it that can fall to the ground: the empty magazine, the full one, a shell. */
  get weapon(): string | null {
    return this.def?.id ?? null;
  }
  get loose(): Mounted['part'][] {
    return [...new Set([...[...this.spent, ...this.inWell].map((m) => m.part), ...(this.t?.shell ?? [])])];
  }

  /** What the left hand holds falls. */
  private letFall(): void {
    if (!this.carries || !this.move) return;
    const shell = this.move.thing !== 'mag';
    this.fall(shell ? (this.t?.shell ?? []).map((part) => ({ part, on: 'mag' as const })) : this.inWell, (shell ? this.shellNode : this.magNode).getWorldMatrix(), 0.2, shell);
    this.carries = false;
  }

  private fall(what: readonly Mounted[], at: Matrix, speed: number, shell = false): void {
    const [x, y, z] = this.works.way, wm = this.gun.getWorldMatrix();
    this.onFall(what, at.clone(), Vector3.TransformNormal(new Vector3(x + 0.25, y, z), wm).normalize().scaleInPlace(speed), Vector3.TransformNormal(new Vector3(1.6 + Math.random() * 2.4, 0.6 - Math.random() * 1.2, 1.2 + Math.random() * 1.6), wm), shell);
  }

  /** Where the left hand is at a stop, as a right one in a mirror. */
  private readonly leftAt = (s: Stop<Place>, out: HandPose): void => {
    const g = this.grips[this.def!.id]!, M = this.move!, q = mirrorTurn(this.gun.rotationQuaternion!, this.sq), p = this.sp.set(-this.gun.position.x, this.gun.position.y, this.gun.position.z);
    const [x, y, z] = s.p ?? ZERO, [a, b, c] = s.r ?? ZERO, v = this.sv, W = this.works;
    // a shift in the weapon's own directions
    const shift = (dx: number, dy: number, dz: number): void => void p.addInPlace(v.set(-dx, dy, dz).rotateByQuaternionToRef(q, v));
    let grip = g[this.under] ?? g.left!;
    if (s.at === 'rest') shift(x, y, z + (W.cycle === 'pump' ? this.boltNode.position.z : 0));
    else if (s.at === 'bolt') {
      grip = g.bolt ?? grip;
      shift(x, y, z - (W.rides === 'gun' ? 0 : W.rides === 'charge' ? W.pull : W.travel) * (s.down ?? 0));
    } else {
      grip = g[M.thing] ?? g.mag ?? g.shell ?? grip;
      const { way } = W, down = (s.down ?? 0) + this.catching.down, mid = M.thing === 'mag' ? (this.t?.points.mag ?? Vector3.ZeroReadOnly) : Vector3.ZeroReadOnly;
      // (an upright picture shows more of what is below: there the hand goes further down)
      if (s.at === 'pouch') p.set(-x + this.vary[2], M.thing === 'mag' ? Math.min(y, -this.below * (z + 0.07) - 0.09) : Math.min(y, -this.below * (z + 0.03) - 0.05), z);
      else shift(x + way[0] * down, y + way[1] * down, z + way[2] * down);
      if (s.r || this.catching.askew) {
        // the thing turns about its middle
        Quaternion.RotationYawPitchRollToRef(-b, a + this.catching.askew * 0.16, -c - this.catching.askew * 0.07, this.st);
        if (s.at !== 'pouch') p.addInPlace(v.set(-mid.x, mid.y, mid.z).rotateByQuaternionToRef(q, v));
        q.multiplyToRef(this.st, q);
        p.subtractInPlace(v.set(-mid.x, mid.y, mid.z).rotateByQuaternionToRef(q, v));
      } else if (s.at === 'pouch') p.subtractInPlace(v.set(-mid.x, mid.y, mid.z).rotateByQuaternionToRef(q, v));
    }
    this.apart(out.within(grip, p, q), s);
  };

  /** And the right one. */
  private readonly rightAt = (s: Stop<Place>, out: HandPose): void => {
    const g = this.grips[this.def!.id]!, q = this.sq.copyFrom(this.gun.rotationQuaternion!), p = this.sp.copyFrom(this.gun.position), v = this.sv, W = this.works;
    if (s.p) p.addInPlace(v.set(s.p[0], s.p[1], s.p[2]).rotateByQuaternionToRef(q, v));
    if (s.at === 'bolt' && g.bolt) {
      // it goes round with the knob, and turns with it only a little
      const k = this.knob.copyFrom(this.t!.points.knob ?? KNOB), b = this.boltNode, now = v.copyFrom(k).rotateByQuaternionToRef(b.rotationQuaternion!, v).addInPlace(b.position);
      const a = W.lift * this.lift * 0.4;
      this.st.set(0, 0, Math.sin(a / 2), Math.cos(a / 2));
      now.subtractInPlace(k.rotateByQuaternionToRef(this.st, k));
      p.addInPlace(now.rotateByQuaternionToRef(q, now));
      q.multiplyToRef(this.st, q);
      out.within(g.bolt, p, q);
    } else pointAt(out.within(g.right!, p, q), g.right!, this.finger + smooth(0, 0.7, this.pull));
    this.apart(out, s);
  };

  /** So far off what it is at, and so far open. */
  private apart(o: HandPose, s: Stop<Place>): void {
    if (s.off) o.p.addInPlace(this.sv.set(0, s.off, 0).rotateByQuaternionToRef(o.q, this.sv));
    if (s.open) o.open(s.open);
  }
  private readonly sq = new Quaternion();
  private readonly st = new Quaternion();
  private readonly sp = new Vector3();
  private readonly sv = new Vector3();
  private readonly knob = new Vector3();

  /** Hangs a node of the weapon on the left hand, which holds what it is by `grip`. */
  private hangOn(n: TransformNode, hand: HandPose, grip: Grip): void {
    const q = this.sq, g = this.gun, back = this.st;
    // the thing in the mirrored view: the hand without its grip
    grip.q.conjugateToRef(back);
    hand.q.multiplyToRef(back, q);
    const p = this.sp.copyFrom(grip.p).rotateByQuaternionToRef(q, this.sp);
    p.set(-(hand.p.x - p.x), hand.p.y - p.y, hand.p.z - p.z).subtractInPlace(g.position);
    // and in the weapon's own frame, not mirrored any more
    g.rotationQuaternion!.conjugateToRef(back);
    n.position.copyFrom(p.rotateByQuaternionToRef(back, p));
    back.multiplyToRef(mirrorTurn(q, q), n.rotationQuaternion!);
  }

  /** Item and hands in view space; `k` 0..1 brings them up from below. */
  private placeHold(h: HoldState, k: number): void {
    if (this.holdItem !== h.item) {
      for (const m of this.holdMeshes) m.dispose();
      this.holdMeshes = [];
      this.holdItem = h.item;
      for (const p of this.tpl.props.get(GEAR_MODEL[h.item]) ?? []) this.addClone(p, this.holdThing);
      for (const m of this.holdMeshes) m.hasVertexAlpha = false;
    }
    this.holdNode.setEnabled(true);
    const o = holdPose(h);
    // poses are drawn for a wide phone picture; a taller picture shows more below, so they sink a little
    const cam = this.scene.activeCamera, half = cam ? Math.tan(cam.fov / 2) * (cam.fovMode === 1 ? this.scene.getEngine().getRenderHeight() / Math.max(1, this.scene.getEngine().getRenderWidth()) : 1) : 0.46;
    const low = (1 - k) * 0.34 + Math.max(-0.03, Math.min(0.09, (half - 0.46) * 0.3));
    const m = this.motion, by = this.sunk.set(m.x * 0.8, m.y * 0.8 - low, m.z * 0.5), { arms, holdNode } = this, g = this.grips[h.item], q = holdNode.rotationQuaternion!;
    holdNode.scaling.setAll(o.scale === 0 ? 0.001 : (o.scale ?? 1));
    const [sx, sy, sz] = o.spin ?? [0, 0, 0];
    this.holdThing.rotation.set(sx, sy, sz);
    this.holdThing.position.set(ROLL * Math.sin(sz), ROLL * (1 - Math.cos(sz)), 0);
    const left = (): void => {
      if (!arms) return;
      arms.L.root.setEnabled(!!(o.L && g?.left));
      if (o.L && g?.left) arms.L.place(this.touch(o.L, g.left, -1, by), SHOULDER.L, HANG.L, 0.2);
    };
    if (o.round && arms && g?.left) {
      // the arm first, then what goes round it: its axis along the bone
      left();
      const w = this.hand.p, f = this.hand.f, [a, up] = o.round, off = 0.098 - 0.025 * Math.sin(a);
      this.bore.set(-f.x, f.y, f.z).normalize();
      const yaw = Math.atan2(this.bore.x, this.bore.z), pitch = -Math.asin(this.bore.y);
      Quaternion.RotationYawPitchRollToRef(yaw, pitch, 0, q);
      this.part.set(Math.cos(a) * off, Math.sin(a) * off, -up).rotateByQuaternionToRef(q, holdNode.position);
      // over the arm the hand lies on top, to its sides it leans out; below it only passes
      Quaternion.RotationYawPitchRollToRef(yaw, pitch, 0.44 - 1.48 * Math.cos(a), q);
      holdNode.position.addInPlace(this.part.set(0, -ROLL, 0).rotateByQuaternionToRef(q, this.part)).addInPlaceFromFloats(-w.x, w.y, w.z);
    } else {
      holdNode.position.set(o.p[0], o.p[1], o.p[2]).addInPlace(by);
      Quaternion.RotationYawPitchRollToRef(o.r[1] + (TURNED.has(h.item) ? Math.PI : 0), o.r[0] * (TURNED.has(h.item) ? -1 : 1), o.r[2] * (TURNED.has(h.item) ? -1 : 1), q);
      if (o.pour && g?.right) {
        const { right } = g, w = right.p.rotateByQuaternionToRef(q, this.part), at = holdNode.position;
        Quaternion.RotationAxisToRef(right.f.rotateByQuaternionToRef(q, this.bore).normalize(), o.pour, this.turn);
        at.addInPlace(w);
        at.subtractInPlace(w.rotateByQuaternionToRef(this.turn, w));
        this.turn.multiplyToRef(q, q);
      }
      left();
    }
    if (!arms) return;
    arms.R.root.setEnabled(!!(o.R && g?.right));
    if (o.R && g?.right) arms.R.place(this.touch(o.R, g.right, 1, by), SHOULDER.R, HANG.R, 0.2);
  }

  /** The pose of a hand at a thing; the left one (`side` -1) as a right one in a mirror. */
  private touch(o: Reach, g: Grip, side: 1 | -1, by: Vector3): HandPose {
    const pose = this.hand, p = this.mp, q = this.mq;
    if (o.at) {
      p.set(o.at.p[0], o.at.p[1], o.at.p[2]).addInPlace(by);
      Quaternion.RotationYawPitchRollToRef(o.at.r[1], o.at.r[0], o.at.r[2], q);
    } else {
      p.copyFrom(this.holdNode.position);
      q.copyFrom(this.holdNode.rotationQuaternion!);
    }
    if (o.d) p.addInPlaceFromFloats(o.d[0], o.d[1], o.d[2]);
    if (side < 0) {
      p.x = -p.x;
      mirrorTurn(q, q);
    }
    return pose.within(g, p, q).open(1 - o.on);
  }
  private readonly sunk = new Vector3();

  private endHold(): void {
    this.holdNode.setEnabled(false);
    this.lastHold = null;
    if (!this.arms) return;
    this.arms.R.root.setEnabled(true);
    this.arms.L.root.setEnabled(true);
  }

  /** Both hands on the weapon, or wherever loading and the bolt take them; what the left one holds goes along with it. */
  private placeHands(d: WeaponDef, on: number, slip: { askew: number }): void {
    const { arms, gun, magNode, shellNode } = this, g = this.grips[d.id], M = this.move, pose = this.hand, t = this.moveT;
    // what is where: in the well, in the hand, or gone
    // (one that will not go in stays in the hand at the very moment at which it should have clicked)
    const has = !!M && this.wasLoading && this.moveOn > 0.999 && M.has.some(([a, b]) => t >= a && (t < b || (this.caught && t < b + 1e-6))), gone = M && this.wasLoading ? M.thing === 'mag' && !has && t >= (M.falls || M.has[0]![0]) && t < M.has.at(-1)![0] : this.lack === Lack.Mag;
    this.carries = has && (M!.thing !== 'mag' || t >= (M!.falls ? M!.has[0]![0] : M!.has[0]![0] + 0.028));
    magNode.setEnabled(!gone);
    shellNode.setEnabled(has && M!.thing !== 'mag');
    if (!has || M!.thing !== 'mag') {
      magNode.position.setAll(0);
      magNode.rotationQuaternion!.set(0, 0, 0, 1);
    }
    if (!arms || !g) return;
    const q = gun.rotationQuaternion!, p = gun.position, away = this.off, least = d.class === 'PISTOL' ? OUT : undefined;
    // ---- the right one: on the grip, or at the bolt
    const right = this.cycle?.right ?? (on > 0 ? M?.right : null);
    this.rightAt(REST, pose);
    if (right && g.bolt) {
      const k = this.cycle ? 1 : on;
      right.at(this.cycle ? this.boltT : t, this.rightAt, this.other);
      pose.mix(pose, this.other, k).open(Math.sin(k * Math.PI) * 0.6);
    }
    arms.R.place(pose, SHOULDER.R, HANG.R, 0.7 - 0.35 * away, least);
    // ---- the left one as a right one in a mirror
    const mq = mirrorTurn(q, this.mq), mp = this.mp.set(-p.x, p.y, p.z), hold = g[this.under] ?? g.left!;
    this.leftAt(REST, pose);
    if (M && on > 0) {
      M.left.at(t, this.leftAt, this.other);
      if (has) this.hangOn(M.thing === 'mag' ? magNode : shellNode, this.other, g[M.thing] ?? g.mag ?? g.shell!);
      pose.mix(pose, this.other, on).open(Math.sin(on * Math.PI) * 0.8);
    }
    // one hand is enough for a blow with a pistol, the other one draws back before the chest
    if (this.blow > 0 && d.class === 'PISTOL') {
      mp.set(-this.restP.x + 0.07 * this.blow, this.restP.y - 0.07 * this.blow, this.restP.z - 0.12 * this.blow);
      pose.within(hold, mp, mirrorTurn(this.restQ, mq)).open(this.blow * 0.6);
    }
    const led = M?.elbow ? M.elbow.on.at(t) * on : 0;
    if (led) Vector3.LerpToRef(HANG.L, this.part.fromArray(M!.elbow!.to), led, this.part);
    arms.L.place(pose, SHOULDER.L, led ? this.part : HANG.L, 0.7 - 0.35 * away, (least ?? LEAST) * (1 - led) + 0.5 * led);
  }
  private readonly hand = new HandPose();
  private readonly other = new HandPose();
  private readonly mq = new Quaternion();
  private readonly mp = new Vector3();
  private readonly part = new Vector3();
}

/**
 * How long a shotgun takes back up from loading (s): so much less than the rules wait for it (`BACK_UP`) that even at 30 pictures a second it is
 * at the eye in the picture one shoots by, the one before the shot.
 */
const UP = 0.165;
const ZERO = [0, 0, 0] as const, REST: Stop<Place> = { t: 0, at: 'rest' };
/** The ball of the long rifle's bolt. */
const KNOB = new Vector3(0.061, -0.0082, -0.0818);

/** A turn as it looks in a mirror that swaps left and right. */
function mirrorTurn(q: Quaternion, to: Quaternion): Quaternion {
  return to.set(q.x, -q.y, -q.z, q.w);
}
