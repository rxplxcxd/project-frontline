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
import { Lack, SLIP_SHELL, SLIP_TIME, stowTime, type Loadout, type ReloadWay, type WeaponClass, type WeaponDef } from '@frontline/game-core';
import { assemble, type Assembly, type Mounted } from './assemble';
import { partsOf, type BakedPart, type Templates, type WeaponTemplate } from './assets';
import { Bands, clothOf } from './band';
import { copyMaterial } from './copyMaterial';
import { blowAt, strokeAt, type Carry, type Stroke } from './blow';
import { GearView, type HoldState, type Side } from './gearView';
import { Arm } from './hands/arm';
import { HandPose, LEAST, pointAt, type Bones, type Grip, type Joints } from './hands/bones';
import type { Grips, Worn } from './hands/wear';
import { Handling } from './handling';
import { limitLights } from './lightLimit';
import { FreeHands } from './freeHands';
import { GLASS, HandLamp } from './handLamp';
import { LimbView, type Grasp, SHOULDERS } from './limbs';
import { SightGlass } from './optics';
import { Inspection } from './inspect';
import { Postures } from './postures';
import { ScopeView } from './scopeView';
import { eyeDistance, SIGHTS, type Sight } from './sightLine';
import { paintWith, type Paint } from './paint';
import type { Stop } from './paths';
import { cycleOf, movementOf, RUNS, runs, WORKS, type Cycle, type Movement, type Place, type Works } from './reloads';
import { flashFor, type FlashShot, type MuzzleDevice } from './muzzleFx';
import { SwapView } from './swap';

export interface ViewState {
  /** The lamp is wanted in the left hand. */
  torch?: boolean;
  /** The blow (meleeT) is one with a blade or a fist, and not with the butt of a gun. */
  stroke?: Stroke | null;
  /** 0..1: how far it is wanted at the eye. What loading and blows take of that comes off here. */
  ads: number;
  sprinting: boolean;
  onGround: boolean;
  stance: number;
  /** Being loaded: which way, how far (0..1), 0..1 while the magazine will not go into its well, and whether that is going to happen. */
  load: { way: ReloadWay; r: number; slip: number; caught: boolean } | null;
  /** What it is without while nobody works on it (game-core Lack). */
  lack?: number;
  /** How long until a weapon that is just being taken up may be fired (s). */
  equip: number;
  /** How far the player turned the view in this picture, right and down (rad). */
  turnYaw: number;
  turnPitch: number;
  /** Where the view points, down + (rad): the arms hang from the shoulders, not from the eye. */
  pitch: number;
  /** Speed of the eye in view directions: right, up, ahead (m/s). */
  vel: readonly [number, number, number];
  mag: number;
  dt: number;
  /** Tangent of half the picture's height when fully aimed: sets how far the sights are held from the eye. */
  tan: number;
  /** For how long one has been looking at the weapon (s; 0: one does not). */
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
  /** What the hands hold on to in the world: an edge, a rung, a handle. */
  grasp?: Grasp | null;
}

export type { HoldState } from './gearView';
export { BLOW_LANDS, BLOW_TIME, type Stroke } from './blow';
/** What falls: a magazine, a shell, a thing of metal, one of plastic or cloth. */
export type Fallen = 'mag' | 'shell' | 'metal' | 'plastic';

/** A glass on a hinge: how far it swings aside (rad), and how long it takes from one sight to the other (s). */
const FLAP = 1.72, CHANGE = 0.3;
/** The colour of what comes back from the hand lamp's glass and from around it. */
const SPILL = new Color3(0.3, 0.27, 0.22);
const lerp = (a: number, b: number, k: number): number => a + (b - a) * k;
const smooth = (a: number, b: number, x: number): number => {
  const k = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return k * k * (3 - 2 * k);
};

/** Where a weapon is carried: the firing hand (m, from the eye) and how the weapon lies in it (rad). */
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
  // in the right hand alone, its point up and across
  BLADE: { hip: { hand: [0.185, -0.185, 0.37], turn: [-0.62, -0.5, 0.12] }, run: { hand: [0.2, -0.2, 0.33], turn: [-0.75, -0.75, 0.3] } },
  AR: RIFLE,
  // short and light: close to the chest on the run, across it and pointing down to the left. Held up, it filled the middle of a phone's picture
  SMG: { hip: { hand: [0.125, -0.182, 0.33], turn: [-0.02, -0.03, 0.045] }, run: { hand: [0.115, -0.2, 0.32], turn: [0.36, -0.72, 0.42] } },
  PISTOL: { hip: { hand: [0.105, -0.158, 0.43], turn: [-0.018, -0.035, 0.03] }, run: { hand: [0.125, -0.185, 0.35], turn: [0.2, -0.62, 0.3] } },
  SHOTGUN: { hip: { hand: [0.145, -0.212, 0.315], turn: [-0.03, -0.03, -0.055] }, run: { hand: [0.115, -0.185, 0.34], turn: [0.16, -0.86, 0.4] } },
  DMR: { hip: { hand: [0.145, -0.205, 0.31], turn: [-0.016, -0.028, -0.03] }, run: { hand: [0.11, -0.2, 0.33], turn: [0.27, -0.84, 0.36] } },
  LMG: { hip: { hand: [0.15, -0.225, 0.31], turn: [-0.02, -0.03, -0.05] }, run: { hand: [0.12, -0.25, 0.31], turn: [0.3, -0.8, 0.38] } },
  SNIPER: { hip: { hand: [0.155, -0.222, 0.27], turn: [-0.024, -0.04, -0.045] }, run: { hand: [0.12, -0.24, 0.32], turn: [0.3, -0.78, 0.4] } },
};

/** Where the arms hang (m, from the eye), and which way the elbows fall. Both as right ones: the left arm is reckoned in a mirror. */
const SHOULDER = { R: new Vector3(0.175, -0.215, -0.03), L: new Vector3(0.165, -0.205, 0.03) };
/** Holding on to something an arm bends more than with a weapon. */
const NEAR = 0.62;
const HANG = { R: new Vector3(0.5, -0.86, -0.1), L: new Vector3(0.42, -0.9, 0) };
/** A pistol is held out: both arms nearly straight (share of their length). */
const OUT = 0.95;

/** Carried at the belt and not over the shoulder. */
const small = (d: WeaponDef): boolean => d.class === 'PISTOL' || d.class === 'BLADE';

/** First-person weapon + arms, rendered in its own rendering group so it never clips. */
export class Viewmodel {
  readonly root: TransformNode;
  private gun: TransformNode;
  private magNode: TransformNode;
  private boltNode: TransformNode;
  /** Turns about the pin of the trigger. */
  private triggerNode: TransformNode;
  private chargeNode: TransformNode;
  private flapNode: TransformNode;
  /** A shell in the hand. */
  private shellNode: TransformNode;
  private meshes: Mesh[] = [];
  private def: WeaponDef | null = null;
  private t: WeaponTemplate | null = null;
  /** The middle of the opening one looks through, and how it is to be held. */
  private sight = new Vector3(0, 0, 0);
  private look: Sight = SIGHTS.flip_rear!;
  readonly glass: SightGlass;
  /** The picture in a magnifying glass. */
  readonly scope: ScopeView;
  /** How many times closer it brings what is behind it, now. */
  by = 1;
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
  private readonly postures = new Postures();
  private readonly inspection = new Inspection();
  private blocked = 0;
  private wasAds = 0;
  /** Grenades, medicine, plates: what is in the hands instead of the weapon, and what they do with it. */
  readonly gear: GearView;
  private readonly limbs = new LimbView();
  /** The lamp in the left hand, and its model. */
  readonly torch = new HandLamp();
  private readonly torchNode: TransformNode;
  private readonly torchGlass: Mesh[] = [];
  private readonly swap = new SwapView();
  /** The weapon comes back from the player's side, not from the back: it is not drawn anew. */

  constructor(private scene: Scene, private camera: Camera, private tpl: Templates, samples = 1) {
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
    this.flapNode = new TransformNode('vm_flap', scene);
    this.flapNode.parent = this.gun;
    this.shellNode = new TransformNode('vm_shell', scene);
    this.shellNode.parent = this.gun;
    for (const n of [this.magNode, this.boltNode, this.shellNode]) n.rotationQuaternion = Quaternion.Identity();
    this.fill = new PointLight('vmFill', new Vector3(0.2, 0.3, -0.2), scene);
    this.fill.parent = camera;
    this.fill.range = 3;
    this.fill.intensity = 0.8;
    this.fill.diffuse = new Color3(1, 0.9, 0.8);
    this.fill.specular = new Color3(0.4, 0.4, 0.4);
    // pristine copies of everything that comes into the hands, made before third-person rigs register
    // instanced buffers on the templates. They wear what the real ones will wear and stand in the same
    // light, so that nothing has to be built when a weapon is drawn for the first time.
    this.scope = new ScopeView(scene, camera, ScopeView.side(scene.getEngine().getRenderHeight()), samples);
    this.glass = new SightGlass(scene, this.scope);
    const guns = [...tpl.weapons.values(), ...tpl.attachments.values()].flatMap(partsOf), items = [...tpl.items.values()].flatMap((t) => [...t.parts.values()].flat());
    for (const p of [...guns, ...items]) {
      if (this.pristine.has(p.mesh.name)) continue;
      const c = p.mesh.clone(p.mesh.name + '_pv', null, true, false) as Mesh;
      c.setEnabled(false);
      c.material = p.mat === 'lens' ? this.glass.blank : this.matFor(p.mesh.material);
      c.receiveShadows = false;
      this.pristine.set(p.mesh.name, c);
    }
    this.fill.includedOnlyMeshes = [...this.pristine.values()];
    this.gear = new GearView(scene, this.root, tpl.items, (p, parent) => {
      const m = this.pristineOf(p).clone(`${p.mesh.name}_vm`, parent, true, false) as Mesh;
      m.setEnabled(true);
      m.position.setAll(0);
      this.inHand(m);
      return m;
    });
    this.torchNode = new TransformNode('vm_hand_lamp', scene);
    this.torchNode.parent = this.root;
    this.torchNode.rotationQuaternion = Quaternion.Identity();
    this.torchNode.setEnabled(false);
    const lamp = tpl.items.get('torch');
    for (const [part, meshes] of lamp?.parts ?? []) for (const p of meshes) {
      const m = this.pristineOf(p).clone(`${p.mesh.name}_vm`, this.torchNode, true, false) as Mesh;
      m.setEnabled(true);
      m.position.copyFrom(lamp!.points[part] ?? Vector3.ZeroReadOnly);
      this.inHand(m);
      if (part === 'glass') this.torchGlass.push(m);
    }
    this.gear.onCue = (key, vol, rate, jolt, since) => {
      if (jolt) this.motion.jolt(jolt[0], jolt[1], jolt[2], Math.max(0, this.dt - since));
      this.onCue(key, vol, rate);
    };
    this.gear.onLoss = (what, at, v, w, of) => {
      const wm = this.root.getWorldMatrix(), out = (d: readonly [number, number, number]): Vector3 => Vector3.TransformNormal(new Vector3(d[0], d[1], d[2]), wm);
      this.onFall(what.map((x) => ({ ...x, on: 'mag' as const })), at.clone(), out(v), out(w), of);
    };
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
      // dark metal lives from what is seen in it; so close to the eye it has to show its edges and its wear;
      // white cloth and paper would only glare
      if (/wpn|kit/.test(src.name)) m.environmentIntensity = /items|bags/.test(src.name) ? 1.15 : 2;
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
    this.meshes.push(m);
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
    if (w === this.worn) return;
    this.worn = w;
    this.arms ??= { R: new Arm(this.scene, 'R', this.root, bones), L: new Arm(this.scene, 'L', this.root, bones) };
    this.arms.R.wear(w, this.inHand);
    this.arms.L.wear(w, this.inHand);
    this.grips = w.grips;
    // a bandage is cut to the arm it goes round
    this.bands?.dispose();
    this.bands = new Bands(this.scene, this.arms.L, (this.cloth ??= clothOf(this.scene, w.weave)), this.inHand);
    this.gear.wear(this.bands);
  }
  private worn: Worn | null = null;
  /** Somebody has just come to life, and has nothing in their hands yet. */
  private newborn = false;
  private bands: Bands | null = null;
  private cloth: ReturnType<typeof clothOf> | null = null;

  /** A new life: nothing in the hands but the weapon, and no bandage on the arm. */
  fresh(): void {
    this.newborn = true;
    this.motion.rest();
    this.gear.clear();
    this.torch.clear();
    this.swap.clear();
    this.free.clear();
    this.postures.clear();
    this.inspection.clear();
    this.bands?.clear();
  }

  /** What is heard of what the hands do. */
  onCue: (key: string, vol: number, rate: number) => void = () => {};

  /**
   * Another weapon: the one in the hands is put away first, and only when it is out of sight `take` puts the new one there. `def`: what it will be.
   * Wanted back while it is still on its way down, the old one just comes up again. `secs`: how long the rules give it; 0: it is there at once.
   * In a new life there is nothing to put away: what somebody carried before they fell is not seen again.
   */
  change(def: WeaponDef, secs: number, take: () => void): void {
    if (secs <= 0) {
      this.swap.clear();
      return take();
    }
    const old = this.hidden || this.newborn || this.gear.holding ? null : this.def, same = this.swap.waiting && old?.id === def.id;
    this.swap.onCue = this.onCue;
    this.swap.begin(old && small(old), small(def), secs, old ? stowTime(old) : 0, take, same);
  }

  /** The weapon away, and nothing in the hands. */
  stow(): void {
    const d = this.def;
    if (!d) return;
    this.swap.onCue = this.onCue;
    this.swap.away(small(d), stowTime(d));
  }
  private readonly free = new FreeHands();

  /** The camo of the weapon in the hands. */
  setCamo(paint: Paint | null): void {
    for (const m of this.mats.values()) paintWith(m, paint);
  }

  /** Told which weapon is taken up. */
  onWeapon: (id: string) => void = () => {};

  setWeapon(id: string, loadout: Loadout | undefined, def: WeaponDef): void {
    this.newborn = false;
    this.onWeapon(id);
    for (const m of this.meshes) m.dispose();
    this.meshes = [];
    this.laser.setEnabled(false);
    // whatever was in the hand falls down, whatever was half done with the last one is over
    this.letFall();
    this.move = this.cycle = null;
    this.moveOn = this.tilted = this.off = 0;
    this.boltT = 9;
    const a = assemble(this.tpl, id, loadout, def, this.dark), node = { gun: this.gun, mag: this.magNode, bolt: this.boltNode, trigger: this.triggerNode, charge: this.chargeNode, flap: this.flapNode };
    this.t = a.t;
    this.def = def;
    this.works = WORKS[a.t.id] ?? WORKS.kv7!;
    this.inWell = a.parts.filter((m) => m.on === 'mag');
    this.spent = a.spent;
    this.carry = CARRY[def.class];
    this.motion.take(def);
    this.triggerNode.position.copyFrom(a.t.points.trigger ?? Vector3.ZeroReadOnly);
    this.triggerNode.rotation.x = this.pull = 0;
    const hinge = a.other?.hinge ?? Vector3.ZeroReadOnly, onFlap = (at: Vector3): Vector3 => at.subtract(hinge);
    this.flapNode.position.copyFrom(hinge);
    for (const m of a.parts) this.addClone(m.part, node[m.on], m.on === 'trigger' ? a.t.points.trigger?.negate() : m.on === 'flap' ? onFlap(m.at!) : m.at);
    for (const p of a.t.shell) this.addClone(p, this.shellNode);
    this.shellNode.setEnabled(false);
    if (a.laser) {
      this.laser.position = a.laser.add(new Vector3(0, 0, 15));
      this.laser.setEnabled(true);
    }
    this.lampAt = a.lamp;
    this.shine(this.shines);
    this.look = a.look;
    this.sight = a.sight;
    if (a.lens) this.glass.fit(this.pristine.get(a.lens.part.mesh.name) ?? a.lens.part.mesh, a.look, node[a.lens.on], a.lens.at);
    else this.glass.remove();
    this.twin = a.other;
    if (a.other) {
      const { part, on, at } = a.other.lens;
      this.glass.fit(this.pristine.get(part.mesh.name) ?? part.mesh, a.other.look, node[on], on === 'flap' ? onFlap(at) : at, 1);
    }
    this.across = this.wanted();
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
    const eye = (at: Vector3, n: 0 | 1): void => {
      const v = this.toEye[n].copyFrom(at);
      if (this.glass.on(n) === this.boltNode) v.addInPlace(this.boltNode.position);
      v.rotateByQuaternionToRef(q, v).addInPlace(this.gun.position);
    };
    eye(this.sight, 0);
    if (this.twin) eye(this.twin.sight, 1);
    // between two sights the eye is behind neither
    const over = this.twin ? this.across : 0;
    this.aims[0] = aim * Math.max(0, 1 - 2 * over);
    this.aims[1] = aim * Math.max(0, 2 * over - 1);
    Vector3.Forward().rotateByQuaternionToRef(q, this.bore);
    this.glass.update(this.aims, this.bore, this.toEye, sky, this.scene.imageProcessingConfiguration.exposure, this.by);
  }
  private toEye: [Vector3, Vector3] = [new Vector3(), new Vector3()];
  private aims: [number, number] = [0, 0];
  /** Two sights in one: the other of them, whether the one for near things is wanted, and how far the eye (and the glass on its hinge) is on the way to it. */
  private twin: Assembly['other'] = null;
  near = false;
  private across = 0;
  private bore = new Vector3();

  /** 1: the eye belongs behind the other one of two sights. */
  private wanted(): number {
    return this.twin && this.near !== !!this.twin.look.deep ? 1 : 0;
  }

  setHidden(h: boolean): void {
    this.hidden = h;
    this.root.setEnabled(!h);
    if (h) this.scope.hide();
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
  /** On a dark map a light is fitted to every weapon (set before the weapon is put together). */
  dark = false;
  private lampAt: Vector3 | null = null;
  private shines = false;
  /** What the lamp in the hand throws back onto the hands that hold it (0 to 1). */
  private spill = 0;
  /** Lights its glass, or puts it out. */
  shine(on: boolean, hand = 0): void {
    this.shines = on;
    this.spill = hand;
    for (const g of this.torchGlass) if (g.material instanceof PBRMaterial) (g.material.emissiveColor ??= new Color3()).set(3.2 * hand, 2.9 * hand, 2.3 * hand);
    for (const [k, m] of this.mats) if (k.includes('wpn_lamp') && m instanceof PBRMaterial) m.emissiveIntensity = on ? 6 : 0;
  }
  /** Where the light of the lamp in the hand begins and which way it goes (world); from the belt while both hands are at something else. */
  torchLight(pitch: number): { at: Vector3; dir: Vector3 } {
    const at = new Vector3(), dir = new Vector3(), held = this.gear.shown('torch'), wm = this.root.getWorldMatrix();
    if (held) {
      dir.set(0, 1, 0).rotateByQuaternionToRef(held.rotationQuaternion!, dir);
      at.copyFrom(dir).scaleInPlace(GLASS).addInPlace(held.position);
    } else this.torch.light(GLASS, pitch, at, dir);
    return { at: Vector3.TransformCoordinates(at, wm), dir: Vector3.TransformNormal(dir, wm).normalize() };
  }
  /** Where its light begins. */
  lampWorld(): Vector3 {
    this.gun.computeWorldMatrix(true);
    return Vector3.TransformCoordinates(this.lampAt ?? this.muzzle, this.gun.getWorldMatrix());
  }
  /** Which way the bore points. */
  boreDir(): Vector3 {
    return Vector3.TransformNormal(Vector3.Forward(), this.gun.getWorldMatrix()).normalize();
  }
  ejectWorld(): { pos: Vector3; dir: Vector3; along: Vector3 } {
    const wm = this.gun.getWorldMatrix(), way = (x: number, y: number, z: number): Vector3 => Vector3.TransformNormal(new Vector3(x, y, z), wm).normalize();
    return { pos: Vector3.TransformCoordinates(this.eject, wm), dir: way(1, 0.25, -0.1), along: way(0, 0, 1) };
  }

  update(s: ViewState, fillColor: Color3): void {
    const dt = s.dt;
    // (this may put another weapon into the hands)
    this.swap.step(s.equip, this.below, dt);
    // as long as the old one is seen it is as it was
    if (this.swap.waiting) s = { ...s, mag: this.magNow, lack: this.lack, load: null };
    const d = this.def;
    if (!d || !this.t) return;
    this.fill.diffuse.copyFrom(fillColor);
    if (this.spill && this.gear.shown('torch') === null) SPILL.scaleAndAddToRef(this.spill * this.torch.on, this.fill.diffuse);
    this.fill.intensity = 1.1 + (this.flashT > 0 && this.flashShot ? 3 * this.flashShot.light : 0);
    const m = this.motion, S = s.swayScale ?? 1;
    this.lack = s.lack ?? 0;
    // the hands load it, or work its bolt after a shot. First of all, so that what they strike answers at once, at every frame rate,
    // and so that it is at the eye in the very picture in which that is over
    this.magNow = s.mag;
    this.dt = dt;
    const slip = this.work(s, d, dt);
    this.gear.step(s.hold ?? null, dt, this.below);
    this.limbs.step(s.grasp ?? null, this.below);
    this.inspection.step(s.inspectT ?? 0, d.class === 'PISTOL' ? 0.5 : d.build.length > 1.2 ? 0.75 : d.build.length < 0.7 ? 0.88 : 1, dt);
    this.postures.step(s.stance, Math.hypot(s.vel[0], s.vel[2]), dt, m);
    const ads = (this.adsNow = s.ads * (1 - this.loading)), e = ads * ads * (3 - 2 * ads), loose = 1 - e;
    m.update({
      dt, turnYaw: s.turnYaw, turnPitch: s.turnPitch, right: s.vel[0], up: s.vel[1], ahead: s.vel[2], step: s.step ?? 0, onGround: s.onGround, sprinting: s.sprinting, stance: s.stance,
      aim: e, scale: S, steady: s.steady ?? 0, effort: s.body?.effort, stress: s.body?.stress, cold: s.body?.cold,
    });
    // up from the run in just the time after which it fires, down again by its weight
    const running = s.sprinting && !s.load && !(s.grasp && s.grasp.hang + s.grasp.lower > 0);
    this.sprintBlend = Math.max(0, Math.min(1, this.sprintBlend + (running ? dt / (0.2 + 0.1 * m.feel.heavy) : -dt / Math.max(0.08, d.sprintToFire))));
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
    let eyeTo = eyeDistance(this.look, s.tan);
    this.view.copyFrom(this.sight);
    if (this.twin) {
      const to = this.wanted();
      this.across += Math.max(-dt / CHANGE, Math.min(dt / CHANGE, to - this.across));
      const o = smooth(0, 1, this.across);
      eyeTo = lerp(eyeTo, eyeDistance(this.twin.look, s.tan), o);
      Vector3.LerpToRef(this.sight, this.twin.sight, o, this.view);
      this.flapNode.rotation.z = -FLAP * (1 - o);
    }
    const room = Math.max(0.004, eyeTo - 0.047) * 0.8;
    this.aimed.set(-this.view.x, -this.view.y, eyeTo - room * Math.tanh(m.back / room) - this.view.z);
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
    // down on the ground, along it, and up again
    const P = this.postures.gun;
    pos.addInPlaceFromFloats(P[0]! * loose, P[1]! * loose, P[2]! * loose);
    pitch += P[3]! * loose;
    yaw += P[4]! * loose;
    roll += P[5]! * loose;
    // while the hands are at something else, hold on to something, or change it for another one, it hangs at one's side
    for (const G of [this.gear.gun, this.limbs.gun, this.swap.gun, this.inspection.gun]) {
      pos.addInPlaceFromFloats(G[0]!, G[1]!, G[2]!);
      pitch += G[3]!;
      yaw += G[4]!;
      roll += G[5]!;
    }
    // the lamp in one of the free hands
    this.torch.step({ up: !!s.torch && !s.load && !this.cycle && !this.limbs.off && !this.swap.waiting, under: false, run: sp, speed: Math.hypot(s.vel[0], s.vel[2]) * (s.onGround ? 1 : 0), turnYaw: s.turnYaw / Math.max(dt, 1e-3), turnPitch: s.turnPitch / Math.max(dt, 1e-3), dt }, m);
    const blade = d.class === 'BLADE', loose2 = !this.gear.busy && !this.limbs.off, struck = Math.min(1, s.meleeT ?? 0), own = s.stroke && struck > 0 ? s.stroke : null;
    this.free.step({ R: this.swap.gone && loose2, L: (this.swap.gone || (blade && !this.swap.waiting)) && loose2 }, own?.by === 'fists' ? { s: own, t: struck } : null, dt, sp, Math.hypot(s.vel[0], s.vel[2]) * (s.onGround ? 1 : 0), this.torch.stride, m);
    if (this.gun.isEnabled(false) === this.swap.gone) this.gun.setEnabled(!this.swap.gone);
    // a blow: the weapon is swung round and its butt goes across in front
    const blow = this.swap.gone ? null : own ? strokeAt(own, struck) : s.stroke ? null : blowAt(struck, d.class === 'PISTOL');
    this.blow = blow?.k ?? 0;
    if (blow) {
      // how it would lie without: there a hand stays that has let go
      Quaternion.RotationYawPitchRollToRef(yaw, pitch, roll, this.restQ);
      this.gripR.rotateByQuaternionToRef(this.restQ, this.held);
      this.restP.set(hx - this.held.x + pos.x, hy - this.held.y + pos.y, hz - this.held.z + pos.z);
      const { k, hand, turn } = blow;
      hx = lerp(hx, hand[0], k);
      hy = lerp(hy, hand[1], k);
      hz = lerp(hz, hand[2], k);
      pitch = lerp(pitch, turn[0], k);
      yaw = lerp(yaw, turn[1], k);
      roll = lerp(roll, turn[2], k);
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
    const busy = Math.max(sp, this.gear.off * 3, this.swap.off * 3, this.limbs.off * 3, this.off * 3, this.blow, this.inspection.busy);
    this.throughGlass(e * (1 - Math.min(1, busy)), fillColor);
    // seen along the beam it is a bright line across the target
    this.laser.visibility = loose;
    this.hot = Math.max(0, this.hot - dt);
    const ready = !s.load && !this.gear.busy && !this.swap.busy && this.limbs.off < 0.1 && sp < 0.3 && (ads > 0.3 || this.hot > 0) ? 1 : 0;
    this.finger += (ready - this.finger) * (1 - Math.exp(-dt * (ready ? 22 : 9)));
    this.placeHands(d, on, slip);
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
  /** The point the eye is behind, on its way from one sight to the other. */
  private view = new Vector3();
  private turn = new Quaternion();
  private held = new Vector3();
  private at = new Vector3();
  /** 1 while the weapon comes up to the eye, -1 while it goes down. */
  private arc = 0;
  private blow = 0;
  private readonly restP = new Vector3();
  private readonly restQ = new Quaternion();
  private dt = 0;
  /** 0..1: how far loading, a blow or something else in the hands has taken the weapon off the eye. It is back when that is over. */
  get loading(): number {
    return Math.max(this.off, this.blow, this.gear.off, this.swap.off, this.limbs.off);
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
  onFall: (what: readonly Mounted[], at: Matrix, speed: Vector3, spin: Vector3, kind: Fallen) => void = () => {};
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
    this.fall(shell ? (this.t?.shell ?? []).map((part) => ({ part, on: 'mag' as const })) : this.inWell, (shell ? this.shellNode : this.magNode).getWorldMatrix(), 0.2, shell ? 'shell' : 'mag');
    this.carries = false;
  }

  private fall(what: readonly Mounted[], at: Matrix, speed: number, kind: Fallen = 'mag'): void {
    const [x, y, z] = this.works.way, wm = this.gun.getWorldMatrix();
    this.onFall(what, at.clone(), Vector3.TransformNormal(new Vector3(x + 0.25, y, z), wm).normalize().scaleInPlace(speed), Vector3.TransformNormal(new Vector3(1.6 + Math.random() * 2.4, 0.6 - Math.random() * 1.2, 1.2 + Math.random() * 1.6), wm), kind);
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

  /** Both hands on the weapon, or wherever loading and the bolt take them; what the left one holds goes along with it. */
  private placeHands(d: WeaponDef, on: number, slip: { askew: number }): void {
    const { arms, gun, magNode, shellNode } = this, g = this.grips[d.id], M = this.move, { R, L } = this.hands, t = this.moveT;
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
    this.rightAt(REST, R);
    if (right && g.bolt) {
      const k = this.cycle ? 1 : on;
      right.at(this.cycle ? this.boltT : t, this.rightAt, this.other);
      R.mix(R, this.other, k).open(Math.sin(k * Math.PI) * 0.6);
    }
    // ---- the left one as a right one in a mirror
    const mq = mirrorTurn(q, this.mq), mp = this.mp.set(-p.x, p.y, p.z), hold = g[this.under] ?? g.left ?? this.grips.free?.easy;
    if (!hold) return;
    if (g.left) this.leftAt(REST, L);
    else L.within(hold, mp, mq);
    if (M && on > 0) {
      M.left.at(t, this.leftAt, this.other);
      if (has) this.hangOn(M.thing === 'mag' ? magNode : shellNode, this.other, g[M.thing] ?? g.mag ?? g.shell!);
      L.mix(L, this.other, on).open(Math.sin(on * Math.PI) * 0.8);
    }
    // one hand is enough for a blow with a pistol, the other one draws back before the chest
    if (this.blow > 0 && d.class === 'PISTOL') {
      mp.set(-this.restP.x + 0.07 * this.blow, this.restP.y - 0.07 * this.blow, this.restP.z - 0.12 * this.blow);
      L.within(hold, mp, mirrorTurn(this.restQ, mq)).open(this.blow * 0.6);
    }
    // ---- one or the other on its way to another weapon, or holding on to the world
    if (this.swap.busy) for (const side of ['R', 'L'] as const) this.swap.apply(side, this.hands[side], this.grips);
    for (const side of ['R', 'L'] as const) this.free.apply(side, this.hands[side], this.grips);
    const held = this.limbs.off > 0 || this.limbs.on('L') > 0;
    if (held) {
      const view = this.camera.getViewMatrix(true);
      for (const side of ['R', 'L'] as const) this.limbs.apply(side, this.hands[side], this.grips, view, this.hanging);
    }
    // ---- or both at something else
    this.torch.show(this.torchNode, !this.gear.shown('torch') && !(this.gear.holding.startsWith('knock') || this.gear.holding.startsWith('cell')));
    this.torch.hold(L, this.grips);
    if (this.gear.busy) {
      const m = this.motion;
      this.gear.place(this.hands, this.grips, this.sway.set(m.x * 0.8, m.y * 0.8, m.z * 0.5), Quaternion.RotationYawPitchRollToRef(m.yaw * 0.6, m.pitch * 0.6, m.roll * 0.6, this.swing), this.reach);
      return;
    }
    if (held) {
      for (const side of ['R', 'L'] as const) {
        const k = this.limbs.on(side);
        arms[side].place(this.hands[side], Vector3.LerpToRef(SHOULDER[side], SHOULDERS[side], k, this.part), HANG[side], lerp(0.7, 0.4, k), lerp(least ?? LEAST, NEAR, k));
      }
      return;
    }
    // (a hand that hangs has its elbow bent)
    const bent = (side: Side): number => lerp(least ?? LEAST, NEAR, this.swap.free(side));
    arms.R.place(R, SHOULDER.R, HANG.R, 0.7 - 0.35 * away, bent('R'));
    const led = M?.elbow ? M.elbow.on.at(t) * on : 0;
    if (led) Vector3.LerpToRef(HANG.L, this.part.fromArray(M!.elbow!.to), led, this.part);
    arms.L.place(L, SHOULDER.L, led ? this.part : HANG.L, 0.7 - 0.35 * away, bent('L') * (1 - led) + 0.5 * led);
  }
  private readonly hands: Record<Side, HandPose> = { R: new HandPose(), L: new HandPose() };
  private readonly other = new HandPose();
  private readonly sway = new Vector3();
  private readonly swing = new Quaternion();

  /** An arm to where something other than the weapon wants the hand. */
  private readonly reach = (side: Side, pose: HandPose, follow: number, bent: number): Joints => {
    const arm = this.arms![side], least = this.def!.class === 'PISTOL' ? lerp(OUT, LEAST, this.gear.off) : LEAST;
    arm.place(pose, SHOULDER[side], HANG[side], follow, lerp(least, 0.5, bent));
    return arm.joints;
  };
  private readonly mq = new Quaternion();
  private readonly mp = new Vector3();
  private readonly part = new Vector3();
  private readonly hanging = (side: Side, wrist: Vector3, out: Vector3): Vector3 => this.arms![side].easy(wrist, SHOULDERS[side], HANG[side], NEAR, out);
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
