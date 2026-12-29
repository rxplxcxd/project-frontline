import {
  HavokPlugin,
  Mesh,
  PhysicsBody,
  PhysicsMotionType,
  PhysicsShapeBox,
  PhysicsShapeContainer,
  PhysicsShapeMesh,
  Quaternion,
  TransformNode,
  Vector3,
  VertexData,
  type PhysicsShape,
  type Scene,
} from './babylon';
import HavokPhysics from '@babylonjs/havok';
import havokWasmUrl from '@babylonjs/havok/lib/esm/HavokPhysics.wasm?url';
import { isTerrain, type Aabb, type Box, type CollisionWorld, type MapDef, type Mover } from '@frontline/game-core';

/**
 * Havok is used for cosmetic physics only (ragdolls). What breaks and flies about is worked out by
 * the shared destruction system and shown by engine/wreck.
 * Gameplay movement/hit detection stays in the deterministic shared simulation so
 * client, server and bots agree exactly.
 */
export async function initPhysics(scene: Scene): Promise<HavokPlugin | null> {
  try {
    const hk = await HavokPhysics({ locateFile: () => havokWasmUrl });
    const plugin = new HavokPlugin(true, hk);
    scene.enablePhysics(new Vector3(0, -9.81, 0), plugin);
    // a missing scene component must degrade to "no cosmetic physics", never break boot
    if (!scene.getPhysicsEngine()) throw new Error('physics engine component not registered');
    return plugin;
  } catch (e) {
    console.warn('[physics] Havok unavailable, cosmetic physics disabled', e);
    return null;
  }
}

/** Side of a physics cell, and how far cells reach around the camera: on the island, on an arena. */
const CELL = 32;
const REACH = [40, 95] as const;
/** Boxes handed to Havok per frame while a cell is being built. */
const PER_FRAME = 140;
/** A cell is built anew this long after the last change in it (ms). */
const REST = 600;

interface Cell {
  body: PhysicsBody | null;
  shapes: PhysicsShape[];
  container: PhysicsShapeContainer | null;
  todo: Box[];
  x: number;
  z: number;
  /** When something in it last broke; 0: up to date. */
  stale: number;
}

/**
 * What ragdolls land on: the solid parts of the running match, holes and heaps of debris included,
 * and on terrain maps the ground. Built in cells around the camera, because Havok's compound shapes
 * get very slow to assemble beyond some ten thousand boxes and nobody sees a ragdoll half an island
 * away. A cell in which something broke is built again and swapped in.
 */
export class StaticWorld {
  private readonly live = new Map<string, Cell>();
  private job: Cell | null = null;
  private readonly parts = new Map<Mover, MovingBody>();
  private readonly reach: number;

  constructor(private scene: Scene, private map: MapDef, private world: CollisionWorld) {
    this.reach = REACH[map.terrain ? 0 : 1];
  }

  /** The match's own world. */
  setWorld(w: CollisionWorld): void {
    if (w === this.world) return;
    this.world = w;
    this.clearParts();
    for (const c of this.live.values()) c.stale = 1;
    if (this.job) this.job.stale = 1;
  }

  /** Something solid changed here. */
  changed(a: Aabb): void {
    const now = performance.now();
    for (const c of this.job ? [...this.live.values(), this.job] : this.live.values()) if (a.min.x < (c.x + 1) * CELL && a.max.x > c.x * CELL && a.min.z < (c.z + 1) * CELL && a.max.z > c.z * CELL) c.stale = now;
  }

  /** True where a body would find ground to land on. */
  ready(x: number, z: number): boolean {
    return !!this.live.get(`${Math.floor(x / CELL)},${Math.floor(z / CELL)}`)?.body;
  }

  update(cam: Vector3): void {
    for (const m of this.world.movers) {
      let b = this.parts.get(m);
      if (!b && m.shown) this.parts.set(m, (b = new MovingBody(this.scene, m)));
      b?.update();
    }
    if (this.job) {
      const c = this.job, k = `${c.x},${c.z}`;
      this.fill(c, PER_FRAME);
      if (!c.body) return;
      const old = this.live.get(k);
      if (old) this.free(old);
      this.live.set(k, c);
      this.job = null;
      return;
    }
    const now = performance.now(), R = this.reach;
    let best: Cell | null = null, bd = R;
    for (const [k, c] of this.live) {
      const d = this.away(c, cam);
      if (d > R * 1.6) {
        this.free(c);
        this.live.delete(k);
      } else if (c.stale && now - c.stale > REST && d < bd) (bd = d), (best = c);
    }
    for (let x = Math.floor((cam.x - R) / CELL); x <= Math.floor((cam.x + R) / CELL); x++)
      for (let z = Math.floor((cam.z - R) / CELL); z <= Math.floor((cam.z + R) / CELL); z++) {
        if (this.live.has(`${x},${z}`)) continue;
        const c: Cell = { body: null, shapes: [], container: null, todo: [], x, z, stale: 0 }, d = this.away(c, cam);
        if (d < bd) (bd = d), (best = c);
      }
    if (!best) return;
    const { x, z } = best;
    this.job = { body: null, shapes: [], container: null, todo: this.world.query(x * CELL, -500, z * CELL, (x + 1) * CELL, 2000, (z + 1) * CELL, []).filter((b) => b.mover === undefined), x, z, stale: 0 };
  }

  private away(c: Cell, p: Vector3): number {
    const x = c.x * CELL, z = c.z * CELL;
    return Math.hypot(Math.max(x - p.x, 0, p.x - x - CELL), Math.max(z - p.z, 0, p.z - z - CELL));
  }

  private fill(c: Cell, count: number): void {
    const { scene, map } = this;
    const box = (c.container ??= new PhysicsShapeContainer(scene));
    const add = (s: PhysicsShape) => {
      s.material = { friction: 0.7, restitution: 0.15 };
      box.addChild(s);
      c.shapes.push(s);
    };
    const x0 = c.x * CELL, z0 = c.z * CELL, x1 = x0 + CELL, z1 = z0 + CELL;
    for (let n = 0; n < count && c.todo.length; n++) {
      const b = c.todo.pop()!;
      if (isTerrain(b)) continue;
      // cut at the cell's edges, so no box is handed over twice
      const ax = Math.max(b.min.x, x0), bx = Math.min(b.max.x, x1), az = Math.max(b.min.z, z0), bz = Math.min(b.max.z, z1);
      const ext = new Vector3(bx - ax, b.max.y - b.min.y, bz - az);
      if (ext.x < 0.02 || ext.y < 0.02 || ext.z < 0.02) continue;
      add(new PhysicsShapeBox(new Vector3((ax + bx) / 2, (b.min.y + b.max.y) / 2, (az + bz) / 2), Quaternion.Identity(), ext, scene));
    }
    if (c.todo.length) return;
    if (map.terrain ?? map.ground) add(this.ground(x0, z0));
    // sea floor catcher so nothing falls forever
    add(new PhysicsShapeBox(new Vector3(x0 + CELL / 2, map.waterY - 3, z0 + CELL / 2), Quaternion.Identity(), new Vector3(CELL, 1, CELL), scene));
    c.body = new PhysicsBody(new TransformNode('staticWorld', scene), PhysicsMotionType.STATIC, false, scene);
    c.body.shape = box;
  }

  /** The terrain of one cell as a triangle mesh, a point every two metres. */
  private ground(x0: number, z0: number): PhysicsShape {
    const n = 16, step = CELL / n, pos: number[] = [], idx: number[] = [], t = (this.map.terrain ?? this.map.ground)!;
    for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) pos.push(x0 + i * step, t.floorAt(x0 + i * step, z0 + j * step), z0 + j * step);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const a = j * (n + 1) + i, b = a + 1, c = a + n + 1, d = c + 1;
      idx.push(a, c, b, b, c, d);
    }
    const m = new Mesh('physGround', this.scene), v = new VertexData();
    v.positions = pos;
    v.indices = idx;
    v.applyToMesh(m);
    const s = new PhysicsShapeMesh(m, this.scene);
    m.dispose();
    return s;
  }

  private free(c: Cell): void {
    c.body?.transformNode.dispose();
    c.body?.dispose();
    c.container?.dispose();
    for (const s of c.shapes) s.dispose();
    c.shapes.length = 0;
  }

  private clearParts(): void {
    for (const b of this.parts.values()) b.dispose();
    this.parts.clear();
  }

  dispose(): void {
    this.clearParts();
    for (const c of this.live.values()) this.free(c);
    if (this.job) this.free(this.job);
    this.job = null;
    this.live.clear();
  }
}

/** A wagon, a container on its ropes: whoever falls on it lies on it and goes along, whoever falls before it is pushed. */
class MovingBody {
  private readonly node: TransformNode;
  private readonly body: PhysicsBody;
  private readonly shape: PhysicsShapeContainer;
  private readonly shapes: PhysicsShapeBox[];
  private readonly at = new Vector3();
  private readonly way = new Quaternion();
  private there = false;

  constructor(scene: Scene, private readonly m: Mover) {
    this.node = new TransformNode('movingWorld', scene);
    this.node.rotationQuaternion = new Quaternion();
    this.shape = new PhysicsShapeContainer(scene);
    this.shapes = m.home.map((b) => new PhysicsShapeBox(new Vector3((b.min.x + b.max.x) / 2, (b.min.y + b.max.y) / 2, (b.min.z + b.max.z) / 2), Quaternion.Identity(), new Vector3(b.max.x - b.min.x, b.max.y - b.min.y, b.max.z - b.min.z), scene));
    for (const s of this.shapes) (s.material = { friction: 0.9, restitution: 0.05 }), this.shape.addChild(s);
    this.body = new PhysicsBody(this.node, PhysicsMotionType.ANIMATED, false, scene);
    this.body.shape = this.shape;
  }

  update(): void {
    const m = this.m, p = m.show, far = Math.hypot(p.x - this.at.x, p.y - this.at.y, p.z - this.at.z);
    if (!m.shown && !this.there) return;
    this.at.set(p.x, m.shown ? p.y : -400, p.z);
    Quaternion.RotationYawPitchRollToRef(m.turn < 0 ? Math.PI : m.showAngle, 0, 0, this.way);
    // it goes there and takes along what lies on it, but it does not sweep through the map to where it begins
    if (m.shown && this.there && far < 1.5) this.body.setTargetTransform(this.at, this.way);
    else {
      this.body.disablePreStep = false;
      this.node.position.copyFrom(this.at);
      this.node.rotationQuaternion!.copyFrom(this.way);
      this.body.setLinearVelocity(Vector3.Zero());
      this.node.getScene().onAfterPhysicsObservable.addOnce(() => (this.body.disablePreStep = true));
    }
    this.there = m.shown;
  }

  dispose(): void {
    this.body.dispose();
    this.shape.dispose();
    for (const s of this.shapes) s.dispose();
    this.node.dispose();
  }
}
