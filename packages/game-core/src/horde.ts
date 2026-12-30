/**
 * NIGHT WATCH: one to four people hold a place against rounds of infected (documentation/ZOMBIES_MODE_BIBLE.md; numbers from there).
 *
 * Whoever attacks is no player: an `Infected` has a body that moves like everybody's (stepMovement), health and one intention, and finds
 * its way by one field for all of them (`Field`): from every place of the walking grid the next one towards the nearest player, flooded
 * a few thousand places a step. What stands in openings (boards) is torn down, then climbed through; a door that is paid for stays open.
 *
 * Everything is decided here, once, by whoever owns the match; the seed and what the players do give the same night again.
 */
import { TORCH_CELLS } from './lamp.js';
import { clamp, damp, rng, vdist, vdist2d, wrapAngle, type Vec3 } from './math.js';
import type { HitTarget } from './combat.js';
import type { HitZone } from './weapons.js';
import type { Match, PlayerInput, PlayerState } from './match.js';
import { createMoveState, DEFAULT_TUNING, ladderPush, MoveEvent, PLAYER_RADIUS, Stance, stepMovement, type MoveInput, type MoveState } from './movement.js';
import { LinkType, type NavGrid } from './nav.js';
import { newWeapon, refill } from './reload.js';
import { ATTACHMENTS, applyAttachments, isBlade, WEAPONS } from './weapons.js';
import { BoxFlag, cbox, type Box } from './world.js';
import { Mate } from './mate.js';

const angDiff = (from: number, to: number): number => wrapAngle(to - from);

// ------------------------------------------------------------------ what a map says

export interface NightPlace {
  at: Vec3;
  /** Where somebody looks who stands before it. */
  yaw: number;
}
export interface NightOpening extends NightPlace {
  name: string;
  /** Width, and from which height to which above `at` it is open. */
  w: number;
  sill: number;
  top: number;
}
export interface NightDoor extends NightPlace {
  name: string;
  w: number;
  h: number;
  cost: number;
}
export type PerkId = 'ballast' | 'sea_legs' | 'second_watch' | 'union_card' | 'tapetum' | 'cold_blood';
export interface NightDef {
  name: string;
  /** Where the watch begins. */
  start: NightPlace[];
  /** `yaw` looks out of the room: boards in it, and only infected climb through. */
  openings: NightOpening[];
  doors: NightDoor[];
  /** Shut for good: what else would lead out of the first room. */
  shut: { at: Vec3; yaw: number; w: number; h: number }[];
  guns: (NightPlace & { id: string; cost: number })[];
  perks: (NightPlace & { id: PerkId })[];
  crates: NightPlace[];
  bench: NightPlace;
  power: NightPlace;
  kit: NightPlace;
  /** Where they come out: each a place nobody looks at all the time. */
  holes: Vec3[];
}

// ------------------------------------------------------------------ numbers

export const NIGHT = {
  /** Pause after a round (s), after every fifth, before the first. */
  pause: 18, long: 30, first: 10,
  boards: 5,
  /** One board torn off by one of them, one nailed on by a player (s). */
  tear: 2.3, nail: 0.85,
  climb: 1.35, rise: 1.7,
  /** From the first move of the arm to the blow, and until the next one begins. */
  wind: 0.5, rest: 0.75, reach: 1.25,
  /** At once in the world, at most. */
  most: 80,
  bleed: 40, revive: 4, selfRevive: 6,
  start: 500,
  /** Whoever is the last has this long before it starts to run. */
  last: 60,
  reachHand: 1.55,
} as const;

export type InfectedKind = 'walker' | 'runner' | 'crawler' | 'hull' | 'bell' | 'swollen';
export const INFECTED: Record<InfectedKind, { hp: number; hit: number; name: string; /** Marks for the whole watch. */ prize: number }> = {
  walker: { hp: 1, hit: 20, name: 'Walker', prize: 0 },
  runner: { hp: 0.75, hit: 15, name: 'Runner', prize: 0 },
  crawler: { hp: 0.7, hit: 10, name: 'Crawler', prize: 0 },
  hull: { hp: 1.4, hit: 30, name: 'Hull', prize: 200 },
  bell: { hp: 0.5, hit: 15, name: 'Bellwether', prize: 100 },
  swollen: { hp: 1.2, hit: 20, name: 'Swollen', prize: 0 },
};
/** What a Hull wears takes this share of a hit until it has broken. */
const PLATES = { part: 0.8, hold: 260 } as const;
const BURST = { r: 3.2, hit: 25, others: 400 } as const;

export const PERKS: Record<PerkId, { name: string; cost: number; desc: string }> = {
  ballast: { name: 'Ballast', cost: 2500, desc: 'Half as much health again' },
  sea_legs: { name: 'Sea Legs', cost: 2000, desc: 'Sprint half as long again, no slowing in a crowd' },
  second_watch: { name: 'Second Watch', cost: 1500, desc: 'Revive in half the time; get up by yourself once more' },
  union_card: { name: 'Union Card', cost: 1500, desc: 'Two boards at a time, and they hold twice as long' },
  tapetum: { name: 'Tapetum', cost: 2000, desc: 'See them behind walls within 14 m' },
  cold_blood: { name: 'Cold Blood', cost: 2500, desc: 'The first blow after 5 s without one costs nothing' },
};
export const PERK_MAX = 4;
export const BENCH = [{ cost: 4000, mult: 1.6, name: 'Set' }, { cost: 9000, mult: 2.4, name: 'Tempered' }, { cost: 16000, mult: 3.6, name: "Watchman's" }] as const;
/** A blow by the hand: with a blade, a fist, the butt of a weapon. */
const byHand = (weapon: string): boolean => weapon === 'melee' || weapon === 'fists' || isBlade(weapon);
export const KIT = 300, CRATE = { cost: 900, spin: 4, wait: 9 } as const;

/** How many come in a round, for so many people. */
export const strength = (r: number, players: number): number => Math.round((5 + 2.2 * r) * (1 + 0.55 * (players - 1)));
/** Health of a walker in that round. */
export const toughness = (r: number): number => Math.min(1000, r <= 12 ? 90 + 38 * (r - 1) : (90 + 38 * 11) * 1.03 ** (r - 12));
/** What a round is worth in experience: by rounds, never by bodies. */
export const roundXp = (r: number): number => 40 + 5 * (2 * r - 1);

const SPEED = { walk: 1.6, jog: 3.2, run: 5.4, crawl: 1.35 } as const;

// ------------------------------------------------------------------ state

export type InfectedState = 'rise' | 'walk' | 'tear' | 'climb' | 'swing' | 'reel';
export interface Infected {
  /** Name among those who can be hit. */
  id: string;
  n: number;
  kind: InfectedKind;
  hp: number;
  max: number;
  plates: number;
  move: MoveState;
  yaw: number;
  pace: number;
  state: InfectedState;
  since: number;
  /** Whom it is after. */
  prey: string;
  /** Node it stands on, its opening while it tears or climbs, and which way through. */
  node: number;
  at: number;
  out: boolean;
  struck: boolean;
  nextHit: number;
  /** For whoever draws it: who it is, where it was hit last. */
  look: number;
  /** Until then somebody's bell makes it run. */
  called: number;
  bellAt: number;
  // getting on: where and when it last came a metre further
  from: Vec3;
  moved: number;
  aim: Vec3 | null;
  aimAt: number;
}
export interface Opening {
  def: NightOpening;
  boards: number;
  /** Boards put on by somebody of the union hold longer: work done on the uppermost one so far. */
  work: number;
  strong: boolean;
  inner: number;
  outer: number;
  box: Box;
  busy: number;
}
export interface Watch {
  marks: number;
  earned: number;
  kills: number;
  downs: number;
  revived: number;
  perks: PerkId[];
  /** The blade one came with, and gets back when all else is lost. */
  blade?: string;
  /** Weapon → times it was on the bench. */
  steps: Record<string, number>;
  /** Down until then; 0 on one's feet; -1 gone until the next round. */
  down: number;
  /** Times one can get up alone. */
  alone: number;
  boardPay: number;
  held: boolean;
}
export type NightWork = { k: Station['k'] | 'up' | 'self'; i: number; since: number; secs: number; whom?: string };
export type Station = NightPlace & { k: 'door' | 'board' | 'gun' | 'perk' | 'crate' | 'bench' | 'power' | 'kit'; i: number };
/** What one can do where one stands. */
export interface Offer {
  k: NightWork['k'];
  i: number;
  secs: number;
  cost: number;
  /** Why not, if not. */
  no: '' | 'marks' | 'power' | 'full' | 'have' | 'most' | 'pistol' | 'wait' | 'none';
  what?: string;
  whom?: string;
  at: Vec3;
}
export type Phase = 'pause' | 'live' | 'over';
export type HordeEvent =
  | { t: 'watch'; k: 'round'; n: number; phase: Phase; secs?: number }
  | { t: 'watch'; k: 'inf'; n: number; is: 'rise' | 'swing' | 'tear' | 'climb' | 'bell' | 'burst' | 'plate' | 'moan'; at: Vec3; o?: number }
  | { t: 'watch'; k: 'hit'; a: string; n: number; dmg: number; zone: HitZone; hp: number; at: Vec3; plate?: boolean }
  | { t: 'watch'; k: 'down'; a: string; n: number; w: string; zone: HitZone; at: Vec3; yaw: number; kind: InfectedKind; look: number; push: number }
  | { t: 'watch'; k: 'fell' | 'up' | 'lost' | 'back'; id: string; by?: string }
  | { t: 'watch'; k: 'done'; id: string; what: NightWork['k']; i: number; name?: string }
  | { t: 'watch'; k: 'marks'; id: string; n: number; why: string };

// ------------------------------------------------------------------ the field of ways

const FAR = 1 << 28;
/** From every place the next one towards the nearest goal. Two of them: one is read while the other is worked out. */
class Field {
  next: Int32Array;
  dist: Int32Array;
  private other: { next: Int32Array; dist: Int32Array };
  private start = new Int32Array(1);
  private list = new Int32Array(0);
  private kinds = new Uint8Array(0);
  private from: number[][] | null = null;
  private fromKinds: number[][] = [];
  private read = 0;
  private version = -1;
  private buckets: number[][] = [];
  private d = -1;
  private k = 0;
  ready = false;
  constructor(private readonly nav: NavGrid, private readonly through: (n: number, d: number, relax: (n: number, d: number) => void) => void) {
    this.next = new Int32Array(nav.size);
    this.dist = new Int32Array(nav.size).fill(FAR);
    this.other = { next: new Int32Array(nav.size), dist: new Int32Array(nav.size).fill(FAR) };
  }

  /** Goes on for so many places; `goals` are asked for when it begins anew. */
  step(budget: number, goals: () => number[]): void {
    const { nav } = this;
    if (this.version !== nav.version && !this.from) {
      this.from = Array.from({ length: nav.size }, () => []);
      this.fromKinds = Array.from({ length: nav.size }, () => []);
      this.read = 0;
    }
    if (this.from) {
      // who leads here: asked from the other end, because a drop goes one way only
      const f = this.from, fk = this.fromKinds, end = Math.min(f.length, this.read + budget * 2);
      for (; this.read < end; this.read++) nav.eachLink(this.read, (b, t) => {
        if (t !== LinkType.Swim && f[b]) f[b]!.push(this.read), fk[b]!.push(t);
      });
      if (this.read < f.length) return;
      this.start = new Int32Array(f.length + 1);
      this.list = new Int32Array(f.reduce((a, l) => a + l.length, 0));
      this.kinds = new Uint8Array(this.list.length);
      f.forEach((l, i) => (this.list.set(l, this.start[i]!), this.kinds.set(fk[i]!, this.start[i]!), (this.start[i + 1] = this.start[i]! + l.length)));
      if (this.next.length < f.length) {
        const more = () => ({ next: new Int32Array(f.length), dist: new Int32Array(f.length).fill(FAR) }), a = more();
        a.next.set(this.next);
        a.dist.set(this.dist);
        this.next = a.next;
        this.dist = a.dist;
        this.other = more();
      }
      this.from = null;
      this.fromKinds = [];
      this.version = nav.version;
      this.d = -1;
    }
    const { next, dist } = this.other, B = this.buckets;
    if (this.d < 0) {
      dist.fill(FAR);
      B.length = 0;
      B[0] = goals();
      for (const g of B[0]!) (dist[g] = 0), (next[g] = g);
      this.d = this.k = 0;
    }
    const relax = (a: number, w: number, c: number) => {
      if (w < dist[a]!) (dist[a] = w), (next[a] = c), (B[w] ??= []).push(a);
    };
    while (this.d < B.length) {
      const b = B[this.d];
      if (!b || this.k >= b.length) {
        this.d++;
        this.k = 0;
        continue;
      }
      if (budget-- <= 0) return;
      const c = b[this.k++]!, d = this.d;
      if (dist[c] !== d) continue;
      for (let k = this.start[c]!, e = this.start[c + 1]!; k < e; k++) {
        const a = this.list[k]!, t = this.kinds[k]!;
        if (!nav.alive(a)) continue;
        const up = Math.abs(nav.py[a]! - nav.py[c]!);
        relax(a, d + Math.max(1, Math.round(10 * (Math.hypot(nav.px[a]! - nav.px[c]!, nav.pz[a]! - nav.pz[c]!) + up * 0.5) + (t === LinkType.Jump ? 15 : t === LinkType.Ladder ? 40 * up : 0))), c);
      }
      this.through(c, d, (a, w) => relax(a, w, c));
    }
    this.other = { next: this.next, dist: this.dist };
    this.next = next;
    this.dist = dist;
    this.d = -1;
    this.ready = true;
  }
}

// ------------------------------------------------------------------ the night

export class Horde {
  readonly def: NightDef;
  round = 0;
  phase: Phase = 'pause';
  /** When the phase ends (a pause), or began (a round). */
  until: number;
  readonly all: Infected[] = [];
  readonly of = new Map<string, Watch>();
  readonly openings: Opening[];
  readonly doors: { def: NightDoor; open: boolean; box: Box }[];
  readonly stations: Station[];
  power = false;
  readonly crate = { at: 0, uses: 0, turns: 0, spun: -1, ready: 0, by: '', gun: '', step: 0, fit: {} as Record<string, string> };
  /** Still to come in this round. */
  left = 0;
  readonly work = new Map<string, NightWork>();
  readonly mates = new Map<string, Mate>();
  /** Counted for tests: how often one was put back because it could not get on. */
  stuck = 0;
  private readonly rnd: () => number;
  private readonly field: Field;
  private seq = 0;
  private nextGroup = 0;
  private quiet = 0;
  private readonly cells = new Map<number, Infected[]>();
  private readonly lastHole: number[] = [];
  private readonly used = new Map<string, boolean>();
  private readonly inp: MoveInput = { fwd: 0, right: 0, jump: false, crouch: false, sprint: false, ads: false, yaw: 0, pitch: 0, prone: false };

  constructor(private readonly m: Match, def: NightDef) {
    this.def = def;
    this.rnd = rng((m.cfg.seed ^ 0x6e77) >>> 0);
    this.until = NIGHT.first;
    const slab = (at: Vec3, yaw: number, w: number, y0: number, y1: number, t: number, flags = 0): Box => {
      const along = Math.abs(Math.sin(yaw)) > 0.7;
      return cbox(at.x, at.y + (y0 + y1) / 2, at.z, along ? t : w, y1 - y0, along ? w : t, 'wood', flags);
    };
    // boards stop people, not shots: there are gaps between them
    this.openings = def.openings.map((d) => ({ def: d, boards: NIGHT.boards, work: 0, strong: false, inner: -1, outer: -1, busy: 0, box: slab(d.at, d.yaw, d.w, d.sill, d.top, 0.3, BoxFlag.SHOOT_THROUGH) }));
    this.doors = def.doors.map((d) => ({ def: d, open: false, box: { ...slab(d.at, d.yaw, d.w, 0, d.h, 0.12), mat: 'metal' } }));
    const shut = def.shut.map((d) => ({ ...slab(d.at, d.yaw, d.w, 0, d.h, 0.16), mat: 'metal' as const }));
    // what stands about is in the way like anything else
    const stands = ([[def.perks, 0.6, 1.86, 0.6], [def.crates, 1.2, 0.66, 0.78], [[def.bench], 2.3, 0.94, 0.44], [[def.power], 0.95, 0.95, 1.1], [[def.kit], 0.95, 0.56, 0.5]] as const)
      .flatMap(([list, w, h, t]) => list.map((q) => slab(q.at, q.yaw, w, 0, h, t)));
    for (const b of [...this.openings.map((o) => o.box), ...this.doors.map((d) => d.box), ...shut, ...stands]) {
      m.world.add(b);
      m.nav.touch(b.min, b.max);
    }
    while (!m.nav.refresh(4096));
    const near = (d: NightOpening, k: number) => m.nav.nearest({ x: d.at.x + Math.sin(d.yaw) * k, y: d.at.y, z: d.at.z + Math.cos(d.yaw) * k }, 3);
    for (const o of this.openings) (o.inner = near(o.def, -0.95)), (o.outer = near(o.def, 0.95));
    this.stations = [
      ...this.openings.map((o, i): Station => ({ k: 'board', i, at: { ...o.def.at, y: o.def.at.y + 1.3 }, yaw: o.def.yaw })),
      ...def.doors.map((d, i): Station => ({ k: 'door', i, at: { ...d.at, y: d.at.y + 1.1 }, yaw: d.yaw })),
      ...def.guns.map((d, i): Station => ({ k: 'gun', i, ...lift(d, 1.4) })),
      ...def.perks.map((d, i): Station => ({ k: 'perk', i, ...lift(d, 1.2) })),
      ...def.crates.map((d, i): Station => ({ k: 'crate', i, ...lift(d, 0.7) })),
      { k: 'bench', i: 0, ...lift(def.bench, 1.0) }, { k: 'power', i: 0, ...lift(def.power, 1.3) }, { k: 'kit', i: 0, ...lift(def.kit, 1.1) },
    ];
    this.crate.at = Math.floor(this.rnd() * def.crates.length);
    // (which node leads through which opening: asked for each place the flood passes)
    this.field = new Field(m.nav, (n, d, relax) => {
      for (const o of this.openings) {
        const w = d + 25 + o.boards * 12 + o.busy * 22;
        if (n === o.inner) relax(o.outer, w);
        else if (n === o.outer) relax(o.inner, w);
      }
    });
    while (!this.field.ready) this.field.step(1e6, () => [m.nav.nearest(def.start[0]!.at)]);
  }

  // ---------------------------------------------------------------- people
  board(p: PlayerState): void {
    const s = this.def.start[[...this.m.players.keys()].indexOf(p.id) % this.def.start.length]!;
    p.move = createMoveState({ ...s.at });
    p.move.onGround = true;
    p.yaw = s.yaw;
    const w = this.of.get(p.id);
    if (!w) this.of.set(p.id, { marks: NIGHT.start, earned: 0, kills: 0, downs: 0, revived: 0, perks: [], steps: {}, down: 0, alone: 1, boardPay: 0, held: false });
    else {
      w.down = 0;
      w.marks = Math.floor(w.marks / 20) * 10;
      w.perks = w.perks.slice(0, 1);
      w.steps = {};
      this.m.events.push({ t: 'watch', k: 'back', id: p.id });
    }
    // one comes with a blade and buys the first gun with what the first round pays; the companions have their pistols
    const it = this.of.get(p.id)!;
    it.blade ??= p.weapons.find((x) => isBlade(x.id))?.id ?? 'field';
    p.weapons = [newWeapon(p.isBot ? 'p9' : it.blade)];
    p.weapons[0]!.reserve = p.weapons[0]!.def.magSize * 3;
    p.current = 0;
    p.hp = this.maxHp(p.id);
    if (p.isBot && !this.mates.has(p.id)) this.mates.set(p.id, new Mate(p, this.rnd() * 1e6));
  }
  maxHp(id: string): number {
    return this.of.get(id)?.perks.includes('ballast') ? 150 : 100;
  }
  has(id: string, k: PerkId): boolean {
    return !!this.of.get(id)?.perks.includes(k);
  }
  downed(id: string): boolean {
    return (this.of.get(id)?.down ?? 0) > 0;
  }
  /** The watch, without those who are lost. */
  up(): PlayerState[] {
    return [...this.m.players.values()].filter((p) => p.alive && !this.downed(p.id));
  }
  pay(id: string, n: number, why: string): void {
    const w = this.of.get(id);
    if (!w || n <= 0) return;
    w.marks += n;
    w.earned += n;
    const p = this.m.players.get(id);
    if (p) p.stats.score = w.earned;
    this.m.events.push({ t: 'watch', k: 'marks', id, n, why });
  }

  /** No health left: true if somebody goes down instead of dying. */
  falls(p: PlayerState): boolean {
    const w = this.of.get(p.id);
    if (!w || w.down) return false;
    const secs = this.round >= 15 ? 30 : NIGHT.bleed;
    w.down = this.m.time + secs;
    w.downs++;
    p.hp = 1;
    this.work.delete(p.id);
    const pistol = p.weapons.findIndex((x) => x.def.class === 'PISTOL');
    if (pistol >= 0) p.current = pistol;
    for (const x of p.weapons) x.reloading = false;
    p.equipEnd = this.m.time + 0.5;
    this.m.events.push({ t: 'watch', k: 'fell', id: p.id });
    return true;
  }
  private rise(p: PlayerState, by: string): void {
    const w = this.of.get(p.id)!;
    w.down = 0;
    p.hp = 60;
    p.lastDamageTime = this.m.time - 2;
    p.protectUntil = this.m.time + 1.5;
    if (by !== p.id) {
      const h = this.of.get(by);
      if (h) h.revived++;
      this.pay(by, 100, 'Revived');
    }
    this.m.events.push({ t: 'watch', k: 'up', id: p.id, by });
  }

  /** What is left of an input: somebody who is down crawls and shoots, somebody at work stands and looks. */
  hands(p: PlayerState, inp: PlayerInput): PlayerInput {
    const w = this.of.get(p.id)!, m = this.m, o = this.offer(p), press = !!inp.take && !w.held;
    if (!inp.take) w.held = false;
    let job = this.work.get(p.id);
    const same = job && o && job.k === o.k && job.i === o.i && job.whom === o.whom;
    if (job && (!inp.take || !same || o!.no || inp.fire || inp.melee || inp.throwing)) this.work.delete(p.id), (job = undefined);
    if (!job && press && o && !o.no && !inp.fire && !m.gear.busy(p)) this.work.set(p.id, (job = { k: o.k, i: o.i, since: m.time, secs: o.secs, whom: o.whom }));
    if (job && m.time - job.since >= job.secs) {
      this.work.delete(p.id);
      this.finish(p, job);
      // boards go on one after the other, everything else asks for a new press
      if (job.k !== 'board') w.held = true;
      job = undefined;
    }
    if (w.down) return { ...inp, fwd: job ? 0 : inp.fwd * 0.6, right: job ? 0 : inp.right * 0.6, jump: false, sprint: false, prone: true, crouch: false, ads: false, melee: false, throwing: false, heal: false, equip: false, slot: p.current, take: false };
    if (job) return { ...inp, fwd: 0, right: 0, jump: false, sprint: false, ads: false, reload: false, heal: false, equip: false, slot: p.current };
    return inp;
  }

  /** How much of their pace is left to somebody in the middle of them. */
  slow(p: PlayerState, inp: MoveInput): number {
    if (this.has(p.id, 'sea_legs') || (!inp.fwd && !inp.right)) return 1;
    const s = Math.sin(inp.yaw), c = Math.cos(inp.yaw), x = inp.fwd * s + inp.right * c, z = inp.fwd * c - inp.right * s, l = Math.hypot(x, z) || 1;
    let k = 1;
    for (const i of this.around(p.move.pos, 1)) {
      const dx = i.move.pos.x - p.move.pos.x, dz = i.move.pos.z - p.move.pos.z, d = Math.hypot(dx, dz);
      if (d < 0.85 && d > 0.01 && Math.abs(i.move.pos.y - p.move.pos.y) < 1.4 && (dx * x + dz * z) / (d * l) > 0.35 && i.move.stance !== Stance.Prone) k = Math.min(k, 0.3);
    }
    return k;
  }

  /** What is there to do for this player, right where they stand and look. */
  offer(p: PlayerState): Offer | null {
    const w = this.of.get(p.id), m = this.m;
    if (!w || !p.alive) return null;
    if (w.down) return this.up().length === 0 || !this.helper(p) ? { k: 'self', i: 0, secs: NIGHT.selfRevive, cost: 0, no: w.alone > 0 ? '' : 'none', at: p.move.pos } : null;
    if (!p.move.onGround || p.move.mantle || p.move.zip || p.move.ladder) return null;
    const pos = p.move.pos, s = Math.sin(p.yaw), c = Math.cos(p.yaw);
    for (const o of m.players.values()) if (o !== p && o.alive && this.downed(o.id) && vdist(o.move.pos, pos) < 1.7) {
      return { k: 'up', i: 0, whom: o.id, secs: NIGHT.revive * (this.has(p.id, 'second_watch') ? 0.5 : 1), cost: 0, no: '', at: o.move.pos };
    }
    let best: Station | null = null, far = Infinity;
    for (const q of this.stations) {
      if ((q.k === 'crate' && q.i !== this.crate.at) || (q.k === 'door' && this.doors[q.i]!.open) || (q.k === 'power' && this.power)) continue;
      const dx = q.at.x - pos.x, dz = q.at.z - pos.z, d = Math.hypot(dx, dz);
      if (d > NIGHT.reachHand + (q.k === 'board' ? 0.35 : 0) || d >= far || Math.abs(q.at.y - 1.2 - pos.y) > 1) continue;
      if (d > 0.3 && (dx * s + dz * c) / d < 0.5) continue;
      // (boards are nailed on from inside)
      if (q.k === 'board' && (dx * Math.sin(q.yaw) + dz * Math.cos(q.yaw) < 0 || this.openings[q.i]!.boards >= NIGHT.boards)) continue;
      far = d;
      best = q;
    }
    return best && this.priced(p, w, best);
  }
  private priced(p: PlayerState, w: Watch, q: Station): Offer {
    const o: Offer = { k: q.k, i: q.i, secs: 0.6, cost: 0, no: '', at: q.at }, gun = p.weapons[p.current]!;
    switch (q.k) {
      case 'board':
        o.secs = NIGHT.nail;
        if (this.openings[q.i]!.busy && this.all.some((i) => i.state === 'climb' && i.at === q.i)) o.no = 'wait';
        break;
      case 'door': o.cost = this.doors[q.i]!.def.cost; o.what = this.doors[q.i]!.def.name; o.secs = 0.9; break;
      case 'gun': {
        const g = this.def.guns[q.i]!, own = p.weapons.find((x) => x.id === g.id);
        o.what = g.id;
        o.cost = own ? (w.steps[g.id] ? 2000 : Math.round(g.cost * 0.4 / 10) * 10) : g.cost;
        if (own && own.reserve >= own.def.reserve && own.mag >= own.def.magSize) o.no = 'full';
        break;
      }
      case 'perk': {
        const id = this.def.perks[q.i]!.id;
        o.what = id;
        o.cost = PERKS[id].cost + 500 * w.perks.length;
        o.secs = 2.5;
        o.no = !this.power ? 'power' : w.perks.includes(id) ? 'have' : w.perks.length >= PERK_MAX ? 'most' : '';
        break;
      }
      case 'crate': {
        const c = this.crate;
        if (c.spun >= 0) {
          o.what = this.m.time >= c.ready ? c.gun : '';
          if (this.m.time < c.ready || c.by !== p.id) o.no = 'wait';
        } else o.cost = CRATE.cost;
        break;
      }
      case 'bench': {
        const n = w.steps[gun.id] ?? 0;
        o.what = gun.id;
        o.secs = 3;
        o.cost = BENCH[n]?.cost ?? 0;
        o.no = isBlade(gun.id) ? 'most' : !this.power ? 'power' : n >= BENCH.length ? 'most' : '';
        break;
      }
      case 'power': o.secs = 5; break;
      case 'kit':
        o.cost = KIT;
        if (p.gear.armor >= this.m.armorMax(p.id) && p.gear.count.bandage >= 3 && p.gear.count.frag >= 2 && p.torch.cells >= TORCH_CELLS) o.no = 'full';
        break;
    }
    if (!o.no && w.marks < o.cost) o.no = 'marks';
    return o;
  }
  private helper(p: PlayerState): boolean {
    return this.up().some((o) => o !== p);
  }

  private finish(p: PlayerState, j: NightWork): void {
    const w = this.of.get(p.id)!, m = this.m, o = j.k === 'self' || j.k === 'up' ? null : this.priced(p, w, this.stations.find((q) => q.k === j.k && q.i === j.i)!);
    if (o?.no) return;
    if (o) w.marks -= o.cost;
    let name: string | undefined;
    switch (j.k) {
      case 'self': w.alone--; this.rise(p, p.id); return;
      case 'up': { const v = m.players.get(j.whom!); if (v && this.downed(v.id)) this.rise(v, p.id); return; }
      case 'board': {
        const q = this.openings[j.i]!, union = this.has(p.id, 'union_card'), n = union ? 2 : 1;
        q.boards = Math.min(NIGHT.boards, q.boards + n);
        q.strong = union;
        q.work = 0;
        if (w.boardPay < 80) (w.boardPay += 10), this.pay(p.id, 10, 'Boarded up');
        break;
      }
      case 'door': this.open(j.i); name = o!.what; break;
      case 'gun': this.give(p, o!.what!, 0); name = o!.what; break;
      case 'perk':
        w.perks.push(o!.what as PerkId);
        if (o!.what === 'second_watch') w.alone++;
        if (o!.what === 'ballast') p.hp += 50;
        name = o!.what;
        break;
      case 'crate': {
        const c = this.crate;
        if (c.spun < 0) this.spin(p);
        else {
          this.give(p, c.gun, c.step, c.fit);
          name = c.gun;
          this.shutCrate();
        }
        break;
      }
      case 'bench': {
        const g = p.weapons[p.current]!;
        w.steps[g.id] = (w.steps[g.id] ?? 0) + 1;
        g.reserve = g.def.reserve;
        g.mag = g.def.magSize;
        name = g.id;
        break;
      }
      case 'power':
        this.power = true;
        for (const id of this.of.keys()) this.pay(id, 250, 'Power is back');
        break;
      case 'kit':
        p.gear.armor = m.armorMax(p.id);
        p.gear.count.bandage = Math.max(p.gear.count.bandage, 3);
        p.gear.count.frag = Math.max(p.gear.count.frag, 2);
        p.torch.cells = TORCH_CELLS;
        break;
    }
    m.events.push({ t: 'watch', k: 'done', id: p.id, what: j.k, i: j.i, name });
  }

  open(i: number): void {
    const d = this.doors[i]!;
    if (d.open) return;
    d.open = true;
    this.m.world.take(d.box);
    this.m.nav.touch(d.box.min, d.box.max);
  }

  /** A weapon into the hands: a third takes the place of the one held; what one has already is filled up. */
  give(p: PlayerState, id: string, step: number, fit: Record<string, string> = {}): void {
    const w = this.of.get(p.id)!, own = p.weapons.find((x) => x.id === id);
    if (own) refill(own);
    else {
      const g = newWeapon(id);
      if (Object.keys(fit).length) {
        g.loadout = { ...g.loadout, ...fit };
        g.def = applyAttachments(WEAPONS[id]!, g.loadout);
        g.mag = g.def.magSize;
      }
      // (the blade makes room before a gun does)
      const knife = p.weapons.findIndex((x) => isBlade(x.id)), slot = p.weapons.length < 2 ? p.weapons.length : knife >= 0 ? knife : p.current, old = p.weapons[slot];
      if (old) delete w.steps[old.id];
      p.weapons[slot] = g;
      p.current = slot;
      p.equipEnd = this.m.time + g.def.equipTime;
      this.m.events.push({ t: 'swap', id: p.id, slot });
    }
    if (step > (w.steps[id] ?? 0)) w.steps[id] = step;
  }

  private spin(p: PlayerState): void {
    const c = this.crate, pool = Object.keys(WEAPONS).filter((id) => !p.weapons.some((x) => x.id === id) && id !== c.gun), luck = this.rnd();
    c.gun = pool[Math.floor(this.rnd() * pool.length)]!;
    c.fit = {};
    c.step = luck > 0.94 ? 2 : luck > 0.78 ? 1 : 0;
    if (luck > 0.48) {
      const parts = Object.values(ATTACHMENTS).filter((a) => a.classes.includes(WEAPONS[c.gun]!.class));
      for (let i = 0; i < 2 + c.step && parts.length; i++) {
        const a = parts.splice(Math.floor(this.rnd() * parts.length), 1)[0]!;
        c.fit[a.slot] ??= a.id;
      }
    }
    c.spun = this.m.time;
    c.ready = this.m.time + CRATE.spin;
    c.by = p.id;
    c.uses++;
  }
  private shutCrate(): void {
    const c = this.crate;
    c.spun = -1;
    // after some uses its lamp goes out, and it stands somewhere else
    if (c.uses >= 5 + (c.turns * 3) % 5 && this.def.crates.length > 1) {
      c.uses = 0;
      c.turns++;
      c.at = (c.at + 1 + Math.floor(this.rnd() * (this.def.crates.length - 1))) % this.def.crates.length;
    }
  }

  // ---------------------------------------------------------------- what hits them
  targets(out: HitTarget[], back = 0): void {
    for (const i of this.all) {
      if (i.state === 'rise' && this.m.time - i.since < 0.35) continue;
      const v = i.move.vel, p = i.move.pos;
      out.push({ id: i.id, pos: back ? { x: p.x - v.x * back, y: p.y, z: p.z - v.z * back } : p, height: i.move.height, alive: true, prone: i.move.stance === Stance.Prone ? i.yaw : null });
    }
  }
  get(id: string): Infected | undefined {
    return id.charCodeAt(0) === 126 ? this.all.find((i) => i.id === id) : undefined;
  }
  /** Damage by a player's own hand; true if it went down. */
  harm(i: Infected, by: PlayerState | null, dmg: number, zone: HitZone, weapon: string, from: Vec3): boolean {
    if (i.hp <= 0) return false;
    const m = this.m, w = by ? this.of.get(by.id) : undefined, step = w?.steps[weapon] ?? 0;
    if (step) dmg *= BENCH[step - 1]!.mult;
    const at = { x: i.move.pos.x, y: i.move.pos.y + (zone === 'head' ? i.move.height - 0.15 : zone === 'legs' ? 0.4 : i.move.height * 0.65), z: i.move.pos.z };
    let plate = false;
    if (i.plates > 0 && zone !== 'legs') {
      // plates cover the front; whoever comes round it hits the body
      const f = Math.sin(i.yaw) * (from.x - i.move.pos.x) + Math.cos(i.yaw) * (from.z - i.move.pos.z);
      if (f > 0 || weapon === 'frag') {
        const taken = dmg * PLATES.part;
        i.plates -= taken;
        dmg -= taken;
        plate = true;
        if (i.plates <= 0) m.events.push({ t: 'watch', k: 'inf', n: i.n, is: 'plate', at });
      }
    }
    dmg = Math.max(1, Math.round(dmg));
    i.hp -= dmg;
    if (by) {
      by.stats.damage += Math.min(dmg, i.hp + dmg);
      if (i.hp > 0 && w) this.pay(by.id, 5, 'Hit');
    }
    m.events.push({ t: 'watch', k: 'hit', a: by?.id ?? '', n: i.n, dmg, zone, hp: Math.max(0, i.hp), at, plate });
    if (i.hp > 0) {
      // the knee gives: whoever loses their legs goes on on their hands
      if (zone === 'legs' && i.kind !== 'hull' && i.kind !== 'crawler' && i.hp < i.max * 0.45 && this.rnd() < 0.5) {
        i.kind = i.kind === 'swollen' ? i.kind : 'crawler';
        i.pace = SPEED.crawl;
      }
      if (dmg > i.max * 0.22 && i.state === 'walk' && i.kind !== 'hull' && this.rnd() < 0.6) (i.state = 'reel'), (i.since = m.time);
      return false;
    }
    this.drop(i, by, zone, weapon, from);
    return true;
  }
  private drop(i: Infected, by: PlayerState | null, zone: HitZone, weapon: string, from: Vec3): void {
    const m = this.m, k = this.all.indexOf(i);
    if (k < 0) return;
    this.all.splice(k, 1);
    const push = Math.atan2(i.move.pos.x - from.x, i.move.pos.z - from.z);
    m.events.push({ t: 'watch', k: 'down', a: by?.id ?? '', n: i.n, w: weapon, zone, at: { ...i.move.pos }, yaw: i.yaw, kind: i.kind, look: i.look, push });
    if (by) {
      const w = this.of.get(by.id);
      if (w) w.kills++;
      by.stats.kills++;
      if (zone === 'head') by.stats.headshots++;
      this.pay(by.id, byHand(weapon) ? 110 : zone === 'head' ? 80 : 50, byHand(weapon) ? 'Blow' : zone === 'head' ? 'Head' : 'Down');
    }
    const prize = INFECTED[i.kind].prize;
    if (prize && by) for (const id of this.of.keys()) this.pay(id, prize, INFECTED[i.kind].name);
    if (i.kind === 'swollen') {
      m.events.push({ t: 'watch', k: 'inf', n: i.n, is: 'burst', at: { ...i.move.pos } });
      for (const o of [...this.all]) if (vdist(o.move.pos, i.move.pos) < BURST.r) this.harm(o, by, BURST.others, 'torso', 'burst', i.move.pos);
      for (const p of this.up()) if (vdist(p.move.pos, i.move.pos) < BURST.r) m.applyDamage(p, null, BURST.hit, 'torso', 'infected', 0, i.move.pos, false, false);
    }
  }
  /** An explosion: like for people, with the same walls in between. */
  blast(at: Vec3, near: number, full: number, radius: number, by: PlayerState | null, kind: string): void {
    for (const i of [...this.all]) {
      const c = { x: i.move.pos.x, y: i.move.pos.y + i.move.height * 0.6, z: i.move.pos.z }, d = vdist(c, at);
      if (d > radius * 1.15 || !this.m.los(at, c)) continue;
      const k = clamp((d - full) / (radius * 1.15 - full), 0, 1);
      // (a grenade is worth something in late rounds, too)
      this.harm(i, by, (near * (1 - 0.75 * k)) * (1 + this.round * 0.22), 'torso', kind, at);
    }
  }

  // ---------------------------------------------------------------- course
  tick(dt: number): void {
    const m = this.m, now = m.time;
    this.field.step(5000, () => {
      const up = this.up();
      return (up.length ? up : [...m.players.values()].filter((p) => p.alive)).map((p) => m.nav.nearest(p.move.pos, 4)).filter((n) => n >= 0);
    });
    const c = this.crate;
    if (c.spun >= 0 && now > c.ready + CRATE.wait) this.shutCrate();
    for (const p of m.players.values()) {
      const w = this.of.get(p.id);
      if (w && w.down > 0 && now >= w.down && this.work.get(p.id)?.k !== 'self' && ![...this.work.values()].some((j) => j.whom === p.id)) {
        w.down = -1;
        p.alive = false;
        p.deathTime = now;
        p.respawnAt = Infinity;
        p.stats.deaths++;
        m.events.push({ t: 'watch', k: 'lost', id: p.id });
      }
    }
    if (this.phase === 'pause' && now >= this.until) this.begin();
    else if (this.phase === 'live') {
      this.send(now);
      if (!this.left && !this.all.length) this.over(now);
    }
    this.move(dt, now);
  }
  /** Everybody is down or gone: the night has won. */
  lost(): boolean {
    if (this.up().length) return false;
    // somebody alone may still get up
    return ![...this.m.players.values()].some((p) => p.alive && this.downed(p.id) && this.of.get(p.id)!.alone > 0);
  }

  private begin(): void {
    const m = this.m;
    this.round++;
    this.phase = 'live';
    this.until = m.time;
    this.left = strength(this.round, Math.max(1, m.players.size));
    this.nextGroup = m.time + 1;
    this.quiet = m.time;
    if (this.round > 1 && this.round % 5 === 1) for (const w of this.of.values()) if (w.alone < 1) w.alone = 1;
    for (const w of this.of.values()) w.boardPay = 0;
    m.events.push({ t: 'watch', k: 'round', n: this.round, phase: 'live' });
  }
  /** Rounds one has stood through to their end. */
  get stood(): number {
    return this.phase === 'pause' ? this.round : Math.max(0, this.round - 1);
  }
  private over(now: number): void {
    const m = this.m, secs = this.round % 5 ? NIGHT.pause : NIGHT.long;
    this.phase = 'pause';
    this.until = now + secs;
    for (const p of m.players.values()) {
      this.pay(p.id, 60 + 10 * this.round, `Round ${this.round}`);
      m.grantXp(p, roundXp(this.round), `Round ${this.round}`, 'finish');
      if (!p.alive) m.respawn(p);
      // what the night leaves behind: something to shoot with
      for (const w of p.weapons) w.reserve = Math.min(w.def.reserve, w.reserve + w.def.magSize * (w.def.class === 'PISTOL' ? 2 : 1));
    }
    m.events.push({ t: 'watch', k: 'round', n: this.round, phase: 'pause', secs });
  }

  /** Lets some of them out, one group after the other, where nobody looks. */
  private send(now: number): void {
    const most = Math.min(NIGHT.most, 14 + this.round * 3 + 6 * (this.m.players.size - 1));
    if (!this.left || now < this.nextGroup || this.all.length >= most) return;
    const n = Math.min(this.left, most - this.all.length, 1 + Math.floor(this.rnd() * Math.min(6, 1 + this.round / 2)));
    const at = this.hole();
    for (let k = 0; k < n; k++) this.add(this.kindFor(), at, k);
    this.left -= n;
    this.nextGroup = now + Math.max(1.5, (3.4 - this.round * 0.14) * (0.7 + this.rnd() * 0.6));
  }
  private hole(): Vec3 {
    const m = this.m, H = this.def.holes, ps = this.up(), eyes = ps.map((p) => m.eyePos(p));
    const rate = (h: Vec3, i: number): number => {
      const n = m.nav.nearest(h, 3), d = n < 0 ? FAR : this.field.dist[n]!;
      if (d >= FAR) return -1e9;
      const near = Math.min(...ps.map((p) => vdist(p.move.pos, h))), c = { x: h.x, y: h.y + 1.4, z: h.z };
      let q = this.rnd() * 12 - Math.abs(d / 10 - 30) * 0.5 - (near < 14 ? 60 : 0);
      if (eyes.some((e, k) => near < 60 && m.los(e, c) && Math.abs(angDiff(ps[k]!.yaw, Math.atan2(c.x - e.x, c.z - e.z))) < 1.1)) q -= 45;
      if (this.lastHole.includes(i)) q -= 9;
      return q;
    };
    let best = 0, top = -Infinity;
    H.forEach((h, i) => { const q = rate(h, i); if (q > top) (top = q), (best = i); });
    this.lastHole.push(best);
    if (this.lastHole.length > 3) this.lastHole.shift();
    return H[best]!;
  }
  private kindFor(): InfectedKind {
    const r = this.round, x = this.rnd(), alive = (k: InfectedKind) => this.all.reduce((n, i) => n + +(i.kind === k), 0);
    // round 7 and every sixth after it: small and quick, nobody walks
    if (r % 6 === 1 && r > 6) return x < 0.62 ? 'runner' : 'crawler';
    if (r >= 8 && x < 0.05 && alive('hull') < Math.min(3, 1 + Math.floor((r - 8) / 4))) return 'hull';
    if (r >= 6 && x > 0.05 && x < 0.1 && !alive('bell')) return 'bell';
    if (r >= 9 && x > 0.1 && x < 0.19) return 'swollen';
    if (r >= 4 && x > 0.2 && x < 0.2 + Math.min(0.25, 0.05 + r * 0.015)) return 'runner';
    if (r >= 3 && x > 0.5 && x < 0.6) return 'crawler';
    return 'walker';
  }
  add(kind: InfectedKind, at: Vec3, k = 0): Infected {
    const m = this.m, a = k * 2.4 + this.rnd(), r = k ? 0.5 + 0.35 * Math.sqrt(k) : 0;
    let pos = { x: at.x + Math.sin(a) * r, y: at.y, z: at.z + Math.cos(a) * r };
    const node = m.nav.nearest(pos, 3), home = m.nav.nearest(at, 3);
    // (never on the other side of a wall)
    if (node < 0 || !m.nav.clearLine(m.nav.pos(home), pos)) pos = { ...at };
    const R = this.round, x = this.rnd();
    const pace = kind === 'runner' ? SPEED.run : kind === 'crawler' ? SPEED.crawl : kind === 'hull' ? SPEED.walk * 0.9 : kind === 'swollen' ? SPEED.walk * 0.85
      : R >= 9 && x < Math.min(0.5, (R - 8) * 0.06) ? SPEED.run * 0.92 : R >= 4 && x < Math.min(0.85, 0.25 + R * 0.04) ? SPEED.jog : SPEED.walk;
    const max = Math.round(toughness(Math.max(1, R)) * INFECTED[kind].hp), n = ++this.seq;
    const i: Infected = {
      id: `~${n}`, n, kind, hp: max, max, plates: kind === 'hull' ? PLATES.hold + R * 12 : 0, move: createMoveState(pos), yaw: this.rnd() * 6.28, pace: pace * (0.92 + this.rnd() * 0.16),
      state: 'rise', since: m.time, prey: '', node: Math.max(0, home), at: -1, out: false, struck: false, nextHit: 0, look: Math.floor(this.rnd() * 65536), called: 0, bellAt: 0,
      from: { ...pos }, moved: m.time, aim: null, aimAt: 0,
    };
    i.move.onGround = true;
    this.all.push(i);
    m.events.push({ t: 'watch', k: 'inf', n, is: 'rise', at: { ...pos } });
    return i;
  }

  /** Those near a place, from a grid of two metres that is laid anew every step. */
  *around(p: Vec3, r: number): Generator<Infected> {
    const x1 = Math.floor((p.x + r) / 2), z1 = Math.floor((p.z + r) / 2);
    for (let x = Math.floor((p.x - r) / 2); x <= x1; x++) for (let z = Math.floor((p.z - r) / 2); z <= z1; z++) {
      const l = this.cells.get(x * 8192 + z);
      if (l) yield* l;
    }
  }

  private move(dt: number, now: number): void {
    const m = this.m, { nav } = m, ps = this.up();
    this.cells.clear();
    for (const i of this.all) {
      const k = Math.floor(i.move.pos.x / 2) * 8192 + Math.floor(i.move.pos.z / 2), l = this.cells.get(k);
      if (l) l.push(i);
      else this.cells.set(k, [i]);
    }
    for (const o of this.openings) o.busy = 0;
    for (const i of this.all) if (i.at >= 0) this.openings[i.at]!.busy++;
    const lone = !this.left && this.all.length <= 2;
    if (!lone) this.quiet = now;
    const hurry = lone && now - this.quiet > NIGHT.last;
    for (const i of [...this.all]) {
      if (i.hp <= 0) continue;
      const pos = i.move.pos, t = now - i.since;
      // a train or a load that struck it, a fall out of the world
      if (pos.y < m.map.killY) {
        this.back(i, now);
        continue;
      }
      let prey: PlayerState | null = null, far = Infinity;
      for (const p of ps) {
        const d = vdist(p.move.pos, pos) + (p.id === i.prey ? -1.5 : 0);
        if (d < far) (far = d), (prey = p);
      }
      i.prey = prey?.id ?? '';
      const inp = this.inp;
      inp.fwd = inp.right = 0;
      inp.jump = false;
      inp.prone = i.kind === 'crawler';
      const face = (x: number, z: number, k = 9) => (i.yaw += angDiff(i.yaw, Math.atan2(x - pos.x, z - pos.z)) * (1 - Math.exp(-k * dt)));
      switch (i.state) {
        case 'rise':
          if (t >= NIGHT.rise) (i.state = 'walk'), (i.since = now), (i.moved = now);
          else if (prey) face(prey.move.pos.x, prey.move.pos.z, 3);
          break;
        case 'reel':
          if (t >= 0.42) (i.state = 'walk'), (i.since = now);
          break;
        case 'swing': {
          if (prey) face(prey.move.pos.x, prey.move.pos.z, 6);
          if (!i.struck && t >= NIGHT.wind) {
            i.struck = true;
            if (prey && this.reaches(i, prey, NIGHT.reach + 0.35)) this.strike(i, prey, now);
          }
          if (t >= NIGHT.wind + NIGHT.rest) (i.state = 'walk'), (i.since = now), (i.moved = now);
          break;
        }
        case 'tear': {
          const o = this.openings[i.at]!;
          face(o.def.at.x, o.def.at.z);
          i.moved = now;
          // whoever stands right behind the boards is struck through them
          if (prey && now >= i.nextHit && vdist2d(prey.move.pos, pos) < 1.7 && Math.abs(prey.move.pos.y - pos.y) < 1.4) {
            i.nextHit = now + 2.2;
            m.events.push({ t: 'watch', k: 'inf', n: i.n, is: 'swing', at: { ...pos } });
            this.strike(i, prey, now, 0.6);
          }
          if (o.boards > 0) {
            o.work += dt / (NIGHT.tear * (o.strong ? 2 : 1));
            if (o.work >= 1) {
              o.work = 0;
              o.boards--;
              m.events.push({ t: 'watch', k: 'inf', n: i.n, is: 'tear', at: { x: o.def.at.x, y: o.def.at.y + o.def.sill + 0.4, z: o.def.at.z }, o: i.at });
            }
          } else if (!this.all.some((q) => q !== i && q.at === i.at && q.state === 'climb' && now - q.since < 0.85)) {
            i.state = 'climb';
            i.since = now;
            m.events.push({ t: 'watch', k: 'inf', n: i.n, is: 'climb', at: { ...pos } });
          }
          break;
        }
        case 'climb': {
          const { def: d } = this.openings[i.at]!, k = clamp(t / NIGHT.climb, 0, 1), s = i.out ? 1 : -1, x = Math.sin(d.yaw), z = Math.cos(d.yaw), a = nav.pos(i.out ? this.openings[i.at]!.inner : this.openings[i.at]!.outer), b = nav.pos(i.out ? this.openings[i.at]!.outer : this.openings[i.at]!.inner);
          const l = (k * 2 - 1) * 0.95, over = Math.sin(Math.PI * clamp((k - 0.12) / 0.76, 0, 1));
          i.yaw += angDiff(i.yaw, Math.atan2(x * s, z * s)) * (1 - Math.exp(-10 * dt));
          pos.x = damp(pos.x, d.at.x + x * s * l, 14, dt);
          pos.z = damp(pos.z, d.at.z + z * s * l, 14, dt);
          pos.y = a.y + (b.y - a.y) * k + Math.max(0, d.sill) * Math.min(1, over * 1.5) * (k < 1 ? 1 : 0);
          i.move.vel.x = i.move.vel.y = i.move.vel.z = 0;
          if (k >= 1) {
            i.node = i.out ? this.openings[i.at]!.outer : this.openings[i.at]!.inner;
            pos.y = b.y;
            i.at = -1;
            i.state = 'walk';
            i.since = i.moved = now;
            i.aim = null;
          }
          continue;
        }
        case 'walk': {
          if (prey && now >= i.nextHit && this.reaches(i, prey, NIGHT.reach)) {
            i.state = 'swing';
            i.since = now;
            i.struck = false;
            m.events.push({ t: 'watch', k: 'inf', n: i.n, is: 'swing', at: { ...pos } });
            break;
          }
          if (i.kind === 'bell' && prey && far < 24 && now >= i.bellAt) {
            i.bellAt = now + 16;
            m.events.push({ t: 'watch', k: 'inf', n: i.n, is: 'bell', at: { ...pos } });
            for (const o of this.all) if (vdist(o.move.pos, pos) < 25) o.called = now + 8;
          }
          this.step(i, prey, far, now, dt);
          break;
        }
      }
      const run = i.kind !== 'crawler' && i.kind !== 'hull' && (now < i.called || hurry), pace = run ? Math.max(i.pace, SPEED.run) : i.pace;
      // (so much of what a body does by itself)
      const ev = stepMovement(i.move, inp, dt, m.world, pace / (inp.prone ? DEFAULT_TUNING.proneSpeed : DEFAULT_TUNING.walkSpeed));
      if (ev & MoveEvent.Struck) {
        const by = [...(m.machines?.senders() ?? [])].map((id) => m.players.get(id)).find(Boolean) ?? null;
        this.harm(i, by, 1e5, 'torso', 'train', { x: pos.x, y: pos.y, z: pos.z - 1 });
        continue;
      }
      this.apart(i, ps, dt);
      if (i.state === 'walk') this.watchOver(i, now, ps);
    }
  }

  private reaches(i: Infected, p: PlayerState, r: number): boolean {
    const a = i.move.pos, b = p.move.pos;
    return vdist2d(a, b) < r && b.y - a.y < 1.5 && a.y - b.y < 1.7 && this.m.los({ x: a.x, y: a.y + Math.min(1.2, i.move.height - 0.1), z: a.z }, { x: b.x, y: b.y + p.move.height * 0.6, z: b.z });
  }
  private strike(i: Infected, p: PlayerState, now: number, part = 1): void {
    i.nextHit = now + 0.35;
    if (this.has(p.id, 'cold_blood') && now - p.lastDamageTime > 5) {
      p.lastDamageTime = now;
      this.m.events.push({ t: 'hit', a: '', v: p.id, dmg: 0, zone: 'torso', hp: Math.round(p.hp), from: { ...i.move.pos } });
      return;
    }
    this.m.applyDamage(p, null, INFECTED[i.kind].hit * part, 'torso', 'infected', 0, { x: i.move.pos.x, y: i.move.pos.y + 1.2, z: i.move.pos.z }, false, false);
  }

  /** One step along the field, straight at somebody who is near and in the open. */
  private step(i: Infected, prey: PlayerState | null, far: number, now: number, dt: number): void {
    const { nav } = this.m, f = this.field, pos = i.move.pos, inp = this.inp;
    if (now >= i.aimAt || !i.aim) {
      i.aimAt = now + 0.2 + (i.n % 5) * 0.02;
      if (vdist2d(nav.pos(i.node), pos) > 0.45 || Math.abs(nav.py[i.node]! - pos.y) > 1) {
        const n = nav.nearest(pos, 3);
        if (n >= 0) i.node = n;
      }
      i.aim = null;
      if (prey && far < 6 && Math.abs(prey.move.pos.y - pos.y) < 0.9 && nav.clearLine(pos, prey.move.pos)) i.aim = prey.move.pos;
      else {
        // as far ahead as one can go in a line
        let c = i.node, to = c;
        for (let k = 0; k < 9; k++) {
          const n = f.next[c]!;
          if (n === c || f.dist[c]! >= FAR) break;
          const o = this.openings.findIndex((q) => (q.inner === c && q.outer === n) || (q.outer === c && q.inner === n));
          if (o >= 0) {
            if (k === 0 || vdist2d(nav.pos(c), pos) < 0.5) {
              if (this.openings[o]!.busy < 4) {
                i.state = 'tear';
                i.since = now;
                i.at = o;
                i.out = this.openings[o]!.inner === c;
                i.nextHit = now + 0.8;
              } else i.moved = now;
              return;
            }
            to = c;
            break;
          }
          const kind = nav.linkType(c, n);
          if (kind !== LinkType.Walk) {
            if (k === 0) {
              to = n;
              if (kind === LinkType.Jump && i.move.onGround && i.kind !== 'crawler') inp.jump = true;
              else if (kind === LinkType.Jump) inp.prone = false;
            }
            break;
          }
          c = n;
          if (k > 0 && k % 2 === 0 && !nav.clearLine(pos, nav.pos(c))) break;
          to = c;
        }
        i.aim = nav.pos(to);
      }
    }
    const a = i.aim ?? pos;
    let dx = a.x - pos.x, dz = a.z - pos.z;
    const lp = ladderPush(this.m.world, i.move, a.y - pos.y);
    if (lp) (dx = lp.x), (dz = lp.z);
    const d = Math.hypot(dx, dz);
    // on something that lies over the way: down from it, towards whom it wants
    if (!lp && a.y < pos.y - 0.45 && d < 0.7) {
      const p = this.m.players.get(i.prey)?.move.pos ?? a, far = Math.max(0.1, Math.hypot(p.x - pos.x, p.z - pos.z));
      (dx = (p.x - pos.x) / far), (dz = (p.z - pos.z) / far);
    } else if (d < 0.05) {
      i.aimAt = 0;
      return;
    }
    // feet on something high: the way there is up
    if (a.y - pos.y > 0.9 && d < 1.3 && i.move.onGround) inp.jump = true;
    // stuck for a moment: over it
    if (now - i.moved > 1.2 && i.move.onGround && (now - i.moved) % 1.1 < 0.1) inp.jump = true;
    if (now - i.moved > 2 && Math.floor(now * 0.9 + i.n) % 2) [dx, dz] = i.n % 2 ? [dz, -dx] : [-dz, dx];
    const want = Math.atan2(dx, dz);
    i.yaw += angDiff(i.yaw, want) * (1 - Math.exp(-(i.pace > 3 ? 9 : 6) * dt));
    inp.yaw = want;
    inp.fwd = 1;
  }

  /** Nobody stands in somebody else. */
  private apart(i: Infected, ps: readonly PlayerState[], dt: number): void {
    const pos = i.move.pos, w = this.m.world;
    let x = 0, z = 0;
    for (const o of this.around(pos, 0.7)) {
      if (o === i || Math.abs(o.move.pos.y - pos.y) > 1.2) continue;
      const dx = pos.x - o.move.pos.x, dz = pos.z - o.move.pos.z, d = Math.hypot(dx, dz);
      if (d < 0.62) {
        const k = (0.62 - d) / Math.max(d, 0.02);
        x += (dx || (i.n % 2 ? 0.01 : -0.01)) * k;
        z += dz * k;
      }
    }
    for (const p of ps) {
      const dx = pos.x - p.move.pos.x, dz = pos.z - p.move.pos.z, d = Math.hypot(dx, dz);
      if (d < 0.72 && Math.abs(pos.y - p.move.pos.y) < 1.5) {
        const k = (0.72 - d) / Math.max(d, 0.02) * 2;
        x += dx * k;
        z += dz * k;
      }
    }
    if (!x && !z) return;
    const l = Math.hypot(x, z), s = Math.min(l, 1) * Math.min(1, dt * 9) * 0.6 / l, h = i.move.height, r = PLAYER_RADIUS;
    x *= s;
    z *= s;
    const free = (a: number, b: number) => !w.overlaps(a - r, pos.y + 0.32, b - r, a + r, pos.y + h, b + r, BoxFlag.INVISIBLE);
    if (free(pos.x + x, pos.z)) pos.x += x;
    if (free(pos.x, pos.z + z)) pos.z += z;
  }

  /** Whoever cannot get on is put back to where they came out, as soon as nobody sees it. */
  private watchOver(i: Infected, now: number, ps: readonly PlayerState[]): void {
    const pos = i.move.pos;
    if (vdist2d(pos, i.from) > 0.8) {
      Object.assign(i.from, pos);
      i.moved = now;
      return;
    }
    // (waiting behind others is no trouble)
    if (now - i.moved < 6) return;
    let crowd = 0;
    for (const o of this.around(pos, 1.2)) if (o !== i) crowd++;
    if (crowd > 2 && now - i.moved < 20) return;
    const c = { x: pos.x, y: pos.y + 1.2, z: pos.z };
    if (now - i.moved < 14 && ps.some((p) => vdist(p.move.pos, pos) < 40 && this.m.los(this.m.eyePos(p), c))) return;
    this.stuck++;
    this.back(i, now);
  }
  private back(i: Infected, now: number): void {
    const at = this.hole();
    i.move = createMoveState({ ...at });
    i.move.onGround = true;
    i.node = Math.max(0, this.m.nav.nearest(at, 3));
    i.state = 'rise';
    i.since = i.moved = now;
    i.at = -1;
    i.aim = null;
    Object.assign(i.from, at);
  }
}

const lift = (d: NightPlace, y: number): NightPlace => ({ at: { ...d.at, y: d.at.y + y }, yaw: d.yaw });
