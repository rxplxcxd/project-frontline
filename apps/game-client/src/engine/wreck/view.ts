/**
 * Shows what the destruction system (game-core/destruction) has worked out: holes in walls and
 * floors, what falls out of them, heaps, thrown and broken furniture, felled trees, snapped cables.
 *
 * The picture follows the state of the simulation alone: `changed` notes which things are no longer
 * as they were drawn, `update` draws them anew, nearest first, a few milliseconds a frame. Events
 * only add what one sees happen: dust, flying pieces, sound. Who joins late sees the same ruins.
 */
import { cellBox, materialOf, PLANE, unpackCells, type Aabb, type Box, type BreakCause, type BreakEvent, type Destruction, type MapBox, type MapDef, type Rubble, type Thing } from '@frontline/game-core';
import { Mesh, Vector3, VertexBuffer, type Scene } from '../babylon';
import type { Blasts } from '../blasts';
import type { Debris } from '../debris';
import type { Impacts } from '../impacts';
import { mapMesh } from '../mapMesh';
import type { MapRenderer } from '../mapRenderer';
import type { MaterialLibrary } from '../materials';
import type { PuffSystem } from '../puffs';
import type { QualityProfile } from '../quality';
import type { Sparks } from '../sparks';
import { newChunk, uploadChunk, type Chunk } from '../world/boxMesh';
import { SIDE_OF } from '../world/materialTable';
import { worldLight } from '../world/worldLight';
import { Fires } from './fires';
import { BreakFx, type Hit } from './fx';
import { Heaps } from './heaps';
import { SHATTER } from './looks';
import { Marks, onPart } from './marks';
import { rnd } from './panel';
import { Pieces } from './pieces';
import { Ropes } from './ropes';
import { Bag, NO_TRACES, Shell, type Traces } from './shell';
import { Slabs } from './slabs';
import { Trees } from './trees';

export interface ViewParts {
  scene: Scene;
  map: MapDef;
  renderer: MapRenderer;
  mats: MaterialLibrary;
  q: QualityProfile;
  impacts: Impacts;
  sparks: Sparks;
  debris: Debris;
  puffs: PuffSystem;
  blasts: Blasts;
  casters: (add: Mesh[], remove: Mesh[]) => void;
  /** Solid parts changed here (collision for ragdolls). */
  solid?: (a: Aabb) => void;
}

/** A wall, floor or post that is no longer whole. */
interface Hurt {
  th: Thing;
  traces: Traces;
  meshes: Mesh[];
  coarse: number;
  /** Cells that were gone when it was last drawn. */
  drawn: Uint8Array | null;
  at: Vector3;
}

/** Small parts around broken ones: faces that came to light, what is left of bars and trims. */
interface Patch {
  boxes: Set<number>;
  meshes: Mesh[];
}

const CELL = 16;
const AX = ['x', 'y', 'z'] as const;
const HIDDEN_Y = -500;
/** What cracks before it breaks; metal dents, wood splits, cloth tears. */
const BRITTLE: ReadonlySet<string> = new Set(['glass', 'ceramic', 'plaster', 'brick', 'concrete', 'stone']);
const seen: { t: number; box: Box }[] = [];
const middle = (b: Aabb): Vector3 => new Vector3((b.min.x + b.max.x) / 2, (b.min.y + b.max.y) / 2, (b.min.z + b.max.z) / 2);

export class DestructionView {
  readonly fx: BreakFx;
  readonly heaps: Heaps;
  readonly slabs: Slabs;
  readonly marks: Marks;
  readonly fires: Fires;
  readonly pieces: Pieces;
  readonly trees: Trees;
  readonly ropes: Ropes;
  private d: Destruction | null = null;
  /** Trees and cables something has happened to. */
  private readonly odd = new Set<Thing>();
  private joining = false;
  private shell: Shell;
  private readonly hurt = new Map<number, Hurt>();
  private readonly dirty = new Set<number>();
  private readonly patches = new Map<string, Patch>();
  private readonly stale = new Set<string>();
  private rubble = false;
  private areas: { a: Aabb; own: number }[] = [];
  private readonly cam = new Vector3();
  private clock = 0;
  private refineAt = 0;
  /** Parts on their way down, for heaps that wait for them. */
  private falls: { b: Aabb; until: number }[] = [];
  private later: { at: number; run: () => void }[] = [];
  private readonly mobile: boolean;
  /** Milliseconds spent drawing in the last frame that did any, and the most so far (tests). */
  readonly cost = { last: 0, most: 0, things: 0 };

  constructor(private readonly o: ViewParts) {
    this.mobile = o.q.family === 'mobile';
    this.fx = new BreakFx(o.debris, o.puffs, o.sparks, o.q, o.renderer.base);
    this.heaps = new Heaps(o.scene, o.mats, this.mobile || o.q.texSize < 1024 ? 0.5 : 1);
    this.slabs = new Slabs(o.scene, o.renderer.base, this.mobile ? 6 : o.q.particles < 10 ? 10 : 16);
    this.marks = new Marks(o.scene, this.mobile ? 20 : 60, o.renderer.root, worldLight.place ? (m, c) => this.light(m, c) : null);
    this.fires = new Fires(o.puffs, o.q.particles < 8 ? 0.5 : o.q.particles < 12 ? 0.8 : 1, o.renderer.base, (p, power) => o.blasts.glow(p, power), (p, size) => o.blasts.spread(p, size));
    this.pieces = new Pieces(o, this.fx, this.fires);
    this.trees = new Trees(o, this.fx);
    this.ropes = new Ropes(o);
    this.heaps.onCasters = this.slabs.onCasters = o.casters;
    o.debris.exact = o.impacts.exact = this.pieces.exact;
    o.impacts.what = (b) => this.d?.thingOf(b) ?? null;
    o.impacts.onHit = (p, d, cal) => this.pieces.knock(p, d, cal);
    this.shell = null!;
    this.prime();
  }

  // ----------------------------------------------------------------------------------- the match
  /** A match begins (or one that runs is joined): from now on the map shows this state. */
  begin(d: Destruction): void {
    this.end();
    this.d = d;
    this.shell = new Shell(this.o.renderer, this.o.map, d.plan);
    this.slabs.setWorld(d.world);
    this.fx.world = this.fires.world = d.world;
    this.pieces.begin(d);
    d.onView = (a, th) => this.changed(a, th);
    this.joining = true;
    for (const s of d.states.values()) if (s.gone || s.mask || s.pose || s.wreck) this.changed(s.th, s.th);
    if (d.rubble.size) this.rubble = true;
    this.work(Infinity, true);
    this.joining = false;
  }

  /** The map is as it was built again. */
  end(): void {
    if (this.d) this.d.onView = null;
    this.d = null;
    this.fx.world = this.fires.world = this.o.renderer.base;
    for (const h of this.hurt.values()) this.free(h.meshes);
    for (const p of this.patches.values()) this.free(p.meshes);
    this.hurt.clear();
    this.patches.clear();
    this.dirty.clear();
    this.stale.clear();
    this.areas.length = this.falls.length = this.later.length = 0;
    this.rubble = false;
    this.heaps.clear();
    this.slabs.clear();
    this.marks.clear();
    this.odd.clear();
    this.fires.clear();
    this.trees.clear();
    this.ropes.clear();
    this.pieces.end();
    this.o.renderer.showAll();
    this.o.renderer.hangLamps();
  }

  dispose(): void {
    this.end();
    this.marks.dispose();
    this.trees.dispose();
    this.pieces.dispose();
    for (const m of this.primed) m.dispose(false, false);
  }

  private free(l: Mesh[]): void {
    if (!l.length) return;
    this.o.casters([], l);
    for (const m of l) m.dispose(false, false);
    l.length = 0;
  }

  // ------------------------------------------------------------------------------- what is no longer right
  private changed(a: Aabb, th: Thing | null): void {
    if (!th) {
      this.rubble = true;
      this.o.debris.wake(a);
      this.o.solid?.(a);
      this.o.renderer.unroof(a, this.d!.world);
      return;
    }
    const box = th.id < this.d!.plan.pieceBase;
    // faces it hid come to light
    if (box) this.areas.push({ a: { min: { ...a.min }, max: { ...a.max } }, own: th.boxes[0]! });
    if (th.kind === 'object') this.pieces.changed(th);
    else if (box) this.dirty.add(th.id);
    else this.odd.add(th);
    this.o.impacts.clearMarks(a);
    this.o.blasts.refit(a);
    this.o.debris.wake(a);
    this.pieces.wake(a);
    this.o.solid?.(a);
    if (box) this.o.renderer.unroof(a, this.d!.world);
    if (box && th.kind !== 'object' && th.kind !== 'cover' && th.kind !== 'pane')
      for (const p of this.o.renderer.dropLamps(a, this.d!.world)) if (!this.joining && this.gap(a, p) < 12) this.fx.lamp(p, Vector3.Distance(p, this.cam));
  }

  update(dt: number, cam: Vector3): void {
    if (!this.d) return;
    this.clock += dt;
    this.cam.copyFrom(cam);
    if (this.later.length) {
      const now = this.later.filter((l) => l.at <= this.clock);
      if (now.length) {
        this.later = this.later.filter((l) => l.at > this.clock);
        for (const l of now) l.run();
      }
    }
    if (this.falls.length) this.falls = this.falls.filter((f) => f.until > this.clock);
    this.refine();
    this.work(this.mobile ? 4 : 6, false);
    this.slabs.update(dt);
    this.heaps.update(dt);
    this.pieces.update(dt, cam);
    this.trees.update(dt);
    this.ropes.update(dt, this.d.world);
    this.fires.update(dt, cam);
  }

  /** Draws what has changed: nearest first, for about so many milliseconds. */
  private work(ms: number, quiet: boolean): void {
    this.pieces.sync(quiet);
    if (this.odd.size) {
      for (const th of this.odd) {
        const s = this.d!.states.get(th.id);
        if (th.kind === 'tree') this.trees.sync(th, s);
        else if (th.kind === 'line' && s?.gone) this.ropes.snap(th, null, this.d!.world, true);
      }
      this.odd.clear();
    }
    if (!this.dirty.size && !this.stale.size && !this.areas.length && !this.rubble) return;
    const t0 = performance.now(), d = this.d!;
    const areas = this.areas;
    this.areas = [];
    for (const { a, own } of areas) this.around(a, own);
    const list = [...this.dirty].map((id) => ({ id, d: this.away(d.plan.thing(id)!) })).sort((x, y) => x.d - y.d);
    let n = 0;
    for (const { id } of list) {
      if (n && performance.now() - t0 > ms) break;
      this.dirty.delete(id);
      this.redraw(id);
      n++;
    }
    for (const key of [...this.stale]) {
      if (n && performance.now() - t0 > ms) break;
      this.stale.delete(key);
      this.repatch(key);
      n++;
    }
    if (this.rubble) {
      this.rubble = false;
      this.heaps.sync(d.rubble, (r) => (quiet ? -1 : this.arrival(r)));
    }
    this.cost.last = performance.now() - t0;
    this.cost.most = Math.max(this.cost.most, this.cost.last);
    this.cost.things += n;
  }

  private away(b: Aabb): number {
    const c = this.cam;
    return Math.hypot(Math.max(b.min.x - c.x, 0, c.x - b.max.x), Math.max(b.min.y - c.y, 0, c.y - b.max.y), Math.max(b.min.z - c.z, 0, c.z - b.max.z));
  }

  private detail(b: Aabb): number {
    const d = this.away(b);
    return Math.max(d < 26 ? 1 : d < 62 ? 1.6 : 2.6, this.mobile ? 1.7 : 1);
  }

  /** What was drawn roughly from afar gets its detail when somebody comes near. */
  private refine(): void {
    if (this.clock < this.refineAt || this.dirty.size) return;
    this.refineAt = this.clock + 0.4;
    let best: Hurt | null = null, bd = Infinity;
    for (const h of this.hurt.values()) {
      if (h.coarse <= this.detail(h.th) + 0.01) continue;
      const a = this.away(h.th);
      if (a < bd) (bd = a), (best = h);
    }
    if (best) this.dirty.add(best.th.id);
  }

  // ---------------------------------------------------------------------------------- walls and floors
  /** Neighbours of a changed area: faces that come to light, bars and trims that lost their hold. */
  private around(a: Aabb, own: number): void {
    const d = this.d!;
    for (const i of this.shell.expose(a, own)) this.touch(i);
    for (const i of this.shell.trims(a, d.world)) {
      this.o.renderer.showBox(i, this.shell.whole(i));
      this.touch(i);
    }
  }

  private touch(i: number): void {
    if (this.hurt.has(i)) {
      this.dirty.add(i);
      return;
    }
    const b = this.o.map.boxes[i]!, key = `${Math.floor((b.min.x + b.max.x) / 2 / CELL)}_${Math.floor((b.min.z + b.max.z) / 2 / CELL)}`;
    let p = this.patches.get(key);
    if (!p) this.patches.set(key, (p = { boxes: new Set(), meshes: [] }));
    p.boxes.add(i);
    this.stale.add(key);
  }

  private repatch(key: string): void {
    const p = this.patches.get(key)!, bag = new Bag();
    this.free(p.meshes);
    for (const i of p.boxes) {
      // broken itself: drawn with its own faces
      if (this.hurt.has(i)) continue;
      if (!this.shell.whole(i)) this.shell.strip(i, bag);
      this.shell.bare(i, bag);
    }
    p.meshes = this.meshes(bag);
  }

  private redraw(id: number): void {
    const d = this.d!, th = d.plan.thing(id), s = d.states.get(id), i = th?.boxes[0];
    if (!th || !s || i === undefined) return;
    const b = this.o.map.boxes[i]!;
    // railings are drawn by their bars
    if (b.vis === 'invisible') return;
    const h = this.hurtOf(th), bag = new Bag();
    this.free(h.meshes);
    this.o.renderer.showBox(i, !s.gone && !s.mask);
    h.coarse = this.detail(th);
    if (s.gone) {
      if (th.kind === 'post') this.shell.stump(th, d.world, h.traces, h.coarse, bag);
      this.marks.remove(id);
    } else if (s.mask) this.marks.draw(id, this.shell.wall(s, h.traces, h.coarse, bag), s.mask);
    h.drawn = s.mask ? s.mask.slice() : s.gone ? new Uint8Array(th.nu * th.nv).fill(1) : null;
    h.meshes = this.meshes(bag);
  }

  private hurtOf(th: Thing): Hurt {
    let h = this.hurt.get(th.id);
    if (!h) {
      this.hurt.set(th.id, (h = { th, traces: { ...NO_TRACES, soot: [0, 0] }, meshes: [], coarse: 1, drawn: null, at: middle(th) }));
      // its own faces are no longer in the cell's patch
      const key = `${Math.floor(h.at.x / CELL)}_${Math.floor(h.at.z / CELL)}`;
      if (this.patches.get(key)?.boxes.has(th.id)) this.stale.add(key);
    }
    return h;
  }

  /** `at`: the middle of something that moves. It takes the light of wherever it is, not of the place it broke out of. */
  private meshes(bag: Bag, at?: Vector3): Mesh[] {
    const { scene, renderer, mats, q } = this.o, out: Mesh[] = [];
    for (const [key, c] of bag.chunks) {
      if (!c.idx.length) continue;
      const kind = key.slice(0, key.indexOf('|')), lit = kind === 'lit' && !!renderer.light && !at, m = mapMesh('wreck_' + key, scene);
      if (at) for (let i = 0; i < c.pos.length; i += 3) (c.pos[i]! -= at.x), (c.pos[i + 1]! -= at.y), (c.pos[i + 2]! -= at.z);
      uploadChunk(scene, m, c, lit, kind !== 'core');
      if (!lit && worldLight.place && !at) this.light(m, c, kind === 'core');
      m.material = mats.get(c.vis);
      m.parent = renderer.root;
      m.isPickable = false;
      m.receiveShadows = q.shadows > 0;
      if (c.vis === 'glass') m.alphaIndex = 10;
      m.freezeWorldMatrix();
      out.push(m);
    }
    if (out.length) this.o.casters(out.filter((m) => m.alphaIndex > 1000), []);
    return out;
  }

  private readonly lights = new Map<number, Float32Array>();
  /** Terrain maps: every corner takes the light a hand's breadth in front of it. Broken faces lie inside a wall, where there is none: they take it from the brighter side. */
  private light(m: Mesh, c: Pick<Chunk, 'pos' | 'nrm'>, core = false): void {
    const place = worldLight.place!, n = c.pos.length / 3, a = new Uint8Array(n * 4), b = new Uint8Array(n * 4), e = this.o.scene.getEngine();
    if (this.lights.size > 4000) this.lights.clear();
    for (let i = 0; i < n; i++) {
      const x = c.pos[i * 3]! + c.nrm[i * 3]! * 0.35, y = c.pos[i * 3 + 1]! + c.nrm[i * 3 + 1]! * 0.35, z = c.pos[i * 3 + 2]! + c.nrm[i * 3 + 2]! * 0.35;
      const k = (Math.round(x * 1.5) & 4095) * 16777216 + (Math.round(z * 1.5) & 4095) * 4096 + (Math.round(y * 1.5) & 4095) + (core ? 137438953472 : 0);
      let l = this.lights.get(k);
      if (!l) {
        l = place.at(x, y, z, new Float32Array(8)).slice();
        if (core)
          for (const [dx, dy, dz] of AROUND) {
            const q = place.at(x + dx, y + dy, z + dz, new Float32Array(8));
            if (q[0]! + q[1]! + q[2]! > l[0]! + l[1]! + l[2]!) l = q.slice();
          }
        this.lights.set(k, l);
      }
      for (let j = 0; j < 4; j++) (a[i * 4 + j] = Math.min(255, l[j]! * 255)), (b[i * 4 + j] = Math.min(255, l[4 + j]! * 255));
    }
    for (const [k, v] of [['wlI0', a], ['wlI1', b]] as const) m.setVerticesBuffer(new VertexBuffer(e, v, k, { size: 4, stride: 4, type: VertexBuffer.UNSIGNED_BYTE, normalized: true, useBytes: true }));
  }

  /** The weather has changed: parts that carry their own light take the new one. */
  relight(): void {
    this.lights.clear();
    if (!worldLight.place) return;
    this.trees.relight();
    for (const id of this.hurt.keys()) this.dirty.add(id);
    for (const k of this.patches.keys()) this.stale.add(k);
  }

  // ------------------------------------------------------------------------------------- what one sees happen
  event(e: BreakEvent): void {
    const d = this.d;
    if (!d) return;
    if (e.t === 'break') {
      const th = d.plan.thing(e.i);
      if (!th) return;
      const hit: Hit = { k: e.k, p: new Vector3(e.p.x, e.p.y, e.p.z), d: new Vector3(e.d.x, e.d.y, e.d.z) };
      if (th.kind === 'object') this.pieces.event(e);
      else if (th.kind === 'tree') this.trees.crush(th);
      else if (th.kind === 'line') {
        this.ropes.snap(th, hit.p, d.world, false);
        this.fx.onSound?.('rope', hit.p, 1);
      } else this.breakBox(th, e.c ? unpackCells(e.c) : null, hit);
    } else if (e.t === 'moved') {
      const th = d.plan.thing(e.i);
      if (th?.kind === 'tree') this.trees.fell(th, e.to, false);
      else this.pieces.event(e);
    } else if (e.t === 'crack') {
      const th = d.plan.thing(e.i);
      if (th) this.crack(th, unpackCells(e.c), new Vector3(e.p.x, e.p.y, e.p.z), e.k);
    } else if (e.t === 'burst') {
      this.burst(e.k, new Vector3(e.pos.x, e.pos.y, e.pos.z));
      this.pieces.event(e);
    }
  }

  private breakBox(th: Thing, cells: number[] | null, hit: Hit): void {
    const h = this.hurtOf(th), n = th.nu * th.nv, w = AX[th.thin], i = th.boxes[0]!, b = this.o.map.boxes[i]!;
    const fresh = (cells ?? [...Array(n).keys()]).filter((c) => !h.drawn?.[c]);
    if (!fresh.length) return;
    // which way each cell was pushed, and soot on the side the blast came from
    if (n > 1 && th.kind !== 'post') {
      const push = (h.traces.push ??= new Int8Array(n)), mid = (th.min[w] + th.max[w]) / 2, side = hit.k === 'blast' ? Math.sign(mid - hit.p[w]) : Math.sign(hit.d[w]);
      for (const c of fresh) push[c] = side;
      if (hit.k === 'blast') {
        const s = h.traces.soot, near = Math.max(0, 1 - this.gap(th, hit.p) / 3.5) * 0.75;
        s[side > 0 ? 0 : 1] = Math.max(s[side > 0 ? 0 : 1], near);
        s[side > 0 ? 1 : 0] = Math.max(s[side > 0 ? 1 : 0], near * 0.25);
      }
    }
    const vis = b.vis === 'invisible' ? 'rail' : SIDE_OF[b.vis] ?? b.vis, size = this.cellSize(th);
    let slabs = 0;
    for (const p of groups(th, fresh)) {
      const box = cellBox(th, p.u0, p.v0, p.u1, p.v1), area = (p.u1 - p.u0 + 1) * (p.v1 - p.v0 + 1) * size;
      // what falls or is torn out comes away in one piece, as long as there is room for more of them
      const whole = th.mat !== 'glass' && th.mat !== 'railing' && th.mat !== 'wire' && b.vis !== 'invisible' && this.away(box) < (this.mobile ? 30 : 60);
      if (whole && slabs < (this.mobile ? 2 : 4) && this.slabs.room > 0 && (hit.k === 'fall' || (hit.k === 'blast' && rnd(p.u0, p.v0, th.id) < 0.45 && area > 0.2))) {
        slabs++;
        this.comeAway(th, p, vis, b, hit);
        if (hit.k === 'blast') this.fx.shatter(th, vis, box, area, hit, this.cam, b.tint, 0.5);
        continue;
      }
      if (hit.k === 'fall') this.fallDown(th, box, vis, area, b, hit);
      else this.fx.shatter(th, vis, box, area, hit, this.cam, b.tint);
    }
  }

  private cellSize(th: Thing): number {
    const [u, v] = PLANE[th.thin];
    return ((th.max[u] - th.min[u]) / th.nu) * ((th.max[v] - th.min[v]) / th.nv);
  }

  private gap(b: Aabb, p: Vector3): number {
    return Math.hypot(Math.max(b.min.x - p.x, 0, p.x - b.max.x), Math.max(b.min.y - p.y, 0, p.y - b.max.y), Math.max(b.min.z - p.z, 0, p.z - b.max.z));
  }

  /** Falls without a piece of its own: crumbs at once, dust and debris where it lands. */
  private fallDown(th: Thing, b: Aabb, vis: string, area: number, box: MapBox, hit: Hit): void {
    const m = middle(b), floor = this.d!.world.groundHeight(m.x, m.z, b.min.y + 0.05, 40, 0.1) ?? b.min.y, h = Math.max(0, b.min.y - floor), t = Math.sqrt((2 * h) / 21);
    this.fx.shatter(th, vis, b, area, hit, this.cam, box.tint, 0.5);
    if (h < 0.4 || th.mat === 'glass') return;
    this.falls.push({ b, until: this.clock + t + 0.2 });
    const s = SHATTER[th.mat];
    this.later.push({ at: this.clock + t, run: () => {
      this.fx.thud(new Vector3(m.x, floor, m.z), s.dust, Math.min(1.2, area * s.dusty * 0.5));
      this.fx.onSound?.(s.sound, new Vector3(m.x, floor, m.z), Math.min(1, area / 2));
    } });
  }

  /** A piece of wall or floor on its way. */
  private comeAway(th: Thing, g: Group, vis: string, box: MapBox, hit: Hit): void {
    const bag = new Bag(), at = new Vector3(...this.shell.piece(th, g.u0, g.v0, g.u1, g.v1, Math.max(1.3, this.detail(th)), bag)), b = cellBox(th, g.u0, g.v0, g.u1, g.v1), s = SHATTER[th.mat];
    const half: [number, number, number] = [(b.max.x - b.min.x) / 2, (b.max.y - b.min.y) / 2, (b.max.z - b.min.z) / 2], r = Math.random, area = this.cellSize(th) * (g.u1 - g.u0 + 1) * (g.v1 - g.v0 + 1);
    const v = new Vector3((r() - 0.5) * 0.8, 0, (r() - 0.5) * 0.8);
    // walls tip over their foot, the way they were pushed or whichever way they lean
    const out = new Vector3(th.thin === 0 ? 1 : 0, 0, th.thin === 2 ? 1 : 0), lean = r() < 0.5 ? -1 : 1;
    let axis = new Vector3(r() - 0.5, (r() - 0.5) * 0.4, r() - 0.5), w = 0.6 + r() * 1.6;
    if (hit.k === 'blast') {
      const away = at.subtract(hit.p), len = Math.max(0.4, away.length()), sp = Math.min(9, 7.5 / Math.sqrt(len)) * (0.6 + r() * 0.5);
      v.copyFrom(away.scale(sp / len)).addInPlaceFromFloats(0, 1.2 + r() * 1.6, 0);
      w = 2 + r() * 4;
    } else if (th.thin !== 1) {
      v.addInPlace(out.scale(lean * (0.5 + r() * 0.7)));
      axis = Vector3.Cross(new Vector3(0, 1, 0), out.scale(lean));
      w = 0.9 + r();
    }
    const brittle = th.mat === 'plaster' ? 0.9 : th.p.style === 'crumble' ? 0.75 : th.p.style === 'splinter' ? 0.35 : 0;
    this.slabs.add(this.meshes(bag, at), at, {
      v, axis: axis.normalize(), w, half, thin: th.thin, brittle,
      onHit: (p, speed, burst) => {
        const k = Math.min(1.2, (area * s.dusty + 0.1) * Math.min(1.4, speed / 6));
        this.fx.thud(p, s.dust, k);
        this.fx.onSound?.(s.sound, p, Math.min(1, area * 0.8 * Math.min(1.5, speed / 5)));
        if (burst) this.fx.shatter(th, vis, { min: { x: p.x - half[0], y: p.y + 0.05, z: p.z - half[2] }, max: { x: p.x + half[0], y: p.y + 0.4, z: p.z + half[2] } }, area, { k: 'fall', p, d: new Vector3(0, 1, 0) }, this.cam, box.tint, 0.9);
      },
    });
    this.falls.push({ b, until: this.clock + 1.2 });
    if (hit.k === 'fall') this.fx.dust(b, at, s.dust, Math.min(0.7, area * s.dusty * 0.5), hit, this.away(b));
  }

  /** Seconds until what makes up this heap has come down. */
  private arrival(r: Rubble): number {
    let w = 0;
    for (const f of this.falls)
      if (f.b.min.x < r.max.x + 0.6 && f.b.max.x > r.min.x - 0.6 && f.b.min.z < r.max.z + 0.6 && f.b.max.z > r.min.z - 0.6 && f.b.max.y > r.min.y) w = Math.max(w, Math.sqrt((2 * Math.max(0, f.b.min.y - r.min.y)) / 21));
    return Math.min(1.4, w);
  }

  /** Cracks announce what gives way next: rays in glass, a branching net in masonry. */
  private crack(th: Thing, cells: number[], p: Vector3, k: BreakCause): void {
    if (th.id >= this.d!.plan.pieceBase || this.o.map.boxes[th.boxes[0]!]!.vis === 'invisible' || !BRITTLE.has(th.mat)) return;
    const size = Math.sqrt(this.cellSize(th)), r = Math.random;
    if (th.mat === 'glass') {
      // a bullet leaves its own mark where it went through (`passed`)
      if (k === 'shot') return;
      const [u, v] = onPart(th, p);
      if (!this.marks.add(th, { u, v, size: Math.min(2, size * 1.5), a: r() * 6.283, pic: r() < 0.5 ? 0 : 1, high: true })) return;
    } else {
      let any = false;
      for (const c of cells.slice(0, 8)) {
        const [u, v] = onPart(th, middle(cellBox(th, c % th.nu, Math.floor(c / th.nu))));
        for (const [high, f] of [[true, th.thin * 2], [false, th.thin * 2 + 1]] as const)
          if (this.o.renderer.faceSeen(th.boxes[0]!, f)) any = this.marks.add(th, { u: u + (r() - 0.5) * size * 0.4, v: v + (r() - 0.5) * size * 0.4, size: size * (1.5 + r() * 0.6), a: r() * 6.283, pic: r() < 0.5 ? 2 : 3, high }) || any;
      }
      if (!any) return;
    }
    this.mark(th.id);
  }

  /** Shows the marks of a part anew: at once if it is whole, with its next picture otherwise. */
  private mark(id: number): void {
    if (this.hurt.has(id)) this.dirty.add(id);
    else this.marks.draw(id, null);
  }

  /** A bullet on its way: every pane it went through and that still stands gets a hole. */
  passed(o: { x: number; y: number; z: number }, e: { x: number; y: number; z: number }): void {
    const d = this.d;
    if (!d) return;
    const dir = { x: e.x - o.x, y: e.y - o.y, z: e.z - o.z }, len = Math.hypot(dir.x, dir.y, dir.z);
    if (len < 0.05) return;
    dir.x /= len;
    dir.y /= len;
    dir.z /= len;
    seen.length = 0;
    d.world.raycast(o, dir, len, 3, seen);
    for (const s of seen) {
      if (s.t > len) continue;
      const th = d.thingOf(s.box);
      if (!th || th.mat !== 'glass' || th.id >= d.plan.pieceBase) continue;
      const at = new Vector3(o.x + dir.x * s.t, o.y + dir.y * s.t, o.z + dir.z * s.t), [u, v] = onPart(th, at), first = !this.marks.has(th.id);
      // the first one runs far, the next find the pane cracked already
      if (this.marks.add(th, { u, v, size: (first ? 0.75 : 0.34) + Math.random() * 0.3, a: Math.random() * 6.283, pic: Math.random() < 0.5 ? 0 : 1, high: true })) this.mark(th.id);
      this.fx.chips(at, dir, this.away(th));
    }
  }

  private burst(k: string, at: Vector3): void {
    const [size, fire] = BOOM[k] ?? [1.2, 1];
    this.o.blasts.explode(at, WHITE, size, fire);
  }

  // ------------------------------------------------------------------------------------ warm up
  private primed: Mesh[] = [];
  /** One tiny part of every kind out of sight, so that no shader has to be built at the first shot. */
  private prime(): void {
    const { map, renderer, mats, scene } = this.o, seen = new Set<string>(), sheets = new Set<string>();
    for (const b of map.boxes) {
      if (b.noCollide || b.vis === 'invisible' || b.far) continue;
      for (const v of [b.vis, SIDE_OF[b.vis], ...Object.values(b.faces ?? {})]) if (v) seen.add(v);
      const of = materialOf(b, Math.min(b.max.x - b.min.x, b.max.y - b.min.y, b.max.z - b.min.z));
      if (of === 'sheet' || of === 'steel') sheets.add(b.vis);
    }
    const make = (kind: string, vis: string, still = true, lit = false) => {
      const c = newChunk(`${kind}|${vis}`, vis);
      for (const [x, y] of [[0, 0], [0.01, 0], [0, 0.01]] as const) {
        c.pos.push(x, HIDDEN_Y + y, 0);
        c.nrm.push(0, 0, 1);
        c.uv.push(x, y);
        c.col.push(1, 1, 1);
        c.edge.push(0, 0, 0, 0);
        c.face.push(0, 0);
        c.lm.push(0, 0);
      }
      c.idx.push(0, 1, 2);
      const m = new Mesh('prime', scene);
      uploadChunk(scene, m, c, lit, kind !== 'core');
      if (worldLight.place && still) this.light(m, c);
      m.material = mats.get(vis);
      m.isPickable = false;
      m.receiveShadows = this.o.q.shadows > 0;
      m.parent = renderer.root;
      this.primed.push(m);
    };
    // terrain maps light what moves in another way than what stands
    const ways = worldLight.place ? [true, false] : [true];
    for (const v of seen) for (const w of ways) make('skin', v, w);
    // what still stands of a broken wall keeps its place in the light picture
    if (renderer.light) for (const v of seen) make('skin', v, true, true);
    for (const v of ['core_concrete', 'core_plaster', 'core_wood', 'core_steel', 'core_glass', 'brick', 'prop_rust', 'steel_dark']) for (const w of ways) make('core', v, w);
    this.primed.push(this.marks.prime(), ...this.heaps.prime(sheets), ...this.pieces.prime(), ...(renderer.library?.crumbs() ?? []));
    for (const m of this.primed) m.setEnabled(false);
    this.trees.prime();
  }
}

const AROUND = [[0.5, 0, 0], [-0.5, 0, 0], [0, 0, 0.5], [0, 0, -0.5], [0, 0.5, 0], [0, -0.5, 0]] as const;

/** Size and share of fire of each kind of explosion (blasts.ts: 1 is a hand grenade). */
const BOOM: Record<string, [number, number]> = { grenade40: [1.05, 0.9], rocket: [1.6, 1.3], charge: [1.8, 1], barrel: [1.6, 2.2], cylinder: [1.45, 1.6], tank: [2.7, 3], vehicle: [2, 2.4], frag: [1, 1] };
const WHITE = { r: 1, g: 1, b: 1 } as never;

interface Group {
  u0: number;
  v0: number;
  u1: number;
  v1: number;
}
/** Broken cells in rectangles of up to about a metre, of uneven size. */
function groups(th: Thing, cells: readonly number[]): Group[] {
  const [u, v] = PLANE[th.thin], du = (th.max[u] - th.min[u]) / th.nu, dv = (th.max[v] - th.min[v]) / th.nv, open = new Set(cells), out: Group[] = [];
  for (const c of cells) {
    if (!open.has(c)) continue;
    const u0 = c % th.nu, v0 = Math.floor(c / th.nu), big = 0.8 + rnd(u0, v0, th.id) * 0.9, mu = Math.max(1, Math.round(big / du)), mv = Math.max(1, Math.round((big * (0.7 + rnd(v0, u0, th.id) * 0.8)) / dv));
    let u1 = u0, v1 = v0;
    while (u1 + 1 < th.nu && u1 - u0 + 1 < mu && open.has(v0 * th.nu + u1 + 1)) u1++;
    grow: while (v1 + 1 < th.nv && v1 - v0 + 1 < mv) {
      for (let x = u0; x <= u1; x++) if (!open.has((v1 + 1) * th.nu + x)) break grow;
      v1++;
    }
    for (let y = v0; y <= v1; y++) for (let x = u0; x <= u1; x++) open.delete(y * th.nu + x);
    out.push({ u0, v0, u1, v1 });
  }
  return out;
}
