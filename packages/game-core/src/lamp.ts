/**
 * The light on the weapon and the lamp in the hand. Everybody has both on dark maps, they never run out (but in Night Watch), and it is the decision to see and to be seen: whoever shines is
 * seen as if they stood under a lamp, and so is whoever the beam meets. The picture (engine/world/worldLight.ts) draws the same cone.
 */
import type { CollisionWorld } from './world.js';
import type { Match, PlayerInput, PlayerState } from './match.js';
import { isLampWork } from './gear.js';
import { dirFromYawPitch, type Vec3 } from './math.js';
import { BoxFlag } from './world.js';

export const LAMP = {
  /** Half angles (rad) of the bright middle and of the weak rim around it. */
  core: 0.14,
  rim: 0.36,
  /** How far it shows anybody to somebody else (m). */
  range: 45,
  /** Looked into from closer than this and within so many radians, in the dark, it dazzles. */
  dazzle: 15,
  eyes: 0.105,
} as const;

/** The lamp in the hand: a wider, warmer beam that does not reach as far. */
export const HAND_LAMP = { core: 0.21, rim: 0.52, range: 34 } as const;

/** Batteries, only where there are any (Night Watch). */
export const TORCH = {
  /** How long a full one lasts (s), in the hand and on the weapon. */
  lasts: { hand: 360, gun: 240 },
  /** From here on it grows weaker, down to `weak`; an empty one still glows a little: nobody ever stands blind. */
  low: 0.25,
  weak: 0.55,
  rest: 0.26,
  /** Switched off it recovers by this much in a second, up to `most`. */
  recover: 0.002,
  most: 0.2,
  /** Standing at a generator that runs: a full one in so many seconds. */
  charge: 20,
  near: 2.6,
  /** A contact comes loose by a blow of at least so many points, so often, and not again for so long (s). */
  blow: 25,
  chance: 0.35,
  calm: 180,
  /** A blow on the housing: how long, when the hand meets it for the second time, and how often once is enough. */
  knock: { hand: 0.9, gun: 0.6 },
  meets: { hand: 0.52, gun: 0.34 },
  works: 0.7,
  /** A fresh battery: how long, and when it is in. */
  cell: { hand: 2.2, gun: 1.4 },
  sits: 0.72,
} as const;
/** Fresh batteries one can carry. */
export const TORCH_CELLS = 2;

export interface TorchState {
  /** What is left (0 to 1), in the hand's lamp and in the weapon's. */
  hand: number;
  gun: number;
  cells: number;
  /** A contact is loose: it is out until somebody sees to it. */
  fault: boolean;
  faultAt: number;
  /** Blows that did not help. */
  tries: number;
  /** What the running piece of work has done already. */
  done: boolean;
  held: boolean;
  /** How bright it is (0 to 1). */
  glow: number;
}
export const newTorch = (): TorchState => ({ hand: 1, gun: 1, cells: 1, fault: false, faultAt: -999, tries: 0, done: false, held: false, glow: 1 });

/** The lamp is in the hand when no weapon is. Whoever needs both hands has it at their belt: it goes on shining, at the floor. */
export function stowed(p: PlayerState): boolean {
  const m = p.move;
  return !!m.mantle || m.ladder || !!m.zip || !!p.gear.ready || (!!p.gear.use && !isLampWork(p.gear.use.item));
}

/** Whether lamps run down and shake loose here. */
export const batteries = (m: Match): boolean => !!m.horde;

/** One step of the lamps of one player, before anything else their hands do. */
export function stepTorch(m: Match, p: PlayerState, inp: PlayerInput, dt: number): void {
  const t = p.torch, want = !!inp.lamp && !!m.weather?.dark, use = p.gear.use, press = !!inp.lampFix && !t.held;
  t.held = !!inp.lampFix;
  if (!batteries(m) || p.isBot) {
    p.lamp = want;
    t.glow = 1;
    return;
  }
  const k = p.empty ? 'hand' : 'gun';
  if (want && !t.fault) t[k] = Math.max(0, t[k] - dt / TORCH.lasts[k]);
  else if (!want && t[k] < TORCH.most) t[k] = Math.min(TORCH.most, t[k] + TORCH.recover * dt);
  const gen = m.horde!.power ? m.horde!.def.power : null;
  if (gen && Math.hypot(gen.at.x - p.move.pos.x, gen.at.z - p.move.pos.z) < TORCH.near && Math.abs(gen.at.y - p.move.pos.y) < 2) t[k] = Math.min(1, t[k] + dt / TORCH.charge);
  if (use && isLampWork(use.item)) {
    const at = m.time - use.start;
    if (!t.done && use.item === 'knock' && at >= TORCH.meets[k]) {
      t.done = true;
      if (t.tries > 0 || m.rand() < TORCH.works) (t.fault = false), (t.tries = 0), m.events.push({ t: 'torch', id: p.id, k: 'back' });
      else t.tries++;
    }
    if (!t.done && use.item === 'cell' && at >= TORCH.cell[k] * TORCH.sits) {
      t.done = true;
      t.cells--;
      t[k] = 1;
      m.events.push({ t: 'torch', id: p.id, k: 'fresh' });
    }
  } else if (press && !use && !p.gear.ready && !p.move.mantle && !p.move.zip && !p.move.ladder) {
    const job = t.fault ? 'knock' : t[k] < 0.9 && t.cells > 0 ? 'cell' : null;
    if (job) (t.done = false), m.gear.begin(p, job, TORCH[job][k]);
  }
  // (with its cap off it is out)
  p.lamp = want && !t.fault && !(use?.item === 'cell' && !t.done && m.time - use.start > TORCH.cell[k] * 0.26);
  t.glow = t.fault ? 0 : t[k] <= 0 ? TORCH.rest : t[k] < TORCH.low ? TORCH.weak + (1 - TORCH.weak) * (t[k] / TORCH.low) : 1;
}

/** A hard blow: it breaks off what one is doing to a lamp, and may shake a contact loose. Never of itself, and not twice within three minutes. */
export function loosen(m: Match, p: PlayerState, dmg: number): void {
  if (p.gear.use && isLampWork(p.gear.use.item)) m.gear.cancel(p);
  const t = p.torch;
  if (!batteries(m) || p.isBot || !p.lamp || dmg < TORCH.blow || p.hp - dmg <= 25 || m.time - t.faultAt < TORCH.calm || m.rand() > TORCH.chance) return;
  t.fault = true;
  t.faultAt = m.time;
  t.tries = 0;
  m.events.push({ t: 'torch', id: p.id, k: 'fault' });
}

/** How well a beam from there shows somebody at `to` (0–1); walls are not asked. */
export function beamOn(from: Vec3, yaw: number, pitch: number, to: Vec3, lamp: { core: number; rim: number; range: number } = LAMP): number {
  const dx = to.x - from.x, dy = to.y - from.y, dz = to.z - from.z, d = Math.hypot(dx, dy, dz);
  if (d > lamp.range || d < 0.01) return 0;
  const f = dirFromYawPitch(yaw, pitch), a = Math.acos(Math.min(1, (dx * f.x + dy * f.y + dz * f.z) / d));
  if (a > lamp.rim) return 0;
  const near = Math.min(1, 1.35 - d / lamp.range);
  return a < lamp.core ? near : near * 0.35 * (1 - (a - lamp.core) / (lamp.rim - lamp.core));
}

/** Who is lit by a weapon light; remembered for a tenth of a second. */
export class Beams {
  private readonly of = new Map<string, { t: number; v: number }>();

  constructor(private readonly world: CollisionWorld, private readonly eye: (p: PlayerState) => Vec3) {}

  on(o: PlayerState, all: Iterable<PlayerState>, now: number): number {
    if (o.lamp) return 1;
    let m = this.of.get(o.id);
    if (m && now - m.t < 0.1 && now >= m.t) return m.v;
    if (!m) this.of.set(o.id, (m = { t: now, v: 0 }));
    m.t = now;
    m.v = 0;
    const at = { x: o.move.pos.x, y: o.move.pos.y + o.move.height * 0.7, z: o.move.pos.z };
    for (const p of all) {
      if (!p.lamp || p === o || !p.alive || (p.empty && stowed(p))) continue;
      const from = this.eye(p), k = beamOn(from, p.yaw, p.pitch, at, p.empty ? HAND_LAMP : LAMP);
      if (k <= m.v) continue;
      const dx = at.x - from.x, dy = at.y - from.y, dz = at.z - from.z, d = Math.hypot(dx, dy, dz);
      if (!this.world.raycast(from, { x: dx / d, y: dy / d, z: dz / d }, d - 0.2, BoxFlag.SHOOT_THROUGH | BoxFlag.INVISIBLE)) m.v = k;
    }
    return m.v;
  }
}

/** Whether somebody with their eyes there, looking that way, looks into the light of `p`. */
export function dazzles(p: PlayerState, from: Vec3, eye: Vec3): boolean {
  if (!p.lamp || !p.alive || (p.empty && stowed(p))) return false;
  const dx = eye.x - from.x, dy = eye.y - from.y, dz = eye.z - from.z, d = Math.hypot(dx, dy, dz), f = dirFromYawPitch(p.yaw, p.pitch);
  return d < LAMP.dazzle && d > 0.01 && (dx * f.x + dy * f.y + dz * f.z) / d > Math.cos(LAMP.eyes);
}
