/** The flight of broken pieces: gravity, walls, floors, and lying down on the broad side. */
import type { CollisionWorld, Refine } from '@frontline/game-core';
import { Matrix, Quaternion, Vector3 } from '../babylon';

export interface Flyer {
  p: Vector3;
  q: Quaternion;
  v: Vector3;
  /** Axis and speed of its spin (world, rad/s). */
  axis: Vector3;
  w: number;
  /** Half sizes along its own axes, and the one it is thinnest in. */
  half: [number, number, number];
  thin: 0 | 1 | 2;
  /** Seconds it has been lying; negative while it moves. */
  lying: number;
  /** Turn it settles into. */
  to: Quaternion | null;
  /** Share of its speed it keeps when it hits the floor; it comes to rest below about 2 m/s. */
  bounce: number;
}

const G = 21;
const M = new Matrix();
const Q = new Quaternion();
const UP = new Vector3(0, 1, 0), DOWN = { x: 0, y: -1, z: 0 };
const A = new Vector3();

/** How far it reaches from its middle in a direction. */
export function reach(f: Pick<Flyer, 'q' | 'half'>, x: number, y: number, z: number): number {
  Matrix.FromQuaternionToRef(f.q, M);
  const m = M.m;
  return Math.abs(m[0]! * x + m[1]! * y + m[2]! * z) * f.half[0] + Math.abs(m[4]! * x + m[5]! * y + m[6]! * z) * f.half[1] + Math.abs(m[8]! * x + m[9]! * y + m[10]! * z) * f.half[2];
}

/** The turn that lays it on its broad side by the shortest way, a little askew. */
export function flat(f: Pick<Flyer, 'q' | 'thin'>, askew: number): Quaternion {
  Matrix.FromQuaternionToRef(f.q, M);
  const m = M.m, k = f.thin * 4;
  A.set(m[k]!, m[k + 1]!, m[k + 2]!).normalize();
  if (A.y < 0) A.scaleInPlace(-1);
  const out = new Quaternion();
  Quaternion.FromUnitVectorsToRef(A, UP, out);
  const t = Quaternion.RotationYawPitchRoll((Math.random() - 0.5) * 0.5, (Math.random() - 0.5) * askew, (Math.random() - 0.5) * askew);
  return t.multiply(out).multiply(f.q).normalize();
}

/** Moves it on by `dt`. Returns how fast it was as it came down on something, or 0. `exact`: the true form of what is in the way. */
export function fly(f: Flyer, world: CollisionWorld, dt: number, askew = 0.3, exact?: Refine): number {
  const { p, v } = f;
  if (f.lying >= 0) {
    f.lying += dt;
    if (f.to) {
      const k = Math.min(1, f.lying / 0.22);
      Quaternion.SlerpToRef(f.q, f.to, k * k, f.q);
      if (k === 1) f.to = null;
    }
    return 0;
  }
  v.y -= G * dt;
  const h = Math.hypot(v.x, v.z);
  if (h > 0.4) {
    const dx = v.x / h, dz = v.z / h, r = reach(f, dx, 0, dz), hit = world.raycast(p, { x: dx, y: 0, z: dz }, r + h * dt, 2, undefined, exact);
    if (hit && hit.t > 0.02) {
      v.x *= -0.2;
      v.z *= -0.2;
      f.w *= 0.7;
    }
  }
  if (v.y < 0) {
    const down = reach(f, 0, 1, 0), floor = world.raycast(p, DOWN, down + Math.max(0.02, dt * v.length()), 2, undefined, exact);
    if (floor) {
      const speed = -v.y;
      if (speed * f.bounce > 0.9) {
        // off again, slower and with another spin
        v.y = speed * f.bounce;
        v.x *= 0.62;
        v.z *= 0.62;
        p.y = floor.point.y + down + 0.01;
        f.axis.set(v.z + Math.random() - 0.5, Math.random() - 0.5, -v.x + Math.random() - 0.5).normalize();
        f.w = Math.min(9, 1.5 + speed * 0.9);
        return speed;
      }
      f.lying = 0;
      f.to = flat(f, askew);
      p.y = floor.point.y + f.half[f.thin] + 0.01;
      return Math.max(0.01, speed);
    }
  }
  p.addInPlaceFromFloats(v.x * dt, v.y * dt, v.z * dt);
  Quaternion.RotationAxisToRef(f.axis, f.w * dt, Q);
  Q.multiplyToRef(f.q, f.q);
  return 0;
}
