import type { AbstractMesh } from '../babylon';

/**
 * What the wind moves: plants bend from the foot and their leaves tremble, cloth and nets work, lamps on a cord hang
 * plumb while the ship leans. All of it happens where a corner is drawn (world/worldLight.ts); nothing is worked out on
 * the processor but the wind itself, and nothing one can walk into or be hidden by moves by more than a hand.
 * Where a plant stands and how high it is comes from its matrix, so thousands of them are still one draw call.
 */
export interface Sway {
  /** How far the top goes in a storm (m), and how high that top is (m, of a piece at its own size). */
  bend: number;
  high: number;
  /** How far leaves and cloth tremble (m), growing outwards from the middle. */
  flutter: number;
  /** Hangs from its highest point. */
  hangs?: boolean;
}

/** By the kind of piece; the materials that stand stiff are left out of it below. */
const KINDS: Record<string, Sway> = {
  tree_pine: { bend: 0.34, high: 9, flutter: 0.05 },
  tree_broad: { bend: 0.3, high: 7, flutter: 0.075 },
  tree_dead: { bend: 0.1, high: 7, flutter: 0.012 },
  bush: { bend: 0.12, high: 1.5, flutter: 0.045 },
  grass_clump: { bend: 0.24, high: 1, flutter: 0.04 },
  palm1: { bend: 0.42, high: 8, flutter: 0.16 },
  palm2: { bend: 0.42, high: 9, flutter: 0.16 },
  palm3: { bend: 0.4, high: 7, flutter: 0.16 },
  far_palm: { bend: 0.4, high: 9, flutter: 0.16 },
  planter_green: { bend: 0.05, high: 1.6, flutter: 0.03 },
  lagoon_parasol: { bend: 0.02, high: 2.6, flutter: 0.014 },
  safety_net: { bend: 0, high: 1, flutter: 0.06 },
  fx_hanging: { bend: 0, high: 1, flutter: 0, hangs: true },
};
/** Pots, poles and stones do not move, whatever grows out of them. */
const STIFF = /stone|rock|metal|steel|concrete|pot|soil|alu|iron|brass/;

export function swayFor(type: string, material: string): Sway | null {
  const k = KINDS[type];
  return !k || (!k.hangs && STIFF.test(material)) ? null : k;
}

export const swayOf = (m: AbstractMesh | null): Sway | undefined => (m?.metadata as { sway?: Sway } | null | undefined)?.sway;
export function setSway(m: AbstractMesh, s: Sway | null): void {
  if (s) m.metadata = { ...(m.metadata as object | null), sway: s };
}

/** The wind over a map: always a little, in gusts that come and go; where the rules blow (Skyhook, Paper Wings), theirs on top. */
export class Wind {
  /** Where it blows to: as rain and snow fly (world/rain.ts). */
  readonly dir: [number, number] = [-0.94, 0.34];
  private k = 0;
  private lean = [0, 0];
  private speed = [0, 0];

  /** `base` 0..1 of the weather; `gust` 0..1 of a machine, and where that one blows to; `down`: where plumb is (x, z per metre). */
  update(dt: number, time: number, base: number, gust: number, to: readonly [number, number] | null, down: readonly [number, number], out: { wind: [number, number, number]; hang: [number, number] }): void {
    const breath = 0.72 + 0.2 * Math.sin(time * 0.43) + 0.12 * Math.sin(time * 1.07 + 2) + 0.08 * Math.sin(time * 0.17 + 4);
    const want = Math.min(1.25, (0.1 + 0.9 * base) * breath + gust);
    this.k += (want - this.k) * Math.min(1, dt * 1.6);
    const d = gust > 0.05 && to ? to : this.dir;
    out.wind[0] += (d[0] - out.wind[0]) * Math.min(1, dt * 2);
    out.wind[1] += (d[1] - out.wind[1]) * Math.min(1, dt * 2);
    out.wind[2] = this.k;
    // a pendulum of about two seconds: comes late, goes past, comes to rest; in small steps, so that slow machines see the same
    for (let left = Math.min(dt, 0.25); left > 1e-6; left -= 1 / 120) {
      const h = Math.min(left, 1 / 120);
      for (const i of [0, 1]) {
        this.speed[i]! += ((down[i]! - this.lean[i]!) * 9.6 - this.speed[i]! * 0.55) * h;
        this.lean[i]! += this.speed[i]! * h;
        out.hang[i] = this.lean[i]!;
      }
    }
  }
}

/** Runs in the vertex shader after the place in the world is known. `finalWorld[3]`: the foot of this plant, wherever it stands. */
export const SWAY_CODE = `#ifdef WL_SWAY
{
  vec3 foot = finalWorld[3].xyz; float size = length(finalWorld[1].xyz);
  if (wlSway.w > 0.5) {
    float d = max(foot.y - worldPos.y, 0.0);
    worldPos.xz += wlWind.xy * d;
    worldPos.y += (1.0 - inversesqrt(1.0 + dot(wlWind.xy, wlWind.xy))) * d;
  } else {
    float t = wlWind.w, h = max(worldPos.y - foot.y, 0.0) / (wlSway.y * size), out0 = min(length(worldPos.xz - foot.xz) / (0.35 * wlSway.y * size), 1.0);
    // a gust runs over the land, so the wood does not nod as one
    float ph = dot(foot.xz, vec2(0.37, 0.53)), run = dot(foot.xz, wlWind.xy);
    float push = 0.62 + 0.3 * sin(t * 0.83 - run * 0.11) + 0.16 * sin(t * 2.1 + ph) ;
    float k = wlSway.x * size * wlWind.z * h * h;
    worldPos.xz += wlWind.xy * (k * push) + vec2(-wlWind.y, wlWind.x) * (k * 0.22 * sin(t * 1.4 + ph * 1.7));
    float f = wlSway.z * size * min(wlWind.z, 1.0) * (0.25 + 0.75 * out0) * min(h * 2.0, 1.0);
    vec3 q = worldPos.xyz * vec3(2.1, 2.9, 1.7);
    worldPos.xyz += f * vec3(0.5 * sin(t * 5.3 + q.y + ph), 0.8 * sin(t * 4.1 + q.x + q.z + ph), 0.5 * sin(t * 6.1 + q.x - q.y));
  }
  vPositionW = worldPos.xyz;
}
#endif`;
