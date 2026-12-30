/**
 * PROP HUNT (documentation/PROP_HUNT_GDD.md): one side turns into things of the map, the other finds them; the sides change after every round.
 * What one can be comes from the furniture of the map itself, so every map plays with its own.
 *
 * The match decides. A client on line gets `known()` with every snapshot and works out for its own player alone how the thing
 * walks and turns, and what `hands` leaves of an input.
 */
import type { HitTarget } from './combat.js';
import { eachPlacement } from './maps/library.js';
import type { MapDef } from './maps/types.js';
import type { Match, PlayerInput, PlayerState } from './match.js';
import { clamp, vdist, wrapAngle, type Vec3 } from './math.js';
import { BoxFlag } from './world.js';
import { PLAYER_RADIUS, shove, type MoveState } from './movement.js';

export const HUNT = {
  rounds: 4,
  /** Seconds: to hide, to search, between two rounds. */
  hide: 25, time: 150, over: 7,
  /** How often one can become something else, and how many tricks one has, in a round. */
  swaps: 3, tricks: 2,
  /** From how far away one can take a shape (m). */
  reach: 3.2,
  /** Seconds between two whistles, at the start of the hunt and at its end; a voluntary one at most so often. */
  whistle: [28, 11], own: 6,
  /** The last so many whistle more often, by this factor. */
  last: 2, hurry: 0.5,
  hearWhistle: 45,
  /** A copy of oneself stands so long; a stray whistle sounds so far away. */
  decoy: 25, stray: [12, 18], smoke: 6,
  /** What a shot at a thing that is only a thing costs, and what finding one gives back. At `calm` the weapon stays silent for so long. */
  cost: 4, back: 40, floor: 12, calm: 3.5, calmHp: 35,
  /** Listening: how long, how far, how often. */
  listen: 4, hear: 14, again: 25, slow: 0.5,
} as const;

/** How a thing gets about. */
export type Gait = 'hop' | 'roll' | 'slide' | 'shuffle';
/** Metres a second. */
const PACE: Record<Gait, number> = { roll: 4.7, slide: 4.3, hop: 4.1, shuffle: 3.3 };

/** One thing somebody can be: a model of the map's furniture. Sizes in metres, the box as the model has it. */
export interface Disguise {
  model: number;
  variant: number;
  id: string;
  min: Vec3;
  max: Vec3;
  gait: Gait;
  /** What it stands, in points of damage. */
  hp: number;
  /** How many of them the map has. */
  n: number;
  /** The first of them, by its place among the map's furniture. */
  piece: number;
}

/** What hangs, is built in or names a place looks silly in the middle of a floor. */
const FIXED = /fire_point|wall|ceiling|pendant|chandelier|dartboard|curtain|window|door|sconce|poster|clock_|antenna|_sign|ladder|rail|pipe_run|vent/;
const ROUND = /barrel|drum|keg|tire|tyre|reel|spool|cylinder|gas_bottle|vase|trash_can|globe|ball/;
const LEGS = /chair|stool|bench|trolley|cart|desk|table/;

const known = new WeakMap<MapDef, Disguise[]>();
/** Everything one can be on this map, the most frequent first. */
export function disguises(map: MapDef): Disguise[] {
  let out = known.get(map);
  if (out) return out;
  known.set(map, (out = []));
  const d = map.library, by = new Map<number, Disguise | null>();
  if (!d) return out;
  eachPlacement(d, (p, piece) => {
    if (!p.solid || p.lay) return;
    const key = p.model * 32 + p.variant, had = by.get(key);
    if (had) had.n++;
    if (had !== undefined) return;
    by.set(key, null);
    const boxes = d.solids[p.model]?.[p.variant], id = d.ids[p.model]!;
    if (!boxes?.length || FIXED.test(id)) return;
    const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    for (const b of boxes) for (let k = 0; k < 3; k++) (lo[k] = Math.min(lo[k]!, b[k]! / 100)), (hi[k] = Math.max(hi[k]!, b[k + 3]! / 100));
    const [w, h, l] = [hi[0]! - lo[0]!, hi[1]! - lo[1]!, hi[2]! - lo[2]!] as [number, number, number], wide = Math.max(w, l);
    if (wide > 1.35 || wide < 0.28 || h < 0.35 || h > 2.15) return;
    const gait: Gait = ROUND.test(id) && !/pallet|trolley|stack|bench/.test(id) ? 'roll' : LEGS.test(id) ? 'slide' : h > 1.25 ? 'shuffle' : 'hop';
    by.set(key, { model: p.model, variant: p.variant, id, min: { x: lo[0]!, y: lo[1]!, z: lo[2]! }, max: { x: hi[0]!, y: hi[1]!, z: hi[2]! }, gait, hp: Math.round(clamp(10 + 100 * Math.cbrt(w * h * l), 35, 150)), n: 1, piece });
  });
  for (const x of by.values()) if (x) out.push(x);
  out.sort((a, b) => b.n - a.n || a.model - b.model || a.variant - b.variant);
  return out;
}

export interface Shape {
  id: string;
  /** Index into `disguises`. */
  as: number;
  /** Which way the thing faces, and whether it stands. */
  yaw: number;
  set: boolean;
  swaps: number;
  tricks: number;
}
export interface Decoy {
  n: number;
  by: string;
  as: number;
  at: Vec3;
  yaw: number;
  until: number;
}
export type HuntPhase = 'hide' | 'hunt' | 'over';
export interface HuntState {
  n: number;
  phase: HuntPhase;
  until: number;
  /** The team that hides. */
  hide: number;
  winner: number;
  why: 'found' | 'time' | 'gone' | null;
  shapes: Shape[];
  decoys: Decoy[];
  /** How many are still hidden, and how many there were. */
  left: number;
  of: number;
  /** Seconds each side has stayed hidden, all its people together: decides when the rounds do not. */
  kept: [number, number];
  /** Only for whoever hunts: match times until which their weapon stays silent, they listen, and from which they may listen again. */
  me?: { calm: number; listen: number; again: number; pings: Vec3[] };
}

export type HuntEvent =
  | { t: 'hunt'; n: number; phase: HuntPhase; winner?: number; why?: HuntState['why'] }
  /** Somebody became something. */
  | { t: 'shape'; id: string; as: number; at: Vec3 }
  /** Somewhere somebody whistles; `id` only for their own side. */
  | { t: 'whistle'; id: string; at: Vec3; k: number }
  /** A thing that was no thing: somebody was found, or a copy broke. */
  | { t: 'found'; id: string; as: number; at: Vec3; by: string; copy?: true }
  /** Somebody shot at a thing that is only a thing. */
  | { t: 'innocent'; id: string; at: Vec3; calm?: true }
  | { t: 'trick'; id: string; k: 'decoy' | 'stray' | 'smoke' | 'listen'; at: Vec3 };

interface Hunter { calm: number; listen: number; again: number; pings: Vec3[]; pinged: number }
interface Own { whistle: number; own: number; fire: boolean; reload: boolean; melee: boolean; throwing: boolean; heal: boolean; equip: boolean; still: number; near: number; seen: number }

/** The box of a thing whose foot is at `at`: half sizes and height. */
export const thingSize = (d: Disguise): { x: number; y: number; z: number } => ({ x: (d.max.x - d.min.x) / 2, y: d.max.y - d.min.y, z: (d.max.z - d.min.z) / 2 });

export class Hunt {
  state: HuntState = { n: 0, phase: 'over', until: 0, hide: 0, winner: -1, why: null, shapes: [], decoys: [], left: 0, of: 0, kept: [0, 0] };
  readonly things: Disguise[];
  private hunters = new Map<string, Hunter>();
  private mine = new Map<string, Own>();
  private seq = 0;
  /** How sure each bot that hunts is that a thing is none (`hunter|hider` → 0..1), see `suspects`. */
  private doubt = new Map<string, number>();

  constructor(private m: Match) {
    this.things = disguises(m.map);
  }

  hides(p: { team: number }): boolean {
    return p.team === this.state.hide;
  }
  shape(id: string): Shape | undefined {
    return this.state.shapes.find((s) => s.id === id);
  }
  what(s: { as: number }): Disguise {
    return this.things[s.as]!;
  }
  /** Nobody is hurt before the hunt is on, nor once it is decided. */
  get peace(): boolean {
    return this.state.phase !== 'hunt';
  }
  hunter(id: string): Hunter {
    let h = this.hunters.get(id);
    if (!h) this.hunters.set(id, (h = { calm: 0, listen: 0, again: 0, pings: [], pinged: 0 }));
    return h;
  }
  private own(id: string): Own {
    let o = this.mine.get(id);
    if (!o) this.mine.set(id, (o = { whistle: Infinity, own: 0, fire: true, reload: true, melee: true, throwing: true, heal: true, equip: true, still: 0, near: 0, seen: -9 }));
    return o;
  }

  // ------------------------------------------------------------------ what hands and feet do
  /** What is left of an input. Whoever hides has no weapon: the buttons are for shape and tricks. */
  hands(p: PlayerState, inp: PlayerInput, dt: number): PlayerInput {
    const s = this.state;
    if (!this.hides(p)) {
      if (s.phase === 'hide') return { ...inp, fwd: 0, right: 0, jump: false, sprint: false, crouch: false, prone: false, fire: false, ads: false, melee: false, throwing: false, heal: false, equip: false };
      const h = this.hunter(p.id), o = this.own(p.id), press = !!inp.equip && !o.equip;
      o.equip = !!inp.equip;
      if (press && s.phase === 'hunt' && this.m.time >= h.again && this.m.authority) {
        h.listen = this.m.time + HUNT.listen;
        h.again = this.m.time + HUNT.again;
        h.pings = [];
        this.m.events.push({ t: 'trick', id: p.id, k: 'listen', at: { ...p.move.pos } });
      }
      const calm = this.calm(p.id);
      return { ...inp, throwing: false, heal: false, equip: false, ...(calm && { fire: false, melee: false }) };
    }
    this.pose(p, inp, dt);
    if (this.m.authority && s.phase !== 'over') this.tricks(p, inp);
    // (low, so that a crate gets under a table; a jump needs the legs)
    return { ...inp, crouch: !inp.jump, prone: false, sprint: false, fire: false, ads: false, reload: false, melee: false, throwing: false, heal: false, equip: false, take: false, lamp: false, slot: p.current, empty: false };
  }

  private calm(id: string): boolean {
    return this.m.time < (this.state.me?.calm ?? this.hunters.get(id)?.calm ?? 0);
  }
  listening(id: string): boolean {
    return this.m.time < (this.state.me?.listen ?? this.hunters.get(id)?.listen ?? 0);
  }

  /** Walking it faces where it goes; standing it stays as it is, whatever its owner looks at. The aim button turns it on the spot. */
  private pose(p: PlayerState, inp: PlayerInput, dt: number): void {
    const s = this.shape(p.id), o = this.own(p.id);
    if (!s) return;
    const go = Math.hypot(inp.fwd, inp.right) > 0.15, v = p.move.vel, fast = Math.hypot(v.x, v.z);
    if (go || !p.move.onGround || fast > 0.4) {
      o.still = 0;
      s.set = false;
      if (fast > 0.4) s.yaw = wrapAngle(s.yaw + clamp(wrapAngle(Math.atan2(v.x, v.z) - s.yaw), -9 * dt, 9 * dt));
      return;
    }
    if (inp.ads) {
      s.yaw = wrapAngle(inp.yaw);
      s.set = true;
      return;
    }
    if (s.set) return;
    o.still += dt;
    if (o.still < 0.25) return;
    // it comes to rest square with the walls if it is nearly so already, like whatever somebody has put there
    const sq = Math.round(s.yaw / (Math.PI / 2)) * (Math.PI / 2);
    if (Math.abs(wrapAngle(sq - s.yaw)) < 0.45) s.yaw = wrapAngle(sq);
    s.set = true;
    this.settle(p, s);
  }

  /** Out of the wall it stands half in, if there is room beside it. */
  private settle(p: PlayerState, s: Shape): void {
    const w = this.m.world, z = thingSize(this.what(s)), turned = Math.abs(Math.sin(s.yaw)) > 0.7, hx = (turned ? z.z : z.x) - 0.03, hz = (turned ? z.x : z.z) - 0.03, { x, y } = p.move.pos;
    const free = (dx: number, dz: number): boolean => !w.overlaps(x + dx - hx, y + 0.12, p.move.pos.z + dz - hz, x + dx + hx, y + z.y - 0.02, p.move.pos.z + dz + hz);
    if (free(0, 0)) return;
    for (const r of [0.1, 0.2, 0.3, 0.4, 0.5]) for (let a = 0; a < 8; a++) {
      const dx = Math.sin((a * Math.PI) / 4) * r, dz = Math.cos((a * Math.PI) / 4) * r;
      if (free(dx, dz)) return shove(p.move, w, dx, dz);
    }
  }

  /** How fast this player gets about, as a share of the usual; null: as always. */
  pace(p: PlayerState): number | null {
    if (!this.hides(p)) return this.listening(p.id) ? HUNT.slow : null;
    const s = this.shape(p.id);
    return s ? PACE[this.what(s).gait] : null;
  }

  /** Things stand in the way of those who hunt, or one would only have to walk through everything. */
  shoulder(p: PlayerState, body: MoveState): void {
    if (this.hides(p) || body.mantle || body.ladder || body.zip) return;
    const push = (at: Vec3, yaw: number, as: number): void => {
      const z = thingSize(this.things[as]!), dx = body.pos.x - at.x, dz = body.pos.z - at.z;
      if (Math.abs(dx) > 1.3 || Math.abs(dz) > 1.3 || body.pos.y > at.y + z.y - 0.05 || body.pos.y + body.height < at.y) return;
      const c = Math.cos(yaw), n = Math.sin(yaw), u = dx * c - dz * n, v = dx * n + dz * c, ox = z.x + PLAYER_RADIUS * 0.8 - Math.abs(u), oz = z.z + PLAYER_RADIUS * 0.8 - Math.abs(v);
      if (ox <= 0 || oz <= 0) return;
      const a = ox < oz ? Math.sign(u || 1) * ox : 0, b = ox < oz ? 0 : Math.sign(v || 1) * oz;
      shove(body, this.m.world, a * c + b * n, -a * n + b * c);
    };
    for (const s of this.state.shapes) {
      const o = this.m.players.get(s.id);
      if (o?.alive && s.set) push(o.move.pos, s.yaw, s.as);
    }
    for (const d of this.state.decoys) push(d.at, d.yaw, d.as);
  }

  /** The thing of the furniture this player looks at and could become; -1: none. */
  offer(p: PlayerState): number {
    const lib = this.m.map.library, s = this.shape(p.id);
    if (!lib || !s) return -1;
    const eye = this.m.eyePos(p), d = this.m.aimDir(p);
    // (from behind the shoulder one points past oneself: whatever is nearest to the line counts)
    let best = -1, top = Infinity;
    const all = this.places();
    for (let i = 0; i < all.length; i++) {
      const q = all[i]!, x = q.at.x - eye.x, y = q.at.y + 0.4 - eye.y, z = q.at.z - eye.z, far = Math.hypot(x, z);
      if (far > HUNT.reach || Math.abs(y) > 2 || q.as === s.as) continue;
      const len = Math.hypot(x, y, z) || 1, dot = (x * d.x + z * d.z) / Math.max(0.1, far) / Math.max(0.2, Math.hypot(d.x, d.z)), k = far + (1 - dot) * 6;
      if (dot <= 0.55 || k >= top) continue;
      // (the space over it, or the way to its edge: what stands on the other side of a wall is not seen)
      const z0 = thingSize(this.what(q)), near = Math.max(0, len - Math.hypot(z0.x, z0.z) - 0.06) / len;
      if (this.m.los(eye, { x: q.at.x, y: q.at.y + z0.y + 0.08, z: q.at.z }) || this.m.los(eye, { x: eye.x + x * near, y: eye.y + y * near, z: eye.z + z * near })) (top = k), (best = q.as);
    }
    return best;
  }
  private spots: { as: number; at: Vec3 }[] | null = null;
  /** Where the things stand that one can be. */
  places(): { as: number; at: Vec3 }[] {
    if (this.spots) return this.spots;
    const by = new Map(this.things.map((d, i) => [d.model * 32 + d.variant, i])), out: { as: number; at: Vec3 }[] = [];
    if (this.m.map.library) eachPlacement(this.m.map.library, (p) => {
      const as = p.solid && !p.lay ? by.get(p.model * 32 + p.variant) : undefined;
      if (as !== undefined) out.push({ as, at: { x: p.x, y: p.y, z: p.z } });
    });
    return (this.spots = out);
  }

  private become(p: PlayerState, s: Shape, as: number): void {
    s.as = as;
    s.set = false;
    this.m.events.push({ t: 'shape', id: p.id, as, at: { ...p.move.pos } });
  }
  private draw(not = -1): number {
    // (what there is a lot of more often: that is where one hides best. One of each is still fair)
    let sum = 0;
    const w = this.things.map((d, i) => (i === not ? 0 : Math.sqrt(Math.min(12, d.n))));
    for (const x of w) sum += x;
    let r = this.m.randomFloat() * sum;
    for (let i = 0; i < w.length; i++) if ((r -= w[i]!) <= 0 && w[i]) return i;
    return 0;
  }

  private tricks(p: PlayerState, inp: PlayerInput): void {
    const { m } = this, o = this.own(p.id), s = this.shape(p.id), at = p.move.pos;
    const press = (k: 'fire' | 'reload' | 'melee' | 'throwing' | 'heal' | 'equip'): boolean => {
      const was = o[k];
      o[k] = !!inp[k];
      return o[k] && !was;
    };
    const take = press('fire'), other = press('reload'), whistle = press('melee'), copy = press('throwing'), stray = press('heal'), smoke = press('equip');
    if (!s || !p.alive) return;
    if (take && s.swaps > 0) {
      const as = this.offer(p);
      if (as >= 0) s.swaps--, this.become(p, s, as);
    } else if (other && s.swaps > 0 && this.things.length > 1) s.swaps--, this.become(p, s, this.draw(s.as));
    if (this.state.phase !== 'hunt') return;
    if (whistle && m.time >= o.own) {
      o.own = m.time + HUNT.own;
      this.whistle(p, at);
      o.whistle = Math.max(o.whistle, m.time + 8);
      // a risk nobody is near to is none
      if (this.hunted(at, 20)) m.grantXp(p, 10, 'Bold whistle');
    }
    if (s.tricks <= 0) return;
    if (copy) {
      s.tricks--;
      this.state.decoys.push({ n: this.seq++, by: p.id, as: s.as, at: { ...at }, yaw: s.yaw, until: m.time + HUNT.decoy });
      m.events.push({ t: 'trick', id: p.id, k: 'decoy', at: { ...at } });
    } else if (stray) {
      s.tricks--;
      const a = m.randomFloat() * Math.PI * 2, d = HUNT.stray[0] + m.randomFloat() * (HUNT.stray[1] - HUNT.stray[0]);
      this.whistle(p, { x: at.x + Math.sin(a) * d, y: at.y, z: at.z + Math.cos(a) * d });
      m.events.push({ t: 'trick', id: p.id, k: 'stray', at: { ...at } });
    } else if (smoke) {
      s.tricks--;
      m.gear.cloud({ x: at.x, y: at.y + 0.3, z: at.z }, HUNT.smoke, p.id);
      m.events.push({ t: 'trick', id: p.id, k: 'smoke', at: { ...at } });
    }
  }

  private whistle(p: PlayerState, at: Vec3): void {
    this.m.events.push({ t: 'whistle', id: p.id, at: { x: at.x, y: at.y + 0.5, z: at.z }, k: Math.floor(this.m.randomFloat() * 4) });
    // (bots hear it as people do: roughly there)
    this.m.noises.push({ pos: { x: at.x, y: at.y + 1.5, z: at.z }, t: this.m.time, id: p.id, sup: false });
    // (whoever has just heard one here looks twice)
    if (vdist(at, p.move.pos) < 1) this.own(p.id).seen = this.m.time;
  }
  private hunted(at: Vec3, r: number): boolean {
    for (const q of this.m.players.values()) if (q.alive && !this.hides(q) && vdist(q.move.pos, at) < r) return true;
    return false;
  }

  // ------------------------------------------------------------------ shots
  /** What a shot can meet instead of bodies: things, and copies of them. */
  targets(shooter: PlayerState, out: HitTarget[]): void {
    if (this.hides(shooter)) return;
    for (const t of out) {
      const s = this.shape(t.id);
      if (s) t.thing = { ...thingSize(this.what(s)), yaw: s.yaw };
    }
    for (const d of this.state.decoys) out.push({ id: `copy:${d.n}`, pos: d.at, height: thingSize(this.what(d)).y, alive: true, thing: { ...thingSize(this.what(d)), yaw: d.yaw } });
  }
  /** A blow or a shot that met a copy. */
  breaks(id: string, by: PlayerState): boolean {
    const i = id.startsWith('copy:') ? this.state.decoys.findIndex((d) => `copy:${d.n}` === id) : -1;
    if (i < 0) return false;
    const [d] = this.state.decoys.splice(i, 1), owner = this.m.players.get(d!.by);
    this.m.events.push({ t: 'found', id: d!.by, as: d!.as, at: { ...d!.at }, by: by.id, copy: true });
    if (owner?.alive) this.m.grantXp(owner, 25, 'Took the bait');
    return true;
  }
  /** What a blow does to a thing of this size. */
  dent(v: PlayerState, dmg: number): number {
    const s = this.shape(v.id);
    return s ? Math.max(1, Math.round((dmg * 100) / this.what(s).hp)) : dmg;
  }
  /** A thing that is only a thing was shot at: it costs. */
  innocent(p: PlayerState, at: Vec3): void {
    const h = this.hunter(p.id);
    if (this.hides(p) || this.state.phase !== 'hunt' || this.calm(p.id)) return;
    p.hp -= HUNT.cost;
    const calm = p.hp < HUNT.floor;
    if (calm) (h.calm = this.m.time + HUNT.calm), (p.hp = HUNT.calmHp);
    this.m.events.push({ t: 'innocent', id: p.id, at: { ...at }, ...(calm && { calm }) });
  }

  // ------------------------------------------------------------------ rounds
  open(): void {
    if (!this.state.n) this.begin();
  }

  private begin(): void {
    const { m } = this, n = this.state.n + 1;
    this.state = { n, phase: 'hide', until: m.time + HUNT.hide, hide: (n - 1) % 2, winner: -1, why: null, shapes: [], decoys: [], left: 0, of: 0, kept: this.state.kept };
    this.hunters.clear();
    this.mine.clear();
    this.doubt.clear();
    m.gear.clear();
    m.machines?.round(m);
    for (const p of m.players.values()) p.alive = false;
    for (const p of m.players.values()) this.enter(p);
    this.count();
    m.events.push({ t: 'hunt', n, phase: 'hide' });
  }

  private enter(p: PlayerState): void {
    this.m.respawn(p);
    for (const k of Object.keys(p.gear.count) as (keyof typeof p.gear.count)[]) p.gear.count[k] = 0;
    p.gear.armor = 0;
    if (!this.hides(p)) return;
    this.state.shapes = this.state.shapes.filter((s) => s.id !== p.id);
    this.state.shapes.push({ id: p.id, as: this.draw(), yaw: p.yaw, set: false, swaps: HUNT.swaps, tricks: HUNT.tricks });
  }

  private count(): void {
    const s = this.state;
    s.left = 0;
    for (const p of this.m.players.values()) if (p.alive && this.hides(p)) s.left++;
    s.of = Math.max(s.of, s.left);
  }

  fell(p: PlayerState, by: PlayerState | null): void {
    const s = this.shape(p.id);
    if (!s) return;
    this.m.events.push({ t: 'found', id: p.id, as: s.as, at: { ...p.move.pos }, by: by?.id ?? '' });
    this.state.shapes = this.state.shapes.filter((x) => x !== s);
    if (by && !this.hides(by)) by.hp = Math.min(100, by.hp + HUNT.back);
  }

  private finish(winner: number, why: HuntState['why']): void {
    const { m } = this, s = this.state;
    Object.assign(s, { phase: 'over', until: m.time + HUNT.over, winner, why, decoys: [] });
    m.teamScore[winner]!++;
    for (const p of m.players.values()) {
      if (p.team !== winner) continue;
      m.grantXp(p, 75, 'Round won', 'win');
      if (this.hides(p) && p.alive) p.stats.captures++, m.grantXp(p, 100, 'Never found');
    }
    m.events.push({ t: 'hunt', n: s.n, phase: 'over', winner, why });
  }

  /** The side that has won the match: more rounds, or the one that stayed hidden longer; null while it goes on. */
  won(): number | null {
    const s = this.state, [a, b] = this.m.teamScore as [number, number], rest = HUNT.rounds - s.n;
    if (!s.n || s.phase !== 'over' || this.m.time < s.until - 2) return null;
    if (Math.abs(a - b) > rest) return a > b ? 0 : 1;
    return rest > 0 ? null : a !== b ? (a > b ? 0 : 1) : Math.abs(s.kept[0] - s.kept[1]) < 1 ? -1 : s.kept[0] > s.kept[1] ? 0 : 1;
  }

  tick(dt: number): void {
    const { m } = this, s = this.state, now = m.time;
    if (!m.authority) return;
    if (!s.n) return this.begin();
    if (s.phase === 'over') {
      if (now >= s.until && !m.ended) this.begin();
      return;
    }
    if (s.phase === 'hide') {
      for (const p of m.players.values()) if (!p.alive) this.enter(p);
      this.count();
      if (now < s.until) return;
      s.phase = 'hunt';
      s.until = now + HUNT.time;
      for (const p of m.players.values()) if (this.hides(p)) this.own(p.id).whistle = now + 12 + m.randomFloat() * 16;
      m.events.push({ t: 'hunt', n: s.n, phase: 'hunt' });
      return;
    }
    this.count();
    s.decoys = s.decoys.filter((d) => now < d.until);
    const k = clamp(1 - (s.until - now) / HUNT.time, 0, 1), gap = (HUNT.whistle[0] + (HUNT.whistle[1] - HUNT.whistle[0]) * k) * (s.left <= HUNT.last && s.of > HUNT.last ? HUNT.hurry : 1);
    for (const p of m.players.values()) {
      if (!p.alive) continue;
      if (!this.hides(p)) {
        const h = this.hunter(p.id);
        if (now < h.listen) this.listen(p, h);
        else if (h.pings.length) h.pings = [];
        continue;
      }
      s.kept[p.team as 0 | 1] += dt;
      const o = this.own(p.id);
      if (now >= o.whistle) (o.whistle = now + gap * (0.85 + m.randomFloat() * 0.3)), this.whistle(p, p.move.pos);
      // time spent with somebody near is worth something, time spent far from everybody is not
      if (this.hunted(p.move.pos, 15) && (o.near += dt) >= 10) (o.near = 0), m.grantXp(p, 5, 'Under their noses');
    }
    if (!s.of || !s.left) this.finish(1 - s.hide, 'found');
    else if (now >= s.until) this.finish(s.hide, 'time');
    else if (![...m.players.values()].some((p) => p.alive && !this.hides(p))) this.finish(s.hide, 'gone');
  }

  private listen(p: PlayerState, h: Hunter): void {
    if (this.m.time < h.pinged) return;
    h.pinged = this.m.time + 0.4;
    h.pings = [];
    // what is heard is what moves: whoever sits still is not found by it
    for (const s of this.state.shapes) {
      const o = this.m.players.get(s.id);
      if (o?.alive && !s.set && Math.hypot(o.move.vel.x, o.move.vel.z) > 0.3 && vdist(o.move.pos, p.move.pos) < HUNT.hear) h.pings.push({ ...o.move.pos });
    }
  }

  /** The round as this player may know it: things of the other side only if their owner is known to be near (`seen`), copies like all furniture. */
  known(p: PlayerState, seen: ReadonlySet<string>): HuntState {
    const s = this.state, h = this.hunters.get(p.id);
    if (this.hides(p)) return s;
    return {
      ...s,
      shapes: s.shapes.filter((x) => seen.has(x.id)).map((x) => ({ ...x, swaps: 0, tricks: 0 })),
      // (whose copy it is would tell that it is one)
      decoys: s.decoys.map((d) => ({ ...d, by: '' })),
      me: { calm: h?.calm ?? 0, listen: h?.listen ?? 0, again: h?.again ?? 0, pings: h?.pings ?? [] },
    };
  }

  // ------------------------------------------------------------------ what bots make of it
  /**
   * Does this bot take the thing for somebody? Called for whatever it has in view. What moves gives itself away at once; what stands still only
   * to whoever looks at it from close by for a while, sooner in the hands of a good hunter.
   */
  suspects(p: PlayerState, o: PlayerState, wits: number, dt: number): boolean {
    const s = this.shape(o.id), key = `${p.id}|${o.id}`;
    if (!s) return true;
    const d = vdist(p.move.pos, o.move.pos), fast = Math.hypot(o.move.vel.x, o.move.vel.z);
    let q = this.doubt.get(key) ?? 0;
    if (!s.set && fast > 0.3) q += dt * clamp(2.6 - d / 14, 0.25, 2.4) * (0.5 + wits);
    else if (d < 11) q += dt * (1.15 - d / 11) * (0.25 + 0.5 * wits) * (this.what(s).n > 5 ? 0.65 : 1) * (this.m.time - this.own(o.id).seen < 6 ? 2 : 1);
    else q -= dt * 0.12;
    if (this.m.time - o.lastDamageTime < 1.5) q = Math.max(q, 1);
    this.doubt.set(key, (q = clamp(q, 0, 1.6)));
    return q >= 1;
  }
  /** Lost sight of: next time it is only a thing again. */
  forget(p: PlayerState, o: PlayerState, dt: number): void {
    const key = `${p.id}|${o.id}`, q = this.doubt.get(key);
    if (q) this.doubt.set(key, Math.max(0, q - dt * 0.35));
  }

  /** The piece of furniture on this line, for whoever strikes or shoots at it. */
  thingOn(from: Vec3, dir: Vec3, far: number): Vec3 | null {
    const h = this.m.world.raycast(from, dir, far, BoxFlag.SHOOT_THROUGH);
    return h && (h.box as { piece?: number }).piece !== undefined ? h.point : null;
  }
}
