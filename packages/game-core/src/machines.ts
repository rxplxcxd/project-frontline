/**
 * What moves in a map and is solid: trains, lifts, cranes, doors. Where a part is follows from a few numbers (the
 * state, decided by the server) and the clock alone, so server, clients and bots work out the same place and nothing
 * is simulated twice. Whoever stands on it is carried along (movement.ts), whoever is in its way is pushed aside, or
 * it waits for them.
 */
import type { MapBox, ContainerPlacement, PropPlacement } from './maps/types.js';
import type { Match, PlayerInput, PlayerState } from './match.js';
import type { Vec3 } from './math.js';
import { BoxFlag, emptyMover, off as fromTable, onto, went, type Box, type CollisionWorld, type Mover } from './world.js';
import { depth, list as listOf, pull, sideOf, wading, waveAt, type StormDef } from './storm.js';
import { doorPos, passable, phaseAt, QUIET, type HouseDef, type HousePhase } from './house.js';
import { floatPos, letGo, openable, settle, standOf, tideAt, type TideDef } from './tide.js';
import { airOfLoop, BLIND, coldStart, drilled, fogAt, freezeAt, gateAt, ICY, inRoom, melted, storeAir, switchTo, warmAt, type ColdDef, type FreezeDef, type FreezePhase, type GateDef, type Loop, type Room3, type ThermalDef } from './thermal.js';
import { hold, holdable, sendable, sendOff, metroAt, metroDue, metroLeap, metroPos, metroSpeed, type MetroAt, type MetroDef } from './metro.js';
import { call, callable, onStage, stageAt, strike, type StageAt, type StageDef } from './stage.js';
import { blast, driftAt, dustSight, frontAt, jetAt, jetFree, shareIn, type DesertDef, type FrontAt, type FrontDef, type JetDef } from './desert.js';
import { GATE, gateUp, gustAt, inGust, platformAt, platformFree, platformPos, platformStep, platformUse, type FacadeDef, type GustAt, type GustDef, type PlatformAt, type PlatformDef } from './facade.js';
import { bridgeAt, flareAt, flareLight, flarePos, NEVER, type RigDef, type VentDef } from './rig.js';

/** One step of the simulation (s): a part's own speed is how far it comes in one. */
const STEP = 1 / 60;

/** Something that moves as one: boxes, containers and props where they are while the offset is nought. */
export interface PartDef {
  boxes: MapBox[];
  containers?: ContainerPlacement[];
  props?: PropPlacement[];
}

/** A lever, a desk, a button: hold for `secs`. */
/**
 * `lever`, `desk`: of the signal box and of the crane. `wheel`: turned hand over hand, `at` its middle. `knife`: a switch thrown between out and up, `at` where its
 * blades turn. `push`, `pair`: a button held in, `at` the middle of the lid.
 */
export type ControlKind = 'lever' | 'desk' | 'wheel' | 'knife' | 'push' | 'pair';

export interface ControlDef {
  /** The point the hand goes to, and from how far one gets there (m). */
  at: Vec3;
  reach?: number;
  secs: number;
  /** What kind of thing it is: it moves, and the hands move with it (client: engine/world/controls.ts). */
  as?: ControlKind;
  /** What holds it, where nothing on the map does: the case of a desk's handle, a post under a button, the gear box behind a wheel. */
  on?: 'case' | 'mast' | 'post' | 'stem';
  /** Which way one looks who works it: one steps up to it, `STAND` before it. */
  yaw?: number;
  /** Moves along with the first part: `at` is told from its middle. */
  aboard?: boolean;
}

interface Base {
  id: string;
  name: string;
  controls: ControlDef[];
}

/** Goes from one place to another and stays there: door, lift, load of a crane. */
export interface ShuttleDef extends Base {
  kind: 'shuttle';
  /** `cargo`: breaks loose in a storm. */
  what: 'door' | 'lift' | 'raft' | 'crane' | 'cargo' | 'rack';
  part: PartDef;
  /** Runs above it and does not go up and down with it (the trolley of a crane). Seen only. */
  trolley?: PartDef;
  /** Points of the load the ropes hang on, up to the height of the trolley. */
  ropes?: { at: Vec3[]; top: number };
  stops: { name: string; at: Vec3 }[];
  /** Metres a second; `up`: how high it is lifted first, and how fast. */
  speed: number;
  up?: { by: number; speed: number };
  /** Goes on by itself after so long (s), back to the first place after so long (s). */
  cycle?: number;
  back?: number;
}

export interface TrainDef extends Base {
  kind: 'train';
  /** From the front to the end. `len` over the couplings (m). */
  cars: { part: PartDef; len: number }[];
  /** Straight, along x: the middle of the track and the height of the rails' bed. */
  tracks: { name: string; y: number; z: number }[];
  /** Where it comes from and goes to (m from the middle), and the stretch in which people are about. */
  far: number;
  yard: number;
  speed: number;
  /** When the front of the first one gets to the yard, and how often one comes (s). */
  first: number;
  every: number;
  /** Bell and signal so long before (s); from then on the points are locked. */
  warn: number;
  /** The second control asks for the next one: it is there so soon after (s). */
  call?: number;
}

export type MachineDef = ShuttleDef | TrainDef | StormDef | RigDef | HouseDef | TideDef | ColdDef | MetroDef | StageDef | DesertDef | FacadeDef;

/** What of a machine is solid and moves, in the order of its movers. */
export function partsOf(d: MachineDef): PartDef[] {
  return d.kind === 'stage' ? [d.floor, d.sets] : d.kind === 'train' ? d.cars.map((c) => c.part) : d.kind === 'platform' ? [d.part, ...d.gates.map((g) => g.part)] : d.kind === 'shuttle' ? [d.part] : d.kind === 'bridge' ? d.halves : d.kind === 'house' ? d.doors.map((o) => o.part) : d.kind === 'thermal' ? d.plugs.map((o) => o.part) : d.kind === 'gate' || d.kind === 'drill' ? [d.part] : d.kind === 'tide' ? d.floats.map((f) => f.part) : d.kind === 'metro' ? [d.body, ...d.leaves.map((l) => l.part)] : d.kind === 'front' ? d.drifts.map((o) => o.part) : [];
}

/**
 * Shuttle: from stop `a` to stop `b` since `t`; `h` ≥ 0: waiting for somebody in the way, that far on (s).
 * Train: the one that comes takes track `a`, the points stand for `b`; asked for last at `t`, and by that they all come `h` seconds sooner than the timetable says.
 * Flare: `a` 1 when one was sent up by hand, at `t`. Power: `a` 1 while it is off, since `t`. Bridge: `a` 1 since the keys were turned at `t`.
 * Vent: opened `a` times, last at `t`.
 * Metro: held back `a` times, last at `t`, and before that it had lost `b` seconds.
 * Stage: called `a` times, last at `t`; so many seconds were cut out of the takes by that: `b`.
 * Jet: started `a` times, last at `t`. Front: nothing, the clock alone moves it (desert.ts).
 * Platform: see facade.ts. Gust: nothing, the clock alone.
 * House: see house.ts. Tide: see tide.ts. Thermal, freeze, gate, drill: see thermal.ts.
 * Storm: the waves throw it to one side and the other in turn, turned round when `b` is 1; the pumps ran last after wave `h`, at `t`, and up to that wave `a` counts.
 */
export interface MachineState {
  a: number;
  b: number;
  t: number;
  h: number;
}

/** How long a load waits after the way is clear (s), and how far ahead it looks (s). */
const CLEAR = 0.6, AHEAD = 0.45;
export const TRAIN = { aside: 35, under: 999 };

const ease = (k: number): number => k * k * (3 - 2 * k);

/** How long a shuttle is on its way between two places (s). */
export function wayTime(d: ShuttleDef, a: number, b: number): number {
  if (a === b) return 0;
  const p = d.stops[a]!.at, q = d.stops[b]!.at, up = d.up ? 2 * (d.up.by / d.up.speed) : 0;
  return up + Math.hypot(q.x - p.x, q.z - p.z, d.up ? 0 : q.y - p.y) / d.speed;
}

/** Where it is after `s` seconds of the way. */
function along(d: ShuttleDef, a: number, b: number, s: number, out: Vec3): Vec3 {
  const p = d.stops[a]!.at, q = d.stops[b]!.at, all = wayTime(d, a, b);
  if (s <= 0 || a === b) return Object.assign(out, a === b ? q : p);
  if (s >= all) return Object.assign(out, q);
  if (!d.up) {
    const k = ease(s / all);
    out.x = p.x + (q.x - p.x) * k;
    out.y = p.y + (q.y - p.y) * k;
    out.z = p.z + (q.z - p.z) * k;
    return out;
  }
  const lift = d.up.by / d.up.speed, top = Math.max(p.y, q.y) + d.up.by, k = ease(Math.min(1, Math.max(0, (s - lift) / (all - 2 * lift))));
  out.x = p.x + (q.x - p.x) * k;
  out.z = p.z + (q.z - p.z) * k;
  out.y = s < lift ? p.y + (top - p.y) * ease(s / lift) : s > all - lift ? top + (q.y - top) * ease((s - all + lift) / lift) : top;
  return out;
}

/** The number of the train that is on its way or comes next, and when its front gets to the yard. */
export function trainAt(d: TrainDef, now: number, sooner = 0): { n: number; at: number; dir: 1 | -1; len: number } {
  if (sooner > 0) {
    const t = trainAt(d, now + sooner);
    return { ...t, at: t.at - sooner };
  }
  const len = d.cars.reduce((s, c) => s + c.len, 0), gone = (d.yard + d.far + len) / d.speed;
  const n = Math.max(0, Math.ceil((now - d.first - gone) / d.every));
  return { n, at: d.first + n * d.every, dir: n % 2 ? -1 : 1, len };
}

/** So long before it comes the points are locked: from when it can be seen (s). */
const held = (d: TrainDef): number => Math.max(d.warn, (d.far - d.yard) / d.speed) + 0.5;
/** A train is asked for only if that brings it so much sooner at least (s). */
const WORTH = 8;

/** So far from the point the hand goes to one stands who works a control (m), and so near to that place is near enough. */
export const STAND = 0.6;
const STOOD = 0.05;

const A: Vec3 = { x: 0, y: 0, z: 0 }, B: Vec3 = { x: 0, y: 0, z: 0 };

/** Does the way from `a` to `b` go through this box? */
const PANES: Box[] = [];
/** Does the way from a to b lead through this box? */
function crosses(q: Room3, a: Vec3, b: Vec3): boolean {
  let lo = 0, hi = 1;
  for (const k of ['x', 'y', 'z'] as const) {
    const d = b[k] - a[k];
    if (Math.abs(d) < 1e-9) {
      if (a[k] < q.min[k] || a[k] > q.max[k]) return false;
      continue;
    }
    const u = (q.min[k] - a[k]) / d, v = (q.max[k] - a[k]) / d;
    lo = Math.max(lo, Math.min(u, v));
    hi = Math.min(hi, Math.max(u, v));
    if (lo > hi) return false;
  }
  return true;
}

const CALM = { slow: 1, push: 0 } as const;

export class Machines {
  readonly movers: Mover[] = [];
  /** The movers of each machine. */
  readonly of: Mover[][] = [];
  state: MachineState[];
  /** The time everything stands at now. */
  clock = 0;
  private readonly clearAt: number[];
  /** The number of the storm among the machines, or −1. */
  readonly storm: number;
  /** The number of the tide among them, or −1. */
  readonly sea: number;
  /** The numbers of the heating and of the store that is frozen, or −1. */
  readonly heating: number;
  readonly store: number;
  /** The numbers of the dust and of the engine, or −1. */
  readonly dust: number;
  readonly jet: number;
  /** The wind that comes in gusts, or -1. */
  readonly wind: number;
  private readonly work = new Map<string, { i: number; c: number; since: number; done: boolean }>();

  /** Whether a box of the map still stands in this match. */
  stands(box: Box): boolean {
    return this.world.stands(box);
  }

  constructor(readonly defs: readonly MachineDef[], private readonly world: CollisionWorld) {
    this.heating = defs.findIndex((d) => d.kind === 'thermal');
    this.store = defs.findIndex((d) => d.kind === 'freeze');
    this.state = defs.map((d) => (d.kind === 'thermal' ? coldStart(d) : d.kind === 'storm' ? { a: 0, b: 0, t: 0, h: -9 } : { a: 0, b: 0, t: d.kind === 'tide' ? -d.start : 0, h: -1 }));
    this.sea = defs.findIndex((d) => d.kind === 'tide');
    this.storm = defs.findIndex((d) => d.kind === 'storm');
    this.dust = defs.findIndex((d) => d.kind === 'front');
    this.jet = defs.findIndex((d) => d.kind === 'jet');
    this.wind = defs.findIndex((d) => d.kind === 'gust');
    if (this.jet >= 0) world.gust = (p) => blast(defs[this.jet] as JetDef, this.state[this.jet]!, p, this.clock);
    this.clearAt = defs.map(() => 0);
    for (const d of defs) {
      const list = partsOf(d).map((p, k) => {
        const m = emptyMover(this.movers.length, `${d.id}${d.kind === 'train' || d.kind === 'house' || d.kind === 'tide' || d.kind === 'thermal' || d.kind === 'metro' || d.kind === 'front' || (d.kind === 'platform' && k) ? k : ''}`, p.boxes.filter((b) => !b.noCollide), d.kind === 'train' || (d.kind === 'metro' && !k));
        m.steady = d.kind === 'bridge';
        if (d.kind === 'house') (m.thin = d.doors[k]!.axis === 'x' ? 'z' : 'x'), (m.cap = d.doors[k]!.kind === 'shutter' ? d.doors[k]!.at.y + d.doors[k]!.h : Infinity);
        if (d.kind === 'platform' && k) m.thin = d.gates[k - 1]!.thin;
        if (d.kind === 'stage') m.round = !k;
        if (d.kind === 'metro') (m.far = true), (m.thin = k ? 'z' : undefined);
        if (d.kind === 'front') m.thin = d.drifts[k]!.axis === 'x' ? 'z' : 'x';
        const way = d.kind === 'thermal' ? d.plugs[k]! : d.kind === 'gate' || d.kind === 'drill' ? d : null;
        if (way) m.thin = way.axis === 'x' ? 'z' : 'x';
        this.movers.push(m);
        return m;
      });
      this.of.push(list);
    }
    world.movers = this.movers;
    this.place(0);
  }

  // ---------------------------------------------------------------- where everything is
  /** Where a part is at a time; false while it is not there at all. */
  where(i: number, k: number, now: number, out: Vec3): boolean {
    const d = this.defs[i]!, s = this.state[i]!;
    if (d.kind === 'shuttle') {
      along(d, s.a, s.b, s.h >= 0 ? s.h : now - s.t, out);
      return true;
    }
    if (d.kind === 'bridge') {
      const { sag, gone } = bridgeAt(d, s, now);
      out.x = out.z = 0;
      out.y = -sag;
      return gone < 0;
    }
    if (d.kind === 'metro') return metroPos(d, s, k, now, out), true;
    if (d.kind === 'stage') return Object.assign(out, d.at), true;
    if (d.kind === 'platform') {
      if (!k) return platformPos(d, s, now, this.gusts, out), true;
      const g = d.gates[k - 1]!;
      Object.assign(out, g.at).y += GATE.rise * gateUp(d, s, g, now);
      return true;
    }
    if (d.kind === 'house') return doorPos(d, d.doors[k]!, s, now, out);
    if (d.kind === 'tide') return floatPos(d, d.floats[k]!, s, now, out);
    if (d.kind === 'gate') {
      out.x = out.y = out.z = 0;
      out[d.axis] = d.by * gateAt(this.defs[this.store] as FreezeDef, s, now);
      return true;
    }
    if (d.kind === 'thermal' || d.kind === 'drill') {
      // ice sinks into the ground it stands on
      const k1 = d.kind === 'drill' ? drilled(s, now) : melted(warmAt(d, s, d.plugs[k]!.loop, now));
      out.x = out.z = 0;
      out.y = -2.9 * k1;
      return k1 < 1;
    }
    if (d.kind === 'front') {
      const lies = driftAt(d, d.drifts[k]!, now, this.jet >= 0 ? (this.defs[this.jet] as JetDef) : null, this.jet >= 0 ? this.state[this.jet]! : null);
      out.x = out.z = 0;
      out.y = -d.low * (1 - lies);
      return lies > 0;
    }
    if (d.kind !== 'train') return false;
    const tr = trainAt(d, now, s.h), track = d.tracks[s.a]!;
    let lead = 0;
    for (let j = 0; j < k; j++) lead += d.cars[j]!.len;
    // from the front of the train to the middle of this car
    const x = -d.yard + d.speed * (now - tr.at) - lead - d.cars[k]!.len / 2;
    out.x = tr.dir * x;
    out.y = track.y;
    out.z = track.z;
    return Math.abs(x) < d.far;
  }

  /** Puts everything where it belongs at this time. */
  place(now: number): void {
    this.clock = now;
    if (this.sea >= 0 && this.world.terrain) this.world.terrain.seaY = this.tide(now)!.level;
    if (this.heating >= 0) this.freezeOver(now);
    this.defs.forEach((d, i) => {
      const turn = d.kind === 'train' ? trainAt(d, now, this.state[i]!.h).dir : 1, leap = d.kind === 'metro' ? metroLeap(d, this.state[i]!, now - STEP, now) : null;
      this.of[i]!.forEach((m, k) => {
        m.on = this.where(i, k, now, A);
        if (!m.on) return;
        const was = this.where(i, k, now - STEP, B);
        const angle = d.kind === 'stage' ? stageAt(d, this.state[i]!, now).angle : 0, a0 = d.kind === 'stage' ? stageAt(d, this.state[i]!, now - STEP).angle : 0;
        m.da = Math.abs(angle - a0) > Math.PI ? angle - a0 + 2 * Math.PI : angle - a0;
        // (a new round puts it back at once)
        if (Math.abs(m.da) > 0.1) m.da = 0;
        const same = m.set && angle === m.angle && turn === m.turn && A.x === m.at.x && A.y === m.at.y && A.z === m.at.z;
        m.d.x = was ? A.x - B.x : 0;
        m.d.y = was ? A.y - B.y : 0;
        m.d.z = was ? A.z - B.z : 0;
        if (leap) (m.d.x -= leap.x), (m.d.y -= leap.y), (m.d.z -= leap.z);
        // (a train that turns round out there has not driven the way between)
        if (Math.hypot(m.d.x, m.d.y, m.d.z) > 1) m.d.x = m.d.y = m.d.z = 0;
        if (!same) m.move(A, turn, angle);
      });
    });
  }

  /** Where everything is in the picture that is drawn now, between two steps. */
  look(now: number): void {
    this.defs.forEach((d, i) => {
      const a = d.kind === 'stage' ? stageAt(d, this.state[i]!, now).angle : 0;
      this.of[i]!.forEach((m, k) => ((m.shown = this.where(i, k, now, m.show)), (m.showAngle = a)));
    });
  }

  // ---------------------------------------------------------------- the stage that turns
  /** The revolving stage and what it is doing, or null on a map without one. */
  stage(now = this.clock): { i: number; def: StageDef; at: StageAt } | null {
    const i = this.defs.findIndex((d) => d.kind === 'stage'), d = this.defs[i];
    return d?.kind === 'stage' ? { i, def: d, at: stageAt(d, this.state[i]!, now) } : null;
  }
  onStage(p: Vec3, wide = 0): boolean {
    return this.defs.some((d) => d.kind === 'stage' && onStage(d, p, wide));
  }
  /** What lies on the stage goes round with it: called once a step with all that lies about. */
  spin(list: Iterable<Vec3 | null | undefined>): void {
    const st = this.stage();
    if (!st || st.at.phase !== 'turn') return;
    const m = this.of[st.i]![0]!;
    for (const p of list) if (p && onStage(st.def, p)) {
      const d = went(m, p);
      (p.x += d.x), (p.z += d.z);
    }
  }

  // ---------------------------------------------------------------- the façade
  private get gusts(): GustDef | null {
    const d = this.defs[this.wind];
    return d?.kind === 'gust' ? d : null;
  }
  /** What the wind does, or null on a map without gusts. */
  gust(now = this.clock): (GustAt & { def: GustDef }) | null {
    const d = this.gusts;
    return d && { ...gustAt(d, now), def: d };
  }
  /** Does a gust get this one here? Whoever ducks, or has something as high as a man between them and the wind, feels nothing. */
  windy(p: Vec3, height: number, dir: readonly [number, number]): boolean {
    const d = this.gusts;
    return !!d && height > 1.4 && inGust(d, p) && !this.world.raycast({ x: p.x, y: p.y + 0.9, z: p.z }, { x: -dir[0], y: 0, z: -dir[1] }, 3, BoxFlag.INVISIBLE);
  }
  /** The platform number `i` and what it is doing. */
  platform(i: number, now = this.clock): (PlatformAt & { def: PlatformDef }) | null {
    const d = this.defs[i];
    return d?.kind === 'platform' ? { ...platformAt(d, this.state[i]!, now), def: d } : null;
  }

  // ---------------------------------------------------------------- the train one rides on
  /** The train that takes people along, where it is on its round, or null on a map without one. */
  metro(now = this.clock): { i: number; def: MetroDef; at: MetroAt; speed: number } | null {
    const i = this.defs.findIndex((d) => d.kind === 'metro'), d = this.defs[i];
    return d?.kind === 'metro' ? { i, def: d, at: metroAt(d, this.state[i]!, now), speed: metroSpeed(d, this.state[i]!, now) } : null;
  }
  /** Seconds until it stands at this stop with open doors. */
  due(stop: number, now = this.clock): number {
    const m = this.metro(now);
    return m ? metroDue(m.def, this.state[m.i]!, stop, now) : Infinity;
  }
  /** Is this place inside the train (or on its roof)? */
  aboard(p: Vec3): boolean {
    const m = this.metro(), v = m && this.of[m.i]![0]!;
    return !!v && p.x > v.lo.x && p.x < v.hi.x && p.z > v.lo.z - 0.05 && p.z < v.hi.z + 0.05 && p.y > v.at.y - 0.3 && p.y < v.hi.y + 1;
  }
  /** What lay in the train at `was` and has been put into the other tunnel with it since: which places, and how far (metro.ts). */
  leapt(was: number, now: number): { has: (p: Vec3) => boolean; by: Vec3 } | null {
    const m = this.metro(now), by = m && metroLeap(m.def, this.state[m.i]!, was, now);
    return by ? { by, has: (p) => this.aboard({ x: p.x + by.x, y: p.y + by.y, z: p.z + by.z }) } : null;
  }
  /** A cloud in the train stays in it (gear.ts). */
  hang<T extends { pos: Vec3; on?: number; in?: Vec3 }>(s: T): T {
    const m = this.metro();
    if (m && this.aboard(s.pos)) (s.on = this.of[m.i]![0]!.index), (s.in = this.local(s.on, s.pos));
    return s;
  }
  drift(list: readonly { pos: Vec3; on?: number; in?: Vec3 }[], seen = false): void {
    for (const s of list) if (s.on !== undefined && s.in) Object.assign(s.pos, this.world3(s.on, s.in, seen));
  }
  /** Is this place on its track, with the train there or about to be within so many seconds? */
  private onLine(d: MetroDef, i: number, p: Vec3, soon: number, wide: number): boolean {
    const s = this.state[i]!, m = metroAt(d, s, this.clock);
    for (const [k, q] of d.stops.entries()) {
      if (Math.abs(p.z - q.at.z) > wide || p.y > q.at.y - 0.25 || p.y < q.at.y - d.floor - 1) continue;
      const ahead = p.x > q.at.x + d.half - 1;
      if (m.stop === k && !m.over && (m.phase === 'ride' ? m.since < 7 : ahead ? m.left + (m.phase === 'open' ? d.close : 0) < soon : true)) return true;
      // (it is in the hall for the last seconds before it stands)
      if (m.next === k && m.phase === 'ride' && m.left < soon + d.brake + 1) return true;
    }
    return false;
  }

  // ---------------------------------------------------------------- trains
  /** Seconds until a train is in the yard (negative: it is there), or null when none has been announced. */
  coming(i: number, now = this.clock): { left: number; track: number; dir: 1 | -1 } | null {
    const d = this.defs[i];
    if (d?.kind !== 'train') return null;
    const t = trainAt(d, now, this.state[i]!.h), left = t.at - now;
    return left <= d.warn && -left < (2 * d.yard + t.len) / d.speed ? { left, track: this.state[i]!.a, dir: t.dir } : null;
  }

  /** Is this place on a track a train is about to take or is on? `soon`: only when it is there within so many seconds. */
  danger(p: Vec3, soon = Infinity, wide = 1.95): boolean {
    for (let i = 0; i < this.defs.length; i++) {
      const c = this.coming(i), d = this.defs[i]!;
      if (d.kind === 'metro' && this.onLine(d, i, p, soon, wide)) return true;
      if (!c || d.kind !== 'train') continue;
      const tr = d.tracks[c.track]!;
      if (Math.abs(p.z - tr.z) > wide || p.y > tr.y + 0.9 || p.y < tr.y - 1) continue;
      // the front, and the end, on their way through
      const x = p.x * c.dir + d.yard, front = -c.left * d.speed, len = trainAt(d, this.clock).len;
      if (x > front - len - 1 && (x - front) / d.speed < soon) return true;
    }
    return false;
  }

  /** What is shut or dear to walk through now, for everybody who plans a way (NavGrid.zones). */
  zones(): { key: string; list: { min: Vec3; max: Vec3; cost: number }[] } {
    const list: { min: Vec3; max: Vec3; cost: number }[] = [];
    let key = '';
    this.defs.forEach((d, i) => {
      const s = this.state[i]!;
      if (d.kind === 'train') {
        const c = this.coming(i), on = !!c && c.left < 5, t = d.tracks[c?.track ?? 0]!;
        key += on ? `t${c.track}` : '-';
        if (on) list.push({ min: { x: -d.yard, y: t.y - 0.5, z: t.z - 1.7 }, max: { x: d.yard, y: t.y + 0.8, z: t.z + 1.7 }, cost: 12 });
      } else if (d.kind === 'metro') {
        // nobody gets through under the train while it stands there, and nobody sets out over its track while it comes or goes
        const m = metroAt(d, s, this.clock);
        for (const [k, q] of d.stops.entries()) {
          const there = m.stop === k && !m.over && (m.phase !== 'ride' || m.since < 7), soon = !there && metroDue(d, s, k, this.clock) < 14;
          key += there ? 'o' : soon ? '-' : 'x';
          const box = (cost: number, far: number): void => void list.push({ min: { x: q.at.x - far, y: q.at.y - d.floor - 0.5, z: q.at.z - d.wide }, max: { x: q.at.x + far, y: q.at.y - 0.3, z: q.at.z + d.wide }, cost });
          if (there) box(Infinity, d.half + 0.6);
          if (there || soon) box(12, d.half + 30);
        }
      } else if (d.kind === 'stage') {
        // each quarter has ways of its own; nobody sets foot on it once the bell has rung
        const a = stageAt(d, s, this.clock), busy = a.phase === 'turn' || (a.phase === 'bell' && a.since > 1), k = a.phase === 'turn' ? a.n + 1 : a.n, set = k % d.names.length;
        key += `s${set}${busy ? 'x' : ''}`;
        const q = (set * Math.PI) / 2, sn = Math.round(Math.sin(q)), cs = Math.round(Math.cos(q));
        for (const b of [...d.sets.boxes, ...d.floor.boxes]) {
          if (b.noCollide || b.min.y > 1.7 || b.max.y < 0.3) continue;
          const x = (b.min.x + b.max.x) / 2, z = (b.min.z + b.max.z) / 2, w = (b.max.x - b.min.x) / 2, l = (b.max.z - b.min.z) / 2;
          const cx = d.at.x + x * cs + z * sn, cz = d.at.z - x * sn + z * cs, ex = (cs ? w : l) + 0.36, ez = (cs ? l : w) + 0.36;
          list.push({ min: { x: cx - ex, y: d.at.y - 0.5, z: cz - ez }, max: { x: cx + ex, y: d.at.y + 0.5, z: cz + ez }, cost: Infinity });
        }
        const e = d.r * 0.92;
        if (busy) list.push({ min: { x: d.at.x - e, y: d.at.y - 0.5, z: d.at.z - e }, max: { x: d.at.x + e, y: d.at.y + 0.5, z: d.at.z + e }, cost: 6 });
      } else if (d.kind === 'storm') {
        // the open bow while the wave comes, and the wet side of the hold
        const w = waveAt(d, this.clock), out = !d.wake && (w.next - this.clock < 5 || (w.n >= 0 && this.clock - w.at < 4)), l = listOf(d, s, this.clock), wet = l.k > 0.5;
        key += `${out ? 'w' : '-'}${wet ? l.side : 0}`;
        if (out) list.push({ min: { x: Math.min(d.from, d.to), y: d.low, z: -d.side }, max: { x: Math.max(d.from, d.to), y: d.high, z: d.side }, cost: 2.5 });
        if (wet) list.push({ min: { x: d.hold.min.x, y: d.hold.min.y - 0.5, z: l.side > 0 ? d.hold.max.z - 4.5 : d.hold.min.z }, max: { x: d.hold.max.x, y: d.hold.min.y + 0.6, z: l.side > 0 ? d.hold.max.z : d.hold.min.z + 4.5 }, cost: 3 });
      } else if (d.kind === 'bridge') {
        // nobody sets out over it any more once the horn has gone, and there is no way afterwards
        const gone = !!s.a && bridgeAt(d, s, this.clock).gone >= 0;
        key += gone ? 2 : s.a;
        if (s.a) for (const m of this.of[i]!) for (const b of m.home) if (b.max.y - b.min.y < 0.5) list.push({ min: { x: b.min.x, y: b.max.y - 0.6, z: b.min.z }, max: { x: b.max.x, y: b.max.y + 0.6, z: b.max.z }, cost: gone ? Infinity : 40 });
      } else if (d.kind === 'house') {
        for (const o of d.doors) {
          const p = passable(d, o, s, this.clock), x = o.axis === 'x' ? o.w / 2 + 0.3 : 0.55, z = o.axis === 'x' ? 0.55 : o.w / 2 + 0.3;
          key += p;
          if (p < 2) list.push({ min: { x: o.at.x - x, y: o.at.y - 0.5, z: o.at.z - z }, max: { x: o.at.x + x, y: o.at.y + 1, z: o.at.z + z }, cost: p ? 14 : Infinity });
        }
      } else if (d.kind === 'tide') {
        // (a step of the sea of a hand's breadth changes nothing about the way)
        key += Math.round(this.tide()!.level * 4) / 4;
        // boats lie where they are, up or down
        for (const [k, m] of this.of[i]!.entries()) for (const b of m.home) {
          const o = d.floats[k]!;
          list.push({ min: { x: b.min.x + o.at.x - 0.4, y: d.low - 2, z: b.min.z + o.at.z - 0.4 }, max: { x: b.max.x + o.at.x + 0.4, y: d.high + 0.2, z: b.max.z + o.at.z + 0.4 }, cost: Infinity });
        }
      } else if (d.kind === 'thermal' || d.kind === 'drill' || d.kind === 'gate') {
        for (const [k, o] of (d.kind === 'thermal' ? d.plugs : [d]).entries()) {
          const open = d.kind === 'gate' ? this.gateOpen(d, s) : !this.where(i, k, this.clock, A);
          key += open ? 1 : 0;
          const x = o.axis === 'x' ? o.w / 2 + 0.3 : 0.6, z = o.axis === 'x' ? 0.6 : o.w / 2 + 0.3;
          if (!open) list.push({ min: { x: o.at.x - x, y: o.at.y - 0.5, z: o.at.z - z }, max: { x: o.at.x + x, y: o.at.y + 1, z: o.at.z + z }, cost: Infinity });
        }
      } else if (d.kind === 'front') {
        for (const [k, o] of d.drifts.entries()) {
          // (one that is only just coming is walked over)
          const open = !this.where(i, k, this.clock, A) || A.y < -0.85 * d.low;
          key += open ? 1 : 0;
          const x = o.axis === 'x' ? o.w / 2 + 0.3 : 0.7, z = o.axis === 'x' ? 0.7 : o.w / 2 + 0.3;
          if (!open) list.push({ min: { x: o.at.x - x, y: o.at.y - 0.5, z: o.at.z - z }, max: { x: o.at.x + x, y: o.at.y + 1, z: o.at.z + z }, cost: Infinity });
        }
      } else if (d.kind === 'jet') {
        const { phase } = jetAt(d, s, this.clock), on = phase !== 'off' && phase !== 'down';
        key += on ? 'j' : '-';
        if (on) list.push({ min: { ...d.lane.min, y: d.lane.min.y - 0.5 }, max: { ...d.lane.max }, cost: 60 });
      } else if (d.kind === 'freeze') {
        // nobody sets out through it once the lamps are amber
        const f = freezeAt(d, this.clock), shun = (f.phase === 'warn' && f.left < 14) || f.phase === 'shut';
        key += shun ? 'f' : '-';
        if (shun) list.push({ ...d.room, cost: 4 });
      } else if (d.kind !== 'shuttle') {
        key += '.';
      } else if (d.what === 'crane' || d.what === 'cargo' || d.what === 'rack') {
        const o = d.stops[s.b]!.at;
        key += s.b;
        // (as wide as a body is: a place at the very edge cannot be stood on)
        for (const b of this.of[i]![0]!.home) list.push({ min: { x: b.min.x + o.x - 0.4, y: b.min.y + o.y - 0.5, z: b.min.z + o.z - 0.4 }, max: { x: b.max.x + o.x + 0.4, y: b.max.y + o.y - 0.2, z: b.max.z + o.z + 0.4 }, cost: 150 });
      }
    });
    return { key, list };
  }

  /** The way off a track with a train coming, for somebody who stands there: +1 or -1 along z, or 0. */
  off(p: Vec3, soon: number): number {
    if (!this.danger(p, soon)) return 0;
    for (let i = 0; i < this.defs.length; i++) {
      const c = this.coming(i), d = this.defs[i]!;
      if (d.kind === 'metro') for (const q of d.stops) if (Math.abs(p.y + d.floor - q.at.y) < 1 && Math.abs(p.z - q.at.z) < d.wide + 0.6) return p.z >= q.at.z ? 1 : -1;
      if (c && d.kind === 'train' && Math.abs(p.z - d.tracks[c.track]!.z) < 2.2) return p.z >= d.tracks[c.track]!.z ? 1 : -1;
    }
    return 0;
  }

  // ---------------------------------------------------------------- the storm
  /** What the ship does to somebody in this step: how much of their speed is left, and how fast they are pushed to the side (m/s). */
  weather(p: Vec3, height: number): { slow: number; push: number; side?: number } {
    const d = this.defs[this.storm], j = this.defs[this.jet], w = this.gust();
    if (w) {
      if (w.k < 0.02 || !this.windy(p, height, w.dir)) return CALM;
      const v = w.k * w.def.speed;
      return { slow: 1 - 0.2 * w.k, push: v * w.dir[1], side: v * w.dir[0] };
    }
    if (j?.kind === 'jet') {
      const k = blast(j, this.state[this.jet]!, p, this.clock);
      // whoever is behind something as high as a man has it easier
      return k > 0.02 && !this.world.raycast({ x: p.x, y: p.y + Math.min(height, 1.3) * 0.7, z: p.z }, { x: 0, y: 0, z: 1 }, 3, BoxFlag.INVISIBLE) ? { slow: 1 - 0.25 * k, push: -k * j.speed } : CALM;
    }
    if (d?.kind !== 'storm') return CALM;
    const s = this.state[this.storm]!, k = pull(d, p, this.clock), slow = wading(d, s, p, this.clock);
    if (!k) return slow === 1 ? CALM : { slow, push: 0 };
    return { slow, push: this.sheltered(d, p, height) ? 0 : k * d.push.speed * sideOf(s, waveAt(d, this.clock).n) };
  }

  /** Behind anything as high as a man, or with a roof above, a wave does nothing. */
  private sheltered(d: StormDef, p: Vec3, height: number): boolean {
    const at = { x: p.x, y: p.y + Math.min(height, 1.3) * 0.85, z: p.z }, skip = BoxFlag.INVISIBLE;
    return !!(this.world.raycast(at, { x: Math.sign(d.from - d.to), y: 0, z: 0 }, 4, skip) || this.world.raycast(at, { x: 0, y: 1, z: 0 }, 6, skip));
  }

  /** Would a wave get this one here? */
  exposed(p: Vec3, height: number): boolean {
    const d = this.defs[this.storm];
    return d?.kind === 'storm' && !d.wake && p.y >= d.low && p.y <= d.high && Math.abs(p.z) <= d.side && p.x >= Math.min(d.from, d.to) && p.x <= Math.max(d.from, d.to) && !this.sheltered(d, p, height);
  }

  /** How deep one stands in water here (m). */
  wet(p: Vec3): number {
    const d = this.defs[this.storm];
    return d?.kind === 'storm' && p.y > d.hold.min.y - 0.5 && p.y < d.hold.max.y ? Math.max(0, depth(d, this.state[this.storm]!, p.x, p.z, this.clock) - (p.y - d.hold.min.y)) : 0;
  }

  // ---------------------------------------------------------------- the tide
  /** How the sea stands, if it comes and goes on this map. */
  tide(now = this.clock): ReturnType<typeof tideAt> | null {
    const d = this.defs[this.sea];
    return d?.kind === 'tide' ? tideAt(d, this.state[this.sea]!, now) : null;
  }

  // ---------------------------------------------------------------- heat
  /** How warm a loop is (0..1); 1 where nothing is heated by turns. */
  warm(l: Loop, now = this.clock): number {
    const d = this.defs[this.heating];
    return d?.kind === 'thermal' ? warmAt(d, this.state[this.heating]!, l, now) : 1;
  }

  /** The air of a room that hangs on a loop, and of the store (°C). */
  air(of: Loop | 'store'): number {
    const d = this.defs[of === 'store' ? this.store : this.heating];
    if (d?.kind === 'freeze') return storeAir(d, this.clock);
    return d?.kind === 'thermal' ? airOfLoop(d, this.state[this.heating]!, of as Loop, this.clock) : 16;
  }

  /** What the store is doing, and how thick the fog in it is. */
  frozen(now = this.clock): { phase: FreezePhase; since: number; left: number; n: number; fog: number; def: FreezeDef } | null {
    const d = this.defs[this.store];
    return d?.kind === 'freeze' ? { ...freezeAt(d, now), fog: fogAt(d, now), def: d } : null;
  }

  /** Is this place in the store? */
  inStore(p: Vec3): boolean {
    const d = this.defs[this.store];
    return d?.kind === 'freeze' && inRoom(d.room, p);
  }

  /** Which loops are cold enough for ice on the floor and for blind panes, as bits; the fourth is the store. */
  private iced = 0;
  private blind: Room3[] = [];
  private freezeOver(now: number): void {
    const d = this.defs[this.heating] as ThermalDef, f = this.frozen(now);
    let on = 0, dim = 0;
    for (const l of [0, 1, 2] as const) {
      const k = this.warm(l, now);
      if (k < ICY) on |= 1 << l;
      if (k < BLIND) dim |= 1 << l;
    }
    if (f && f.fog > 0.5) on |= 8;
    const key = on | (dim << 4) | 256;
    if (key === this.iced) return;
    this.iced = key;
    this.world.ice = d.floors.filter((q) => on & (1 << q.loop));
    if (on & 8) this.world.ice.push(f!.def.room);
    this.blind = d.panes.filter((q) => dim & (1 << q.loop));
  }

  /** Does a pane white with frost, or the fog in the store, stand between these two? */
  veiled(a: Vec3, b: Vec3): boolean {
    const f = this.store >= 0 ? this.frozen()! : null;
    if (f && f.fog > 0.5 && (inRoom(f.def.room, a) || inRoom(f.def.room, b)) && Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) > f.def.sight) return true;
    // (a pane that has been shot out hides nobody)
    return this.blind.some((q) => crosses(q, a, b) && this.world.query(q.min.x, q.min.y, q.min.z, q.max.x, q.max.y, q.max.z, PANES).some((g) => g.mat === 'glass' && crosses(g, a, b)));
  }

  // ---------------------------------------------------------------- the server's part
  tick(m: Match): void {
    const now = m.time;
    this.defs.forEach((d, i) => {
      const s = this.state[i]!;
      if (d.kind === 'train') {
        const t = trainAt(d, now, s.h), left = t.at - now, who = this.sending(i);
        // (one that can be seen already, or still, stays where it is)
        if (s.a !== s.b && left > held(d)) s.a = s.b;
        // it comes: whoever sent it here, or sent for it, has moved something
        if (left <= held(d) && who.n !== t.n) {
          who.n = t.n;
          who.last = s.a;
          who.on = [who.points, who.call].filter((q, k, all) => q && all.indexOf(q) === k);
          for (const q of who.on) m.deeds.worked(q, d.id, 'Train sent');
          who.points = who.call = '';
        }
        return;
      }
      if (d.kind === 'storm') {
        const w = waveAt(d, now);
        if (w.n < 0 || this.broke === w.n) return;
        this.broke = w.n;
        for (const id of d.cargo) {
          const k = this.defs.findIndex((o) => o.id === id), o = this.defs[k];
          if (o?.kind === 'shuttle') this.loose.push({ i: k, at: w.at + Math.abs(o.stops[0]!.at.x - d.from) / d.speed });
        }
        m.events.push({ t: 'machine', id: d.id, to: sideOf(s, w.n), by: '' });
        return;
      }
      if (d.kind === 'tide') return settle(d, s, now);
      if (d.kind === 'freeze') return this.bite(d, m);
      if (d.kind === 'power') {
        if (s.a && now - s.t > d.back) this.turn(m, i, 0, '');
        return;
      }
      if (d.kind === 'platform') return platformStep(d, s, now);
      if (d.kind !== 'shuttle') return;
      if (s.a === s.b) {
        const rest = now - s.t;
        if (d.back !== undefined && s.b !== 0 && rest > d.back) this.send(i, 0, now);
        else if (d.cycle !== undefined && rest > d.cycle) this.send(i, (s.b + 1) % d.stops.length, now);
        return;
      }
      const gone = s.h >= 0 ? s.h : now - s.t;
      if (gone >= wayTime(d, s.a, s.b)) {
        Object.assign(s, { a: s.b, t: now, h: -1 });
        return;
      }
      if (this.blocked(m, i, d, gone)) {
        this.clearAt[i] = now + CLEAR;
        if (s.h < 0) s.h = gone;
      } else if (s.h >= 0 && now >= this.clearAt[i]!) {
        s.t = now - s.h;
        s.h = -1;
      }
    });
    for (let k = this.loose.length; k--; ) {
      const l = this.loose[k]!, s = this.state[l.i]!;
      if (now < l.at) continue;
      this.loose.splice(k, 1);
      if (s.a === s.b) this.send(l.i, (s.b + 1) % (this.defs[l.i] as ShuttleDef).stops.length, now);
    }
    // coins and bells: heard like shots as long as they last
    for (let k = this.din.length; k--; ) {
      const q = this.din[k]!, d = this.defs[q.i] as VentDef;
      if (now - this.state[q.i]!.t > d.lasts) this.din.splice(k, 1);
      else if (now >= q.at) (q.at = now + 1.2), m.noises.push({ pos: { ...d.at[0]! }, t: now, id: q.by, sup: false });
    }
    for (const [id, w] of this.work) {
      const p = m.players.get(id);
      if (!p?.alive) {
        this.work.delete(id);
        continue;
      }
      if (w.done || now - w.since < this.secs(w.i, w.c)) continue;
      w.done = true;
      if (this.use(w.i, p.id, m, w.c)) this.paid(w.i, p.id, m);
    }
  }

  /** Nobody stays in the store while it is frozen. */
  private bit = 0;
  private bite(d: FreezeDef, m: Match): void {
    const f = freezeAt(d, m.time);
    if (f.phase !== 'shut' || f.since < d.after || m.time - this.bit < 0.5) return;
    this.bit = m.time;
    for (const p of m.players.values()) if (p.alive && inRoom(d.room, p.move.pos)) m.applyDamage(p, null, d.hurt / 2, 'torso', 'cold', 0, { x: p.move.pos.x, y: p.move.pos.y + 1, z: p.move.pos.z }, false, false);
  }

  /** The wave that has been seen to, and what it is about to tear loose. */
  private broke = -1;
  private readonly loose: { i: number; at: number }[] = [];
  /** Slot machines that pay out, for whom, and when they are heard next. */
  private readonly din: { i: number; by: string; at: number }[] = [];

  /** What a hand on a machine is worth. A train pays when it comes (`tick`), a slot machine and a door only make somebody look up. */
  private paid(i: number, by: string, m: Match): void {
    const d = this.defs[i]!;
    if (d.kind === 'train') return;
    if (d.kind === 'gate' || (d.kind === 'vent' && d.what === 'jackpot')) m.deeds.small(by, d.id, d.name);
    else m.deeds.worked(by, d.id, d.name);
  }

  /** Trains: who set the points, who asked for the next one, where the last one went and on whose account. */
  private readonly sent: { points: string; call: string; n: number; last: number; on: string[] }[] = [];
  private sending(i: number): { points: string; call: string; n: number; last: number; on: string[] } {
    return (this.sent[i] ??= { points: '', call: '', n: -1, last: 0, on: [] });
  }
  /** A train has been asked for and is not there yet. */
  called(i: number): boolean {
    const d = this.defs[i], s = this.state[i];
    return d?.kind === 'train' && !!s && s.h > 0 && this.clock >= s.t && this.clock - s.t < (d.call ?? 0) + 0.5;
  }
  /** Who has sent the train that stands or drives in the yard. */
  senders(): readonly string[] {
    for (const [i, d] of this.defs.entries()) if (d.kind === 'train' && this.coming(i)) return this.sent[i]?.on ?? [];
    return [];
  }

  /** How long a hand has to stay on it (s): two at the keys of a bridge need less, a generator starts slower than it stops. */
  secs(i: number, c: number): number {
    const d = this.defs[i]!, one = d.controls[c]!.secs;
    if (d.kind === 'power') return this.state[i]!.a ? d.again : one;
    if (d.kind === 'bridge') for (const w of this.work.values()) if (w.i === i && w.c !== c) return d.both;
    return one;
  }

  /** Something that is on or off. */
  private turn(m: Match, i: number, a: number, by: string): void {
    Object.assign(this.state[i]!, { a, t: m.time });
    if (this.defs[i]!.kind === 'power') {
      m.dark?.forget();
      // without the generator no pump runs, and nothing is heated
      const h = this.defs[this.heating], s = this.state[this.heating];
      if (h?.kind === 'thermal') switchTo(h, s!, (s!.a % 3) + (a ? 3 : 0), m.time);
    }
    m.events.push({ t: 'machine', id: this.defs[i]!.id, to: a, by });
  }

  /** A new round finds everything as it was at the start. */
  round(m: Match): void {
    this.defs.forEach((d, i) => {
      if (d.kind === 'power' || d.kind === 'bridge' || d.kind === 'flare') this.state[i]!.a = 0;
      if (d.kind === 'stage') strike(this.state[i]!, m.time);
      if (d.kind === 'platform') Object.assign(this.state[i]!, { a: 0, b: -m.time, t: 0, h: -1 });
      if (d.kind === 'house') Object.assign(this.state[i]!, { a: 0, t: QUIET, h: -1 });
      if (d.kind === 'gate' || d.kind === 'drill' || d.kind === 'jet') this.state[i]!.a = 0;
      if (d.kind === 'thermal') Object.assign(this.state[i]!, coldStart(d), { t: m.time });
    });
    m.dark?.forget();
    this.place(this.clock);
  }

  /** Can one walk through this door, and still in a moment? */
  gateOpen(d: GateDef, s: MachineState): boolean {
    const f = this.frozen();
    return !f || (gateAt(f.def, s, this.clock) > 0.85 && !(f.phase === 'warn' && f.left < 1));
  }

  // ---------------------------------------------------------------- the house
  /** What state the house is in, if this map has one. */
  house(now = this.clock): { phase: HousePhase; since: number; left: number } | null {
    const i = this.defs.findIndex((d) => d.kind === 'house'), d = this.defs[i];
    return d?.kind === 'house' ? phaseAt(d, this.state[i]!, now) : null;
  }

  /** A charge has been set: the house locks down at once. */
  alarm(m: Match): void {
    this.defs.forEach((d, i) => d.kind === 'house' && this.lock(d, i, m, ''));
  }

  private lock(d: HouseDef, i: number, m: Match, by: string): void {
    Object.assign(this.state[i]!, { a: 1, t: m.time - d.open - d.suspect });
    m.events.push({ t: 'machine', id: d.id, to: 1, by });
  }

  /** Something half shut over this place: whoever goes on has to duck. */
  duck(p: Vec3): boolean {
    for (let i = 0; i < this.defs.length; i++) {
      const d = this.defs[i]!;
      if (d.kind !== 'house') continue;
      for (const v of this.of[i]!) if (v.on && v.lo.y > p.y + 0.5 && v.lo.y < p.y + 1.85 && p.x > v.lo.x - 1.1 && p.x < v.hi.x + 1.1 && p.z > v.lo.z - 1.1 && p.z < v.hi.z + 1.1) return true;
    }
    return false;
  }

  // ---------------------------------------------------------------- the platform
  /** Whether the bridge is part of what is fought for: then nobody can take it away. */
  pinned = false;

  /** Does this weather have flares? */
  get weatherFlare(): boolean {
    return this.defs.some((d) => d.kind === 'flare' && d.first < NEVER);
  }

  /** Is the light on? */
  get lamps(): boolean {
    return !this.defs.some((d, i) => d.kind === 'power' && this.state[i]!.a);
  }

  /** The flare in the air or announced, seconds after its launch, and how bright it is. */
  flare(now = this.clock): { since: number; pos: Vec3; k: number; warm: number } | null {
    const i = this.defs.findIndex((d) => d.kind === 'flare'), d = this.defs[i];
    if (d?.kind !== 'flare') return null;
    const since = flareAt(d, this.state[i]!, now);
    return since === null ? null : { since, pos: flarePos(d, since, { x: 0, y: 0, z: 0 }), ...flareLight(since) };
  }

  private send(i: number, to: number, now: number): void {
    const s = this.state[i]!;
    Object.assign(s, { a: s.b, b: to, t: now, h: -1 });
  }

  /** What a control does: the next place, or the other track. */
  use(i: number, by: string, m: Match, c = 0): boolean {
    if (!this.free(i, c)) return false;
    const d = this.defs[i]!, s = this.state[i]!;
    if (d.kind === 'train' && c === 1) {
      const left = trainAt(d, m.time, s.h).at - m.time;
      s.h = Math.max(0, s.h) + left - d.call!;
      s.t = m.time;
      this.sending(i).call = by;
      return m.events.push({ t: 'machine', id: d.id, to: -1, by }), true;
    } else if (d.kind === 'train') {
      s.b = (s.b + 1) % d.tracks.length;
      // (back where the last one went: nothing has changed)
      this.sending(i).points = s.b === this.sending(i).last ? '' : by;
    } else if (d.kind === 'storm') {
      // over to the other side, and what is in the hold now goes sooner
      s.a = s.b;
      s.b = 1 - s.b;
      s.t = m.time;
      s.h = waveAt(d, m.time).n;
    } else if (d.kind === 'tide' && c === 1) {
      s.b++;
      letGo(d, s, m.time);
      return m.events.push({ t: 'machine', id: d.id, to: -1 - (s.h % 2), by }), true;
    } else if (d.kind === 'tide') {
      Object.assign(s, { a: 1, b: s.b + 1, h: standOf(d, s, m.time) });
      return m.events.push({ t: 'machine', id: d.id, to: s.h % 2, by }), true;
    } else if (d.kind === 'metro') {
      if (c === 1) {
        sendOff(d, s, m.time);
        return m.events.push({ t: 'machine', id: d.id, to: -1, by }), true;
      }
      hold(d, s, m.time);
    }
    else if (d.kind === 'platform') {
      const k = this.stopOf(d, s, c), does = platformUse(d, s, k, m.time);
      return !!does && (m.events.push({ t: 'machine', id: d.id, to: does === 'send' ? -1 : k, by }), true);
    }
    else if (d.kind === 'stage') call(d, s, m.time);
    else if (d.kind === 'power') return this.turn(m, i, 1 - s.a, by), true;
    else if (d.kind === 'flare' || d.kind === 'bridge' || d.kind === 'drill') return this.turn(m, i, 1, by), true;
    else if (d.kind === 'gate' || d.kind === 'jet') return this.turn(m, i, s.a + 1, by), true;
    else if (d.kind === 'front' || d.kind === 'gust') return false;
    else if (d.kind === 'freeze') return false;
    else if (d.kind === 'thermal') {
      switchTo(d, s, c + (s.a >= 3 ? 3 : 0), m.time);
      s.h = m.time;
      return m.events.push({ t: 'machine', id: d.id, to: c, by }), true;
    }
    else if (d.kind === 'house') {
      // while it is suspicious one calms it, otherwise one shuts it
      const calm = phaseAt(d, s, m.time).phase === 'suspicion';
      s.b++;
      s.h = m.time;
      if (!calm) return this.lock(d, i, m, by), true;
      Object.assign(s, { a: 0, t: m.time });
      return m.events.push({ t: 'machine', id: d.id, to: 0, by }), true;
    } else if (d.kind === 'vent') {
      if (d.what === 'jackpot') this.din.push({ i, by, at: m.time });
      else for (const at of d.at) m.gear.cloud(at, d.lasts, by);
      return this.turn(m, i, s.a + 1, by), true;
    } else this.send(i, (s.b + 1) % d.stops.length, m.time);
    m.events.push({ t: 'machine', id: d.id, to: d.kind === 'metro' || d.kind === 'stage' ? s.a : s.b, by });
    return true;
  }

  // ---------------------------------------------------------------- the desert
  /** What the dust front does, or null on a map without one. */
  front(now = this.clock): (FrontAt & { def: FrontDef }) | null {
    const d = this.defs[this.dust];
    return d?.kind === 'front' ? { ...frontAt(d, now), def: d } : null;
  }
  /** What the engine on its stand does. */
  engine(now = this.clock): (ReturnType<typeof jetAt> & { def: JetDef }) | null {
    const d = this.defs[this.jet];
    return d?.kind === 'jet' ? { ...jetAt(d, this.state[this.jet]!, now), def: d } : null;
  }
  /** Is this too much dust for an eye at `a` (under a roof?) to make out what is at `b`? Where the engine blows there is none. */
  dusty(a: Vec3, b: Vec3, roof: boolean): boolean {
    const f = this.front();
    if (!f || f.k <= 0) return false;
    const e = this.engine(), clear = e && e.k > 0.3 ? shareIn(e.def.lane, a, b) : 0;
    return Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z) * (1 - clear) > dustSight(f.def, f.k, roof);
  }

  /** Is anybody (but for those who ride on it) where it will be in a moment? */
  private blocked(m: Match, i: number, d: ShuttleDef, gone: number): boolean {
    const s = this.state[i]!, mv = this.of[i]![0]!;
    for (const ahead of [0.15, AHEAD]) {
      along(d, s.a, s.b, gone + ahead, A);
      for (const p of m.players.values()) {
        if (!p.alive || p.move.on === mv.index) continue;
        const q = p.move.pos, r = 0.34;
        for (const b of mv.home) {
          if (q.x + r > b.min.x + A.x && q.x - r < b.max.x + A.x && q.z + r > b.min.z + A.z && q.z - r < b.max.z + A.z && q.y + p.move.height > b.min.y + A.y && q.y < b.max.y + A.y - 0.05) return true;
        }
      }
    }
    return false;
  }

  // ---------------------------------------------------------------- hands on it
  /** Which stop a control of a platform stands for: its own, or, aboard, the one it stands at. */
  private stopOf(d: PlatformDef, s: MachineState, c: number): number {
    return d.controls[c]?.aboard ? platformAt(d, s, this.clock).stop : c;
  }
  /** The same for whoever only knows its number. */
  stopAt(i: number, c: number): number {
    const d = this.defs[i];
    return d?.kind === 'platform' ? this.stopOf(d, this.state[i]!, c) : c;
  }
  /** Where a control is right now. */
  hold(i: number, c: number): Vec3 {
    const q = this.defs[i]!.controls[c]!, m = q.aboard ? this.of[i]![0] : null;
    return m ? { x: q.at.x + m.at.x, y: q.at.y + m.at.y, z: q.at.z + m.at.z } : q.at;
  }
  /** Can it be used right now? A train that has been announced keeps its track, a load on its way is not called back. */
  free(i: number, c?: number): boolean {
    const d = this.defs[i]!, s = this.state[i]!;
    // the board: a loop that is cold already cannot be shut off again
    if (d.kind === 'thermal') return s.a < 3 && s.a !== c && (s.h < 0 || this.clock - s.h > d.rest);
    if (d.kind === 'metro') return (c === 1 ? sendable : holdable)(d, s, this.clock);
    if (d.kind === 'stage') return callable(d, s, this.clock);
    if (d.kind === 'jet') return jetFree(d, s, this.clock);
    if (d.kind === 'front' || d.kind === 'gust') return false;
    if (d.kind === 'platform') return platformFree(d, s, this.stopOf(d, s, c ?? 0), this.clock) !== null;
    if (d.kind === 'gate') {
      const f = this.frozen();
      return f?.phase === 'shut' && f.since > 1 && f.left > 1 && gateAt(f.def, s, this.clock) < 0.2;
    }
    if (d.kind === 'drill') return !s.a;
    if (d.kind === 'freeze') return false;
    if (d.kind === 'storm') return s.h !== waveAt(d, this.clock).n;
    if (d.kind === 'tide') {
      if (c === 1) return openable(d, s, this.clock);
      const n = standOf(d, s, this.clock);
      return n >= 0 && n !== s.h;
    }
    if (d.kind === 'power') return this.clock - s.t > 2 || !s.t;
    if (d.kind === 'flare') return !s.a && d.first < NEVER && this.clock > 1 && flareAt(d, s, this.clock) === null;
    if (d.kind === 'bridge') return !s.a && !this.pinned;
    if (d.kind === 'vent') return !s.a || this.clock - s.t > d.lasts + d.rest;
    if (d.kind === 'house') {
      const { phase } = phaseAt(d, s, this.clock);
      return s.t < QUIET && (phase === 'open' || phase === 'suspicion') && (s.h < 0 || this.clock - s.h > d.rest);
    }
    if (d.kind !== 'train') return s.a === s.b;
    const left = trainAt(d, this.clock, s.h).at - this.clock;
    if (c === 1) return !this.coming(i) && left > d.call! + WORTH && left < d.every - (2 * d.yard + d.far) / d.speed;
    return left > held(d) || (left < 0 && !this.coming(i));
  }

  /** The control this player could take hold of. */
  may(p: PlayerState): { i: number; c: number } | null {
    const at = this.near(p);
    return at && this.free(at.i, at.c) ? at : null;
  }

  /** The control before this player, whether it can be moved now or not. */
  near(p: PlayerState): { i: number; c: number } | null {
    if (!p.alive || !p.move.onGround || p.move.mantle || p.move.zip || p.move.ladder) return null;
    let best: { i: number; c: number } | null = null, far = Infinity;
    this.defs.forEach((d, i) => {
      d.controls.forEach((c, k) => {
        const at = c.aboard ? this.hold(i, k) : c.at, dx = at.x - p.move.pos.x, dz = at.z - p.move.pos.z, r = Math.hypot(dx, dz), dy = at.y - p.move.pos.y;
        if (r > (c.reach ?? 1.5) || r >= far || dy < 0.2 || dy > 2.1) return;
        if (r > 0.35 && (dx * Math.sin(p.yaw) + dz * Math.cos(p.yaw)) / r < 0.45) return;
        far = r;
        best = { i, c: k };
      });
    });
    return best;
  }

  /** Has this player moved what they have their hand on? */
  finished(p: PlayerState): boolean {
    return !!this.work.get(p.id)?.done;
  }

  /** Is anybody at one of its controls? */
  taken(i: number): boolean {
    for (const w of this.work.values()) if (w.i === i) return true;
    return false;
  }

  /** What is left of an input while a hand is on a lever: one stands and looks, nothing else. */
  hands(p: PlayerState, inp: PlayerInput, m: Match): PlayerInput {
    const w = this.work.get(p.id);
    if (!inp.take || inp.fire || inp.melee || inp.throwing || inp.slot !== p.current || m.gear.busy(p)) {
      if (w) this.work.delete(p.id);
      return inp;
    }
    if (w?.done) return inp;
    const can = this.may(p);
    if (!can) {
      if (w) this.work.delete(p.id);
      return inp;
    }
    if (!w || w.i !== can.i || w.c !== can.c) this.work.set(p.id, { ...can, since: m.time, done: false });
    p.weapons[p.current]!.reloading = false;
    // one steps up to it: no arm is longer than an arm
    const q = this.defs[can.i]!.controls[can.c]!;
    let fwd = 0, right = 0;
    if (q.yaw !== undefined) {
      const at = this.hold(can.i, can.c), dx = at.x - Math.sin(q.yaw) * STAND - p.move.pos.x, dz = at.z - Math.cos(q.yaw) * STAND - p.move.pos.z, far = Math.hypot(dx, dz);
      if (far > STOOD) {
        const k = Math.min(1, far / 0.35) / far, sin = Math.sin(inp.yaw), cos = Math.cos(inp.yaw);
        fwd = (dx * sin + dz * cos) * k;
        right = (dx * cos - dz * sin) * k;
      }
    }
    return { ...inp, fwd, right, jump: false, sprint: false, ads: false, reload: false, heal: false, equip: false };
  }

  /** What this player is doing at a control: which one, and how far (0..1). */
  doing(id: string, now: number): { i: number; c: number; k: number } | null {
    const w = this.work.get(id);
    if (!w || w.done) return null;
    return { i: w.i, c: w.c, k: Math.min(1, Math.max(0, (now - w.since) / this.secs(w.i, w.c))) };
  }

  /** Who has a hand on what, since when: for whoever only sees them. */
  hired(): [string, number, number, number][] {
    return [...this.work].filter(([, w]) => !w.done).map(([id, w]) => [id, w.i, w.c, Math.round(w.since * 100) / 100]);
  }
  /** What the server says of the others; `me` is known better here. */
  hire(list: readonly (readonly [string, number, number, number])[], me: string): void {
    for (const id of this.work.keys()) if (id !== me && !list.some((w) => w[0] === id)) this.work.delete(id);
    for (const [id, i, c, since] of list) if (id !== me && this.defs[i]?.controls[c]) this.work.set(id, { i, c, since, done: false });
  }

  /** Whoever has a hand on this control, and for how long (s). */
  at(i: number, c: number, now: number): { id: string; t: number } | null {
    for (const [id, w] of this.work) if (w.i === i && w.c === c && !w.done) return { id, t: Math.max(0, now - w.since) };
    return null;
  }

  // ---------------------------------------------------------------- over the line
  wire(): number[][] {
    return this.state.map((s, i) => [s.a, s.b, Math.round(s.t * 1e4) / 1e4, i === this.storm ? s.h : s.h < 0 ? -1 : Math.round(s.h * 1e4) / 1e4]);
  }
  read(w: readonly (readonly number[])[]): void {
    w.forEach((v, i) => {
      if (this.state[i]) Object.assign(this.state[i]!, { a: v[0]!, b: v[1]!, t: v[2]!, h: v[3]! });
    });
  }

  /** A place on a part, told from the part itself: it stays the same while both move. */
  local(on: number, p: Vec3): Vec3 {
    const m = this.movers[on];
    return m ? onto(m, p) : { x: p.x, y: p.y, z: p.z };
  }
  /** And back. `seen`: in the picture, not in the last step. */
  world3(on: number, p: Vec3, seen = false): Vec3 {
    const m = this.movers[on];
    return m ? fromTable(m, p, seen ? m.showAngle : m.angle, seen ? m.show : m.at) : { x: p.x, y: p.y, z: p.z };
  }

  /** Where something that falls from here comes to lie for good: not on what drives away, but beside it. */
  firm(p: Vec3): Vec3 {
    const m = this.under(p, 1.2) ?? this.movers.find((m) => m.on && p.x > m.lo.x && p.x < m.hi.x && p.z > m.lo.z && p.z < m.hi.z && p.y >= m.lo.y - 0.1 && p.y < m.hi.y);
    // (what lies on the stage goes round with it, see `spin`)
    if (!m || m.steady || this.onStage(p)) return { ...p };
    // off a gondola: before the place it stands at, or comes to next
    for (const [i, d] of this.defs.entries()) if (d.kind === 'platform' && this.of[i]![0] === m) {
      const q = platformAt(d, this.state[i]!, this.clock);
      return { ...d.stops[q.phase === 'hold' ? q.stop : q.next]!.gate };
    }
    // out of the train: on the platform it stands at, or comes to next
    const t = m.far && this.metro();
    if (t) {
      const q = t.def.stops[t.at.phase === 'ride' ? t.at.next : t.at.stop]!.at;
      return { x: q.x + Math.max(-t.def.half + 1, Math.min(t.def.half - 1, p.x - m.at.x)), y: q.y, z: q.z + (p.z >= m.at.z ? 1 : -1) * (t.def.wide + 0.8) };
    }
    return this.world.still(() => {
      for (const side of p.z >= m.at.z ? [1, -1] : [-1, 1]) {
        const z = (side > 0 ? m.hi.z : m.lo.z) + side * 0.5, y = this.world.groundHeight(p.x, z, p.y + 0.3, 6, 0.1);
        if (y !== null && !this.world.overlaps(p.x - 0.2, y + 0.05, z - 0.2, p.x + 0.2, y + 0.9, z + 0.2)) return { x: p.x, y, z };
      }
      return { ...p };
    });
  }

  /**
   * The bridge that is, or was, under a place: its deck and the firm ground at its nearer end; null anywhere else.
   * What lies on it stays there as long as it stands, and nobody finds it in the air afterwards.
   */
  private span(p: Vec3): { i: number; end: Vec3 } | null {
    for (let i = 0; i < this.defs.length; i++) {
      const d = this.defs[i]!;
      if (d.kind !== 'bridge') continue;
      for (const [k, m] of this.of[i]!.entries()) for (const b of m.home) {
        if (b.max.y - b.min.y > 0.5 || b.max.x - b.min.x < 3 || p.x < b.min.x || p.x > b.max.x || p.z < b.min.z || p.z > b.max.z || p.y < b.max.y - 1.5 || p.y > b.max.y + 2.5) continue;
        return { i, end: { x: k ? b.max.x + 1 : b.min.x - 1, y: b.max.y, z: p.z } };
      }
    }
    return null;
  }

  /** Where one finds again what was lost here: at the end of the bridge, on it one could not get at it after its fall. */
  ledge(p: Vec3): Vec3 {
    return this.span(p)?.end ?? this.firm(p);
  }

  /** Whether the bridge something lies on has gone. */
  gone(p: Vec3): boolean {
    const at = this.span(p), d = at && this.defs[at.i]!;
    return !!d && d.kind === 'bridge' && bridgeAt(d, this.state[at.i]!, this.clock).gone >= 0;
  }

  /** The part something lies on or in, or null. */
  under(p: Vec3, drop = 0.3): Mover | null {
    for (const m of this.movers) {
      if (!m.on || p.x < m.lo.x || p.x > m.hi.x || p.z < m.lo.z || p.z > m.hi.z || p.y < m.lo.y || p.y - drop > m.hi.y) continue;
      if (m.boxes.some((b: Box) => p.x > b.min.x && p.x < b.max.x && p.z > b.min.z && p.z < b.max.z && p.y >= b.max.y - 0.05 && p.y - drop <= b.max.y)) return m;
    }
    return null;
  }
}
