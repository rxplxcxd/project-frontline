import { mantleAt, RAISE, Stance, ZIP_HANG, type CollisionWorld, type MantleState, type Volume, type PlayerState, type Vec3 } from '@frontline/game-core';
import { REACH, SHOULDERS, type Grasp, type HandOn, type Place } from '../engine/limbs';
import { BEND } from './cameraMotion';

/** From the weapon to an edge, and back (s). */
const OUT = 0.13, BACK = 0.12;
/** What one sees lags up to three steps behind the rules: by so much earlier everything is where it has to be (s). */
const LEAD = 0.052;
/** So long a hand takes from one hold to the next: over an edge it has hung on, and from rung to rung (s). */
const OVER = 0.13, RUNG = 0.13;
/** The palm lies so far in from the edge, if there is room; the one hand one leaps over with further than two that pull one up (m). */
const IN = [0.14, 0.08, 0] as const, LEAP = [0.27, 0.2, ...IN] as const;
/** So long a hand stays on an edge at least, if it can (s). */
const STAY = 0.14;
/** Hands on a ladder: so far apart from its middle, and between which heights, seen from the eyes, one holds a rung (m). */
const APART = 0.17, HIGHEST = 0.27, LOWEST = -0.3;
/** The rungs of every ladder (`MapBuilder.ladder`): so far apart, and so far before the wall (m). */
const RUNGS = 0.3, OFF_WALL = 0.08;

/** On the way down to the ground, and up from it, the left hand bears the body: from when, how long to get there, and until when (s); and how far before the eyes (m). */
const PLANT = { down: [0.03, 0.2, 0.37, 0.36], up: [0, 0.1, 0.21, 0.2] } as const;

type Side = 'R' | 'L';
const SIDES = ['R', 'L'] as const;
const UP: Vec3 = { x: 0, y: 1, z: 0 };
const add = (a: Vec3, b: Vec3, k = 1): Vec3 => ({ x: a.x + b.x * k, y: a.y + b.y * k, z: a.z + b.z * k });

/** How far the head is bent over the edge after the share `k` of the time it takes to get over it. */
function bent(m: MantleState, k: number): number {
  if (m.topY - m.fromY < 0.75) return 0;
  const s = (a: number, b: number): number => {
    const u = Math.max(0, Math.min(1, (k - a) / (b - a)));
    return u * u * (3 - 2 * u);
  };
  return s(0.05, 0.42) * (1 - s(0.52, 0.96)) * (m.vault ? 0.85 : 1);
}

/** A hand that holds on to the world. */
class Limb implements HandOn {
  at: Place | null = null;
  from: Place | null = null;
  k = 1;
  on = 0;
  private secs = OUT;
  private held = false;

  /** To this place; there within `secs`. */
  go(to: Place, secs: number): void {
    if (this.at === to && this.held) return;
    this.from = this.on > 0.5 ? this.at : null;
    this.k = this.from ? 0 : 1;
    this.at = to;
    this.secs = secs;
    this.held = true;
  }
  let(): void {
    this.held = false;
  }
  get holds(): boolean {
    return this.held;
  }
  /** It has arrived where it was going. */
  get rests(): boolean {
    return this.held && this.on >= 1 && this.k >= 1;
  }
  step(dt: number): void {
    this.k = Math.min(1, this.k + dt / this.secs);
    this.on = Math.max(0, Math.min(1, this.on + (this.held ? dt / (this.from ? OUT : this.secs) : -dt / BACK)));
    if (!this.on && !this.held) this.at = this.from = null;
  }
}

/** What a hand does while the body gets over something: from when on it is where (s). `from`: it leaves the weapon, up to an edge still out of reach. */
interface Deed {
  first: Place;
  from: number;
  on: number;
  then?: Place;
  change: number;
  off: number;
}

/**
 * The hands of whoever climbs: on the edge they get over, on the rungs of a ladder, on the handle under a rope. They take hold of what is really
 * there and stay where they took hold while the body moves, so nothing slides and nothing holds on to air. What the rules do is only read here:
 * how long it takes, and when the weapon may be fired again.
 */
export class Grasps {
  private readonly limbs: Record<Side, Limb> = { R: new Limb(), L: new Limb() };
  private readonly out: Grasp = { R: this.limbs.R, L: this.limbs.L, hang: 0, lower: 0 };
  private over: { m: MantleState; began: number; deeds: Partial<Record<Side, Deed>> } | null = null;
  /** When the weapon has to be up again. */
  private end = 0;
  private hang = 0;
  private lower = 0;
  private wasOn = '';
  /** The hand on the ground: since when, and how it goes. */
  private down: { t: number; way: readonly [number, number, number, number] } | null = null;
  private lay = false;

  /** `swims`: whether one needs both arms to stay above the water. */
  constructor(private readonly world: CollisionWorld, private readonly swims: (m: PlayerState['move']) => boolean = () => false) {}

  reset(): void {
    for (const s of SIDES) Object.assign(this.limbs[s], new Limb());
    this.over = null;
    this.hang = this.lower = this.end = 0;
    this.wasOn = '';
    this.down = null;
    this.lay = false;
  }

  /** Where the edge is one gets over. */
  edge: Vec3 | null = null;

  /** The middle of the bar one hangs on, in the picture just made. */
  bar: Vec3 = { x: 0, y: 0, z: 0 };

  /**
   * What the hands hold in the picture of the moment `now`; `step`: the time the rules have reached, `eye`: where the player looks from.
   * Null: nothing, both are on the weapon.
   */
  at(p: PlayerState, now: number, step: number, eye: Vec3, dt: number): Grasp | null {
    const m = p.move, { R, L } = this.limbs, raise = Math.max(RAISE, p.weapons[p.current]!.def.sprintToFire);
    const on = !p.alive ? '' : m.mantle ? 'over' : m.ladder ? 'ladder' : m.zip ? 'zip' : this.swims(m) ? 'swim' : '';
    const lies = m.stance === Stance.Prone;
    if (lies !== this.lay) {
      this.lay = lies;
      this.down = on ? null : { t: 0, way: lies ? PLANT.down : PLANT.up };
    }
    if (!on && !this.wasOn && !this.down && this.end <= now && !R.on && !L.on) return (this.over = null);
    if (on === 'over' && m.mantle && this.over?.m !== m.mantle) this.over = { m: m.mantle, began: step - m.mantle.t, deeds: this.plan(m.mantle) };
    let hangs = false, lowers = false;
    const o = this.over;
    if (o && (on === 'over' || now < o.began + o.m.dur)) {
      const t = now - o.began;
      this.end = o.began + o.m.dur + (o.m.both ? raise : 0) - LEAD;
      hangs = o.m.both;
      lowers = !hangs;
      for (const s of SIDES) {
        const d = o.deeds[s], l = this.limbs[s];
        if (!d || t >= d.off) l.let();
        else if (d.then && t >= d.change) l.go(d.then, OVER);
        else if (t >= d.from) l.go(d.first, d.on - d.from);
      }
    } else if (on === 'ladder') {
      this.over = null;
      this.end = Infinity;
      hangs = true;
      this.climb(p, eye);
    } else if (on === 'swim') {
      this.over = null;
      this.end = Infinity;
      hangs = true;
      R.let();
      L.let();
    } else if (on === 'zip') {
      this.over = null;
      this.end = Infinity;
      lowers = true;
      this.ride(p, eye);
    } else {
      if (this.end === Infinity) this.end = now + (this.wasOn === 'ladder' || this.wasOn === 'swim' ? raise : BACK + LEAD) - LEAD;
      this.over = null;
      R.let();
      this.plant(p, now, eye, dt);
    }
    this.wasOn = on;
    for (const s of SIDES) this.limbs[s].step(dt);
    // whatever happens: at the moment the rules let it fire, the weapon is up and both hands are on it
    const left = Math.max(0, this.end - now), to = (v: number, want: boolean, up: number, down: number): number => Math.min(Math.max(0, Math.min(1, v + (want ? dt / up : -dt / down))), left / down);
    for (const s of SIDES) this.limbs[s].on = Math.min(this.limbs[s].on, left / BACK);
    this.hang = to(this.hang, hangs, 0.15, Math.min(0.2, raise - LEAD));
    this.lower = to(this.lower, lowers, 0.1, 0.13);
    this.out.hang = this.hang;
    this.out.lower = this.lower;
    return this.out;
  }

  /** The left hand goes down to the ground beside the body, bears it, and comes back; only if it has nothing else to do. */
  private plant(p: PlayerState, now: number, eye: Vec3, dt: number): void {
    const d = this.down, { L } = this.limbs, w = p.weapons[p.current]!, m = p.move;
    // (what fires, aims or loads needs both hands)
    if (!d || w.reloading || p.gear.use || p.gear.ready || p.adsT > 0 || w.triggerHeld || p.equipEnd > now || !m.onGround) {
      this.down = null;
      return L.let();
    }
    const [from, reach, off, ahead] = d.way;
    d.t += dt;
    if (d.t >= off) {
      this.down = null;
      return L.let();
    }
    this.end = Math.max(this.end, now + off - d.t + BACK);
    if (d.t < from || L.holds) return;
    // where the body will be when the hand gets there
    const to = { x: Math.sin(p.yaw), y: 0, z: Math.cos(p.yaw) }, right = { x: to.z, y: 0, z: -to.x }, go = add({ x: eye.x, y: m.pos.y, z: eye.z }, m.vel, reach * 0.7), at = add(add(go, to, ahead), right, -0.24);
    const y = this.world.groundHeight(at.x, at.z, m.pos.y + 0.35, 0.7);
    if (y === null) return void (this.down = null);
    // the fingers point a little outwards
    L.go({ p: { x: at.x, y, z: at.z }, up: UP, to: { x: to.x * 0.86 - right.x * 0.5, y: 0, z: to.z * 0.86 - right.z * 0.5 }, as: 'ledge' }, reach);
  }

  /** How far the head is bent over the edge in the picture of the moment `now` (0..1). */
  nod(p: PlayerState, now: number, step: number): number {
    const m = p.move.mantle ?? (this.over && now < this.over.began + this.over.m.dur ? this.over.m : null);
    if (!m) return 0;
    const began = this.over?.m === m ? this.over.began : step - m.t;
    return bent(m, (now - began) / m.dur);
  }

  /** Where the edge is, and when each hand can reach it. */
  private plan(m: MantleState): Partial<Record<Side, Deed>> {
    const dx = m.toX - m.fromX, dz = m.toZ - m.fromZ, far = Math.hypot(dx, dz) || 1;
    let to: Vec3 = { x: dx / far, y: 0, z: dz / far };
    const from = { x: m.fromX, y: m.topY - 0.05, z: m.fromZ }, hit = this.world.raycast(from, to, 1.3);
    let ahead = hit ? hit.t : 0.4;
    // square to the edge, if that is not too far from the way one goes
    if (hit && Math.abs(hit.normal.y) < 0.4) {
      const n = Math.hypot(hit.normal.x, hit.normal.z), cos = -(hit.normal.x * to.x + hit.normal.z * to.z) / n;
      if (cos > 0.5) {
        to = { x: -hit.normal.x / n, y: 0, z: -hit.normal.z / n };
        ahead *= cos;
      }
    }
    const right = { x: to.z, y: 0, z: -to.x }, mid = add(from, hit ? { x: hit.point.x - from.x, y: 0, z: hit.point.z - from.z } : to, hit ? 1 : ahead);
    this.edge = { x: mid.x, y: m.topY, z: mid.z };
    // the hands lie before the shoulders, as far as there is an edge
    const c = (m.fromX - mid.x) * right.x + (m.fromZ - mid.z) * right.z, out: Partial<Record<Side, Deed>> = {};
    for (const s of SIDES) {
      if (s === 'R' && !m.both) continue;
      const sign = s === 'R' ? 1 : -1;
      for (const wide of [0.21, 0.14, 0.07, 0]) {
        const e = add(mid, right, c * 0.5 + wide * sign), y = (d: number): number | null => this.world.groundHeight(e.x + to.x * d, e.z + to.z * d, m.topY + 0.25, 0.4), h = y(0.05);
        if (h === null || Math.abs(h - m.topY) > 0.12) continue;
        // as far in as there is room, but not so far that it only gets there when it has to leave again
        const all = (m.both ? IN : LEAP).filter((d) => !d || Math.abs((y(d + 0.1) ?? 1e3) - h) < 0.02).map((d) => this.deed(m, s, { x: e.x, y: h, z: e.z }, d, to, right)).filter((d) => !!d), long = (d: Deed): number => d.off - d.on;
        out[s] = all.find((d) => long(d) >= STAY) ?? all.sort((a, b) => long(b) - long(a))[0];
        break;
      }
    }
    return out;
  }

  private deed(m: MantleState, s: Side, p: Vec3, inside: number, to: Vec3, right: Vec3): Deed | undefined {
    const sign = s === 'R' ? 1 : -1, flat = add(p, to, inside), ledge: Place = { p: flat, up: UP, to, as: 'ledge' }, hang: Place = { p, up: UP, to, as: 'hang' };
    let first = -1, last = -1, over = -1;
    for (let i = 0; i <= 50; i++) {
      // the shoulder goes with the head that bends over the edge
      const at = mantleAt(m, i / 50), S = SHOULDERS[s], a = bent(m, i / 50) * BEND, back = S.z * Math.cos(a) + S.y * Math.sin(a), side = S.x * sign;
      const sh = { x: at.x + right.x * side + to.x * back, y: at.y + at.eye + S.y * Math.cos(a) - S.z * Math.sin(a), z: at.z + right.z * side + to.z * back };
      // hanging, the wrist is below the edge; leaning on it, above
      const low = sh.y < p.y - 0.02, w = low ? { x: p.x - to.x * 0.02, y: p.y - 0.11, z: p.z - to.z * 0.02 } : { x: flat.x, y: p.y + 0.03, z: flat.z };
      if (Math.hypot(w.x - sh.x, w.y - sh.y, w.z - sh.z) > REACH - 0.005) continue;
      if (first < 0) first = i / 50;
      last = i / 50;
      if (!low && over < 0) over = i / 50;
    }
    if (first < 0) return undefined;
    const late = s === 'R' ? 0.05 : 0, on = Math.max(OUT * 0.75, (first + 0.02) * m.dur) + (m.both ? late : 0), up = m.dur + (m.both ? 0.03 : -LEAD) - BACK;
    const off = Math.min(up, last * m.dur) - (m.both && s === 'R' ? 0.04 : 0);
    if (off < on + 0.02) return undefined;
    const from = Math.max(0, on - (m.topY - m.fromY - m.fromEye > 0.2 ? 0.34 : OUT)), change = over < 0 ? Infinity : over * m.dur + late - OVER * 0.5;
    if (change > on + 0.03 && change < off - OVER) return { first: hang, from, on, then: ledge, change, off };
    if (change >= off - OVER) return { first: hang, from, on, change: Infinity, off };
    // at once with the palm on it, as soon as it can be reached like that
    const there = Math.max(on, over * m.dur + late);
    return off < there + 0.02 ? undefined : { first: ledge, from: Math.max(0, there - OUT), on: there, change: Infinity, off };
  }

  /** From rung to rung: one hand after the other, always the one that has fallen behind. */
  private climb(p: PlayerState, eye: Vec3): void {
    const m = p.move, l = ladderAt(this.world, m.pos);
    if (!l) return;
    const { volume: lad, out: n, at: plane } = l, to = { x: -n.x, y: 0, z: -n.z }, right = { x: to.z, y: 0, z: -to.x }, down = m.vel.y < -0.1, soon = m.vel.y * RUNG;
    const count = Math.floor((lad.max.y - 0.05 - lad.min.y + 0.01) / RUNGS), y = (i: number): number => lad.min.y + i * RUNGS;
    const near = (h: number, round: (v: number) => number): number => Math.max(1, Math.min(count, round((h - lad.min.y) / RUNGS)));
    const { R, L } = this.limbs;
    for (const s of SIDES) {
      const l = this.limbs[s], other = s === 'R' ? L : R, is = l.holds && l.at ? l.at.p.y - eye.y : NaN, their = other.holds && other.at ? other.at.p.y : NaN;
      const lost = Number.isNaN(is) || is < LOWEST - 0.18 || is > HIGHEST + 0.18, done = down ? is > HIGHEST : is < LOWEST;
      if (!lost && !(done && l.rests && other.rests)) continue;
      if (lost && !Number.isNaN(is) && !l.rests) continue;
      let i = down ? near(eye.y + soon + LOWEST, Math.ceil) : near(eye.y + soon + HIGHEST, Math.floor);
      // never both on the same one
      if (Math.abs(y(i) - their) < 0.01) i = Math.max(1, Math.min(count, i + (down ? 1 : -1)));
      if (l.holds && l.at && Math.abs(l.at.p.y - y(i)) < 0.01) continue;
      l.go({ p: { x: plane.x + right.x * APART * (s === 'R' ? 1 : -1), y: y(i), z: plane.z + right.z * APART * (s === 'R' ? 1 : -1) }, up: UP, to, as: 'rung' }, RUNG);
    }
  }

  /** The left hand on the crossbar under the rope, beside the head; the right one keeps the weapon. */
  private ride(p: PlayerState, eye: Vec3): void {
    const z = p.move.zip!, l = this.limbs.L, len = z.len || 1, d = { x: (z.bx - z.ax) / len, y: 0, z: (z.bz - z.az) / len }, n = Math.hypot(d.x, d.z) || 1, to = { x: d.x / n, y: 0, z: d.z / n };
    // (told from the eyes, so that it moves as evenly as the picture does)
    const at = handle(p, eye, to, -BAR);
    this.bar = handle(p, eye, to);
    if (this.wasOn !== 'zip' || !l.at) {
      l.go({ p: at, up: UP, to, as: 'rung' }, OUT);
      this.limbs.R.let();
    } else Object.assign(l.at.p, at);
  }
}

/** The ladder somebody at `pos` is on: its lowest rung, how far they are apart, the middle of the plane they lie in and which way is out of it. */
export function ladderAt(world: CollisionWorld, pos: Vec3): { volume: Volume; from: number; gap: number; at: Vec3; out: Vec3 } | null {
  const v = world.volumeAt('ladder', pos.x, pos.y, pos.z, 0.34, 0.2), n = v?.normal;
  if (!v || !n) return null;
  const wall = { x: n.x > 0 ? v.min.x : n.x < 0 ? v.max.x : (v.min.x + v.max.x) / 2, z: n.z > 0 ? v.min.z : n.z < 0 ? v.max.z : (v.min.z + v.max.z) / 2 };
  return { volume: v, from: v.min.y, gap: RUNGS, at: { x: wall.x + n.x * OFF_WALL, y: v.min.y, z: wall.z + n.z * OFF_WALL }, out: n };
}

/** The trolley under a rope: so far below it is the crossbar, so far ahead of the eyes of who rides, and so far to each side one holds it (m). */
export const HANDLE = 0.15, AHEAD_OF = 0.2, BAR = 0.15;
/** A point on the crossbar, `side` metres to the right of its middle. `to`: the way one rides, level. */
export function handle(p: { move: Pick<PlayerState['move'], 'eye'> }, eye: Vec3, to: Vec3, side = 0): Vec3 {
  return { x: eye.x + to.x * AHEAD_OF + to.z * side, y: eye.y + ZIP_HANG - HANDLE - p.move.eye, z: eye.z + to.z * AHEAD_OF - to.x * side };
}
