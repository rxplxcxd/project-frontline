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
import type { MapDef } from '@frontline/game-core';

/**
 * Havok is used for cosmetic physics only (ragdolls, loose props, casings).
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

/** Side of a physics cell on large maps and how far cells reach around the camera. */
const CELL = 32;
const REACH = 40;
/** Boxes handed to Havok per frame while a cell is being built. */
const PER_FRAME = 140;

interface Cell {
  body: PhysicsBody | null;
  shapes: PhysicsShape[];
  container: PhysicsShapeContainer | null;
  todo: number[];
  x: number;
  z: number;
}

/**
 * What loose props and ragdolls land on: the map's collision boxes and, on terrain maps, the
 * ground. Small maps are one body. Large ones are built in cells around the camera, because
 * Havok's compound shapes get very slow to assemble beyond some ten thousand boxes and nobody
 * sees a ragdoll half an island away.
 */
export class StaticWorld {
  private index = new Map<string, number[]>();
  private live = new Map<string, Cell>();
  private readonly tiled: boolean;

  constructor(private scene: Scene, private map: MapDef) {
    this.tiled = !!map.terrain;
    if (!this.tiled) {
      const c: Cell = { body: null, shapes: [], container: null, todo: map.boxes.map((_, i) => i), x: 0, z: 0 };
      this.live.set('all', c);
      this.fill(c, Infinity);
      return;
    }
    map.boxes.forEach((b, i) => {
      if (b.noCollide) return;
      for (let x = Math.floor(b.min.x / CELL); x <= Math.floor(b.max.x / CELL); x++)
        for (let z = Math.floor(b.min.z / CELL); z <= Math.floor(b.max.z / CELL); z++) {
          const k = `${x},${z}`, l = this.index.get(k);
          if (l) l.push(i);
          else this.index.set(k, [i]);
        }
    });
  }

  /** True where a body would find ground to land on. */
  ready(x: number, z: number): boolean {
    return !this.tiled || !!this.live.get(`${Math.floor(x / CELL)},${Math.floor(z / CELL)}`)?.body;
  }

  update(cam: Vector3): void {
    if (!this.tiled) return;
    let open: Cell | null = null;
    for (const [k, c] of this.live) {
      const d = this.away(c, cam);
      if (d > REACH * 1.6) {
        this.free(c);
        this.live.delete(k);
      } else if (!c.body && (!open || d < this.away(open, cam))) open = c;
    }
    if (open) {
      this.fill(open, PER_FRAME);
      return;
    }
    let best: Cell | null = null, bd = REACH;
    for (let x = Math.floor((cam.x - REACH) / CELL); x <= Math.floor((cam.x + REACH) / CELL); x++)
      for (let z = Math.floor((cam.z - REACH) / CELL); z <= Math.floor((cam.z + REACH) / CELL); z++) {
        const k = `${x},${z}`;
        if (this.live.has(k)) continue;
        const c: Cell = { body: null, shapes: [], container: null, todo: [], x, z }, d = this.away(c, cam);
        if (d < bd) (bd = d), (best = c);
      }
    if (!best) return;
    best.todo = [...(this.index.get(`${best.x},${best.z}`) ?? [])];
    this.live.set(`${best.x},${best.z}`, best);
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
    const x0 = this.tiled ? c.x * CELL : -Infinity, z0 = this.tiled ? c.z * CELL : -Infinity, x1 = x0 + CELL, z1 = z0 + CELL;
    for (let n = 0; n < count && c.todo.length; n++) {
      const b = map.boxes[c.todo.pop()!]!;
      if (b.noCollide) continue;
      // cut at the cell's edges, so no box is handed over twice
      const ax = this.tiled ? Math.max(b.min.x, x0) : b.min.x, bx = this.tiled ? Math.min(b.max.x, x1) : b.max.x;
      const az = this.tiled ? Math.max(b.min.z, z0) : b.min.z, bz = this.tiled ? Math.min(b.max.z, z1) : b.max.z;
      const ext = new Vector3(bx - ax, b.max.y - b.min.y, bz - az);
      if (ext.x < 0.02 || ext.y < 0.02 || ext.z < 0.02) continue;
      add(new PhysicsShapeBox(new Vector3((ax + bx) / 2, (b.min.y + b.max.y) / 2, (az + bz) / 2), Quaternion.Identity(), ext, scene));
    }
    if (c.todo.length) return;
    if (this.tiled) add(this.ground(x0, z0));
    // sea floor catcher so nothing falls forever
    const mx = this.tiled ? x0 + CELL / 2 : 0, mz = this.tiled ? z0 + CELL / 2 : 0, w = this.tiled ? CELL : 600;
    add(new PhysicsShapeBox(new Vector3(mx, map.waterY - 3, mz), Quaternion.Identity(), new Vector3(w, 1, w), scene));
    c.body = new PhysicsBody(new TransformNode('staticWorld', scene), PhysicsMotionType.STATIC, false, scene);
    c.body.shape = box;
  }

  /** The terrain of one cell as a triangle mesh, a point every two metres. */
  private ground(x0: number, z0: number): PhysicsShape {
    const n = 16, step = CELL / n, pos: number[] = [], idx: number[] = [], t = this.map.terrain!;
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

  dispose(): void {
    for (const c of this.live.values()) this.free(c);
    this.live.clear();
    this.index.clear();
  }
}
