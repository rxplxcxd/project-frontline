/**
 * Things of one piece: furniture, crates, barrels, vehicles. They are thrown, knocked over and
 * dropped, come apart into their own boards and sheets, or burn out.
 *
 * Like the walls the picture follows the state of the simulation; events only say how it got
 * there. A piece in motion is a copy of its own, a resting one is drawn with its neighbours.
 */
import { poseBounds, type Aabb, type BreakCause, type BreakEvent, type Destruction, type MaterialId, type Pose, type Refine, type Thing } from '@frontline/game-core';
import { Quaternion, TransformNode, Vector3, type Color4, type InstancedMesh, type Mesh } from '../babylon';
import type { PieceCopy, PieceSurface } from '../libraryRenderer';
import { carryLight, worldLight } from '../world/worldLight';
import type { Fires } from './fires';
import { reach } from './fly';
import type { BreakFx, Hit } from './fx';
import { SHATTER } from './looks';
import { Char } from './char';
import { breakModel, Parts, type Broken } from './parts';
import { Shape } from './shape';
import type { ViewParts } from './view';

interface Surfaces {
  key: string;
  list: PieceSurface[];
  lo?: ArrayLike<number>;
  hi?: ArrayLike<number>;
}

/** How one kind of piece is drawn. */
interface Body {
  /** Width, height and depth in metres; metres per unit of the model. */
  size: [number, number, number];
  scale: number;
  /** Out of the picture. */
  hide(): void;
  /** At rest: in a pose, or as built. */
  rest(p: Pose | null, burnt: boolean): void;
  /** Taken out of the picture and handed over as a node of its own (origin: its foot). Null: it cannot be seen anyway. */
  lift(): TransformNode | null;
  /** The resting picture is there, the node may go. */
  ready(): boolean;
  drop(): void;
  /** Which model it is, in which detail; null: not in the picture. */
  key(): string | null;
  surfaces(most: number): Surfaces | null;
}

interface Flight {
  c0: Vector3;
  q0: Quaternion;
  c1: Vector3;
  q1: Quaternion;
  to: Pose;
  k: BreakCause;
  t: number;
  T: number;
  /** Height of the arc in relation to a free throw; sliding things brake. */
  loft: number;
  slide: boolean;
  tumble: Vector3 | null;
  /** Floor where it leaves and where it lands. */
  y0: number;
  y1: number;
  landed: boolean;
}

interface Item {
  id: number;
  th: Thing;
  body: Body;
  /** Where the picture shows it; null: as built. */
  pose: Pose | null;
  burnt: boolean;
  gone: boolean;
  /** Middle and turn as shown right now. */
  c: Vector3;
  q: Quaternion;
  node: TransformNode | null;
  fly: Flight | null;
  /** Knocked by a bullet: swings and comes back. */
  rock: { axis: Vector3; a: number; t: number } | null;
  /** Broken, and still to be seen until its turn comes or until it goes up. */
  doom: { hit: Hit; until: number; waits: boolean } | null;
  /** Time at which its own copy goes back into the picture. */
  back: number;
}

const UP = new Vector3(0, 1, 0);
const LAYS = [new Quaternion(), Quaternion.RotationAxis(new Vector3(0, 0, 1), Math.PI / 2), Quaternion.RotationAxis(new Vector3(1, 0, 0), -Math.PI / 2), Quaternion.RotationAxis(new Vector3(0, 0, 1), -Math.PI / 2), Quaternion.RotationAxis(new Vector3(1, 0, 0), Math.PI / 2)];
const G = 21;
const A = new Vector3(), B = new Vector3(), D = new Vector3(), F = new Vector3(), Q = new Quaternion();
const smooth = (t: number): number => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));

/** Middle and turn of a piece in a pose. */
function stance([w, h, d]: readonly [number, number, number], p: Pose): { c: Vector3; q: Quaternion } {
  const up = p.lay === 0 ? h : p.lay & 1 ? w : d;
  return { c: new Vector3(p.x, p.y + up / 2, p.z), q: Quaternion.RotationAxis(UP, (p.rot * Math.PI) / 180).multiply(LAYS[p.lay]!) };
}
const same = (a: Pose | null, b: Pose | null): boolean => a === b || (!!a && !!b && a.x === b.x && a.y === b.y && a.z === b.z && a.rot === b.rot && a.lay === b.lay);

/** Into how many parts things of a material fall. */
const COUNT: Record<MaterialId, number> = {
  glass: 14, ceramic: 12, device: 7, wood: 11, timber: 9, plaster: 10, brick: 9, concrete: 9, stone: 9, plastic: 8, cardboard: 6, fabric: 5, plant: 8, wire: 5, railing: 5, sheet: 8, steel: 6, vehicle: 8, rope: 4,
};
/** Colour of the small bits that fly with them (see visColor in fx.ts). */
const BITS: Partial<Record<MaterialId, string>> = { wood: 'crate', timber: 'sleeper', sheet: 'steel_dark', steel: 'steel_dark', vehicle: 'steel_dark', concrete: 'concrete', stone: 'concrete', brick: 'brick' };
const BOUNCE: Partial<Record<MaterialId, number>> = { sheet: 0.3, steel: 0.22, wood: 0.24, timber: 0.2, plastic: 0.36, device: 0.25, ceramic: 0.12, glass: 0.1, wire: 0.3, vehicle: 0.25 };

export class Pieces {
  readonly parts: Parts;
  private d: Destruction | null = null;
  private readonly items = new Map<number, Item>();
  private readonly dirty = new Set<number>();
  /** Copies in the air, at rest but not yet back, rocking or about to break. */
  private readonly live = new Set<Item>();
  private readonly broken = new Map<string, Broken>();
  private readonly char = new Char();
  private clock = 0;
  private readonly cam = new Vector3();
  private readonly mobile: boolean;
  private readonly cap: number;
  /** Triangles one broken thing may have. */
  private readonly most: number;

  constructor(private readonly o: ViewParts, private readonly fx: BreakFx, private readonly fires: Fires) {
    this.mobile = o.q.family === 'mobile';
    this.cap = this.mobile ? 12 : 36;
    this.most = this.mobile ? 500 : o.q.particles < 10 ? 1000 : 1800;
    this.parts = new Parts(o.scene, o.renderer.base, this.exact, this.mobile ? 5 : o.q.particles < 10 ? 9 : 16, o.q.shadows > 0);
  }

  /** Lamps lose their glow when they break: a surface that is nowhere on the map until then. */
  prime(): Mesh[] {
    const lib = this.o.renderer.library;
    lib?.readyToBreak((m, painted) => this.parts.crumb(this.char.off(m), !!worldLight.place, painted));
    return lib ? [this.parts.crumb(this.char.off(lib.glow), !!worldLight.place)] : [];
  }

  begin(d: Destruction): void {
    this.d = d;
    this.parts.setWorld(d.world);
  }

  end(): void {
    for (const it of this.items.values()) {
      it.node = null;
      it.body.drop();
      it.body.rest(null, false);
    }
    this.o.renderer.library?.restoreAll();
    this.items.clear();
    this.dirty.clear();
    this.live.clear();
    this.parts.clear();
    this.d = null;
  }

  /** Broken models refer to materials of the map. */
  dispose(): void {
    this.broken.clear();
    this.shapes.clear();
    this.char.dispose();
  }

  // -------------------------------------------------------------------------------- the true form of things
  private readonly shapes = new Map<string, Shape>();

  /** For CollisionWorld.raycast: where a ray meets a piece as one sees it, not the box it is to the rules. */
  readonly exact: Refine = (box, o, d, max) => {
    const own = box as { piece?: number; prop?: number }, th = this.d?.thingOf(box);
    if (!th || th.kind !== 'object' || (own.piece === undefined && own.prop === undefined && !this.items.get(th.id)?.pose)) return undefined;
    const it = this.item(th.id);
    if (!it || it.gone) return undefined;
    // on its way through the air: nothing to hold on to
    if (it.fly) return null;
    const key = it.body.key();
    if (!key) return undefined;
    let s = this.shapes.get(key);
    if (!s) {
      const src = it.body.surfaces(Infinity);
      if (!src?.list.length) return undefined;
      if (this.shapes.size > (this.mobile ? 14 : 40)) this.shapes.delete(this.shapes.keys().next().value!);
      this.shapes.set(key, (s = new Shape(src.list)));
    }
    // into the model's own space and back
    const k = it.body.scale;
    foot(it.c, it.q, it.body.size[1], F);
    Q.copyFrom(it.q).conjugateInPlace();
    B.set((o.x - F.x) / k, (o.y - F.y) / k, (o.z - F.z) / k).applyRotationQuaternionInPlace(Q);
    D.set(d.x, d.y, d.z).applyRotationQuaternionInPlace(Q);
    const h = s.ray(B, D, max / k);
    if (!h) return null;
    D.set(h.n.x, h.n.y, h.n.z).applyRotationQuaternionInPlace(it.q);
    return { t: h.t * k, n: { x: D.x, y: D.y, z: D.z } };
  };

  // -------------------------------------------------------------------------------- kinds of pieces
  private item(id: number): Item | null {
    let it = this.items.get(id);
    if (it) return it;
    const th = this.d!.plan.thing(id), body = th && this.body(th);
    if (!th || !body) return null;
    const at = stance(body.size, this.d!.plan.poseOf(th));
    this.items.set(id, (it = { id, th, body, pose: null, burnt: false, gone: false, c: at.c, q: at.q, node: null, fly: null, rock: null, doom: null, back: 0 }));
    return it;
  }

  private body(th: Thing): Body | null {
    const { renderer, scene, map } = this.o, plan = this.d!.plan, casts = !worldLight.place;
    const cast = (l: Mesh[], on: boolean) => casts && this.o.casters(on ? l : [], on ? [] : l);
    if (th.piece !== undefined) {
      const lib = renderer.library, i = th.piece;
      if (!lib) return null;
      let copy: PieceCopy | null = null;
      const drop = () => {
        if (!copy) return;
        cast(copy.meshes, false);
        for (const m of copy.meshes) m.dispose(false, false);
        copy.node.dispose();
        copy = null;
      };
      return {
        size: lib.size(i) ?? plan.sizeOf(th), scale: 1,
        hide: () => (drop(), lib.hide(i)),
        rest: (p, burnt) => lib.put(i, p, burnt),
        lift: () => {
          copy ??= lib.copy(i);
          if (!copy) return null;
          copy.node.parent = renderer.root;
          cast(copy.meshes, true);
          lib.hide(i);
          return copy.node;
        },
        ready: () => lib.drawnNow(i),
        drop,
        key: () => lib.shapeOf(i),
        surfaces: (most) => lib.surfaces(i, most),
      };
    }
    if (th.prop !== undefined) {
      const p = renderer.loose.get(th.prop);
      if (!p) return null;
      const n = th.prop, size = plan.sizeOf(th), home = plan.poseOf(th), key = `prop_${p.type}_${p.insts.map((i) => (i.instancedBuffers.color as Color4).toHexString()).join()}`;
      const freeze = () => {
        p.node.computeWorldMatrix(true);
        p.node.freezeWorldMatrix();
        for (const i of [...p.insts, ...p.burnt]) i.freezeWorldMatrix();
        const at = p.node.position;
        if (worldLight.place) for (const i of p.insts) carryLight(i as InstancedMesh, at.x, at.y + 0.5, at.z);
      };
      const show = (on: boolean) => {
        for (const i of p.insts) i.setEnabled(on && !p.burnt.length);
      };
      return {
        size, scale: p.scale,
        hide: () => (renderer.burnProp(n, false), show(false)),
        rest: (to, burnt) => {
          const s = stance(size, to ?? home);
          show(true);
          renderer.burnProp(n, burnt);
          p.node.unfreezeWorldMatrix();
          for (const i of [...p.insts, ...p.burnt]) i.unfreezeWorldMatrix();
          p.node.rotationQuaternion = s.q;
          foot(s.c, s.q, size[1], p.node.position);
          freeze();
        },
        lift: () => {
          p.node.unfreezeWorldMatrix();
          for (const i of p.insts) i.unfreezeWorldMatrix();
          p.node.rotationQuaternion ??= Quaternion.RotationAxis(UP, p.node.rotation.y);
          return p.node;
        },
        ready: () => true,
        drop: () => {},
        key: () => key,
        surfaces: () => ({ key, list: renderer.propSurfaces(p.type, p.insts) }),
      };
    }
    const i = th.boxes[0];
    if (i === undefined || map.boxes[i]!.vis === 'invisible') return null;
    const size = plan.sizeOf(th);
    let node: TransformNode | null = null, mesh: Mesh | null = null;
    const drop = () => {
      if (!mesh) return;
      cast([mesh], false);
      mesh.dispose(false, false);
      node!.dispose();
      node = mesh = null;
    };
    const lift = () => {
      if (!node) {
        node = new TransformNode('box', scene);
        node.parent = renderer.root;
        mesh = renderer.loneBox(i);
        mesh.parent = node;
        mesh.position.set(0, size[1] / 2, 0);
        cast([mesh], true);
      }
      renderer.showBox(i, false);
      return node;
    };
    return {
      size, scale: 1,
      hide: () => (drop(), renderer.showBox(i, false)),
      rest: (p) => {
        if (!p) {
          drop();
          renderer.showBox(i, true);
          return;
        }
        const n = lift(), s = stance(size, p);
        n.rotationQuaternion = s.q;
        foot(s.c, s.q, size[1], n.position);
      },
      lift,
      // once it has moved there is no other picture of it than its own: it stays
      ready: () => true,
      drop: () => {},
      key: () => 'box_' + i,
      surfaces: () => ({ key: 'box_' + i, list: [renderer.boxSurface(i)] }),
    };
  }

  // -------------------------------------------------------------------------------- following the state
  changed(th: Thing): void {
    this.dirty.add(th.id);
  }

  /** Shows what the state says, for everything no event has shown to happen. `quiet`: just joined. */
  sync(quiet: boolean): void {
    if (!this.dirty.size) return;
    for (const id of this.dirty) {
      const s = this.d!.states.get(id), it = s && this.item(id);
      if (!it) continue;
      if (it.doom && !quiet) continue;
      if (s.gone) {
        if (!it.gone) this.remove(it);
        continue;
      }
      if (s.wreck && !it.burnt) {
        this.rest(it, s.pose, true);
        continue;
      }
      if (it.fly && same(it.fly.to, s.pose)) continue;
      if (!same(it.pose, s.pose)) this.rest(it, s.pose, s.wreck);
    }
    this.dirty.clear();
  }

  private remove(it: Item): void {
    it.gone = true;
    it.node = null;
    it.fly = it.rock = it.doom = null;
    this.live.delete(it);
    it.body.hide();
  }

  /** At rest from one moment to the next. */
  private rest(it: Item, p: Pose | null, burnt: boolean): void {
    it.fly = it.rock = null;
    it.pose = p;
    it.burnt = burnt;
    const s = stance(it.body.size, p ?? this.d!.plan.poseOf(it.th));
    it.c.copyFrom(s.c);
    it.q.copyFrom(s.q);
    it.body.rest(p, burnt);
    // its copy goes when the other picture is there
    if (it.node) it.back = -1;
    else this.live.delete(it);
  }

  private bounds(it: Item): Aabb {
    const s = it.body.size, h: [number, number, number] = [s[0] / 2, s[1] / 2, s[2] / 2], f = { q: it.q, half: h }, x = reach(f, 1, 0, 0), y = reach(f, 0, 1, 0), z = reach(f, 0, 0, 1);
    return { min: { x: it.c.x - x, y: it.c.y - y, z: it.c.z - z }, max: { x: it.c.x + x, y: it.c.y + y, z: it.c.z + z } };
  }

  private away(p: Vector3): number {
    return Vector3.Distance(p, this.cam);
  }

  private lift(it: Item): TransformNode | null {
    if (it.node) return it.node;
    let n = 0;
    for (const x of this.live) if (x.node) n++;
    if (n >= this.cap || this.away(it.c) > (this.mobile ? 45 : 95)) return null;
    it.node = it.body.lift();
    if (it.node) this.live.add(it);
    return it.node;
  }

  // -------------------------------------------------------------------------------- what one sees happen
  event(e: BreakEvent): void {
    if (e.t === 'moved') this.moved(e);
    else if (e.t === 'break') {
      const it = this.item(e.i);
      if (!it || it.gone) return;
      const hit: Hit = { k: e.k, p: new Vector3(e.p.x, e.p.y, e.p.z), d: new Vector3(e.d.x, e.d.y, e.d.z) };
      // barrels and cars go up a moment later
      it.doom = { hit, until: this.clock + (it.th.explode ? 0.7 : 0.35), waits: !!it.th.explode };
      if (it.th.explode) this.leak(it, hit);
      this.live.add(it);
    } else if (e.t === 'burst' && e.i >= 0) {
      const it = this.items.get(e.i);
      if (!it?.doom) return;
      it.doom.waits = false;
      it.doom.hit = { k: 'blast', p: it.c.add(new Vector3((Math.random() - 0.5) * 0.3, -it.body.size[1] * 0.35, (Math.random() - 0.5) * 0.3)), d: new Vector3() };
    }
  }

  /** The jet of burning fuel out of the hole, before the rest follows. */
  private leak(it: Item, hit: Hit): void {
    const at = hit.k === 'shot' ? hit.p : it.c;
    this.fires.jet(at, hit.k === 'shot' ? hit.d.scale(-1) : UP);
  }

  private moved(e: Extract<BreakEvent, { t: 'moved' }>): void {
    const it = this.item(e.i);
    if (!it || it.gone || it.doom || !this.lift(it)) return; // `sync` puts it there
    const size = it.body.size, to = stance(size, e.to), from = it.pose ?? this.d!.plan.poseOf(it.th);
    const dist = Math.hypot(to.c.x - it.c.x, to.c.z - it.c.z), b = this.bounds(it), drop = b.min.y - e.to.y, m = it.th.mass, turns = from.lay !== e.to.lay;
    const f: Flight = {
      c0: it.c.clone(), q0: it.q.clone(), c1: to.c, q1: to.q, to: e.to, k: e.k, t: 0, T: 0, loft: 0, slide: false, tumble: null, y0: Math.min(b.min.y, from.y), y1: e.to.y, landed: false,
    };
    if (e.k === 'blast') {
      f.T = Math.min(0.95, Math.max(0.42, 0.34 + dist * 0.12) + (drop > 0.6 ? 0.15 : 0));
      f.loft = Math.min(1, Math.max(0.12, 1.15 - m / 70));
      f.slide = f.loft < 0.4;
      // light things turn over on their way
      if (m < 25 && e.v > 6 && dist > 1) f.tumble = Vector3.Cross(UP, to.c.subtract(it.c)).normalize();
    } else {
      f.T = Math.max(Math.sqrt((2 * Math.max(0.05, drop)) / G), turns ? 0.55 : 0.12);
    }
    it.rock = null;
    it.fly = f;
  }

  /** A bullet hit a loose thing that holds: it rocks. */
  knock(p: Vector3, dir: Vector3, force: number): void {
    const d = this.d;
    if (!d || this.away(p) > 40) return;
    const e = 0.06;
    let best: Item | null = null;
    for (const i of d.plan.loose.query(p.x - e, p.y - e, p.z - e, p.x + e, p.y + e, p.z + e)) {
      const th = d.plan.thing(d.plan.looseId(i));
      if (!th || th.kind !== 'object' || th.mass > 45 || d.states.get(th.id)?.gone || d.states.get(th.id)?.pose) continue;
      best = this.item(th.id) ?? best;
    }
    if (!best) for (const it of this.items.values()) {
      if (it.gone || !it.pose || it.th.mass > 45) continue;
      const b = this.bounds(it);
      if (p.x > b.min.x - e && p.x < b.max.x + e && p.y > b.min.y - e && p.y < b.max.y + e && p.z > b.min.z - e && p.z < b.max.z + e) best = it;
    }
    if (!best || best.fly || best.doom || best.gone || !this.lift(best)) return;
    const axis = Vector3.Cross(UP, dir);
    if (axis.lengthSquared() < 0.01) return;
    best.rock = { axis: axis.normalize(), a: Math.min(0.2, (0.5 * force) / Math.sqrt(best.th.mass)) * (0.8 + Math.random() * 0.4), t: 0 };
  }

  // -------------------------------------------------------------------------------- every frame
  update(dt: number, cam: Vector3): void {
    this.clock += dt;
    this.cam.copyFrom(cam);
    this.parts.update(dt);
    if (!this.live.size) return;
    const doomed: { it: Item; d: number }[] = [];
    for (const it of [...this.live]) {
      if (it.fly) this.fly(it, dt);
      else if (it.rock) this.swing(it, dt);
      if (it.doom) {
        if (!it.doom.waits || it.doom.until < this.clock) doomed.push({ it, d: this.away(it.c) });
      } else if (!it.fly && !it.rock && it.node && it.back) this.home(it);
      if (!it.node && !it.doom && !it.fly && !it.rock) this.live.delete(it);
    }
    if (!doomed.length) return;
    doomed.sort((a, b) => a.d - b.d);
    const t0 = performance.now(), ms = this.mobile ? 4 : 7;
    let n = 0;
    for (const { it, d } of doomed) {
      if (n && performance.now() - t0 > ms && it.doom!.until > this.clock) break;
      this.fallApart(it, d, !n || performance.now() - t0 < ms);
      n++;
    }
  }

  /** The copy goes back into the picture of its neighbours, once nothing has happened to it for a while. */
  private home(it: Item): void {
    if (it.back > 0) {
      if (it.back > this.clock) return;
      it.body.rest(it.pose, it.burnt);
      it.back = -1;
    }
    if (!it.body.ready()) return;
    it.node = null;
    it.back = 0;
    it.body.drop();
  }

  private show(it: Item): void {
    if (!it.node) return;
    it.node.rotationQuaternion = (it.node.rotationQuaternion ?? new Quaternion()).copyFrom(it.q);
    foot(it.c, it.q, it.body.size[1], it.node.position);
  }

  private up(it: Item): number {
    const s = it.body.size;
    return reach({ q: it.q, half: [s[0] / 2, s[1] / 2, s[2] / 2] }, 0, 1, 0);
  }

  private fly(it: Item, dt: number): void {
    const f = it.fly!;
    f.t += dt;
    const k = Math.min(1, f.t / f.T), e = f.slide ? 1 - (1 - k) ** 2 : k, turn = f.k === 'blast' ? smooth(k * 1.05) : k * k;
    Quaternion.SlerpToRef(f.q0, f.q1, turn, it.q);
    if (f.tumble && k < 1) {
      Quaternion.RotationAxisToRef(f.tumble, Math.PI * 2 * smooth(k), Q);
      Q.multiplyToRef(it.q, it.q);
    }
    it.c.x = f.c0.x + (f.c1.x - f.c0.x) * e;
    it.c.z = f.c0.z + (f.c1.z - f.c0.z) * e;
    it.c.y = f.k === 'blast' ? f.c0.y + (f.c1.y - f.c0.y) * k + f.loft * 0.5 * G * f.T * f.T * k * (1 - k) : f.c0.y + (f.c1.y - f.c0.y) * k * k;
    // edges and corners stay above the floor
    const floor = f.y1 < f.y0 ? f.y0 + (f.y1 - f.y0) * (f.k === 'blast' ? smooth(k * 2 - 0.2) : k * k) : f.y1;
    it.c.y = Math.max(it.c.y, floor + this.up(it));
    if (k === 1) {
      it.c.copyFrom(f.c1);
      it.q.copyFrom(f.q1);
      it.pose = f.to;
      it.fly = null;
      it.back = this.clock + 1.1 + Math.random() * 0.5;
      const m = SHATTER[it.th.mat], size = Math.min(1, it.th.mass / 60 + 0.12), at = new Vector3(it.c.x, f.to.y, it.c.z);
      this.fx.thud(at, m.dust, Math.min(0.5, size * 0.4));
      this.fx.onSound?.(m.sound, at, size, 'drop');
      // it comes to rest with a little jolt
      const over = f.c1.subtract(f.c0);
      over.y = 0;
      const axis = over.lengthSquared() > 0.01 ? Vector3.Cross(UP, over.normalize()) : new Vector3(1, 0, 0);
      it.rock = { axis, a: it.th.mass < 60 ? 0.09 : 0.03, t: 0.09 };
    }
    this.show(it);
  }

  private swing(it: Item, dt: number): void {
    const r = it.rock!, s = stance(it.body.size, it.pose ?? this.d!.plan.poseOf(it.th));
    r.t += dt;
    const a = r.a * Math.exp(-7 * r.t) * Math.sin(r.t * 17);
    if (r.t > 0.65) {
      it.rock = null;
      it.back ||= this.clock + 0.8;
      it.c.copyFrom(s.c);
      it.q.copyFrom(s.q);
    } else {
      Quaternion.RotationAxisToRef(r.axis, a, Q);
      Q.multiplyToRef(s.q, it.q);
      it.c.copyFrom(s.c);
      const h = it.body.size;
      it.c.y += Math.max(0, this.up(it) - reach({ q: s.q, half: [h[0] / 2, h[1] / 2, h[2] / 2] }, 0, 1, 0));
    }
    this.show(it);
  }

  // -------------------------------------------------------------------------------- coming apart
  private fallApart(it: Item, far: number, parts: boolean): void {
    const { hit } = it.doom!, th = it.th, m = SHATTER[th.mat], b = this.bounds(it), [w, h, d] = it.body.size, area = Math.min(9, (w * h + h * d + w * d) * 1.2);
    it.doom = null;
    if (th.wreck) {
      // it stays where it is, black and burning
      this.fx.shatter(th, 'steel_dark', b, 4, hit, this.cam, undefined, 1);
      this.rest(it, this.d!.states.get(th.id)?.pose ?? null, true);
      this.fires.start(b, 20 + Math.random() * 10);
      return;
    }
    const src = parts && far < (this.mobile ? 26 : 55) && this.parts.room ? it.body.surfaces(this.most) : null;
    if (src?.list.length) this.scatter(it, src, hit);
    this.fx.shatter(th, BITS[th.mat] ?? 'steel_dark', b, area, hit, this.cam, undefined, src ? 0.45 : 1);
    this.remove(it);
    // wood and cloth burn on for a while after a fire
    if (hit.k === 'blast' && th.explode) this.fires.start({ min: { ...b.min, y: b.min.y }, max: { ...b.max, y: b.min.y + 0.3 } }, 7 + Math.random() * 4);
  }

  private scatter(it: Item, src: Surfaces, hit: Hit): void {
    const th = it.th, size = Math.max(...it.body.size), r = Math.random;
    let b = this.broken.get(src.key);
    if (b) this.broken.delete(src.key);
    else {
      const n = Math.round(COUNT[th.mat] * (this.mobile ? 0.55 : 1) * Math.min(1.5, 0.65 + size * 0.3));
      b = breakModel(src.list.map((x) => ({ geo: x.geo, material: this.char.off(x.material) })), Math.max(3, n), (it.id % 997) + 1, this.most);
      if (this.broken.size > 40) this.broken.delete(this.broken.keys().next().value!);
    }
    // used last: thrown away last
    this.broken.set(src.key, b);
    const blast = hit.k === 'blast', boom = blast && !!th.explode, c = it.c.clone(), s = it.body.scale;
    const speed = (p: Vector3, half: readonly [number, number, number]): Vector3 => {
      const small = Math.min(1.5, 0.35 / Math.max(0.12, half[0] + half[1] + half[2]) + 0.55);
      if (blast) {
        const v = p.subtract(hit.p), len = Math.max(0.35, v.length()), k = (boom ? 5 + r() * 7 : Math.min(9.5, 8 / Math.sqrt(len)) * (0.45 + r() * 0.7)) * small;
        return v.scaleInPlace(k / len).addInPlaceFromFloats((r() - 0.5) * 1.6, boom ? 2 + r() * 4 : 1 + r() * 2.2, (r() - 0.5) * 1.6);
      }
      const v = p.subtract(c);
      v.y = 0;
      const len = Math.max(0.1, v.length());
      v.scaleInPlace(((hit.k === 'fall' ? 0.8 : 0.4) + r() * 1.2) / len);
      if (hit.k !== 'fall') v.addInPlace(hit.d.scale((0.6 + r() * 2) * small * (hit.k === 'shot' ? 0.8 : 1.5)));
      return v.addInPlaceFromFloats(0, 0.3 + r() * 1.1, 0);
    };
    let light: [ArrayLike<number>, ArrayLike<number>] | null = null;
    if (worldLight.place) {
      const l = src.lo ? null : worldLight.place.at(it.c.x, it.c.y + 0.2, it.c.z, new Float32Array(8));
      const lo = src.lo ?? l!, hi = src.hi ?? l!, mid = Array.from({ length: 8 }, (_, i) => (lo[i]! + hi[i]!) / 2);
      light = [mid.slice(0, 4), mid.slice(4)];
    }
    const m = SHATTER[th.mat];
    this.parts.add(b, {
      at: it.c, q: it.q, mid: new Vector3(0, it.body.size[1] / 2 / s, 0), scale: s, speed, spin: blast ? 8 : 4, bounce: BOUNCE[th.mat] ?? 0, life: 14 + r() * 7, light,
      onLand: (p, v, vol) => this.fx.onSound?.(m.sound, p, Math.min(0.8, vol * 6 + v * 0.03), 'bits'),
    });
  }

  /** Something under them has gone. */
  wake(a: Aabb): void {
    this.parts.wake(a);
  }

  /** Whether everything has come to rest (tests). */
  get calm(): boolean {
    for (const it of this.live) if (it.fly || it.doom || it.rock) return false;
    return true;
  }
}

/** Where a node has to stand so that a model of height `h` has its middle at `c`. */
function foot(c: Vector3, q: Quaternion, h: number, out: Vector3): void {
  A.set(0, h / 2, 0).applyRotationQuaternionInPlace(q);
  c.subtractToRef(A, out);
}

/** Bounds of a thing in a pose, for whoever needs them without a copy. */
export const boundsAt = (size: readonly [number, number, number], p: Pose): Aabb => poseBounds(size, p);
