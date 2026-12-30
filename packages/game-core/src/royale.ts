/**
 * Battle Royale: a plane over the island, a jump, a parachute, whatever one finds, and a ring that closes until one is left.
 *
 * Everybody begins aboard with a pistol. Where one is drops into four stages: `plane` (the seat goes along with it), `fall`, `glide`
 * under the canopy, `down` like in every other mode. Rounds are carried by calibre and shared by both weapons; a carrier decides how much
 * armour fits, a pack how much of everything. All of it is decided here; what it looks like is the client's (game/royale/).
 */
import { CELLS, goodOf, GOODS, rollGood, sizeOf, type GoodId } from './goods.js';
import type { Poi } from './maps/types.js';
import { MED_IDS, THROW_IDS, type GearId } from './gear.js';
import { clamp, damp, rng, vdist2d, type Vec3 } from './math.js';
import type { Match, PlayerInput, PlayerState } from './match.js';
import { CALIBRES, CALIBRE_IDS, PACKS, PART_ROOM, ROOM, VESTS, better, calibreOf, fits, rarityOf, rollSpot, type Calibre, type Level, type LootItem, type LootWhat } from './loot.js';
import { createMoveState, MoveEvent, type MoveInput } from './movement.js';
import { Lack, newWeapon, type WeaponState } from './reload.js';
import { ATTACHMENTS, WEAPONS, applyAttachments, type AttachmentSlot } from './weapons.js';

export type DropStage = 'plane' | 'fall' | 'glide' | 'down';

export const DROP = {
  /** Height of the plane over the sea, its speed. */
  alt: 430,
  speed: 82,
  /** Falling: down at most so fast flat and head first; forward so fast flat. */
  flat: 46,
  dive: 68,
  track: 27,
  /** Under the canopy: down, slowest and with the nose down; forward, slowest and fastest. */
  sink: [4.6, 9.5] as const,
  glide: [7, 17.5] as const,
  /** It opens by itself at this height over what lies below, and cannot be opened lower. */
  auto: 85,
  least: 24,
  /** Hard feet: whoever comes down faster than this under a canopy, by a brake left out, stumbles (m/s); it never costs health. */
  hard: 8,
} as const;

export interface Flight {
  from: Vec3;
  /** Unit vector over the ground. */
  dir: { x: number; z: number };
  yaw: number;
  /** Time of the match at which it is at `from`; metres it flies in all; the doors are open between these metres. */
  start: number;
  length: number;
  open: number;
  shut: number;
}

export interface Ring {
  x: number;
  z: number;
  r: number;
}

/** Wait, then closing (s), to which radius (m), what it costs outside (health a second) from the start of this step on. */
export const RINGS = [
  { wait: 105, close: 170, r: 980, hurt: 0.5 },
  { wait: 80, close: 105, r: 540, hurt: 1 },
  { wait: 70, close: 65, r: 280, hurt: 2.5 },
  { wait: 55, close: 45, r: 140, hurt: 5 },
  { wait: 40, close: 35, r: 60, hurt: 8 },
  { wait: 25, close: 30, r: 20, hurt: 12 },
  { wait: 15, close: 25, r: 0, hurt: 18 },
] as const;
/** From when on a warning is given that it closes (s before). */
export const RING_WARN = 20;

export interface RingState {
  /** Step of RINGS; -1 before the plane has flown. */
  step: number;
  closing: boolean;
  /** Time of the match at which the wait or the closing is over. */
  until: number;
  /** Where it is, where it came from, where it goes. */
  now: Ring;
  from: Ring;
  next: Ring;
}

/** What somebody has with them besides weapons and gear. */
export interface Bag {
  ammo: Record<Calibre, number>;
  parts: string[];
  /** What is worth something off the island (Salvage, goods.ts). */
  goods: GoodId[];
  vest: 0 | Level;
  pack: 0 | Level;
}

export interface Royal {
  stage: DropStage;
  /** Seat in the plane. */
  seat: number;
  /** Degrees do not matter here: how the body lies in the air, 0 flat to 1 head first; how the canopy leans to the side. */
  dive: number;
  bank: number;
  /** When the canopy opened, when the feet touched the ground. */
  opened: number;
  landed: number;
  bag: Bag;
  /** Small things are taken in passing. */
  auto: boolean;
  /** Seconds since the ring last bit. */
  bite: number;
  /** Place at which one was out; 0 while one is in it. */
  place: number;
  heldTake: boolean;
  /** How often they are stepped, and when that is looked at again. */
  pace: number;
  look: number;
}

/** A crate from the air: it comes down under a canopy and opens where it lands. */
export interface Crate {
  id: number;
  at: { x: number; z: number };
  ground: number;
  /** When it left the plane, when it is down. */
  t0: number;
  down: number;
  open: boolean;
}

export type RoyaleEvent =
  | { t: 'drop_stage'; id: string; to: DropStage }
  | { t: 'ring'; step: number; what: 'next' | 'warn' | 'close' | 'still' }
  /** Somebody took a thing, or it lay down somewhere (`by` empty: it was always there). */
  | { t: 'loot'; id: number; by: string; what: LootWhat; n: number; gone: boolean }
  | { t: 'laid'; item: LootItem }
  | { t: 'crate'; id: number; how: 'away' | 'down' };

/** So near one has to be (m), and so near small things come along by themselves. */
export const REACH = 2.1;
const PASSING = 1.25;
/** Edge of a square of the table that finds things nearby (m). */
const SQUARE = 16;
const CRATE_SINK = 7.5;

const key = (x: number, z: number): number => (Math.floor(x / SQUARE) + 2048) * 4096 + Math.floor(z / SQUARE) + 2048;

export const newBag = (): Bag => ({ ammo: { light: 0, medium: 0, heavy: 0, shell: 0 }, parts: [], goods: [], vest: 0, pack: 0 });

export class Royale {
  readonly flight: Flight;
  readonly ring: RingState;
  readonly of = new Map<string, Royal>();
  readonly items = new Map<number, LootItem>();
  readonly crates: Crate[] = [];
  private readonly grid = new Map<number, LootItem[]>();
  private readonly rnd: () => number;
  private seq = 1;
  private warned = -1;
  private seats = 0;
  /** Where those who have made up their mind want to come down. */
  readonly spots: Vec3[] = [];
  /** How many want to come down at each place of the map, as far as it is known aboard. */
  readonly claimed = new Map<number, number>();
  /** How many began. */
  field = 0;

  /** No plane, no ring, no crates: one is on land from the beginning (raid.ts). */
  readonly grounded: boolean;

  constructor(private readonly m: Match) {
    this.grounded = m.mode.id === 'sv';
    this.rnd = rng(m.cfg.seed ^ 0x5eed);
    this.flight = this.plan();
    this.ring = { step: -1, closing: false, until: this.flight.start + (this.flight.open + 1400) / DROP.speed, now: { x: 0, z: 0, r: 2700 }, from: { x: 0, z: 0, r: 2700 }, next: { x: 0, z: 0, r: 2700 } };
    this.strew();
  }

  // ------------------------------------------------------------------ the plane
  /** A line right over the island, another one every time. */
  private plan(): Flight {
    const b = this.m.map.bounds, a = this.rnd() * Math.PI * 2, dir = { x: Math.sin(a), z: Math.cos(a) }, off = (this.rnd() - 0.5) * 1500;
    const cx = (b.min.x + b.max.x) / 2 + dir.z * off, cz = (b.min.z + b.max.z) / 2 - dir.x * off, half = 2500;
    const from = { x: cx - dir.x * half, y: DROP.alt, z: cz - dir.z * half };
    // the doors open where land comes under it, and shut where it ends
    let open = -1, shut = half * 2 - 500;
    for (let s = 0; s <= half * 2; s += 25) {
      if (!this.land(from.x + dir.x * s, from.z + dir.z * s)) continue;
      if (open < 0) open = s;
      shut = s;
    }
    if (open < 0) open = 500;
    return { from, dir, yaw: a, start: 6, length: half * 2, open: Math.max(0, open - 60), shut: shut - 40 };
  }

  land(x: number, z: number): boolean {
    const t = this.m.map.terrain;
    if (!t) return true;
    const b = this.m.map.bounds;
    if (x < b.min.x + 30 || x > b.max.x - 30 || z < b.min.z + 30 || z > b.max.z - 30) return false;
    return t.heightAt(x, z) > t.waterAt(x, z) + 0.3 && t.heightAt(x, z) > 1;
  }

  /** Metres the plane has flown. */
  flown(t = this.m.time): number {
    return (t - this.flight.start) * DROP.speed;
  }
  planeAt(t = this.m.time): Vec3 {
    const f = this.flight, s = this.flown(t);
    return { x: f.from.x + f.dir.x * s, y: f.from.y, z: f.from.z + f.dir.z * s };
  }
  get doors(): boolean {
    const s = this.flown();
    return s >= this.flight.open && s <= this.flight.shut;
  }

  /** Aboard, instead of at a place on the ground. */
  board(p: PlayerState): void {
    if (this.m.raid) return this.m.raid.board(p);
    const seat = this.seats++;
    this.of.set(p.id, { stage: 'plane', seat, dive: 0, bank: 0, opened: -1, landed: -1, bag: newBag(), auto: p.isBot, bite: 0, place: 0, heldTake: false, pace: 1, look: 0 });
    this.field = Math.max(this.field, this.of.size);
    p.move = createMoveState(this.planeAt());
    p.move.onGround = false;
    p.yaw = this.flight.yaw;
    p.weapons = [newWeapon('p9')];
    p.weapons[0]!.reserve = 0;
    p.current = 0;
    const r = this.of.get(p.id)!;
    for (const k of Object.keys(p.gear.count) as GearId[]) p.gear.count[k] = 0;
    p.gear.count.bandage = 2;
    p.gear.armor = 0;
    this.pour(p, r);
  }

  /** Out of the door, while it is open. */
  private leap(p: PlayerState, r: Royal): void {
    const at = this.planeAt(), side = r.seat % 2 ? 1 : -1, f = this.flight;
    r.stage = 'fall';
    Object.assign(p.move.pos, { x: at.x + f.dir.z * side * 1.2, y: at.y - 3, z: at.z - f.dir.x * side * 1.2 });
    p.move.vel = { x: f.dir.x * DROP.speed * 0.55, y: -4, z: f.dir.z * DROP.speed * 0.55 };
    p.move.onGround = false;
    this.m.events.push({ t: 'drop_stage', id: p.id, to: 'fall' });
  }

  /** Height over what lies below: roofs and masts count. */
  over(pos: Vec3): number {
    return pos.y - (this.m.world.groundHeight(pos.x, pos.z, pos.y, 600, 0.3) ?? 0);
  }

  /** One step in the air. True while the player is not on the ground yet. */
  fly(p: PlayerState, inp: PlayerInput, dt: number): boolean {
    const r = this.of.get(p.id);
    if (!r || r.stage === 'down') return false;
    p.yaw = inp.yaw;
    p.pitch = clamp(inp.pitch, -1.45, 1.45);
    p.adsT = 0;
    const b = p.move, fresh = inp.jump && !b.jumpHeld;
    b.jumpHeld = inp.jump;
    b.landSpeed = 0;
    if (r.stage === 'plane') {
      const s = this.flown();
      Object.assign(b.pos, this.planeAt());
      b.vel = { x: 0, y: 0, z: 0 };
      if ((fresh && this.doors) || s > this.flight.shut) this.leap(p, r);
      return true;
    }
    const fx = Math.sin(p.yaw), fz = Math.cos(p.yaw), len = Math.max(1, Math.hypot(inp.fwd, inp.right)), fwd = inp.fwd / len, right = inp.right / len;
    const high = this.over(b.pos);
    if (r.stage === 'fall') {
      // looking down and pushing forward puts the head first
      const want = fwd > 0.2 ? clamp((-p.pitch - 0.25) / 0.7, 0, 1) : 0;
      r.dive = damp(r.dive, want, 2.4, dt);
      r.bank = damp(r.bank, right, 3, dt);
      const over = DROP.track * (1 - 0.72 * r.dive), down = DROP.flat + (DROP.dive - DROP.flat) * r.dive;
      b.vel.x = damp(b.vel.x, (fx * fwd + fz * right * 0.8) * over, 0.9, dt);
      b.vel.z = damp(b.vel.z, (fz * fwd - fx * right * 0.8) * over, 0.9, dt);
      b.vel.y = damp(b.vel.y, -down, b.vel.y < -down ? 2.2 : 0.42, dt);
      if (high < DROP.auto || (fresh && high > DROP.least)) {
        r.stage = 'glide';
        r.opened = this.m.time;
        r.dive = 0;
        this.m.events.push({ t: 'drop_stage', id: p.id, to: 'glide' });
      }
    } else {
      // the canopy only goes forward: how fast, and how steeply, lies in the hands; it turns after the eyes
      r.dive = damp(r.dive, clamp(fwd, -1, 1), 1.8, dt);
      r.bank = damp(r.bank, right, 2.2, dt);
      const k = (r.dive + 1) / 2, speed = DROP.glide[0] + (DROP.glide[1] - DROP.glide[0]) * (0.35 * (1 - k) * (r.dive > 0 ? 0 : 0) + k), sink = DROP.sink[0] + (DROP.sink[1] - DROP.sink[0]) * k * k + Math.abs(r.bank) * 1.1;
      b.vel.x = damp(b.vel.x, fx * speed + fz * r.bank * 5, 1.5, dt);
      b.vel.z = damp(b.vel.z, fz * speed - fx * r.bank * 5, 1.5, dt);
      b.vel.y = damp(b.vel.y, -sink, 2.6, dt);
      // cut loose: falls again, and can open it again as long as it is high enough; close to the ground one simply drops
      if (fresh && this.m.time - r.opened > 0.8) {
        if (high > DROP.auto + 15) {
          r.stage = 'fall';
          this.m.events.push({ t: 'drop_stage', id: p.id, to: 'fall' });
        } else if (high < 5.5) return this.touch(p, r, false);
      }
    }
    return this.sweep(p, r, dt);
  }

  /** On, as far as nothing is in the way: walls push aside, whatever is under the feet ends it. */
  private sweep(p: PlayerState, r: Royal, dt: number): boolean {
    const b = p.move, w = this.m.world, n = Math.max(1, Math.ceil((Math.hypot(b.vel.x, b.vel.y, b.vel.z) * dt) / 0.6)), h = dt / n;
    for (let i = 0; i < n; i++) {
      const vx = b.vel.x * h, vz = b.vel.z * h, side = Math.hypot(vx, vz);
      if (side > 1e-6) {
        const hit = w.raycast({ x: b.pos.x, y: b.pos.y + 0.9, z: b.pos.z }, { x: vx / side, y: 0, z: vz / side }, side + 0.45);
        if (hit && !(hit.normal.y > 0.7)) {
          // along the wall, a little off it
          const into = b.vel.x * hit.normal.x + b.vel.z * hit.normal.z;
          if (into < 0) (b.vel.x -= hit.normal.x * (into - 1.5)), (b.vel.z -= hit.normal.z * (into - 1.5));
        } else (b.pos.x += vx), (b.pos.z += vz);
      }
      const down = -b.vel.y * h, floor = w.groundHeight(b.pos.x, b.pos.z, b.pos.y + 0.7, down + 1.2, 0.25);
      if (floor !== null && floor >= b.pos.y - down) {
        b.pos.y = floor;
        return this.touch(p, r, true);
      }
      b.pos.y -= down;
      if (b.pos.y < this.m.map.killY + 1) return this.touch(p, r, true);
    }
    return true;
  }

  private touch(p: PlayerState, r: Royal, ground: boolean): false {
    const b = p.move, v = -b.vel.y, at = { ...b.pos }, vel = b.vel;
    p.move = createMoveState(at);
    Object.assign(p.move, { onGround: ground, jumpHeld: true, landSpeed: ground ? Math.min(v, 9) : 0 });
    p.move.vel = { x: vel.x * 0.5, y: ground ? 0 : Math.max(-6, vel.y), z: vel.z * 0.5 };
    r.stage = 'down';
    r.landed = this.m.time;
    p.equipEnd = this.m.time + 0.9;
    this.m.events.push({ t: 'drop_stage', id: p.id, to: 'down' });
    if (ground) this.m.events.push({ t: 'move', id: p.id, ev: MoveEvent.Land, ls: Math.round(Math.min(v, 9) * 10) / 10 });
    this.m.bots.get(p.id)?.onSpawn(this.m, p);
    return false;
  }

  /** Every how many steps somebody without a person behind them is thought through: all of them near a human, a fifth of them far away. */
  pace(p: PlayerState): number {
    const r = this.of.get(p.id);
    if (!r) return 1;
    if (this.m.time >= r.look) {
      r.look = this.m.time + 0.8 + (r.seat % 7) * 0.07;
      let near = Infinity;
      for (const o of this.m.players.values()) if (!o.isBot && (o.alive || !this.eye)) near = Math.min(near, vdist2d(o.move.pos, p.move.pos));
      if (this.eye) near = Math.min(near, vdist2d(this.eye, p.move.pos));
      r.pace = near < 260 ? 1 : near < 600 ? 3 : 5;
    }
    return r.pace;
  }
  /** Where somebody who is out is looking from. */
  eye: Vec3 | null = null;

  /** Everybody left fights it out at once: for somebody who is out and does not want to watch. */
  settle(): void {
    const left = [...this.m.players.values()].filter((p) => p.alive);
    left.sort((a, b) => b.stats.kills + b.hp / 50 - a.stats.kills - a.hp / 50 + (this.rnd() - 0.5) * 6);
    for (let i = left.length - 1; i > 0; i--) (left[i]!.alive = false), (this.of.get(left[i]!.id)!.place = i + 1);
    this.ring.step = Math.max(this.ring.step, 0);
  }

  aloft(id: string): boolean {
    const r = this.of.get(id);
    return !!r && r.stage !== 'down';
  }

  // ------------------------------------------------------------------ the ring
  private tickRing(dt: number): void {
    const z = this.ring, now = this.m.time;
    if (z.step >= RINGS.length) return;
    if (z.step < 0) {
      if (now < z.until) return;
      z.step = 0;
      this.nextRing();
      return;
    }
    const s = RINGS[z.step]!;
    if (!z.closing) {
      if (this.warned !== z.step && now >= z.until - RING_WARN) (this.warned = z.step), this.m.events.push({ t: 'ring', step: z.step, what: 'warn' });
      if (now < z.until) return;
      z.closing = true;
      z.from = { ...z.now };
      z.until += s.close;
      this.m.events.push({ t: 'ring', step: z.step, what: 'close' });
    }
    const k = clamp(1 - (z.until - now) / s.close, 0, 1);
    z.now = { x: z.from.x + (z.next.x - z.from.x) * k, z: z.from.z + (z.next.z - z.from.z) * k, r: z.from.r + (z.next.r - z.from.r) * k };
    if (k < 1) return;
    z.closing = false;
    z.step++;
    if (z.step < RINGS.length) this.nextRing();
    else this.m.events.push({ t: 'ring', step: z.step, what: 'still' });
    void dt;
  }

  /** The next one lies within the one that is, on land, and never quite where one would think. */
  private nextRing(): void {
    const z = this.ring, s = RINGS[z.step]!, first = z.step === 0, b = this.m.map.bounds;
    let best: Ring = { x: z.now.x, z: z.now.z, r: s.r }, most = -1;
    for (let i = 0; i < 24; i++) {
      const a = this.rnd() * Math.PI * 2, far = Math.sqrt(this.rnd()) * (first ? 1 : z.now.r - s.r);
      const x = first ? (b.min.x + b.max.x) / 2 + (this.rnd() - 0.5) * 1700 : z.now.x + Math.sin(a) * far, y = first ? (b.min.z + b.max.z) / 2 + (this.rnd() - 0.5) * 1300 : z.now.z + Math.cos(a) * far;
      if (!this.land(x, y)) continue;
      let dry = 0;
      for (let k = 0; k < 24; k++) {
        const q = k * 2.4, d = s.r * Math.sqrt((k + 0.5) / 24);
        if (this.land(x + Math.sin(q) * d, y + Math.cos(q) * d)) dry++;
      }
      // (good enough is enough: always the driest would be always the same place)
      if (dry > most) (most = dry), (best = { x, z: y, r: s.r });
      if (dry >= 21) break;
    }
    z.next = best;
    z.until = this.m.time + s.wait;
    this.m.events.push({ t: 'ring', step: z.step, what: 'next' });
    if (z.step >= 1 && z.step <= 4) this.sendCrate();
  }

  outside(p: Vec3, z: Ring = this.ring.now): number {
    return Math.max(0, Math.hypot(p.x - z.x, p.z - z.z) - z.r);
  }
  get hurt(): number {
    const s = this.ring.step;
    return s < 0 ? 0 : RINGS[Math.min(s, RINGS.length - 1)]!.hurt;
  }

  // ------------------------------------------------------------------ things
  private strew(): void {
    const { loot, pois } = this.m.map;
    for (const s of loot ?? []) {
      const poi = s.poi >= 0 ? pois?.[s.poi] : undefined, got = this.grounded ? this.salvage(poi?.kind ?? null, s.tier) : rollSpot(poi?.kind ?? null, s.tier, this.rnd);
      this.ringOf(s.pos, got.length).forEach((at, i) => this.lay(got[i]!.what, got[i]!.n, at, true));
    }
  }

  /** On a raid less lies about to fight with, and here and there something worth taking home. */
  private salvage(kind: Poi['kind'] | null, tier: 1 | 2 | 3 | 4): { what: LootWhat; n: number }[] {
    const out = this.rnd() < 0.42 ? rollSpot(kind, tier, this.rnd).slice(0, 2) : [];
    if (this.rnd() < 0.24 + tier * 0.09) out.push({ what: { k: 'good', id: rollGood(kind, tier, this.rnd) }, n: 1 });
    return out;
  }
  /** Several things around a place, new ones. */
  scatter(what: { what: LootWhat; n: number }[], at: Vec3): void {
    this.ringOf(at, what.length).forEach((q, i) => this.lay(what[i]!.what, what[i]!.n, q));
  }

  /** Places for n things around a point, each on firm ground and none behind a wall. */
  private ringOf(at: Vec3, n: number): Vec3[] {
    const out: Vec3[] = [], w = this.m.world, a0 = this.rnd() * 6.28;
    for (let i = 0; i < n; i++) {
      const a = a0 + i * 2.4, d = n === 1 ? 0 : 0.42 + 0.17 * Math.sqrt(i) + (i > 5 ? 0.3 : 0), dir = { x: Math.sin(a), y: 0, z: Math.cos(a) };
      let x = at.x + dir.x * d, z = at.z + dir.z * d;
      if (d && w.raycast({ x: at.x, y: at.y + 0.3, z: at.z }, dir, d + 0.25)) (x = at.x + dir.x * 0.12), (z = at.z + dir.z * 0.12);
      const y = w.groundHeight(x, z, at.y + 0.6, 2.4);
      out.push(y === null || Math.abs(y - at.y) > 1.1 ? { ...at } : { x, y, z });
    }
    return out;
  }

  /** Lays a thing down. */
  lay(what: LootWhat, n: number, at: Vec3, still = false): LootItem {
    const it: LootItem = { id: this.seq++, pos: { ...at }, yaw: this.rnd() * 6.283, what, n, rarity: rarityOf(what), ...(still ? {} : { fresh: true }) }, k = key(at.x, at.z);
    this.items.set(it.id, it);
    let l = this.grid.get(k);
    if (!l) this.grid.set(k, (l = []));
    l.push(it);
    if (!still) this.m.events.push({ t: 'laid', item: it });
    return it;
  }

  private lift(it: LootItem): void {
    if (!this.items.delete(it.id)) return;
    const l = this.grid.get(key(it.pos.x, it.pos.z));
    if (l) l.splice(l.indexOf(it), 1);
  }

  /** Things within `r` metres; the list is only good until the next call. */
  near(at: Vec3, r: number, out: LootItem[] = []): LootItem[] {
    out.length = 0;
    const x1 = Math.floor((at.x + r) / SQUARE), z1 = Math.floor((at.z + r) / SQUARE);
    for (let x = Math.floor((at.x - r) / SQUARE); x <= x1; x++) for (let z = Math.floor((at.z - r) / SQUARE); z <= z1; z++) {
      const l = this.grid.get((x + 2048) * 4096 + z + 2048);
      if (l) for (const i of l) if (Math.hypot(i.pos.x - at.x, i.pos.z - at.z) <= r) out.push(i);
    }
    return out;
  }

  /** The thing a press would take: within reach on this floor, best what one looks at. */
  aimed(p: PlayerState): LootItem | null {
    const e = p.move.pos;
    let best: LootItem | null = null, score = Infinity;
    for (const i of this.near(e, REACH, this.scratch)) {
      if (Math.abs(i.pos.y - e.y) > 1.4) continue;
      const dx = i.pos.x - e.x, dz = i.pos.z - e.z, d = Math.hypot(dx, dz), off = d < 0.35 ? 0 : Math.acos(clamp((dx * Math.sin(p.yaw) + dz * Math.cos(p.yaw)) / d, -1, 1));
      // what one looks straight at comes before all else, then what one has a use for
      const dy = i.pos.y + 0.1 - (e.y + p.move.height - 0.15), far = Math.hypot(d, dy), eyes = Math.acos(clamp((dx * Math.sin(p.yaw) * Math.cos(p.pitch) + dz * Math.cos(p.yaw) * Math.cos(p.pitch) - dy * Math.sin(p.pitch)) / Math.max(far, 0.01), -1, 1));
      const s = d + off * 1.1 + (this.wants(p, i) ? 0 : 3) - (eyes < 0.16 ? 5 : 0);
      if (s < score) (score = s), (best = i);
    }
    return best;
  }
  private readonly scratch: LootItem[] = [];

  room(r: Royal): number {
    return PACKS[r.bag.pack].room;
  }
  cap(r: Royal, id: Exclude<GearId, 'ammo'>): number {
    return Math.floor(ROOM[id] * this.room(r));
  }
  ammoCap(r: Royal, cal: Calibre): number {
    return Math.floor(CALIBRES[cal].cap * this.room(r));
  }
  armorMax(id: string): number {
    const r = this.of.get(id);
    return VESTS[r?.bag.vest ?? 0].armor;
  }

  /** Places left for what is worth something. */
  free(r: Royal): number {
    return CELLS[r.bag.pack] - sizeOf(r.bag.goods);
  }

  /** The slot of the first weapon a part would do something for. */
  private partFor(p: PlayerState, id: string): number {
    const a = ATTACHMENTS[id]!, on = (w: WeaponState | undefined) => !!w && fits(a, w.def) && better(id, w.loadout[a.slot]);
    return on(p.weapons[p.current]) ? p.current : p.weapons.findIndex(on);
  }

  /** Is it of any use to them as they are? */
  wants(p: PlayerState, i: LootItem): boolean {
    const r = this.of.get(p.id);
    if (!r) return false;
    const w = i.what;
    switch (w.k) {
      case 'gun': return (p.weapons.length < 2 && !p.weapons.some((x) => x.id === w.id)) || (!p.weapons.some((x) => x.id === w.id) && p.weapons.some((x) => x.id === 'p9')) || p.weapons.some((x) => x.id === w.id && Object.keys(w.fit).length > Object.keys(x.loadout).length);
      case 'ammo': return r.bag.ammo[w.cal] < this.ammoCap(r, w.cal) && p.weapons.some((x) => calibreOf(x.def) === w.cal);
      case 'gear': return p.gear.count[w.id] < this.cap(r, w.id);
      case 'part': return this.partFor(p, w.id) >= 0;
      case 'vest': return w.lv > r.bag.vest;
      case 'pack': return w.lv > r.bag.pack;
      case 'good': return this.free(r) >= GOODS[w.id].size;
    }
  }

  /** Takes a thing up. What it takes the place of is laid down. */
  take(p: PlayerState, i: LootItem): boolean {
    const r = this.of.get(p.id), w = i.what;
    if (!r || !this.items.has(i.id)) return false;
    let n = i.n;
    if (w.k === 'gun') {
      const got = newWeapon(w.id, { [w.id]: w.fit });
      Object.assign(got, { mag: Math.min(w.mag, got.def.magSize), reserve: 0 });
      // the empty hand first, then the pistol, then what is in the hand
      const at = p.weapons.length < 2 ? p.weapons.length : p.weapons[p.current]!.id !== 'p9' && w.id !== 'p9' ? Math.max(p.weapons.findIndex((x) => x.id === 'p9'), -1) : p.current, slot = at < 0 ? p.current : at;
      this.lift(i);
      if (slot < p.weapons.length) this.put(p, r, slot);
      p.weapons[slot] = got;
      if (slot === p.current || p.weapons[p.current]!.id === 'p9') {
        p.weapons[p.current]!.reloading = false;
        p.current = slot;
        p.input.slot = slot;
        p.equipEnd = this.m.time + got.def.equipTime;
        this.m.events.push({ t: 'swap', id: p.id, slot });
      }
      // what is in the bag and fits goes on
      for (const id of [...r.bag.parts]) if (this.mount(p, slot, id)) r.bag.parts.splice(r.bag.parts.indexOf(id), 1);
    } else if (w.k === 'ammo') {
      n = Math.min(n, this.ammoCap(r, w.cal) - r.bag.ammo[w.cal]);
      if (n <= 0) return false;
      r.bag.ammo[w.cal] += n;
    } else if (w.k === 'gear') {
      n = Math.min(n, this.cap(r, w.id) - p.gear.count[w.id]);
      if (n <= 0) return false;
      p.gear.count[w.id] += n;
      p.gear.changedAt = this.m.time;
    } else if (w.k === 'part') {
      const slot = this.partFor(p, w.id);
      if (slot >= 0) {
        const old = p.weapons[slot]!.loadout[ATTACHMENTS[w.id]!.slot];
        this.mount(p, slot, w.id);
        if (old) this.stow(p, r, old);
      } else if (!this.stow(p, r, w.id)) return false;
    } else if (w.k === 'vest') {
      if (r.bag.vest) this.lay({ k: 'vest', lv: r.bag.vest, armor: p.gear.armor }, 1, this.beside(p));
      r.bag.vest = w.lv;
      p.gear.armor = Math.min(VESTS[w.lv].armor, Math.max(p.gear.armor, w.armor ?? 0));
    } else if (w.k === 'good') {
      if (this.free(r) < GOODS[w.id].size) return false;
      r.bag.goods.push(w.id);
    } else {
      if (r.bag.pack) this.lay({ k: 'pack', lv: r.bag.pack }, 1, this.beside(p));
      r.bag.pack = w.lv;
      this.spill(p, r);
    }
    i.n -= n;
    const gone = w.k !== 'ammo' && w.k !== 'gear' ? true : i.n <= 0;
    if (gone) this.lift(i);
    this.pour(p, r);
    this.m.events.push({ t: 'loot', id: i.id, by: p.id, what: w, n, gone });
    return true;
  }

  private beside(p: PlayerState): Vec3 {
    return this.ringOf(this.m.firm(p.move.pos), 2)[1]!;
  }

  /** Puts a weapon down with everything on it. */
  private put(p: PlayerState, r: Royal, slot: number): void {
    const w = p.weapons[slot]!;
    this.lay({ k: 'gun', id: w.id, fit: { ...w.loadout }, mag: w.mag }, 1, this.beside(p));
    void r;
  }

  /** Fits a part to a weapon if it is better than what is there. */
  mount(p: PlayerState, slot: number, id: string, force = false): boolean {
    const a = ATTACHMENTS[id], w = p.weapons[slot];
    if (!a || !w || !fits(a, w.def) || !(force || better(id, w.loadout[a.slot]))) return false;
    this.dress(w, { ...w.loadout, [a.slot]: id });
    return true;
  }
  /** Takes a part off into the bag. */
  strip(p: PlayerState, slot: number, part: AttachmentSlot): void {
    const w = p.weapons[slot], r = this.of.get(p.id), id = w?.loadout[part];
    if (!w || !r || !id) return;
    const fit = { ...w.loadout };
    delete fit[part];
    this.dress(w, fit);
    this.stow(p, r, id);
    this.pour(p, r);
  }
  private dress(w: WeaponState, fit: WeaponState['loadout']): void {
    w.loadout = fit;
    w.def = applyAttachments(WEAPONS[w.id]!, fit);
    w.mag = Math.min(w.mag, w.def.magSize);
  }
  private stow(p: PlayerState, r: Royal, id: string): boolean {
    if (r.bag.parts.length >= PART_ROOM * this.room(r)) return this.lay({ k: 'part', id }, 1, this.beside(p)), false;
    r.bag.parts.push(id);
    return true;
  }

  /** From the bag to a weapon, and what was there into the bag. */
  fit(p: PlayerState, slot: number, id: string): boolean {
    const r = this.of.get(p.id), i = r ? r.bag.parts.indexOf(id) : -1, w = p.weapons[slot], a = ATTACHMENTS[id];
    if (!r || i < 0 || !w || !a || !fits(a, w.def)) return false;
    const old = w.loadout[a.slot];
    r.bag.parts.splice(i, 1);
    this.mount(p, slot, id, true);
    if (old) r.bag.parts.push(old);
    this.pour(p, r);
    return true;
  }

  /** Out of the bag onto the ground. */
  leave(p: PlayerState, what: { k: 'gear'; id: Exclude<GearId, 'ammo'> } | { k: 'ammo'; cal: Calibre } | { k: 'part'; id: string } | { k: 'gun'; slot: number } | { k: 'good'; id: GoodId }, n = 1): void {
    const r = this.of.get(p.id);
    if (!r || r.stage !== 'down' || !p.alive) return;
    if (what.k === 'gun') {
      if (p.weapons.length < 2 || !p.weapons[what.slot]) return;
      this.put(p, r, what.slot);
      p.weapons.splice(what.slot, 1);
      p.current = p.input.slot = 0;
      p.equipEnd = this.m.time + p.weapons[0]!.def.equipTime;
      this.m.events.push({ t: 'swap', id: p.id, slot: 0 });
    } else if (what.k === 'ammo') {
      n = Math.min(n, r.bag.ammo[what.cal]);
      if (n <= 0) return;
      r.bag.ammo[what.cal] -= n;
      this.lay({ k: 'ammo', cal: what.cal }, n, this.beside(p)).by = p.id;
    } else if (what.k === 'good') {
      const i = r.bag.goods.indexOf(what.id);
      if (i < 0) return;
      r.bag.goods.splice(i, 1);
      this.lay({ k: 'good', id: what.id }, 1, this.beside(p)).by = p.id;
    } else if (what.k === 'part') {
      const i = r.bag.parts.indexOf(what.id);
      if (i < 0) return;
      r.bag.parts.splice(i, 1);
      this.lay({ k: 'part', id: what.id }, 1, this.beside(p)).by = p.id;
    } else {
      n = Math.min(n, p.gear.count[what.id]);
      if (n <= 0) return;
      p.gear.count[what.id] -= n;
      this.lay({ k: 'gear', id: what.id }, n, this.beside(p)).by = p.id;
    }
    this.pour(p, r);
  }

  /** With a smaller pack the rest does not fit any more. */
  private spill(p: PlayerState, r: Royal): void {
    // (what is worth least first)
    while (this.free(r) < 0) this.leave(p, { k: 'good', id: [...r.bag.goods].sort((a, b) => goodOf(a).value - goodOf(b).value)[0]! });
    for (const cal of CALIBRE_IDS) {
      const over = r.bag.ammo[cal] - this.ammoCap(r, cal);
      if (over > 0) (r.bag.ammo[cal] -= over), this.lay({ k: 'ammo', cal }, over, this.beside(p));
    }
  }

  /** What each weapon can load from is what the bag has of its rounds. */
  pour(p: PlayerState, r = this.of.get(p.id)): void {
    if (r) for (const w of p.weapons) w.reserve = r.bag.ammo[calibreOf(w.def)];
  }
  /** After a step: what a reload took out of `reserve` is gone from the bag, and so for the other weapon of that calibre. */
  drain(p: PlayerState): void {
    const r = this.of.get(p.id);
    if (!r) return;
    for (const w of p.weapons) {
      const cal = calibreOf(w.def);
      if (w.reserve < r.bag.ammo[cal]) (r.bag.ammo[cal] = Math.max(0, w.reserve)), this.pour(p, r);
    }
  }

  /** Before a step on the ground: a press takes what one looks at, and small things come along in passing. */
  hands(p: PlayerState, inp: MoveInput & { take?: boolean }): void {
    const r = this.of.get(p.id);
    if (!r) return;
    if (inp.take && !r.heldTake && !p.gear.use) {
      const i = this.aimed(p);
      if (i) this.take(p, i);
    }
    r.heldTake = !!inp.take;
    if (r.auto && this.m.time >= this.passing(p.id)) {
      for (const i of this.near(p.move.pos, PASSING, this.along)) if (i.what.k !== 'gun' && i.by !== p.id && Math.abs(i.pos.y - p.move.pos.y) < 1.2 && this.wants(p, i)) {
        this.take(p, i);
        break;
      }
    }
  }
  private readonly along: LootItem[] = [];
  private readonly next_ = new Map<string, number>();
  private passing(id: string): number {
    const t = this.next_.get(id) ?? 0;
    if (this.m.time >= t) this.next_.set(id, this.m.time + 0.18);
    return t;
  }

  /** Whoever falls leaves everything where they lie. */
  fell(v: PlayerState): void {
    const r = this.of.get(v.id);
    if (!r) return;
    r.place = this.left() + 1;
    if (r.stage !== 'down' || v.move.pos.y < this.m.map.killY + 1) return;
    const out: { what: LootWhat; n: number }[] = [];
    v.weapons.forEach((w) => out.push({ what: { k: 'gun', id: w.id, fit: { ...w.loadout }, mag: w.lack === Lack.Mag ? 0 : w.mag }, n: 1 }));
    for (const cal of CALIBRE_IDS) if (r.bag.ammo[cal] > 0) out.push({ what: { k: 'ammo', cal }, n: r.bag.ammo[cal] });
    if (r.bag.vest) out.push({ what: { k: 'vest', lv: r.bag.vest, armor: v.gear.armor }, n: 1 });
    if (r.bag.pack) out.push({ what: { k: 'pack', lv: r.bag.pack }, n: 1 });
    for (const id of [...MED_IDS, 'plate' as const, ...THROW_IDS]) if (v.gear.count[id] > 0) out.push({ what: { k: 'gear', id }, n: v.gear.count[id] });
    for (const id of r.bag.parts) out.push({ what: { k: 'part', id }, n: 1 });
    for (const id of r.bag.goods) out.push({ what: { k: 'good', id }, n: 1 });
    this.ringOf(this.m.firm(v.move.pos), out.length).forEach((at, i) => this.lay(out[i]!.what, out[i]!.n, at));
  }

  left(): number {
    let n = 0;
    for (const p of this.m.players.values()) if (p.alive) n++;
    return n;
  }

  // ------------------------------------------------------------------ crates
  private sendCrate(): void {
    const z = this.ring.next, w = this.m.world;
    for (let i = 0; i < 30; i++) {
      const a = this.rnd() * 6.283, d = Math.sqrt(this.rnd()) * z.r * 0.8, x = z.x + Math.sin(a) * d, y = z.z + Math.cos(a) * d;
      if (!this.land(x, y)) continue;
      const ground = w.groundHeight(x, y, 600, 700, 0.8), t = this.m.map.terrain;
      // on open ground, not on a roof nobody gets onto
      if (ground === null || (t && ground > t.floorAt(x, y) + 0.4)) continue;
      this.crates.push({ id: this.crates.length + 1, at: { x, z: y }, ground, t0: this.m.time + 14, down: this.m.time + 14 + (DROP.alt - 120 - ground) / CRATE_SINK, open: false });
      this.m.events.push({ t: 'crate', id: this.crates.length, how: 'away' });
      return;
    }
  }
  /** Seconds since a crate came down; below nothing while it is in the air. */
  sinceDown(c: Crate): number {
    return this.m.time - c.down;
  }
  /** Height of a crate over the ground it is on its way to; null before it is out of the plane. */
  crateHigh(c: Crate, t = this.m.time): number | null {
    return t < c.t0 ? null : Math.max(0, (c.down - t) * CRATE_SINK);
  }

  // ------------------------------------------------------------------ each step
  private charted = false;
  tick(dt: number): void {
    // (at the very beginning, while everybody sits in the plane)
    if (!this.charted && this.m.navReady) (this.charted = true), void this.m.nav;
    const m = this.m;
    if (this.grounded) return;
    this.tickRing(dt);
    for (const c of this.crates) if (!c.open && m.time >= c.down) {
      c.open = true;
      const got = rollSpot(null, 4, this.rnd, 4);
      got.push({ what: { k: 'vest', lv: 3 }, n: 1 }, { what: { k: 'gear', id: 'plate' }, n: 3 });
      this.ringOf({ x: c.at.x + 1.3, y: c.ground, z: c.at.z }, got.length).forEach((at, i) => this.lay(got[i]!.what, got[i]!.n, at));
      m.events.push({ t: 'crate', id: c.id, how: 'down' });
    }
    if (this.ring.step < 0) return;
    for (const p of m.players.values()) {
      const r = this.of.get(p.id);
      if (!r || !p.alive || r.stage === 'plane' || !this.outside(p.move.pos)) continue;
      if ((r.bite += dt) < 1) continue;
      r.bite -= 1;
      const at = p.move.pos;
      // it goes past armour
      const armor = p.gear.armor;
      p.gear.armor = 0;
      m.applyDamage(p, null, this.hurt, 'torso', 'ring', 0, { x: at.x, y: at.y + 1, z: at.z }, false, false);
      p.gear.armor = armor;
    }
  }

  /** Who is left, once it is decided. */
  last(): PlayerState | null | undefined {
    if (this.grounded || this.field < 2 || this.ring.step < 0) return undefined;
    let one: PlayerState | null = null;
    for (const p of this.m.players.values()) if (p.alive) {
      if (one) return undefined;
      one = p;
    }
    return one;
  }

  /** The best first: whoever is in it, then in the order they were out. */
  order(a: PlayerState, b: PlayerState): number {
    if (this.m.raid) return this.m.raid.order(a, b);
    const pa = a.alive ? 0 : (this.of.get(a.id)?.place ?? 99), pb = b.alive ? 0 : (this.of.get(b.id)?.place ?? 99);
    return pa - pb || b.stats.kills - a.stats.kills;
  }
}

export const nearestTo = (at: Vec3, l: readonly LootItem[]): LootItem | null => l.reduce<LootItem | null>((b, i) => (!b || vdist2d(i.pos, at) < vdist2d(b.pos, at) ? i : b), null);
