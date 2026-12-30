/**
 * What hands move in a map: levers, handles, buttons (documentation/LIVING_WORLDS_AUDIT.md, A1 and A2). The rules say who has a hand on what
 * and since when, and what state the machine is in; from that follows where the thing stands and where on it the hands are. The hands take their
 * places from the thing itself, so they are on it at every moment, whoever they belong to.
 */
import type { AbstractMesh, InstancedMesh, TransformNode } from '../babylon';
import type { ControlDef, ControlKind, Machines, MapDef, Vec3 } from '@frontline/game-core';
import { SHOULDERS, type Grasp, type HandOn, type Place } from '../limbs';
import type { BuildPart } from './movers';

const smooth = (k: number): number => (k <= 0 ? 0 : k >= 1 ? 1 : k * k * (3 - 2 * k));
/** From where to where a time lies between two others. */
const span = (t: number, a: number, b: number): number => Math.min(1, Math.max(0, (t - a) / (b - a)));

/** So long a hand takes to get to a control (s), and one of them from one part of it to the next. */
export const GET = 0.32;
const NEXT = 0.26;

/** The lever of a frame: how it leans at rest and thrown (rad), where on it the two hands are (m from where it turns), and how long the catch takes (s). */
const LEVER = { rest: 0.06, thrown: 0.48, hands: [0.888, 0.782] as const, catch: 0.12, lock: 0.09, at: 0.835 };
/** The handle of a desk: up and down (rad), how long its arm is (m); the button over it: how far from where the handle turns, up and out, how deep it goes (m). */
const DESK = { up: -0.42, down: 0.42, arm: 0.2, high: 0.23, out: 0.069, deep: 0.011, press: 0.16 };

/** A hand wheel: how far from its middle the hands are (m), how far one stroke turns it (rad), how much of a stroke is the pull, how long a stroke takes about (s). */
const WHEEL = { r: 0.188, turn: 1.7, from: 0.72, pull: 0.62, secs: 0.8 };
/** The arm of a knife switch: how far it leans out when it is open (rad), where the hand is on it (m). */
const KNIFE = { open: 0.95, at: 0.325 };
/** Buttons that are held in: how far the face stands out of the lid, and how deep it goes (m). */
const KNOBS = { push: { out: 0.036, deep: 0.014 }, pair: { out: 0.022, deep: 0.006 } } as const;
/** What each kind is made of: what moves, and what stands by it. */
const PARTS: Record<ControlKind, [string, string | null]> = {
  lever: ['frame_lever', 'lever_catch'], desk: ['crane_lever', 'crane_start'], wheel: ['hand_wheel', null], knife: ['knife_arm', 'knife_plate'], push: ['push_knob', 'push_box'], pair: ['pair_knob', 'pair_box'],
};

const HOLDS = { case: 'desk_case', mast: 'push_mast', post: 'push_mast', stem: 'wheel_stem' } as const;

/** How far a lever is on its way: heavy till it moves, then its own weight helps, at the end it is held against. */
export const pulled = (k: number): number => {
  const s = smooth(k);
  return s * (0.62 * k + 0.38 * s) ** 0.55;
};

/** Where a lever stands after so many seconds with hands on it, of `secs` it takes: 0 still where it was, 1 on the other side. */
export const leverAt = (t: number, secs: number): number => pulled(span(t, GET + LEVER.catch, secs - LEVER.lock));
/** The same of a desk's handle, and of its button. */
export const handleAt = (t: number, secs: number): number => smooth(span(t, GET + DESK.press + NEXT, secs - 0.12));
export const buttonAt = (t: number): number => smooth(span(t, GET, GET + 0.07)) * (1 - smooth(span(t, GET + 0.1, GET + DESK.press + 0.02)));

/** Hand over hand: how many strokes, which one it is, how far the wheel has come in it and how far the hands are on their way back (0..1). */
export const strokeAt = (t: number, secs: number): { of: number; n: number; k: number; back: number } => {
  const all = Math.max(0.3, secs - GET), of = Math.max(1, Math.round(all / WHEEL.secs)), x = Math.min(of - 1e-6, Math.max(0, ((t - GET) / all) * of)), n = Math.floor(x), f = x - n;
  return { of, n, k: smooth(span(f, 0, WHEEL.pull)), back: n === of - 1 ? 0 : smooth(span(f, WHEEL.pull, 1)) };
};
/** A switch is stiff in its jaws, comes free, and is hard to push in again. */
export const knifeAt = (t: number, secs: number): number => {
  const k = span(t, GET + 0.08, secs - 0.05);
  return smooth(smooth(k)) * 0.6 + smooth(k) * 0.4;
};
/** Held in from the first touch to the end. */
export const heldAt = (t: number, secs: number): number => smooth(span(t, GET, GET + 0.09)) * (1 - smooth(span(t, secs - 0.05, secs + 0.03)));

interface Control {
  i: number;
  c: number;
  d: ControlDef;
  /** Where it turns, which way one looks at it, and what lies to the right of whoever does. */
  pivot: Vec3;
  look: Vec3;
  side: Vec3;
  arm: TransformNode;
  /** The catch of a lever, the button of a desk. */
  extra: TransformNode | null;
  /** What holds it. */
  on: TransformNode | null;
  meshes: AbstractMesh[];
  /** 0..1 of its way, and how fast it falls back. */
  v: number;
  fall: number;
  /** What it was off by when somebody took hold of it: gone before it moves. */
  off: number;
  by: string;
  t: number;
  /** Thrown, and nobody has said so yet: it stays so long (s). */
  wait: number;
}

/** An arm that is not quite straight gets so far, and nobody bends further than that (m). */
const ARM = 0.64, BEND = 0.36;

const FREE: HandOn = { at: null, from: null, k: 1, on: 0 };

export class ControlView {
  readonly casters: AbstractMesh[] = [];
  private readonly list: Control[] = [];
  /** It has come to the end of its way: `hard` 0..1. */
  onStop: (at: Vec3, kind: ControlKind, hard: number) => void = () => {};
  /** A button goes in, a catch comes free. */
  onClick: (at: Vec3, kind: 'button' | 'catch' | 'wheel') => void = () => {};

  constructor(map: MapDef, build: BuildPart, root: TransformNode) {
    (map.machines ?? []).forEach((d, i) => d.controls.forEach((q, c) => {
      if (!q.as || q.yaw === undefined) return;
      const look = { x: Math.sin(q.yaw), y: 0, z: Math.cos(q.yaw) }, side = { x: look.z, y: 0, z: -look.x }, lever = q.as === 'lever', desk = q.as === 'desk';
      const [up, out] = lever ? [-Math.cos(LEVER.rest) * LEVER.at, -Math.sin(LEVER.rest) * LEVER.at] : desk ? [Math.sin(DESK.up) * DESK.arm, -Math.cos(DESK.up) * DESK.arm] : [0, 0];
      const pivot = { x: q.at.x - look.x * out, y: q.at.y + up, z: q.at.z - look.z * out };
      const meshes: AbstractMesh[] = [];
      const node = (prop: string): TransformNode => {
        const p = build({ boxes: [], props: [{ type: prop, pos: { x: 0, y: 0, z: 0 }, rotY: 0, scale: 1 }] } as never, `ctl_${d.id}${c}_${prop}`);
        p.node.parent = root;
        p.node.position.set(pivot.x, pivot.y, pivot.z);
        p.node.rotation.y = q.yaw! - Math.PI;
        // (meshes of their own, no instances: only so can one of them be drawn among the hands that hold it)
        for (const i of p.casters as InstancedMesh[]) {
          const m = i.sourceMesh.clone(i.name, p.node, true);
          m.position.setAll(0);
          m.rotationQuaternion = null;
          m.rotation.setAll(0);
          m.scaling.setAll(1);
          m.receiveShadows = true;
          m.isPickable = false;
          m.setEnabled(true);
          i.dispose();
          this.casters.push(m);
          meshes.push(m);
        }
        return p.node;
      };
      const [moves, stands] = PARTS[q.as], arm = node(lever && c === 1 ? 'frame_lever_red' : moves), extra = stands ? node(stands) : null, on = q.on ? node(HOLDS[q.on]) : null;
      if (q.on === 'post') {
        // (down to the floor: two lengths of it, one on the other)
        const foot = node(HOLDS.post);
        foot.parent = on;
        foot.position.y = -0.42;
      }
      if (lever && extra) {
        extra.parent = arm;
        // (on the far side, where the fingers close over it)
        extra.position.set(0, 0.7, -0.03);
        extra.rotation.y = Math.PI;
      }
      this.list.push({ i, c, d: q, pivot, look, side, arm, extra, on, meshes, v: 0, fall: 0, off: 0, by: '', t: 0, wait: 0 });
    }));
    for (const q of this.list) this.pose(q);
  }

  /** The state its machine is in puts it on one side or the other. */
  private rest(m: Machines, q: Control): number {
    const d = m.defs[q.i]!;
    if (q.d.as === 'wheel') return 0;
    // (the switch of a generator is closed while there is power)
    if (d.kind === 'power') return 1 - m.state[q.i]!.a;
    if (d.kind !== 'train') return 0;
    return q.c === 1 ? +m.called(q.i) : m.state[q.i]!.b;
  }

  update(dt: number, m: Machines, now: number): void {
    this.last = m;
    for (const q of this.list) {
      if (q.d.aboard) this.follow(q, m.hold(q.i, q.c));
      if (q.d.as === 'wheel' || q.d.as === 'push' || q.d.as === 'pair') {
        this.turned(q, dt, m.at(q.i, q.c, now), m.secs(q.i, q.c));
        continue;
      }
      const w = m.at(q.i, q.c, now), rest = this.rest(m, q), secs = m.secs(q.i, q.c), was = q.v, lever = q.d.as === 'lever';
      if (w) {
        const k = lever ? leverAt(w.t, secs) : q.d.as === 'knife' ? knifeAt(w.t, secs) : handleAt(w.t, secs), to = rest + (1 - 2 * rest) * k;
        if (q.by !== w.id || w.t < q.t) (q.off = q.v - to), (q.by = w.id), (q.fall = 0), (q.t = 0);
        const click = lever ? GET + LEVER.catch * 0.6 : GET + 0.07;
        if (q.t < click && w.t >= click) this.onClick(q.d.at, q.d.as === 'desk' ? 'button' : 'catch');
        q.t = w.t;
        q.off *= Math.exp(-dt * 14);
        q.v = Math.min(1, Math.max(0, to + q.off));
        q.wait = k > 0.97 ? 0.5 : 0;
      } else {
        q.by = '';
        q.t = Math.max(0, q.t - dt * 4);
        const there = rest === Math.round(q.v) && Math.abs(q.v - rest) < 0.03;
        // (over a line the news that it has worked comes later than the hand lets go)
        if (!there && q.wait > 0 && q.d.as !== 'desk') q.wait -= dt;
        else {
          // it falls back by its own weight, or a spring brings it: no jerk at the start, and it stops dead
          const a = lever ? 11 : q.d.as === 'knife' ? 7 : 16, e = Math.exp(-dt * a), x = q.v - rest, y = q.fall + a * x;
          q.v = rest + (x + y * dt) * e;
          q.fall = (q.fall - a * y * dt) * e;
        }
      }
      if (Math.abs(q.v - was) > 1e-6 || q.by || q.t > 0) this.pose(q);
      // at the end of its way
      const end = q.v > 0.985 && was <= 0.985 ? 1 : q.v < 0.015 && was >= 0.015 ? 1 : 0;
      if (end) this.onStop(q.d.at, q.d.as!, Math.min(1, Math.abs(q.v - was) / Math.max(1e-3, dt) / 1.2 + 0.35));
    }
  }

  /** A platform takes its buttons with it. */
  private follow(q: Control, at: Vec3): void {
    if (Math.abs(at.x - q.pivot.x) + Math.abs(at.y - q.pivot.y) + Math.abs(at.z - q.pivot.z) < 1e-5) return;
    q.pivot = { ...at };
    q.arm.position.set(at.x, at.y, at.z);
    q.extra?.position.set(at.x, at.y, at.z);
    q.on?.position.set(at.x, at.y, at.z);
    this.pose(q);
  }

  /** What has no two sides: a wheel stays where one lets go of it, a button comes out again. */
  private turned(q: Control, dt: number, w: { id: string; t: number } | null, secs: number): void {
    const was = q.v, wheel = q.d.as === 'wheel';
    if (w) {
      if (q.by !== w.id || w.t < q.t) (q.by = w.id), (q.off = wheel ? q.v : 0), (q.t = 0);
      if (wheel) {
        const s = strokeAt(w.t, secs), before = strokeAt(q.t, secs);
        q.v = q.off + (s.n + s.k) * WHEEL.turn;
        if (w.t > GET && (q.t <= GET || s.n !== before.n)) this.onClick(q.pivot, 'wheel');
      } else {
        q.v = heldAt(w.t, secs);
        if (q.t < GET + 0.06 && w.t >= GET + 0.06) this.onClick(q.pivot, 'button');
      }
      q.t = w.t;
    } else {
      q.by = '';
      q.t = 0;
      if (!wheel) q.v = Math.max(0, q.v - dt * 14);
    }
    if (q.v !== was) this.pose(q);
  }

  private angle(q: Control, v = q.v): number {
    if (q.d.as === 'knife') return KNIFE.open * (1 - v);
    return q.d.as === 'lever' ? LEVER.rest + (LEVER.thrown - LEVER.rest) * v : DESK.up + (DESK.down - DESK.up) * v;
  }

  private pose(q: Control): void {
    if (q.d.as === 'wheel') {
      // (clockwise for whoever stands before it)
      q.arm.rotation.z = q.v % (Math.PI * 2);
      return;
    }
    if (q.d.as === 'push' || q.d.as === 'pair') {
      const deep = KNOBS[q.d.as].deep * q.v;
      q.arm.position.set(q.pivot.x + q.look.x * deep, q.pivot.y, q.pivot.z + q.look.z * deep);
      return;
    }
    q.arm.rotation.x = this.angle(q);
    if (q.d.as === 'knife' || !q.extra) return;
    if (q.d.as === 'lever') {
      // the catch is squeezed to the handle while the lever is on its way
      const k = q.by ? smooth(span(q.t, GET * 0.8, GET + LEVER.catch)) * (1 - smooth(span(q.t, q.d.secs - LEVER.lock, q.d.secs))) : smooth(span(q.t, 0, 0.5)) * 0.6;
      q.extra.rotation.x = -0.1 * k;
    } else {
      const deep = DESK.out - DESK.deep * (q.by ? buttonAt(q.t) : 0);
      q.extra.position.set(q.pivot.x - q.look.x * deep, q.pivot.y + DESK.high, q.pivot.z - q.look.z * deep);
    }
  }

  /** A place on it: `far` from where it turns, `along` it runs what the fist goes round. */
  private bar(q: Control, far: number, right: boolean): Place {
    const a = this.angle(q), s = Math.sin(a), c = Math.cos(a), { look: f, side: r, pivot: o } = q;
    if (q.d.as === 'lever' || q.d.as === 'knife') {
      // along the lever; thumbs up
      const w = right ? 1 : -1;
      return { p: { x: o.x - f.x * s * far, y: o.y + c * far, z: o.z - f.z * s * far }, up: { x: r.x * w, y: 0, z: r.z * w }, to: { x: f.x * c, y: s, z: f.z * c }, as: 'rung' };
    }
    // the bar across a handle: over it, the palm forward
    return { p: { x: o.x - f.x * c * far, y: o.y - s * far, z: o.z - f.z * c * far }, up: { x: -f.x * s, y: c, z: -f.z * s }, to: { x: f.x * c, y: s, z: f.z * c }, as: 'rung' };
  }

  /** A place on the rim, so far round from the top (rad): the back of the hand outward. */
  private rim(q: Control, round: number): Place {
    const s = Math.sin(round), c = Math.cos(round), { side: r, pivot: o } = q, out = { x: r.x * s, y: c, z: r.z * s };
    return { p: { x: o.x + out.x * WHEEL.r, y: o.y + out.y * WHEEL.r, z: o.z + out.z * WHEEL.r }, up: out, to: q.look, as: 'rung' };
  }
  /** The face of a button. */
  private face(q: Control): Place {
    const o = q.d.as === 'push' || q.d.as === 'pair' ? KNOBS[q.d.as].out - KNOBS[q.d.as].deep * q.v : 0;
    return { p: { x: q.pivot.x - q.look.x * o, y: q.pivot.y, z: q.pivot.z - q.look.z * o }, up: { x: 0, y: 1, z: 0 }, to: q.look, as: 'press' };
  }
  /** All places hands can be on it. */
  private places(q: Control): Place[] {
    if (q.d.as === 'wheel') return [this.rim(q, Math.PI / 2), this.rim(q, -Math.PI / 2)];
    if (q.d.as === 'push' || q.d.as === 'pair') return [this.face(q)];
    return (q.d.as === 'lever' ? LEVER.hands : [q.d.as === 'knife' ? KNIFE.at : DESK.arm]).map((at) => this.bar(q, at, true));
  }

  private held: Control | null = null;
  /** The one the player's own hands are on is drawn with them: fingers behind it are behind it. */
  hold(i: number, c: number, on: boolean): void {
    const q = on ? (this.list.find((x) => x.i === i && x.c === c) ?? null) : null;
    if (q === this.held) return;
    for (const m of this.held?.meshes ?? []) m.renderingGroupId = 0;
    for (const m of q?.meshes ?? []) m.renderingGroupId = 1;
    this.held = q;
  }

  private takes(i: number, c: number): number {
    return this.last?.secs(i, c) ?? 2;
  }
  private last: Machines | null = null;

  /** Is this control one that moves? */
  has(i: number, c: number): boolean {
    return this.list.some((q) => q.i === i && q.c === c);
  }

  /** So far one bends forward, from `eye` and the way it looks at the control, for the hands to get there (m). */
  lean(i: number, c: number, eye: Vec3, pitch: number): { x: number; z: number; far: number } | null {
    const q = this.list.find((x) => x.i === i && x.c === c);
    if (!q) return null;
    // (the shoulders go with the head: whoever looks down has them further back)
    const s = Math.sin(pitch), k = Math.cos(pitch), { y, z } = SHOULDERS.L, up = y * k - z * s, out = z * k + y * s;
    let far = 0;
    for (const { p } of this.places(q)) {
      const high = p.y - (eye.y + up), ahead = (p.x - eye.x) * q.look.x + (p.z - eye.z) * q.look.z - out;
      far = Math.max(far, ahead - Math.sqrt(Math.max(0.04, ARM * ARM - high * high - SHOULDERS.L.x ** 2)));
    }
    return { x: q.look.x, z: q.look.z, far: Math.min(q.d.as === 'desk' ? BEND / 4 : BEND, far) };
  }

  /** Both hands of whoever is at this control for `t` seconds; `on`: how far they have come from the weapon (0..1). */
  hands(i: number, c: number, t: number, on: number, secs = this.takes(i, c)): Grasp | null {
    const q = this.list.find((x) => x.i === i && x.c === c);
    if (!q) return null;
    if (q.d.as === 'lever') {
      return { L: { at: this.bar(q, LEVER.hands[0], false), from: null, k: 1, on }, R: { at: this.bar(q, LEVER.hands[1], true), from: null, k: 1, on }, hang: on, lower: 0 };
    }
    if (q.d.as === 'wheel') {
      const s = strokeAt(t, secs), a = WHEEL.from + WHEEL.turn * s.k, at = (round: number): HandOn => (s.back > 0 ? { at: this.rim(q, round + WHEEL.from), from: this.rim(q, round + a), k: s.back, on } : { at: this.rim(q, round + a), from: null, k: 1, on });
      return { R: at(0), L: at(Math.PI), hang: on, lower: 0 };
    }
    if (q.d.as === 'knife') return { R: FREE, L: { at: this.bar(q, KNIFE.at, false), from: null, k: 1, on }, hang: 0, lower: on };
    if (q.d.as === 'push' || q.d.as === 'pair' || !q.extra) return { R: FREE, L: { at: this.face(q), from: null, k: 1, on }, hang: 0, lower: on };
    const button: Place = { p: { x: q.extra.position.x - q.look.x * 0.017, y: q.extra.position.y, z: q.extra.position.z - q.look.z * 0.017 }, up: { x: 0, y: 1, z: 0 }, to: q.look, as: 'press' };
    const k = span(t, GET + DESK.press, GET + DESK.press + NEXT);
    return { R: FREE, L: k > 0 ? { at: this.bar(q, DESK.arm, false), from: button, k, on } : { at: button, from: null, k: 1, on }, hang: 0, lower: on };
  }

  /** Where the middle of what one holds is, for tests and pictures. */
  gripAt(i: number, c: number): Vec3 | null {
    const q = this.list.find((x) => x.i === i && x.c === c);
    if (!q) return null;
    return q.d.as === 'lever' ? this.bar(q, LEVER.at, true).p : q.d.as === 'wheel' ? q.pivot : this.places(q)[0]!.p;
  }
}
