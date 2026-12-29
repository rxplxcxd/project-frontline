import type { CollisionWorld } from '@frontline/game-core';
import { Color3, DynamicTexture, MeshBuilder, StandardMaterial, Vector3, type Mesh, type Scene } from './babylon';
import type { CharacterRig } from './characters';

/**
 * The dark people make on the floor: tight under their feet, wide and faint under the body, long under whoever lies there. The
 * light of the maps is baked without them, and the sun's shadow starts a hand beside the foot (or is not drawn at all on a
 * small device), so without this they float.
 *
 * Everybody is a few balls: what stands low over the floor makes a small dark patch, what is high up a wide pale one. All
 * patches of all people are one draw call.
 */
interface Ball {
  /** Joints whose middle it is. */
  at: readonly string[];
  /** How dark right on the floor, over which height it fades (m), how far it reaches (m) and how much further per metre of height. */
  dark: number;
  fade: number;
  wide: number;
  open: number;
  /** What is long has a direction: from the first joint to the last, this many times as long as wide. */
  long?: number;
  /** How high the middle of the joints is above the ground when it rests there. */
  low: number;
}

const FOOT = { dark: 0.92, fade: 0.09, wide: 0.2, open: 0.5, long: 1.7, low: 0.055 };
const BALLS: readonly Ball[] = [
  { at: ['foot_l', 'ball_l'], ...FOOT },
  { at: ['foot_r', 'ball_r'], ...FOOT },
  { at: ['calf_l', 'calf_r'], dark: 0.8, fade: 0.34, wide: 0.52, open: 1.0, low: 0.08 },
  { at: ['pelvis'], dark: 0.88, fade: 0.44, wide: 0.6, open: 0.9, low: 0.12 },
  { at: ['spine_03'], dark: 0.88, fade: 0.38, wide: 0.62, open: 0.8, low: 0.14 },
];
/** Nobody sees it any more beyond this distance (m); it is gone before it would flicker. */
const FAR = 48;
/** Paler than this is not worth a patch. */
const LEAST = 0.03;
const MOST = 40;

export class ContactShade {
  private readonly mesh: Mesh;
  private readonly mats = new Float32Array(16 * BALLS.length * MOST);
  private readonly cols = new Float32Array(4 * BALLS.length * MOST);
  private n = 0;

  constructor(scene: Scene) {
    const px = 64, tex = new DynamicTexture('contactTex', { width: px, height: px }, scene, true), g = tex.getContext() as CanvasRenderingContext2D, img = g.createImageData(px, px);
    for (let y = 0; y < px; y++)
      for (let x = 0; x < px; x++) {
        // the light a ball keeps from the floor falls off with the square of the distance; at the rim it is brought to nothing
        const r = Math.hypot(x + 0.5 - px / 2, y + 0.5 - px / 2) / (px / 2), k = Math.max(0, (1 / (1 + 7 * r * r) - 0.125) / 0.875);
        img.data[(y * px + x) * 4 + 3] = Math.round(255 * k * Math.min(1, (1 - r) * 5));
      }
    g.putImageData(img, 0, 0);
    tex.hasAlpha = true;
    tex.update();
    const m = new StandardMaterial('contact', scene);
    m.diffuseColor = m.specularColor = m.emissiveColor = Color3.Black();
    m.disableLighting = true;
    m.opacityTexture = tex;
    m.disableDepthWrite = true;
    m.zOffset = -2;
    const q = (this.mesh = MeshBuilder.CreateGround('contact', { width: 1, height: 1 }, scene));
    q.material = m;
    q.isPickable = false;
    q.alwaysSelectAsActiveMesh = true;
    // over the floor and its strips, under bullet marks, panes and smoke
    q.alphaIndex = 2;
    this.crumb();
    q.thinInstanceSetBuffer('matrix', this.mats, 16, false);
    q.thinInstanceSetBuffer('color', this.cols, 4, false);
    q.thinInstanceCount = 1;
  }

  /** One patch without size or darkness keeps the shader. */
  private crumb(): void {
    this.mats.fill(0, 0, 16);
    this.mats[15] = 1;
    this.mats[13] = -5000;
    this.cols[3] = 0;
  }

  begin(): void {
    this.n = 0;
  }

  /** Everything under one figure, seen from `eye`. */
  add(rig: CharacterRig, world: CollisionWorld, eye: Vector3): void {
    const far = Vector3.Distance(rig.root.position, eye), seen = Math.min(1, (FAR - far) / 12);
    if (seen <= 0 || this.n >= BALLS.length * MOST - BALLS.length) return;
    for (const b of BALLS) {
      // from further away the body's patch is all there is to see
      if (b.long && far > 30) continue;
      const a = rig.boneWorld(b.at[0]!), z = b.at.length > 1 ? rig.boneWorld(b.at[1]!) : a;
      const x = (a.x + z.x) / 2, y = (a.y + z.y) / 2, w = (a.z + z.z) / 2, floor = world.groundHeight(x, w, y + 0.12, 2.2);
      if (floor === null) continue;
      const h = Math.max(0, y - floor - b.low), dark = b.dark * seen * (b.fade * b.fade) / (b.fade * b.fade + h * h);
      if (dark < LEAST) continue;
      const half = b.wide + b.open * h, long = b.long ? half * b.long : half, i = this.n++, o = i * 16, m = this.mats;
      // along the foot, and lying on the slope
      let fx = 0, fz = 1;
      if (b.long) {
        const d = Math.hypot(z.x - a.x, z.z - a.z);
        if (d > 0.02) (fx = (z.x - a.x) / d), (fz = (z.z - a.z) / d);
      }
      const up = world.terrain && floor <= world.terrain.floorAt(x, w) + 0.02 ? world.terrain.normalAt(x, w) : null;
      const sx = up ? -up.x / up.y : 0, sz = up ? -up.z / up.y : 0;
      // rows: the quad's x (across), y and z (along), then its place
      const ax = fz * 2 * half, az = -fx * 2 * half, lx = fx * 2 * long, lz = fz * 2 * long;
      m[o] = ax; m[o + 1] = ax * sx + az * sz; m[o + 2] = az; m[o + 3] = 0;
      m[o + 4] = 0; m[o + 5] = 1; m[o + 6] = 0; m[o + 7] = 0;
      m[o + 8] = lx; m[o + 9] = lx * sx + lz * sz; m[o + 10] = lz; m[o + 11] = 0;
      m[o + 12] = x; m[o + 13] = floor + 0.006 + far * 0.0006; m[o + 14] = w; m[o + 15] = 1;
      this.cols[i * 4 + 3] = dark;
    }
  }

  /** One patch under a body of which only the place is known. */
  spot(x: number, y: number, z: number, half: number, eye: Vector3): void {
    const far = Math.hypot(x - eye.x, y - eye.y, z - eye.z), seen = Math.min(1, (FAR - far) / 12);
    if (seen <= 0 || this.n >= BALLS.length * MOST - BALLS.length) return;
    const i = this.n++, o = i * 16, m = this.mats;
    m.fill(0, o, o + 16);
    m[o] = m[o + 10] = 2 * half;
    m[o + 5] = m[o + 15] = 1;
    m[o + 12] = x;
    m[o + 13] = y + 0.006 + far * 0.0006;
    m[o + 14] = z;
    this.cols[i * 4 + 3] = 0.62 * seen;
  }

  end(): void {
    if (!this.n) {
      if (this.mesh.thinInstanceCount === 1 && this.cols[3] === 0) return;
      this.crumb();
    }
    this.mesh.thinInstanceCount = Math.max(1, this.n);
    this.mesh.thinInstanceBufferUpdated('matrix');
    this.mesh.thinInstanceBufferUpdated('color');
  }

  clear(): void {
    this.begin();
    this.end();
  }
}
