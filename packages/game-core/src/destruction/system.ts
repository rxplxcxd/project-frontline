/**
 * What happens to the things of a map while a match runs: who takes damage, which cells break,
 * what loses its hold and falls, what is thrown over, which debris heaps remain.
 *
 * The machine with authority (offline game or server) works everything out and sends the outcome
 * as `BreakEvent`s: only which cells of which thing are gone, where a piece came to rest, where a
 * heap lies. Everybody else applies the same events to the same map and ends up with exactly the
 * same solid world, without calculating any damage. Who joins later gets `state()`.
 */
import { clamp, hash01, type Vec3 } from '../math.js';
import { BoxFlag, isTerrain, raySlab, type Box, type CollisionWorld, type SurfaceMaterial } from '../world.js';
import type { MapBox, MapDef, VisualMat } from '../maps/types.js';
import { BLASTS, blastAt, forceDamage, shockAt, type BlastId, type BlastSpec, type ForceKind, type MaterialId } from './materials.js';
import { boundsOf, breakPlan, cellAt, cellBox, cellRange, mergeCells, packCells, poseBounds, TOUCH, unpackCells, PLANE, type Aabb, type BreakPlan, type Contact, type Pose, type Thing } from './structure.js';

export type BreakCause = ForceKind | 'fall';

/** Heap of debris: solid, low enough to climb. */
export interface Rubble {
  id: number;
  min: Vec3;
  max: Vec3;
  mat: SurfaceMaterial;
  /** What it is made of and what that looked like. */
  of: MaterialId;
  vis: VisualMat;
}

export type BreakEvent =
  /** Cells `c` (runs, see packCells) of thing `i` broke; without `c` all of it. `p`: where the force came from, `d`: its direction. */
  | { t: 'break'; i: number; c?: number[]; k: BreakCause; p: Vec3; d: Vec3; by: string }
  /** Cells about to give way: cracks in a pane, in brickwork. */
  | { t: 'crack'; i: number; c: number[]; p: Vec3; k: BreakCause }
  /** A piece was thrown, knocked over or fell; it comes to rest at `to`, `v`: speed it left with. */
  | { t: 'moved'; i: number; to: Pose; k: BreakCause; v: number }
  /** A heap of debris appeared or grew (same id). */
  | { t: 'rubble'; r: Rubble }
  /** Something went up: barrel, cylinder, fuel tank, car, rocket. */
  | { t: 'burst'; k: BlastId; pos: Vec3; by: string; i: number };

/** Everything that is broken, for somebody who joins a running match. */
export interface BreakState {
  /** [thing, runs of broken cells …]; the thing alone: all of it. */
  b: number[][];
  /** Pieces that lie somewhere else: [thing, x, y, z, rot, lay]. */
  m: number[][];
  r: Rubble[];
}

/** Collision box of what is left of a broken or thrown thing. */
export interface PartBox extends Box {
  thing: number;
  vis: VisualMat;
}

export interface ThingState {
  th: Thing;
  /** Hit points left per cell (authority only). */
  hp: Float32Array | null;
  /** 1 = broken. Null: nothing broken yet. */
  mask: Uint8Array | null;
  left: number;
  gone: boolean;
  /** Burnt out, but still standing in the way. */
  wreck: boolean;
  pose: Pose | null;
  parts: PartBox[];
}

/** People and what they feel of it: handed in by the match. */
export interface Bodies {
  /** Calls back for everybody alive near a place. */
  each(f: (id: string, pos: Vec3, height: number) => void): void;
  /** Debris hits somebody. */
  crush(id: string, damage: number, by: string, from: Vec3): void;
}

/** Things settle a moment after their support went, so a collapse runs through a building. */
const DELAY = 0.13;
/** At most so many things are looked at in one step. */
const PER_STEP = 40;
/** Heaps on a map; when there are more, the oldest crumble into the ground. */
const MAX_RUBBLE = 60;
/** Highest heap: anybody can climb it. On a main route: a step. */
const RUBBLE_TOP = 1.05;
const RUBBLE_ROUTE = 0.45;
const G = 21;

const NO_DIR: Vec3 = { x: 0, y: 0, z: 0 };
const r2 = (v: number): number => Math.round(v * 100) / 100;
const round = (p: Vec3): Vec3 => ({ x: r2(p.x), y: r2(p.y), z: r2(p.z) });

export class Destruction {
  readonly plan: BreakPlan;
  readonly states = new Map<number, ThingState>();
  readonly rubble = new Map<number, Rubble>();
  private readonly heaps = new Map<number, Box>();
  private rubbleSeq = 1;
  /** Things that lost some of their hold: when they are looked at, and whose doing it is. */
  private readonly due = new Map<number, { at: number; by: string }>();
  /** Whose doing the present change is: a collapse belongs to whoever took away its support. */
  private who = '';
  private fuses: { id: number; at: number; by: string }[] = [];
  private batch: Map<Thing, number[]> | null = null;
  private time = 0;
  /** Things thrown somewhere else (they are no longer in the plan's indexes). */
  private readonly moved = new Set<number>();
  private readonly cracks = new Map<Thing, number[]>();
  /** Outcome, in order. The match passes these on. */
  emit: (e: BreakEvent) => void = () => {};
  /** Solid parts changed in this area (null: a heap of debris). For whoever plans ways through the map. */
  onChange: ((area: Aabb, th: Thing | null) => void) | null = null;
  /** The same for whoever draws the map. */
  onView: ((area: Aabb, th: Thing | null) => void) | null = null;
  /** An explosion the system itself starts (barrel, car): the match adds what it does to people. */
  onBurst: ((k: BlastId, at: Vec3, by: string) => void) | null = null;
  bodies: Bodies | null = null;

  constructor(readonly map: MapDef, readonly world: CollisionWorld, public authority = true) {
    this.plan = breakPlan(map);
  }

  private changed(area: Aabb, th: Thing | null): void {
    this.onChange?.(area, th);
    this.onView?.(area, th);
  }

  // ------------------------------------------------------------------------------------ reading
  thingOf(b: Box): Thing | null {
    if (isTerrain(b)) return null;
    const own = (b as PartBox).thing;
    const id = own !== undefined ? own : this.plan.idOf(b as MapBox);
    return id < 0 ? null : this.plan.thing(id);
  }

  state(th: Thing): ThingState {
    let s = this.states.get(th.id);
    if (!s) this.states.set(th.id, (s = { th, hp: null, mask: null, left: th.nu * th.nv, gone: false, wreck: false, pose: null, parts: [] }));
    return s;
  }

  isGone(id: number): boolean {
    return this.states.get(id)?.gone ?? false;
  }

  /** Where a thing is now: its box, or the box of the place it was thrown to. */
  boundsNow(th: Thing): Aabb {
    const s = this.states.get(th.id);
    return s?.pose ? poseBounds(this.plan.sizeOf(th), s.pose) : th;
  }

  /** Every place where the solid world differs from the map as built. */
  eachChange(f: (a: Aabb) => void): void {
    for (const s of this.states.values()) {
      if (s.gone || s.mask || s.pose) f(s.th);
      if (s.pose && !s.gone) f(this.boundsNow(s.th));
    }
    for (const r of this.rubble.values()) f(r);
  }

  /** Damage taken so far, 0..1, of a thing's weakest cell (for tests and the debug view). */
  worn(th: Thing): number {
    const hp = this.states.get(th.id)?.hp;
    return hp ? 1 - Math.max(0, Math.min(...hp)) / th.hp : 0;
  }

  // ------------------------------------------------------------------------------------- damage
  /** Collects what one shot or blast breaks, so that a thing gets one event. */
  begin(): void {
    this.batch = new Map();
  }

  /** `p`: where the force came from. For a shot the event carries the place it hit instead (nobody is told where a shooter stands). */
  end(k: BreakCause, p: Vec3, d: Vec3, by: string): void {
    this.who = by;
    const list = this.batch;
    this.batch = null;
    const at = (th: Thing, c: readonly number[]) => (k !== 'shot' ? p : this.nick.get(th) ?? middle(boundsOf(c.map((i) => cellBox(th, i % th.nu, Math.floor(i / th.nu))))));
    if (list) for (const [th, cells] of list) this.break(th, cells, k, at(th, cells), d, by);
    for (const [th, c] of this.cracks) if (!this.states.get(th.id)?.gone) this.emit({ t: 'crack', i: th.id, c: packCells(c), p: round(at(th, c)), k });
    this.cracks.clear();
    this.nick.clear();
  }
  /** Where a shot met a cable. */
  private readonly nick = new Map<Thing, Vec3>();

  private hurt(th: Thing, c: number, dmg: number): boolean {
    if (dmg <= 0 || th.kind === 'cover' || th.keep?.[c]) return false;
    const s = this.state(th);
    if (s.gone || s.wreck || s.mask?.[c]) return false;
    const hp = (s.hp ??= Float32Array.from({ length: th.nu * th.nv }, (_, i) => strength(th, i)));
    const was = hp[c]!;
    if (was <= 0) return false;
    hp[c] = was - dmg;
    if (hp[c]! <= 0) {
      const l = this.batch!.get(th);
      if (l) l.push(c);
      else this.batch!.set(th, [c]);
      return true;
    }
    // cracks announce what gives way next: panes at once, walls when half their strength is gone
    const line = strength(th, c) * (th.mat === 'glass' ? 1 : th.kind === 'wall' || th.kind === 'slab' ? 0.55 : 0);
    if (was >= line - 0.01 && hp[c]! < line - 0.01) {
      const l = this.cracks.get(th);
      if (l) l.push(c);
      else this.cracks.set(th, [c]);
    }
    return false;
  }

  /**
   * One bullet: the boxes it struck, the panes it passed and the small things on its way.
   * Call between begin() and end().
   */
  shot(o: Vec3, dir: Vec3, dist: number, struck: readonly { box: Box; point: Vec3 }[], passed: readonly { t: number; box: Box }[], damage: number, penetration: number): void {
    if (!this.authority) return;
    let dmg = damage;
    for (const s of struck) {
      const th = this.thingOf(s.box);
      if (th) {
        this.hurt(th, cellAt(th, s.point), forceDamage(th.p, 'shot', dmg, penetration));
        dmg *= 1 - 0.6 * th.p.resist;
      }
    }
    for (const s of passed) {
      const th = this.thingOf(s.box);
      if (!th) continue;
      const at = { x: o.x + dir.x * s.t, y: o.y + dir.y * s.t, z: o.z + dir.z * s.t };
      this.hurt(th, cellAt(th, at), forceDamage(th.p, 'shot', damage, penetration) * (th.kind === 'rail' ? 0.5 : 1));
    }
    // bottles, lamps, screens: they have no collision of their own
    this.alongRay(o, dir, dist, (th) => {
      this.hurt(th, 0, forceDamage(th.p, 'shot', damage, penetration));
    });
    this.cables(o, dir, dist, 0.09, (th) => this.hurt(th, 0, forceDamage(th.p, 'shot', damage, penetration)));
  }

  /** Visits the pieces without collision boxes (and thrown ones that have none) a ray goes through. */
  private alongRay(o: Vec3, d: Vec3, dist: number, f: (th: Thing, t: number) => void): void {
    const plan = this.plan, STEP = 6;
    const seen = new Set<number>();
    for (let a = 0; a < dist; a += STEP) {
      const b = Math.min(dist, a + STEP), e = 0.02;
      const x0 = o.x + d.x * a, y0 = o.y + d.y * a, z0 = o.z + d.z * a, x1 = o.x + d.x * b, y1 = o.y + d.y * b, z1 = o.z + d.z * b;
      for (const i of plan.loose.query(Math.min(x0, x1) - e, Math.min(y0, y1) - e, Math.min(z0, z1) - e, Math.max(x0, x1) + e, Math.max(y0, y1) + e, Math.max(z0, z1) + e, tmp)) {
        if (seen.has(i)) continue;
        seen.add(i);
        const th = plan.thing(plan.looseId(i));
        if (!th || th.boxes.length || this.moved.has(th.id)) continue;
        const r = raySlab(o, d, th.min, th.max, dist);
        if (r) f(th, r.t);
      }
    }
    for (const id of this.moved) {
      const s = this.states.get(id)!;
      if (s.gone || s.parts.length) continue;
      const b = this.boundsNow(s.th), r = raySlab(o, d, b.min, b.max, dist);
      if (r) f(s.th, r.t);
    }
  }

  /** Cables a ray passes within `r` of. */
  private cables(o: Vec3, d: Vec3, dist: number, r: number, f: (th: Thing) => void): void {
    for (const th of this.lines) {
      if (this.isGone(th.id)) continue;
      const pts = cablePoints(this.map.volumes[th.line!]!);
      for (let i = 1; i < pts.length; i++)
        if (segmentGap(o, d, dist, pts[i - 1]!, pts[i]!) < r) {
          this.nick.set(th, middle(boundsOf([{ min: pts[i - 1]!, max: pts[i]! }, { min: pts[i]!, max: pts[i - 1]! }])));
          f(th);
          break;
        }
    }
  }
  private _lines: Thing[] | null = null;
  private get lines(): Thing[] {
    return (this._lines ??= this.plan.lines());
  }

  /** A blow with a knife, rifle butt or fist straight ahead. Returns what it met. */
  strike(eye: Vec3, dir: Vec3, reach: number, damage: number, by: string): Thing | null {
    if (!this.authority) return null;
    const passed: { t: number; box: Box }[] = [];
    const hit = this.world.raycast(eye, dir, reach, BoxFlag.SHOOT_THROUGH | BoxFlag.INVISIBLE, passed);
    let th: Thing | null = null, at = eye;
    passed.sort((a, b) => a.t - b.t);
    for (const p of passed) {
      th = this.thingOf(p.box);
      if (th) {
        at = { x: eye.x + dir.x * p.t, y: eye.y + dir.y * p.t, z: eye.z + dir.z * p.t };
        break;
      }
    }
    if (!th && hit) {
      th = this.thingOf(hit.box);
      at = hit.point;
    }
    let near: Thing | null = null, nt = hit ? hit.t : reach;
    this.alongRay(eye, dir, nt, (x, t) => {
      if (t < nt) {
        near = x;
        nt = t;
      }
    });
    if (near && !th) th = near;
    if (!th) this.cables(eye, dir, reach, 0.25, (x) => (th = x));
    if (!th) return null;
    this.begin();
    const c = cellAt(th, at);
    this.hurt(th, c, forceDamage(th.p, 'blade', damage));
    // a blow opens more than the spot it lands on
    if (th.nu * th.nv > 1 && th.p.tier === 'light')
      for (const n of [c - 1, c + 1, c - th.nu, c + th.nu]) if (n >= 0 && n < th.nu * th.nv && Math.abs((n % th.nu) - (c % th.nu)) <= 1) this.hurt(th, n, forceDamage(th.p, 'blade', damage) * 0.4);
    this.end('blade', at, dir, by);
    return th;
  }

  /** Somebody runs or jumps into something light. True when it gave way. */
  bump(pos: Vec3, height: number, dx: number, dz: number, speed: number, by: string, weight = 90): boolean {
    if (!this.authority || speed < 4.6) return false;
    const r = 0.36, ax = pos.x + dx * 0.22, az = pos.z + dz * 0.22;
    const force = (speed * speed * weight) / 36;
    let broke = false;
    this.begin();
    for (const b of this.world.query(ax - r, pos.y + 0.3, az - r, ax + r, pos.y + height, az + r, [])) {
      const th = this.thingOf(b);
      if (!th || (th.p.tier !== 'light' && weight < 400) || th.kind === 'slab') continue;
      const cells = cellRange(th, { min: { x: ax - r, y: pos.y + 0.2, z: az - r }, max: { x: ax + r, y: pos.y + height, z: az + r } });
      if (!cells) continue;
      for (let v = cells[1]; v <= cells[3]; v++) for (let u = cells[0]; u <= cells[2]; u++) if (this.hurt(th, v * th.nu + u, forceDamage(th.p, 'bump', force))) broke = true;
    }
    this.end('bump', { x: pos.x, y: pos.y + height * 0.6, z: pos.z }, { x: dx, y: 0, z: dz }, by);
    return broke;
  }

  /**
   * An explosion. Walls in between take most of it; what breaks no longer shields the next one.
   * Pieces that survive are thrown.
   */
  blast(at: Vec3, spec: BlastSpec, by: string): void {
    this.who = by;
    if (!this.authority) return;
    const R = Math.max(spec.reach, spec.air), plan = this.plan, o = { x: at.x, y: at.y + 0.08, z: at.z };
    const ids = new Set<number>();
    const area: Aabb = { min: { x: at.x - R, y: at.y - R, z: at.z - R }, max: { x: at.x + R, y: at.y + R, z: at.z + R } };
    for (const i of plan.boxes.query(area.min.x, area.min.y, area.min.z, area.max.x, area.max.y, area.max.z)) {
      const id = plan.idOf(this.map.boxes[i]!);
      if (!this.moved.has(id)) ids.add(id);
    }
    for (const i of plan.loose.query(area.min.x, area.min.y, area.min.z, area.max.x, area.max.y, area.max.z)) if (!this.moved.has(plan.looseId(i))) ids.add(plan.looseId(i));
    for (const id of this.moved) ids.add(id);
    this.begin();
    const push: { th: Thing; p: number }[] = [];
    let rays = 0;
    for (const id of ids) {
      const th = plan.thing(id);
      if (!th || th.kind === 'line') continue;
      const s = this.states.get(id);
      if (s?.gone) continue;
      const whole = th.nu * th.nv === 1, box = whole ? this.boundsNow(th) : th;
      const cells = whole ? ([0, 0, 0, 0] as const) : cellRange(th, area);
      if (!cells) continue;
      let best = 0;
      for (let v = cells[1]; v <= cells[3]; v++)
        for (let u = cells[0]; u <= cells[2]; u++) {
          const c = v * th.nu + u;
          if (s?.mask?.[c]) continue;
          const b = whole ? box : cellBox(th, u, v);
          const q = { x: clamp(o.x, b.min.x, b.max.x), y: clamp(o.y, b.min.y, b.max.y), z: clamp(o.z, b.min.z, b.max.z) };
          let p = shockAt(spec, Math.hypot(q.x - o.x, q.y - o.y, q.z - o.z), th.p);
          if (p <= th.p.armour || (p - th.p.armour) * th.p.force.blast < th.hp * 0.04) continue;
          if (rays++ < 900) p *= this.exposed(o, q, b, id);
          best = Math.max(best, p);
          this.hurt(th, c, forceDamage(th.p, 'blast', p));
        }
      if (best > 0 && th.kind === 'object' && !this.batch!.has(th)) push.push({ th, p: best });
    }
    for (const th of this.lines) {
      if (this.isGone(th.id)) continue;
      let d = Infinity;
      const pts = cablePoints(this.map.volumes[th.line!]!);
      for (let i = 1; i < pts.length; i++) d = Math.min(d, pointGap(o, pts[i - 1]!, pts[i]!));
      this.hurt(th, 0, forceDamage(th.p, 'blast', blastAt(spec, d)));
    }
    this.end('blast', at, NO_DIR, by);
    for (const { th, p } of push) this.shove(th, at, p);
  }

  /** How much of a blast arrives at a spot: 1 in the open, little behind concrete. */
  private exposed(o: Vec3, q: Vec3, b: Aabb, id: number): number {
    // aim a little into the cell, so that the ray does not graze the part beside it
    const t = { x: q.x + ((b.min.x + b.max.x) / 2 - q.x) * 0.3, y: q.y + ((b.min.y + b.max.y) / 2 - q.y) * 0.3, z: q.z + ((b.min.z + b.max.z) / 2 - q.z) * 0.3 };
    const dx = t.x - o.x, dy = t.y - o.y, dz = t.z - o.z, len = Math.hypot(dx, dy, dz);
    if (len < 0.15) return 1;
    const hit = this.world.raycast(o, { x: dx / len, y: dy / len, z: dz / len }, len, BoxFlag.SHOOT_THROUGH | BoxFlag.INVISIBLE);
    if (!hit) return 1;
    const th = this.thingOf(hit.box);
    if (th?.id === id) return 1;
    return !th ? 0.06 : th.p.tier === 'light' ? 0.6 : th.p.tier === 'medium' ? 0.3 : 0.08;
  }

  // ------------------------------------------------------------------------------------ breaking
  /** Breaks cells for good: collision, dependants, heaps, and the event. */
  private break(th: Thing, cells: number[], k: BreakCause, p: Vec3, d: Vec3, by: string): void {
    const s = this.state(th);
    const fresh = cells.filter((c) => !s.mask?.[c]);
    if (s.gone || !fresh.length) return;
    if (th.kind === 'tree' && !s.pose && k !== 'fall') return this.fell(th, s, k, p, d, by);
    this.who = by;
    const whole = s.left <= fresh.length;
    this.emit({ t: 'break', i: th.id, ...(whole ? {} : { c: packCells(fresh) }), k, p: round(p), d: round(d), by });
    this.carve(th, whole ? null : fresh);
    this.wake(th, whole ? null : fresh);
    if (k === 'blast' && (th.kind === 'wall' || th.kind === 'slab') && th.mat !== 'glass' && th.mat !== 'wire') {
      // what a blast tears out lies around the hole
      for (const q of patches(th, fresh)) {
        const floor = this.world.groundHeight((q.b.min.x + q.b.max.x) / 2, (q.b.min.z + q.b.max.z) / 2, q.b.min.y + 0.05, 40, 0.1);
        if (floor !== null) this.heap(th, q.b, floor, q.v * 0.55);
      }
    }
    if (th.explode) this.fuses.push({ id: th.id, at: this.time + (k === 'shot' ? 0.05 : 0.12) + hash01(th.id, 7) * 0.22, by });
  }

  /** A tree falls the way it was pushed and stays lying as a log. */
  private fell(th: Thing, s: ThingState, k: BreakCause, p: Vec3, d: Vec3, by: string): void {
    const x = (th.min.x + th.max.x) / 2, z = (th.min.z + th.max.z) / 2;
    let dx = d.x, dz = d.z;
    if (Math.hypot(dx, dz) < 0.2) [dx, dz] = [x - p.x, z - p.z];
    const rot = Math.round((Math.atan2(dx, dz) * 180) / Math.PI + (hash01(th.id, 13) - 0.5) * 30);
    s.hp!.fill(th.hp * 0.8);
    const to: Pose = { x: r2(x), y: r2(th.min.y), z: r2(z), rot, lay: 4 };
    this.emit({ t: 'moved', i: th.id, to, k, v: 0 });
    this.setPose(th, to);
    const boxes = this.plan.boxesAt(th, to);
    this.bodies?.each((id, pos, h) => {
      if (boxes.some((b) => pos.x > b.min.x - 0.35 && pos.x < b.max.x + 0.35 && pos.z > b.min.z - 0.35 && pos.z < b.max.z + 0.35 && pos.y < b.max.y + 0.5 && pos.y + h > b.min.y)) this.bodies!.crush(id, 65, by, { x, y: th.max.y, z });
    });
  }

  /** Takes cells (null: everything) out of the solid world. Everybody runs this. */
  private carve(th: Thing, cells: number[] | null): void {
    const s = this.state(th);
    if (s.gone) return;
    if (th.wreck && !cells) {
      s.wreck = true;
      this.changed(this.boundsNow(th), th);
      return;
    }
    const area = cells ? boundsOf(cells.map((c) => cellBox(th, c % th.nu, Math.floor(c / th.nu)))) : this.boundsNow(th);
    if (cells) {
      const m = (s.mask ??= new Uint8Array(th.nu * th.nv));
      for (const c of cells)
        if (!m[c]) {
          m[c] = 1;
          s.left--;
        }
      if (s.left <= 0) s.gone = true;
    } else {
      s.gone = true;
      s.left = 0;
      s.mask?.fill(1);
    }
    this.solidify(s);
    if (th.kind === 'line') this.world.removeVolume(this.map.volumes[th.line!]!);
    if (th.kind === 'slab') this.stripCovers(th, area);
    this.changed(area, th);
  }

  /** Puts the collision boxes of what is left in place of the old ones. */
  private solidify(s: ThingState): void {
    const { th } = s, src = this.map.boxes[th.boxes[0] ?? -1];
    for (const b of s.parts) this.world.take(b);
    s.parts.length = 0;
    for (const i of th.boxes) this.world.disable(this.map.boxes[i]!);
    if (s.gone || !src) return;
    const add = (b: Aabb) => {
      const part: PartBox = { min: b.min, max: b.max, mat: src.mat, flags: src.flags & ~BoxFlag.DESTRUCTIBLE, thing: th.id, vis: src.vis };
      this.world.add(part);
      s.parts.push(part);
    };
    if (s.pose) for (const b of this.plan.boxesAt(th, s.pose)) add(b);
    else if (s.mask) for (const [u0, v0, u1, v1] of mergeCells(th, s.mask)) add(cellBox(th, u0, v0, u1, v1));
  }

  /** Boards, tiles and carpet over a hole go with the floor (worked out by everybody, not sent). */
  private stripCovers(slab: Thing, area: Aabb): void {
    const s = this.states.get(slab.id)!;
    for (const i of this.plan.boxes.query(area.min.x, slab.max.y - 0.02, area.min.z, area.max.x, slab.max.y + 0.09, area.max.z)) {
      const th = this.plan.thing(this.plan.idOf(this.map.boxes[i]!));
      if (!th || th.kind !== 'cover') continue;
      const cs = this.states.get(th.id), out: number[] = [];
      if (cs?.gone) continue;
      for (let c = 0; c < th.nu * th.nv; c++) {
        if (cs?.mask?.[c]) continue;
        const b = cellBox(th, c % th.nu, Math.floor(c / th.nu)), x = (b.min.x + b.max.x) / 2, z = (b.min.z + b.max.z) / 2;
        if (x < slab.min.x || x > slab.max.x || z < slab.min.z || z > slab.max.z) continue;
        if (s.gone || s.mask![cellAt(slab, { x, y: 0, z })]) out.push(c);
      }
      if (out.length) this.carve(th, out.length >= (cs?.left ?? th.nu * th.nv) ? null : out);
    }
  }

  /** Whatever touches the broken cells has to find new hold. */
  private wake(th: Thing, cells: number[] | null): void {
    const T = TOUCH + 0.01, seen = new Set<number>();
    const at = this.time + DELAY;
    const add = (id: number) => {
      if (id >= 0 && !seen.has(id) && !this.due.has(id)) {
        seen.add(id);
        this.due.set(id, { at, by: this.who });
      }
    };
    if (cells && !this.isGone(th.id)) add(th.id);
    const area = cells ? boundsOf(cells.map((c) => cellBox(th, c % th.nu, Math.floor(c / th.nu)))) : this.boundsNow(th);
    // heaps on a floor go down with it
    for (const r of [...this.rubble.values()]) {
      if (r.max.x < area.min.x || r.min.x > area.max.x || r.max.z < area.min.z || r.min.z > area.max.z || r.min.y < area.max.y - 0.15 || r.min.y > area.max.y + 0.15) continue;
      const box = this.heaps.get(r.id)!;
      box.flags |= BoxFlag.DISABLED;
      const y = this.world.groundHeight((r.min.x + r.max.x) / 2, (r.min.z + r.max.z) / 2, r.min.y + 0.05, 40, 0.2);
      box.flags &= ~BoxFlag.DISABLED;
      if (y === null || y < r.min.y - 0.1) this.setRubble({ ...r, min: { ...r.min, y: r2(y ?? r.min.y) }, max: { ...r.max, y: r2(y === null ? r.min.y : y + r.max.y - r.min.y) } }, true);
    }
    for (const i of this.plan.boxes.query(area.min.x - T, area.min.y - T, area.min.z - T, area.max.x + T, area.max.y + T, area.max.z + T)) if (!this.map.boxes[i]!.noCollide) add(this.plan.idOf(this.map.boxes[i]!));
    for (const i of this.plan.loose.query(area.min.x - T, area.min.y - T, area.min.z - T, area.max.x + T, area.max.y + T, area.max.z + T)) add(this.plan.looseId(i));
    for (const id of this.moved) {
      const b = this.boundsNow(this.plan.thing(id)!);
      if (b.max.x > area.min.x - T && b.min.x < area.max.x + T && b.max.z > area.min.z - T && b.min.z < area.max.z + T && b.max.y > area.min.y - T && b.min.y < area.max.y + T) add(id);
    }
  }

  // ------------------------------------------------------------------------------------- support
  /** Burning fuses and whatever lost its hold. */
  tick(dt: number): void {
    this.time += dt;
    if (!this.authority) return;
    if (this.fuses.length) {
      const now = this.fuses.filter((f) => f.at <= this.time);
      if (now.length) {
        this.fuses = this.fuses.filter((f) => f.at > this.time);
        for (const f of now) {
          const th = this.plan.thing(f.id)!, b = this.boundsNow(th);
          const pos = { x: (b.min.x + b.max.x) / 2, y: b.min.y + Math.min(0.6, (b.max.y - b.min.y) / 2), z: (b.min.z + b.max.z) / 2 };
          this.burst(th.explode!, pos, f.by, f.id);
        }
      }
    }
    if (!this.due.size) return;
    const now: { th: Thing; by: string }[] = [];
    for (const [id, { at, by }] of this.due)
      if (at <= this.time) {
        this.due.delete(id);
        const th = this.plan.thing(id);
        if (th) now.push({ th, by });
        if (now.length >= PER_STEP) break;
      }
    // from the ground up: what stands below decides about what stands above
    now.sort((a, b) => a.th.min.y - b.th.min.y || a.th.id - b.th.id);
    for (const { th, by } of now) {
      this.who = by;
      this.settle(th);
    }
  }

  /** Nothing left to fall or to go up. */
  get calm(): boolean {
    return !this.due.size && !this.fuses.length;
  }

  /** An explosion of a known kind, started here or by a weapon. */
  burst(k: BlastId, pos: Vec3, by: string, i = -1): void {
    this.emit({ t: 'burst', k, pos: round(pos), by, i });
    this.blast(pos, BLASTS[k], by);
    this.onBurst?.(k, pos, by);
  }

  private settle(th: Thing): void {
    const s = this.states.get(th.id);
    if (s?.gone) return;
    if (s?.pose) return this.sink(th, s);
    switch (th.kind) {
      case 'wall':
      case 'pane':
      case 'rail':
        return this.settleWall(th, s?.mask ?? null);
      case 'slab':
        return this.settleSlab(th, s?.mask ?? null);
      case 'cover':
      case 'line':
        return;
      default:
        return this.settleWhole(th);
    }
  }

  /** Share of another thing that still stands where it touches a patch. */
  private intact(j: number, patch: Aabb): number {
    if (j < 0) return 1;
    const s = this.states.get(j);
    if (!s) return 1;
    if (s.gone || s.pose) return 0;
    if (!s.mask) return 1;
    const r = cellRange(s.th, patch, TOUCH);
    if (!r) return 0;
    let n = 0, on = 0;
    for (let v = r[1]; v <= r[3]; v++)
      for (let u = r[0]; u <= r[2]; u++) {
        n++;
        if (!s.mask[v * s.th.nu + u]) on++;
      }
    return on / n;
  }

  /** Whether a wall or post beside something stands on its own feet and may hold it. */
  private stands(j: number, asBuilt: boolean): boolean {
    if (j < 0) return true;
    const th = this.plan.thing(j);
    if (!th || (!asBuilt && this.isGone(j))) return false;
    if (th.kind === 'slab') return true;
    let n = 0, on = 0;
    for (const c of this.plan.contacts(th)) {
      if (c.where !== 'below') continue;
      n++;
      if (asBuilt || this.intact(c.j, overlap(th, c.box)) > 0.3) on++;
    }
    if (!n || on < n * 0.3) return false;
    const m = asBuilt ? null : this.states.get(j)?.mask;
    if (!m) return true;
    for (let u = 0; u < th.nu; u++) if (!m[u]) return true;
    return false;
  }

  /** Cells of a wall that stand on something or are held at the side. */
  private hold(th: Thing, mask: Uint8Array | null, asBuilt: boolean): { foot: Uint8Array; side: Uint8Array } {
    const foot = new Uint8Array(th.nu), side = new Uint8Array(th.nu * th.nv);
    for (const c of this.plan.contacts(th)) {
      if (c.where === 'below') {
        for (let u = c.cells[0]; u <= c.cells[2]; u++) if (!foot[u] && (asBuilt || this.intact(c.j, overlap(cellBox(th, u, 0), c.box)) > 0.34)) foot[u] = 1;
      } else if (this.stands(c.j, asBuilt)) {
        for (let v = c.cells[1]; v <= c.cells[3]; v++)
          for (let u = c.cells[0]; u <= c.cells[2]; u++) {
            const k = v * th.nu + u;
            if (!side[k] && !mask?.[k] && (asBuilt || this.intact(c.j, overlap(cellBox(th, u, v), c.box)) > 0.4)) side[k] = 1;
          }
      }
    }
    return { foot, side };
  }

  private readonly firm = new Map<number, number>();
  /**
   * What a connected part of a wall can bear in relation to its size: one foot carries a pillar
   * and a bit of overhang, the hold at the sides counts for less.
   */
  private static carry(th: Thing, feet: number, sides: number, n: number): number {
    return (feet * Math.max(4, th.nv * 1.6) + sides * 5) / n;
  }

  private settleWall(th: Thing, mask: Uint8Array | null): void {
    const n = th.nu * th.nv;
    // a lintel hangs between two pillars, a sign on one: measured against how it was built
    let built = this.firm.get(th.id);
    if (built === undefined) {
      const h = this.hold(th, null, true);
      this.firm.set(th.id, (built = Destruction.carry(th, sum(h.foot), sum(h.side), n)));
    }
    if (built <= 0) return; // floats by design
    const need = Math.min(1, built * 0.6), { foot, side } = this.hold(th, mask, false);
    const label = new Uint8Array(n), stack: number[] = [], fall: number[] = [];
    for (let i = 0; i < n; i++) {
      if (label[i] || mask?.[i]) continue;
      const part: number[] = [];
      let nf = 0, ns = 0;
      label[i] = 1;
      stack.push(i);
      while (stack.length) {
        const c = stack.pop()!, u = c % th.nu, v = Math.floor(c / th.nu);
        part.push(c);
        if (v === 0 && foot[u]) nf++;
        if (side[c]) ns++;
        for (const m of [u > 0 ? c - 1 : -1, u < th.nu - 1 ? c + 1 : -1, v > 0 ? c - th.nu : -1, v < th.nv - 1 ? c + th.nu : -1])
          if (m >= 0 && !label[m] && !mask?.[m]) {
            label[m] = 1;
            stack.push(m);
          }
      }
      if (Destruction.carry(th, nf, ns, part.length) < need) for (const c of part) if (!th.keep?.[c]) fall.push(c);
    }
    if (fall.length) this.fall(th, fall);
  }

  private settleSlab(th: Thing, mask: Uint8Array | null): void {
    const first = this.reach(th, null, true);
    if (!first) return; // held by nothing we know of
    const now = this.reach(th, mask, false)!, n = th.nu * th.nv;
    const fall: { c: number; over: number }[] = [];
    for (let c = 0; c < n; c++) {
      if (mask?.[c] || th.keep?.[c]) continue;
      const limit = Math.max(th.p.span, Number.isFinite(first[c]!) ? first[c]! + 1.6 : Infinity);
      if (now[c]! > limit) fall.push({ c, over: now[c]! });
    }
    if (!fall.length) return;
    // the far end goes first; the rest follows a moment later
    const most = Math.max(24, Math.ceil(n * 0.3));
    if (fall.length > most) {
      fall.sort((a, b) => b.over - a.over || a.c - b.c);
      fall.length = most;
      this.due.set(th.id, { at: this.time + DELAY, by: this.who });
    }
    this.fall(th, fall.map((f) => f.c));
  }

  private readonly built = new Map<number, Float32Array | null>();
  /** Distance of every cell of a floor from what carries it (m, through unbroken cells). */
  private reach(th: Thing, mask: Uint8Array | null, asBuilt: boolean): Float32Array | null {
    if (asBuilt) {
      const b = this.built.get(th.id);
      if (b !== undefined) return b;
    }
    const n = th.nu * th.nv, dist = new Float32Array(n).fill(Infinity);
    const links = this.plan.contacts(th);
    const strong = links.some((c) => c.where !== 'edge' && c.bearing >= 0.3);
    const q: number[] = [];
    const seed = (c: number, d: number) => {
      if (!mask?.[c] && d < dist[c]!) {
        dist[c] = d;
        q.push(c);
      }
    };
    const du = (th.max.x - th.min.x) / th.nu, dv = (th.max.z - th.min.z) / th.nv;
    for (const c of links) {
      if (c.where === 'edge' ? false : strong && c.bearing < 0.3) continue;
      if (!asBuilt && c.where === 'edge' && c.j >= 0 && !this.carried(c.j)) continue;
      for (let v = c.cells[1]; v <= c.cells[3]; v++)
        for (let u = c.cells[0]; u <= c.cells[2]; u++) {
          const k = v * th.nu + u;
          if (asBuilt || this.intact(c.j, overlap(cellBox(th, u, v), c.box)) > 0.34) seed(k, c.where === 'edge' ? 1.5 : 0);
        }
    }
    if (th.keep) for (let c = 0; c < n; c++) if (th.keep[c]) seed(c, 0);
    if (asBuilt && !q.length) {
      this.built.set(th.id, null);
      return null;
    }
    // few cells, short distances: relaxing in waves is quick enough
    for (let i = 0; i < q.length; i++) {
      const c = q[i]!, d = dist[c]!, u = c % th.nu, v = Math.floor(c / th.nu);
      if (u > 0) seed(c - 1, d + du);
      if (u < th.nu - 1) seed(c + 1, d + du);
      if (v > 0) seed(c - th.nu, d + dv);
      if (v < th.nv - 1) seed(c + th.nu, d + dv);
    }
    if (asBuilt) this.built.set(th.id, dist);
    return dist;
  }

  /** Whether a neighbouring slab still lies on something itself. */
  private carried(j: number): boolean {
    const th = this.plan.thing(j);
    if (!th || this.isGone(j)) return false;
    if (th.keep) return true;
    return this.plan.contacts(th).some((c) => c.where !== 'edge' && this.intact(c.j, overlap(th, c.box)) > 0.34);
  }

  private settleWhole(th: Thing): void {
    let links: Contact[] = this.plan.contacts(th);
    if (!links.length) return;
    const below = links.filter((c) => c.where === 'below');
    if (below.length) links = below;
    let all = 0, on = 0;
    for (const c of links) {
      const w = 0.2 + patchArea(th, c.box);
      all += w;
      on += w * this.intact(c.j, overlap(th, c.box));
    }
    if (on >= all * 0.36) return;
    if (th.kind === 'object') this.sink(th, this.state(th));
    else this.fall(th, [0]);
  }

  // ------------------------------------------------------------------------------------- falling
  /** Cells without hold come down: on people, on what stands below, and as heaps. */
  private fall(th: Thing, cells: number[]): void {
    const boxes = cells.map((c) => cellBox(th, c % th.nu, Math.floor(c / th.nu)));
    const area = boundsOf(boxes), each = th.mass / (th.nu * th.nv);
    const mid = { x: (area.min.x + area.max.x) / 2, y: (area.min.y + area.max.y) / 2, z: (area.min.z + area.max.z) / 2 };
    this.break(th, cells, 'fall', mid, { x: 0, y: -1, z: 0 }, this.who);
    if (th.kind === 'tree' || each * cells.length < 12) return;
    for (const q of patches(th, cells)) this.land(th, q.b, each * q.n, q.v);
  }

  private land(th: Thing, b: Aabb, kg: number, vol: number): void {
    const x = (b.min.x + b.max.x) / 2, z = (b.min.z + b.max.z) / 2;
    let floor = this.world.groundHeight(x, z, b.min.y + 0.05, 40, 0.1);
    if (floor === null) return;
    const drop = Math.max(0, b.min.y - floor), v = Math.sqrt(2 * G * Math.min(drop + 0.3, 12));
    const grow = 0.25, x0 = b.min.x - grow, x1 = b.max.x + grow, z0 = b.min.z - grow, z1 = b.max.z + grow;
    const flat = Math.max(0.6, (x1 - x0) * (z1 - z0)), hard = (kg / flat) * v;
    this.bodies?.each((id, pos, h) => {
      if (pos.x > x0 - 0.2 && pos.x < x1 + 0.2 && pos.z > z0 - 0.2 && pos.z < z1 + 0.2 && pos.y + h > floor! - 0.2 && pos.y < b.max.y) this.bodies!.crush(id, clamp(hard * 0.12, 5, 130), this.who, { x, y: b.max.y, z });
    });
    // what stands below takes it as a blow
    if (hard > 60) {
      const at = { x, y: floor, z };
      this.begin();
      for (const o of this.world.query(x0, floor - 0.1, z0, x1, b.min.y, z1, [])) {
        const t = this.thingOf(o);
        if (!t || t === th) continue;
        const r = cellRange(t, { min: { x: x0, y: floor - 0.1, z: z0 }, max: { x: x1, y: b.min.y, z: z1 } });
        if (r) for (let cv = r[1]; cv <= r[3]; cv++) for (let cu = r[0]; cu <= r[2]; cu++) this.hurt(t, cv * t.nu + cu, Math.max(0, hard * (t.kind === 'slab' ? 0.2 : 0.35) - t.p.armour) * (t.p.tier === 'heavy' ? 1 : 1.2));
      }
      this.end('fall', at, { x: 0, y: -1, z: 0 }, this.who);
      floor = this.world.groundHeight(x, z, b.min.y + 0.05, 40, 0.1) ?? floor;
    }
    if (th.p.tier !== 'light' || th.mat === 'plaster' || th.mat === 'wood') this.heap(th, b, floor, vol);
  }

  /** Debris stays as a heap one can walk or climb over. */
  private heap(th: Thing, a: Aabb, floor: number, vol: number): void {
    const cx = (a.min.x + a.max.x) / 2, cz = (a.min.z + a.max.z) / 2;
    if (floor < this.map.killY + 1) return;
    const w = Math.max(1.1, a.max.x - a.min.x + 0.4), d = Math.max(1.1, a.max.z - a.min.z + 0.4);
    const top = this.plan.onRoute(cx, floor, cz, 1.9) ? RUBBLE_ROUTE : RUBBLE_TOP;
    // rubble takes more room than the wall it was
    let h = (vol * 1.7) / (w * d);
    let old: Rubble | null = null;
    for (const r of this.rubble.values()) if (cx > r.min.x - 0.4 && cx < r.max.x + 0.4 && cz > r.min.z - 0.4 && cz < r.max.z + 0.4 && Math.abs(r.min.y - floor) < 1.3) old = r;
    if (old) {
      const oh = old.max.y - old.min.y, area = (old.max.x - old.min.x) * (old.max.z - old.min.z);
      h = Math.min(top, oh + (vol * 1.7) / Math.max(1, area));
      if (h < oh + 0.05) return;
      this.setRubble({ ...old, max: { ...old.max, y: r2(old.min.y + h) } }, true);
      return;
    }
    h = Math.min(top, h);
    if (h < 0.16) return;
    const box: Aabb = { min: { x: r2(cx - w / 2), y: r2(floor), z: r2(cz - d / 2) }, max: { x: r2(cx + w / 2), y: r2(floor + h), z: r2(cz + d / 2) } };
    // never into a wall that still stands
    for (const o of this.world.query(box.min.x, floor + 0.06, box.min.z, box.max.x, floor + h, box.max.z, [])) {
      const px = Math.min(box.max.x - o.min.x, o.max.x - box.min.x), pz = Math.min(box.max.z - o.min.z, o.max.z - box.min.z);
      if (px <= 0 || pz <= 0) continue;
      if (px < pz) {
        if ((o.min.x + o.max.x) / 2 > cx) box.max.x = Math.min(box.max.x, o.min.x);
        else box.min.x = Math.max(box.min.x, o.max.x);
      } else if ((o.min.z + o.max.z) / 2 > cz) box.max.z = Math.min(box.max.z, o.min.z);
      else box.min.z = Math.max(box.min.z, o.max.z);
      if (box.max.x - box.min.x < 0.5 || box.max.z - box.min.z < 0.5) return;
    }
    const src = this.map.boxes[th.boxes[0] ?? -1];
    this.setRubble({ id: this.rubbleSeq++, ...box, mat: src?.mat ?? 'concrete', of: th.mat, vis: src?.vis ?? 'concrete' }, true);
  }

  private setRubble(r: Rubble, send: boolean): void {
    // nobody gets walled in: a heap grows only where nobody stands
    if (send && this.bodies) {
      let stood = false;
      this.bodies.each((_, pos, h) => {
        if (pos.x > r.min.x - 0.36 && pos.x < r.max.x + 0.36 && pos.z > r.min.z - 0.36 && pos.z < r.max.z + 0.36 && pos.y < r.max.y && pos.y + h > r.min.y) stood = true;
      });
      if (stood) {
        const old = this.rubble.get(r.id);
        if (!old || old.min.y === r.min.y) return;
        r = { ...r, max: { ...r.max, y: r.min.y } }; // fell on somebody: scattered
      }
    }
    const was = this.heaps.get(r.id);
    if (was) this.world.take(was);
    if (r.max.y - r.min.y < 0.02) {
      // gone: overboard or scattered
      this.heaps.delete(r.id);
      this.rubble.delete(r.id);
      if (send) this.emit({ t: 'rubble', r });
      this.changed(r, null);
      return;
    }
    const box: PartBox = { min: r.min, max: r.max, mat: r.mat, flags: 0, thing: -1, vis: r.vis };
    this.world.add(box);
    this.heaps.set(r.id, box);
    this.rubble.set(r.id, r);
    if (send) this.emit({ t: 'rubble', r });
    if (this.rubble.size > MAX_RUBBLE) {
      const old = this.rubble.values().next().value!;
      this.world.take(this.heaps.get(old.id)!);
      this.heaps.delete(old.id);
      this.rubble.delete(old.id);
      this.changed(old, null);
    }
    this.changed(r, null);
  }

  // ------------------------------------------------------------------------------------- pieces
  /** A piece with nothing under it drops to the floor below; hard falls break it. */
  private sink(th: Thing, s: ThingState): void {
    if (s.wreck) return;
    const pose = s.pose ?? this.plan.poseOf(th), b = this.boundsNow(th);
    const x = (b.min.x + b.max.x) / 2, z = (b.min.z + b.max.z) / 2;
    const own = this.unsolid(s);
    const floor = this.world.groundHeight(x, z, b.min.y + 0.05, 60, Math.min(0.25, (b.max.x - b.min.x) / 3));
    own();
    if (floor === null) {
      // overboard
      this.break(th, [0], 'fall', { x, y: b.min.y, z }, { x: 0, y: -1, z: 0 }, this.who);
      return;
    }
    const h = b.min.y - floor;
    if (h < 0.12) return;
    if (this.falls(th, h, { x, y: floor, z })) return;
    let lay = pose.lay;
    const [w, hh, d] = this.plan.sizeOf(th);
    if (!lay && h > 0.7 && hh > Math.min(w, d) * 1.1) lay = (1 + Math.floor(hash01(th.id, 3) * 4)) as Pose['lay'];
    this.place(th, { x: r2(pose.x), y: r2(floor), z: r2(pose.z), rot: Math.round(pose.rot + (hash01(th.id, 5) - 0.5) * 24), lay }, 'fall', 0);
  }

  /** Damage of a fall from height h. True when the piece did not survive it. */
  private falls(th: Thing, h: number, at: Vec3): boolean {
    const v2 = 2 * G * h;
    this.begin();
    this.hurt(th, 0, Math.max(0, v2 * 2 - th.p.toughness) * (th.p.style === 'shatter' ? 2 : th.p.elasticity > 0.4 ? 0.4 : 0.9));
    this.end('fall', at, { x: 0, y: -1, z: 0 }, this.who);
    return this.isGone(th.id);
  }

  /** Takes a piece's own boxes out of the way for a moment. Returns the way back. */
  private unsolid(s: ThingState): () => void {
    const parts = s.parts.slice(), fresh = !parts.length && !s.gone;
    if (fresh) {
      if (!s.th.boxes.length) return () => {};
      for (const i of s.th.boxes) this.map.boxes[i]!.flags |= BoxFlag.DISABLED;
      return () => {
        for (const i of s.th.boxes) this.map.boxes[i]!.flags &= ~BoxFlag.DISABLED;
      };
    }
    for (const b of parts) b.flags |= BoxFlag.DISABLED;
    return () => {
      for (const b of parts) b.flags &= ~BoxFlag.DISABLED;
    };
  }

  /** A blast throws a piece it could not break. */
  private shove(th: Thing, from: Vec3, power: number): void {
    const s = this.state(th);
    if (s.gone || s.wreck) return;
    const b = this.boundsNow(th), cx = (b.min.x + b.max.x) / 2, cz = (b.min.z + b.max.z) / 2, cy = (b.min.y + b.max.y) / 2;
    const [w, h, d] = this.plan.sizeOf(th);
    const face = Math.max(0.02, h * Math.max(w, d) * 0.7 + w * d * 0.3);
    const speed = Math.min(11, (1.5 * power * face) / Math.max(2, th.mass));
    if (speed < 1.2) return;
    let dx = cx - from.x, dz = cz - from.z;
    const len = Math.hypot(dx, dz);
    if (len < 0.05) {
      const a = hash01(th.id, 11) * Math.PI * 2;
      dx = Math.sin(a);
      dz = Math.cos(a);
    } else {
      dx /= len;
      dz /= len;
    }
    const back = this.unsolid(s), pose = s.pose ?? this.plan.poseOf(th);
    const half = Math.max(b.max.x - b.min.x, b.max.z - b.min.z) / 2;
    let far = Math.min(5.5, speed * 0.42);
    const wall = this.world.raycast({ x: cx, y: cy, z: cz }, { x: dx, y: 0, z: dz }, far + half, BoxFlag.INVISIBLE);
    if (wall) far = Math.max(0, wall.t - half - 0.03);
    // tall things topple the way they are pushed
    let lay = pose.lay;
    const c = Math.cos((pose.rot * Math.PI) / 180), k = Math.sin((pose.rot * Math.PI) / 180);
    if (!lay && speed > 2 && h > Math.min(w, d) * 0.85) {
      // the push in the piece's own axes
      const lx = dx * c - dz * k, lz = dx * k + dz * c;
      lay = Math.abs(lx) / Math.max(0.05, w) > Math.abs(lz) / Math.max(0.05, d) ? (lx < 0 ? 1 : 3) : lz < 0 ? 2 : 4;
    }
    const turn = (hash01(th.id, Math.round(from.x * 10)) - 0.5) * Math.min(80, speed * 14);
    let to: Pose | null = null;
    for (const [share, l] of [[1, lay], [0.6, lay], [0.3, lay], [0.6, pose.lay], [0.3, pose.lay], [0.05, lay]] as const) {
      const x = pose.x + dx * far * share, z = pose.z + dz * far * share;
      const y = this.world.groundHeight(x, z, b.min.y + 0.35, 30, 0.12);
      if (y === null) continue;
      const p: Pose = { x: r2(x), y: r2(y), z: r2(z), rot: Math.round(pose.rot + turn * share), lay: l };
      if (this.fits(th, p)) {
        to = p;
        break;
      }
    }
    back();
    if (!to) return;
    const down = b.min.y - to.y;
    if (down > 0.5 && this.falls(th, down, { x: to.x, y: to.y, z: to.z })) return;
    if (Math.hypot(to.x - pose.x, to.z - pose.z) < 0.06 && to.lay === pose.lay && Math.abs(to.y - pose.y) < 0.05) return;
    this.place(th, to, 'blast', r2(speed));
  }

  /** Room for a piece in a pose: no wall, no other furniture, nobody standing there. */
  private fits(th: Thing, p: Pose): boolean {
    const e = 0.03, all = poseBounds(this.plan.sizeOf(th), p);
    if (this.world.overlaps(all.min.x + e, all.min.y + 0.3, all.min.z + e, all.max.x - e, Math.max(all.min.y + 0.32, all.max.y - e), all.max.z - e)) return false;
    for (const b of this.plan.boxesAt(th, p)) {
      if (this.world.overlaps(b.min.x + e, b.min.y + 0.06, b.min.z + e, b.max.x - e, Math.max(b.min.y + 0.1, b.max.y - e), b.max.z - e)) return false;
      if (!th.boxes.length || !this.bodies) continue;
      let hit = false;
      this.bodies.each((_, pos, h) => {
        if (pos.x > b.min.x - 0.36 && pos.x < b.max.x + 0.36 && pos.z > b.min.z - 0.36 && pos.z < b.max.z + 0.36 && pos.y < b.max.y && pos.y + h > b.min.y) hit = true;
      });
      if (hit) return false;
    }
    return true;
  }

  private place(th: Thing, to: Pose, k: BreakCause, v: number): void {
    this.emit({ t: 'moved', i: th.id, to, k, v });
    const old = this.boundsNow(th);
    this.setPose(th, to);
    // what stood on it or leaned on it
    const next = { at: this.time + DELAY, by: this.who }, T = TOUCH + 0.01;
    for (const i of this.plan.loose.query(old.min.x - T, old.min.y, old.min.z - T, old.max.x + T, old.max.y + T, old.max.z + T)) {
      const id = this.plan.looseId(i);
      if (id !== th.id && !this.due.has(id)) this.due.set(id, next);
    }
    for (const i of this.plan.boxes.query(old.min.x, old.max.y - T, old.min.z, old.max.x, old.max.y + T, old.max.z)) {
      const id = this.plan.idOf(this.map.boxes[i]!);
      if (id !== th.id && !this.due.has(id)) this.due.set(id, next);
    }
  }

  private setPose(th: Thing, to: Pose): void {
    const s = this.state(th), old = this.boundsNow(th);
    s.pose = to;
    this.moved.add(th.id);
    this.solidify(s);
    this.changed(old, th);
    this.changed(this.boundsNow(th), th);
  }

  // ------------------------------------------------------------------------------------- network
  /** Applies an outcome worked out elsewhere. */
  apply(e: BreakEvent): void {
    if (e.t === 'break') {
      const th = this.plan.thing(e.i);
      if (th) this.carve(th, e.c ? unpackCells(e.c) : null);
    } else if (e.t === 'moved') {
      const th = this.plan.thing(e.i);
      if (th && !this.isGone(e.i)) this.setPose(th, e.to);
    } else if (e.t === 'rubble') this.setRubble(e.r, false);
  }

  /** What is broken so far (floor coverings follow from their floors and are left out). */
  snapshot(): BreakState {
    const s: BreakState = { b: [], m: [], r: [...this.rubble.values()] };
    for (const [id, st] of this.states) {
      if (st.th.kind === 'cover') continue;
      if (st.gone || st.wreck) s.b.push([id]);
      else if (st.mask) {
        const c: number[] = [];
        st.mask.forEach((v, i) => v && c.push(i));
        s.b.push([id, ...packCells(c)]);
      }
      if (st.pose && !st.gone) s.m.push([id, st.pose.x, st.pose.y, st.pose.z, st.pose.rot, st.pose.lay]);
    }
    return s;
  }

  load(s: BreakState): void {
    for (const [i, ...c] of s.b) this.apply({ t: 'break', i: i!, ...(c.length ? { c } : {}), k: 'fall', p: NO_DIR, d: NO_DIR, by: '' });
    for (const [i, x, y, z, rot, lay] of s.m) this.apply({ t: 'moved', i: i!, to: { x: x!, y: y!, z: z!, rot: rot!, lay: lay as Pose['lay'] }, k: 'fall', v: 0 });
    for (const r of s.r) this.apply({ t: 'rubble', r });
  }
}

/** Cells in groups of about two metres on the ground: where each comes down. */
function patches(th: Thing, cells: readonly number[]): { b: Aabb; n: number; v: number }[] {
  const P = 2, out = new Map<string, { b: Aabb; n: number; v: number }>();
  for (const c of cells) {
    const b = cellBox(th, c % th.nu, Math.floor(c / th.nu)), v = (b.max.x - b.min.x) * (b.max.y - b.min.y) * (b.max.z - b.min.z);
    const k = `${Math.floor((b.min.x + b.max.x) / 2 / P)}_${Math.floor((b.min.z + b.max.z) / 2 / P)}`, at = out.get(k);
    if (!at) out.set(k, { b, n: 1, v });
    else {
      at.b = boundsOf([at.b, b]);
      at.n++;
      at.v += v;
    }
  }
  return [...out.values()];
}

/** Hit points of one cell. No two bricks hold alike: holes get an uneven edge. */
const strength = (th: Thing, c: number): number => (th.nu * th.nv === 1 ? th.hp : th.hp * (0.82 + 0.36 * hash01(th.id, c)));
const tmp: number[] = [];
const middle = (b: Aabb): Vec3 => ({ x: (b.min.x + b.max.x) / 2, y: (b.min.y + b.max.y) / 2, z: (b.min.z + b.max.z) / 2 });
const sum = (a: Uint8Array): number => a.reduce((x, v) => x + v, 0);

/** The common part of two boxes, or the narrow gap between them. */
function overlap(a: Aabb, b: Aabb): Aabb {
  const lo = (k: 'x' | 'y' | 'z') => Math.max(a.min[k], b.min[k]), hi = (k: 'x' | 'y' | 'z') => Math.min(a.max[k], b.max[k]);
  const r = { min: { x: lo('x'), y: lo('y'), z: lo('z') }, max: { x: hi('x'), y: hi('y'), z: hi('z') } };
  for (const k of ['x', 'y', 'z'] as const) if (r.min[k] > r.max[k]) [r.min[k], r.max[k]] = [r.max[k], r.min[k]];
  return r;
}

function patchArea(a: Aabb, b: Aabb): number {
  const o = overlap(a, b), x = o.max.x - o.min.x, y = o.max.y - o.min.y, z = o.max.z - o.min.z;
  return Math.max(x * z, x * y, y * z);
}

/** The cable as drawn: straight between its anchors with a little sag. */
export function cablePoints(v: { a?: Vec3; b?: Vec3 }, n = 10): Vec3[] {
  const a = v.a!, b = v.b!, len = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z), out: Vec3[] = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    out.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t - Math.sin(t * Math.PI) * len * 0.012, z: a.z + (b.z - a.z) * t });
  }
  return out;
}

function pointGap(p: Vec3, a: Vec3, b: Vec3): number {
  const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, l = dx * dx + dy * dy + dz * dz;
  const t = clamp(((p.x - a.x) * dx + (p.y - a.y) * dy + (p.z - a.z) * dz) / Math.max(1e-9, l), 0, 1);
  return Math.hypot(p.x - a.x - dx * t, p.y - a.y - dy * t, p.z - a.z - dz * t);
}

/** Closest distance between a ray's first `len` metres and a line segment. */
function segmentGap(o: Vec3, d: Vec3, len: number, a: Vec3, b: Vec3): number {
  const ux = b.x - a.x, uy = b.y - a.y, uz = b.z - a.z, wx = o.x - a.x, wy = o.y - a.y, wz = o.z - a.z;
  const uu = ux * ux + uy * uy + uz * uz, du = d.x * ux + d.y * uy + d.z * uz, dw = d.x * wx + d.y * wy + d.z * wz, uw = ux * wx + uy * wy + uz * wz;
  const den = uu - du * du;
  let s = den > 1e-9 ? (du * uw - uu * dw) / den : 0;
  s = clamp(s, 0, len);
  const t = clamp((uw + s * du) / Math.max(1e-9, uu), 0, 1);
  s = clamp(-dw + t * du, 0, len);
  return Math.hypot(wx + d.x * s - ux * t, wy + d.y * s - uy * t, wz + d.z * s - uz * t);
}

export { PLANE };
