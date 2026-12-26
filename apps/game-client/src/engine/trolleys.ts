import type { Vec3, Volume } from '@frontline/game-core';
import { Color3, Color4, InstancedMesh, Mesh, Quaternion, Vector3 } from './babylon';
import { tintCopies, type ItemTemplate } from './assets';

/** From the rope to the floor of a wheel's groove (m), and how fast a trolley nobody holds rolls back to where the ride begins (m/s). */
const RADIUS = 0.03, BACK = 7;

interface Trolley {
  parts: InstancedMesh[];
  /** Metres from the start of the rope. */
  at: number;
  rider: string | null;
}
interface Rope {
  volume: Volume;
  a: Vector3;
  way: Vector3;
  len: number;
  turn: Quaternion;
  list: Trolley[];
}

const P = new Vector3(), Q = new Quaternion(), C = new Color3();

/** What one hangs on when riding a rope: it waits at the upper end, runs with whoever takes it, and rolls back when let go. */
export class Trolleys {
  private readonly ropes: Rope[] = [];
  /** How bright copies are at a place. */
  tint: (p: Vector3) => Color3 = () => Color3.White();
  private readonly parts: { mesh: Mesh; at: Vector3; turns: boolean }[] = [];

  constructor(it: ItemTemplate | undefined) {
    if (it) for (const [key, list] of it.parts) for (const p of list) this.parts.push({ mesh: tintCopies(p.mesh), at: it.points[key]!.clone(), turns: /^wheel/.test(key) });
  }

  /** Meshes only their copies are seen of. */
  get sources(): Mesh[] {
    return this.parts.map((p) => p.mesh);
  }

  /** The ropes of a map, or none. */
  setRopes(volumes: readonly Volume[]): void {
    this.clear();
    for (const v of volumes) {
      if (v.kind !== 'zipline' || !v.a || !v.b) continue;
      const a = new Vector3(v.a.x, v.a.y, v.a.z), way = new Vector3(v.b.x, v.b.y, v.b.z).subtractInPlace(a), len = way.length();
      way.scaleInPlace(1 / len);
      const rope: Rope = { volume: v, a, way, len, turn: Quaternion.FromLookDirectionLH(way, Vector3.Up()), list: [] };
      this.ropes.push(rope);
      this.place(rope, this.more(rope));
    }
  }

  private more(rope: Rope): Trolley {
    const t: Trolley = { parts: this.parts.map((p, i) => Object.assign(p.mesh.createInstance(`trolley_${i}`), { isPickable: false })), at: 0.25, rider: null };
    for (const m of t.parts) m.rotationQuaternion = new Quaternion();
    rope.list.push(t);
    return t;
  }

  private place(rope: Rope, t: Trolley): void {
    rope.way.scaleToRef(t.at, P).addInPlace(rope.a);
    const c = this.tint(P);
    C.copyFrom(c);
    t.parts.forEach((m, i) => {
      const { at, turns } = this.parts[i]!;
      m.rotationQuaternion!.copyFrom(rope.turn);
      at.rotateByQuaternionToRef(rope.turn, m.position).addInPlace(P);
      // (they roll on the rope: where they touch it they stand still)
      if (turns) m.rotationQuaternion!.multiplyInPlace(Quaternion.RotationAxisToRef(Vector3.RightReadOnly, (t.at / RADIUS) % (Math.PI * 2), Q));
      m.instancedBuffers.color = (m.instancedBuffers.color as Color4 | undefined)?.set?.(C.r, C.g, C.b, 1) ?? new Color4(C.r, C.g, C.b, 1);
    });
  }

  /** `riders`: who hangs on a rope in this picture, and the middle of the bar they hold. `left`: what is left of the ropes. */
  update(dt: number, riders: readonly { id: string; p: Vec3 }[], left: readonly Volume[]): void {
    for (let i = this.ropes.length - 1; i >= 0; i--) if (!left.includes(this.ropes[i]!.volume)) this.drop(this.ropes.splice(i, 1)[0]!);
    for (const rope of this.ropes) {
      for (const t of rope.list) if (t.rider && !riders.some((r) => r.id === t.rider)) t.rider = null;
    }
    for (const { id, p } of riders) {
      // the rope they hang below
      let best: Rope | null = null, at = 0, far = 3;
      for (const rope of this.ropes) {
        const d = Math.max(0, Math.min(rope.len, (p.x - rope.a.x) * rope.way.x + (p.y - rope.a.y) * rope.way.y + (p.z - rope.a.z) * rope.way.z));
        const off = Math.hypot(rope.a.x + rope.way.x * d - p.x, rope.a.y + rope.way.y * d - p.y, rope.a.z + rope.way.z * d - p.z);
        if (off < far) (far = off), (best = rope), (at = d);
      }
      if (!best) continue;
      const t = best.list.find((x) => x.rider === id) ?? best.list.find((x) => !x.rider && Math.abs(x.at - at) < 1.5) ?? this.more(best);
      t.rider = id;
      t.at = at;
      this.place(best, t);
    }
    for (const rope of this.ropes) {
      for (const t of rope.list) {
        if (t.rider || t.at <= 0.25) continue;
        t.at = Math.max(0.25, t.at - BACK * dt);
        this.place(rope, t);
      }
      // one is enough to wait at the start
      const waits = rope.list.filter((t) => !t.rider && t.at <= 0.25);
      for (const t of waits.slice(1)) {
        for (const m of t.parts) m.dispose(false, false);
        rope.list.splice(rope.list.indexOf(t), 1);
      }
    }
  }

  private drop(rope: Rope): void {
    for (const t of rope.list) for (const m of t.parts) m.dispose(false, false);
  }

  clear(): void {
    for (const rope of this.ropes) this.drop(rope);
    this.ropes.length = 0;
  }
}
