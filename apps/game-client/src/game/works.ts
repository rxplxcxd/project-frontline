import { GET, type ControlView } from '../engine/world/controls';
import type { GameEvent, MachineDef, Machines, PlayerState, ShuttleDef, TrainDef, Vec3 } from '@frontline/game-core';
import { audio } from '../audio/audio';
import { REACH, type Grasp, type HandOn, type Place } from '../engine/limbs';
import type { Hud } from '../ui/hud';
import type { MinimapBlip } from '../ui/hud/minimap';
import { ColdWorks } from './coldWorks';
import { Drone } from './drone';
import { HouseWorks } from './houseWorks';
import { nearestOf, RigWorks } from './rigWorks';
import type { Session } from './session';
import { Storm } from './storm';
import { MetroWorks } from './metroWorks';
import { StageWorks } from './stageWorks';
import type { FacadeView } from '../engine/world/facadeView';
import { DesertWorks } from './desertWorks';
import { FacadeWorks } from './facadeWorks';
import { TideWorks } from './tideWorks';

/** Gaps in the rails lie so far apart, and the axles of a wagon so far from its ends and from each other (m). */
const RAIL = 12, BOGIE = 2.3, AXLE = 0.9;
/** A joint is heard from so near (m). */
const NEAR = 42;
/** Strokes of the bell and beeps of the crane (s). */
const STROKE = 0.8, BEEP = 1.15;
/** After so long in the yard the slack runs through the train: from wagon to wagon within `SLACK` (s). */
const JOLTS = [1.5, 13.5], SLACK = 0.26;
const coldKind = (d: MachineDef): boolean => d.kind === 'thermal' || d.kind === 'freeze' || d.kind === 'gate' || d.kind === 'drill';
const FREE: HandOn = { at: null, from: null, k: 1, on: 0 };

/**
 * What drives on a map, as the player meets it: levers and desks and what the hand does there, what is said and
 * drawn on the map, and everything one hears of it. All of it follows from where the parts are and from the clock,
 * so it is the same for everybody and nothing of it goes over the line.
 */
export class Works {
  private train: TrainDef | null = null;
  private ti: number = -1;
  private crane: ShuttleDef | null = null;
  private ci: number = -1;
  private storm: Storm | null = null;
  private rig: RigWorks | null = null;
  private house: HouseWorks | null = null;
  private tide: TideWorks | null = null;
  private cold: ColdWorks | null = null;
  private metro: MetroWorks | null = null;
  private stage: StageWorks | null = null;
  private desert: DesertWorks | null = null;
  private facade: FacadeWorks | null = null;
  private readonly roll = new Drone('loop_roll', 7);
  private readonly motor = new Drone('loop_motor', 9);
  private readonly sing = new Drone('loop_sing', 5);
  private readonly hoist = new Drone('loop_hoist', 6);
  /** Behind which joint each axle was, and which stroke, beep and jolt came last. */
  private readonly axles: number[] = [];
  private stroke = -1;
  private beep = -1;
  private jolt = Infinity;
  private moved = false;
  private told = -1;
  private warned = false;
  private held = false;

  constructor(private readonly s: Session, private readonly m: Machines, private readonly hud: Hud, view: () => FacadeView | null = () => null, private readonly controls: () => ControlView | null = () => null) {
    const c = controls();
    if (c) {
      c.onStop = (at, kind, hard) => audio.play3d(kind === 'desk' ? 'switch' : 'lever', at, { vol: 0.35 + 0.6 * hard, ref: 3, maxDist: 45 });
      c.onClick = (at, kind) => audio.play3d(kind === 'catch' ? 'clack' : 'switch', at, { vol: 0.4, ref: 2, maxDist: 20 });
    }
    m.defs.forEach((d, i) => {
      if (d.kind === 'train') (this.train = d), (this.ti = i);
      else if (d.kind === 'storm') this.storm = new Storm(s, m, hud, d, i);
      else if (d.kind === 'house') this.house = new HouseWorks(s, m, hud);
      else if (d.kind === 'metro') this.metro = new MetroWorks(s, m, hud);
      else if (d.kind === 'stage') this.stage = new StageWorks(s, m, hud);
      else if (d.kind === 'jet') this.desert = new DesertWorks(s, m, hud);
      else if (d.kind === 'front' || d.kind === 'platform') return;
      else if (d.kind === 'gust') this.facade = new FacadeWorks(s, m, hud, view);
      else if (d.kind === 'tide') this.tide = new TideWorks(m, hud, d);
      else if (coldKind(d)) this.cold ??= new ColdWorks(s, m, hud);
      else if (d.kind !== 'shuttle') {
        // (a house has slot machines, which are no work for a rig)
        if (!m.defs.some((q) => q.kind === 'house')) this.rig ??= new RigWorks(s, m, hud);
      }
      else if (d.what === 'crane') (this.crane = d), (this.ci = i);
    });
    if (this.train || this.crane || this.tide) audio.needWorks();
  }

  // ---------------------------------------------------------------- what is said
  event(ev: GameEvent): void {
    this.facade?.heard(ev);
    if (ev.t !== 'machine') return;
    const i = this.m.defs.findIndex((d) => d.id === ev.id), d = this.m.defs[i];
    if (!d) return;
    const who = this.s.players.get(ev.by), at = nearestOf(d.controls, who?.move.pos);
    if (d.kind === 'storm') return ev.by ? this.storm?.used(at, ev.by === this.s.localId) : undefined;
    if (d.kind === 'tide') return ev.by ? this.tide?.used(at, ev.to) : undefined;
    if (d.kind === 'metro') return ev.by ? this.metro?.used(at, ev.by === this.s.localId, ev.to) : undefined;
    if (d.kind === 'stage') return ev.by ? this.stage?.used(at) : undefined;
    if (d.kind === 'jet') return ev.by ? this.desert?.used(at, ev.by === this.s.localId) : undefined;
    if (d.kind === 'platform') return ev.by ? this.facade?.used(i, at, ev.by === this.s.localId) : undefined;
    if (coldKind(d)) return ev.by ? this.cold?.used(i, ev.to, at, ev.by === this.s.localId) : undefined;
    if (this.house && d.kind !== 'shuttle') return ev.by ? this.house.used(i, at, ev.by === this.s.localId) : undefined;
    if (d.kind !== 'train' && d.kind !== 'shuttle') return ev.by ? this.rig?.used(i, at, ev.by === this.s.localId) : undefined;
    // what goes to and fro by itself is no news
    if (d.kind === 'shuttle' && !ev.by) return;
    // (what moves is heard where it stops: `onStop`)
    if (at && !d.controls.some((c) => c.as)) audio.play3d(d.kind === 'train' ? 'lever' : 'switch', at, { vol: 0.8, ref: 3, maxDist: 45 });
    if (ev.by !== this.s.localId) return;
    if (d.kind === 'train' && ev.to < 0) this.hud.callout('Train on its way', `In ${d.call} seconds on the ${d.tracks[this.m.state[i]!.b]!.name}`);
    else if (d.kind === 'train') this.hud.callout('Points set', `The next train takes the ${d.tracks[ev.to]!.name}`);
    else this.hud.callout(`${d.name} under way`, d.stops[ev.to]!.name);
  }
  // ---------------------------------------------------------------- what a hand can do
  context(me: PlayerState): { label: string; text: string; icon: string; act: boolean; input: 'take' | null; held: boolean } | null {
    const at = this.m.near(me);
    if (!at) return null;
    const d = this.m.defs[at.i]!, s = this.m.state[at.i]!, free = this.m.free(at.i, at.c), icon = d.kind === 'shuttle' && d.what === 'crane' ? 'c-crane' : 'c-lever';
    if (d.kind !== 'train' && d.kind !== 'shuttle' && d.kind !== 'storm') {
      const o = coldKind(d) ? this.cold!.offer(at.i, at.c, free) : d.kind === 'tide' ? this.tide!.offer(free, at.c) : d.kind === 'metro' ? this.metro!.offer(free, at.c) : d.kind === 'stage' ? this.stage!.offer(free) : d.kind === 'jet' ? this.desert!.offer(free) : d.kind === 'platform' ? this.facade!.offer(at.i, at.c, free) : this.house ? this.house.offer(at.i, free) : this.rig!.offer(at.i, free);
      return { ...o, icon, act: free, input: free ? 'take' : null, held: free };
    }
    if (d.kind === 'train' && at.c === 1) {
      return free ? { label: 'Signal', text: `Hold to call the next train: ${d.tracks[s.b]!.name}, in ${d.call} seconds`, icon, act: true, input: 'take', held: true }
        : { label: '', text: this.m.called(at.i) || this.m.coming(at.i) ? 'A train is on its way' : 'The line is not clear yet', icon, act: false, input: null, held: false };
    }
    if (!free) return { label: '', text: d.kind === 'train' ? 'The points are locked: a train is coming' : d.kind === 'storm' ? 'The pumps are running' : `${d.name} is moving`, icon, act: false, input: null, held: false };
    if (d.kind === 'storm') return { label: 'Pumps', text: this.storm!.offer, icon, act: true, input: 'take', held: true };
    const n = (s.b + 1) % (d.kind === 'train' ? d.tracks.length : d.stops.length);
    return d.kind === 'train' ? { label: 'Points', text: `Hold to send the next train over the ${d.tracks[n]!.name}`, icon, act: true, input: 'take', held: true }
      : { label: d.name, text: d.what === 'crane' ? `Hold to set the container down in the ${d.stops[n]!.name}` : `Hold to move the ${d.name.toLowerCase()}: ${d.stops[n]!.name}`, icon, act: true, input: 'take', held: true };
  }

  /** The bar while the hand is on it. */
  get work(): { icon: string; text: string; k: number; left: number } | null {
    const w = this.m.doing(this.s.localId, this.s.time);
    if (!w) return (this.held = false), null;
    const d = this.m.defs[w.i]!, train = d.kind === 'train';
    if (!this.held) audio.play2d('clack', 0.4);
    this.held = true;
    return { icon: d.kind === 'shuttle' ? 'c-crane' : 'c-lever', text: train ? (w.c === 1 ? 'Pulling the signal' : 'Setting the points') : d.kind === 'storm' ? 'Starting the pumps' : d.kind === 'shuttle' ? d.what === 'crane' ? 'Starting the crane' : `Moving the ${d.name.toLowerCase()}` : coldKind(d) ? this.cold!.doing(w.i) : d.kind === 'tide' ? this.tide!.doing(w.c) : d.kind === 'metro' ? this.metro!.doing(w.c) : d.kind === 'stage' ? this.stage!.doing : d.kind === 'jet' ? this.desert!.doing : d.kind === 'platform' ? this.facade!.doing : this.house ? this.house.doing(w.i) : this.rig!.doing(w.i), k: w.k, left: (1 - w.k) * d.controls[w.c]!.secs };
  }

  /** What this player has a hand on, and since how long (s). */
  at(id: string, now: number): { i: number; c: number; t: number } | null {
    const w = this.m.doing(id, now);
    return w && { i: w.i, c: w.c, t: w.k * this.m.secs(w.i, w.c) };
  }
  private hand: { i: number; c: number; t: number } | null = null;
  private bend = 0;
  /** By how much the head goes forward to a control that is pulled. */
  lean(me: PlayerState, eye: Vec3, pitch: number, dt: number): { x: number; z: number } | null {
    const w = me.alive ? this.at(this.s.localId, this.s.time) : null, h = w ?? this.hand, q = h && this.controls()?.lean(h.i, h.c, eye, pitch), to = w && q ? q.far : 0;
    this.bend += (to - this.bend) * (1 - Math.exp(-dt * 9));
    return q && this.bend > 1e-3 ? { x: q.x * this.bend, z: q.z * this.bend } : null;
  }

  private on = 0;
  private place: Place | null = null;
  /** The left hand on the lever, the right one keeps the weapon. */
  grasp(me: PlayerState, eye: Vec3, dt: number): Grasp | null {
    const now = me.alive ? this.at(this.s.localId, this.s.time) : null, view = this.controls();
    if (now && view?.has(now.i, now.c)) this.hand = now;
    if (this.hand && view) {
      this.on = Math.min(1, Math.max(0, this.on + (now ? dt / GET : -dt / 0.26)));
      view.hold(this.hand.i, this.hand.c, this.on > 0.35);
      if (this.on > 0) return view.hands(this.hand.i, this.hand.c, this.hand.t, this.on);
      this.hand = null;
      return null;
    }
    const w = me.alive ? this.m.doing(this.s.localId, this.s.time) : null, at = w ? this.m.hold(w.i, w.c) : null;
    if (at) {
      const dx = at.x - eye.x, dz = at.z - eye.z, far = Math.hypot(dx, dz) || 1, dy = at.y - eye.y, all = Math.hypot(far, dy), k = Math.min(1, (REACH - 0.06) / all);
      this.place = { p: { x: eye.x + dx * k, y: eye.y + dy * k, z: eye.z + dz * k }, up: { x: 0, y: 1, z: 0 }, to: { x: dx / far, y: 0, z: dz / far }, as: 'rung' };
    }
    this.on = Math.min(1, Math.max(0, this.on + (w ? dt / 0.22 : -dt / 0.18)));
    if (!this.on || !this.place) return null;
    const k = this.on * this.on * (3 - 2 * this.on);
    return { R: FREE, L: { at: this.place, from: null, k: 1, on: k }, hang: 0, lower: k };
  }

  // ---------------------------------------------------------------- where it is
  blips(): MinimapBlip[] {
    const out: MinimapBlip[] = this.house?.blips() ?? this.stage?.blips() ?? [], hi = this.house ? this.m.defs.findIndex((d) => d.kind === 'house') : -1;
    for (const v of this.m.movers) {
      if (v.id.startsWith('stage') || !v.shown || this.m.of[hi]?.includes(v)) continue;
      const w = v.hi.x - v.lo.x, d = v.hi.z - v.lo.z;
      out.push({ x: v.show.x + (v.lo.x + v.hi.x) / 2 - v.at.x, z: v.show.z + (v.lo.z + v.hi.z) / 2 - v.at.z, kind: 'block', w, d, color: v.steady || this.m.of[this.ti]?.includes(v) ? '#a3aab0' : '#c98a3c' });
    }
    return out;
  }

  update(dt: number, me: PlayerState | null, ear: Vec3): void {
    if (this.train) this.trainOn(this.train, dt, me, ear);
    if (this.crane) this.craneOn(this.crane, dt);
    this.storm?.update(dt, me, ear);
    this.rig?.update(dt, me);
    this.house?.update(dt, me, ear);
    this.tide?.update(me);
    this.cold?.update(dt, me, ear);
    this.metro?.update(dt, me, ear);
    this.stage?.update(dt, me, ear);
    this.desert?.update(dt, me, ear);
    this.facade?.update(dt, me, ear);
  }

  private trainOn(d: TrainDef, dt: number, me: PlayerState | null, ear: Vec3): void {
    const cars = this.m.of[this.ti]!, now = this.s.time, c = this.m.coming(this.ti), seen = cars.filter((v) => v.shown);
    // the bell and the signals tell of it, then the rail begins to sing
    if (c && c.left > 0) {
      const n = Math.ceil(c.left / STROKE), post = d.controls[0]?.at;
      if (n !== this.stroke && post) audio.play3d('bell', { x: post.x, y: post.y + 3.2, z: post.z + 3 }, { vol: 0.8, ref: 9, maxDist: 160, weight: 2 });
      this.stroke = n;
      if (Math.round(now + c.left) !== this.told) {
        this.told = Math.round(now + c.left);
        this.hud.callout('Train coming', d.tracks[c.track]!.name, 'var(--h-warn)');
      }
    }
    const tr = d.tracks[c?.track ?? 0]!, along: Vec3 = { x: Math.max(-d.yard, Math.min(d.yard, ear.x)), y: tr.y + 0.2, z: tr.z };
    this.sing.set(c && c.left > 0 ? 0.5 * (1 - c.left / d.warn) ** 1.5 : 0, along, dt);
    // somebody on that track is told so, once for each train
    if (me?.alive && c && c.left < 5 && this.m.danger(me.move.pos, 4)) {
      if (!this.warned) this.hud.callout('Get off the track', '', 'var(--h-enemy)');
      this.warned = true;
    } else if (!c) this.warned = false;
    if (!seen.length) {
      this.roll.stop(1);
      this.motor.stop(1);
      this.axles.length = 0;
      return;
    }
    const first = cars[0]!;
    this.motor.set(first.shown ? 0.85 : 0, { x: first.show.x, y: first.show.y + 2, z: first.show.z }, dt);
    // the wheels nearest to the ear
    let near: Vec3 | null = null, far = Infinity;
    for (const v of seen) {
      const x = Math.max(v.show.x - 6, Math.min(v.show.x + 6, ear.x)), dist = Math.hypot(x - ear.x, v.show.z - ear.z);
      if (dist < far) (far = dist), (near = { x, y: v.show.y + 0.5, z: v.show.z });
    }
    this.roll.set(0.9, near, dt);
    // every axle over every gap in the rail
    cars.forEach((v, i) => {
      const half = d.cars[i]!.len / 2 - BOGIE;
      [half + AXLE, half - AXLE, -half + AXLE, -half - AXLE].forEach((o, k) => {
        const x = v.show.x + o, n = Math.floor(x / RAIL), key = i * 4 + k, was = this.axles[key];
        this.axles[key] = n;
        if (!v.shown || was === undefined || Math.abs(n - was) !== 1) return;
        const at = { x: Math.max(n, was) * RAIL, y: v.show.y + 0.2, z: v.show.z };
        if (Math.hypot(at.x - ear.x, at.z - ear.z) < NEAR) audio.play3d('joint', at, { vol: i ? 0.55 : 0.75, ref: 4, maxDist: NEAR + 10, rate: i ? 1 : 0.86 });
      });
    });
    // the slack runs through it
    if (c && c.left < 0) {
      for (const t of JOLTS)
        for (let i = 1; i < cars.length; i++) {
          const when = t + i * SLACK;
          if (this.jolt < when && -c.left >= when && cars[i]!.shown) audio.play3d('couple', { x: (cars[i]!.show.x + cars[i - 1]!.show.x) / 2, y: cars[i]!.show.y + 1, z: cars[i]!.show.z }, { vol: 0.75 - i * 0.05, ref: 8, maxDist: 120 });
        }
      this.jolt = -c.left;
    } else this.jolt = c ? 0 : Infinity;
  }

  private craneOn(d: ShuttleDef, dt: number): void {
    const s = this.m.state[this.ci]!, v = this.m.of[this.ci]![0]!, going = s.a !== s.b && s.h < 0, top: Vec3 = { x: v.show.x, y: (d.ropes?.top ?? v.show.y) + 0.5, z: v.show.z };
    if (going !== this.moved) {
      const at = going ? top : { x: v.show.x, y: v.show.y + 0.3, z: v.show.z };
      if (this.s.time > 1) audio.play3d(going ? 'start' : s.h < 0 ? 'down' : 'switch', at, { vol: 0.9, ref: 7, maxDist: 110 });
      this.moved = going;
    }
    this.hoist.set(going ? 0.7 : 0, top, dt);
    const n = going ? Math.floor((this.s.time - s.t) / BEEP) : -1;
    if (going && n !== this.beep) audio.play3d('warn', top, { vol: 0.5, ref: 7, maxDist: 90 });
    this.beep = n;
  }

  /** How hard a wave has hold of oneself: 0 to 1. */
  get grip(): number {
    return this.storm?.grip ?? 0;
  }

  dispose(): void {
    this.storm?.dispose();
    this.rig?.dispose();
    this.house?.dispose();
    this.cold?.dispose();
    this.metro?.dispose();
    this.stage?.dispose();
    this.desert?.dispose();
    this.facade?.dispose();
    for (const x of [this.roll, this.motor, this.sing, this.hoist]) x.stop(0.2);
  }
}
