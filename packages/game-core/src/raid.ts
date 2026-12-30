/**
 * Salvage (documentation/EXTRACTION_MODE_BIBLE.md), first version: a raid on Meridian Island against bots only. One lands from a boat, searches,
 * and has to leave again with what one carries. Things, bag and ground are those of Battle Royale (royale.ts); here is what makes a raid of
 * it: guards who hold their ground, others who search too, safes, ways out, the end. What it does to the stash is stash.ts.
 */
import { rng, vdist2d, type Vec3 } from './math.js';
import { createMoveState } from './movement.js';
import { newWeapon } from './reload.js';
import type { Match, PlayerInput, PlayerState } from './match.js';
import { CELLS, goodOf, kgOf, rollGood, sizeOf, worthOf, type GoodId } from './goods.js';
import { calibreOf, CALIBRE_IDS, CALIBRES, rollGun, type Level, type LootItem } from './loot.js';
import type { Bag, Royal } from './royale.js';
import { newBag } from './royale.js';
import type { GearId } from './gear.js';
import { WEAPONS, type Loadout } from './weapons.js';
import type { Poi } from './maps/types.js';

export const RAID = {
  /** How long (s), and how long before the end it is said. */
  time: 1080,
  warn: 180,
  guards: 22,
  rivals: 7,
  /** At a way out: so near (m), so long (s), and a wound starts it again. */
  near: 7,
  hold: 12,
  /** What the near boatman wants of what one carries. */
  share: 0.2,
  /** The ferry: when it lies there, how long, how long before it is heard. */
  ferry: [360, 780] as readonly number[],
  lies: 60,
  horn: 90,
  /** A safe: how long one works at it, how far that is heard. */
  safe: 8,
  safeReach: 1.9,
  noise: 45,
  /** Guards do not go farther from what they guard (m). */
  leash: 80,
} as const;

/** What one brings. */
export interface Kit {
  guns: { id: string; fit: Loadout; mag: number }[];
  ammo: Bag['ammo'];
  vest: 0 | Level;
  pack: 0 | Level;
  armor: number;
  gear: Partial<Record<Exclude<GearId, 'ammo'>, number>>;
}

export type WayKind = 'boat' | 'paid' | 'ferry';
export interface Way {
  id: number;
  kind: WayKind;
  at: Vec3;
  /** To the water. */
  yaw: number;
  /** Nearest place that has a name. */
  name: string;
  used: boolean;
}
export interface Safe {
  id: number;
  pos: Vec3;
  yaw: number;
  open: boolean;
  /** Seconds of work in it. */
  done: number;
  kind: Poi['kind'] | null;
}
export type RaidEvent =
  | { t: 'raid'; what: 'horn' | 'ferry' | 'cast' | 'late' | 'alarm' | 'wait'; id: number }
  | { t: 'safe'; id: number; by: string }
  | { t: 'away'; id: string; way: number; worth: number };

interface Post { poi: number; beat: Vec3[]; i: number; until: number }
interface Alarm { at: Vec3; t: number; who: string }

/** The place in the open where somebody begins or leaves, and how far the water is from there. */
const yawOut = (p: { x: number; z: number }): number => Math.atan2(p.x, p.z);

export class Raid {
  readonly ways: Way[] = [];
  readonly safes: Safe[] = [];
  readonly guards = new Map<string, Post>();
  /** Who has left, and with what. */
  readonly away = new Map<string, { way: number; at: number; worth: number }>();
  /** How long somebody stands at a way out (s), and at which. */
  readonly waiting = new Map<string, { way: number; t: number; no?: 'pay' }>();
  /** What tasks ask about: safes opened, places seen, shots that could be heard. */
  readonly did = new Map<string, { safes: number; places: Set<string>; loud: number }>();
  private seen = 0;
  readonly landing: Vec3;
  readonly start: number;
  /** Set before the first step: what whoever plays brings with them. */
  kit: Kit | null = null;
  private readonly rnd: () => number;
  private readonly alarms = new Map<number, Alarm>();
  private readonly said = new Set<string>();
  private readonly coves: Vec3[];
  private rivals = 0;
  private lostAt = -1;

  constructor(private readonly m: Match) {
    this.rnd = rng(m.cfg.seed ^ 0x5a17);
    this.start = m.time;
    const w = m.world, pois = m.map.pois ?? [];
    this.coves = (m.map.coves ?? []).map((c) => ({ x: c.x, y: w.groundHeight(c.x, c.z, 60, 80, 0.4) ?? 2, z: c.z }));
    const l = (this.landing = this.coves[Math.floor(this.rnd() * this.coves.length)]!);
    const rest = this.coves.filter((c) => c !== l).sort((a, b) => vdist2d(a, l) - vdist2d(b, l));
    const name = (c: Vec3) => pois.reduce((b, p) => (Math.hypot(p.x - c.x, p.z - c.z) - p.r < Math.hypot(b.x - c.x, b.z - c.z) - b.r ? p : b), pois[0]!).name;
    const add = (kind: WayKind, c: Vec3) => this.ways.push({ id: this.ways.length, kind, at: c, yaw: yawOut(c), name: name(c), used: false });
    // near but dear, two that cost nothing farther along the coast, and the ferry where there is a quay
    add('paid', rest[0]!);
    const taken = (c: Vec3) => this.ways.some((o) => vdist2d(o.at, c) < 400), able = (lo: number, hi: number) => rest.filter((c) => !taken(c) && vdist2d(c, l) > lo && vdist2d(c, l) < hi);
    for (let n = 0; n < 2; n++) {
      const some = able(600, 1700), c = some.length ? some[Math.floor(this.rnd() * some.length)]! : able(600, 9e9)[0];
      if (c) add('boat', c);
    }
    const quay = able(450, 9e9)[0];
    if (quay) add('ferry', quay);
    this.locks();
  }

  /** Safes stand where the good things are, one or two in every such place. */
  private locks(): void {
    const { loot = [], pois = [] } = this.m.map;
    pois.forEach((p, i) => {
      if (p.tier < 2) return;
      const at = loot.filter((l) => l.poi === i && l.tier >= 2);
      // under a roof wherever there is one: nobody leaves a safe in the rain
      const under = (v: Vec3) => !!this.m.world.raycast({ x: v.x, y: v.y + 1.3, z: v.z }, { x: 0, y: 1, z: 0 }, 14), most = p.tier > 2 ? 2 : 1;
      let left = most;
      for (const dry of [true, false]) for (const pool = [...at]; left && pool.length && (dry || left === most); ) {
        const s = pool.splice(Math.floor(this.rnd() * pool.length), 1)[0]!, spot = under(s.pos) === dry ? this.wall(s.pos) : null;
        if (!spot || this.safes.some((o) => vdist2d(o.pos, spot.pos) < 4)) continue;
        this.safes.push({ id: this.safes.length, ...spot, open: false, done: 0, kind: p.kind });
        left--;
      }
    });
  }
  /** Against the nearest wall, its back to it, on the same floor. */
  private wall(at: Vec3): { pos: Vec3; yaw: number } | null {
    const w = this.m.world, eye = { x: at.x, y: at.y + 0.5, z: at.z };
    let best: { pos: Vec3; yaw: number } | null = null, least = 6;
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2, d = { x: Math.sin(a), y: 0, z: Math.cos(a) }, hit = w.raycast(eye, d, 6);
      if (!hit || hit.t < 1.2 || hit.t >= least || Math.abs(hit.normal.y) > 0.1 || Math.abs(hit.normal.x * d.x + hit.normal.z * d.z) < 0.97) continue;
      const k = hit.t - 0.42, x = at.x + d.x * k, z = at.z + d.z * k, y = w.groundHeight(x, z, at.y + 0.6, 1.4);
      if (y === null || Math.abs(y - at.y) > 0.25) continue;
      const free = [-0.45, 0.45].every((o) => !w.raycast({ x: x + d.z * o - d.x * 0.3, y: y + 0.5, z: z - d.x * o - d.z * 0.3 }, { x: 0, y: 1, z: 0 }, 0.9));
      if (free) (least = hit.t), (best = { pos: { x, y, z }, yaw: Math.atan2(-d.x, -d.z) });
    }
    return best;
  }

  // ------------------------------------------------------------------ who is here
  isGuard(id: string): boolean {
    return this.guards.has(id);
  }
  enemies(a: PlayerState, b: PlayerState): boolean {
    return !(this.guards.has(a.id) && this.guards.has(b.id));
  }
  /** Seconds since the landing. */
  get time(): number {
    return this.m.time - this.start;
  }
  get left(): number {
    return Math.max(0, this.start + RAID.time - this.m.time);
  }

  /** On land with what they brought. */
  board(p: PlayerState): void {
    const ro = this.m.royale!, r: Royal = { stage: 'down', seat: ro.of.size, dive: 0, bank: 0, opened: -1, landed: this.m.time, bag: newBag(), auto: p.isBot, bite: 0, place: 0, heldTake: false, pace: 1, look: 0 };
    ro.of.set(p.id, r);
    for (const k of Object.keys(p.gear.count) as GearId[]) p.gear.count[k] = 0;
    let at: Vec3, yaw: number;
    if (!p.isBot) {
      at = this.beside(this.landing, 2);
      yaw = yawOut(this.landing) + Math.PI;
      this.equip(p, r, this.kit ?? FREE);
    } else if (this.rivals < Math.min(RAID.rivals, this.coves.length - 1)) {
      // the others came by boat too, each to a bay of their own
      const free = this.coves.filter((c) => c !== this.landing), c = free[Math.floor((this.rivals++ / RAID.rivals) * free.length)]!;
      at = this.beside(c, 4);
      yaw = yawOut(c) + Math.PI;
      const g = rollGun(['vx9', 'kv7', 'm12', 'sr3'][Math.floor(this.rnd() * 4)]!, this.rnd() < 0.4 ? 1 : 0, this.rnd);
      this.equip(p, r, { guns: [g], ammo: { ...newBag().ammo, [calibreOf(WEAPONS[g.id]!)]: CALIBRES[calibreOf(WEAPONS[g.id]!)].stack * 3 }, vest: 1, pack: 1, armor: 50, gear: { bandage: 3, frag: 1 } });
    } else {
      const post = this.post(), tier = this.m.map.pois![post.poi]!.tier;
      this.guards.set(p.id, post);
      // (what lies there is not theirs)
      r.auto = false;
      p.name = tier > 2 ? 'Custodian' : 'Guard';
      at = this.beside(post.beat[0]!, 2);
      yaw = this.rnd() * 6.283;
      const g = rollGun(this.rnd() < 0.62 ? 'kv7' : this.rnd() < 0.6 ? 'vx9' : 'm12', tier > 2 && this.rnd() < 0.5 ? 1 : 0, this.rnd), cal = calibreOf(WEAPONS[g.id]!);
      this.equip(p, r, { guns: [g], ammo: { ...newBag().ammo, [cal]: CALIBRES[cal].stack * 4 }, vest: tier > 2 ? 2 : 1, pack: 0, armor: tier > 2 ? 75 : 25, gear: { bandage: 1, ...(this.rnd() < 0.3 ? { frag: 1 } : {}) } });
    }
    p.move = createMoveState(at);
    p.move.onGround = true;
    p.yaw = yaw;
    ro.pour(p, r);
  }
  private equip(p: PlayerState, r: Royal, k: Kit): void {
    p.weapons = (k.guns.length ? k.guns : FREE.guns).map((g) => Object.assign(newWeapon(g.id, { [g.id]: g.fit }), { mag: g.mag, reserve: 0 }));
    p.current = p.input.slot = 0;
    Object.assign(r.bag.ammo, k.ammo);
    r.bag.vest = k.vest;
    r.bag.pack = k.pack;
    p.gear.armor = k.armor;
    for (const id in k.gear) p.gear.count[id as GearId] = k.gear[id as keyof Kit['gear']]!;
  }
  private beside(at: Vec3, r: number): Vec3 {
    const w = this.m.world;
    for (let i = 0; i < 12; i++) {
      const a = this.rnd() * 6.283, d = Math.sqrt(this.rnd()) * r, x = at.x + Math.sin(a) * d, z = at.z + Math.cos(a) * d, y = w.groundHeight(x, z, at.y + 1.2, 3, 0.4);
      if (y !== null && Math.abs(y - at.y) < 1 && !w.raycast({ x, y: y + 0.3, z }, { x: 0, y: 1, z: 0 }, 1.6)) return { x, y, z };
    }
    return at;
  }

  /** Guards in twos and threes where there is something to guard: first the dangerous places, then the others. */
  private readonly turn: number[] = [];
  private post(): Post {
    const { pois = [], loot = [] } = this.m.map;
    if (!this.turn.length) {
      const all = pois.map((p, i) => ({ i, p })).filter(({ p, i }) => p.tier > 1 && loot.filter((l) => l.poi === i).length > 5).sort((a, b) => b.p.tier - a.p.tier || this.rnd() - 0.5);
      for (let k = 0; this.turn.length < RAID.guards; k++) for (let n = 0; n < (all[k % all.length]!.p.tier > 2 ? 3 : 2) && this.turn.length < RAID.guards; n++) this.turn.push(all[k % all.length]!.i);
    }
    const poi = this.turn[this.guards.size % this.turn.length]!, nav = this.m.navReady ? this.m.nav : null;
    // two or three go the same round, one behind the other, on the ground and along what lies there
    const first = [...this.guards.values()].filter((g) => g.poi === poi), old = first[first.length - 1];
    if (old && first.length % (pois[poi]!.tier > 2 ? 3 : 2)) return { poi, beat: old.beat, i: 0, until: 0 };
    const at = loot.filter((l) => l.poi === poi).map((l) => l.pos).filter((q) => Math.abs(q.y - this.m.world.terrainAt(q.x, q.z)) < 1.2), c = at[Math.floor(this.rnd() * at.length)] ?? { x: pois[poi]!.x, y: this.m.world.terrainAt(pois[poi]!.x, pois[poi]!.z), z: pois[poi]!.z };
    const beat = [c, ...at.filter((q) => vdist2d(q, c) > 8 && vdist2d(q, c) < 45 && (!nav || nav.leads(nav.nearest(c), nav.nearest(q)))).sort(() => this.rnd() - 0.5).slice(0, 4)];
    for (let n = 0; nav && beat.length < 4 && n < 12; n++) {
      const q = nav.randomNear(c, 32, this.rnd), at = q < 0 ? null : nav.pos(q);
      if (at && Math.abs(at.y - this.m.world.terrainAt(at.x, at.z)) < 1.2 && beat.every((b) => vdist2d(b, at) > 7)) beat.push({ ...at });
    }
    return { poi, beat, i: 0, until: 0 };
  }

  /** Where a guard has to be: on the round, or where something was heard. */
  duty(p: PlayerState): { goal: Vec3; base: Vec3; alarm: boolean; close: number } {
    const g = this.guards.get(p.id)!, a = this.alarms.get(g.poi), now = this.m.time, base = g.beat[0]!;
    if (a && now - a.t < 45 && vdist2d(a.at, base) < RAID.leash) return { goal: a.at, base, alarm: true, close: 5 };
    const goal = g.beat[g.i % g.beat.length]!;
    if (vdist2d(p.move.pos, goal) < 3 || now > g.until + 40) {
      if (g.until < now) g.until = now + 4 + this.rnd() * 8;
      else if (g.until - now < 0.3) g.i++, (g.until = now);
    }
    return { goal, base, alarm: false, close: 1.8 };
  }

  /** Something loud, or somebody seen: the guards of the place there go and look. */
  alarm(at: Vec3, reach: number, who: string): void {
    if (this.guards.has(who)) return;
    for (const g of this.guards.values()) {
      if (vdist2d(g.beat[0]!, at) > reach + 40) continue;
      const old = this.alarms.get(g.poi), now = this.m.time;
      if (!old || now - old.t > 90) this.m.events.push({ t: 'raid', what: 'alarm', id: g.poi });
      this.alarms.set(g.poi, { at: { ...at }, t: now, who });
    }
  }

  /** Whoever searches too: enough in the bag, or not much time left, and they go. */
  leaving(p: PlayerState): Way | null {
    const b = this.m.royale!.of.get(p.id)!.bag, full = sizeOf(b.goods) >= CELLS[b.pack] - 1, late = this.left < 400, rich = worthOf(b.goods) > 1500 + (p.id.length * 137 + p.id.charCodeAt(p.id.length - 1) * 61) % 1700;
    if (!(full || late || rich || (p.hp < 45 && b.goods.length > 2))) return null;
    return this.ways.filter((w) => w.kind === 'boat').reduce<Way | null>((a, w) => (!a || vdist2d(w.at, p.move.pos) < vdist2d(a.at, p.move.pos) ? w : a), null);
  }

  // ------------------------------------------------------------------ weight
  load(p: PlayerState): number {
    const b = this.m.royale!.of.get(p.id)?.bag;
    if (!b) return 0;
    return kgOf(b.goods) + p.weapons.length * 3.6 + CALIBRE_IDS.reduce((n, c) => n + b.ammo[c] * (c === 'shell' ? 0.045 : 0.014), 0) + b.vest * 2.5 + b.pack * 0.9;
  }
  /** What is left of the pace under it. */
  pace(p: PlayerState): number {
    return paceOf(this.load(p));
  }

  // ------------------------------------------------------------------ safes, hands
  safeBy(p: PlayerState): Safe | null {
    if (this.guards.has(p.id)) return null;
    for (const s of this.safes) if (!s.open && Math.abs(s.pos.y - p.move.pos.y) < 1.2 && vdist2d(s.pos, p.move.pos) < RAID.safeReach) {
      // what one looks at decides: the safe, or something that lies beside it
      const d = vdist2d(s.pos, p.move.pos) || 1e-3, on = ((s.pos.x - p.move.pos.x) * Math.sin(p.yaw) + (s.pos.z - p.move.pos.z) * Math.cos(p.yaw)) / d;
      if (this.at.get(p.id) === s.id || on > 0.94 || !this.m.royale!.aimed(p)) return s;
    }
    return null;
  }
  private readonly at = new Map<string, number>();
  private readonly held = new Set<string>();
  /** Works at a safe while the hand holds; it keeps what is done. */
  hands(p: PlayerState, inp: PlayerInput, dt: number): PlayerInput {
    // (the hand that has just opened one lets go first: nothing of what is in it is taken unseen)
    if (this.held.has(p.id)) {
      if (inp.take) return { ...inp, take: false };
      this.held.delete(p.id);
    }
    const s = inp.take ? this.safeBy(p) : null;
    if (!s) return this.at.delete(p.id), inp;
    this.at.set(p.id, s.id);
    const was = s.done;
    s.done += dt;
    if (Math.floor(was / 2) !== Math.floor(s.done / 2)) this.alarm(s.pos, RAID.noise, p.id);
    if (s.done >= RAID.safe) {
      s.open = true;
      this.held.add(p.id);
      this.at.delete(p.id);
      const front = { x: s.pos.x + Math.sin(s.yaw) * 0.75, y: s.pos.y, z: s.pos.z + Math.cos(s.yaw) * 0.75 };
      this.m.royale!.scatter(Array.from({ length: 2 + (this.rnd() < 0.5 ? 1 : 0) }, () => ({ what: { k: 'good' as const, id: rollGood(s.kind, 4, this.rnd) }, n: 1 })), front);
      this.deeds(p.id).safes++;
      this.m.events.push({ t: 'safe', id: s.id, by: p.id });
    }
    return { ...inp, take: false, fwd: 0, right: 0, jump: false, sprint: false, fire: false, ads: false, reload: false, throwing: false, heal: false };
  }
  working(id: string): Safe | null {
    const i = this.at.get(id);
    return i === undefined ? null : this.safes[i]!;
  }

  // ------------------------------------------------------------------ ways out
  open(w: Way, now = this.m.time): boolean {
    return w.kind !== 'ferry' || RAID.ferry.some((t) => now - this.start >= t && now - this.start < t + RAID.lies);
  }
  /** Seconds until the ferry lies there; null when none comes any more. */
  ferryIn(now = this.m.time): number | null {
    const n = RAID.ferry.find((t) => t + RAID.lies > now - this.start);
    return n === undefined ? null : Math.max(0, n - (now - this.start));
  }
  /** The thing the boatman takes: the one that is worth about his share. */
  fee(goods: readonly GoodId[]): GoodId | null {
    const want = worthOf(goods) * RAID.share, off = (g: GoodId) => Math.abs(goodOf(g).value - want);
    return goods.reduce<GoodId | null>((a, g) => (a === null || off(g) < off(a) ? g : a), null);
  }

  tick(dt: number): void {
    const { m } = this, now = m.time - this.start, say = (k: string, what: Extract<RaidEvent, { t: 'raid' }>['what'], id = 0) => {
      if (!this.said.has(k)) this.said.add(k), m.events.push({ t: 'raid', what, id });
    };
    RAID.ferry.forEach((t, i) => {
      const w = this.ways.find((x) => x.kind === 'ferry');
      if (!w) return;
      if (now >= t - RAID.horn) say(`h${i}`, 'horn', w.id);
      if (now >= t) say(`f${i}`, 'ferry', w.id);
      if (now >= t + RAID.lies) say(`c${i}`, 'cast', w.id);
    });
    // whoever shoots is heard, with a muffler not so far
    for (const e of m.events) if (e.t === 'shot' && !this.guards.has(e.id)) (this.deeds(e.id).loud += e.sup ? 0 : 1), this.alarm(e.o, e.sup ? 35 : 120, e.id);
    if (now >= this.seen) {
      this.seen = now + 0.5;
      for (const p of m.players.values()) if (!p.isBot && p.alive) for (const q of m.map.pois ?? []) if (Math.hypot(q.x - p.move.pos.x, q.z - p.move.pos.z) < q.r * 0.7) this.deeds(p.id).places.add(q.name);
    }
    if (now >= RAID.time - RAID.warn) say('late', 'late');
    for (const p of m.players.values()) {
      if (!p.alive || this.guards.has(p.id)) continue;
      const w = this.ways.find((x) => vdist2d(x.at, p.move.pos) < RAID.near && Math.abs(x.at.y - p.move.pos.y) < 4), old = this.waiting.get(p.id);
      if (!w || !this.open(w)) {
        if (old) this.waiting.delete(p.id);
        continue;
      }
      const goods = m.royale!.of.get(p.id)!.bag.goods, no = w.kind === 'paid' && !goods.length;
      const s = old?.way === w.id ? old : { way: w.id, t: 0 };
      if (old !== s) this.waiting.set(p.id, s), m.events.push({ t: 'raid', what: 'wait', id: w.id });
      s.no = no ? 'pay' : undefined;
      if (no || m.time - p.lastDamageTime < 1) s.t = 0;
      else if ((s.t += dt) >= RAID.hold) this.leave(p, w);
    }
    // whoever has not left when the coast guard comes stays here
    if (this.left <= 0) for (const p of m.players.values()) if (p.alive && !this.guards.has(p.id)) p.alive = false;
    const me = [...m.players.values()].filter((p) => !p.isBot);
    if (me.length && me.every((p) => !p.alive)) this.lostAt = this.lostAt < 0 ? m.time : this.lostAt;
  }

  private leave(p: PlayerState, w: Way): void {
    const b = this.m.royale!.of.get(p.id)!.bag;
    if (w.kind === 'paid') {
      const f = this.fee(b.goods);
      if (f) b.goods.splice(b.goods.indexOf(f), 1);
    }
    this.away.set(p.id, { way: w.id, at: this.m.time, worth: worthOf(b.goods) });
    this.waiting.delete(p.id);
    p.alive = false;
    p.respawnAt = Infinity;
    this.m.events.push({ t: 'away', id: p.id, way: w.id, worth: worthOf(b.goods) });
  }

  deeds(id: string): { safes: number; places: Set<string>; loud: number } {
    let d = this.did.get(id);
    if (!d) this.did.set(id, (d = { safes: 0, places: new Set(), loud: 0 }));
    return d;
  }

  /** Over for whoever plays: they are away, or have lain there for a moment. */
  over(): boolean {
    if (this.lostAt < 0) return false;
    const got = [...this.m.players.values()].some((p) => !p.isBot && this.away.has(p.id));
    return this.m.time - this.lostAt > (got ? 4.2 : 3.5);
  }

  /** Those who are away by what they brought out, then whoever is still there, then the dead; guards at the end. */
  order(a: PlayerState, b: PlayerState): number {
    const v = (p: PlayerState) => (this.guards.has(p.id) ? -1e6 : this.away.has(p.id) ? 1e6 + this.away.get(p.id)!.worth : p.alive ? 1e5 : 0) + p.stats.kills;
    return v(b) - v(a);
  }

  /** What somebody has on them now, as it goes back into the stash. */
  carried(p: PlayerState): { kit: Kit; goods: GoodId[]; parts: string[] } {
    const b = this.m.royale!.of.get(p.id)!.bag, gear: Kit['gear'] = {};
    for (const k in p.gear.count) if (k !== 'ammo' && p.gear.count[k as GearId] > 0) gear[k as keyof Kit['gear']] = p.gear.count[k as GearId];
    return { kit: { guns: p.weapons.map((w) => ({ id: w.id, fit: { ...w.loadout }, mag: w.mag })), ammo: { ...b.ammo }, vest: b.vest, pack: b.pack, armor: p.gear.armor, gear }, goods: [...b.goods], parts: [...b.parts] };
  }
}

/** Light is no burden; over forty kilograms one only walks (bible, B). */
export function paceOf(kg: number): number {
  const T: [number, number][] = [[12, 1], [20, 0.97], [30, 0.91], [40, 0.82], [55, 0.66]];
  if (kg <= T[0]![0]) return 1;
  for (let i = 1; i < T.length; i++) if (kg <= T[i]![0]) {
    const [a, x] = T[i - 1]!, [b, y] = T[i]!;
    return x + ((y - x) * (kg - a)) / (b - a);
  }
  return T[T.length - 1]![1];
}

/** Whoever has nothing gets this, as often as they like. It is worth nothing to anybody. */
export const FREE: Kit = { guns: [{ id: 'p9', fit: {}, mag: 14 }], ammo: { light: 42, medium: 0, heavy: 0, shell: 0 }, vest: 0, pack: 0, armor: 0, gear: { bandage: 2 } };

export const lootWorth = (i: Pick<LootItem, 'what'>): number => (i.what.k === 'good' ? goodOf(i.what.id).value : 0);
