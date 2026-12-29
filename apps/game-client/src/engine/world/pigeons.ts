/**
 * Pigeons that sit on rails and girders, look about, and burst into flight when something bangs near them; a while later they are back.
 * Only to look at: nothing of the game knows of them.
 */
import { Color3, Matrix, Mesh, MeshBuilder, PBRMaterial, Quaternion, Vector3, VertexBuffer, type Scene, type TransformNode } from '../babylon';
import type { Vec3 } from '@frontline/game-core';

interface Bird {
  seat: Vec3;
  yaw: number;
  /** Seconds in the air, or −1 while it sits; when it lands again. */
  t: number;
  back: number;
  /** Which way it goes, and how much later than the first of them. */
  way: number;
  late: number;
  turn: 1 | -1;
}
/** They fly off so fast (m/s), are gone after so long, and stay away so long (s). */
const SPEED = 11, GONE = 9, AWAY = 55, LANDS = 3.2;

const tint = (m: Mesh, c: (y: number, z: number) => [number, number, number]): Mesh => {
  const p = m.getVerticesData(VertexBuffer.PositionKind)!, col = new Float32Array((p.length / 3) * 4);
  for (let i = 0; i < p.length / 3; i++) col.set([...c(p[i * 3 + 1]!, p[i * 3 + 2]!), 1], i * 4);
  m.setVerticesData(VertexBuffer.ColorKind, col);
  return m;
};

export class Pigeons {
  private readonly birds: Bird[];
  private readonly body: Mesh;
  private readonly wing: Mesh;
  private readonly mat: PBRMaterial;
  private readonly bodies: Float32Array;
  private readonly wings: Float32Array;
  private clock = 0;

  constructor(scene: Scene, seats: readonly (Vec3 & { yaw: number })[], root: TransformNode) {
    this.birds = seats.map((s, i) => ({ seat: s, yaw: s.yaw + ((i * 0.7) % 0.9) - 0.45, t: -1, back: 0, way: 0, late: 0, turn: i % 2 ? 1 : -1 }));
    const mat = (this.mat = new PBRMaterial('pigeonMat', scene));
    mat.metallic = 0;
    mat.roughness = 0.75;
    mat.backFaceCulling = false;
    mat.usePhysicalLightFalloff = false;
    mat.albedoColor = Color3.White();
    // breast grey, neck dark with a gleam of green, tail with its black band; nose along +z
    const ball = (d: [number, number, number], at: [number, number, number], pitch: number, c: Parameters<typeof tint>[1]) => {
      const m = MeshBuilder.CreateSphere('p', { diameterX: d[0], diameterY: d[1], diameterZ: d[2], segments: 6 }, scene);
      tint(m, c);
      m.rotation.x = pitch;
      m.position.set(...at);
      m.bakeCurrentTransformIntoVertices();
      return m;
    };
    const parts = [
      ball([0.115, 0.115, 0.23], [0, 0.115, -0.01], -0.42, (y) => (y < 0 ? [0.3, 0.31, 0.34] : [0.22, 0.23, 0.26])),
      ball([0.07, 0.1, 0.075], [0, 0.185, 0.075], 0.3, () => [0.06, 0.12, 0.1]),
      ball([0.05, 0.05, 0.062], [0, 0.238, 0.095], 0, () => [0.13, 0.14, 0.17]),
      ball([0.014, 0.012, 0.03], [0, 0.232, 0.133], 0.2, () => [0.05, 0.045, 0.04]),
      ball([0.075, 0.016, 0.14], [0, 0.068, -0.145], -0.3, (_, z) => (z < -0.035 ? [0.03, 0.03, 0.035] : [0.24, 0.25, 0.28])),
      ball([0.012, 0.07, 0.012], [-0.022, 0.032, 0.0], 0, () => [0.35, 0.09, 0.07]),
      ball([0.012, 0.07, 0.012], [0.022, 0.032, 0.0], 0, () => [0.35, 0.09, 0.07]),
    ];
    this.body = Mesh.MergeMeshes(parts, true, true)!;
    // a wing: from the shoulder along +x, two dark bars on it
    const w = (this.wing = MeshBuilder.CreateGround('pigeonWing', { width: 0.3, height: 0.13, subdivisions: 4 }, scene)), p = w.getVerticesData(VertexBuffer.PositionKind)!;
    for (let i = 0; i < p.length; i += 3) {
      const u = p[i]! / 0.3 + 0.5;
      p[i + 2] = p[i + 2]! * (1 - 0.72 * u * u) - 0.05 * u * u;
      p[i + 1] = 0.018 * Math.sin(u * 3);
      p[i] = u * 0.3;
    }
    w.setVerticesData(VertexBuffer.PositionKind, p);
    tint(w, (_, z) => (z < -0.045 ? [0.06, 0.06, 0.07] : z < -0.02 ? [0.16, 0.17, 0.19] : [0.34, 0.35, 0.38]));
    this.bodies = new Float32Array(this.birds.length * 16);
    this.wings = new Float32Array(this.birds.length * 32);
    for (const [m, a] of [[this.body, this.bodies], [this.wing, this.wings]] as const) {
      m.name = 'pigeon';
      m.material = mat;
      m.parent = root;
      m.isPickable = false;
      m.alwaysSelectAsActiveMesh = true;
      m.thinInstanceSetBuffer('matrix', a, 16, false);
    }
    this.update(0);
  }

  /** Something banged at `at`: whoever sits within `r` metres flies. */
  scare(at: Vec3, r = 26): boolean {
    let any = false;
    for (const b of this.birds) {
      const dx = b.seat.x - at.x, dy = b.seat.y - at.y, dz = b.seat.z - at.z, d = Math.hypot(dx, dy, dz);
      if (b.t >= 0 || d > r) continue;
      b.t = 0;
      any = true;
      b.late = d * 0.012 + Math.random() * 0.35;
      b.way = Math.atan2(dx, dz) + (Math.random() - 0.5) * 1.1;
      b.back = AWAY * (0.7 + 0.8 * Math.random());
    }
    return any;
  }

  update(dt: number): void {
    this.clock += dt;
    this.birds.forEach((b, i) => {
      const { seat } = b;
      let x = seat.x, y = seat.y, z = seat.z, yaw = b.yaw, pitch = 0, flap = 0, open = 0, size = 1;
      if (b.t >= 0) {
        b.t += dt;
        const u = b.t - b.late;
        if (u > 0 && u < GONE) {
          // up and away in a wide bend
          const s = SPEED * (u - 0.35 * (1 - Math.exp(-u / 0.35))), bend = b.way + b.turn * 0.16 * u;
          (x += Math.sin(bend) * s), (z += Math.cos(bend) * s), (y += 2.6 * (1 - Math.exp(-u * 1.6)) + 1.1 * u);
          (yaw = bend + b.turn * 0.2), (pitch = -0.35 * Math.exp(-u)), (open = 1), (flap = Math.sin(u * 52 + i) * 0.95);
        } else if (u >= GONE && u < b.back) size = 0;
        else if (u >= b.back) {
          // it comes in from above and brakes
          const k = 1 - Math.min(1, (u - b.back) / LANDS), s = 26 * k * k;
          (x += Math.sin(b.way) * s), (z += Math.cos(b.way) * s), (y += 7 * k * k), (yaw = b.way + Math.PI), (open = Math.min(1, k * 6)), (flap = Math.sin(u * 40 + i) * 0.8), (pitch = -0.5 * open);
          if (k <= 0) (b.t = -1), (b.yaw = yaw);
        }
      } else {
        // it sits, and turns now and then with a jerk
        const n = Math.floor(this.clock * 0.35 + i * 0.77), k = Math.min(1, ((this.clock * 0.35 + i * 0.77) % 1) * 9), a = (q: number) => Math.sin(q * 12.9 + i * 4.1) * 0.55;
        yaw += a(n - 1) * (1 - k) + a(n) * k;
        pitch = Math.max(0, Math.sin(this.clock * 0.5 + i * 1.9) - 0.86) * 3.2;
      }
      Quaternion.RotationYawPitchRollToRef(yaw, pitch, 0, Q);
      Matrix.ComposeToRef(S.setAll(size), Q, P.set(x, y, z), M);
      M.copyToArray(this.bodies, i * 16);
      for (const s of [1, -1] as const) {
        // folded along the back, or spread and beating
        Quaternion.RotationYawPitchRollToRef(s * (1 - open) * 1.32, (1 - open) * 0.12, s * (flap * open + (1 - open) * 0.95), Q);
        Matrix.ComposeToRef(S.set(s * (size || 1e-4), size || 1e-4, size || 1e-4), Q, P.set(s * 0.045, 0.15, 0.03), W);
        W.multiplyToRef(M, W);
        W.copyToArray(this.wings, (i * 2 + (s > 0 ? 0 : 1)) * 16);
      }
    });
    this.body.thinInstanceBufferUpdated('matrix');
    this.wing.thinInstanceBufferUpdated('matrix');
  }

  get sources(): Mesh[] {
    return [this.body, this.wing];
  }
  dispose(): void {
    this.body.dispose();
    this.wing.dispose();
    this.mat.dispose();
  }
}
const Q = new Quaternion(), S = new Vector3(), P = new Vector3(), M = new Matrix(), W = new Matrix();
