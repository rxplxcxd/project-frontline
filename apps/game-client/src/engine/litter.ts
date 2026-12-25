import type { CollisionWorld, WeaponDef } from '@frontline/game-core';
import { HIDDEN_Y, tintCopies, type Templates } from './assets';
import type { Mounted } from './assemble';
import { Color3, Color4, Matrix, Mesh, PBRMaterial, Quaternion, TransformNode, Vector3, VertexData, type InstancedMesh, type Scene } from './babylon';
import type { QualityProfile } from './quality';
import type { Fallen } from './viewmodel';
import { carryLight } from './world/worldLight';

/** Cartridge cases, turned round z from the rim to the mouth and back inside: how far along, how thick (m). */
const CASES = {
  rifle: [[0, 0], [0, 0.0045], [0.0011, 0.0048], [0.0018, 0.0048], [0.0021, 0.004], [0.0032, 0.004], [0.004, 0.0047], [0.031, 0.0046], [0.036, 0.0033], [0.045, 0.0032], [0.045, 0.0028], [0.032, 0.0028], [0.032, 0]],
  pistol: [[0, 0], [0, 0.0045], [0.001, 0.0049], [0.0016, 0.0049], [0.002, 0.0042], [0.0028, 0.0049], [0.019, 0.0048], [0.019, 0.0044], [0.007, 0.0044], [0.007, 0]],
  big: [[0, 0], [0, 0.0066], [0.0016, 0.0071], [0.0026, 0.0071], [0.0032, 0.0061], [0.005, 0.0061], [0.0062, 0.0072], [0.041, 0.007], [0.049, 0.0049], [0.058, 0.0048], [0.058, 0.0043], [0.043, 0.0043], [0.043, 0]],
} as const;
type Case = keyof typeof CASES | 'shell';
const caseOf = (d: WeaponDef): Case => (d.perShellReload ? 'shell' : d.class === 'SNIPER' ? 'big' : d.class === 'PISTOL' || d.class === 'SMG' ? 'pistol' : 'rifle');

/** So many at once, and for so long (s). A case that goes shrinks away, a magazine waits until nobody looks. */
const MOST = { case: 48, mag: 8 }, LIFE = { case: 9, mag: 45 }, GONE = 0.25;
/** Steps of this length at every picture rate (s). */
const STEP = 1 / 120;

interface Bit {
  kind: Case | 'mag';
  /** What it sounds like. */
  of?: Fallen;
  /** Stands in its middle. */
  node: TransformNode;
  parts: InstancedMesh[];
  /** m/s and rad/s, both in the world. */
  v: Vector3;
  w: Vector3;
  /** How high its middle is when it lies, and whether that is on its long side (a case) or on its flat one (a magazine). */
  half: number;
  flat: boolean;
  /** The ground under it as last seen, and how far it may go sideways before there is a wall (m). */
  ground: number;
  free: number;
  t: number;
  state: 'flies' | 'settles' | 'lies';
  /** How it is going to lie. */
  to: Quaternion;
  checked: number;
  /** Told to go, and for how long it has been going (s). */
  gone: number;
  hit: boolean;
  scale: number;
}

const D = new Quaternion(), A = new Vector3(), B = new Vector3(), M = new Matrix();

function turned(name: string, line: readonly (readonly [number, number])[], scene: Scene, seg = 10): Mesh {
  const p: number[] = [], n: number[] = [], index: number[] = [];
  for (let i = 1; i < line.length; i++) {
    const [z0, r0] = line[i - 1]!, [z1, r1] = line[i]!, l = Math.hypot(z1 - z0, r1 - r0), nz = -(r1 - r0) / l, nr = (z1 - z0) / l, at = p.length / 3;
    for (let k = 0; k <= seg; k++) {
      const a = (k / seg) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
      p.push(c * r0, s * r0, z0, c * r1, s * r1, z1);
      n.push(c * nr, s * nr, nz, c * nr, s * nr, nz);
      if (k < seg) index.push(at + k * 2, at + k * 2 + 1, at + k * 2 + 2, at + k * 2 + 1, at + k * 2 + 3, at + k * 2 + 2);
    }
  }
  const mid = line.reduce((a, [z]) => Math.max(a, z), 0) / 2, v = new VertexData(), mesh = new Mesh(name, scene);
  for (let i = 2; i < p.length; i += 3) p[i]! -= mid;
  Object.assign(v, { positions: p, normals: n, indices: index });
  v.applyToMesh(mesh);
  mesh.position.y = HIDDEN_Y;
  mesh.isPickable = false;
  return mesh;
}

/** What weapons leave behind: cartridge cases, empty magazines, a magazine or a shell that was let go. They fly, bounce, come to lie, and stay for a while. */
export class Litter {
  private readonly bits: Bit[] = [];
  private readonly free = new Map<Case, InstancedMesh[]>();
  private readonly brass: Record<keyof typeof CASES, Mesh>;
  /** How bright copies are at a place, so that they look as they did in the hand. */
  tint: (p: Vector3) => Color3 = () => Color3.White();
  /** Something heavier than a case touches the ground for the first time. */
  onLand: (p: Vector3, kind: Fallen) => void = () => {};

  constructor(private readonly scene: Scene, private readonly q: QualityProfile, private world: CollisionWorld, private readonly tpl: Templates) {
    const m = new PBRMaterial('brass', scene);
    m.albedoColor = new Color3(0.78, 0.56, 0.24);
    m.metallic = 1;
    m.roughness = 0.32;
    m.backFaceCulling = false;
    this.brass = Object.fromEntries(Object.entries(CASES).map(([k, line]) => {
      const mesh = turned(`case_${k}`, line, scene);
      mesh.material = m;
      return [k, mesh];
    })) as unknown as Record<keyof typeof CASES, Mesh>;
  }

  /** Meshes only their copies are seen of. */
  get sources(): Mesh[] {
    const kit = this.tpl.attachments.get('pull')?.body ?? [];
    return [...Object.values(this.brass), ...[...[...this.tpl.weapons.values()].flatMap((t) => [...t.spent, ...t.longMag, ...t.longSpent, ...t.shell]), ...kit].map((p) => tintCopies(p.mesh))];
  }

  get count(): { cases: number; mags: number } {
    const mags = this.bits.filter((b) => b.kind === 'mag').length;
    return { cases: this.bits.length - mags, mags };
  }

  private shells(): Mesh[] {
    for (const t of this.tpl.weapons.values()) if (t.shell.length) return t.shell.map((p) => p.mesh);
    return [];
  }

  /** A case flies out of the port. `along`: where the weapon points; `from`: the eye, so that none starts behind a wall the weapon reaches into. */
  thrown(def: WeaponDef, at: Vector3, out: Vector3, along: Vector3, carried: Vector3, from: Vector3 | null = null): void {
    if (!this.q.casings) return;
    const kind = caseOf(def), src = kind === 'shell' ? this.shells()[0] : this.brass[kind];
    if (!src) return;
    const r = Math.random, inst = this.free.get(kind)?.pop() ?? tintCopies(src).createInstance(`case_${kind}`), heavy = kind === 'shell' || kind === 'big', q = (inst.rotationQuaternion ??= new Quaternion());
    inst.isPickable = false;
    facing(along, q);
    // to the side and a little back or forward as every weapon has it, turning end over end
    const v = out.scale(heavy ? 1.7 + r() * 0.4 : 2.4 + r() * 0.9).addInPlace(along.scale(heavy ? -0.25 : -0.5 + r() * 0.5)).addInPlaceFromFloats(0, heavy ? 1.1 + r() * 0.3 : 1.0 + r() * 0.5, 0).addInPlace(carried);
    const w = new Vector3((r() - 0.5) * 8, (heavy ? 9 : 22) + r() * 10, (r() - 0.5) * 8);
    this.add({ kind, node: inst, parts: [inst], v, w, half: kind === 'big' ? 0.0072 : kind === 'shell' ? 0.0106 : 0.0049, flat: false, scale: kind === 'rifle' && def.class === 'DMR' ? 1.22 : 1 }, at, from);
  }

  /** Something falls as it was: a magazine, or a shell (`long`), with the matrix of the frame its parts are modelled in. */
  drops(what: readonly { part: Mounted['part']; at?: Vector3 }[], at: Matrix, v: Vector3, w: Vector3, from: Vector3 | null = null, of: Fallen = 'mag'): void {
    if (!what.length) return;
    const lo = new Vector3(9, 9, 9), hi = new Vector3(-9, -9, -9);
    for (const { part, at: p } of what) {
      const b = part.mesh.getBoundingInfo().boundingBox;
      lo.minimizeInPlace(p ? A.copyFrom(b.minimum).addInPlace(p) : b.minimum);
      hi.maximizeInPlace(p ? A.copyFrom(b.maximum).addInPlace(p) : b.maximum);
    }
    const mid = lo.add(hi).scaleInPlace(0.5), node = new TransformNode('fallen', this.scene), scale = new Vector3(), parts: InstancedMesh[] = [];
    node.rotationQuaternion = new Quaternion();
    at.decompose(scale, node.rotationQuaternion, undefined);
    for (const { part, at: p } of what) {
      const i = tintCopies(part.mesh).createInstance('fallen');
      i.isPickable = false;
      i.parent = node;
      i.position.set((p?.x ?? 0) - mid.x, (p?.y ?? 0) - mid.y, (p?.z ?? 0) - mid.z);
      parts.push(i);
    }
    this.add({ kind: 'mag', node, parts, v: v.clone(), w: w.clone(), half: Math.min(hi.x - lo.x, hi.y - lo.y) / 2, flat: of !== 'shell', of, scale: scale.x }, Vector3.TransformCoordinates(mid, at), from);
  }

  private add(b: Pick<Bit, 'kind' | 'of' | 'node' | 'parts' | 'v' | 'w' | 'half' | 'flat' | 'scale'>, at: Vector3, from: Vector3 | null): void {
    const p = b.node.position.copyFrom(at), { world } = this;
    if (from) {
      const d = p.subtract(from), l = d.length(), wall = l > 0.05 ? world.raycast(from, d.scaleInPlace(1 / l), l + 0.03, 1 | 2) : null;
      if (wall) p.copyFrom(from).addInPlace(d.scaleInPlace(Math.max(0, wall.t - 0.05)));
    }
    b.node.scaling.setAll(b.scale);
    const bit: Bit = { ...b, half: b.half * b.scale, ground: world.groundHeight(p.x, p.z, p.y, 4) ?? -1e6, free: this.room(p, b.v, b.flat), t: 0, state: 'flies', to: new Quaternion(), checked: 0, gone: 0, hit: false };
    for (const i of b.parts) i.setEnabled(true);
    b.node.setEnabled(true);
    this.light(bit);
    // the oldest makes room
    const same = this.bits.filter((x) => (x.kind === 'mag') === (b.kind === 'mag')), most = b.kind === 'mag' ? MOST.mag : MOST.case;
    for (let i = 0; i <= same.length - most; i++) same[i]!.gone ||= 1e-6;
    if (same.length >= most * 1.5) this.remove(same[0]!);
    this.bits.push(bit);
  }

  /** How far it may go sideways. A magazine is long: its end would be in the wall long before its middle is there. */
  private room(p: Vector3, v: Vector3, long: boolean): number {
    const l = Math.hypot(v.x, v.z);
    if (l < 0.05) return 1e3;
    const wall = this.world.raycast(p, { x: v.x / l, y: 0, z: v.z / l }, 3, 1 | 2);
    return wall ? Math.max(0, wall.t - (long ? 0.09 : 0.02)) : 1e3;
  }

  private light(b: Bit): void {
    const p = b.node.position, c = this.tint(p), k = (v: number) => Math.min(1.45, 0.5 + 0.55 * v);
    for (const i of b.parts) {
      carryLight(i, p.x, p.y + 0.05, p.z);
      if (i.sourceMesh.instancedBuffers?.color) i.instancedBuffers.color = new Color4(k(c.r), k(c.g), k(c.b), 1);
    }
  }

  update(dt: number, eye: Vector3, ahead: Vector3): void {
    for (let n = this.bits.length - 1; n >= 0; n--) {
      const b = this.bits[n]!, mag = b.kind === 'mag';
      b.t += dt;
      if (b.gone > 0 || b.t > (mag ? LIFE.mag : LIFE.case)) {
        b.gone += dt;
        if (!mag) {
          const k = 1 - b.gone / GONE;
          if (k <= 0) {
            this.remove(b);
            continue;
          }
          b.node.scaling.setAll(b.scale * k);
        } else {
          // a magazine is not taken away before somebody's eyes
          const d = b.node.position.subtract(eye), l = d.length();
          if (l > 22 || Vector3.Dot(d, ahead) < 0.2 * l) {
            this.remove(b);
            continue;
          }
        }
      }
      if (b.state === 'lies') {
        // what it lies on may be blown away
        if (mag && b.t - b.checked > 0.7) {
          b.checked = b.t;
          const p = b.node.position, g = this.world.groundHeight(p.x, p.z, p.y + 0.1, 6);
          if (g === null || g < p.y - b.half - 0.06) (b.ground = g ?? -1e6), (b.state = 'flies');
        }
        continue;
      }
      for (let left = Math.min(dt, 0.1); left > 1e-6 && !this.fly(b, Math.min(left, STEP)); left -= STEP);
      if (b.node.position.y < -400) this.remove(b);
    }
  }

  /** One step. True once it lies: what is left of the picture must not wake it again. */
  private fly(b: Bit, h: number): boolean {
    const p = b.node.position, q = b.node.rotationQuaternion!, { v, w } = b;
    if (b.state === 'settles') {
      Quaternion.SlerpToRef(q, b.to, 1 - Math.exp(-h * 26), q);
      p.y += (b.ground + b.half - p.y) * (1 - Math.exp(-h * 30));
      if (Math.abs(Quaternion.Dot(q, b.to)) > 0.99996) {
        q.copyFrom(b.to);
        p.y = b.ground + b.half;
        b.state = 'lies';
        b.checked = b.t;
        if (b.kind === 'mag') this.light(b);
      }
      return b.state === 'lies';
    }
    v.y -= 9.81 * h;
    // as far as the wall and not a step into it
    const go = Math.hypot(v.x, v.z) * h, k = go > b.free ? b.free / go : 1;
    p.addInPlaceFromFloats(v.x * h * k, v.y * h, v.z * h * k);
    b.free -= go;
    if (b.free <= 0) {
      v.x *= -0.28;
      v.z *= -0.28;
      b.free = this.room(p, v, b.flat);
    }
    const s = w.length();
    if (s > 0.01) Quaternion.RotationAxisToRef(A.copyFrom(w).scaleInPlace(1 / s), s * h, D).multiplyToRef(q, q);
    // standing on end it touches sooner than lying
    const reach = b.half;
    if (p.y - reach > b.ground) return false;
    // what was noted is the ground under where it began: there may be an edge in between
    const g = this.world.groundHeight(p.x, p.z, Math.max(p.y, b.ground) + 0.12, 6);
    if (g === null || g < p.y - reach - 0.015) {
      b.ground = g ?? -1e6;
      return false;
    }
    b.ground = g;
    p.y = g + reach;
    if (!b.hit) {
      b.hit = true;
      if (b.kind === 'mag' && v.y < -1) this.onLand(p, b.of ?? 'mag');
    }
    if (v.y < -0.7) {
      v.y *= b.kind === 'mag' ? -0.22 : -0.38;
      v.x *= 0.55;
      v.z *= 0.55;
      w.scaleInPlace(0.45).addInPlaceFromFloats((Math.random() - 0.5) * 6, (Math.random() - 0.5) * 6, (Math.random() - 0.5) * 6);
      return false;
    }
    // down it lies: turned as little as it takes
    v.setAll(0);
    w.setAll(0);
    b.state = 'settles';
    if (b.flat) A.set(1, 0, 0);
    else A.set(0, 0, 1);
    A.rotateByQuaternionToRef(q, A);
    if (b.flat) B.set(0, A.y < 0 ? -1 : 1, 0);
    else if (Math.hypot(A.x, A.z) < 1e-3) B.set(1, 0, 0);
    else B.set(A.x, 0, A.z).normalize();
    turnFromTo(A, B, D);
    D.multiplyToRef(q, b.to);
    return false;
  }

  private remove(b: Bit): void {
    const i = this.bits.indexOf(b);
    if (i >= 0) this.bits.splice(i, 1);
    if (b.kind === 'mag') {
      for (const p of b.parts) p.dispose();
      b.node.dispose();
      return;
    }
    const inst = b.parts[0]!, list = this.free.get(b.kind) ?? [];
    inst.setEnabled(false);
    list.push(inst);
    this.free.set(b.kind, list);
  }

  /** After a map change, or when a match brings its own state of the walls. */
  setWorld(w: CollisionWorld): void {
    this.world = w;
    this.clear();
  }

  clear(): void {
    while (this.bits.length) this.remove(this.bits[0]!);
  }
}

/** Turned so that z looks along `d`. */
function facing(d: Vector3, q: Quaternion): void {
  Matrix.LookDirectionLHToRef(d, Vector3.UpReadOnly, M);
  Quaternion.FromRotationMatrixToRef(M, q);
}

/** The shortest turn that brings one direction to another. */
function turnFromTo(a: Vector3, b: Vector3, q: Quaternion): void {
  const d = Vector3.Dot(a, b);
  if (d < -0.9999) return void q.set(0, 0, 1, 0);
  const x = a.y * b.z - a.z * b.y, y = a.z * b.x - a.x * b.z, z = a.x * b.y - a.y * b.x;
  q.set(x, y, z, 1 + d).normalize();
}
