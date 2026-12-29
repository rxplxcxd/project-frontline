/**
 * What hangs outside Skyhook's towers and moves with the wind (documentation/maps/SKYHOOK.md section 3): the ropes the gondolas hang on, sheets
 * that begin to flap before a gust comes and stand straight out in it, the two who clean the windows, and pigeons on the edges.
 * Where a gondola is, and which way it blows, is what the machines say (machines.ts): what one sees is what pushes.
 */
import { Color3, Mesh, MeshBuilder, PBRMaterial, Quaternion, Vector3, VertexBuffer, VertexData, type InstancedMesh, type Scene, type TransformNode } from '../babylon';
import { SKYHOOK_TOWER as T, type Machines, type MapDef, type Vec3 } from '@frontline/game-core';
import { Pigeons } from './pigeons';

/** Corners of a sheet across and down. */
const NX = 9, NY = 7;
interface Sheet {
  mesh: Mesh;
  /** Its upper corners, how far it hangs down, and which way it looks. */
  a: Vec3;
  b: Vec3;
  drop: number;
  out: readonly [number, number];
  pos: Float32Array;
  nrm: Float32Array;
  /** Held at its lower corners too: it can only belly out. */
  tied: boolean;
  seed: number;
}
/** How long a cleaner stays down after a shot (s), and how near it has to be (m). */
const DOWN = 6, NEAR = 24;

export class FacadeView {
  private readonly ropes: { m: InstancedMesh; ends: (out: [Vector3, Vector3]) => void }[] = [];
  private readonly sheets: Sheet[] = [];
  private readonly owned: { dispose(): void }[] = [];
  private readonly people: { body: TransformNode; arm: TransformNode; duck: TransformNode; z: number }[] = [];
  readonly birds: Pigeons;
  private readonly ends: [Vector3, Vector3] = [new Vector3(), new Vector3()];
  private readonly pos: Record<string, Vector3> = {};
  /** How much the sheets flap: grows before a gust. */
  private flap = 0.12;
  private lean = [0, 0];
  private t = 0;
  private hidden = 0;

  constructor(private readonly scene: Scene, private readonly map: MapDef, place: (p: { type: string; pos: Vec3; rotY: number }) => { node: TransformNode } | null, root: TransformNode) {
    const top = T.levels[3], L = T.levels, G = T.gap, O = T.out, Z = T.deep;
    // ---- ropes
    const rope = MeshBuilder.CreateCylinder('hangrope', { diameter: 0.026, height: 1, tessellation: 5, cap: 0 }, scene), steel = new PBRMaterial('hangropeMat', scene);
    steel.albedoColor = new Color3(0.09, 0.09, 0.095);
    steel.metallic = 0.6;
    steel.roughness = 0.5;
    rope.material = steel;
    rope.isVisible = false;
    rope.parent = root;
    this.owned.push(rope, steel);
    const add = (ends: (out: [Vector3, Vector3]) => void) => {
      const m = rope.createInstance('hangrope_i');
      m.parent = root;
      m.isPickable = false;
      m.alwaysSelectAsActiveMesh = true;
      m.rotationQuaternion = new Quaternion();
      this.ropes.push({ m, ends });
    };
    for (const [id, x] of [['gondola_red', -O - 0.72], ['gondola_blue', O + 0.72]] as const) {
      const at = (this.pos[id] = new Vector3(x, 0, 0));
      for (const z of [-1.95, 1.95]) add(([a, b]) => (a.set(x, top + 2.6, z), b.set(at.x, at.y + 1.92, at.z + z)));
    }
    // the yellow one rides on two: each in three pieces, so that they give way with it when it swings
    const y = (this.pos.gondola_yellow = new Vector3(0, L[2], 9)), high = 2.98;
    for (const s of [-1, 1]) {
      const z = 9 + s * 0.63;
      add(([a, b]) => (a.set(-G + 0.05, L[2] + 3.3, z), b.set(y.x - 1.95, y.y + high, y.z + s * 0.63)));
      add(([a, b]) => (a.set(y.x - 1.95, y.y + high, y.z + s * 0.63), b.set(y.x + 1.95, y.y + high, y.z + s * 0.63)));
      add(([a, b]) => (a.set(y.x + 1.95, y.y + high, y.z + s * 0.63), b.set(G - 0.05, L[2] + 3.3, z)));
    }
    // ---- sheets: round the raw tower where nobody stands outside, strips over the edge of its top, a banner on either side
    const film = this.cloth('film', [0.62, 0.66, 0.66], 0.55), blue = this.cloth('tarp', [0.08, 0.2, 0.34], 0.7), flag = this.cloth('flag', [0.62, 0.22, 0.05], 0.8);
    const wall = (x0: number, x1: number, y0: number, z: number, drop: number, mat: PBRMaterial, tied = false) => this.sheet({ x: x0, y: y0, z }, { x: x1, y: y0, z }, drop, [0, Math.sign(z)], mat, tied, root);
    const side = (z0: number, z1: number, y0: number, x: number, drop: number, mat: PBRMaterial, tied = false) => this.sheet({ x, y: y0, z: z0 }, { x, y: y0, z: z1 }, drop, [Math.sign(x), 0], mat, tied, root);
    const under = (i: number) => L[i]! + T.storey - T.slab - 0.04, n = Z + 0.06;
    wall(-21.4, -16.6, under(1), n, 3.3, film);
    wall(-27.2, -22.4, under(1), n, 3.3, film);
    wall(-27.2, -22.4, under(2), n, 3.2, blue);
    side(-12.2, -7.2, under(2), -O - 0.05, 3.2, film);
    side(4.2, 9.2, under(1), -O - 0.05, 3.2, blue);
    side(-11.55, -5.65, -0.82, O + 0.16, 4.86, flag, true);
    // (short ones at the gap, over the heads: from everywhere one sees that the wind is coming)
    for (const z of [-11.4, -3.4, 5.6]) for (const s of [-1, 1]) side(z, z + 2.6, L[3] - T.slab, s * (G + 0.02), 0.95, s < 0 ? film : flag);
    // ---- who cleans the glass: they stand at the ends of the blue gondola
    for (const z of [-1.9, 1.9]) {
      const [body, arm, duck] = ['cleaner', 'cleaner_arm', 'cleaner_duck'].map((type) => place({ type, pos: { x: 0, y: 0, z: 0 }, rotY: 0 })?.node);
      if (body && arm && duck) this.people.push({ body, arm, duck, z });
    }
    // ---- pigeons
    const seat = (x: number, y0: number, z: number, yaw: number) => ({ x, y: y0, z, yaw });
    this.birds = new Pigeons(scene, [
      ...[-10.6, -9.9, -9.5, -8.4].map((z) => seat(G + 0.11, top + 1.02, z, -Math.PI / 2)), ...[21.2, 21.6, 22.9].map((x) => seat(x, top + 3.25, -5.1, Math.PI)),
      ...[-20.4, -20.9, -22, -24.2].map((x) => seat(x, top + 3.25, 5.1, 0)), ...[-2.6, -1.9, 0.4].map((z) => seat(-O - 0.72, top + 2.72, z < 0 ? -1.95 : 1.95 + z * 0.1, -Math.PI / 2)),
    ], root);
    this.update(0, null);
  }

  private cloth(name: string, c: [number, number, number], rough: number): PBRMaterial {
    const m = new PBRMaterial(`${name}Mat`, this.scene);
    m.albedoColor = new Color3(...c);
    m.metallic = 0;
    m.roughness = rough;
    m.backFaceCulling = false;
    m.twoSidedLighting = true;
    m.usePhysicalLightFalloff = false;
    this.owned.push(m);
    return m;
  }

  private sheet(a: Vec3, b: Vec3, drop: number, out: readonly [number, number], mat: PBRMaterial, tied: boolean, root: TransformNode): void {
    const mesh = new Mesh('sheet', this.scene), v = new VertexData(), idx: number[] = [], pos = new Float32Array(NX * NY * 3), nrm = new Float32Array(NX * NY * 3);
    for (let j = 0; j < NY - 1; j++) for (let i = 0; i < NX - 1; i++) idx.push(j * NX + i, j * NX + i + 1, (j + 1) * NX + i, j * NX + i + 1, (j + 1) * NX + i + 1, (j + 1) * NX + i);
    v.positions = pos;
    v.normals = nrm;
    v.indices = idx;
    v.applyToMesh(mesh, true);
    mesh.material = mat;
    mesh.parent = root;
    mesh.isPickable = false;
    mesh.alwaysSelectAsActiveMesh = true;
    this.owned.push(mesh);
    this.sheets.push({ mesh, a, b, drop, out, pos, nrm, tied, seed: this.sheets.length * 2.3 });
  }

  /** Something banged there: do pigeons fly? */
  bang(at: Vec3): boolean {
    const fly = this.birds.scare(at);
    const b = this.pos.gondola_blue!;
    if (Math.hypot(at.x - b.x, at.y - b.y, at.z - b.z) < NEAR) this.hidden = DOWN;
    return fly;
  }

  update(dt: number, m: Machines | null): void {
    this.t += dt;
    this.map.machines!.forEach((d, i) => {
      const p = this.pos[d.id], v = m?.of[i]?.[0];
      if (d.kind === 'platform' && p) v ? p.set(v.show.x, v.show.y, v.show.z) : p.set(d.stops[0]!.at.x, d.stops[0]!.at.y, d.stops[0]!.at.z);
    });
    for (const r of this.ropes) {
      const [a, b] = this.ends;
      r.ends(this.ends);
      b.subtractToRef(a, D);
      const l = D.length();
      r.m.position.set((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
      r.m.scaling.y = l;
      Quaternion.FromUnitVectorsToRef(UP, D.scaleInPlace(1 / l), r.m.rotationQuaternion!);
    }
    // ---- the wind in the sheets: a breath of it always, a rattle that grows before a gust, then the gust itself
    const g = m?.gust(), k = g?.k ?? 0, warn = g?.phase === 'warn' ? g.since / g.def.warn : 0, want = 0.12 + 0.5 * warn + 0.55 * k;
    this.flap += (want - this.flap) * Math.min(1, dt * 3);
    for (const i of [0, 1]) this.lean[i]! += ((g ? g.dir[i]! : 0) * (k + 0.22 * warn) - this.lean[i]!) * Math.min(1, dt * 2.5);
    for (const s of this.sheets) this.blow(s);
    // ---- the two at the glass
    this.hidden = Math.max(0, this.hidden - dt);
    const b = this.pos.gondola_blue!, low = this.hidden > 0 || k > 0.3;
    this.people.forEach(({ body, arm, duck, z }, i) => {
      body.setEnabled(!low);
      arm.setEnabled(!low);
      duck.setEnabled(low);
      const yaw = -Math.PI / 2;
      for (const n of [body, duck]) n.position.set(b.x + 0.12, b.y, b.z + z), (n.rotation.y = yaw);
      // wide strokes down the pane, now and then a dip into the bucket
      const u = (this.t * 0.16 + i * 0.47) % 1, dip = Math.max(0, Math.min(1, (u - 0.78) * 14)) * Math.max(0, Math.min(1, (1 - u) * 14)), w = Math.sin(this.t * 2.1 + i * 2);
      // (from the shoulder)
      const q = body.rotation.y, sx = 0.204, sz = 0.028;
      arm.position.set(b.x + 0.12 + sx * Math.cos(q) + sz * Math.sin(q), b.y + 1.382, b.z + z - sx * Math.sin(q) + sz * Math.cos(q));
      arm.rotation.set(dip * 1.15 + 0.22 * Math.sin(this.t * 0.7 + i) * (1 - dip), yaw + w * 0.34 * (1 - dip), 0);
      body.rotation.y += w * 0.07 * (1 - dip);
    });
    this.birds.update(dt);
  }

  private blow(s: Sheet): void {
    const { pos, nrm, a, b, drop, out, seed } = s, t = this.t, f = this.flap, push = this.lean[0]! * out[0] + this.lean[1]! * out[1], wx = (b.x - a.x) / (NX - 1), wz = (b.z - a.z) / (NX - 1);
    for (let j = 0; j < NY; j++)
      for (let i = 0; i < NX; i++) {
        const u = i / (NX - 1), v = j / (NY - 1), free = s.tied ? 4 * v * (1 - v) : v ** 1.4, o = (j * NX + i) * 3;
        const wave = Math.sin(t * (3.1 + 5 * f) + u * 5.2 + v * 3.4 + seed) * 0.55 + Math.sin(t * (6.7 + 9 * f) - u * 9.1 + v * 6.2 + seed * 2) * 0.3 + Math.sin(t * 1.3 + seed) * 0.35;
        // blown out it also rises: the sheet keeps its length
        const off = free * drop * (0.04 + Math.min(0.85, Math.max(-0.12, push) * 0.85 + 0.2 * f * wave + 0.05 * f)), lift = drop * v - Math.sqrt(Math.max(0.05, (drop * v) ** 2 - off * off * 0.85));
        pos[o] = a.x + wx * i + out[0] * off;
        pos[o + 1] = a.y - drop * v + (v ? lift : 0);
        pos[o + 2] = a.z + wz * i + out[1] * off;
      }
    VertexData.ComputeNormals(pos, s.mesh.getIndices()!, nrm);
    s.mesh.updateVerticesData(VertexBuffer.PositionKind, pos);
    s.mesh.updateVerticesData(VertexBuffer.NormalKind, nrm);
  }

  get sources(): Mesh[] {
    return this.birds.sources;
  }

  dispose(): void {
    this.birds.dispose();
    for (const r of this.ropes) r.m.dispose();
    for (const o of this.owned) o.dispose();
  }
}
const D = new Vector3(), UP = Vector3.Up();
