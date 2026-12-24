import { Quaternion, Vector3 } from './babylon';

const V = [Vector3.Zero(), Vector3.Zero(), Vector3.Zero()] as const, Q = [Quaternion.Identity(), Quaternion.Identity()] as const;

/** The shortest turn that brings one direction onto another. */
export function fromTo(from: Vector3, to: Vector3, out: Quaternion): Quaternion {
  const f = V[0].copyFrom(from).normalize(), t = V[1].copyFrom(to).normalize(), d = Vector3.Dot(f, t);
  if (d < -0.99999) {
    const axis = Math.abs(f.x) < 0.9 ? Vector3.Cross(f, Vector3.Right()) : Vector3.Cross(f, Vector3.Up());
    return Quaternion.RotationAxisToRef(axis.normalize(), Math.PI, out);
  }
  const c = Vector3.Cross(f, t);
  out.set(c.x, c.y, c.z, 1 + d);
  return out.normalize();
}

/** The turn that takes +Z to `fwd` and +Y as close as possible to `up`. */
export function frame(fwd: Vector3, up: Vector3, out: Quaternion): Quaternion {
  const q1 = fromTo(Vector3.Forward(), fwd, Q[0]);
  const u1 = Vector3.Up().rotateByQuaternionToRef(q1, V[2]).clone();
  const f = fwd.normalizeToNew();
  const up2 = up.subtract(f.scale(Vector3.Dot(up, f)));
  if (up2.lengthSquared() < 1e-8) return out.copyFrom(q1);
  return fromTo(u1, up2, Q[1]).multiplyToRef(q1, out);
}

/** An angle between minus and plus half a turn. */
export const wrapA = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));
