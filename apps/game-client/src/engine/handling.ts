/**
 * How a weapon moves in the hands. One model for everything that acts on it: turning, starting and stopping, steps,
 * jumps and landings, breath, recoil, exhaustion, stress and cold. All of it comes from one description of the weapon,
 * what it weighs, how long it is and where its weight sits, so a pistol snaps round, a rifle follows and a long
 * heavy one swings after, and a suppressor on the muzzle can be felt.
 *
 * Numbers only, no engine and no clock of its own: tests/unit/handling.test.ts plays the same movements at 5 and at
 * 144 pictures a second and has to end up in the same place.
 *
 * What comes out is shown, with one exception: where the sights point while aiming (`line`). The shot goes there, so
 * what the sights say is always the truth.
 *
 * Signs as in the engine: yaw + is right, pitch + is down, roll + lifts the right side; x right, y up, z ahead; metres.
 */
import { strainOf, type WeaponBuild, type WeaponClass, type WeaponDef } from '@frontline/game-core';
import { Spring } from '../core/spring';

const TAU = Math.PI * 2, DEG = Math.PI / 180;
const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);
const mix = (a: number, b: number, k: number): number => a + (b - a) * k;
/** Follows its input and never gets past ±max, without a corner. */
export const soft = (v: number, max: number): number => max * Math.tanh(v / max);
const ease = (k: number): number => k * k * (3 - 2 * k);

/** What a build feels like. Everything is measured against the KV-7, which is 1. */
export interface Feel {
  /** How hard it is to turn: the arms and the weapon together, about the grip. */
  heavy: number;
  /** How often a second it swings when it is turned, and how soon that dies away. */
  turnHz: number;
  damping: number;
  /** Seconds the muzzle stays behind a turn. */
  lag: number;
  /** How often a second the whole weapon swings when the body starts or stops. */
  moveHz: number;
  /** The share of the body's changes of speed that gets through to it. */
  loose: number;
  /** How far ahead of the hand its weight pulls. */
  nose: number;
  /** From the point it turns about (the shoulder, or both shoulders for a pistol) to the hand, m. */
  arm: number;
}

/** Forearms and hands move along with every weapon (kg m²). */
const ARMS = 0.25;
const inertia = (b: WeaponBuild): number => b.mass * ((b.length * b.length) / 12 + b.balance * b.balance) + ARMS;
/** The KV-7, bare. */
const ONE = 0.54;

export function feelOf(b: WeaponBuild): Feel {
  const heavy = (inertia(b) / ONE) ** 0.42, load = ((b.mass + 5) / 8.7) ** 0.5;
  return {
    heavy,
    turnHz: 2.75 / heavy,
    damping: clamp(0.55 - 0.09 * Math.log2(heavy) + (b.stock ? 0 : 0.06), 0.44, 0.74),
    lag: 0.024 * heavy ** 0.6,
    moveHz: 3.05 / load,
    loose: 0.15 * load * (b.stock ? 1 : 1.15),
    nose: clamp(b.balance / 0.14, 0.25, 2.2) ** 0.4,
    arm: b.stock ? 0.27 : 0.46,
  };
}

/** What a shot does to the weapon, by class, before `recoil.visualKick`: back (m), up, sideways and over (rad), how fast it returns, and how far a long burst pushes the shoulder. */
interface Kick {
  back: number;
  up: number;
  side: number;
  roll: number;
  hz: number;
  damping: number;
  push: number;
}
const KICK: Record<WeaponClass, Kick> = {
  BLADE: { back: 0, up: 0, side: 0, roll: 0, hz: 5, damping: 0.6, push: 0 },
  PISTOL: { back: 0.014, up: 5.4 * DEG, side: 0.9 * DEG, roll: 1.8 * DEG, hz: 4.8, damping: 0.58, push: 0.002 },
  SMG: { back: 0.019, up: 2.1 * DEG, side: 0.8 * DEG, roll: 1.6 * DEG, hz: 9, damping: 0.5, push: 0.006 },
  AR: { back: 0.021, up: 2 * DEG, side: 0.55 * DEG, roll: 1.4 * DEG, hz: 7.4, damping: 0.52, push: 0.01 },
  DMR: { back: 0.0165, up: 1.6 * DEG, side: 0.35 * DEG, roll: 1 * DEG, hz: 5.2, damping: 0.56, push: 0.012 },
  LMG: { back: 0.016, up: 1.1 * DEG, side: 0.7 * DEG, roll: 1.2 * DEG, hz: 6.4, damping: 0.5, push: 0.014 },
  SHOTGUN: { back: 0.02, up: 2.7 * DEG, side: 0.5 * DEG, roll: 1 * DEG, hz: 3.5, damping: 0.62, push: 0.012 },
  SNIPER: { back: 0.019, up: 1.7 * DEG, side: 0.3 * DEG, roll: 0.7 * DEG, hz: 2.9, damping: 0.66, push: 0.016 },
};

/** How far aimed sights may be off the middle of the picture through turning, walking and firing (rad). Breath comes on top. */
export const AIM_SWAY = 0.0075;

export interface HandlingInput {
  dt: number;
  /** How far the player turned the view in this picture: right and down (rad). The kick of the weapon is not part of it. */
  turnYaw: number;
  turnPitch: number;
  /** Speed of the eye in view directions (m/s). */
  right: number;
  up: number;
  ahead: number;
  /** Footsteps travelled; whole numbers are the moments a foot lands, even ones the right foot. */
  step: number;
  onGround: boolean;
  sprinting: boolean;
  /** 0 standing, 1 crouched, 2 sliding, 3 lying. */
  stance: number;
  /** 0 at the hip, 1 aimed, eased. */
  aim: number;
  /** The player's setting for sway, 0..1. The breath in aimed sights is not touched by it: it moves the shot. */
  scale: number;
  /** 0..1: the breath is held. */
  steady?: number;
  /** 0..1 each: out of breath, under pressure, cold. */
  effort?: number;
  stress?: number;
  cold?: number;
}

/** Smooth, never repeating wander between about -1 and 1: three waves that have no common period. */
const wander = (t: number, a: number, b: number, c: number): number => (Math.sin(t * a) + 0.62 * Math.sin(t * b + 1.7) + 0.45 * Math.sin(t * c + 4.1)) / 1.55;

/** In, a moment full, out, a moment empty. */
export function breath(phase: number): number {
  const p = phase - Math.floor(phase);
  return p < 0.36 ? ease(p / 0.36) : p < 0.44 ? 1 : p < 0.84 ? 1 - ease((p - 0.44) / 0.4) : 0;
}

/** No two steps are quite the same. */
const uneven = (n: number): number => {
  const s = Math.sin(n * 127.1 + 11.7) * 43758.5453;
  return 0.87 + 0.26 * (s - Math.floor(s));
};

/** Aim that wanders by itself, standing (rad): what the hands and the breath do to the sights. */
const HAND = 0.085 * DEG;
/** Legs and trunk give: a start, a jump or a landing reaches the arms over this time (s), not as a blow. */
const GIVE = 0.03;

export class Handling {
  feel: Feel = feelOf({ mass: 3.7, length: 0.84, reach: 0.58, balance: 0.14, stock: true });
  private kick: Kick = KICK.AR;
  private kickK = 1;
  // turning
  private lagY = new Spring(2.7, 0.55);
  private lagP = new Spring(2.7, 0.55);
  // starting, stopping, falling: the weapon as a whole, and its muzzle
  private sx = new Spring(3, 0.6);
  private sy = new Spring(3, 0.6);
  private sz = new Spring(3, 0.6);
  private wy = new Spring(3, 0.5);
  private wp = new Spring(3, 0.5);
  private wr = new Spring(3, 0.5);
  // the shot: quick, and the slow push behind it
  private kz = new Spring(8, 0.5);
  private kp = new Spring(8, 0.5);
  private ky = new Spring(6, 0.55);
  private kr = new Spring(6, 0.5);
  private pz = new Spring(1.6, 0.9);
  private t = 0;
  /** How far the slow wandering of the hands has come: it hurries under pressure. */
  private drift = 0;
  private lungs = 0.6;
  private gait = 0;
  private crawl = 0;
  private run = 0;
  /** The body's speed as the arms have felt it so far. */
  private feltR = NaN;
  private feltU = 0;
  private feltF = 0;
  private lean = 0;

  // ---- what comes out
  /** At the hip: shift of the hands (m) and turn of the weapon (rad). */
  x = 0;
  y = 0;
  z = 0;
  yaw = 0;
  pitch = 0;
  roll = 0;
  /** Where the sights point while aiming, against the middle of the picture (rad). */
  readonly line = { yaw: 0, pitch: 0 };
  /** Aimed: how far it leans, how far it comes back towards the eye (m). */
  cant = 0;
  back = 0;
  /** What the head feels of a shot (rad). */
  readonly head = { pitch: 0, yaw: 0, roll: 0 };
  /** Breaths drawn so far; whole numbers: one begins (in up to about 0.4, then out). */
  get breaths(): number {
    return this.lungs;
  }
  /** 0 standing still .. 1 at full stride. */
  get stride(): number {
    return this.gait;
  }

  /** Takes up a weapon. Its own swing stays as it is: the hands do not stop because something else lies in them. */
  take(def: Pick<WeaponDef, 'build' | 'class' | 'recoil'>): void {
    const f = (this.feel = feelOf(def.build)), k = (this.kick = KICK[def.class]);
    this.kickK = def.recoil.visualKick;
    for (const s of [this.lagY, this.lagP]) [s.hz, s.damping] = [f.turnHz, f.damping];
    for (const s of [this.sx, this.sy, this.sz]) [s.hz, s.damping] = [f.moveHz, clamp(f.damping + 0.06, 0.5, 0.75)];
    for (const s of [this.wy, this.wp, this.wr]) [s.hz, s.damping] = [f.turnHz * 1.2, clamp(f.damping - 0.05, 0.42, 0.7)];
    for (const s of [this.kz, this.kp]) [s.hz, s.damping] = [k.hz, k.damping];
    for (const s of [this.ky, this.kr]) [s.hz, s.damping] = [k.hz * 0.8, k.damping];
  }

  /** After a respawn or a jump of the camera: everything comes to rest. */
  rest(): void {
    for (const s of [this.lagY, this.lagP, this.sx, this.sy, this.sz, this.wy, this.wp, this.wr, this.kz, this.kp, this.ky, this.kr, this.pz]) s.still();
    this.feltR = NaN;
    this.gait = this.crawl = this.run = this.lean = 0;
  }

  /** A shot. `side` -1..1: which way this one throws it. */
  fire(side: number): void {
    const k = this.kick, m = this.kickK;
    // a push of this strength swings the spring out by exactly the wanted way
    const hit = (s: Spring, way: number): void => {
      const z = s.damping, q = Math.sqrt(1 - z * z);
      s.v += way * TAU * s.hz * Math.exp((z / q) * Math.acos(z));
    };
    hit(this.kz, k.back * m);
    hit(this.kp, -k.up * m);
    hit(this.ky, k.side * m * side);
    hit(this.kr, -k.roll * m * side);
    this.pz.v += k.push * m * 5;
  }

  /** Something shakes the holder: a hit, a blast close by, a magazine driven home (rad/s), `late` seconds into the picture that comes next. */
  jolt(yaw: number, pitch: number, roll: number, late = 0): void {
    this.wy.push(yaw, late);
    this.wp.push(pitch, late);
    this.wr.push(roll, late);
  }

  update(i: HandlingInput): void {
    const dt = clamp(i.dt, 0, 0.25);
    if (dt <= 0) return;
    const f = this.feel, aim = clamp(i.aim, 0, 1), hip = 1 - aim, S = i.scale;
    const body = strainOf({ effort: i.effort ?? 0, stress: i.stress ?? 0, cold: i.cold ?? 0 }), steady = i.steady ?? 0;
    this.t += dt;

    // ---- turning: the muzzle stays behind, swings past when the turn ends. In the shoulder and at the eye it follows at once
    const stiff = 1 + 1.1 * aim, lag = f.lag * (1 - 0.9 * aim);
    this.lagY.hz = this.lagP.hz = f.turnHz * stiff;
    const rate = (d: number): number => soft(d / dt, 6.5);
    const ty = rate(i.turnYaw), tp = rate(i.turnPitch);
    this.lagY.step(dt, -ty * lag);
    this.lagP.step(dt, -tp * lag * 0.85);

    // ---- the body starts, stops, jumps, drops: the weapon wants to stay where it was
    if (!Number.isFinite(this.feltR)) [this.feltR, this.feltU, this.feltF] = [i.right, i.up, i.ahead];
    const through = 1 - Math.exp(-dt / GIVE), step = (now: number, felt: number): number => clamp(now - felt, -16, 16) * through;
    const dR = step(i.right, this.feltR), dU = step(i.up, this.feltU), dF = step(i.ahead, this.feltF), aR = dR / dt, aU = dU / dt, aF = dF / dt;
    this.feltR += dR;
    this.feltU += dU;
    this.feltF += dF;
    const L = f.loose * (1 - 0.72 * aim);
    this.sx.step(dt, 0, -aR * L * 1.15);
    this.sy.step(dt, 0, -aU * L * 0.95);
    this.sz.step(dt, 0, -aF * L);
    const W = f.nose * (1 - 0.8 * aim);
    this.wy.step(dt, 0, -aR * 0.36 * W);
    this.wp.step(dt, 0, (aU * 0.34 - aF * 0.2) * W);
    this.wr.step(dt, 0, -aR * 0.5 * (1 - 0.6 * aim));
    // leaning into a sidestep for as long as it lasts
    this.lean += ((i.onGround ? -i.right * 0.0045 : 0) * (1 - 0.6 * aim) - this.lean) * (1 - Math.exp(-dt * 7 / f.heavy));

    // ---- steps
    const speed = Math.hypot(i.right, i.ahead), going = i.onGround && i.stance !== 2 ? clamp(speed / 5.3, 0, 1.15) : 0;
    this.gait += (going - this.gait) * (1 - Math.exp(-dt * 8));
    this.run += ((i.sprinting ? 1 : 0) - this.run) * (1 - Math.exp(-dt * 6));
    const n = Math.floor(i.step), u = i.step - n, even = mix(uneven(n), uneven(n + 1), ease(u));
    // a heavy weapon answers a step later
    const late = 0.05 + 0.045 * f.heavy, a = TAU * (i.step - late), b = Math.PI * (i.step - late * 0.8), run = this.run;
    const low = i.stance === 3 ? 0 : i.stance === 1 ? 0.75 : 1, G = this.gait * low * even * (0.86 + 0.14 * f.heavy);
    const drop = Math.cos(a) + 0.24 * Math.cos(2 * a - 0.7), side = Math.cos(b) + 0.07 * Math.cos(3 * b);
    // on the elbows: with every pull the body leans over the one that stays, and the weapon goes on ahead
    this.crawl += ((i.stance === 3 && i.onGround ? clamp(speed, 0, 1) : 0) - this.crawl) * (1 - Math.exp(-dt * 6));
    const C = this.crawl * even;
    const bobX = side * (mix(0.0095, 0.028, run) * G + 0.011 * C), bobY = -drop * mix(0.0066, 0.0145, run) * G + Math.cos(a - 1.2) * 0.0055 * C, bobZ = Math.cos(a - 0.3) * 0.009 * C;
    const bobYaw = Math.cos(b - 0.55) * (mix(0.95, 3.1, run) * G - 1.9 * C) * DEG, bobPitch = Math.cos(a - 0.6) * (mix(0.62, 1.7, run) * G + 0.85 * C) * DEG;
    const bobRoll = -Math.cos(b - 0.8) * (mix(1.1, 4, run) * G + 3 * C) * DEG;

    // ---- breath and hands
    this.lungs += dt * body.rate * (1 - 0.92 * steady);
    this.drift += dt * (1 + 0.5 * (i.stress ?? 0));
    const air = breath(this.lungs) - 0.45, deep = body.deep, idle = 1 - 0.55 * Math.min(1, this.gait), slow = this.drift;
    const nY = wander(slow, 0.83, 1.31, 2.27), nP = wander(slow + 40, 0.71, 1.49, 2.53), nR = wander(slow + 90, 0.53, 0.97, 1.61);
    // muscles tremble at eight to eleven beats a second
    const shiver = body.tremor * (1 - 0.6 * steady), tremY = Math.sin(this.t * 58) * Math.sin(this.t * 7.3 + 1), tremP = Math.sin(this.t * 67 + 2) * Math.sin(this.t * 6.1);

    // ---- the shot
    const kz = this.kz.step(dt), kp = this.kp.step(dt), ky = this.ky.step(dt), kr = this.kr.step(dt), pz = this.pz.step(dt);

    // ---- at the hip
    const yawS = this.lagY.x + soft(this.wy.x, 7 * DEG), pitchS = this.lagP.x + soft(this.wp.x, 8 * DEG);
    this.yaw = (yawS + bobYaw + nY * 0.75 * DEG * idle) * S + ky + tremY * 2.4 * shiver;
    this.pitch = (pitchS + bobPitch + (nP * 0.45 - air * 0.8 * deep) * DEG * idle) * S + kp + tremP * 2.4 * shiver;
    this.roll = (this.lagY.x * 0.7 + soft(this.wr.x, 9 * DEG) + this.lean + bobRoll + nR * 0.8 * DEG * idle) * S + kr;
    // it turns about the shoulder, so the hands go along
    this.x = (yawS * f.arm * 0.55 + soft(this.sx.x, 0.045) + bobX + nR * 0.0018 * idle) * S + ky * f.arm * 0.5;
    this.y = (-pitchS * f.arm * 0.55 + soft(this.sy.x, 0.05) + bobY + air * 0.0046 * deep * idle) * S - kp * f.arm * 0.35;
    this.z = (soft(this.sz.x, 0.045) + bobZ) * S - kz - pz;

    // ---- aimed: the sights stay in line with the eye and all of it turns about the eye, by a little
    const shown = (v: number): number => AIM_SWAY * Math.tanh(v / AIM_SWAY);
    const hold = HAND * (0.7 + 0.45 * f.heavy) * (i.stance === 3 ? 0.3 : i.stance === 1 ? 0.62 : 1) * body.hand * (1 - 0.88 * steady);
    this.line.yaw = shown((this.lagY.x + this.wy.x * 0.5 + bobYaw * 0.16) * S + ky * 0.16) + hold * nY + tremY * shiver;
    this.line.pitch = shown((this.lagP.x + this.wp.x * 0.5 + bobPitch * 0.2) * S + kp * 0.12) + hold * (nP * 0.75 - air * 0.9 * deep) + tremP * shiver;
    this.cant = (this.lagY.x * 2.2 + soft(this.wr.x, 4 * DEG) + this.lean + bobRoll * 0.3) * S + kr * 0.55;
    this.back = kz * 0.6 + pz * 0.5 - soft(this.sz.x, 0.02) * 0.5 * S;
    this.head.pitch = kp * 0.045;
    this.head.yaw = ky * 0.06;
    this.head.roll = kr * 0.09;
    if (!Number.isFinite(this.yaw + this.pitch + this.x + this.y + this.z)) this.rest();
  }
}

/** Seconds one can hold the breath, and how long it takes to get it back. */
const LUNGS = 4.5, RECOVER = 6;

/** Holding the breath behind a magnifying sight: the hands grow still for a few seconds, then the air has to be let out. */
export class Breath {
  /** 0 empty .. 1 full. */
  air = 1;
  /** 0..1, for the handling of the weapon. */
  steady = 0;
  /** Out of air: it takes a moment before the breath can be held again. */
  spent = false;

  /** `effort`: whoever is out of breath already cannot hold it for long. */
  update(dt: number, want: boolean, effort = 0): void {
    const hold = want && !this.spent;
    this.air = clamp(this.air + (hold ? -dt / (LUNGS * (1 - 0.6 * effort)) : dt / (RECOVER * (1 + effort))), 0, 1);
    if (this.air <= 0) this.spent = true;
    else if (this.air > 0.35) this.spent = false;
    this.steady += ((hold ? 1 : 0) - this.steady) * (1 - Math.exp(-dt * (hold ? 7 : 4)));
  }
}
