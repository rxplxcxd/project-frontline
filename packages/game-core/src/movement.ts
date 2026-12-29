import { clamp, type Vec3 } from './math.js';
import { BoxFlag, off, onto, went, type CollisionWorld, type Mover, type SurfaceMaterial } from './world.js';

export const PLAYER_RADIUS = 0.34;
export const STAND_HEIGHT = 1.8;
export const CROUCH_HEIGHT = 1.25;
/** Water this deep keeps one from lying down, and from crouching (m). */
const WADE_PRONE = 0.3, WADE_CROUCH = 0.8;
export const SLIDE_HEIGHT = 1.0;
export const PRONE_HEIGHT = 0.62;
export const EYE_STAND = 1.62;
export const EYE_CROUCH = 1.1;
export const EYE_SLIDE = 0.82;
export const EYE_PRONE = 0.42;

export enum Stance {
  Stand = 0,
  Crouch = 1,
  Slide = 2,
  /** Lying flat: slow crawl, steadier aim, no sprint or jump (jump stands up). */
  Prone = 3,
}

export interface MoveTuning {
  walkSpeed: number;
  sprintSpeed: number;
  crouchSpeed: number;
  proneSpeed: number;
  adsMult: number;
  groundAccel: number;
  airAccel: number;
  friction: number;
  stopSpeed: number;
  gravity: number;
  jumpVelocity: number;
  stepHeight: number;
  slideBoost: number;
  slideFriction: number;
  slideDuration: number;
  slideCooldown: number;
  slideMinSpeed: number;
}

export const DEFAULT_TUNING: MoveTuning = {
  walkSpeed: 5.3,
  sprintSpeed: 7.7,
  crouchSpeed: 2.9,
  proneSpeed: 1.15,
  adsMult: 0.62,
  groundAccel: 11,
  airAccel: 2.2,
  friction: 7.5,
  stopSpeed: 2.2,
  gravity: 21,
  jumpVelocity: 7.0,
  stepHeight: 0.55,
  slideBoost: 9.8,
  slideFriction: 1.55,
  slideDuration: 0.85,
  slideCooldown: 0.55,
  slideMinSpeed: 6.0,
};

export interface MoveInput {
  /** -1..1 */
  fwd: number;
  /** -1..1 */
  right: number;
  jump: boolean;
  crouch: boolean;
  sprint: boolean;
  ads: boolean;
  yaw: number;
  pitch: number;
  /** Held while the player wants to lie prone (the client turns a toggle into a held state). */
  prone?: boolean;
}

export const emptyInput = (): MoveInput => ({ fwd: 0, right: 0, jump: false, crouch: false, sprint: false, ads: false, yaw: 0, pitch: 0, prone: false });

export interface MantleState {
  t: number;
  dur: number;
  fromX: number;
  fromY: number;
  fromZ: number;
  toX: number;
  toY: number;
  toZ: number;
  topY: number;
  vault: boolean;
  /** It takes both hands, and the weapon hangs meanwhile: anything too high for one hand on the edge, and the top of a ladder. */
  both: boolean;
  /** How high the eyes were as it began (m, above the feet). */
  fromEye: number;
  /** So much of the way ahead (0..1) goes up to the wall. */
  near: number;
  /** Onto something that moves: its number. The places above move with it. */
  on?: number;
  /** Thrown or got off to the side: one lands standing. */
  off?: boolean;
}

/** So high (m) one hand on the edge is enough to get over it. */
const ONE_HAND = 1.3;

export interface ZipState {
  /** Cable start / end the rider travels between (cable height). */
  ax: number; ay: number; az: number;
  bx: number; by: number; bz: number;
  /** Distance travelled along the cable and its length. */
  d: number;
  len: number;
}

export interface MoveState {
  pos: Vec3;
  vel: Vec3;
  onGround: boolean;
  groundMat: SurfaceMaterial;
  slippery: boolean;
  stance: Stance;
  height: number;
  /** Height of the eyes above the feet. They follow a change of stance or a stair within a moment; camera, shots and sight all start here. */
  eye: number;
  /** How fast they are on their way there (m/s). */
  eyeV: number;
  /** How far a stair or a kerb lifted (or dropped) the feet in the last step (m). Slopes and falls do not count. */
  lift: number;
  slideT: number;
  slideCd: number;
  jumpHeld: boolean;
  crouchHeld: boolean;
  sprinting: boolean;
  airTime: number;
  mantle: MantleState | null;
  /** Holding on to a ladder. */
  ladder: boolean;
  /** Riding a zipline. */
  zip: ZipState | null;
  /** Last frame's landing impact speed (for camera/audio). */
  landSpeed: number;
  /** What moves under the feet (its number in `CollisionWorld.movers`), -1: firm ground or the air. Speeds are told from it. */
  on: number;
  /** Where that was when it last took one along; null: nowhere. */
  was: (Vec3 & { a?: number }) | null;
  /** What the last step ran into the body: 0 nothing, 1 it was thrown aside, 2 it went under. */
  struck: 0 | 1 | 2;
}

export enum MoveEvent {
  None = 0,
  Jump = 1,
  Land = 2,
  SlideStart = 4,
  Mantle = 8,
  Vault = 16,
  ZipStart = 32,
  /** Hit by something that moves. */
  Struck = 64,
}

export const LADDER_SPEED = 2.6;
/** So far before the wall is whoever is on a ladder: arms need some room (m). */
export const LADDER_OFF = PLAYER_RADIUS + 0.15;
/** How fast one steps up to it, or out over the edge onto it (m/s). */
const LADDER_STEP = 4.5;
/** So far below the top the hands leave the rungs for the edge, and one gets up as over any other (m). */
const LADDER_TOP = 1.5;
export const ZIP_SPEED = 13;
/** Feet hang this far below the cable while riding. */
export const ZIP_HANG = 2.05;

export function createMoveState(pos: Vec3): MoveState {
  return {
    pos: { ...pos },
    vel: { x: 0, y: 0, z: 0 },
    onGround: false,
    groundMat: 'metal',
    slippery: false,
    stance: Stance.Stand,
    height: STAND_HEIGHT,
    eye: EYE_STAND,
    eyeV: 0,
    lift: 0,
    slideT: 0,
    slideCd: 0,
    jumpHeld: false,
    crouchHeld: false,
    sprinting: false,
    airTime: 0,
    mantle: null,
    ladder: false,
    zip: null,
    landSpeed: 0,
    on: -1,
    was: null,
    struck: 0,
  };
}

/** A body of its own in the same place and motion: to try a step without taking it. */
export function copyMove(s: MoveState): MoveState {
  return { ...s, pos: { ...s.pos }, vel: { ...s.vel }, was: s.was && { ...s.was }, mantle: s.mantle && { ...s.mantle }, zip: s.zip && { ...s.zip } };
}

export function stanceHeight(s: Stance): number {
  return s === Stance.Stand ? STAND_HEIGHT : s === Stance.Crouch ? CROUCH_HEIGHT : s === Stance.Prone ? PRONE_HEIGHT : SLIDE_HEIGHT;
}
/** Where the eyes come to rest in a stance. Where they are right now is `MoveState.eye`. */
export function eyeHeight(s: Stance): number {
  return s === Stance.Stand ? EYE_STAND : s === Stance.Crouch ? EYE_CROUCH : s === Stance.Prone ? EYE_PRONE : EYE_SLIDE;
}

/** A box edge overlapping the body by at most this much on the cross axis is a corner to slide off. */
const CORNER_SLIDE = 0.15;

/**
 * Sideways shift (on the axis across the move) that frees a body at (x, y, z) from boxes it only
 * clips by up to CORNER_SLIDE, or null if none does (something is squarely in the way).
 */
function crossNudge(world: CollisionWorld, x: number, y: number, z: number, h: number, moveX: boolean): number | null {
  const r = PLAYER_RADIUS;
  const hits = world.query(x - r, y, z - r, x + r, y + h, z + r);
  let up = 0, down = 0;
  for (const b of hits) {
    const lo = moveX ? b.max.z - (z - r) : b.max.x - (x - r);
    const hi = moveX ? z + r - b.min.z : x + r - b.min.x;
    if (lo > 0 && lo <= CORNER_SLIDE) up = Math.max(up, lo + 1e-3);
    else if (hi > 0 && hi <= CORNER_SLIDE) down = Math.max(down, hi + 1e-3);
    else return null;
  }
  if (up > 0 && down > 0) return null;
  const n = up > 0 ? up : -down;
  if (n === 0) return null;
  return fits(world, moveX ? x : x + n, y, moveX ? z + n : z, h) ? n : null;
}

function fits(world: CollisionWorld, x: number, y: number, z: number, h: number): boolean {
  const r = PLAYER_RADIUS;
  return !world.overlaps(x - r, y, z - r, x + r, y + h, z + r);
}

/** How quickly the eyes follow a change of stance, and the feet up and down a flight of stairs; and on the long way down to the ground and up from it (1/s). */
const EYE_RATE = 25, EYE_RATE_FAR = 13.5;

/** Lying, and not still on the way down: from then on the ground steadies the weapon. */
export const lies = (s: MoveState): boolean => s.stance === Stance.Prone && s.eye < EYE_PRONE + 0.12;

/** So high above an edge are the eyes of somebody who gets over it, bent low with straight arms (m). */
const LEAN = 0.42;

/**
 * Where a body is that gets over something, `k` 0..1 of the way: its feet, and how high its eyes are above them. Close up to the wall and up along
 * it first, bent low over the edge, then on and up again; a vault comes down on the far side. A low thing is stepped on, and the eyes hardly notice.
 */
export function mantleAt(m: MantleState, k: number, out = { x: 0, y: 0, z: 0, eye: 0 }): { x: number; y: number; z: number; eye: number } {
  const over = (a: number, b: number): number => {
    const u = clamp((k - a) / (b - a), 0, 1);
    return u * u * (3 - 2 * u);
  };
  // ahead: up to the wall, slowly over the edge, and at the end as fast as one goes on
  const wait = m.vault ? 0.18 : 0.36, u = clamp((k - wait) / (1 - wait), 0, 1), fw = m.near * over(0, m.vault ? 0.3 : 0.36) + (1 - m.near) * u * u * (1.8 - 0.8 * u);
  out.x = m.fromX + (m.toX - m.fromX) * fw;
  out.z = m.fromZ + (m.toZ - m.fromZ) * fw;
  const top = m.vault ? m.topY + 0.05 : m.toY;
  out.y = m.fromY + (top - m.fromY) * over(0, m.vault ? 0.45 : 0.62) + (m.toY - top) * over(0.6, 1);
  // the eyes, seen from the edge
  const from = m.fromY + m.fromEye - m.topY, low = LEAN + Math.max(0, from - 0.7) * 1.6, to = m.toY + (m.vault ? 1.36 : 1.24) - m.topY;
  out.eye = m.topY + from + (low - from) * over(0, 0.42 + clamp((m.topY - m.fromY - 1.7) / 1.5, 0, 1) * 0.12) + (to - low) * over(0.62, 1) - out.y;
  return out;
}

/**
 * Advances one movement step. Pure function of (state, input, dt, world): identical on
 * client (prediction) and server (authority). Returns a bitmask of MoveEvent.
 */
export function stepMovement(s: MoveState, inp: MoveInput, dt: number, world: CollisionWorld, speedMult = 1, t: MoveTuning = DEFAULT_TUNING): number {
  s.lift = 0;
  world.riding = !!world.movers[s.on]?.far;
  const ev = advance(s, inp, dt, world, speedMult, t), rest = eyeHeight(s.stance);
  world.riding = false;
  if (s.was || s.on >= 0 || s.mantle?.on !== undefined) holdOn(s, world);
  if (s.mantle) {
    s.eyeV = 0;
    return ev;
  }
  // the head glides up a flight of stairs that the feet take in jumps
  if (s.lift) s.eye = clamp(s.eye - s.lift, Math.min(s.eye, rest - 0.6), Math.max(s.eye, rest + 0.3));
  // gently off and gently there, without swinging past
  const off = s.eye - rest, w = EYE_RATE + (EYE_RATE_FAR - EYE_RATE) * clamp((Math.abs(off) - 0.3) / 0.7, 0, 1), b = s.eyeV + w * off, e = Math.exp(-w * dt);
  s.eye = rest + (off + b * dt) * e;
  s.eyeV = (s.eyeV - w * b * dt) * e;
  return ev;
}

function advance(s: MoveState, inp: MoveInput, dt: number, world: CollisionWorld, speedMult: number, t: MoveTuning): number {
  let ev = MoveEvent.None;
  s.landSpeed = 0;
  s.struck = 0;
  if (s.slideCd > 0) s.slideCd -= dt;
  if (world.movers.length && !s.zip) ev |= carry(s, world, dt);

  const fwdX = Math.sin(inp.yaw), fwdZ = Math.cos(inp.yaw);
  const rightX = Math.cos(inp.yaw), rightZ = -Math.sin(inp.yaw);

  const jumpPressed = inp.jump && !s.jumpHeld;
  const crouchPressed = inp.crouch && !s.crouchHeld;
  s.jumpHeld = inp.jump;
  s.crouchHeld = inp.crouch;

  // ---- Mantle in progress: scripted, collision-free interpolation ----
  if (s.mantle) {
    const m = s.mantle;
    m.t += dt;
    const k = clamp(m.t / m.dur, 0, 1), at = mantleAt(m, k);
    s.pos.x = at.x;
    s.pos.y = at.y;
    s.pos.z = at.z;
    s.eye = at.eye;
    if (k >= 1) {
      s.mantle = null;
      s.pos.x = m.toX;
      s.pos.y = m.toY;
      s.pos.z = m.toZ;
      const go = m.off ? 0 : m.vault ? 5.6 : 3.4;
      s.vel.x = fwdX * go;
      s.vel.z = fwdZ * go;
      s.on = m.on ?? -1;
      s.vel.y = 0;
      s.onGround = true;
      // (through a hole in a wall under a ceiling: one comes out crouched, and not with the head in it)
      if (s.stance === Stance.Stand && !fits(world, s.pos.x, s.pos.y, s.pos.z, STAND_HEIGHT)) (s.stance = Stance.Crouch), (s.height = CROUCH_HEIGHT);
    }
    return ev;
  }

  // ---- Zipline: scripted ride along the cable, collision-free like a mantle ----
  if (s.zip) return ev | stepZip(s, inp, dt, world, crouchPressed);
  if (jumpPressed && tryZip(s, world, fwdX, fwdZ)) return ev | MoveEvent.ZipStart;

  // ---- Ladder ----
  // Pushing toward the wall climbs, pushing away descends (so at the top you walk "off the
  // edge" onto the ladder and keep walking to go down). Jump lets go.
  const lad = world.volumeAt('ladder', s.pos.x, s.pos.y, s.pos.z, PLAYER_RADIUS, 0.2);
  if (lad && lad.normal) {
    const n = lad.normal;
    const wishX = fwdX * inp.fwd + rightX * inp.right, wishZ = fwdZ * inp.fwd + rightZ * inp.right;
    const along = -(wishX * n.x + wishZ * n.z); // > 0: toward the wall
    const top = lad.max.y - 0.05;
    const atTop = s.pos.y >= top - 0.1;
    let near = true;
    if (!s.ladder && ((along > 0.5 && !atTop) || (along < -0.5 && atTop && s.onGround))) s.ladder = true;
    if (s.ladder) {
      if (jumpPressed) {
        s.ladder = false;
        s.vel.x = n.x * 3.5;
        s.vel.z = n.z * 3.5;
        s.vel.y = 2.5;
        s.onGround = false;
        return ev | MoveEvent.Jump;
      }
      s.stance = Stance.Stand;
      s.height = STAND_HEIGHT;
      s.sprinting = false;
      // hug the ladder: centre one radius out from the wall face (the volume side opposite the
      // normal); sideways it stays within the ladder's width
      const hx = n.x !== 0 ? (n.x > 0 ? lad.min.x : lad.max.x) + n.x * LADDER_OFF : clamp(s.pos.x, lad.min.x + 0.14, lad.max.x - 0.14);
      const hz = n.z !== 0 ? (n.z > 0 ? lad.min.z : lad.max.z) + n.z * LADDER_OFF : clamp(s.pos.z, lad.min.z + 0.14, lad.max.z - 0.14);
      // (it is a step to get there, and no jump)
      const far = Math.hypot(hx - s.pos.x, hz - s.pos.z), go = far > 0 ? Math.min(1, (LADDER_STEP * dt) / far) : 1;
      s.pos.x += (hx - s.pos.x) * go;
      s.pos.z += (hz - s.pos.z) * go;
      near = far * (1 - go) < 0.12;
      const dir = along > 0.3 ? 1 : along < -0.3 ? -1 : 0;
      if (dir <= 0 && s.pos.y - lad.min.y < 0.5) {
        // at the foot of the ladder anything but "up" lets go: nobody hangs half a metre above
        // the floor because they pushed sideways
        s.ladder = false;
      }
    }
    if (s.ladder) {
      const dir = !near ? 0 : along > 0.3 ? 1 : along < -0.3 ? -1 : 0;
      s.vel.x = s.vel.z = 0;
      s.vel.y = dir * LADDER_SPEED;
      if (dir > 0 && s.pos.y + s.vel.y * dt >= top - LADDER_TOP) {
        // at the top: over the edge onto the platform behind the ladder's wall
        const ex = s.pos.x - n.x * 0.88, ez = s.pos.z - n.z * 0.88;
        if (fits(world, ex, top + 0.02, ez, STAND_HEIGHT)) {
          const rise = Math.max(0, top - s.pos.y);
          s.mantle = { t: 0, dur: climbTime(rise), fromX: s.pos.x, fromY: s.pos.y, fromZ: s.pos.z, toX: ex, toY: top + 0.02, toZ: ez, topY: top, vault: false, both: true, fromEye: s.eye, near: 0 };
          s.vel.y = 0;
          s.ladder = false;
          return ev;
        }
        if (s.pos.y + s.vel.y * dt >= top) {
          s.pos.y = top;
          s.vel.y = 0;
        }
      }
      const landed = moveVertical(s, world, s.vel.y * dt);
      if (landed && dir < 0) s.ladder = false; // reached the floor
      s.onGround = landed;
      s.airTime = 0;
      return ev;
    }
  } else s.ladder = false;

  // ---- Stance ----
  const speed2d = Math.hypot(s.vel.x, s.vel.z);
  const wantsSprint = inp.sprint && inp.fwd > 0.3 && !inp.ads && s.stance !== Stance.Slide && s.stance !== Stance.Prone;
  let jumpUsed = false;
  // in the water one keeps one's head above it: nobody lies down in half a metre or crouches in one
  const deep = world.terrain ? world.terrain.waterAt(s.pos.x, s.pos.z) - s.pos.y : 0;
  if (deep > WADE_PRONE && (inp.prone || inp.crouch || s.stance !== Stance.Stand)) inp = { ...inp, prone: false, crouch: inp.crouch && deep < WADE_CROUCH };
  if (s.stance === Stance.Prone) {
    // get up when prone is released or jump is pressed: to crouch if crouch is held or there is
    // no room to stand, and stay down if there is not even room to crouch
    if (!inp.prone || jumpPressed) {
      jumpUsed = jumpPressed;
      const stand = !inp.crouch && fits(world, s.pos.x, s.pos.y, s.pos.z, STAND_HEIGHT);
      if (stand) s.stance = Stance.Stand;
      else if (fits(world, s.pos.x, s.pos.y, s.pos.z, CROUCH_HEIGHT)) s.stance = Stance.Crouch;
    }
  } else if (inp.prone && s.onGround && s.stance !== Stance.Slide) {
    s.stance = Stance.Prone;
    s.vel.x *= 0.35;
    s.vel.z *= 0.35;
  } else if (s.stance === Stance.Slide) {
    s.slideT -= dt;
    const endSlide = s.slideT <= 0 || deep > WADE_PRONE || speed2d < 3.2 || !s.onGround;
    if (endSlide) {
      s.stance = inp.crouch ? Stance.Crouch : Stance.Stand;
      if (s.stance === Stance.Stand && !fits(world, s.pos.x, s.pos.y, s.pos.z, STAND_HEIGHT)) s.stance = Stance.Crouch;
      s.slideCd = t.slideCooldown;
    }
  } else if (crouchPressed && deep <= WADE_PRONE && s.onGround && (s.sprinting || speed2d > t.walkSpeed + 0.6) && s.slideCd <= 0 && speed2d >= t.slideMinSpeed * 0.8) {
    // Slide: keep momentum along current velocity and boost.
    s.stance = Stance.Slide;
    s.slideT = t.slideDuration * (s.slippery ? 1.25 : 1);
    const boost = Math.max(speed2d, t.slideBoost);
    const nx = speed2d > 0.1 ? s.vel.x / speed2d : fwdX;
    const nz = speed2d > 0.1 ? s.vel.z / speed2d : fwdZ;
    s.vel.x = nx * boost;
    s.vel.z = nz * boost;
    ev |= MoveEvent.SlideStart;
  } else if (inp.crouch && !wantsSprint) {
    s.stance = Stance.Crouch;
  } else if (s.stance === Stance.Crouch && (!inp.crouch || wantsSprint)) {
    if (fits(world, s.pos.x, s.pos.y, s.pos.z, STAND_HEIGHT)) s.stance = Stance.Stand;
  }
  s.height = stanceHeight(s.stance);
  s.sprinting = wantsSprint && s.stance === Stance.Stand;

  // ---- Jump / mantle / vault ----
  if (!jumpUsed && s.stance !== Stance.Prone && (jumpPressed || (inp.jump && !s.onGround && inp.fwd > 0.2))) {
    const m = tryMantle(s, world, fwdX, fwdZ, jumpPressed && s.onGround);
    if (m) {
      const o = world.movers.length ? moverUnder(world, m) : -1;
      if (o >= 0) m.on = o;
      s.mantle = m;
      s.on = -1;
      s.stance = Stance.Stand;
      s.height = STAND_HEIGHT;
      s.vel.x = s.vel.y = s.vel.z = 0;
      return ev | (m.vault ? MoveEvent.Vault : MoveEvent.Mantle);
    }
  }
  if (jumpPressed && s.onGround && !jumpUsed && s.stance !== Stance.Prone) {
    if (s.stance === Stance.Crouch) {
      if (fits(world, s.pos.x, s.pos.y, s.pos.z, STAND_HEIGHT)) s.stance = Stance.Stand;
    } else {
      // slide-jump keeps momentum, standing jump is normal
      if (s.stance === Stance.Slide) s.stance = Stance.Stand;
      s.vel.y = t.jumpVelocity;
      s.onGround = false;
      ev |= MoveEvent.Jump;
    }
    s.height = stanceHeight(s.stance);
  }

  // ---- Horizontal acceleration ----
  let wx = fwdX * inp.fwd + rightX * inp.right;
  let wz = fwdZ * inp.fwd + rightZ * inp.right;
  const wl = Math.hypot(wx, wz);
  if (wl > 1) {
    wx /= wl;
    wz /= wl;
  }
  const wishLen = Math.min(1, wl);
  let maxSpeed = s.stance === Stance.Prone ? t.proneSpeed : s.stance === Stance.Crouch ? t.crouchSpeed : s.sprinting ? t.sprintSpeed : t.walkSpeed;
  if (inp.ads && !s.sprinting) maxSpeed *= t.adsMult;
  maxSpeed *= speedMult;
  // Strafing / backpedal while sprinting is not allowed – keep forward feel snappy.
  if (inp.fwd < 0) maxSpeed *= 0.9;
  // wading slows everyone down; swimming (feet on the floating floor) even more
  if (world.terrain) {
    const wy = world.terrain.waterAt(s.pos.x, s.pos.z);
    if (s.pos.y < wy - 0.35) maxSpeed = Math.min(maxSpeed, s.pos.y < wy - 1.2 ? 2.4 : maxSpeed * 0.55);
  }

  if (s.onGround) {
    const fric = s.stance === Stance.Slide ? t.slideFriction : t.friction * (s.slippery ? 0.7 : 1);
    const sp = Math.hypot(s.vel.x, s.vel.z);
    if (sp > 1e-4) {
      // prone uses a low stop speed, or friction would eat the slow crawl every frame
      const control = Math.max(sp, s.stance === Stance.Slide ? 0 : s.stance === Stance.Prone ? 0.5 : t.stopSpeed);
      const drop = control * fric * dt;
      const ns = Math.max(0, sp - drop) / sp;
      s.vel.x *= ns;
      s.vel.z *= ns;
    }
    if (s.stance !== Stance.Slide) {
      accelerate(s, wx, wz, maxSpeed * wishLen, t.groundAccel * (s.slippery ? 0.8 : 1), dt);
    } else {
      // gentle steering during slides
      accelerate(s, wx, wz, 2.0 * wishLen, 3.0, dt);
    }
  } else {
    accelerate(s, wx, wz, maxSpeed * wishLen, t.airAccel, dt);
  }

  // ---- Gravity ----
  if (!s.onGround) s.vel.y -= t.gravity * dt;
  else if (s.vel.y < 0) s.vel.y = 0;

  // ---- Integrate with collision (substepped axis-separated) ----
  const wasGround = s.onGround;
  const fallSpeed = -s.vel.y;
  const dx = s.vel.x * dt, dy = s.vel.y * dt, dz = s.vel.z * dt;
  const n = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dy), Math.abs(dz)) / 0.25));
  let grounded = false;
  for (let i = 0; i < n; i++) {
    moveHorizontal(s, world, dx / n, 0, wasGround, t.stepHeight);
    moveHorizontal(s, world, 0, dz / n, wasGround, t.stepHeight);
    if (moveVertical(s, world, dy / n)) grounded = true;
  }
  // ground probe & snap
  const r = PLAYER_RADIUS - 0.02;
  if (!grounded && s.vel.y <= 0.01) {
    const g = world.groundHeight(s.pos.x, s.pos.z, s.pos.y + 0.05, wasGround ? t.stepHeight + 0.05 : 0.06, r);
    if (g !== null && s.pos.y - g <= (wasGround ? t.stepHeight + 0.05 : 0.06)) {
      if (!(world.terrain && world.terrain.floorAt(s.pos.x, s.pos.z) >= g - 0.01)) s.lift += g - s.pos.y;
      s.pos.y = g;
      grounded = true;
    }
  }
  let under = -1;
  if (grounded) {
    const below = world.query(s.pos.x - r, s.pos.y - 0.08, s.pos.z - r, s.pos.x + r, s.pos.y + 0.01, s.pos.z + r);
    let top = -Infinity;
    for (const b of below) {
      if (b.max.y > top) {
        under = b.mover ?? -1;
        top = b.max.y;
        s.groundMat = b.mat;
        s.slippery = (b.flags & BoxFlag.SLIPPERY) !== 0;
      }
    }
    // floors that have iced over for the time being
    for (const q of world.ice) if (!s.slippery && s.pos.x > q.min.x && s.pos.x < q.max.x && s.pos.y > q.min.y && s.pos.y < q.max.y && s.pos.z > q.min.z && s.pos.z < q.max.z) {
      s.slippery = true;
      s.groundMat = 'ice';
    }
    if (world.terrain && world.terrain.floorAt(s.pos.x, s.pos.z) >= Math.max(top, s.pos.y - 0.1) - 0.01) {
      s.groundMat = world.terrain.matAt(s.pos.x, s.pos.z);
      s.slippery = false;
    }
    if (s.vel.y < 0) s.vel.y = 0;
  }
  if (grounded && !wasGround) {
    s.landSpeed = fallSpeed;
    if (fallSpeed > 3) ev |= MoveEvent.Land;
  }
  s.onGround = grounded;
  s.airTime = grounded ? 0 : s.airTime + dt;
  if (under !== s.on) step(s, world, under);
  return ev;
}

/** The feet leave one thing and are on another: the body keeps its speed over the ground, told from the new one. */
function step(s: MoveState, world: CollisionWorld, to: number): void {
  const a = world.movers[s.on], b = world.movers[to];
  if (a?.on) {
    const d = went(a, s.pos);
    (s.vel.x += d.x * RATE), (s.vel.z += d.z * RATE), (s.vel.y += to < 0 && !s.onGround ? a.d.y * RATE : 0);
  }
  if (b?.on) {
    const d = went(b, s.pos);
    (s.vel.x -= d.x * RATE), (s.vel.z -= d.z * RATE);
  }
  s.on = to;
}
/** Steps a second: what moves tells how far it came in one. */
const RATE = 60;

/** Somebody this far from the middle of the track is thrown to the side, further in there is no getting out of the way (m). */
const UNDER = 0.5;

const GO: Vec3 = { x: 0, y: 0, z: 0 };
/** How far what one stands on has gone since one was last taken along: online that need not be one step. */
function gone(s: MoveState, own: Mover | undefined, k: number): Vec3 {
  const w = s.was;
  if (!own) GO.x = GO.y = GO.z = 0;
  // round the middle of a turntable, from where it was to where it is
  else if (w && w.a !== undefined && w.a !== own.angle) {
    const m = s.mantle, p = m ? { x: m.toX, y: m.toY, z: m.toZ } : s.pos, q = off(own, onto(own, p, w.a));
    (GO.x = q.x - p.x), (GO.y = 0), (GO.z = q.z - p.z);
  } else if (own.da && !w) Object.assign(GO, went(own, s.pos));
  else if (w && (own.far || Math.abs(own.at.x - w.x) + Math.abs(own.at.y - w.y) + Math.abs(own.at.z - w.z) < 3)) (GO.x = own.at.x - w.x), (GO.y = own.at.y - w.y), (GO.z = own.at.z - w.z);
  else (GO.x = own.d.x * k), (GO.y = own.d.y * k), (GO.z = own.d.z * k);
  return GO;
}

/** A climb onto something that moves goes with it: the hands have it after a moment, the feet come after. */
function tow(m: MantleState, go: Vec3): void {
  const f = Math.min(1, (m.t / m.dur) * 4);
  m.toX += go.x;
  m.toY += go.y;
  m.toZ += go.z;
  m.topY += go.y;
  m.fromX += go.x * f;
  m.fromY += go.y * f;
  m.fromZ += go.z * f;
}

/** Remembers where what one stands on is now. */
export function holdOn(s: MoveState, world: CollisionWorld): void {
  const own = world.movers[s.mantle ? s.mantle.on ?? -1 : s.on];
  s.was = own?.on ? { x: own.at.x, y: own.at.y, z: own.at.z, a: own.round === undefined ? undefined : own.angle } : null;
}

/** What moves was put somewhere else in time: whoever stands on it is still in the same place on it. */
export function ride(s: MoveState, world: CollisionWorld): void {
  const own = world.movers[s.mantle ? s.mantle.on ?? -1 : s.on];
  if (!own?.on || !s.was) return;
  const go = gone(s, own, 0);
  if (s.mantle) {
    tow(s.mantle, go);
    const at = mantleAt(s.mantle, s.mantle.t / s.mantle.dur);
    (s.pos.x = at.x), (s.pos.y = at.y), (s.pos.z = at.z);
  } else (s.pos.x += go.x), (s.pos.y += go.y), (s.pos.z += go.z);
  holdOn(s, world);
}

/** Before the feet do anything: what one stands on takes one along, and what comes along pushes. */
function carry(s: MoveState, world: CollisionWorld, dt: number): number {
  const m = s.mantle;
  const own = world.movers[m ? m.on ?? -1 : s.on], go = gone(s, own, dt * RATE);
  if (m) {
    if (!own?.on) return 0;
    tow(m, go);
    // it leaves through where nobody can follow: the climb ends on the ground beside it (it once took a climber out of the map)
    if (own.runs && !world.still(() => fits(world, m.toX, m.toY + 0.03, m.toZ, CROUCH_HEIGHT))) {
      s.on = -1;
      if (getOff(s, world, own)) return MoveEvent.Vault;
      s.mantle = null;
    }
    return 0;
  }
  if (own && !own.on) s.on = -1;
  else if (own && (go.x || go.y || go.z)) {
    const { x, z } = s.pos, dx = go.x, dz = go.z;
    // nobody rides on the roof: the tunnel is no higher than the train
    if (own.far && s.pos.y > own.hi.y - 0.4 && Math.hypot(own.d.x, own.d.z) * RATE > 0.4 && getOff(s, world, own)) return MoveEvent.Vault;
    // out of one tunnel into the other: nothing lies between
    if (own.far && Math.abs(dx) + Math.abs(dz) > 3) {
      (s.pos.x += dx), (s.pos.y += go.y), (s.pos.z += dz);
      return 0;
    }
    if (go.y > 0 ? fits(world, x + dx, s.pos.y + go.y + 0.001, z + dz, s.height) : go.y < 0) s.pos.y += go.y;
    if (dx || dz) {
      if (fits(world, x + dx, s.pos.y + 0.002, z + dz, s.height)) (s.pos.x = x + dx), (s.pos.z = z + dz);
      else {
        const vel = { ...s.vel };
        moveHorizontal(s, world, dx, 0, false, 0);
        moveHorizontal(s, world, 0, dz, false, 0);
        s.vel = vel;
        // the end of the line: something that stays where it is holds the rider back
        if (own.runs && Math.hypot(s.pos.x - x - dx, s.pos.z - z - dz) > Math.hypot(dx, dz) * 0.5 && getOff(s, world, own)) return MoveEvent.Vault;
      }
    }
  }
  if (world.movers.some((o) => o.slant && s.pos.x > o.lo.x - 1 && s.pos.x < o.hi.x + 1 && s.pos.z > o.lo.z - 1 && s.pos.z < o.hi.z + 1)) loosen(s, world);
  const r = PLAYER_RADIUS - 0.03;
  for (const o of world.movers) {
    if (!o.on || o.index === s.on || !(o.d.x || o.d.y || o.d.z)) continue;
    if (o.hi.x <= s.pos.x - r || o.lo.x >= s.pos.x + r || o.hi.z <= s.pos.z - r || o.lo.z >= s.pos.z + r || o.hi.y <= s.pos.y + 0.02 || o.lo.y >= s.pos.y + s.height) continue;
    const b = o.boxes.find((b) => b.max.x > s.pos.x - r && b.min.x < s.pos.x + r && b.max.z > s.pos.z - r && b.min.z < s.pos.z + r && b.max.y > s.pos.y + 0.02 && b.min.y < s.pos.y + s.height);
    if (!b) continue;
    // a lift that comes up under the feet
    if (o.d.y > 0 && b.max.y - s.pos.y < 0.3) {
      s.pos.y = b.max.y + 0.001;
      continue;
    }
    if (o.runs) {
      s.struck = Math.abs(s.pos.z - o.at.z) < UNDER && Math.abs(o.d.x) * RATE > 2.5 && s.pos.y < b.min.y + 0.8 ? 2 : 1;
      if (!getOff(s, world, o)) s.struck = 2;
      return MoveEvent.Struck;
    }
    if (o.thin) {
      const near = s.pos[o.thin] >= (b.min[o.thin] + b.max[o.thin]) / 2 ? 1 : -1;
      for (const side of [near, -near]) {
        const at = side > 0 ? b.max[o.thin] + PLAYER_RADIUS + 1e-3 : b.min[o.thin] - PLAYER_RADIUS - 1e-3, x = o.thin === 'x' ? at : s.pos.x, z = o.thin === 'z' ? at : s.pos.z;
        if (!fits(world, x, s.pos.y + 0.002, z, s.height)) continue;
        s.pos.x = x;
        s.pos.z = z;
        break;
      }
      continue;
    }
    // everything else shoves, as far as there is room
    const px = o.d.x > 0 ? b.max.x + PLAYER_RADIUS + 1e-3 : b.min.x - PLAYER_RADIUS - 1e-3, pz = o.d.z > 0 ? b.max.z + PLAYER_RADIUS + 1e-3 : b.min.z - PLAYER_RADIUS - 1e-3;
    const along = Math.abs(o.d.x) >= Math.abs(o.d.z), x = along ? px : s.pos.x, z = along ? s.pos.z : pz;
    if (Math.hypot(x - s.pos.x, z - s.pos.z) < 0.6 && fits(world, x, s.pos.y + 0.002, z, s.height)) (s.pos.x = x), (s.pos.z = z);
  }
  return 0;
}

/** A wall that turns with one leans into the body, which does not turn: out of it, the shortest way there is. */
function loosen(s: MoveState, world: CollisionWorld): void {
  const { x, y, z } = s.pos;
  if (fits(world, x, y + 0.002, z, s.height)) return;
  for (let r = 0.04; r < 0.6; r += r < 0.2 ? 0.04 : 0.08) for (let k = 0; k < 12; k++) {
    const nx = x + Math.cos((k * Math.PI) / 6) * r, nz = z + Math.sin((k * Math.PI) / 6) * r;
    if (!fits(world, nx, y + 0.002, nz, s.height)) continue;
    (s.pos.x = nx), (s.pos.z = nz);
    return;
  }
}

/** To firm ground beside something long that runs along x: the nearer side if there is room, or else the other. */
function getOff(s: MoveState, world: CollisionWorld, o: Mover): boolean {
  const near = s.pos.z >= o.at.z ? 1 : -1, go = Math.sign(o.d.x);
  for (const side of [near, -near]) {
    for (const back of [0, 0.8, -0.8, 1.8]) {
      const x = s.pos.x - go * back, z = (side > 0 ? o.hi.z : o.lo.z) + side * (PLAYER_RADIUS + 0.12);
      const y = world.groundHeight(x, z, s.pos.y + 0.6, 6, 0.2);
      if (y === null || !fits(world, x, y + 0.01, z, STAND_HEIGHT)) continue;
      // not through a wall
      const dx = x - s.pos.x, dz = z - s.pos.z, far = Math.hypot(dx, dz);
      if (world.still(() => world.raycast({ x: s.pos.x, y: Math.max(y, s.pos.y) + 0.7, z: s.pos.z }, { x: dx / far, y: 0, z: dz / far }, far + 0.2))) continue;
      const topY = Math.max(y, s.pos.y);
      s.mantle = { t: 0, dur: 0.3 + far * 0.12 + Math.max(0, s.pos.y - y) * 0.08, fromX: s.pos.x, fromY: s.pos.y, fromZ: s.pos.z, toX: x, toY: y + 0.001, toZ: z, topY, vault: true, both: false, fromEye: s.eye, near: 0, off: true };
      s.on = -1;
      s.stance = Stance.Stand;
      s.height = STAND_HEIGHT;
      s.vel.x = s.vel.y = s.vel.z = 0;
      return true;
    }
  }
  return false;
}

function accelerate(s: MoveState, wx: number, wz: number, wishSpeed: number, accel: number, dt: number): void {
  if (wishSpeed <= 0) return;
  const cur = s.vel.x * wx + s.vel.z * wz;
  const add = wishSpeed - cur;
  if (add <= 0) return;
  const a = Math.min(accel * dt * wishSpeed, add);
  s.vel.x += wx * a;
  s.vel.z += wz * a;
}

/** Something carries this one along, whatever the feet do: a wave. */
export function shove(s: MoveState, world: CollisionWorld, dx: number, dz: number): void {
  const vel = { ...s.vel };
  moveHorizontal(s, world, dx, 0, false, 0);
  moveHorizontal(s, world, 0, dz, false, 0);
  s.vel = vel;
}

function moveHorizontal(s: MoveState, world: CollisionWorld, dx: number, dz: number, canStep: boolean, stepH: number): void {
  if (dx === 0 && dz === 0) return;
  const r = PLAYER_RADIUS;
  const h = s.height;
  const nx = s.pos.x + dx, nz = s.pos.z + dz;
  // terrain: walk up slopes (lift to the ground), refuse slopes steeper than ~50° while walking
  let ty = -Infinity;
  if (world.terrain) {
    ty = world.terrain.floorAt(nx, nz);
    const rise = ty - s.pos.y;
    if (canStep && rise > 0.001 && rise > Math.hypot(dx, dz) * 1.25) {
      if (dx !== 0) s.vel.x = 0;
      else s.vel.z = 0;
      return;
    }
  }
  const y0 = Math.max(s.pos.y, ty);
  const hits = world.query(nx - r, y0, nz - r, nx + r, y0 + h, nz + r);
  if (hits.length === 0) {
    s.pos.x = nx;
    s.pos.z = nz;
    s.pos.y = y0;
    return;
  }
  // try step up
  if (canStep) {
    let maxTop = -Infinity;
    for (const b of hits) maxTop = Math.max(maxTop, b.max.y);
    const rise = maxTop - s.pos.y;
    if (rise > 0 && rise <= stepH) {
      if (fits(world, nx, maxTop + 0.001, nz, h)) {
        s.lift += rise;
        s.pos.x = nx;
        s.pos.z = nz;
        s.pos.y = maxTop + 0.001;
        return;
      }
      // the step is free but the head clips an edge on the cross axis (a deck opening's rim
      // above a stair edge): a capsule would glance off it, so shift sideways a little and climb
      const c = crossNudge(world, nx, maxTop + 0.001, nz, h, dx !== 0);
      if (c !== null) {
        s.lift += rise;
        s.pos.x = dx !== 0 ? nx : nx + c;
        s.pos.z = dx !== 0 ? nz + c : nz;
        s.pos.y = maxTop + 0.001;
        return;
      }
    }
  }
  // resolve against blocking boxes along the moving axis. A box the body already overlaps (a
  // step edge brushed at the top of a flight, a door frame corner after a step-up) is not "ahead"
  // of us: pushing out of it along the move axis would put the player at its far side, which on
  // long deck slabs was a teleport of up to 100 m (flow audit, Blackwater stairwells). Such a box
  // only stops a move along its shallow axis that would go deeper; anything else slides on.
  const ox = s.pos.x, oz = s.pos.z;
  const axisX = dx !== 0;
  let v = axisX ? nx : nz;
  let corner = 0; // sideways nudge off a corner the body only clips (see below)
  for (const b of hits) {
    const inX = b.max.x > ox - r + 1e-4 && b.min.x < ox + r - 1e-4;
    const inZ = b.max.z > oz - r + 1e-4 && b.min.z < oz + r - 1e-4;
    if (inX && inZ) {
      const px = Math.min(b.max.x - (ox - r), ox + r - b.min.x);
      const pz = Math.min(b.max.z - (oz - r), oz + r - b.min.z);
      if (axisX ? px > pz : pz > px) continue;
      const c = axisX ? (b.min.x + b.max.x) / 2 - ox : (b.min.z + b.max.z) / 2 - oz;
      if ((axisX ? dx : dz) * c > 0) v = axisX ? ox : oz;
      continue;
    }
    if (axisX) v = dx > 0 ? Math.min(v, b.min.x - r - 1e-4) : Math.max(v, b.max.x + r + 1e-4);
    else v = dz > 0 ? Math.min(v, b.min.z - r - 1e-4) : Math.max(v, b.max.z + r + 1e-4);
    // the body is round: a box edge that overlaps the footprint by only a few centimetres on the
    // other axis is a corner we brush, and a capsule would glance off it instead of stopping dead
    // (bots and players snagged on container corners at the end of the deck aisles)
    if (b.max.y > y0 + stepH) {
      const lo = axisX ? b.max.z - (oz - r) : b.max.x - (ox - r); // box on the low side
      const hi = axisX ? oz + r - b.min.z : ox + r - b.min.x; // box on the high side
      if (lo > 0 && lo <= CORNER_SLIDE) corner = Math.max(corner, lo + 1e-3);
      else if (hi > 0 && hi <= CORNER_SLIDE) corner = Math.min(corner, -(hi + 1e-3));
    }
  }
  const step = Math.abs(axisX ? dx : dz);
  if (axisX) {
    s.pos.x = dx > 0 ? Math.max(ox, v) : Math.min(ox, v);
    if (v !== nx) s.vel.x = 0;
  } else {
    s.pos.z = dz > 0 ? Math.max(oz, v) : Math.min(oz, v);
    if (v !== nz) s.vel.z = 0;
  }
  if (corner !== 0 && v !== (axisX ? nx : nz)) {
    // glance off at up to the speed we hit it with
    const n = Math.sign(corner) * Math.min(Math.abs(corner), step);
    const cx = axisX ? s.pos.x : s.pos.x + n, cz = axisX ? s.pos.z + n : s.pos.z;
    if (fits(world, cx, y0 + 0.01, cz, h)) {
      s.pos.x = cx;
      s.pos.z = cz;
    }
  }
}

/** Returns true if landed on something. */
function moveVertical(s: MoveState, world: CollisionWorld, dy: number): boolean {
  if (dy === 0) return false;
  const r = PLAYER_RADIUS;
  const ny = s.pos.y + dy;
  const ty = world.terrainAt(s.pos.x, s.pos.z);
  const hits = world.query(s.pos.x - r, ny, s.pos.z - r, s.pos.x + r, ny + s.height, s.pos.z + r);
  if (dy < 0 && ny <= ty) {
    // landing on terrain (or on a box sitting on it)
    let y = ty;
    for (const b of hits) y = Math.max(y, b.max.y + 1e-4);
    s.pos.y = y;
    s.vel.y = 0;
    return true;
  }
  if (hits.length === 0) {
    s.pos.y = Math.max(ny, ty);
    return false;
  }
  if (dy < 0) {
    let y = ny;
    for (const b of hits) y = Math.max(y, b.max.y);
    s.pos.y = y + 1e-4;
    s.vel.y = 0;
    return true;
  }
  let y = ny;
  for (const b of hits) y = Math.min(y, b.min.y - s.height);
  s.pos.y = Math.min(s.pos.y, y - 1e-4);
  s.vel.y = Math.min(0, s.vel.y);
  return false;
}

/** Attach to a zipline whose cable passes overhead (within reach) when jump is pressed. */
function tryZip(s: MoveState, world: CollisionWorld, fx: number, fz: number): boolean {
  const v = world.volumeAt('zipline', s.pos.x, s.pos.y, s.pos.z, 0, 2.5);
  if (!v || !v.a || !v.b) return false;
  const a = v.a, b = v.b;
  const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z;
  const len = Math.hypot(dx, dy, dz);
  if (len < 1) return false;
  // closest point on the cable (horizontal projection)
  const h2 = dx * dx + dz * dz;
  const k = clamp(((s.pos.x - a.x) * dx + (s.pos.z - a.z) * dz) / Math.max(1e-6, h2), 0, 1);
  const cx = a.x + dx * k, cy = a.y + dy * k, cz = a.z + dz * k;
  if (Math.hypot(s.pos.x - cx, s.pos.z - cz) > 1.2) return false;
  const hang = cy - s.pos.y;
  if (hang < 1.3 || hang > 3.2) return false;
  // ride toward the end the player faces
  const forward = fx * dx + fz * dz >= 0;
  const d = forward ? k * len : (1 - k) * len;
  if (len - d < 1.5) return false; // already at the end
  s.zip = forward
    ? { ax: a.x, ay: a.y, az: a.z, bx: b.x, by: b.y, bz: b.z, d, len }
    : { ax: b.x, ay: b.y, az: b.z, bx: a.x, by: a.y, bz: a.z, d, len };
  s.ladder = false;
  s.mantle = null;
  s.stance = Stance.Stand;
  s.height = STAND_HEIGHT;
  s.onGround = false;
  return true;
}

function stepZip(s: MoveState, inp: MoveInput, dt: number, world: CollisionWorld, crouchPressed: boolean): number {
  const z = s.zip!;
  const ux = (z.bx - z.ax) / z.len, uy = (z.by - z.ay) / z.len, uz = (z.bz - z.az) / z.len;
  // gravity helps on the way down, slows the way up (but never stalls)
  const speed = clamp(ZIP_SPEED - uy * 6, 7, 18);
  z.d += speed * dt;
  const done = z.d >= z.len - 0.6 || crouchPressed;
  const nx = z.ax + ux * z.d, ny = z.ay + uy * z.d - ZIP_HANG, nz = z.az + uz * z.d;
  // anything solid in the way ends the ride where we are
  const blocked = !fits(world, nx, ny, nz, STAND_HEIGHT);
  if (!blocked) {
    s.pos.x = nx;
    s.pos.y = ny;
    s.pos.z = nz;
  }
  s.vel.x = ux * speed;
  s.vel.y = uy * speed;
  s.vel.z = uz * speed;
  if (done || blocked) {
    s.zip = null;
    s.vel.y = Math.max(0, s.vel.y);
    s.vel.x *= 0.6;
    s.vel.z *= 0.6;
  }
  s.airTime = 0;
  s.onGround = false;
  void inp;
  return MoveEvent.None;
}

/** What moves at the end of a climb: there one arrives with it. */
function moverUnder(world: CollisionWorld, m: MantleState): number {
  for (const b of world.query(m.toX - 0.1, m.toY - 0.1, m.toZ - 0.1, m.toX + 0.1, m.toY + 0.02, m.toZ + 0.1)) if (b.mover !== undefined) return b.mover;
  return -1;
}

/** Over the hip in a breath, up a wall as fast as somebody pulls themselves up who is good at it (s). */
const climbTime = (rise: number): number => 0.3 + Math.min(rise, ONE_HAND) * 0.13 + Math.max(0, rise - ONE_HAND) * 0.3;

/** Ledge detection for mantling and vaulting. */
function tryMantle(s: MoveState, world: CollisionWorld, fx: number, fz: number, fromGround: boolean): MantleState | null {
  const r = PLAYER_RADIUS;
  // There must be something blocking directly in front at knee/chest height.
  const probe = r + 0.45;
  const px = s.pos.x + fx * probe, pz = s.pos.z + fz * probe;
  const climb = world.query(px - 0.1, s.pos.y + 0.2, pz - 0.1, px + 0.1, s.pos.y + 2.0, pz + 0.1).some((b) => (b.flags & BoxFlag.CLIMBABLE) !== 0);
  const maxRise = climb ? 3.2 : fromGround ? 2.2 : 1.7;
  const minRise = fromGround ? 0.55 : 0.25;
  const top = world.groundHeight(px, pz, s.pos.y + maxRise + 0.05, maxRise + 0.05, 0.12);
  if (top === null) return null;
  const rise = top - s.pos.y;
  if (rise < minRise || rise > maxRise) return null;
  // blocked in front (i.e. this really is an obstacle, not a slope we can walk)
  if (!world.overlaps(px - 0.1, s.pos.y + 0.05, pz - 0.1, px + 0.1, top - 0.02, pz + 0.1)) return null;
  // headroom above our current position up to ledge height
  if (!fits(world, s.pos.x, s.pos.y, s.pos.z, Math.max(s.height, rise + 0.9))) return null;

  const wall = world.raycast({ x: s.pos.x, y: top - 0.05, z: s.pos.z }, { x: fx, y: 0, z: fz }, probe + 0.1), near = wall ? Math.max(0, wall.t - r - 0.02) : 0;

  // Vault: thin obstacle up to 1.3m with free floor on the far side at similar height.
  if (rise <= 1.3) {
    for (const d of [1.35, 1.75]) {
      const vx = s.pos.x + fx * (r + d), vz = s.pos.z + fz * (r + d);
      const floor = world.groundHeight(vx, vz, s.pos.y + 0.6, 1.5, 0.2);
      if (floor !== null && Math.abs(floor - s.pos.y) < 0.6 && fits(world, vx, floor + 0.01, vz, STAND_HEIGHT)) {
        // clear path over the top?
        const midx = s.pos.x + fx * (r + d * 0.5), midz = s.pos.z + fz * (r + d * 0.5);
        if (!fits(world, midx, top + 0.02, midz, 0.9)) break;
        return { t: 0, dur: 0.46, fromX: s.pos.x, fromY: s.pos.y, fromZ: s.pos.z, toX: vx, toY: floor + 0.001, toZ: vz, topY: top, vault: true, both: false, fromEye: s.eye, near: near / (r + d) };
      }
    }
  }
  // Mantle onto the ledge
  const tx = s.pos.x + fx * (r + 0.55), tz = s.pos.z + fz * (r + 0.55);
  if (!fits(world, tx, top + 0.01, tz, CROUCH_HEIGHT)) return null;
  return { t: 0, dur: climbTime(rise), fromX: s.pos.x, fromY: s.pos.y, fromZ: s.pos.z, toX: tx, toY: top + 0.001, toZ: tz, topY: top, vault: false, both: rise > ONE_HAND, fromEye: s.eye, near: near / (r + 0.55) };
}

/**
 * Which way to push while holding a ladder to climb by `dy` metres: into the wall to go up,
 * away from it to go down. Null when not on a ladder or already level. Bots and the route
 * walker use it so a ladder node straight below (no horizontal offset) is still reached.
 */
export function ladderPush(world: CollisionWorld, s: MoveState, dy: number): { x: number; z: number } | null {
  if (!s.ladder || Math.abs(dy) < 0.3) return null;
  const lad = world.volumeAt('ladder', s.pos.x, s.pos.y, s.pos.z, PLAYER_RADIUS, 0.2);
  if (!lad || !lad.normal) return null;
  const k = dy > 0 ? -1 : 1;
  return { x: lad.normal.x * k, z: lad.normal.z * k };
}
