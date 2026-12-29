import {
  Color3, Constants, Mesh, Quaternion, StandardMaterial, TransformNode, Vector3, VertexBuffer, VertexData, type Scene,
} from './babylon';
import { smokeRadius, stepProjectile, type CollisionWorld, type Drop, type GearId, type Projectile, type Smoke, type ThrowId, type Vec3 } from '@frontline/game-core';
import type { BakedPart, ItemTemplate } from './assets';
import type { Blasts } from './blasts';
import { CELL, type Puff, type PuffSystem } from './puffs';
import type { QualityProfile } from './quality';

/** Model of each item (weapons/items.glb and bags.glb, blender/generators/items.py and bags.py). */
export const GEAR_MODEL: Record<GearId, string> = {
  frag: 'g_frag', smoke: 'g_smoke', flash: 'g_flash', bandage: 'm_bandage', firstaid: 'm_firstaid', medkit: 'm_medkit', drink: 'm_drink', pills: 'm_pills', plate: 'plate', ammo: 'ammo',
};

/** The top of a dropped pouch (m), and how an item lies on it: half its thickness, turn, tilt, size. */
const TOP = 0.073;
export const LAY: Record<GearId, [half: number, turn: number, tilt: number, size: number]> = {
  frag: [0.036, 0.7, 1.45, 1.25], smoke: [0.03, 0.6, 1.57, 1.25], flash: [0.024, 0.6, 1.57, 1.25], bandage: [0.0225, 0.5, 1.57, 1.4], firstaid: [0.056, 0.35, 1.5, 0.82],
  medkit: [0.024, 0.3, 0, 0.82], drink: [0.029, 0.8, 1.57, 1.25], pills: [0.033, 0.3, 0, 1.35], plate: [0.016, 0.4, 1.53, 0.82], ammo: [0.045, 0.6, 1.57, 0.9],
};
/** What the rules take a grenade for is a ball; how thick it really is where it lies (m). */
const BALL = 0.05, THICK: Record<ThrowId, number> = { frag: 0.033, smoke: 0.029, flash: 0.023 };
/** So long a grenade needs from where the hand let go of it onto its real path (s). */
const JOIN = 0.25;

/** The hand that throws a grenade: whether it still has it, for how long at most (s), and where it was seen in it last. */
export interface Release {
  has: () => boolean;
  wait: number;
  from: Vector3;
}

interface Flying {
  p: Projectile;
  node: TransformNode;
  parts: Mesh[];
  acc: number;
  /** Where it was one step of the rules earlier: pictures come between the steps. */
  was: Vec3;
  spin: Vector3;
  trail: number;
  dead: boolean;
  /** Still in the hand that throws it, and how far beside its path it was when that let go. */
  hand: Release | null;
  beside: Vector3;
  since: number;
  /** How far it has turned over onto its side, and what is left to turn. */
  low: number;
  over: Quaternion | null;
}

interface Cloud {
  s: Smoke;
  puffs: { p: Puff; dx: number; dy: number; dz: number; k: number; w: number; base: number }[];
  can: TransformNode | null;
  parts: Mesh[];
  tone: Color3;
}

interface Pouch {
  node: TransformNode;
  parts: Mesh[];
  from: Vector3 | null;
  to: Vector3;
  t: number;
  vis: boolean;
}

export type GearSound = (key: string, p: Vec3, vol: number, ref: number, maxDist: number) => void;

/**
 * Everything of the item layer that is seen in the world: grenades in flight, smoke clouds, the
 * aiming arc and the pouches of fallen players. Presentation only: the simulation decides where
 * things go off (events), this flies the same path in between.
 */
export class GearFx {
  private flying = new Map<number, Flying>();
  private clouds = new Map<number, Cloud>();
  private pouches = new Map<number, Pouch>();
  private arc: Mesh;
  private arcPos: Float32Array;
  private arcCol: Float32Array;
  private arcT = 0;
  private readonly ARC = 48;
  sound: GearSound = () => {};

  constructor(private scene: Scene, private props: Map<string, BakedPart[]>, private items: Map<string, ItemTemplate>, private q: QualityProfile, private world: CollisionWorld, private puffs: PuffSystem, private blasts: Blasts, private lightAt: (p: Vector3) => Color3) {
    // aiming arc: a ribbon that always faces the camera, with dashes that run along it
    const n = this.ARC;
    this.arc = new Mesh('throwArc', scene);
    this.arcPos = new Float32Array((n * 2 + 4) * 3);
    this.arcCol = new Float32Array((n * 2 + 4) * 4);
    const idx: number[] = [];
    for (let i = 0; i < n - 1; i++) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
    const v = new VertexData();
    v.positions = this.arcPos;
    v.colors = this.arcCol;
    v.indices = idx;
    v.applyToMesh(this.arc, true);
    const m = new StandardMaterial('throwArcMat', scene);
    m.disableLighting = true;
    m.emissiveColor = new Color3(1, 1, 1);
    m.backFaceCulling = false;
    m.disableDepthWrite = true;
    m.alphaMode = Constants.ALPHA_COMBINE;
    m.fogEnabled = false;
    this.arc.material = m;
    this.arc.hasVertexAlpha = true;
    this.arc.alwaysSelectAsActiveMesh = true;
    this.arc.isPickable = false;
    this.arc.alphaIndex = Infinity;
    this.arc.setEnabled(false);
  }

  setWorld(w: CollisionWorld): void {
    this.world = w;
    this.clear();
  }

  private model(name: string, parent: TransformNode, parts = this.props.get(name) ?? []): Mesh[] {
    return parts.map((p) => {
      const c = p.mesh.clone(`gear_${name}`, parent, true) as Mesh;
      c.position.setAll(0);
      c.isPickable = false;
      c.doNotSyncBoundingInfo = false;
      c.setEnabled(true);
      return c;
    });
  }

  private static drop(parts: Mesh[], node: TransformNode | null): void {
    for (const p of parts) p.dispose();
    node?.dispose();
  }

  // ------------------------------------------------------------ grenades
  throw(pid: number, kind: ThrowId, by: string, o: Vec3, v: Vec3, fuse: number, hand: Release | null = null): void {
    if (this.flying.has(pid)) return;
    const node = new TransformNode('nade', this.scene);
    node.position.set(o.x, o.y, o.z);
    node.rotationQuaternion = Quaternion.RotationYawPitchRoll(Math.random() * 6, 0.4, 0);
    // pin and lever stay behind
    const parts = this.model(GEAR_MODEL[kind], node, this.items.get(GEAR_MODEL[kind])?.parts.get('body'));
    if (hand) node.setEnabled(false);
    const sp = Math.hypot(v.x, v.y, v.z);
    this.flying.set(pid, {
      p: { pid, kind, by, pos: { ...o }, vel: { ...v }, fuse, rest: false }, node, parts, acc: 0, was: { ...o }, trail: 0, dead: false, hand, beside: new Vector3(), since: 0, low: 0, over: null,
      spin: new Vector3(v.z, 0, -v.x).normalize().scaleInPlace(Math.min(14, sp * 0.8)).add(new Vector3(0, (Math.random() - 0.5) * 4, 0)),
    });
  }

  boom(pid: number, kind: ThrowId, pos: Vec3): void {
    const f = this.flying.get(pid);
    const at = new Vector3(pos.x, pos.y, pos.z);
    if (kind === 'frag') this.blasts.explode(at, this.lightAt(at.add(new Vector3(0, 0.6, 0))));
    else if (kind === 'flash') this.blasts.stun(at, this.lightAt(at.add(new Vector3(0, 0.6, 0))));
    if (!f) return;
    if (kind === 'smoke') f.dead = true; // the canister stays until its cloud is gone
    else {
      GearFx.drop(f.parts, f.node);
      this.flying.delete(pid);
    }
  }

  /** Live fragmentation grenades (warning marks, minimap). */
  live(): readonly Projectile[] {
    const out: Projectile[] = [];
    for (const f of this.flying.values()) if (!f.dead) out.push(f.p);
    return out;
  }

  private fly(dt: number): void {
    const STEP = 1 / 60;
    for (const [pid, f] of this.flying) {
      f.p.fuse -= dt;
      if (!f.p.rest) {
        f.acc = Math.min(0.25, f.acc + dt);
        while (f.acc >= STEP) {
          f.acc -= STEP;
          Object.assign(f.was, f.p.pos);
          const hit = stepProjectile(this.world, f.p, STEP);
          if (hit > 0.8) {
            f.spin.scaleInPlace(0.55);
            if (hit > 1.6) this.sound('nade_bounce', { ...f.p.pos }, Math.min(1, hit / 9), 2.5, 40);
          }
        }
        const w = f.spin.length();
        if (w > 0.01) f.node.rotationQuaternion = Quaternion.RotationAxis(f.spin.scale(1 / w), w * dt).multiply(f.node.rotationQuaternion!);
        if (f.p.rest) Object.assign(f.was, f.p.pos);
      } else if (f.spin.lengthSquared() > 0) {
        // it lies down: the shortest way until its long axis is level
        f.spin.setAll(0);
        const up = Vector3.Up().rotateByQuaternionToRef(f.node.rotationQuaternion!, new Vector3()), flat = new Vector3(up.x, 0, up.z);
        if (flat.lengthSquared() < 1e-4) flat.set(1, 0, 0);
        f.over = Quaternion.FromUnitVectorsToRef(up.normalize(), flat.normalize(), new Quaternion()).multiply(f.node.rotationQuaternion!);
      }
      if (f.over && f.low < 1) {
        const k = Math.min(1, dt / 0.12 / (1 - f.low));
        f.low = Math.min(1, f.low + dt / 0.12);
        Quaternion.SlerpToRef(f.node.rotationQuaternion!, f.over, k, f.node.rotationQuaternion!);
      }
      const k = f.p.rest ? 1 : f.acc / STEP, a = f.was, b = f.p.pos;
      f.node.position.set(a.x + (b.x - a.x) * k, a.y + (b.y - a.y) * k - f.low * (BALL - THICK[f.p.kind]), a.z + (b.z - a.z) * k);
      if (f.hand && ((f.hand.wait -= dt) <= 0 || !f.hand.has())) {
        f.hand.from.subtractToRef(f.node.position, f.beside);
        f.hand = null;
        f.node.setEnabled(true);
      }
      if (f.hand) continue;
      if (f.beside.lengthSquared() > 0) {
        const k = 1 - Math.min(1, (f.since += dt) / JOIN);
        f.node.position.addInPlace(f.beside.scale(k * k * (3 - 2 * k)));
        if (k <= 0) f.beside.setAll(0);
      }
      if (f.p.kind === 'smoke' && !f.dead) {
        f.trail -= dt;
        if (f.trail <= 0) {
          f.trail = 0.05;
          const c = this.lightAt(f.node.position);
          this.puffs.add({ x: f.p.pos.x, y: f.p.pos.y + 0.04, z: f.p.pos.z, vy: 0.3, life: 0.5, s0: 0.06, s1: 0.3, cell: CELL.wisp, r: 0.7 * c.r, g: 0.7 * c.g, b: 0.68 * c.b, a: 0.35 });
        }
      }
      // an event that never came (left relevance, lost packet): do not leave it lying around
      if (!f.dead && f.p.fuse < -3) {
        GearFx.drop(f.parts, f.node);
        this.flying.delete(pid);
      }
    }
  }

  // ------------------------------------------------------------ smoke
  private syncSmoke(list: readonly Smoke[], time: number, dt: number): void {
    const seen = new Set<number>();
    for (const s of list) {
      seen.add(s.pid);
      let c = this.clouds.get(s.pid);
      if (!c) this.clouds.set(s.pid, (c = this.makeCloud(s)));
      const r = smokeRadius(s, time);
      const age = time - s.start, left = s.until - time;
      const open = Math.min(1, age / 1.9);
      const fade = Math.min(1, Math.max(0, left / 2.8));
      for (const q of c.puffs) {
        const swirl = age * q.w;
        const cs = Math.cos(swirl), sn = Math.sin(swirl);
        const dx = q.dx * cs - q.dz * sn, dz = q.dx * sn + q.dz * cs;
        q.p.x = s.pos.x + dx * r;
        q.p.z = s.pos.z + dz * r;
        q.p.y = s.pos.y + 0.25 + q.dy * r * 0.82 + Math.sin(age * 0.7 + q.k * 9) * 0.12;
        q.p.s0 = Math.max(0.3, r * q.base * (0.85 + 0.15 * Math.sin(age * 0.5 + q.k * 6)));
        q.p.rot += dt * q.w * 1.6;
        q.p.a = Math.min(1, age * 3.5) * (0.35 + 0.65 * fade);
        q.p.erode = (1 - open) * 0.25 + (1 - fade) * 0.62 + q.k * 0.05;
      }
      // the canister keeps blowing while the cloud stands
      if (left > 3 && Math.random() < dt * 9) {
        this.puffs.add({ x: s.pos.x, y: s.pos.y + 0.08, z: s.pos.z, vx: (Math.random() - 0.5) * 1.6, vy: 1.2 + Math.random(), vz: (Math.random() - 0.5) * 1.6, life: 0.9, s0: 0.15, s1: 1.1, cell: CELL.billow, r: c.tone.r, g: c.tone.g, b: c.tone.b, a: 0.6, sun: c.puffs[0]?.p.sun ?? 1, ground: s.pos.y });
      }
    }
    for (const [pid, c] of this.clouds) {
      if (seen.has(pid)) continue;
      for (const q of c.puffs) this.puffs.remove(q.p);
      this.clouds.delete(pid);
      const f = this.flying.get(pid);
      if (f) {
        GearFx.drop(f.parts, f.node);
        this.flying.delete(pid);
      }
    }
  }

  private makeCloud(s: Smoke): Cloud {
    const at = new Vector3(s.pos.x, s.pos.y + 0.8, s.pos.z);
    const sun = this.blasts.open(at);
    const l = this.lightAt(at);
    const tone = new Color3(0.78 * l.r, 0.79 * l.g, 0.78 * l.b);
    const gy = this.world.groundHeight(s.pos.x, s.pos.z, s.pos.y + 0.4, 3) ?? s.pos.y;
    const n = this.q.particles < 8 ? 15 : this.q.particles < 12 ? 22 : 30;
    const out: Cloud = { s, puffs: [], can: null, parts: [], tone };
    for (let i = 0; i < n; i++) {
      // even spread over a dome, dense in the middle
      const k = (i + 0.5) / n, a = i * 2.39996;
      const y = 0.06 + 0.86 * Math.pow(k, 1.15), rad = Math.sqrt(Math.max(0, 1 - y * y)) * (i % 3 === 0 ? 0.42 : 0.74);
      const p = this.puffs.add({
        x: s.pos.x, y: s.pos.y, z: s.pos.z, life: 1e9, s0: 0.3, held: true, cell: [CELL.billow, CELL.cloud, CELL.ragged, CELL.lumps, CELL.ragged + 1][i % 5], r: tone.r, g: tone.g, b: tone.b, a: 0, sun, ground: gy,
      });
      out.puffs.push({ p, dx: Math.cos(a) * rad, dy: y, dz: Math.sin(a) * rad, k: Math.random(), w: (0.05 + Math.random() * 0.07) * (i % 2 ? 1 : 0.6), base: 0.78 + Math.random() * 0.3 });
    }
    return out;
  }

  // ------------------------------------------------------------ pouches
  private syncDrops(list: readonly Drop[], cam: Vector3, dt: number, time: number): void {
    const seen = new Set<number>();
    for (const d of list) {
      seen.add(d.did);
      let q = this.pouches.get(d.did);
      if (!q) {
        const node = new TransformNode('pouch', this.scene);
        node.rotation.y = d.did * 2.4;
        const parts = this.model('pouch', node);
        const [half, turn, tilt, k] = LAY[d.item];
        const top = new TransformNode('pouchItem', this.scene);
        top.parent = node;
        top.position.y = TOP + half * k;
        top.rotation.set(tilt, turn, 0);
        top.scaling.setAll(k);
        parts.push(...this.model(GEAR_MODEL[d.item], top));
        const to = new Vector3(d.pos.x, d.pos.y, d.pos.z);
        q = { node, parts, from: d.until - time > 26 ? to.add(new Vector3(0, 0.9, 0)) : null, to, t: 0, vis: true };
        this.pouches.set(d.did, q);
      }
      const near = (d.pos.x - cam.x) ** 2 + (d.pos.z - cam.z) ** 2 < 45 * 45;
      if (near !== q.vis) {
        q.vis = near;
        q.node.setEnabled(near);
      }
      q.t += dt;
      const f = q.from ? Math.min(1, q.t / 0.45) : 1;
      // falls from the hip and settles; blinks out in the last seconds
      q.node.position.set(q.to.x, q.to.y + (q.from ? (1 - f * f) * 0.9 : 0), q.to.z);
      q.node.rotation.z = (1 - f) * 0.9;
      const left = d.until - time;
      q.node.scaling.setAll(left < 1 ? Math.max(0.01, left) : 1);
    }
    for (const [id, q] of this.pouches) {
      if (seen.has(id)) continue;
      GearFx.drop(q.parts, q.node);
      this.pouches.delete(id);
    }
  }

  // ------------------------------------------------------------ aiming arc
  /** Shows the path of a throw (null hides it). `danger` tints it when it would end close to the thrower. */
  showArc(path: readonly Vec3[] | null, danger = false): void {
    const on = !!path && path.length > 2;
    if (!on) {
      if (this.arc.isEnabled()) this.arc.setEnabled(false);
      return;
    }
    const n = this.ARC, cam = this.scene.activeCamera!.globalPosition;
    // even spacing along the path
    const len: number[] = [0];
    for (let i = 1; i < path.length; i++) len.push(len[i - 1]! + Math.hypot(path[i]!.x - path[i - 1]!.x, path[i]!.y - path[i - 1]!.y, path[i]!.z - path[i - 1]!.z));
    const total = len[len.length - 1]!;
    let j = 1;
    const at = (d: number): Vector3 => {
      while (j < path.length - 1 && len[j]! < d) j++;
      while (j > 1 && len[j - 1]! > d) j--;
      const a = path[j - 1]!, b = path[j]!, k = Math.max(0, Math.min(1, (d - len[j - 1]!) / Math.max(1e-5, len[j]! - len[j - 1]!)));
      return new Vector3(a.x + (b.x - a.x) * k, a.y + (b.y - a.y) * k, a.z + (b.z - a.z) * k);
    };
    const col = danger ? [1, 0.3, 0.22] : [1, 0.72, 0.42];
    for (let i = 0; i < n; i++) {
      const d = (i / (n - 1)) * total;
      const p = at(d), q = at(Math.min(total, d + 0.05)), o = at(Math.max(0, d - 0.05));
      const dir = q.subtract(o).normalize();
      const eye = p.subtract(cam);
      const dist = eye.length();
      const side = Vector3.Cross(dir, eye).normalize().scaleInPlace(Math.min(0.05, 0.006 + dist * 0.0016));
      this.arcPos.set([p.x + side.x, p.y + side.y, p.z + side.z, p.x - side.x, p.y - side.y, p.z - side.z], i * 6);
      // starts softly in front of the hand, full towards the end; dashes run forward
      const run = 0.72 + 0.28 * Math.sin((d - this.arcT * 6) * 3.2);
      const a = Math.min(1, Math.max(0, (d - 0.6) / 2.2)) * 0.85 * run;
      for (let s = 0; s < 2; s++) this.arcCol.set([col[0]! * 1.2, col[1]! * 1.2, col[2]! * 1.2, a], (i * 2 + s) * 4);
    }
    this.arc.updateVerticesData(VertexBuffer.PositionKind, this.arcPos, false);
    this.arc.updateVerticesData(VertexBuffer.ColorKind, this.arcCol, false);
    this.arc.setEnabled(true);
    // where it comes to rest: a soft light on the ground
    const e = path[path.length - 1]!;
    this.puffs.add({ x: e.x, y: e.y + 0.05, z: e.z, life: 0.05, s0: 0.5, cell: CELL.glow, r: col[0]!, g: col[1]!, b: col[2]!, a: 0.5, add: 1, lit: 0, soft: 0.001 });
  }

  update(dt: number, time: number, drops: readonly Drop[], smokes: readonly Smoke[], cam: Vector3): void {
    this.arcT += dt;
    this.fly(dt);
    this.syncSmoke(smokes, time, dt);
    this.syncDrops(drops, cam, dt, time);
  }

  /** How deep a point is inside a standing cloud, 0..1 (muffles the picture's contrast). */
  inside(p: Vector3, time: number): number {
    let k = 0;
    for (const { s } of this.clouds.values()) {
      const r = smokeRadius(s, time);
      if (r <= 0) continue;
      const d = Math.hypot(p.x - s.pos.x, (p.y - s.pos.y - 1.1) * 1.3, p.z - s.pos.z) / (r * 0.85);
      k = Math.max(k, 1 - d);
    }
    return Math.max(0, k);
  }

  clear(): void {
    for (const f of this.flying.values()) GearFx.drop(f.parts, f.node);
    this.flying.clear();
    for (const c of this.clouds.values()) for (const q of c.puffs) this.puffs.remove(q.p);
    this.clouds.clear();
    for (const q of this.pouches.values()) GearFx.drop(q.parts, q.node);
    this.pouches.clear();
    this.arc.setEnabled(false);
  }
}
