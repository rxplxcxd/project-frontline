/**
 * What one sees of Salvage besides the things on the ground (royaleView.ts): safes against the walls, and the boats that wait where one
 * can leave. Rules: game-core/raid.ts. The models are found ones (blender/generators/salvage_found.py).
 */
import { Color3, TransformNode, Vector3, type InstancedMesh, type Vector4 } from '../babylon';
import { RAID, vdist2d, type CollisionWorld, type Raid, type Vec3, type Way } from '@frontline/game-core';
import type { Templates } from '../assets';
import type { RoyaleView } from './royaleView';

/** Boats are drawn as far as one looks along a beach (m); safes only in the house. */
const FAR = 650, NEAR = 45;
/** The cutter comes in and goes out over so many metres, in so many seconds. */
const RUN = 240, COMES = 26;
/** How it lies while it waits: turned so far from the open sea (rad). */
const SIDE = 1.15;

interface Boat {
  way: Way;
  node: TransformNode;
  parts: InstancedMesh[];
  /** Where it lies, afloat. */
  berth: Vector3;
  /** To the open sea. */
  out: Vector3;
  puff: number;
  /** On its way with whoever plays, so long (s); -1: it waits. */
  gone: number;
}
interface Box {
  node: TransformNode;
  parts: InstancedMesh[];
  open: boolean;
}

export class SalvageView {
  private readonly boats: Boat[] = [];
  private readonly boxes = new Map<number, Box>();
  private clock = 0;
  /** Green smoke where a boat waits: the sign from afar. */
  smoke: (at: Vector3, c: Color3) => void = () => {};

  constructor(private readonly raid: Raid, private readonly things: RoyaleView, private readonly tpl: Templates, private readonly world: CollisionWorld) {
    for (const way of raid.ways) {
      const node = new TransformNode('sv_boat', things.root.getScene()), out = new Vector3(Math.sin(way.yaw), 0, Math.cos(way.yaw));
      node.parent = things.root;
      const berth = this.berth(way.at, out, way.kind === 'ferry' ? 1.3 : 1);
      this.boats.push({ way, node, parts: [], berth, out, puff: 0, gone: -1 });
    }
  }

  /** The first place off the shore with water enough under the keel. */
  private berth(at: Vec3, out: Vector3, deep: number): Vector3 {
    const t = this.world.terrain!;
    for (let d = 3; d < 90; d += 1.5) {
      const x = at.x + out.x * d, z = at.z + out.z * d, w = t.waterAt(x, z);
      if (w - t.heightAt(x, z) > deep) return new Vector3(x + out.x * 1.5, w, z + out.z * 1.5);
    }
    return new Vector3(at.x + out.x * 40, t.waterAt(at.x + out.x * 40, at.z + out.z * 40), at.z + out.z * 40);
  }

  /** How far out it still is (0: it lies there), or null when it is not to be seen. */
  private off(w: Way): number | null {
    if (w.kind !== 'ferry') return 0;
    const now = this.raid.time;
    for (const t of RAID.ferry) {
      if (now > t - COMES && now < t) return RUN * ((t - now) / COMES) ** 2;
      if (now >= t && now <= t + RAID.lies) return 0;
      if (now > t + RAID.lies && now < t + RAID.lies + COMES) return RUN * ((now - t - RAID.lies) / COMES) ** 2;
    }
    return null;
  }
  /** It casts off, with whoever plays on board. */
  cast(id: number): void {
    const b = this.boats[id];
    if (b && b.gone < 0) b.gone = 0;
  }
  /** Where one stands on the boat that takes one away, and which way the shore is. */
  aboard(id: number): { at: Vector3; yaw: number; roll: number } | null {
    const b = this.boats[id];
    if (!b?.parts.length || b.gone < 0) return null;
    const ship = b.way.kind === 'ferry', p = b.node.position;
    // (in the bow, so that boat and wake lie between one and the shore)
    return { at: new Vector3(p.x + b.out.x * (ship ? 0.2 : 1.5), p.y + (ship ? 3.3 : 2.0), p.z + b.out.z * (ship ? 0.2 : 1.5)), yaw: b.way.yaw + Math.PI, roll: b.node.rotation.z };
  }
  /** Where a boat is in this picture, and how hard its engine works (0..1); null: out of sight. */
  engine(id: number): { at: Vector3; k: number } | null {
    const b = this.boats[id], off = b && this.off(b.way);
    return !b || off === null || off === undefined ? null : { at: b.node.position, k: off > 0 || b.gone >= 0 ? 1 : 0.35 };
  }

  update(dt: number, eye: Vector3): void {
    this.clock += dt;
    for (const b of this.boats) {
      if (b.gone >= 0) b.gone += dt;
      const off = b.gone >= 0 ? (b.gone < 5 ? 0.8 * b.gone * b.gone : 20 + 8 * (b.gone - 5)) : this.off(b.way), on = off !== null && (b.berth.x - eye.x) ** 2 + (b.berth.z - eye.z) ** 2 < FAR * FAR;
      if (!on) {
        for (const p of b.parts) p.dispose();
        b.parts.length = 0;
        continue;
      }
      const ship = b.way.kind === 'ferry';
      if (!b.parts.length) b.parts.push(...this.things.copies(this.tpl.props.get(ship ? 'sv_ship' : 'sv_boat'), b.node, this.things.light(b.berth)));
      const s = this.clock * (ship ? 0.7 : 1.1) + b.way.id * 2, high = ship ? 0.07 : 0.05, leaving = b.gone >= 0 || this.raid.time > (RAID.ferry.find((t) => this.raid.time < t + RAID.lies + COMES) ?? 0) + RAID.lies;
      b.node.position.set(b.berth.x + b.out.x * off, b.berth.y + Math.sin(s) * high, b.berth.z + b.out.z * off);
      // broadside to the shore while it waits, its bow to the sea when it goes
      const yaw = b.way.yaw + (leaving ? SIDE * Math.max(0, 1 - off / 18) : off > 0 ? Math.PI : ship ? SIDE + (Math.PI - SIDE) * Math.max(0, 1 - this.lain(b.way) / 9) : SIDE);
      b.node.rotation.set(Math.sin(s * 0.83 + 1) * (ship ? 0.014 : 0.03) - (off > 1 ? 0.04 : 0), yaw + Math.sin(s * 0.31) * 0.03, Math.sin(s * 0.67) * (ship ? 0.025 : 0.045));
      this.things.lit(b.parts, b.node.position);
      // (the water throws back what the sky gives; the light of a place knows only the sky)
      for (const p of b.parts) for (const v of [p.instancedBuffers?.wlI0 as Vector4 | undefined]) if (v) (v.x *= 1.9), (v.y *= 1.9), (v.z *= 2);
      if (off < 1 && b.gone < 0 && (b.puff -= dt) <= 0) {
        b.puff = 0.3;
        // a few steps beside where one waits, so that it does not stand between one and the boat
        const a = b.way.at, x = a.x - b.out.z * 5.5, z = a.z + b.out.x * 5.5;
        this.smoke(new Vector3(x, Math.max(a.y - 1, this.world.terrain!.heightAt(x, z)) + 0.15, z), b.way.kind === 'paid' ? new Color3(1, 0.78, 0.2) : new Color3(0.2, 0.95, 0.42));
      }
    }
    for (const s of this.raid.safes) {
      const near = vdist2d(s.pos, eye) < NEAR && Math.abs(s.pos.y - eye.y) < 12;
      let b = this.boxes.get(s.id);
      if (b && (!near || b.open !== s.open)) {
        for (const p of b.parts) p.dispose();
        b.node.dispose();
        this.boxes.delete(s.id);
        b = undefined;
      }
      if (!near || b) continue;
      const node = new TransformNode('sv_safe', this.things.root.getScene()), at = new Vector3(s.pos.x, s.pos.y + 0.4, s.pos.z);
      node.parent = this.things.root;
      node.position.set(s.pos.x, s.pos.y, s.pos.z);
      node.rotation.y = s.yaw;
      const parts = this.things.copies(this.tpl.props.get(s.open ? 'sv_safe_open' : 'sv_safe'), node, this.things.light(at));
      this.things.lit(parts, at);
      this.boxes.set(s.id, { node, parts, open: s.open });
    }
  }
  /** How long the cutter has been lying there (s). */
  private lain(w: Way): number {
    const t = w.kind === 'ferry' ? RAID.ferry.find((x) => this.raid.time >= x && this.raid.time <= x + RAID.lies) : undefined;
    return t === undefined ? 99 : this.raid.time - t;
  }

  dispose(): void {
    for (const b of this.boats) {
      for (const p of b.parts) p.dispose();
      b.node.dispose();
    }
    for (const b of this.boxes.values()) {
      for (const p of b.parts) p.dispose();
      b.node.dispose();
    }
    this.boats.length = 0;
    this.boxes.clear();
  }
}
